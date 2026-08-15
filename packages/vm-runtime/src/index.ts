import { ErrorCode, OpenBotError, type NetworkPolicy, type VmLifecycle } from '@openbot/shared';
import type { AppConfig } from '@openbot/config';
import Docker from 'dockerode';
import { createHmac, randomBytes } from 'node:crypto';
import { execFile as execFileCb } from 'node:child_process';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
  readdirSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import { join, resolve, sep, relative, dirname } from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);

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

type Recorded = VirtualComputerInstance & { spec: VmSpec; running: boolean };

function assertWorkspacePath(p: string): string {
  const normalized = p.replace(/\\/g, '/');
  if (normalized.includes('..') || !normalized.startsWith('/workspace')) {
    throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, 'Path must stay under /workspace');
  }
  return normalized;
}

function storageRoot(): string {
  return process.env.OPENBOT_STORAGE_PATH ?? 'data/storage';
}

/** On-disk root for a bot computer: `{userData}/storage/computers/{id}`. Legacy demo-vms still load. */
function computerRoot(id: string): string {
  const modern = join(storageRoot(), 'computers', id);
  const legacy = join(storageRoot(), 'demo-vms', id);
  if (existsSync(modern) || !existsSync(legacy)) return modern;
  return legacy;
}

function workspaceDir(id: string): string {
  return join(computerRoot(id), 'workspace');
}

function ensureUnderRoot(root: string, candidate: string): string {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  const rel = relative(resolvedRoot, resolved);
  if (rel.startsWith('..') || rel.includes(`..${sep}`) || resolve(resolvedRoot, rel) !== resolved) {
    throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, 'Path must stay under workspace');
  }
  return resolved;
}

function hostPathFor(id: string, virtualPath: string): string {
  const p = assertWorkspacePath(virtualPath);
  const rel = p.replace(/^\/workspace\/?/, '');
  const root = workspaceDir(id);
  mkdirSync(root, { recursive: true });
  if (!rel) return resolve(root);
  return ensureUnderRoot(root, join(root, ...rel.split('/').filter(Boolean)));
}

/**
 * Local computer workspace for desktop / demo installs.
 * Runs a real host shell (PowerShell on Windows, bash elsewhere) jailed to
 * `{OPENBOT_STORAGE_PATH}/computers/{id}/workspace` — not a cloud VM.
 * Kept as SimulatedComputeProvider for API compatibility; prefer LocalComputeProvider.
 */
export class SimulatedComputeProvider implements ComputeProvider {
  /** Historical flag — still true for installer defaults; UI should label as "Local computer". */
  readonly demo = true;
  private readonly vms = new Map<string, Recorded>();

  private persist(v: Recorded): void {
    const dir = computerRoot(v.id);
    mkdirSync(dir, { recursive: true });
    mkdirSync(workspaceDir(v.id), { recursive: true });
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
  }

  hydrate(inst: VirtualComputerInstance & { spec?: VmSpec }): void {
    try {
      this.get(inst.id);
    } catch {
      /* workspace may not exist yet */
    }
  }

  async create(id: string, spec: VmSpec): Promise<VirtualComputerInstance> {
    const guestToken = randomBytes(24).toString('hex');
    const ws = workspaceDir(id);
    mkdirSync(ws, { recursive: true });
    const readme = join(ws, 'README.md');
    if (!existsSync(readme)) {
      writeFileSync(
        readme,
        '# OpenBot local computer\n\nThis folder is this bot\'s workspace. Terminal commands run here on your machine.\n',
        'utf8',
      );
    }
    const inst: Recorded = {
      id,
      guestToken,
      endpoint: `local://${id}`,
      lifecycle: 'READY',
      spec,
      running: true,
    };
    this.vms.set(id, inst);
    this.persist(inst);
    return inst;
  }

