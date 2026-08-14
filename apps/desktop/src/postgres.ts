import { existsSync, mkdirSync, writeFileSync, rmSync, chmodSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import postgres from 'postgres';

function exe(name: string): string {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

export function findPgHome(): string {
  const home = process.env.OPENBOT_PG_HOME;
  const candidates = [
    home,
    home ? join(home, 'native') : '',
    process.resourcesPath ? join(process.resourcesPath, 'pgsql') : '',
    process.resourcesPath ? join(process.resourcesPath, 'pgsql', 'native') : '',
  ].filter(Boolean) as string[];

  const look = (root: string): string => {
    if (existsSync(join(root, 'bin', exe('pg_ctl'))) || existsSync(join(root, 'bin', exe('postgres')))) {
      return root;
    }
    for (const child of ['native', 'pgsql', 'postgresql']) {
      const nested = join(root, child);
      if (existsSync(join(nested, 'bin', exe('pg_ctl')))) return nested;
    }
    return '';
  };

  for (const root of candidates) {
    const found = look(root);
    if (found) return found;
  }
  throw new Error('PostgreSQL is missing from this OpenBot install. Rebuild the desktop app for this platform.');
}

function binDir(pgHome: string): string {
  return join(pgHome, 'bin');
}

/** Ensure Postgres binaries are executable after packaging (AppImage/deb can drop +x). */
function ensureBinariesExecutable(pgHome: string): void {
  if (process.platform === 'win32') return;
  const bin = binDir(pgHome);
  if (!existsSync(bin)) return;
  let entries: string[] = [];
  try {
    entries = readdirSync(bin);
  } catch {
    return;
  }
  for (const name of entries) {
    try {
      chmodSync(join(bin, name), 0o755);
    } catch {
      /* ignore */
    }
  }
}

function run(command: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: opts.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      const text = `${stdout}\n${stderr}`.trim();
      if (code === 0) resolve(text);
      else reject(new Error(`${command} ${args.join(' ')} failed (${code}): ${text.slice(-2000)}`));
    });
  });
}

function pgEnv(pgHome: string): NodeJS.ProcessEnv {
  const bin = binDir(pgHome);
  const lib = join(pgHome, 'lib');
  const pathKey = process.platform === 'win32' ? 'Path' : 'PATH';
  const delim = process.platform === 'win32' ? ';' : ':';
  const existing = process.env[pathKey] ?? process.env.PATH ?? '';
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    [pathKey]: `${bin}${delim}${lib}${delim}${existing}`,
    PGLOCALEDIR: join(pgHome, 'share', 'locale'),
    PGROOT: pgHome,
  };
  if (process.platform === 'darwin') {
    env.DYLD_LIBRARY_PATH = [lib, process.env.DYLD_LIBRARY_PATH].filter(Boolean).join(':');
  } else if (process.platform === 'linux') {
    env.LD_LIBRARY_PATH = [lib, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  }
  return env;
}

async function canConnect(url: string): Promise<boolean> {
  const sql = postgres(url, { max: 1, connect_timeout: 3 });
  try {
    await sql`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 }).catch(() => undefined);
  }
}

export async function startEmbeddedPostgres(): Promise<{ stop: () => Promise<void> }> {
  const pgHome = findPgHome();
  ensureBinariesExecutable(pgHome);
  const dataDir = process.env.OPENBOT_PG_DATA ?? join(process.env.OPENBOT_USER_DATA ?? '.', 'pgdata');
  const port = Number(process.env.OPENBOT_PG_PORT ?? 0);
  if (!port) throw new Error('OPENBOT_PG_PORT is required');
  const adminUrl = `postgres://openbot@127.0.0.1:${port}/postgres`;
  const dbUrl = process.env.OPENBOT_DATABASE_URL ?? `postgres://openbot@127.0.0.1:${port}/openbot`;
  const pgCtl = join(binDir(pgHome), exe('pg_ctl'));
  const initdb = join(binDir(pgHome), exe('initdb'));
  mkdirSync(dataDir, { recursive: true });
  const env = pgEnv(pgHome);

  if (await canConnect(dbUrl) || await canConnect(adminUrl)) {
    console.log('[openbot-desktop] reusing PostgreSQL on port', port);
    return { stop: async () => undefined };
  }

  await run(pgCtl, ['stop', '-m', 'fast', '-D', dataDir], { env }).catch(() => '');
  const pidFile = join(dataDir, 'postmaster.pid');
  if (existsSync(pidFile)) rmSync(pidFile, { force: true });

  const initialized = existsSync(join(dataDir, 'PG_VERSION'));
  if (!initialized) {
    try {
      await run(
        initdb,
        ['-D', dataDir, '--username=openbot', '--auth=trust', '--encoding=UTF8', '--locale=C', '--lc-messages=C'],
        { env },
      );
    } catch {
      await run(initdb, ['-D', dataDir, '--username=openbot', '--auth=trust', '--encoding=UTF8', '--no-locale'], {
        env,
      });
    }
  }

  writeFileSync(join(dataDir, 'postgresql.auto.conf'), `listen_addresses = '127.0.0.1'\nport = ${port}\n`, 'utf8');

  const logFile = join(dataDir, 'openbot-postgres.log');
  await run(pgCtl, ['start', '-w', '-t', '40', '-D', dataDir, '-l', logFile, '-o', `-p ${port} -h 127.0.0.1`], { env });

  const admin = postgres(adminUrl, { max: 1 });
  try {
    const rows = await admin<{ datname: string }[]>`select datname from pg_database where datname = 'openbot'`;
    if (rows.length === 0) {
      await admin.unsafe('CREATE DATABASE openbot OWNER openbot');
    }
  } finally {
    await admin.end({ timeout: 5 });
  }

  return {
    stop: async () => {
      await run(pgCtl, ['stop', '-m', 'fast', '-D', dataDir], { env }).catch(() => undefined);
    },
  };
}
