/** DEFERRED — Phase 9. MCP tools still pass OpenBot's permission engine. */
export const MCP_PHASE = 9 as const;
export interface McpServerRef {
  name: string;
  transport: "stdio" | "sse" | "http";
  command?: string;
  url?: string;
}
export interface McpClient {
  connect(_server: McpServerRef): Promise<void>;
  listTools(): Promise<Array<{ name: string; description: string }>>;
}
