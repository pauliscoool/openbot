/**
 * Guest agent protocol (inside each VM container).
 *
 * Transport:
 *   HTTP/JSON  — RPCs (exec, fs, processes, screenshot, health)
 *   WebSocket  — PTY stream, optional screenshot push
 *
 * Auth: Authorization: Bearer <guest_token>
 * Token is minted by vm-runtime, stored as a hash in virtual_computers.guest_token_hash,
 * and delivered via a one-time boot handshake — never a host bind-mount.
 *
 * Path sandbox: all filesystem methods are rooted at ALLOWED_ROOTS
 * (default /workspace and /home/openbot). `..` and absolute escapes are rejected.
 */

export const GUEST_PROTOCOL_VERSION = 1;
export const GUEST_LISTEN_PORT = 7443;
export const ALLOWED_ROOTS = ["/workspace", "/home/openbot"] as const;

export type GuestRpcMethod =
  | "health"
  | "exec"
  | "fs.list"
  | "fs.stat"
  | "fs.read"
  | "fs.write"
  | "fs.delete"
  | "fs.mkdir"
  | "process.list"
  | "process.kill"
  | "screenshot"
  | "env.info";

export interface GuestRequest<T = unknown> {
  v: typeof GUEST_PROTOCOL_VERSION;
  id: string;
  method: GuestRpcMethod;
  params: T;
}

export interface GuestResponse<T = unknown> {
  v: typeof GUEST_PROTOCOL_VERSION;
  id: string;
  ok: boolean;
  result?: T;
  error?: { code: string; message: string };
}

export interface GuestHealth {
  status: "ok" | "degraded";
  protocol: number;
  uptimeMs: number;
  user: string;
  workspace: string;
}

export interface GuestExecParams {
  command: string[];
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  stdin?: string;
}

export interface GuestPtyClientMessage {
  type: "input" | "resize" | "signal";
  data?: string;
  cols?: number;
  rows?: number;
  signal?: string;
}

export interface GuestPtyServerMessage {
  type: "output" | "exit" | "error";
  data?: string;
  exitCode?: number;
  message?: string;
}

export const GUEST_HTTP_ROUTES = {
  health: "GET /v1/health",
  exec: "POST /v1/exec",
  fsList: "GET /v1/fs/list?path=",
  fsStat: "GET /v1/fs/stat?path=",
  fsRead: "GET /v1/fs/read?path=",
  fsWrite: "PUT /v1/fs/write?path=",
  fsDelete: "DELETE /v1/fs?path=",
  fsMkdir: "POST /v1/fs/mkdir",
  processList: "GET /v1/processes",
  processKill: "POST /v1/processes/:pid/kill",
  screenshot: "GET /v1/screenshot",
  envInfo: "GET /v1/env",
  pty: "GET /v1/pty (websocket)",
} as const;

/**
 * Control-plane → guest only. The guest does not dial the API
 * (no API credentials in the VM; heartbeat is polled by vm-runtime).
 */
export const GUEST_BOOTSTRAP = {
  env: ["OPENBOT_BOOT_TOKEN", "OPENBOT_CONTROL_URL", "OPENBOT_VM_ID"],
  exchange: "POST {OPENBOT_CONTROL_URL}/internal/guest/bootstrap",
  result: ["guestToken", "allowedRoots"],
} as const;
