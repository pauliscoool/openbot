/** DEFERRED — Phase 9. OAuth tokens never stored in the browser. */
export const CONNECTORS_PHASE = 9 as const;
export interface Connector {
  id: string;
  provider: string;
  disconnect(): Promise<void>;
}
export interface ConnectorRegistry {
  list(_organizationId: string): Promise<Connector[]>;
}
