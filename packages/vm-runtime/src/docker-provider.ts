import type {
  ComputeProvider,
  ExecRequest,
  ExecResult,
  FileStat,
  Snapshot,
  SnapshotKind,
  VmCreateSpec,
  VmInstance,
} from "./compute-provider";
import { GUEST_LISTEN_PORT } from "./guest-protocol";

/**
 * Phase 3 implementation. Talks to the Docker Engine through the
 * socket-proxy (never the raw socket from worker/api).
 *
 * Isolation applied on every create():
 *   - User 1000:1000 (non-root)
 *   - CapDrop ALL, no-new-privileges
 *   - named volume for PERSISTENT /workspace; anonymous for EPHEMERAL
 *   - no host bind-mounts, no docker.sock in the guest
 *   - network: none | control+proxy | control+egress
 */
export class DockerProvider implements ComputeProvider {
  readonly id = "docker" as const;

  constructor(
    private readonly dockerHost: string = process.env.DOCKER_HOST ??
      "tcp://docker-socket-proxy:2375",
    private readonly guestImage: string = process.env.OPENBOT_VM_IMAGE ??
      "openbot-guest:dev",
  ) {}

  async create(spec: VmCreateSpec): Promise<VmInstance> {
    const networkMode = networkFor(spec.networkPolicy);
    const volumeName =
      spec.persistence === "PERSISTENT" ? `openbot-vm-${spec.vmId}` : undefined;

    void this.dockerHost;
    void this.guestImage;
    void networkMode;
    void volumeName;
    void GUEST_LISTEN_PORT;

    // HostConfig (applied by dockerode / Engine API in Phase 3 wiring):
    // {
    //   Memory: spec.limits.memoryBytes,
    //   NanoCpus: spec.limits.nanoCpus,
    //   PidsLimit: spec.limits.pidsLimit,
    //   CapDrop: ["ALL"],
    //   SecurityOpt: ["no-new-privileges:true"],
    //   Privileged: false,
    //   Binds: [],
    //   NetworkMode: networkMode.primary,
    //   RestartPolicy: { Name: spec.persistence === "PERSISTENT" ? "unless-stopped" : "no" },
    //   ExtraHosts: [],
    // }
    // Labels: openbot.vm_id, openbot.organization_id, openbot.managed=true
    throw new Error("DockerProvider.create wiring lands in Phase 3");
  }

  async start(_vmId: string): Promise<void> {
    throw new Error("DockerProvider.start wiring lands in Phase 3");
  }
  async stop(_vmId: string): Promise<void> {
    throw new Error("DockerProvider.stop wiring lands in Phase 3");
  }
  async restart(vmId: string): Promise<void> {
    await this.stop(vmId);
    await this.start(vmId);
  }
  async destroy(_vmId: string): Promise<void> {
    throw new Error("DockerProvider.destroy wiring lands in Phase 3");
  }
  async inspect(_vmId: string): Promise<VmInstance> {
    throw new Error("DockerProvider.inspect wiring lands in Phase 3");
  }
  async heartbeat(_vmId: string): Promise<{ healthy: boolean; at: Date }> {
    throw new Error("DockerProvider.heartbeat wiring lands in Phase 3");
  }
  async snapshot(
    _vmId: string,
    _kind: SnapshotKind,
    _reason: string,
  ): Promise<Snapshot> {
    throw new Error("DockerProvider.snapshot wiring lands in Phase 3");
  }
  async restore(_vmId: string, _snapshotId: string): Promise<void> {
    throw new Error("DockerProvider.restore wiring lands in Phase 3");
  }
  async exec(_vmId: string, _request: ExecRequest): Promise<ExecResult> {
    throw new Error("DockerProvider.exec wiring lands in Phase 3");
  }
  async listDir(_vmId: string, _guestPath: string): Promise<FileStat[]> {
    throw new Error("DockerProvider.listDir wiring lands in Phase 3");
  }
  async readFile(_vmId: string, _guestPath: string): Promise<Buffer> {
    throw new Error("DockerProvider.readFile wiring lands in Phase 3");
  }
  async writeFile(
    _vmId: string,
    _guestPath: string,
    _content: Buffer,
  ): Promise<void> {
    throw new Error("DockerProvider.writeFile wiring lands in Phase 3");
  }
  async screenshot(_vmId: string): Promise<Buffer> {
    throw new Error("DockerProvider.screenshot wiring lands in Phase 3");
  }
  async ptyEndpoint(_vmId: string): Promise<{ url: string }> {
    throw new Error("DockerProvider.ptyEndpoint wiring lands in Phase 3");
  }
}

export function networkFor(policy: VmCreateSpec["networkPolicy"]): {
  primary: string;
  extra: string[];
} {
  switch (policy) {
    case "NO_NETWORK":
      return { primary: "openbot-control", extra: [] };
    case "ALLOWLIST_ONLY":
      return { primary: "openbot-control", extra: ["openbot-proxy"] };
    case "FULL_OUTBOUND":
      return { primary: "openbot-control", extra: ["openbot-egress"] };
    case "CUSTOM":
      return { primary: "openbot-control", extra: ["openbot-proxy"] };
  }
}
