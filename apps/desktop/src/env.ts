import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';

export async function allocateDesktopPorts(): Promise<{ pg: number; api: number; web: number }> {
  const servers = await Promise.all([0, 1, 2].map(() => listen()));
  const ports = servers.map((s) => {
    const addr = s.address();
    if (!addr || typeof addr === 'string') throw new Error('Could not allocate a local port');
    return addr.port;
  });
  await Promise.all(servers.map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
  const [pg, api, web] = ports as [number, number, number];
  return { pg, api, web };
}

function listen() {
  return new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

export function ensureSecret(userData: string): string {
  mkdirSync(userData, { recursive: true });
  const file = join(userData, 'secret.key');
  if (existsSync(file)) {
    const existing = readFileSync(file, 'utf8').trim();
    if (existing.length >= 16) return existing;
  }
  const secret = randomBytes(32).toString('hex');
  writeFileSync(file, secret, 'utf8');
  return secret;
}

export function desktopEnv(input: {
  userData: string;
  resourcesPath: string;
  ports: { pg: number; api: number; web: number };
  extra?: NodeJS.ProcessEnv;
}): NodeJS.ProcessEnv {
  const { userData, resourcesPath, ports, extra } = input;
  mkdirSync(join(userData, 'storage'), { recursive: true });
  mkdirSync(join(userData, 'logs'), { recursive: true });
  const secret = ensureSecret(userData);
  return {
    ...process.env,
    ...extra,
    NODE_ENV: extra?.NODE_ENV ?? 'production',
    OPENBOT_DESKTOP: 'true',
    OPENBOT_API_AS_LIBRARY: '1',
    OPENBOT_QUEUE_DRIVER: 'inline',
    OPENBOT_LISTEN_HOST: '127.0.0.1',
    // Local on-disk computer (real shell + files under userData/storage/computers). Mock model until user adds keys.
    OPENBOT_DEMO_MODE: extra?.OPENBOT_DEMO_MODE ?? 'true',
    OPENBOT_MODEL_PROVIDER: extra?.OPENBOT_MODEL_PROVIDER ?? 'mock',
    OPENBOT_MODEL: extra?.OPENBOT_MODEL ?? 'grok-4.5',
    OPENBOT_VM_PROVIDER: extra?.OPENBOT_VM_PROVIDER ?? 'local',
    OPENBOT_SECRET_KEY: secret,
    OPENBOT_SECRETS_KEK: secret,
    OPENBOT_DATABASE_URL: `postgres://openbot@127.0.0.1:${ports.pg}/openbot`,
    OPENBOT_REDIS_URL: '',
    OPENBOT_API_URL: `http://127.0.0.1:${ports.api}`,
    OPENBOT_WEB_URL: `http://127.0.0.1:${ports.web}`,
    OPENBOT_API_PORT: String(ports.api),
    OPENBOT_WEB_PORT: String(ports.web),
    OPENBOT_STORAGE_PATH: join(userData, 'storage'),
    OPENBOT_SCHEMA_PATH: join(resourcesPath, 'schema.sql'),
    OPENBOT_PG_HOME: join(resourcesPath, 'pgsql'),
    OPENBOT_PG_DATA: join(userData, 'pgdata'),
    OPENBOT_PG_PORT: String(ports.pg),
    OPENBOT_WEB_CWD: join(resourcesPath, 'web'),
    ELECTRON_RUN_AS_NODE: extra?.ELECTRON_RUN_AS_NODE ?? '',
  };
}
