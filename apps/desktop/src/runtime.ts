import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApi } from '../../api/src/index.js';
import { applySchema } from '@openbot/database';
import { runTask } from '@openbot/agent-runtime';
import { touchWorkerHeartbeat } from '@openbot/event-bus';
import { startEmbeddedPostgres } from './postgres.js';

const running = new Map<string, Promise<void>>();

function webPort(): number {
  return Number(process.env.OPENBOT_WEB_PORT || 43000);
}

function enqueue(taskId: string): Promise<void> {
  touchWorkerHeartbeat();
  const prev = running.get(taskId) ?? Promise.resolve();
  const next = prev
    .then(() => runTask(taskId, { workerId: 'desktop' }))
    .catch((err) => {
      console.error('[openbot-desktop] task failed', taskId, err);
    })
    .finally(() => {
      if (running.get(taskId) === next) running.delete(taskId);
    });
  running.set(taskId, next);
  return next;
}

function patchNextApiRewrites(webCwd: string): void {
  const apiUrl = (process.env.OPENBOT_API_URL ?? '').replace(/\/$/, '');
  if (!apiUrl) return;
  for (const rel of [join('.next', 'routes-manifest.json'), join('.next', 'required-server-files.json')]) {
    const file = join(webCwd, rel);
    if (!existsSync(file)) continue;
    const original = readFileSync(file, 'utf8');
    const updated = original.replace(/("destination":\s*")http:\/\/127\.0\.0\.1:\d+/g, `$1${apiUrl}`);
    if (updated !== original) writeFileSync(file, updated, 'utf8');
  }
}

function spawnWeb(): ChildProcess {
  const port = webPort();
  const webCwd = process.env.OPENBOT_WEB_CWD;
  const execPath = process.env.ELECTRON_HELPER ?? process.execPath;
  const nextCli = webCwd ? join(webCwd, 'node_modules', 'next', 'dist', 'bin', 'next') : '';
  if (webCwd && existsSync(nextCli)) {
    patchNextApiRewrites(webCwd);
    return spawn(execPath, [nextCli, 'start', '--port', String(port), '--hostname', '127.0.0.1'], {
      cwd: webCwd,
      windowsHide: true,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PORT: String(port),
        HOSTNAME: '127.0.0.1',
        NODE_ENV: 'production',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  const webDir = join(process.env.OPENBOT_REPO_ROOT || process.cwd(), 'apps', 'web');
  const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  return spawn(pnpm, ['exec', 'next', 'dev', '--port', String(port), '--hostname', '127.0.0.1'], {
    cwd: webDir,
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '',
      NODE_ENV: 'development',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
  });
}

async function main() {
  console.log('[openbot-desktop] starting embedded PostgreSQL');
  const pg = await startEmbeddedPostgres();
  console.log('[openbot-desktop] applying schema (no agent seed)');
  await applySchema();
  // First-run and demo mode must not insert bots. Creating a bot is user-initiated only.
  touchWorkerHeartbeat();
  setInterval(() => touchWorkerHeartbeat(), 8_000);

  console.log('[openbot-desktop] starting control plane');
  await startApi({ enqueue });

  const web = spawnWeb();
  web.stdout?.on('data', (chunk) => process.stdout.write(chunk));
  web.stderr?.on('data', (chunk) => process.stderr.write(chunk));
  web.on('exit', (code) => {
    if (code) console.error('[openbot-desktop] UI server exited', code);
  });

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    web.kill();
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
  process.on('disconnect', () => void stop());
  process.on('message', (msg) => {
    if (msg === 'shutdown') void stop();
  });

  console.log('OPENBOT_READY');
}

main().catch((err) => {
  console.error('[openbot-desktop] failed', err);
  process.exit(1);
});
