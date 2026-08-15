import type { AppConfig } from '@openbot/config';
import { ErrorCode, OpenBotError } from '@openbot/shared';

export type ModelFeature =
  | 'text'
  | 'structured'
  | 'tools'
  | 'parallel_tools'
  | 'streaming'
  | 'reasoning'
  | 'image_input'
  | 'continuation'
  | 'cancellation';

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: ModelToolCall[];
}

export interface ModelToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ModelToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelRequest {
  model: string;
  messages: ModelMessage[];
  tools?: ModelToolSpec[];
  temperature?: number;
  maxTokens?: number;
  jsonSchema?: Record<string, unknown>;
}

export interface ModelResponse {
  text: string;
  toolCalls: ModelToolCall[];
  finishReason: 'stop' | 'tool_calls' | 'length' | 'cancelled';
  usage: { inputTokens: number; outputTokens: number; reasoningTokens?: number };
}

export type ModelEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'tool-call'; toolCall: ModelToolCall }
  | { type: 'done'; response: ModelResponse };

export interface ModelProvider {
  id: string;
  generate(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse>;
  stream(request: ModelRequest, signal: AbortSignal): AsyncIterable<ModelEvent>;
  supports(feature: ModelFeature): boolean;
}

export class MockModelProvider implements ModelProvider {
  id = 'mock';
  constructor(private readonly scripted?: ModelResponse[]) {}
  private i = 0;

  supports(): boolean {
    return true;
  }

  async generate(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    if (signal.aborted) throw new OpenBotError(ErrorCode.MODEL_ERROR, 'cancelled');
    if (this.scripted?.length) {
      return this.scripted[this.i++] ?? this.scripted[this.scripted.length - 1]!;
    }
    const last = request.messages.at(-1)?.content ?? '';
    if (last.includes('PLAN_MODE') || request.jsonSchema) {
      return {
        text: JSON.stringify({
          goal: 'Complete the user objective',
          assumptions: ['Development VM is available'],
          steps: [
            { id: 's1', title: 'Inspect workspace', approved: false, status: 'pending' },
            { id: 's2', title: 'Implement the requested change', approved: false, status: 'pending' },
            { id: 's3', title: 'Verify results', approved: false, status: 'pending' },
          ],
          dependencies: [],
          risks: ['Untrusted web content'],
          toolsRequired: ['filesystem.list', 'terminal.exec'],
          expectedOutputs: ['report'],
          verificationStrategy: 'Check expected files exist and commands succeed',
        }),
        toolCalls: [],
        finishReason: 'stop',
        usage: { inputTokens: 100, outputTokens: 80 },
      };
    }
    if (request.tools?.some((t) => t.name === 'filesystem.list') && !last.includes('TOOL_RESULT')) {
      return {
        text: 'Listing the workspace.',
        toolCalls: [{ id: 'call_1', name: 'filesystem.list', arguments: { path: '/workspace' } }],
        finishReason: 'tool_calls',
        usage: { inputTokens: 80, outputTokens: 20 },
      };
    }
    return {
      text: 'Task complete. The workspace was inspected and the objective is satisfied.',
      toolCalls: [],
      finishReason: 'stop',
      usage: { inputTokens: 120, outputTokens: 40 },
    };
  }

