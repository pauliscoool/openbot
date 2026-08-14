/**
 * Persistent agent memory (Phase 6). This package is an interface only in Phases 1–5.
 */
export type MemoryKind = 'short_term' | 'session' | 'long_term' | 'workspace' | 'procedural';

export interface MemoryRecord {
  id: string;
  agentId: string;
  type: MemoryKind;
  content: string;
  source: string;
  confidence: number;
  createdAt: Date;
  updatedAt: Date;
  lastUsedAt?: Date;
  expiresAt?: Date;
}

export interface MemoryStore {
  retrieve(agentId: string, query: string, limit?: number): Promise<MemoryRecord[]>;
  save(record: Omit<MemoryRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<MemoryRecord>;
  forget(id: string): Promise<void>;
}

export class MemoryNotEnabledError extends Error {
  constructor() {
    super('Persistent memory is not enabled in this build (Phase 6).');
    this.name = 'MemoryNotEnabledError';
  }
}

export const memory: MemoryStore = {
  async retrieve() {
    throw new MemoryNotEnabledError();
  },
  async save() {
    throw new MemoryNotEnabledError();
  },
  async forget() {
    throw new MemoryNotEnabledError();
  },
};
