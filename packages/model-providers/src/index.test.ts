import { describe, expect, it } from 'vitest';
import { MockModelProvider } from './index.js';

describe('mock provider', () => {
  it('returns a plan in PLAN_MODE', async () => {
    const p = new MockModelProvider();
    const res = await p.generate(
      {
        model: 'mock',
        jsonSchema: { type: 'object' },
        messages: [{ role: 'user', content: 'PLAN_MODE do a thing' }],
      },
      new AbortController().signal,
    );
    expect(JSON.parse(res.text).steps.length).toBeGreaterThan(0);
  });
});
