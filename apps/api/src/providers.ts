import { and, eq, like } from 'drizzle-orm';
import { getConfig } from '@openbot/config';
import { decryptSecret, encryptSecret, getDb, secrets } from '@openbot/database';
import {
  BUILTIN_PROVIDERS,
  builtinProvider,
  isBuiltinProviderId,
  providerSecretName,
  type CustomProviderConfig,
  type ProviderModel,
  type StoredProviderSecret,
} from '@openbot/model-providers';
import { createId, ErrorCode, OpenBotError } from '@openbot/shared';

function kek(): string {
  return getConfig().OPENBOT_SECRET_KEY;
}

async function readSecret(orgId: string, name: string): Promise<StoredProviderSecret | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(secrets)
    .where(and(eq(secrets.organizationId, orgId), eq(secrets.name, name)))
    .limit(1);
  if (!row || row.revokedAt) return null;
  try {
    return JSON.parse(decryptSecret(row.ciphertext, kek())) as StoredProviderSecret;
  } catch {
    return null;
  }
}

async function writeSecret(orgId: string, name: string, value: StoredProviderSecret): Promise<void> {
  const db = getDb();
  const ciphertext = encryptSecret(JSON.stringify(value), kek());
  const [existing] = await db
    .select()
    .from(secrets)
    .where(and(eq(secrets.organizationId, orgId), eq(secrets.name, name)))
    .limit(1);
  if (existing) {
    await db
      .update(secrets)
      .set({ ciphertext, revokedAt: null, updatedAt: new Date() })
      .where(eq(secrets.id, existing.id));
    return;
  }
  await db.insert(secrets).values({
    id: createId('sec'),
    organizationId: orgId,
    name,
    ciphertext,
    scope: 'organization',
  });
}

async function deleteSecret(orgId: string, name: string): Promise<void> {
  const db = getDb();
  await db.delete(secrets).where(and(eq(secrets.organizationId, orgId), eq(secrets.name, name)));
}

export type ProviderListItem = {
  id: string;
  name: string;
  kind: 'builtin' | 'custom';
  configured: boolean;
  baseUrl?: string;
  models: ProviderModel[];
  /** Masked hint only — never the full key. */
  keyHint?: string | null;
};

function maskKey(key: string | undefined): string | null {
  if (!key) return null;
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}

export async function listProviders(orgId: string): Promise<{
  providers: ProviderListItem[];
  configuredCount: number;
  demo: boolean;
}> {
  const cfg = getConfig();
  const items: ProviderListItem[] = [];

  for (const def of BUILTIN_PROVIDERS.filter((p) => p.id !== 'mock')) {
    const stored = await readSecret(orgId, providerSecretName(def.id));
    const envKey =
      def.id === 'openai'
        ? cfg.OPENAI_API_KEY
        : def.id === 'anthropic'
          ? cfg.ANTHROPIC_API_KEY
          : def.id === 'xai'
            ? cfg.XAI_API_KEY
            : '';
    const apiKey = stored?.apiKey || envKey;
    items.push({
      id: def.id,
      name: def.name,
      kind: 'builtin',
      configured: Boolean(apiKey),
      baseUrl: def.baseUrl,
      models: def.models,
      keyHint: maskKey(apiKey || undefined),
    });
  }

  const db = getDb();
  const customRows = await db
    .select()
    .from(secrets)
    .where(and(eq(secrets.organizationId, orgId), like(secrets.name, 'provider.custom.%')));
  for (const row of customRows) {
    if (row.revokedAt) continue;
    let stored: StoredProviderSecret | null = null;
    try {
      stored = JSON.parse(decryptSecret(row.ciphertext, kek())) as StoredProviderSecret;
    } catch {
      continue;
    }
    if (!stored) continue;
    items.push({
      id: stored.providerId,
      name: stored.name || 'Custom',
      kind: 'custom',
      configured: Boolean(stored.apiKey),
      baseUrl: stored.baseUrl,
      models: stored.models ?? [],
      keyHint: maskKey(stored.apiKey),
    });
  }

  return {
    providers: items,
    configuredCount: items.filter((p) => p.configured).length,
    demo: cfg.OPENBOT_DEMO_MODE || cfg.OPENBOT_MODEL_PROVIDER === 'mock',
  };
}

