import type { AgentEnvelope } from '@openbot/shared';

/**
 * Multi-agent coordinator (Phase 7). Interface only in Phases 1–5.
 */
export interface Coordinator {
  delegate(envelope: AgentEnvelope): Promise<{ taskId: string }>;
  handoff(fromTaskId: string, toAgentId: string): Promise<void>;
}

export class OrchestrationNotEnabledError extends Error {
  constructor() {
    super('Multi-agent orchestration is not enabled in this build (Phase 7).');
    this.name = 'OrchestrationNotEnabledError';
  }
}

export const coordinator: Coordinator = {
  async delegate() {
    throw new OrchestrationNotEnabledError();
  },
  async handoff() {
    throw new OrchestrationNotEnabledError();
  },
};
