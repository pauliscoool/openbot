import { describe, expect, it } from 'vitest';
import { evaluateToolPolicy } from './index.js';

describe('permission engine', () => {
  it('denies tools not on the allowlist', () => {
    const d = evaluateToolPolicy('terminal.exec', { command: 'ls' }, {
      profile: 'standard',
      allowedTools: ['filesystem.read'],
    });
    expect(d.allow).toBe(false);
  });

  it('allows read tools on read-only', () => {
    const d = evaluateToolPolicy('filesystem.read', { path: '/workspace/a.txt' }, {
      profile: 'read-only',
      allowedTools: ['*'],
    });
    expect(d.allow).toBe(true);
    expect(d.requireApproval).toBe(false);
  });

  it('denies writes on read-only', () => {
    const d = evaluateToolPolicy('filesystem.write', { path: '/workspace/a.txt', content: 'x' }, {
      profile: 'read-only',
      allowedTools: ['*'],
    });
    expect(d.allow).toBe(false);
  });

  it('blocks rm -rf on standard profile', () => {
    const d = evaluateToolPolicy('terminal.exec', { command: 'rm -rf /' }, {
      profile: 'standard',
      allowedTools: ['*'],
    });
    expect(d.allow).toBe(false);
  });

  it('requires approval for browser.click', () => {
    const d = evaluateToolPolicy('browser.click', { selector: 'button' }, {
      profile: 'standard',
      allowedTools: ['*'],
    });
    expect(d.allow).toBe(true);
    expect(d.requireApproval).toBe(true);
  });

  it('skips approval when always-allow for task', () => {
    const d = evaluateToolPolicy('http.request', { method: 'GET', url: 'https://example.com' }, {
      profile: 'standard',
      allowedTools: ['*'],
      alwaysAllowTools: ['http.request'],
      networkPolicy: 'FULL_OUTBOUND',
    });
    expect(d.requireApproval).toBe(false);
  });

  it('denies http.request when network is off', () => {
    const d = evaluateToolPolicy('http.request', { method: 'GET', url: 'https://example.com' }, {
      profile: 'standard',
      allowedTools: ['*'],
      networkPolicy: 'NO_NETWORK',
    });
    expect(d.allow).toBe(false);
  });

  it('denies hosts outside the allowlist', () => {
    const d = evaluateToolPolicy('http.request', { method: 'GET', url: 'https://evil.example' }, {
      profile: 'standard',
      allowedTools: ['*'],
      networkPolicy: 'ALLOWLIST_ONLY',
      allowedDomains: ['docs.openbot.dev'],
    });
    expect(d.allow).toBe(false);
  });
});