export async function upsertBuiltinProvider(
  orgId: string,
  providerId: string,
  apiKey: string,
): Promise<ProviderListItem> {
  if (!isBuiltinProviderId(providerId) || providerId === 'mock') {
    throw new OpenBotError(ErrorCode.VALIDATION_ERROR, 'Unknown provider');
  }
  const def = builtinProvider(providerId)!;
  const trimmed = apiKey.trim();
  if (!trimmed) throw new OpenBotError(ErrorCode.VALIDATION_ERROR, 'API key is required');
  await writeSecret(orgId, providerSecretName(providerId), {
    kind: 'builtin',
    providerId,
    apiKey: trimmed,
  });
  return {
    id: providerId,
    name: def.name,
    kind: 'builtin',
    configured: true,
    baseUrl: def.baseUrl,
    models: def.models,
    keyHint: maskKey(trimmed),
  };
}

export async function upsertCustomProvider(
  orgId: string,
  input: {
    id?: string;
    name: string;
    baseUrl: string;
    apiKey: string;
    models: ProviderModel[];
  },
): Promise<ProviderListItem> {
  const id = input.id?.startsWith('custom.') ? input.id : `custom.${input.id ?? createId('prv').slice(-10)}`;
  const existing = await readSecret(orgId, providerSecretName(id));
  const name = (input.name || existing?.name || '').trim();
  const baseUrl = (input.baseUrl || existing?.baseUrl || '').trim();
  const apiKey = input.apiKey.trim() || existing?.apiKey || '';
  if (!name || !baseUrl) throw new OpenBotError(ErrorCode.VALIDATION_ERROR, 'Name and base URL are required');
  const models =
    input.models?.length
      ? input.models
          .map((m) => ({ id: String(m.id ?? '').trim(), name: String(m.name ?? m.id ?? '').trim() }))
          .filter((m) => m.id)
      : (existing?.models ?? []);
  if (!apiKey) throw new OpenBotError(ErrorCode.VALIDATION_ERROR, 'API key is required');
  const payload: StoredProviderSecret = {
    kind: 'custom',
    providerId: id,
    name,
    baseUrl,
    apiKey,
    models,
  };
  await writeSecret(orgId, providerSecretName(id), payload);
  return {
    id,
    name,
    kind: 'custom',
    configured: true,
    baseUrl,
    models,
    keyHint: maskKey(apiKey),
  };
}

export async function deleteProvider(orgId: string, providerId: string): Promise<void> {
  await deleteSecret(orgId, providerSecretName(providerId));
}

export async function listSelectableModels(orgId: string): Promise<
  {
    providerId: string;
    providerName: string;
    modelId: string;
    modelName: string;
  }[]
> {
  const { providers } = await listProviders(orgId);
  const out: { providerId: string; providerName: string; modelId: string; modelName: string }[] = [];
  for (const p of providers) {
    if (!p.configured) continue;
    for (const m of p.models) {
      out.push({
        providerId: p.id,
        providerName: p.name,
        modelId: m.id,
        modelName: m.name,
      });
    }
  }
  return out;
}

export type ResolvedCredentials = {
  providerId: string;
  apiKey: string;
  baseUrl?: string;
};

export async function resolveProviderCredentials(
  orgId: string,
  providerId: string,
): Promise<ResolvedCredentials | null> {
  const cfg = getConfig();
  const stored = await readSecret(orgId, providerSecretName(providerId));
  if (stored?.apiKey) {
    return {
      providerId,
      apiKey: stored.apiKey,
      baseUrl: stored.baseUrl ?? builtinProvider(providerId)?.baseUrl,
    };
  }
  if (providerId === 'openai' && cfg.OPENAI_API_KEY) {
    return { providerId, apiKey: cfg.OPENAI_API_KEY, baseUrl: builtinProvider('openai')?.baseUrl };
  }
  if (providerId === 'anthropic' && cfg.ANTHROPIC_API_KEY) {
    return { providerId, apiKey: cfg.ANTHROPIC_API_KEY };
  }
  if (providerId === 'xai' && cfg.XAI_API_KEY) {
    return { providerId, apiKey: cfg.XAI_API_KEY, baseUrl: builtinProvider('xai')?.baseUrl };
  }
  if (providerId === 'openai-compatible' && (cfg.OPENAI_COMPATIBLE_API_KEY || cfg.OPENAI_COMPATIBLE_BASE_URL)) {
    return {
      providerId: 'openai-compatible',
      apiKey: cfg.OPENAI_COMPATIBLE_API_KEY || 'local',
      baseUrl: cfg.OPENAI_COMPATIBLE_BASE_URL || 'http://localhost:11434/v1',
    };
  }
  return null;
}

export function toCustomConfig(stored: StoredProviderSecret): CustomProviderConfig | null {
  if (stored.kind !== 'custom') return null;
  return {
    id: stored.providerId,
    name: stored.name ?? 'Custom',
    baseUrl: stored.baseUrl ?? '',
    models: stored.models ?? [],
  };
}