  private get(id: string): Recorded {
    const cached = this.vms.get(id);
    if (cached) return cached;
    const metaPath = join(computerRoot(id), 'meta.json');
    if (!existsSync(metaPath)) throw new OpenBotError(ErrorCode.VM_NOT_READY, `VM ${id} not found`);
    const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as Recorded;
    const rec: Recorded = { ...meta, running: meta.running ?? true };
    // Migrate in-memory file maps from older simulated installs onto disk once.
    const legacyFiles = join(computerRoot(id), 'files.json');
    if (existsSync(legacyFiles)) {
      try {
        const filesRaw = JSON.parse(readFileSync(legacyFiles, 'utf8')) as Record<string, string>;
        for (const [vp, content] of Object.entries(filesRaw)) {
          if (!vp.startsWith('/workspace')) continue;
          const host = hostPathFor(id, vp);
          mkdirSync(dirname(host), { recursive: true });
          if (!existsSync(host)) writeFileSync(host, content, 'utf8');
        }
        unlinkSync(legacyFiles);
      } catch {
        /* ignore migration errors */
      }
    }
    mkdirSync(workspaceDir(id), { recursive: true });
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
    return { id: `snap_${id}_${Date.now()}`, providerSnapshotId: 'local' };
  }
  async restore(id: string): Promise<void> {
    this.get(id);
  }
  async destroy(id: string): Promise<void> {
    this.vms.delete(id);
    rmSync(join(storageRoot(), 'computers', id), { recursive: true, force: true });
    rmSync(join(storageRoot(), 'demo-vms', id), { recursive: true, force: true });
  }

  async exec(id: string, command: ExecRequest): Promise<CommandResult> {
    const v = this.get(id);
    if (!v.running) {
      v.running = true;
      v.lifecycle = 'READY';
      this.persist(v);
    }
    const root = workspaceDir(id);
    mkdirSync(root, { recursive: true });
    let cwd = root;
    if (command.cwd) {
      const virtual = command.cwd.startsWith('/workspace')
        ? command.cwd
        : `/workspace/${command.cwd.replace(/^\//, '')}`;
      cwd = hostPathFor(id, virtual);
      if (!existsSync(cwd) || !statSync(cwd).isDirectory()) {
        return { exitCode: 1, stdout: '', stderr: `cwd not found: ${virtual}\n` };
      }
    }
    const timeoutMs = Math.min(Math.max(command.timeoutMs ?? 60_000, 1_000), 300_000);
    const isWin = process.platform === 'win32';
    const shell = isWin ? 'powershell.exe' : '/bin/bash';
    const args = isWin
      ? ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command.command]
      : ['-lc', command.command];
    try {
      const { stdout, stderr } = await execFile(shell, args, {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          OPENBOT_COMPUTER_ID: id,
          OPENBOT_WORKSPACE: root,
        },
      });
      writeFileSync(join(root, '.last-command'), command.command, 'utf8');
      return {
        exitCode: 0,
        stdout: String(stdout ?? ''),
        stderr: String(stderr ?? ''),
      };
    } catch (err) {
      const e = err as { code?: number; killed?: boolean; stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
      writeFileSync(join(root, '.last-command'), command.command, 'utf8');
      return {
        exitCode: typeof e.code === 'number' ? e.code : 1,
        stdout: e.stdout ? String(e.stdout) : '',
        stderr: e.stderr ? String(e.stderr) : e.killed ? `Command timed out after ${timeoutMs}ms\n` : `${e.message ?? String(err)}\n`,
      };
    }
  }

  async readFile(id: string, path: string): Promise<FileResult> {
    this.get(id);
    const host = hostPathFor(id, path);
    if (!existsSync(host) || !statSync(host).isFile()) {
      throw new OpenBotError(ErrorCode.INVALID_TASK, `File not found: ${path}`);
    }
    return { path: assertWorkspacePath(path), content: readFileSync(host, 'utf8') };
  }

  async writeFile(id: string, path: string, content: string): Promise<void> {
    this.get(id);
    const host = hostPathFor(id, path);
    mkdirSync(dirname(host), { recursive: true });
    writeFileSync(host, content, 'utf8');
  }

  async listFiles(id: string, path: string): Promise<FileResult> {
    this.get(id);
    const p = assertWorkspacePath(path);
    const host = hostPathFor(id, p);
    if (!existsSync(host)) {
      mkdirSync(host, { recursive: true });
    }
    if (!statSync(host).isDirectory()) {
      return { path: p, content: '', isDir: false, entries: [] };
    }
    const entries = readdirSync(host).filter((name) => name !== '.last-command');
    return { path: p, content: entries.join('\n'), isDir: true, entries };
  }

  /** Thumbnail for cards — honest local workspace card, not a fake interactive terminal. */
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
    let entries: string[] = [];
    try {
      entries = (await this.listFiles(id, '/workspace')).entries ?? [];
    } catch {
      entries = [];
    }
    const fileLines = entries.slice(0, 8)
      .map((name, i) => {
        const y = 150 + i * 22;
        return `<text x="56" y="${y}" fill="#a1a1aa" font-size="13" font-family="IBM Plex Mono,ui-monospace,monospace">${esc(name)}</text>`;
      })
      .join('\n');
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#141418"/>
      <stop offset="100%" stop-color="#1c1c24"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <rect x="36" y="36" width="888" height="468" rx="14" fill="#0f0f12" stroke="#2e2e38"/>
  <text x="56" y="78" fill="#f4f4f5" font-size="22" font-family="Inter,system-ui,sans-serif" font-weight="600">Local workspace</text>
  <text x="56" y="106" fill="#71717a" font-size="13" font-family="Inter,system-ui,sans-serif">Terminal + browser open from this computer · files live on disk</text>
  <text x="56" y="136" fill="#52525b" font-size="12" font-family="IBM Plex Mono,ui-monospace,monospace">/workspace</text>
  ${fileLines || `<text x="56" y="150" fill="#52525b" font-size="13" font-family="IBM Plex Mono,ui-monospace,monospace">(empty)</text>`}
  <text x="56" y="470" fill="#14b8a6" font-size="13" font-family="Inter,system-ui,sans-serif">Open computer → Browser · Terminal · Files</text>
  <text x="904" y="470" text-anchor="end" fill="#71717a" font-size="12" font-family="Inter,system-ui,sans-serif">${clock}</text>
