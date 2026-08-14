import { z } from 'zod';
import type { PermissionClass, RiskLevel } from '@openbot/shared';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  permissions: PermissionClass[];
  riskLevel: RiskLevel;
  executionEnvironment: 'vm' | 'control_plane';
  timeoutMs: number;
  retryable: boolean;
  parallelSafe: boolean;
}

const execSchema = z.object({
  command: z.string().min(1).max(8000),
  cwd: z.string().optional(),
  timeoutMs: z.number().int().positive().max(300000).optional(),
});

const pathSchema = z.object({
  path: z.string().min(1).max(4096),
});

const writeSchema = z.object({
  path: z.string().min(1).max(4096),
  content: z.string().max(2_000_000),
});

const httpSchema = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']).default('GET'),
  url: z.string().url(),
  headers: z.record(z.string()).optional(),
  body: z.string().optional(),
});

const browserNav = z.object({ url: z.string().url() });
const browserClick = z.object({ selector: z.string().min(1), ref: z.string().optional() });
const browserType = z.object({ selector: z.string().min(1), text: z.string(), submit: z.boolean().optional() });
const browserSelect = z.object({ selector: z.string().min(1), value: z.string() });
const browserScroll = z.object({ x: z.number().optional(), y: z.number().optional(), selector: z.string().optional() });
const browserWait = z.object({ selector: z.string().optional(), timeoutMs: z.number().optional() });

export const TOOLS: ToolDefinition[] = [
  {
    name: 'terminal.exec',
    description: 'Run a shell command inside the agent virtual computer. Never on the OpenBot host.',
    inputSchema: execSchema,
    permissions: ['EXECUTE'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 120000,
    retryable: false,
    parallelSafe: false,
  },
  {
    name: 'filesystem.list',
    description: 'List files under /workspace in the virtual computer.',
    inputSchema: z.object({ path: z.string().default('/workspace') }),
    permissions: ['READ'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 15000,
    retryable: true,
    parallelSafe: true,
  },
  {
    name: 'filesystem.read',
    description: 'Read a file from the virtual computer workspace.',
    inputSchema: pathSchema,
    permissions: ['READ'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 15000,
    retryable: true,
    parallelSafe: true,
  },
  {
    name: 'filesystem.write',
    description: 'Write a file in the virtual computer workspace.',
    inputSchema: writeSchema,
    permissions: ['WRITE'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 20000,
    retryable: false,
    parallelSafe: false,
  },
  {
    name: 'computer.screenshot',
    description: 'Capture the virtual computer display. Returns an artifact id, not raw pixels in context.',
    inputSchema: z.object({}),
    permissions: ['READ'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 20000,
    retryable: true,
    parallelSafe: true,
  },
  {
    name: 'browser.open',
    description: 'Open or focus the browser in the virtual computer.',
    inputSchema: z.object({ url: z.string().url().optional() }),
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 30000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.navigate',
    description: 'Navigate the browser to a URL.',
    inputSchema: browserNav,
    permissions: ['NETWORK'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 30000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.back',
    description: 'Browser back.',
    inputSchema: z.object({}),
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 10000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.forward',
    description: 'Browser forward.',
    inputSchema: z.object({}),
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 10000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.reload',
    description: 'Reload the current page.',
    inputSchema: z.object({}),
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 20000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.click',
    description: 'Click an element. May have side effects on the page.',
    inputSchema: browserClick,
    permissions: ['WRITE', 'EXTERNAL_SIDE_EFFECT'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 15000,
    retryable: false,
    parallelSafe: false,
  },
  {
    name: 'browser.type',
    description: 'Type text into an element.',
    inputSchema: browserType,
    permissions: ['WRITE'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 15000,
    retryable: false,
    parallelSafe: false,
  },
  {
    name: 'browser.select',
    description: 'Select an option.',
    inputSchema: browserSelect,
    permissions: ['WRITE'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 10000,
    retryable: false,
    parallelSafe: false,
  },
  {
    name: 'browser.scroll',
    description: 'Scroll the page or an element.',
    inputSchema: browserScroll,
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 8000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.wait',
    description: 'Wait for a selector or timeout.',
    inputSchema: browserWait,
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 30000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.snapshot',
    description: 'Return accessibility-oriented page representation plus screenshot artifact id.',
    inputSchema: z.object({}),
    permissions: ['READ'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 20000,
    retryable: true,
    parallelSafe: true,
  },
  {
    name: 'browser.screenshot',
    description: 'Screenshot the current page. Stores an artifact; returns artifact id.',
    inputSchema: z.object({}),
    permissions: ['READ'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 15000,
    retryable: true,
    parallelSafe: true,
  },
  {
    name: 'browser.close',
    description: 'Close the browser.',
    inputSchema: z.object({}),
    permissions: ['SAFE'],
    riskLevel: 'SAFE',
    executionEnvironment: 'vm',
    timeoutMs: 10000,
    retryable: true,
    parallelSafe: false,
  },
  {
    name: 'browser.clear-state',
    description: 'Clear the persistent browser profile (cookies, storage) inside the VM. Cookie values are never logged.',
    inputSchema: z.object({}),
    permissions: ['WRITE'],
    riskLevel: 'WRITE',
    executionEnvironment: 'vm',
    timeoutMs: 15000,
    retryable: false,
    parallelSafe: false,
  },
  {
    name: 'http.request',
    description: 'HTTP request from the control plane with SSRF guards. Prefer VM browser for untrusted sites.',
    inputSchema: httpSchema,
    permissions: ['NETWORK'],
    riskLevel: 'EXTERNAL',
    executionEnvironment: 'control_plane',
    timeoutMs: 20000,
    retryable: true,
    parallelSafe: true,
  },
];

export function getTool(name: string): ToolDefinition | undefined {
  return TOOLS.find((t) => t.name === name);
}

export function toolsForAllowlist(allow: string[]): ToolDefinition[] {
  if (allow.includes('*')) return TOOLS;
  return TOOLS.filter((t) => allow.includes(t.name));
}

export function toModelTools(defs: ToolDefinition[]) {
  return defs.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: zodToJsonHint(t.inputSchema),
  }));
}

function zodToJsonHint(schema: z.ZodType): Record<string, unknown> {
  if (schema instanceof z.ZodObject) {
    const shape = schema.shape as Record<string, z.ZodType>;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [key, value] of Object.entries(shape)) {
      properties[key] = { type: guessZodType(value) };
      if (!value.isOptional()) required.push(key);
    }
    return { type: 'object', properties, required };
  }
  return { type: 'object' };
}

function guessZodType(schema: z.ZodType): string {
  const def = (schema as z.ZodType & { _def?: { typeName?: string } })._def;
  const n = def?.typeName ?? '';
  if (n.includes('Number')) return 'number';
  if (n.includes('Boolean')) return 'boolean';
  if (n.includes('Array')) return 'array';
  return 'string';
}

export const DESTRUCTIVE_COMMAND_RE =
  /\b(rm\s+-rf|mkfs|dd\s+if=|shutdown|reboot|drop\s+database|format\s+)\b/i;
