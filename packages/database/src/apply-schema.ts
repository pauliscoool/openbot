import postgres from 'postgres';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

function defaultSchemaPath(): string {
  const fromEnv = process.env.OPENBOT_SCHEMA_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  return resolve(dirname(fileURLToPath(import.meta.url)), '../drizzle/0000_init.sql');
}

export async function applySchema(opts?: { url?: string; schemaPath?: string }): Promise<void> {
  const url = opts?.url ?? process.env.OPENBOT_DATABASE_URL;
  if (!url) throw new Error('OPENBOT_DATABASE_URL is required to apply the schema');
  const schemaPath = opts?.schemaPath ?? defaultSchemaPath();
  const sql = postgres(url, { max: 1 });
  const text = await readFile(schemaPath, 'utf8');
  await sql.unsafe(text);
  await sql.end();
}
