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

  it('runs a real shell command in the workspace', async () => {
    process.env.OPENBOT_STORAGE_PATH = process.env.OPENBOT_STORAGE_PATH ?? 'data/storage';
    const p = new SimulatedComputeProvider();
    const id = `exec_${Date.now()}`;
    await p.create(id, {
      name: 't',
      persistence: 'ephemeral',
      memoryBytes: 1,
      cpu: 1,
      networkPolicy: 'NO_NETWORK',
      allowedDomains: [],
    });
    const cmd =
      process.platform === 'win32'
        ? 'Write-Output "openbot-shell-ok"'
        : 'echo openbot-shell-ok';
    const r = await p.exec(id, { command: cmd });
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain('openbot-shell-ok');
    await p.destroy(id);
  });
});