  async *stream(request: ModelRequest, signal: AbortSignal): AsyncIterable<ModelEvent> {
    const res = await this.generate(request, signal);
    if (res.text) yield { type: 'text-delta', text: res.text };
    for (const toolCall of res.toolCalls) yield { type: 'tool-call', toolCall };
    yield { type: 'done', response: res };
  }
}

async function openaiCompatibleChat(
  baseUrl: string,
  apiKey: string,
  request: ModelRequest,
  signal: AbortSignal,
): Promise<ModelResponse> {
  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  const body = {
    model: request.model,
    messages: request.messages.map((m) => ({
      role: m.role === 'tool' ? 'tool' : m.role,
      content: m.content,
      tool_call_id: m.toolCallId,
      tool_calls: m.toolCalls?.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: c.name, arguments: JSON.stringify(c.arguments) },
      })),
    })),
    tools: request.tools?.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    })),
    temperature: request.temperature,
    max_tokens: request.maxTokens,
    response_format: request.jsonSchema ? { type: 'json_object' } : undefined,
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  }).catch((err: unknown) => {
    const localHint =
      baseUrl.includes('11434') || baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')
        ? ' Ollama does not appear to be running at 127.0.0.1:11434. Install from ollama.com/download and start Ollama.'
        : '';
    throw new OpenBotError(
      ErrorCode.MODEL_ERROR,
      `${err instanceof Error ? err.message : 'fetch failed'}.${localHint}`,
    );
  });
  if (!res.ok) {
    const errBody = await res.text();
    const localHint =
      baseUrl.includes('11434') || baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')
        ? ' Is Ollama running? Open the Ollama app or run `ollama serve`, then retry.'
        : '';
    throw new OpenBotError(ErrorCode.MODEL_ERROR, `Provider HTTP ${res.status}.${localHint}`, {
      body: errBody,
    });
  }
  const json = (await res.json()) as {
    choices: {
      message: {
        content?: string;
        tool_calls?: { id: string; function: { name: string; arguments: string } }[];
      };
      finish_reason: string;
    }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const msg = json.choices[0]?.message;
  const toolCalls: ModelToolCall[] =
    msg?.tool_calls?.map((c) => ({
      id: c.id,
      name: c.function.name,
      arguments: safeJson(c.function.arguments),
    })) ?? [];
  return {
    text: msg?.content ?? '',
    toolCalls,
    finishReason: toolCalls.length ? 'tool_calls' : 'stop',
    usage: {
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0,
    },
  };
}

function safeJson(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw) as unknown;
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : { value: v };
  } catch {
    return { raw };
  }
}

export class OpenAICompatibleProvider implements ModelProvider {
  constructor(
    public readonly id: string,
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  supports(feature: ModelFeature): boolean {
    return feature !== 'reasoning';
  }

  generate(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    if (!this.apiKey) throw new OpenBotError(ErrorCode.MODEL_ERROR, `${this.id} API key is not configured`);
    return openaiCompatibleChat(this.baseUrl, this.apiKey, request, signal);
  }

  async *stream(request: ModelRequest, signal: AbortSignal): AsyncIterable<ModelEvent> {
    const res = await this.generate(request, signal);
    if (res.text) yield { type: 'text-delta', text: res.text };
    for (const toolCall of res.toolCalls) yield { type: 'tool-call', toolCall };
    yield { type: 'done', response: res };
  }
}

export class AnthropicProvider implements ModelProvider {
  id = 'anthropic';
  constructor(private readonly apiKey: string) {}
  supports(feature: ModelFeature): boolean {
    return feature !== 'image_input';
  }
  async generate(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    if (!this.apiKey) throw new OpenBotError(ErrorCode.MODEL_ERROR, 'ANTHROPIC_API_KEY is not configured');
    const system = request.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const messages = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxTokens ?? 4096,
        system,
        messages,
        tools: request.tools?.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.parameters,
        })),
      }),
      signal,
    });
    if (!res.ok) throw new OpenBotError(ErrorCode.MODEL_ERROR, `Anthropic HTTP ${res.status}`);
    const json = (await res.json()) as {
      content: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = json.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n');
    const toolCalls: ModelToolCall[] = json.content
      .filter((c) => c.type === 'tool_use')
      .map((c) => ({ id: c.id ?? 'tool', name: c.name ?? '', arguments: c.input ?? {} }));
    return {
      text,
      toolCalls,
      finishReason: toolCalls.length ? 'tool_calls' : 'stop',
      usage: {
        inputTokens: json.usage?.input_tokens ?? 0,
        outputTokens: json.usage?.output_tokens ?? 0,
      },
    };
  }
  async *stream(request: ModelRequest, signal: AbortSignal): AsyncIterable<ModelEvent> {
    const res = await this.generate(request, signal);
    if (res.text) yield { type: 'text-delta', text: res.text };
    for (const toolCall of res.toolCalls) yield { type: 'tool-call', toolCall };
    yield { type: 'done', response: res };
  }
}

