import { describe, expect, it } from 'vitest';
import { buildLocalSystemPrompt, isLocalModelProvider } from './local-prompt.js';

describe('local prompting', () => {
  it('detects local providers', () => {
    expect(isLocalModelProvider('local')).toBe(true);
    expect(isLocalModelProvider('ollama')).toBe(true);
    expect(isLocalModelProvider('openai')).toBe(false);
  });

  it('includes bot identity and tool rules', () => {
    const prompt = buildLocalSystemPrompt({
      name: 'Research Bot',
      title: 'Analyst',
      description: 'Reads docs',
      personality: 'Curious',
      systemInstructions: 'Always cite sources.',
      model: 'llama3.2:3b',
      modelProvider: 'local',
    });
    expect(prompt).toContain('Research Bot');
    expect(prompt).toContain('Always cite sources.');
    expect(prompt).toContain('Ollama');
    expect(prompt).toContain('tool');
  });
});
