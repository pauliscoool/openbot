import Fastify from 'fastify';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';

const TOKEN = process.env.OPENBOT_GUEST_TOKEN ?? '';
const PORT = Number(process.env.OPENBOT_GUEST_PORT ?? 8090);
const WORKSPACE = '/workspace';
const PROFILE = join(homedir(), '.openbot-browser');

let browser: Browser | undefined;
let page: Page | undefined;

function auth(req: { headers: { authorization?: string } }): boolean {
  const h = req.headers.authorization ?? '';
  return TOKEN.length > 0 && h === `Bearer ${TOKEN}`;
}

function assertPath(p: string): string {
  const resolved = resolve(p.startsWith('/workspace') ? p : join(WORKSPACE, p));
  if (!resolved.startsWith(WORKSPACE) || resolved.includes('..')) {
    throw new Error('path must stay under /workspace');
  }
  return resolved;
}

async function getPage(): Promise<Page> {
  if (!browser) {
    await mkdir(PROFILE, { recursive: true });
    browser = await chromium.launchPersistentContext(PROFILE, {
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    }).then(async (ctx) => {
      page = ctx.pages()[0] ?? (await ctx.newPage());
      return ctx as unknown as Browser;
    });
  }
  if (!page) page = await (browser as unknown as { newPage: () => Promise<Page> }).newPage();
  return page;
}

const app = Fastify({ logger: false });

app.addHook('preHandler', async (req, reply) => {
  if (req.url === '/health' || req.url.startsWith('/v1/heartbeat')) return;
  if (!auth(req)) return reply.status(401).send({ error: 'unauthorized' });
});

app.get('/health', async () => ({ ok: true, service: 'guest-agent', uptime: process.uptime() }));

app.get('/v1/heartbeat', async () => ({ ok: true, ts: Date.now(), uptime: process.uptime() }));

app.get('/v1/processes', async () => {
  const listed = await new Promise<{ exitCode: number; stdout: string }>((resolve) => {
    const child = spawn('ps', ['-eo', 'pid,comm,etime'], { env: process.env });
    let stdout = '';
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
    });
    child.on('close', (code) => resolve({ exitCode: code ?? 1, stdout }));
    child.on('error', () => resolve({ exitCode: 1, stdout: '' }));
  });
  return { processes: listed.stdout.split('\n').slice(0, 80) };
});

app.post('/v1/exec', async (req, reply) => {
  const body = req.body as { command: string; cwd?: string; timeoutMs?: number };
  const cwd = body.cwd && body.cwd.startsWith('/workspace') ? body.cwd : WORKSPACE;
  const child = spawn('bash', ['-lc', body.command], { cwd, env: { ...process.env, HOME: '/home/openbot' } });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d: Buffer) => {
    stdout += d.toString();
  });
  child.stderr.on('data', (d: Buffer) => {
    stderr += d.toString();
  });
  const exitCode: number = await new Promise((resolveExit) => {
    const t = setTimeout(() => child.kill('SIGKILL'), body.timeoutMs ?? 60000);
    child.on('close', (code) => {
      clearTimeout(t);
      resolveExit(code ?? 1);
    });
  });
  return { exitCode, stdout: stdout.slice(0, 20000), stderr: stderr.slice(0, 8000) };
});

app.get('/v1/fs', async (req) => {
  const q = req.query as { path?: string; list?: string };
  const path = assertPath(q.path || WORKSPACE);
  const st = await stat(path);
  if (st.isDirectory() || q.list) {
    const entries = await readdir(path).catch(() => []);
    return { path, isDir: true, entries, content: entries.join('\n') };
  }
  const content = await readFile(path, 'utf8');
  return { path, content };
});

app.put('/v1/fs', async (req) => {
  const body = req.body as { path: string; content: string };
  const path = assertPath(body.path);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body.content, 'utf8');
  return { ok: true };
});

app.get('/v1/screenshot', async (_req, reply) => {
  try {
    const p = await getPage();
    const buf = await p.screenshot({ type: 'jpeg', quality: 55 });
    reply.header('content-type', 'application/octet-stream');
    return reply.send(buf);
  } catch {
    reply.header('content-type', 'image/svg+xml');
    return reply.send(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="100%" height="100%" fill="#111"/><text x="40" y="250" fill="#14B8A6" font-size="20">Guest display (browser not launched)</text></svg>`,
      ),
    );
  }
});

app.post('/v1/browser', async (req) => {
  const body = req.body as { action: string; params: Record<string, string> };
  const p = await getPage();
  switch (body.action) {
    case 'open':
    case 'navigate':
      if (body.params.url) await p.goto(body.params.url, { waitUntil: 'domcontentloaded' });
      break;
    case 'back':
      await p.goBack();
      break;
    case 'forward':
      await p.goForward();
      break;
    case 'reload':
      await p.reload();
      break;
    case 'click':
      if (body.params.selector) await p.click(body.params.selector);
      break;
    case 'type':
      if (body.params.selector) await p.fill(body.params.selector, body.params.text ?? '');
      break;
    case 'select':
      if (body.params.selector) await p.selectOption(body.params.selector, body.params.value ?? '');
      break;
    case 'scroll':
      await p.mouse.wheel(Number(body.params.x ?? 0), Number(body.params.y ?? 400));
      break;
    case 'wait':
      if (body.params.selector) await p.waitForSelector(body.params.selector, { timeout: Number(body.params.timeoutMs ?? 10000) });
      break;
    case 'close':
      await browser?.close();
      browser = undefined;
      page = undefined;
      return { ok: true };
    default:
      break;
  }
  const visibleText = ((await p.innerText('body').catch(() => '')) || '').slice(0, 4000);
  const elements: { ref: string; role: string; name: string }[] = [];
  const buttons = await p.locator('button, a, input, [role]').all();
  for (const [i, el] of buttons.slice(0, 80).entries()) {
    elements.push({
      ref: `e${i}`,
      role: (await el.getAttribute('role')) || (await el.evaluate((n) => n.tagName.toLowerCase())),
      name: ((await el.innerText().catch(() => '')) || (await el.getAttribute('aria-label')) || '').slice(0, 80),
    });
  }
  return {
    url: p.url(),
    title: await p.title(),
    viewport: p.viewportSize() ?? { width: 1280, height: 720 },
    visibleText,
    elements,
  };
});

app.post('/v1/browser/clear-state', async () => {
  await browser?.close();
  browser = undefined;
  page = undefined;
  return { ok: true };
});

await mkdir(WORKSPACE, { recursive: true });
await app.listen({ port: PORT, host: '0.0.0.0' });
console.log(`guest-agent on ${PORT}`);