export type ModelProviderCredentials = {
  providerId: string;
  apiKey: string;
  baseUrl?: string;
};

/** Build a provider from org/user credentials (Settings API keys). */
export function createModelProviderFromCredentials(creds: ModelProviderCredentials): ModelProvider {
  const id = creds.providerId;
  const key = creds.apiKey;
  if (id === 'anthropic') return new AnthropicProvider(key);
  if (id === 'openai') {
    return new OpenAICompatibleProvider('openai', creds.baseUrl || 'https://api.openai.com/v1', key);
  }
  if (id === 'xai') {
    return new OpenAICompatibleProvider('xai', creds.baseUrl || 'https://api.x.ai/v1', key);
  }
  if (id === 'deepseek') {
    return new OpenAICompatibleProvider('deepseek', creds.baseUrl || 'https://api.deepseek.com', key);
  }
  if (id === 'openrouter') {
    return new OpenAICompatibleProvider('openrouter', creds.baseUrl || 'https://openrouter.ai/api/v1', key);
  }
  if (id.startsWith('custom.') || id === 'openai-compatible' || id === 'local' || id === 'ollama') {
    return new OpenAICompatibleProvider(
      id === 'ollama' ? 'local' : id,
      creds.baseUrl || 'http://127.0.0.1:11434/v1',
      key || 'local',
    );
  }
  if (creds.baseUrl) {
    return new OpenAICompatibleProvider(id, creds.baseUrl, key);
  }
  return new MockModelProvider();
}

export function createModelProvider(
  cfg: AppConfig,
  override?: ModelProviderCredentials | null,
): ModelProvider {
  if (override?.apiKey) {
    return createModelProviderFromCredentials(override);
  }
  if (cfg.OPENBOT_DEMO_MODE || cfg.OPENBOT_MODEL_PROVIDER === 'mock') return new MockModelProvider();
  switch (cfg.OPENBOT_MODEL_PROVIDER) {
    case 'xai':
      return new OpenAICompatibleProvider('xai', 'https://api.x.ai/v1', cfg.XAI_API_KEY);
    case 'openai':
      return new OpenAICompatibleProvider('openai', 'https://api.openai.com/v1', cfg.OPENAI_API_KEY);
    case 'openai-compatible':
      return new OpenAICompatibleProvider(
        'openai-compatible',
        cfg.OPENAI_COMPATIBLE_BASE_URL || 'http://localhost:11434/v1',
        cfg.OPENAI_COMPATIBLE_API_KEY || 'local',
      );
    case 'anthropic':
      return new AnthropicProvider(cfg.ANTHROPIC_API_KEY);
    case 'local':
      return new OpenAICompatibleProvider(
        'local',
        cfg.OPENAI_COMPATIBLE_BASE_URL || 'http://127.0.0.1:11434/v1',
        cfg.OPENAI_COMPATIBLE_API_KEY || 'local',
      );
    default:
      return new MockModelProvider();
  }
}

export {
  BUILTIN_PROVIDERS,
  builtinProvider,
  isBuiltinProviderId,
  providerSecretName,
} from './catalog.js';
export type {
  BuiltinProviderDef,
  BuiltinProviderId,
  CustomProviderConfig,
  ProviderModel,
  StoredProviderSecret,
} from './catalog.js';
export {
  CURATED_LOCAL_MODELS,
  DEFAULT_LOCAL_MODEL,
  OLLAMA_BASE_URL,
  OLLAMA_DOCS_URL,
  OLLAMA_DOWNLOAD_URL,
  OLLAMA_OPENAI_BASE_URL,
  curatedLocalModel,
  isLocalProviderId,
} from './local-catalog.js';
export type { CuratedLocalModel, LocalModelTier } from './local-catalog.js';
