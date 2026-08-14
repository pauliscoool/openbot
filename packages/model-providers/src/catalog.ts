export type BuiltinProviderId =
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'xai'
  | 'openrouter'
  | 'mock';

export type ProviderModel = { id: string; name: string };

export type BuiltinProviderDef = {
  id: BuiltinProviderId;
  name: string;
  baseUrl?: string;
  models: ProviderModel[];
};

/** Curated defaults shown in Settings + composer model picker. */
export const BUILTIN_PROVIDERS: BuiltinProviderDef[] = [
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
  apiKey: string;
  /** Custom endpoint fields (kind === 'custom'). */
  name?: string;
  baseUrl?: string;
  models?: ProviderModel[];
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
