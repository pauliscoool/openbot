import { describe, expect, it } from 'vitest';
import { assertWorkspacePath, SimulatedComputeProvider } from '@openbot/vm-runtime';
import { leaseIsAvailable } from '@openbot/agent-runtime';
import { evaluateToolPolicy } from '@openbot/permissions';

describe('path isolation', () => {
  it('rejects host traversal', () => {
    expect(() => assertWorkspacePath('/etc/passwd')).toThrow();
    expect(() => assertWorkspacePath('/workspace/../etc/passwd')).toThrow();
  });
});

describe('simulated computer', () => {
  it('is labeled demo and cannot escape workspace', async () => {
    const p = new SimulatedComputeProvider();
    const inst = await p.create('vm1', {
      name: 't',
      persistence: 'ephemeral',
      memoryBytes: 1,
      cpu: 1,
      networkPolicy: 'NO_NETWORK',
      allowedDomains: [],
    });
    expect(inst.endpoint.startsWith('simulated://')).toBe(true);
    await p.writeFile('vm1', '/workspace/a.txt', 'ok');
    const f = await p.readFile('vm1', '/workspace/a.txt');
    expect(f.content).toBe('ok');
    await expect(p.writeFile('vm1', '/etc/passwd', 'x')).rejects.toThrow();
  });
});

describe('permission isolation', () => {
  it('denies unauthorized tool', () => {
    const d = evaluateToolPolicy('http.request', { url: 'https://example.com' }, {
      profile: 'read-only',
      allowedTools: ['*'],
    });
    expect(d.allow).toBe(false);
  });
});

describe('leases', () => {
  it('does not let a second worker steal an unexpired lease', () => {
    const now = new Date();
    const held = { leaseOwner: 'w1', leaseExpiresAt: new Date(now.getTime() + 30_000) };
    expect(leaseIsAvailable(held, 'w1', now)).toBe(true);
    expect(leaseIsAvailable(held, 'w2', now)).toBe(false);
  });
});
