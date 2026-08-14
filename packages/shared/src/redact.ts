const SECRET_KEYS = /api[_-]?key|password|secret|token|authorization|cookie|refresh/i;

export function redactValue(key: string, value: unknown): unknown {
  if (SECRET_KEYS.test(key)) return '[redacted]';
  return value;
}

export function redact(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(redact);
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      out[k] = redactValue(k, typeof v === 'object' ? redact(v) : v);
    }
    return out;
  }
  return input;
}

export const pinoRedactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.apiKey',
  '*.token',
  '*.secret',
  '*.refreshToken',
  '*.accessToken',
];
