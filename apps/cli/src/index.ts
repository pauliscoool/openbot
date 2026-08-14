#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const checks: { name: string; ok: boolean; hint: string }[] = [];

function run(cmd: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { shell: true });
    let out = '';
    child.stdout?.on('data', (d) => (out += d.toString()));
    child.stderr?.on('data', (d) => (out += d.toString()));
    child.on('close', (code) => resolve({ ok: code === 0, out: out.trim() }));
    child.on('error', () => resolve({ ok: false, out: 'not found' }));
  });
}

async function check(name: string, cmd: string, args: string[], hint: string) {
  const r = await run(cmd, args);
  checks.push({ name, ok: r.ok, hint: r.ok ? r.out.split('\n')[0] ?? 'ok' : hint });
}

const cmd = process.argv[2] ?? 'doctor';
if (cmd !== 'doctor' && cmd !== undefined) {
  console.log(`OpenBot CLI: only "doctor" is implemented in this build. Later: agent/task/vm commands.`);
}

await check('Node.js', 'node', ['-v'], 'Install Node.js 20+');
await check('pnpm', 'pnpm', ['-v'], 'Enable pnpm (corepack enable)');
await check('Docker engine', 'docker', ['version', '--format', '{{.Server.Version}}'], 'Start Docker Desktop / Engine. Demo mode works without it.');
await check('Guest image openbot-guest:local', 'docker', ['image', 'inspect', 'openbot-guest:local'], 'Run pnpm vm:build after Docker is running');

const envOk = existsSync('.env') || existsSync('.env.local');
checks.push({
  name: '.env file',
  ok: envOk,
  hint: envOk ? 'found' : 'Copy .env.example to .env and set OPENBOT_SECRET_KEY (16+ chars)',
});

const dbUrl = Boolean(process.env.OPENBOT_DATABASE_URL);
checks.push({
  name: 'OPENBOT_DATABASE_URL',
  ok: dbUrl,
  hint: dbUrl ? 'set' : 'Set OPENBOT_DATABASE_URL in .env (docker compose up -d postgres redis)',
});
const redisUrl = Boolean(process.env.OPENBOT_REDIS_URL);
checks.push({
  name: 'OPENBOT_REDIS_URL',
  ok: redisUrl,
  hint: redisUrl ? 'set' : 'Set OPENBOT_REDIS_URL in .env',
});
const secret = (process.env.OPENBOT_SECRET_KEY ?? '').length >= 16;
checks.push({
  name: 'OPENBOT_SECRET_KEY',
  ok: secret,
  hint: secret ? 'set' : 'Set OPENBOT_SECRET_KEY to at least 16 characters',
});

try {
  const res = await fetch(process.env.OPENBOT_API_URL ? `${process.env.OPENBOT_API_URL}/health` : 'http://localhost:3100/health');
  checks.push({ name: 'API /health', ok: res.ok, hint: res.ok ? 'reachable' : `HTTP ${res.status}` });
} catch {
  checks.push({ name: 'API /health', ok: false, hint: 'Start the API: pnpm dev (needs Postgres + Redis)' });
}

try {
  const res = await fetch(process.env.OPENBOT_API_URL ? `${process.env.OPENBOT_API_URL}/api/v1/system/health` : 'http://localhost:3100/api/v1/system/health');
  if (res.ok) {
    const body = (await res.json()) as { worker?: boolean; redis?: boolean; demo?: boolean };
    checks.push({ name: 'Worker heartbeat', ok: Boolean(body.worker), hint: body.worker ? 'listening' : 'Start pnpm dev:worker' });
    checks.push({ name: 'Redis via API', ok: Boolean(body.redis), hint: body.redis ? 'ok' : 'docker compose up -d redis' });
    checks.push({
      name: 'Demo mode',
      ok: true,
      hint: body.demo ? 'SimulatedCompute + mock model (not a real VM)' : 'Real VM provider configured',
    });
  } else {
    checks.push({ name: 'Worker heartbeat', ok: false, hint: 'API not ready' });
  }
} catch {
  checks.push({ name: 'system/health', ok: false, hint: 'API must be running to check worker/redis' });
}

try {
  const res = await fetch(process.env.OPENBOT_WEB_URL ?? 'http://localhost:3000');
  checks.push({ name: 'Web', ok: res.ok, hint: res.ok ? 'reachable' : `HTTP ${res.status}` });
} catch {
  checks.push({ name: 'Web', ok: false, hint: 'Start the web app: pnpm dev:web' });
}

console.log('\nOpenBot doctor\n');
for (const c of checks) {
  console.log(`${c.ok ? 'ok  ' : 'FAIL'}  ${c.name} — ${c.hint}`);
}
const failed = checks.filter((c) => !c.ok && c.name !== 'Docker engine' && c.name !== 'Guest image openbot-guest:local' && c.name !== 'Web');
const blocking = checks.filter((c) => !c.ok);
if (failed.length && !process.env.OPENBOT_DEMO_MODE) {
  process.exit(1);
}
process.exit(blocking.some((c) => ['Node.js', 'pnpm', '.env file', 'OPENBOT_SECRET_KEY'].includes(c.name)) ? 1 : 0);
