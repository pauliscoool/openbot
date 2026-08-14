const BLOCKED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  '169.254.169.254',
]);

export function assertSafeUrl(raw: string): URL {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only http/https URLs are allowed');
  }
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new Error('SSRF blocked: host is not allowed');
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.)/.test(host)) {
    throw new Error('SSRF blocked: private IP');
  }
  return url;
}

export async function guardedHttp(params: {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; body: string }> {
  const url = assertSafeUrl(params.url);
  const headers = { ...(params.headers ?? {}) };
  delete headers.cookie;
  delete headers.authorization;
  const res = await fetch(url, {
    method: params.method,
    headers,
    body: params.body,
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  const body = (await res.text()).slice(0, 8000);
  return { status: res.status, body };
}
