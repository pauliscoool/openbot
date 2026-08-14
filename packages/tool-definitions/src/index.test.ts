import { describe, expect, it } from 'vitest';
import { getTool, toolsForAllowlist, TOOLS } from './index.js';

describe('tool registry', () => {
  it('registers core tools with risk and parallel_safe', () => {
    const exec = getTool('terminal.exec');
    expect(exec?.riskLevel).toBe('WRITE');
    expect(exec?.parallelSafe).toBe(false);
    expect(exec?.timeoutMs).toBeGreaterThan(0);
  });

  it('filters the model allowlist', () => {
    const subset = toolsForAllowlist(['filesystem.read']);
    expect(subset.map((t) => t.name)).toEqual(['filesystem.read']);
    expect(toolsForAllowlist(['*']).length).toBe(TOOLS.length);
  });
});
