import {
  CURATED_LOCAL_MODELS,
  OLLAMA_BASE_URL,
  OLLAMA_OPENAI_BASE_URL,
  type CuratedLocalModel,
} from '@openbot/model-providers';

export type OllamaStatus = {
  baseUrl: string;
  openaiBaseUrl: string;
  running: boolean;
  version: string | null;
  error: string | null;
};

export type OllamaInstalledModel = {
  id: string;
  name: string;
  size?: number;
  modifiedAt?: string;
  digest?: string;
};

async function fetchWithTimeout(url: string, init?: RequestInit, ms = 2500): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function probeOllama(baseUrl = OLLAMA_BASE_URL): Promise<OllamaStatus> {
  const root = baseUrl.replace(/\/$/, '');
  try {
    const versionRes = await fetchWithTimeout(`${root}/api/version`);
    if (versionRes.ok) {
      const json = (await versionRes.json().catch(() => ({}))) as { version?: string };
      return {
        baseUrl: root,
        openaiBaseUrl: OLLAMA_OPENAI_BASE_URL,
        running: true,
        version: json.version ?? 'unknown',
        error: null,
      };
    }
    // Fallback: tags endpoint
    const tagsRes = await fetchWithTimeout(`${root}/api/tags`);
    if (tagsRes.ok) {
      return {
        baseUrl: root,
        openaiBaseUrl: OLLAMA_OPENAI_BASE_URL,
        running: true,
        version: null,
        error: null,
      };
    }
    return {
      baseUrl: root,
      openaiBaseUrl: OLLAMA_OPENAI_BASE_URL,
      running: false,
      version: null,
      error: `Ollama responded HTTP ${tagsRes.status}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unreachable';
    return {
      baseUrl: root,
      openaiBaseUrl: OLLAMA_OPENAI_BASE_URL,
      running: false,
      version: null,
      error: message.includes('abort') ? 'Ollama is not running on 127.0.0.1:11434' : message,
    };
  }
}

export async function listOllamaTags(baseUrl = OLLAMA_BASE_URL): Promise<OllamaInstalledModel[]> {
  const root = baseUrl.replace(/\/$/, '');
  const res = await fetchWithTimeout(`${root}/api/tags`, undefined, 8000);
  if (!res.ok) throw new Error(`Ollama /api/tags HTTP ${res.status}`);
  const json = (await res.json()) as {
    models?: { name?: string; model?: string; size?: number; modified_at?: string; digest?: string }[];
  };
  return (json.models ?? []).map((m) => {
    const id = m.name || m.model || '';
    return {
      id,
      name: id,
      size: m.size,
      modifiedAt: m.modified_at,
      digest: m.digest,
    };
  });
}

export type LocalModelsResponse = {
  status: OllamaStatus;
  curated: CuratedLocalModel[];
  installed: OllamaInstalledModel[];
  selectedModel: string | null;
};

/** Stream Ollama pull NDJSON into an async iterator of progress events. */
export async function* pullOllamaModel(
  model: string,
  baseUrl = OLLAMA_BASE_URL,
  signal?: AbortSignal,
): AsyncGenerator<{
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
  percent?: number;
  error?: string;
  done?: boolean;
}> {
  const root = baseUrl.replace(/\/$/, '');
  const res = await fetch(`${root}/api/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: model, stream: true }),
    signal,
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    yield { status: 'error', error: text || `Ollama pull HTTP ${res.status}`, done: true };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const row = JSON.parse(trimmed) as {
          status?: string;
          digest?: string;
          total?: number;
          completed?: number;
          error?: string;
        };
        if (row.error) {
          yield { status: 'error', error: row.error, done: true };
          return;
        }
        const total = row.total;
        const completed = row.completed;
        const percent =
          typeof total === 'number' && total > 0 && typeof completed === 'number'
            ? Math.min(100, Math.round((completed / total) * 100))
            : undefined;
        const donePull = row.status === 'success' || row.status === 'Success';
        yield {
          status: row.status ?? 'pulling',
          digest: row.digest,
          total,
          completed,
          percent,
          done: donePull,
        };
        if (donePull) return;
      } catch {
        /* skip bad line */
      }
    }
  }
  yield { status: 'success', percent: 100, done: true };
}

export { CURATED_LOCAL_MODELS };