</svg>`;
    return Buffer.from(svg);
  }

  async health(id: string) {
    const v = this.get(id);
    return { ok: v.running, lifecycle: v.lifecycle };
  }

  async guestCall<T>(): Promise<T> {
    throw new OpenBotError(ErrorCode.VM_NOT_READY, 'Local computer has no guest HTTP endpoint (use Docker for guest-agent)');
  }

  /** Absolute host path for this computer's workspace (desktop tooling). */
  workspacePath(id: string): string {
    this.get(id);
    return workspaceDir(id);
  }
}

/** Alias — preferred name for the local on-disk computer provider. */
export { SimulatedComputeProvider as LocalComputeProvider };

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
  const provider = cfg.OPENBOT_VM_PROVIDER;
  if (cfg.OPENBOT_DEMO_MODE || provider === 'simulated' || provider === 'local') {
    return new SimulatedComputeProvider();
  }
  if (provider === 'firecracker' || cfg.OPENBOT_FEATURE_FIRECRACKER_VM) return new FirecrackerProvider();
  return new DockerProvider(cfg);
}

/** Provider label stored on virtual_computers / shown in UI. */
export function computeProviderLabel(cfg: AppConfig): string {
  if (cfg.OPENBOT_DEMO_MODE || cfg.OPENBOT_VM_PROVIDER === 'simulated' || cfg.OPENBOT_VM_PROVIDER === 'local') {
    return 'local';
  }
  return cfg.OPENBOT_VM_PROVIDER;
}

export { assertWorkspacePath };
