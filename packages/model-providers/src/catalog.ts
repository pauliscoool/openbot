export type BuiltinProviderId =
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'xai'
  | 'openrouter'
  | 'local'
  | 'mock';

export type ProviderModel = { id: string; name: string };

export type BuiltinProviderDef = {
  id: BuiltinProviderId;
  name: string;
  baseUrl?: string;
  models: ProviderModel[];
  /** No API key required (Ollama / local OpenAI-compatible). */
  requiresApiKey?: boolean;
};

/** Curated defaults shown in Settings + composer model picker. */
export const BUILTIN_PROVIDERS: BuiltinProviderDef[] = [
  {
    id: 'local',
    name: 'Local (Ollama)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    requiresApiKey: false,
    models: [
      { id: 'llama3.2:3b', name: 'Llama 3.2 3B' },
      { id: 'llama3.1:8b', name: 'Llama 3.1 8B' },
      { id: 'llama3.1:70b', name: 'Llama 3.1 70B' },
      { id: 'gemma3:1b', name: 'Gemma 3 1B' },
      { id: 'gemma3:4b', name: 'Gemma 3 4B' },
      { id: 'gemma3:12b', name: 'Gemma 3 12B' },
      { id: 'gemma3:27b', name: 'Gemma 3 27B' },
      { id: 'gemma2:2b', name: 'Gemma 2 2B' },
      { id: 'gemma2:9b', name: 'Gemma 2 9B' },
      { id: 'gemma2:27b', name: 'Gemma 2 27B' },
      { id: 'phi3:mini', name: 'Phi-3 Mini' },
      { id: 'qwen2.5:3b', name: 'Qwen 2.5 3B' },
      { id: 'qwen2.5:7b', name: 'Qwen 2.5 7B' },
      { id: 'qwen2.5:32b', name: 'Qwen 2.5 32B' },
      { id: 'mistral:7b', name: 'Mistral 7B' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'gpt-4o', name: 'GPT-4o' },
      { id: 'gpt-4o-mini', name: 'GPT-4o mini' },
      { id: 'gpt-4.1', name: 'GPT-4.1' },
      { id: 'gpt-4.1-mini', name: 'GPT-4.1 mini' },
      { id: 'o4-mini', name: 'o4-mini' },
      { id: 'o3-mini', name: 'o3-mini' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    models: [
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4' },
      { id: 'claude-opus-4-20250514', name: 'Claude Opus 4' },
      { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku' },
      { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' },
    ],
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    models: [
      { id: 'grok-3', name: 'Grok 3' },
      { id: 'grok-3-mini', name: 'Grok 3 mini' },
      { id: 'grok-2', name: 'Grok 2' },
      { id: 'grok-2-vision-1212', name: 'Grok 2 Vision' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [
      { id: 'openrouter/auto', name: 'OpenRouter Auto' },
      { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4' },
      { id: 'openai/gpt-4o-mini', name: 'GPT-4o mini' },
      { id: 'google/gemini-2.0-flash-001', name: 'Gemini 2.0 Flash' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (free)' },
      { id: 'deepseek/deepseek-chat-v3-0324:free', name: 'DeepSeek V3 (free)' },
    ],
  },
];

export type CustomProviderConfig = {
  id: string;
  name: string;
  baseUrl: string;
  models: ProviderModel[];
};

export type StoredProviderSecret = {
  kind: 'builtin' | 'custom';
  providerId: string;
  /** Placeholder `local` for Ollama; real key for cloud providers. */
  apiKey: string;
  /** Custom endpoint fields (kind === 'custom'). */
  name?: string;
  baseUrl?: string;
  models?: ProviderModel[];
  /** Preferred model id when provider is local. */
  defaultModel?: string;
};

export function providerSecretName(providerId: string): string {
  return `provider.${providerId}`;
}

export function isBuiltinProviderId(id: string): id is BuiltinProviderId {
  return BUILTIN_PROVIDERS.some((p) => p.id === id);
}

export function builtinProvider(id: string): BuiltinProviderDef | undefined {
  return BUILTIN_PROVIDERS.find((p) => p.id === id);
}
