import { describe, expect, it } from 'vitest';
import { redact } from './index.js';

describe('redaction', () => {
  it('strips api keys', () => {
    const out = redact({ apiKey: 'sk-live-secret', nested: { password: 'x' }, ok: 1 }) as Record<string, unknown>;
    expect(out.apiKey).toBe('[redacted]');
    expect((out.nested as Record<string, unknown>).password).toBe('[redacted]');
    expect(out.ok).toBe(1);
  });
});
