import {
  ProviderUnimplementedError,
  type ComputeProvider,
  type ExecRequest,
  type ExecResult,
  type FileStat,
  type Snapshot,
  type SnapshotKind,
  type VmCreateSpec,
  type VmInstance,
} from "./compute-provider";

/**
 * Phase 8 stub. Firecracker needs KVM on Linux; it cannot run on
 * Docker Desktop for Windows (no /dev/kvm in the Desktop Linux VM
 * for nested Firecracker in the default configuration).
 *
 * The interface is identical to DockerProvider so agent-runtime stays
 * provider-agnostic. Every method throws until Phase 8.
 */
export class FirecrackerProvider implements ComputeProvider {
  readonly id = "firecracker" as const;

  private fail(): never {
    throw new ProviderUnimplementedError("firecracker", 8);
  }

  create(_spec: VmCreateSpec): Promise<VmInstance> {
    this.fail();
  }
  start(_vmId: string): Promise<void> {
    this.fail();
  }
  stop(_vmId: string): Promise<void> {
    this.fail();
  }
  restart(_vmId: string): Promise<void> {
    this.fail();
  }
  destroy(_vmId: string): Promise<void> {
    this.fail();
  }
  inspect(_vmId: string): Promise<VmInstance> {
    this.fail();
  }
  heartbeat(_vmId: string): Promise<{ healthy: boolean; at: Date }> {
    this.fail();
  }
  snapshot(
    _vmId: string,
    _kind: SnapshotKind,
    _reason: string,
  ): Promise<Snapshot> {
    this.fail();
  }
  restore(_vmId: string, _snapshotId: string): Promise<void> {
    this.fail();
  }
  exec(_vmId: string, _request: ExecRequest): Promise<ExecResult> {
    this.fail();
  }
  listDir(_vmId: string, _guestPath: string): Promise<FileStat[]> {
    this.fail();
  }
  readFile(_vmId: string, _guestPath: string): Promise<Buffer> {
    this.fail();
  }
  writeFile(
    _vmId: string,
    _guestPath: string,
    _content: Buffer,
  ): Promise<void> {
    this.fail();
  }
  screenshot(_vmId: string): Promise<Buffer> {
    this.fail();
  }
  ptyEndpoint(_vmId: string): Promise<{ url: string }> {
    this.fail();
  }
}
