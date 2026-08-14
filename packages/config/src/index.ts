import { z } from 'zod';
import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

for (const candidate of ['.env', '../.env', '../../.env', '../../../.env']) {
  const p = resolve(process.cwd(), candidate);
  if (existsSync(p)) {
    loadDotenv({ path: p, override: false });
    break;
  }
}

const boolish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  OPENBOT_LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  OPENBOT_SECRET_KEY: z.string().min(16, 'OPENBOT_SECRET_KEY must be at least 16 characters'),
  OPENBOT_DESKTOP: boolish.default(false),
  OPENBOT_QUEUE_DRIVER: z.enum(['redis', 'inline']).default('redis'),
  OPENBOT_LISTEN_HOST: z.string().default('0.0.0.0'),
  OPENBOT_DATABASE_URL: z.string().min(1),
  OPENBOT_REDIS_URL: z.string().optional().default(''),
  OPENBOT_SCHEMA_PATH: z.string().optional().default(''),
  OPENBOT_STORAGE_PATH: z.string().default('./data/storage'),
  OPENBOT_API_URL: z.string().default('http://localhost:3100'),
  OPENBOT_WEB_URL: z.string().default('http://localhost:3000'),
  OPENBOT_API_PORT: z.coerce.number().int().default(3100),
  OPENBOT_WEB_PORT: z.coerce.number().int().default(3000),
  OPENBOT_MODEL_PROVIDER: z.enum(['xai', 'openai', 'anthropic', 'openai-compatible', 'local', 'mock']).default('mock'),
  OPENBOT_MODEL: z.string().default('grok-4.5'),
  OPENBOT_FALLBACK_MODEL: z.string().optional().default(''),
  XAI_API_KEY: z.string().optional().default(''),
  OPENAI_API_KEY: z.string().optional().default(''),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  OPENAI_COMPATIBLE_BASE_URL: z.string().optional().default(''),
  OPENAI_COMPATIBLE_API_KEY: z.string().optional().default(''),
  OPENBOT_VM_PROVIDER: z.enum(['docker', 'firecracker', 'simulated', 'local']).default('docker'),
  OPENBOT_VM_IMAGE: z.string().default('openbot-guest:local'),
  OPENBOT_DEMO_MODE: boolish.default(false),
  OPENBOT_MAX_CONCURRENT_TASKS: z.coerce.number().int().positive().default(4),
  OPENBOT_MAX_VM_MEMORY: z.coerce.number().int().positive().default(2 * 1024 * 1024 * 1024),
  OPENBOT_MAX_VM_CPU: z.coerce.number().positive().default(1),
  OPENBOT_GUEST_AGENT_PORT: z.coerce.number().int().default(8090),
  OPENBOT_MAX_TASK_ITERATIONS: z.coerce.number().int().positive().default(80),
  OPENBOT_MAX_TASK_DURATION_MS: z.coerce.number().int().positive().default(1_800_000),
  OPENBOT_MAX_TASK_TOKENS: z.coerce.number().int().positive().default(400_000),
  OPENBOT_MAX_TOOL_CALLS: z.coerce.number().int().positive().default(120),
  OPENBOT_MAX_RETRIES: z.coerce.number().int().positive().default(3),
  GITHUB_CLIENT_ID: z.string().optional().default(''),
  GITHUB_CLIENT_SECRET: z.string().optional().default(''),
  OPENBOT_FEATURE_FIRECRACKER_VM: boolish.default(false),
  OPENBOT_FEATURE_MULTI_AGENT: boolish.default(false),
  OPENBOT_FEATURE_MCP: boolish.default(false),
  OPENBOT_FEATURE_SCHEDULER: boolish.default(false),
  OPENBOT_FEATURE_REMOTE_DESKTOP: boolish.default(false),
  OPENBOT_FEATURE_LOCAL_MODELS: boolish.default(false),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | undefined;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid OpenBot configuration:\n${issues}`);
  }
  const data = parsed.data;
  if (data.OPENBOT_QUEUE_DRIVER === 'redis' && !data.OPENBOT_REDIS_URL) {
    throw new Error('Invalid OpenBot configuration:\nOPENBOT_REDIS_URL: required when OPENBOT_QUEUE_DRIVER=redis');
  }
  return data;
}

export function getConfig(): AppConfig {
  cached ??= loadConfig();
  return cached;
}

export function resetConfigCache(): void {
  cached = undefined;
}

export function isDemoMode(cfg: AppConfig = getConfig()): boolean {
  return cfg.OPENBOT_DEMO_MODE || cfg.OPENBOT_MODEL_PROVIDER === 'mock';
}
