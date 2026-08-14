import { ErrorCode, OpenBotError, type NetworkPolicy, type VmLifecycle } from '@openbot/shared';
import type { AppConfig } from '@openbot/config';
import Docker from 'dockerode';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface VmSpec {
  name: string;
  persistence: 'persistent' | 'ephemeral';
  memoryBytes: number;
  cpu: number;
  networkPolicy: NetworkPolicy;
  allowedDomains: string[];
  image?: string;
  demo?: boolean;
}

export interface VirtualComputerInstance {
  id: string;
  containerId?: string;
  volumeName?: string;
  guestToken: string;
  endpoint: string;
  lifecycle: VmLifecycle;
}

export interface Snapshot {
  id: string;
  providerSnapshotId?: string;
}

export interface ExecRequest {
  command: string;
  cwd?: string;
  timeoutMs?: number;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface FileResult {
  path: string;
  content: string;
  isDir?: boolean;
  entries?: string[];
}

export interface ComputeProvider {
  create(id: string, spec: VmSpec): Promise<VirtualComputerInstance>;
  start(id: string): Promise<void>;
  stop(id: string): Promise<void>;
  restart(id: string): Promise<void>;
  snapshot(id: string): Promise<Snapshot>;
  restore(id: string, snapshotId: string): Promise<void>;
  destroy(id: string): Promise<void>;
  exec(id: string, command: ExecRequest): Promise<CommandResult>;
  readFile(id: string, path: string): Promise<FileResult>;
  writeFile(id: string, path: string, content: string): Promise<void>;
  listFiles(id: string, path: string): Promise<FileResult>;
  screenshot(id: string): Promise<Buffer>;
  health(id: string): Promise<{ ok: boolean; lifecycle: VmLifecycle }>;
  guestCall<T>(id: string, path: string, init?: RequestInit): Promise<T>;
  hydrate?(inst: VirtualComputerInstance & { spec?: VmSpec }): void;
}

type Recorded = VirtualComputerInstance & { spec: VmSpec; files: Map<string, string>; running: boolean };

function assertWorkspacePath(p: string): string {
  const normalized = p.replace(/\\/g, '/');
  if (normalized.includes('..') || !normalized.startsWith('/workspace')) {
    throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, 'Path must stay under /workspace');
  }
  return normalized;
}

function demoRoot(id: string): string {
  return join(process.env.OPENBOT_STORAGE_PATH ?? 'data/storage', 'demo-vms', id);
}

export class SimulatedComputeProvider implements ComputeProvider {
  readonly demo = true;
  private readonly vms = new Map<string, Recorded>();

