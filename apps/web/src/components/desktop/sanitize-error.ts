/** Strip secrets and map common provider failures to clear chat copy. */
export function sanitizeErrorMessage(raw: string | null | undefined): string {
  let s = (raw ?? '').trim() || 'Something went wrong.';
  s = s
    .replace(/sk-[a-zA-Z0-9_-]{10,}/g, 'sk-…')
    .replace(/Bearer\s+\S+/gi, 'Bearer …')
    .replace(/x-api-key["']?\s*[:=]\s*["']?\S+/gi, 'x-api-key=…')
    .replace(/api[_-]?key["']?\s*[:=]\s*["']?[^"'\s,}]+/gi, 'api_key=…')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, 'AIza…');

  const lower = s.toLowerCase();
  if (/\b401\b/.test(s) || /unauthorized|invalid.?api.?key|incorrect.?api.?key|authentication/i.test(s)) {
    return 'API key rejected. Open Settings → API keys and check the key for this provider.';
  }
  if (/\b403\b/.test(s) || /forbidden|permission.?denied/i.test(s)) {
    return 'Provider denied access (403). Check that this key can use the selected model.';
  }
  if (/\b429\b/.test(s) || /rate.?limit|too many requests/i.test(s)) {
    return 'Rate limited (429). Wait a moment and try again.';
  }
  if (/quota|billing|insufficient.?credits|payment.?required|\b402\b/i.test(s)) {
    return 'Provider quota or billing issue. Check your account balance or plan.';
  }
  if (/model.?not.?found|unknown.?model|does not exist|invalid.?model/i.test(s)) {
    return 'Unknown or unavailable model. Pick another model from the + menu.';
  }
  if (/network|fetch failed|econnrefused|enotfound|timed? ?out|offline/i.test(lower)) {
    return 'Network error reaching the model provider. Check your connection and try again.';
  }
  if (/api key is not configured|not configured/i.test(s)) {
    return 'No API key configured for this provider. Add one in Settings → API keys.';
  }
  if (/iteration budget exceeded/i.test(s)) {
    return 'Ran out of thinking steps before finishing. Try a simpler request, or check the model/API key.';
  }
  if (/token budget exceeded/i.test(s)) {
    return 'Token budget exceeded. Try a shorter request.';
  }
  if (/tool budget exceeded/i.test(s)) {
    return 'Tool budget exceeded before the task finished.';
  }
  if (/wall-clock budget exceeded/i.test(s)) {
    return 'Timed out before the task finished. Try again.';
  }
  if (s.length > 360) s = `${s.slice(0, 357)}…`;
  return s;
}
