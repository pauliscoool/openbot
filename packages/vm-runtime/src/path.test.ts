import { describe, expect, it } from 'vitest';
import { assertWorkspacePath, SimulatedComputeProvider } from './index.js';

describe('workspace isolation', () => {
  it('rejects host paths', () => {
    expect(() => assertWorkspacePath('/etc/passwd')).toThrow();
    expect(() => assertWorkspacePath('/workspace/../etc/passwd')).toThrow();
  });

  it('allows workspace files on the simulated provider', async () => {
    const p = new SimulatedComputeProvider();
    await p.create('vm1', {
      name: 't',
      persistence: 'ephemeral',
      memoryBytes: 1,
      cpu: 1,
      networkPolicy: 'NO_NETWORK',
      allowedDomains: [],
    });
    await p.writeFile('vm1', '/workspace/a.txt', 'ok');
    expect((await p.readFile('vm1', '/workspace/a.txt')).content).toBe('ok');
  });
});
