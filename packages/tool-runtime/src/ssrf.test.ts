import { describe, expect, it } from 'vitest';
import { assertSafeUrl } from './ssrf.js';

describe('SSRF guard', () => {
  it('blocks localhost', () => {
    expect(() => assertSafeUrl('http://127.0.0.1/secret')).toThrow(/SSRF/);
  });
  it('blocks metadata IP', () => {
    expect(() => assertSafeUrl('http://169.254.169.254/latest')).toThrow(/SSRF/);
  });
  it('allows public https', () => {
    expect(assertSafeUrl('https://example.com').hostname).toBe('example.com');
  });
  it('blocks file protocol', () => {
    expect(() => assertSafeUrl('file:///etc/passwd')).toThrow();
  });
});
