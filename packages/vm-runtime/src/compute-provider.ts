export type NetworkPolicy =
  | "NO_NETWORK"
  | "ALLOWLIST_ONLY"
  | "FULL_OUTBOUND"
  | "CUSTOM";

export type PersistenceMode = "PERSISTENT" | "EPHEMERAL";

export type VmProviderId = "docker" | "firecracker";

export type VmStatus =
  | "CREATING"
  | "CREATED"
  | "BOOTING"
  | "READY"
  | "RUNNING"
  | "IDLE"
  | "SUSPENDING"
  | "SUSPENDED"
  | "RESUMING"
  | "STOPPING"
  | "STOPPED"
  | "DESTROYING"
  | "DESTROYED"
  | "ERROR"
  | "UNHEALTHY";

export type SnapshotKind = "TASK_STATE" | "VOLUME_ARCHIVE" | "IMAGE_COMMIT";

export interface VmResourceLimits {
  nanoCpus: number;
  memoryBytes: number;
  diskBytes: number;
  pidsLimit: number;
}

export interface VmCreateSpec {
  organizationId: string;
  vmId: string;
  name: string;
  imageRef: string;
  persistence: PersistenceMode;
  networkPolicy: NetworkPolicy;
  domainAllowlist: string[];
  limits: VmResourceLimits;
  labels: Record<string, string>;
  /** Injected as a one-time boot token; never a host bind-mount. */
  bootToken: string;
}

export interface VmInstance {
  vmId: string;
  provider: VmProviderId;
  status: VmStatus;
  runtimeId: string | null;
  guestAgentUrl: string | null;
  volumeName: string | null;
}

export interface ExecRequest {
  command: string[];
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  stdin?: string;
}

export interface ExecResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

export interface FileStat {
  path: string;
  type: "file" | "directory" | "symlink" | "other";
  sizeBytes: number;
  modifiedAt: string;
}

export interface Snapshot {
  snapshotId: string;
  kind: SnapshotKind;
  imageRef?: string;
  storageKey?: string;
}

export const VM_TRANSITIONS: Record<VmStatus, readonly VmStatus[]> = {
  CREATING: ["CREATED", "ERROR", "DESTROYING"],
  CREATED: ["BOOTING", "DESTROYING"],
  BOOTING: ["READY", "UNHEALTHY", "ERROR", "STOPPING"],
  READY: ["RUNNING", "IDLE", "STOPPING", "SUSPENDING", "UNHEALTHY"],
  RUNNING: ["IDLE", "STOPPING", "SUSPENDING", "UNHEALTHY", "ERROR"],
  IDLE: ["RUNNING", "STOPPING", "SUSPENDING", "UNHEALTHY"],
  SUSPENDING: ["SUSPENDED", "ERROR"],
  SUSPENDED: ["RESUMING", "DESTROYING"],
  RESUMING: ["READY", "RUNNING", "ERROR", "UNHEALTHY"],
  STOPPING: ["STOPPED", "ERROR"],
  STOPPED: ["BOOTING", "DESTROYING"],
  DESTROYING: ["DESTROYED", "ERROR"],
  DESTROYED: [],
  ERROR: ["BOOTING", "STOPPING", "DESTROYING"],
  UNHEALTHY: ["READY", "BOOTING", "STOPPING", "ERROR"],
};

export function canTransition(from: VmStatus, to: VmStatus): boolean {
  return VM_TRANSITIONS[from].includes(to);
}

/**
 * ComputeProvider is the only VM surface the agent runtime may use.
 * Implementations must never expose host filesystem paths to callers.
 */
export interface ComputeProvider {
  readonly id: VmProviderId;

  create(spec: VmCreateSpec): Promise<VmInstance>;
  start(vmId: string): Promise<void>;
  stop(vmId: string): Promise<void>;
  restart(vmId: string): Promise<void>;
  destroy(vmId: string): Promise<void>;

  inspect(vmId: string): Promise<VmInstance>;
  heartbeat(vmId: string): Promise<{ healthy: boolean; at: Date }>;

  snapshot(vmId: string, kind: SnapshotKind, reason: string): Promise<Snapshot>;
  restore(vmId: string, snapshotId: string): Promise<void>;

  exec(vmId: string, request: ExecRequest): Promise<ExecResult>;
  listDir(vmId: string, guestPath: string): Promise<FileStat[]>;
  readFile(vmId: string, guestPath: string): Promise<Buffer>;
  writeFile(vmId: string, guestPath: string, content: Buffer): Promise<void>;
  screenshot(vmId: string): Promise<Buffer>;

  /**
   * Returns the guest PTY websocket URL. The API proxies this after
   * authenticating the user; browsers never talk to the guest directly.
   */
  ptyEndpoint(vmId: string): Promise<{ url: string }>;
}

export class ProviderUnimplementedError extends Error {
  constructor(provider: VmProviderId, phase: number) {
    super(
      `${provider} is not implemented until Phase ${phase}. Set OPENBOT_VM_PROVIDER=docker.`,
    );
    this.name = "ProviderUnimplementedError";
  }
}
