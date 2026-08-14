import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getConfig } from '@openbot/config';
import * as schema from './schema.js';

export * from './schema.js';
export { encryptSecret, decryptSecret } from './secrets.js';
export { applySchema } from './apply-schema.js';

let client: ReturnType<typeof postgres> | undefined;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!dbInstance) {
    const cfg = getConfig();
    client = postgres(cfg.OPENBOT_DATABASE_URL, { max: 10 });
    dbInstance = drizzle(client, { schema });
  }
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = undefined;
  dbInstance = undefined;
}

export type Database = ReturnType<typeof getDb>;
