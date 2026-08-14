import { and, eq, like } from 'drizzle-orm';
import { getConfig } from '@openbot/config';
import {
  createModelProvider,
  createModelProviderFromCredentials,
  providerSecretName,
  type ModelProvider,
  type StoredProviderSecret,
} from '@openbot/model-providers';
import { decryptSecret, getDb, secrets } from '@openbot/database';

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
  const stored = await readProviderSecret(opts.organizationId, opts.modelProvider);
  if (stored?.apiKey) {
    return createModelProviderFromCredentials({
      providerId: opts.modelProvider,
      apiKey: stored.apiKey,
      baseUrl: stored.baseUrl,
    });
  }

  // First configured org key if agent still on mock
  if (opts.modelProvider === 'mock' || !opts.modelProvider) {
    const db = getDb();
    const rows = await db
      .select()
      .from(secrets)
      .where(and(eq(secrets.organizationId, opts.organizationId), like(secrets.name, 'provider.%')));
    for (const row of rows) {
      if (row.revokedAt) continue;
      try {
        const parsed = JSON.parse(decryptSecret(row.ciphertext, cfg.OPENBOT_SECRET_KEY)) as StoredProviderSecret;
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
