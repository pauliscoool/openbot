import { z } from 'zod';

/**
 * Plugin system (Phase 9/10). Manifest is stable; loader is not enabled yet.
 */
export const PluginManifestSchema = z.object({
  name: z.string(),
  version: z.string(),
  apiVersion: z.literal('1'),
  permissions: z.array(z.string()).default([]),
  tools: z.array(z.string()).default([]),
});
export type PluginManifest = z.infer<typeof PluginManifestSchema>;

export class PluginsNotEnabledError extends Error {
  constructor() {
    super('Plugins are not enabled in this build.');
    this.name = 'PluginsNotEnabledError';
  }
}

export function loadPlugin(_manifest: PluginManifest): never {
  throw new PluginsNotEnabledError();
}
