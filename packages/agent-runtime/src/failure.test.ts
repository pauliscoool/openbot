import { describe, expect, it } from 'vitest';
import { backoffMs, classifyFailure, RETRYABLE } from './loop-detect.js';
import { OpenBotError, ErrorCode } from '@openbot/shared';

describe('failure injection', () => {
  it('does not retry FATAL errors', () => {
    expect(RETRYABLE.includes(classifyFailure(new Error('fatal invariant')))).toBe(false);
    expect(RETRYABLE.includes(classifyFailure(new OpenBotError(ErrorCode.INVALID_TASK, 'bad')))).toBe(false);
  });

  it('retries timeouts and VM failures', () => {
    expect(classifyFailure(new Error('timeout'))).toBe('TRANSIENT');
    expect(classifyFailure(new Error('docker guest down'))).toBe('ENVIRONMENT');
    expect(RETRYABLE.includes('TRANSIENT')).toBe(true);
    expect(RETRYABLE.includes('ENVIRONMENT')).toBe(true);
  });

  it('caps backoff so retries are not unbounded', () => {
    expect(backoffMs(0, 400, 8000)).toBeLessThanOrEqual(8200);
    expect(backoffMs(20, 400, 8000)).toBeLessThanOrEqual(8200);
  });
});
