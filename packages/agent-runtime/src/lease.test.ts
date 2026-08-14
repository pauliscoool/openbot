import { describe, expect, it } from 'vitest';
import { leaseIsAvailable } from './lease.js';

describe('dual-worker leases', () => {
  it('only one worker holds an unexpired lease', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const held = { leaseOwner: 'w1', leaseExpiresAt: new Date(now.getTime() + 30_000) };
    expect(leaseIsAvailable(held, 'w1', now)).toBe(true);
    expect(leaseIsAvailable(held, 'w2', now)).toBe(false);
  });

  it('allows takeover after expiry', () => {
    const now = new Date('2026-01-01T00:00:30Z');
    const expired = { leaseOwner: 'w1', leaseExpiresAt: new Date('2026-01-01T00:00:00Z') };
    expect(leaseIsAvailable(expired, 'w2', now)).toBe(true);
  });

  it('compare-and-set admits only the first owner', () => {
    const store = { owner: null as string | null, exp: null as number | null };
    function take(id: string, now: number) {
      const row = {
        leaseOwner: store.owner,
        leaseExpiresAt: store.exp === null ? null : new Date(store.exp),
      };
      if (!leaseIsAvailable(row, id, new Date(now))) return false;
      store.owner = id;
      store.exp = now + 30_000;
      return true;
    }
    expect(take('w1', 1_000)).toBe(true);
    expect(take('w2', 1_000)).toBe(false);
    expect(take('w2', 40_000)).toBe(true);
  });
});
