import { createHash } from 'node:crypto';
import type { FailureClass } from '@openbot/shared';

export function hashPayload(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export class LoopDetector {
  private readonly toolHashes: string[] = [];
  private readonly obsHashes: string[] = [];
  private readonly stateHashes: string[] = [];

  constructor(private readonly limit = 3) {}

  record(toolCallHash: string, observationHash: string, stateHash: string): boolean {
    this.toolHashes.push(toolCallHash);
    this.obsHashes.push(observationHash);
    this.stateHashes.push(stateHash);
    return this.stuck(this.toolHashes) || this.stuck(this.obsHashes) || this.stuck(this.stateHashes);
  }

  private stuck(arr: string[]): boolean {
    if (arr.length < this.limit) return false;
    const slice = arr.slice(-this.limit);
    return slice.every((h) => h === slice[0]);
  }
}

export function classifyFailure(err: unknown): FailureClass {
  const msg = err instanceof Error ? err.message : String(err);
  if (/abort|timeout|econnreset|temporar/i.test(msg)) return 'TRANSIENT';
  if (/auth|401|login/i.test(msg)) return 'AUTH';
  if (/permission|403|not allowed|denied/i.test(msg)) return 'PERMISSION';
  if (/invalid|zod|schema/i.test(msg)) return 'INVALID_INPUT';
  if (/not found|unavailable|404/i.test(msg)) return 'TOOL_UNAVAILABLE';
  if (/network|enotfound|econnrefused/i.test(msg)) return 'NETWORK';
  if (/vm|docker|guest/i.test(msg)) return 'ENVIRONMENT';
  if (/model|provider/i.test(msg)) return 'MODEL';
  return 'FATAL';
}

export function backoffMs(attempt: number, base = 400, cap = 8000): number {
  const exp = Math.min(cap, base * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 200);
  return exp + jitter;
}

export const RETRYABLE: FailureClass[] = ['TRANSIENT', 'NETWORK', 'TOOL_UNAVAILABLE', 'ENVIRONMENT'];