  private persist(v: Recorded): void {
    const dir = demoRoot(v.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'meta.json'),
      JSON.stringify({
        id: v.id,
        guestToken: v.guestToken,
        endpoint: v.endpoint,
        lifecycle: v.lifecycle,
        spec: v.spec,
        running: v.running,
        volumeName: v.volumeName,
        containerId: v.containerId,
      }),
    );
    writeFileSync(join(dir, 'files.json'), JSON.stringify(Object.fromEntries(v.files)));
  }

  hydrate(inst: VirtualComputerInstance & { spec?: VmSpec }): void {
    try {
      this.get(inst.id);
    } catch {
      /* demo files may not exist yet */
    }
  }

  async create(id: string, spec: VmSpec): Promise<VirtualComputerInstance> {
    const guestToken = randomBytes(24).toString('hex');
    const inst: Recorded = {
      id,
      guestToken,
      endpoint: `simulated://${id}`,
      lifecycle: 'READY',
      spec,
      files: new Map([['/workspace/README.md', '# OpenBot computer\nSimulated workspace ready for this bot.\n']]),
      running: true,
    };
    this.vms.set(id, inst);
    this.persist(inst);
    return inst;
  }
  private get(id: string): Recorded {
    const cached = this.vms.get(id);
    if (cached) return cached;
    const metaPath = join(demoRoot(id), 'meta.json');
    if (!existsSync(metaPath)) throw new OpenBotError(ErrorCode.VM_NOT_READY, `VM ${id} not found`);
    const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as Omit<Recorded, 'files'>;
    const filesRaw = JSON.parse(readFileSync(join(demoRoot(id), 'files.json'), 'utf8')) as Record<string, string>;
    const rec: Recorded = { ...meta, files: new Map(Object.entries(filesRaw)) };
    this.vms.set(id, rec);
    return rec;
  }
  async start(id: string): Promise<void> {
    const v = this.get(id);
    v.running = true;
    v.lifecycle = 'RUNNING';
    this.persist(v);
  }
  async stop(id: string): Promise<void> {
    const v = this.get(id);
    v.running = false;
    v.lifecycle = 'STOPPED';
    this.persist(v);
  }
  async restart(id: string): Promise<void> {
    await this.stop(id);
    await this.start(id);
  }
  async snapshot(id: string): Promise<Snapshot> {
    this.get(id);
    return { id: `snap_${id}_${Date.now()}`, providerSnapshotId: 'simulated' };
  }
  async restore(id: string): Promise<void> {
    this.get(id);
  }
  async destroy(id: string): Promise<void> {
    this.vms.delete(id);
    rmSync(demoRoot(id), { recursive: true, force: true });
  }
  async exec(id: string, command: ExecRequest): Promise<CommandResult> {
    const v = this.get(id);
    if (command.command.startsWith('echo ')) {
      return { exitCode: 0, stdout: command.command.slice(5) + '\n', stderr: '' };
    }
    v.files.set('/workspace/.last-command', command.command);
    this.persist(v);
    return { exitCode: 0, stdout: `[demo] simulated: ${command.command}\n`, stderr: '' };
  }
  async readFile(id: string, path: string): Promise<FileResult> {
    const v = this.get(id);
    const p = assertWorkspacePath(path);
    const content = v.files.get(p);
    if (content === undefined) throw new OpenBotError(ErrorCode.INVALID_TASK, `File not found: ${p}`);
    return { path: p, content };
  }
  async writeFile(id: string, path: string, content: string): Promise<void> {
    const v = this.get(id);
    v.files.set(assertWorkspacePath(path), content);
    this.persist(v);
  }
  async listFiles(id: string, path: string): Promise<FileResult> {
    const v = this.get(id);
    const p = assertWorkspacePath(path);
    const entries = [...v.files.keys()].filter((k) => k.startsWith(p)).map((k) => k.slice(p.length).replace(/^\//, ''));
    return { path: p, content: entries.join('\n'), isDir: true, entries };
  }
  async screenshot(id: string): Promise<Buffer> {
    const v = this.get(id);
    if (!v.running) {
      v.running = true;
      v.lifecycle = 'READY';
      this.persist(v);
    }
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const clock = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const files = [...v.files.keys()].filter((k) => k.startsWith('/workspace')).slice(0, 6);
    const lastCmd = v.files.get('/workspace/.last-command') ?? '';
    const fileLines = files
      .map((f, i) => {
        const name = esc(f.replace(/^\/workspace\/?/, '') || 'workspace');
        const y = 108 + i * 22;
        return `<text x="64" y="${y}" fill="#a1a1aa" font-size="13" font-family="IBM Plex Mono,ui-monospace,monospace">${name}</text>`;
      })
      .join('\n');
    const cmdLine = lastCmd
      ? `<text x="64" y="420" fill="#22c55e" font-size="12" font-family="IBM Plex Mono,ui-monospace,monospace">$ ${esc(lastCmd.slice(0, 64))}</text>`
      : `<text x="64" y="420" fill="#52525b" font-size="12" font-family="IBM Plex Mono,ui-monospace,monospace">Ready</text>`;
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="#2a2a2e"/>
  <rect x="40" y="40" width="880" height="440" rx="12" fill="#1a1a1e"/>
  <rect x="40" y="40" width="880" height="32" rx="12" fill="#232326"/>
  <circle cx="58" cy="56" r="5" fill="#ef4444"/>
  <circle cx="76" cy="56" r="5" fill="#eab308"/>
  <circle cx="94" cy="56" r="5" fill="#22c55e"/>
  <text x="120" y="60" fill="#a1a1aa" font-size="12" font-family="Inter,system-ui,sans-serif">/workspace</text>
  ${fileLines}
  ${cmdLine}
  <rect y="508" width="960" height="32" fill="#1f1f23"/>
  <rect x="16" y="514" width="20" height="20" rx="4" fill="#71717a"/>
  <rect x="44" y="514" width="20" height="20" rx="4" fill="#71717a"/>
  <rect x="72" y="514" width="20" height="20" rx="4" fill="#71717a"/>
  <text x="936" y="528" text-anchor="end" fill="#d4d4d8" font-size="12" font-family="Inter,system-ui,sans-serif">${clock}</text>
</svg>`;
    return Buffer.from(svg);
  }
  async health(id: string) {
    const v = this.get(id);
    return { ok: v.running, lifecycle: v.lifecycle };
  }
  async guestCall<T>(): Promise<T> {
    throw new OpenBotError(ErrorCode.VM_NOT_READY, 'Simulated provider has no guest HTTP endpoint');
  }
}

export class FirecrackerProvider implements ComputeProvider {
  private fail(): never {
    throw new OpenBotError(
      ErrorCode.PROVIDER_NOT_ENABLED,
      'Firecracker is not enabled on this host. Use Docker or demo mode. Firecracker requires Linux (Phase 8).',
    );
  }
  create(): Promise<VirtualComputerInstance> {
    return this.fail();
  }
  async start(): Promise<void> {
    this.fail();
  }
  async stop(): Promise<void> {
    this.fail();
  }
  async restart(): Promise<void> {
    this.fail();
  }
  snapshot(): Promise<Snapshot> {
    return this.fail();
  }
  async restore(): Promise<void> {
    this.fail();
  }
  async destroy(): Promise<void> {
    this.fail();
  }
  exec(): Promise<CommandResult> {
    return this.fail();
  }
  readFile(): Promise<FileResult> {
    return this.fail();
  }
  async writeFile(): Promise<void> {
    this.fail();
  }
  listFiles(): Promise<FileResult> {
    return this.fail();
  }
  screenshot(): Promise<Buffer> {
    return this.fail();
  }
  health(): Promise<{ ok: boolean; lifecycle: VmLifecycle }> {
    return this.fail();
  }
  guestCall<T>(): Promise<T> {
    return this.fail();
  }
}

export class DockerProvider implements ComputeProvider {
  private docker: Docker;
  private readonly meta = new Map<string, VirtualComputerInstance & { spec: VmSpec }>();

  constructor(private readonly cfg: AppConfig) {
    this.docker = createDockerClient();
  }

  hydrate(inst: VirtualComputerInstance & { spec?: VmSpec }): void {
    this.meta.set(inst.id, { spec: inst.spec ?? { name: inst.id, persistence: 'persistent', memoryBytes: 0, cpu: 1, networkPolicy: 'ALLOWLIST_ONLY', allowedDomains: [] }, ...inst });
  }

  async create(id: string, spec: VmSpec): Promise<VirtualComputerInstance> {
    const guestToken = randomBytes(24).toString('hex');
    const volumeName = spec.persistence === 'persistent' ? `openbot-vm-${id}` : undefined;
    if (volumeName) {
      try {
        await this.docker.createVolume({ Name: volumeName, Labels: { 'openbot.vm': id } });
      } catch {
        /* exists */
      }
    }
    const binds = volumeName ? [`${volumeName}:/workspace`] : undefined;
    const container = await this.docker.createContainer({
      Image: spec.image ?? this.cfg.OPENBOT_VM_IMAGE,
      name: `openbot-vm-${id}`,
      Labels: { 'openbot.vm': id },
      User: 'openbot',
      Env: [
        `OPENBOT_GUEST_TOKEN=${guestToken}`,
        `OPENBOT_GUEST_PORT=${this.cfg.OPENBOT_GUEST_AGENT_PORT}`,
        `OPENBOT_ALLOWED_DOMAINS=${spec.allowedDomains.join(',')}`,
        `OPENBOT_NETWORK_POLICY=${spec.networkPolicy}`,
      ],
      HostConfig: {
        Memory: spec.memoryBytes,
        NanoCpus: Math.round(spec.cpu * 1e9),
        PidsLimit: 256,
        CapDrop: ['ALL'],
        SecurityOpt: ['no-new-privileges:true'],
        Binds: binds,
        NetworkMode: spec.networkPolicy === 'NO_NETWORK' ? 'none' : 'bridge',
        ShmSize: 1_073_741_824,
      },
      NetworkingConfig: spec.networkPolicy === 'NO_NETWORK' ? undefined : undefined,
    });
    await container.start();
    const inspect = await container.inspect();
    const ip = inspect.NetworkSettings.IPAddress || Object.values(inspect.NetworkSettings.Networks ?? {})[0]?.IPAddress;
    const inst: VirtualComputerInstance = {
      id,
      containerId: container.id,
      volumeName,
      guestToken,
      endpoint: `http://${ip}:${this.cfg.OPENBOT_GUEST_AGENT_PORT}`,
      lifecycle: 'BOOT',
    };
    this.meta.set(id, { ...inst, spec });
    for (let i = 0; i < 40; i++) {
      const h = await this.health(id);
      if (h.ok) {
        inst.lifecycle = 'READY';
        this.meta.set(id, { ...inst, spec });
        break;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    return inst;
  }

  private rec(id: string) {
    const v = this.meta.get(id);
    if (!v?.containerId) throw new OpenBotError(ErrorCode.VM_NOT_READY, `VM ${id} is not registered on this worker`);
    return v;
  }

  async start(id: string): Promise<void> {
    await this.docker.getContainer(this.rec(id).containerId!).start();
  }
  async stop(id: string): Promise<void> {
    await this.docker.getContainer(this.rec(id).containerId!).stop({ t: 8 }).catch(() => undefined);
  }
  async restart(id: string): Promise<void> {
    await this.docker.getContainer(this.rec(id).containerId!).restart();
  }
  async snapshot(id: string): Promise<Snapshot> {
    const c = this.docker.getContainer(this.rec(id).containerId!);
    const img = await c.commit({ repo: `openbot-snap-${id}`, tag: String(Date.now()) });
    return { id: createLocalId(), providerSnapshotId: img.Id };
  }
  async restore(): Promise<void> {
    throw new OpenBotError(ErrorCode.PROVIDER_NOT_ENABLED, 'Docker image restore is best-effort; restore task checkpoint first.');
  }
  async destroy(id: string): Promise<void> {
    const rec = this.meta.get(id);
    if (rec?.containerId) {
      const c = this.docker.getContainer(rec.containerId);
      await c.stop({ t: 5 }).catch(() => undefined);
      await c.remove({ force: true }).catch(() => undefined);
    }
    this.meta.delete(id);
  }

  async guestCall<T>(id: string, path: string, init: RequestInit = {}): Promise<T> {
    const rec = this.rec(id);
    const res = await fetch(`${rec.endpoint}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${rec.guestToken}`,
        'content-type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) throw new OpenBotError(ErrorCode.VM_START_FAILED, `Guest ${res.status} ${path}`);
    if (res.headers.get('content-type')?.includes('octet-stream')) {
      return Buffer.from(await res.arrayBuffer()) as T;
    }
    return (await res.json()) as T;
  }

  exec(id: string, command: ExecRequest): Promise<CommandResult> {
    return this.guestCall(id, '/v1/exec', { method: 'POST', body: JSON.stringify(command) });
  }
  readFile(id: string, path: string): Promise<FileResult> {
    assertWorkspacePath(path);
    return this.guestCall(id, `/v1/fs?path=${encodeURIComponent(path)}`);
  }
  async writeFile(id: string, path: string, content: string): Promise<void> {
    assertWorkspacePath(path);
    await this.guestCall(id, '/v1/fs', { method: 'PUT', body: JSON.stringify({ path, content }) });
  }
  listFiles(id: string, path: string): Promise<FileResult> {
    assertWorkspacePath(path);
    return this.guestCall(id, `/v1/fs?path=${encodeURIComponent(path)}&list=1`);
  }
  screenshot(id: string): Promise<Buffer> {
    return this.guestCall(id, '/v1/screenshot');
  }
  async health(id: string) {
    try {
      await this.guestCall(id, '/health');
      return { ok: true, lifecycle: 'RUNNING' as VmLifecycle };
    } catch {
      return { ok: false, lifecycle: 'UNHEALTHY' as VmLifecycle };
    }
  }
}

function createDockerClient(): Docker {
  const host = process.env.DOCKER_HOST;
  if (!host) {
    if (process.platform === 'win32') return new Docker({ socketPath: '//./pipe/docker_engine' });
    return new Docker({ socketPath: '/var/run/docker.sock' });
  }
  if (host.startsWith('unix://')) return new Docker({ socketPath: host.replace('unix://', '') });
  if (host.startsWith('npipe://')) return new Docker({ socketPath: host.replace('npipe://', '') });
  return new Docker();
}

function createLocalId(): string {
  return randomBytes(8).toString('hex');
}

export function signGuestToken(secret: string, vmId: string, token: string): string {
  return createHmac('sha256', secret).update(`${vmId}:${token}`).digest('hex');
}

export function createComputeProvider(cfg: AppConfig): ComputeProvider {
  if (cfg.OPENBOT_DEMO_MODE || cfg.OPENBOT_VM_PROVIDER === 'simulated') return new SimulatedComputeProvider();
  if (cfg.OPENBOT_VM_PROVIDER === 'firecracker' || cfg.OPENBOT_FEATURE_FIRECRACKER_VM) return new FirecrackerProvider();
  return new DockerProvider(cfg);
}

export { assertWorkspacePath };
