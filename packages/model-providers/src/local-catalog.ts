export type LocalModelTier = 'small' | 'medium' | 'large';

export type CuratedLocalModel = {
  id: string;
  name: string;
  family: 'llama' | 'gemma' | 'phi' | 'qwen' | 'mistral' | 'other';
  tier: LocalModelTier;
  /** Rough download size shown in Settings. */
  sizeHint: string;
  /** Recommended RAM for comfortable use. */
  ramHint: string;
  description: string;
  recommended?: boolean;
  optional?: boolean;
};

/** Default free path — fits most laptops. */
export const DEFAULT_LOCAL_MODEL = 'llama3.2:3b';

export const OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
export const OLLAMA_OPENAI_BASE_URL = 'http://127.0.0.1:11434/v1';
export const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download';
export const OLLAMA_DOCS_URL = 'https://ollama.com';

/**
 * Curated Ollama library for Settings → Local.
 * Tags match official Ollama library names (Gemma 3 + Gemma 2, Llama 3.x, etc.).
 */
export const CURATED_LOCAL_MODELS: CuratedLocalModel[] = [
  // —— Small ——
  {
    id: 'llama3.2:3b',
    name: 'Llama 3.2 3B',
    family: 'llama',
    tier: 'small',
    sizeHint: '~2 GB',
    ramHint: '8 GB+',
    description: 'Default free model. Fast on most laptops; good starting point for OpenBot.',
    recommended: true,
  },
  {
    id: 'gemma3:1b',
    name: 'Gemma 3 1B',
    family: 'gemma',
    tier: 'small',
    sizeHint: '~0.8 GB',
    ramHint: '8 GB+',
    description: 'Tiny Google Gemma 3 — quick replies, lighter tool use.',
  },
  {
    id: 'gemma3:4b',
    name: 'Gemma 3 4B',
    family: 'gemma',
    tier: 'small',
    sizeHint: '~3.3 GB',
    ramHint: '8–16 GB',
    description: 'Balanced Gemma 3 small; stronger than 1B for agent steps.',
  },
  {
    id: 'gemma2:2b',
    name: 'Gemma 2 2B',
    family: 'gemma',
    tier: 'small',
    sizeHint: '~1.6 GB',
    ramHint: '8 GB+',
    description: 'Earlier Gemma 2 edge model; still solid if you prefer Gemma 2.',
    optional: true,
  },
  {
    id: 'phi3:mini',
    name: 'Phi-3 Mini',
    family: 'phi',
    tier: 'small',
    sizeHint: '~2.2 GB',
    ramHint: '8 GB+',
    description: 'Microsoft Phi-3 — compact and capable for simple tasks.',
    optional: true,
  },
  {
    id: 'qwen2.5:3b',
    name: 'Qwen 2.5 3B',
    family: 'qwen',
    tier: 'small',
    sizeHint: '~1.9 GB',
    ramHint: '8 GB+',
    description: 'Alibaba Qwen 2.5 small — strong multilingual small model.',
    optional: true,
  },

  // —— Medium ——
  {
    id: 'llama3.1:8b',
    name: 'Llama 3.1 8B',
    family: 'llama',
    tier: 'medium',
    sizeHint: '~4.7 GB',
    ramHint: '16 GB+',
    description: 'Better tool use and reasoning than 3B. Recommended upgrade on 16 GB+ RAM.',
  },
  {
    id: 'gemma3:12b',
    name: 'Gemma 3 12B',
    family: 'gemma',
    tier: 'medium',
    sizeHint: '~8.1 GB',
    ramHint: '16–24 GB',
    description: 'Strong mid-size Gemma 3 for agent workflows.',
  },
  {
    id: 'gemma2:9b',
    name: 'Gemma 2 9B',
    family: 'gemma',
    tier: 'medium',
    sizeHint: '~5.4 GB',
    ramHint: '16 GB+',
    description: 'Gemma 2 mid-tier; good alternative to Llama 8B.',
    optional: true,
  },
  {
    id: 'mistral:7b',
    name: 'Mistral 7B',
    family: 'mistral',
    tier: 'medium',
    sizeHint: '~4.1 GB',
    ramHint: '16 GB+',
    description: 'Classic Mistral Instruct — solid general local chat/tools.',
    optional: true,
  },
  {
    id: 'qwen2.5:7b',
    name: 'Qwen 2.5 7B',
    family: 'qwen',
    tier: 'medium',
    sizeHint: '~4.7 GB',
    ramHint: '16 GB+',
    description: 'Qwen 2.5 mid-size — strong coding and instructions.',
    optional: true,
  },

  // —— Large ——
  {
    id: 'llama3.1:70b',
    name: 'Llama 3.1 70B',
    family: 'llama',
    tier: 'large',
    sizeHint: '~40 GB',
    ramHint: '48 GB+ / GPU',
    description: 'Workstation-class Llama. Expect long downloads and high VRAM/RAM.',
  },
  {
    id: 'gemma3:27b',
    name: 'Gemma 3 27B',
    family: 'gemma',
    tier: 'large',
    sizeHint: '~17 GB',
    ramHint: '32 GB+ / GPU',
    description: 'Largest official Gemma 3 — best Gemma quality for local agents.',
  },
  {
    id: 'gemma2:27b',
    name: 'Gemma 2 27B',
    family: 'gemma',
    tier: 'large',
    sizeHint: '~15 GB',
    ramHint: '32 GB+ / GPU',
    description: 'Gemma 2 large; use if you specifically want the 2.x line.',
    optional: true,
  },
  {
    id: 'qwen2.5:32b',
    name: 'Qwen 2.5 32B',
    family: 'qwen',
    tier: 'large',
    sizeHint: '~20 GB',
    ramHint: '32 GB+ / GPU',
    description: 'Large Qwen — strong reasoning when hardware allows.',
    optional: true,
  },
];

export function curatedLocalModel(id: string): CuratedLocalModel | undefined {
  return CURATED_LOCAL_MODELS.find((m) => m.id === id);
}

export function isLocalProviderId(id: string): boolean {
  return id === 'local' || id === 'ollama';
}
