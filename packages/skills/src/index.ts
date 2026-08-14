/** DEFERRED — Phase 6. */
export const SKILLS_PHASE = 6 as const;
export interface SkillManifest {
  name: string;
  version: string;
  description: string;
  instructions: string;
  tools: string[];
}
export interface SkillRegistry {
  list(): Promise<SkillManifest[]>;
  load(_name: string): Promise<SkillManifest>;
}
