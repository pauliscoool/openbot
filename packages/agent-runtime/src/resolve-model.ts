import { getConfig } from '@openbot/config';
import {
  createModelProvider,
  createModelProviderFromCredentials,
  isLocalProviderId,
  OLLAMA_OPENAI_BASE_URL,
  providerSecretName,
  type ModelProvider,
  type StoredProviderSecret,
} from '@openbot/model-providers';
import { decryptSecret, getDb, secrets } from '@openbot/database';
import { and, eq, like } from 'drizzle-orm';

async function readProviderSecret(orgId: string, providerId: string): Promise<StoredProviderSecret | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(secrets)
    .where(and(eq(secrets.organizationId, orgId), eq(secrets.name, providerSecretName(providerId))))
    .limit(1);
  if (!row || row.revokedAt) return null;
  try {
    return JSON.parse(decryptSecret(row.ciphertext, getConfig().OPENBOT_SECRET_KEY)) as StoredProviderSecret;
  } catch {
    return null;
  }
}

/** Prefer agent-selected provider keys from encrypted org secrets; fall back to env / mock. */
export async function resolveAgentModelProvider(opts: {
  organizationId: string;
  modelProvider: string;
}): Promise<ModelProvider> {
  const cfg = getConfig();
  const providerId = opts.modelProvider === 'ollama' ? 'local' : opts.modelProvider;

  // Local / Ollama: no cloud API key. Use stored base URL or default loopback.
  if (isLocalProviderId(providerId) || providerId === 'openai-compatible') {
    const stored = await readProviderSecret(opts.organizationId, providerId === 'openai-compatible' ? 'openai-compatible' : 'local');
    return createModelProviderFromCredentials({
      providerId: providerId === 'openai-compatible' ? 'openai-compatible' : 'local',
      apiKey: stored?.apiKey || cfg.OPENAI_COMPATIBLE_API_KEY || 'local',
      baseUrl: stored?.baseUrl || cfg.OPENAI_COMPATIBLE_BASE_URL || OLLAMA_OPENAI_BASE_URL,
    });
  }

  const stored = await readProviderSecret(opts.organizationId, providerId);
  if (stored?.apiKey) {
    return createModelProviderFromCredentials({
      providerId,
      apiKey: stored.apiKey,
      baseUrl: stored.baseUrl,
    });
  }

  // First configured org key if agent still on mock
  if (providerId === 'mock' || !providerId) {
    const db = getDb();
    const rows = await db
      .select()
      .from(secrets)
      .where(and(eq(secrets.organizationId, opts.organizationId), like(secrets.name, 'provider.%')));
    for (const row of rows) {
      if (row.revokedAt) continue;
      try {
        const parsed = JSON.parse(decryptSecret(row.ciphertext, cfg.OPENBOT_SECRET_KEY)) as StoredProviderSecret;
        if (parsed?.providerId && isLocalProviderId(parsed.providerId)) {
          return createModelProviderFromCredentials({
            providerId: 'local',
            apiKey: parsed.apiKey || 'local',
            baseUrl: parsed.baseUrl || OLLAMA_OPENAI_BASE_URL,
          });
        }
        if (parsed?.apiKey) {
          return createModelProviderFromCredentials({
            providerId: parsed.providerId,
            apiKey: parsed.apiKey,
            baseUrl: parsed.baseUrl,
          });
        }
      } catch {
        /* continue */
      }
    }
  }

  return createModelProvider(cfg);
}
