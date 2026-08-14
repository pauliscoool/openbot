/** Map provider HTTP failures to clear, secret-free messages for task.failed events. */
export function friendlyHttpModelError(status: number, bodyText?: string): string {
  const snippet = (bodyText ?? '').replace(/\s+/g, ' ').slice(0, 180);
  if (status === 401) return 'Provider HTTP 401 — invalid API key';
  if (status === 403) return 'Provider HTTP 403 — access denied for this key/model';
  if (status === 429) return 'Provider HTTP 429 — rate limited';
  if (status === 402) return 'Provider HTTP 402 — billing or quota required';
  if (status === 404) return 'Provider HTTP 404 — model or endpoint not found';
  if (snippet && /invalid.?api.?key|incorrect.?api.?key|authentication|unauthorized/i.test(snippet)) {
    return `Provider HTTP ${status} — invalid API key`;
  }
  if (snippet && /rate.?limit|too many requests/i.test(snippet)) {
    return `Provider HTTP ${status} — rate limited`;
  }
  if (snippet && /quota|billing|insufficient/i.test(snippet)) {
    return `Provider HTTP ${status} — quota or billing issue`;
  }
  if (snippet && /model/i.test(snippet) && /not.?found|does not exist|unknown/i.test(snippet)) {
    return `Provider HTTP ${status} — unknown model`;
  }
  return snippet ? `Provider HTTP ${status}: ${snippet}` : `Provider HTTP ${status}`;
}
