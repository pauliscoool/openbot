import { z } from 'zod';

export const ErrorCode = {
  AGENT_NOT_FOUND: 'AGENT_NOT_FOUND',
  TASK_NOT_FOUND: 'TASK_NOT_FOUND',
  VM_NOT_READY: 'VM_NOT_READY',
  VM_START_FAILED: 'VM_START_FAILED',
  TOOL_NOT_ALLOWED: 'TOOL_NOT_ALLOWED',
  APPROVAL_REQUIRED: 'APPROVAL_REQUIRED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  MODEL_ERROR: 'MODEL_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_TASK: 'INVALID_TASK',
  PROVIDER_NOT_ENABLED: 'PROVIDER_NOT_ENABLED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  LOOP_DETECTED: 'LOOP_DETECTED',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  CHECKPOINT_NOT_FOUND: 'CHECKPOINT_NOT_FOUND',
  SECRET_BROKER_DENIED: 'SECRET_BROKER_DENIED',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class OpenBotError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'OpenBotError';
  }
}

export const TaskStatus = z.enum([
  'CREATED',
  'QUEUED',
  'PLANNING',
  'AWAITING_APPROVAL',
  'EXECUTING',
  'TOOL_CALL',
  'OBSERVING',
  'VERIFYING',
  'RECOVERING',
  'PAUSED',
  'WAITING_FOR_USER',
  'WAITING_FOR_AUTH',
  'WAITING_FOR_APPROVAL',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);
export type TaskStatus = z.infer<typeof TaskStatus>;

export const TERMINAL_TASK_STATUSES: TaskStatus[] = ['COMPLETED', 'FAILED', 'CANCELLED'];

export const VmLifecycle = z.enum([
  'CREATE',
  'BOOT',
  'READY',
  'RUNNING',
  'IDLE',
  'SUSPENDED',
  'STOPPED',
  'DESTROYED',
  'UNHEALTHY',
]);
export type VmLifecycle = z.infer<typeof VmLifecycle>;

export const AgentStatus = z.enum(['ONLINE', 'WORKING', 'WAITING', 'PAUSED', 'OFFLINE', 'ERROR']);
export type AgentStatus = z.infer<typeof AgentStatus>;

export const PermissionClass = z.enum([
  'SAFE',
  'READ',
  'WRITE',
  'EXECUTE',
  'NETWORK',
  'AUTHENTICATION',
  'EXTERNAL_SIDE_EFFECT',
  'DESTRUCTIVE',
]);
export type PermissionClass = z.infer<typeof PermissionClass>;

export const RiskLevel = z.enum(['SAFE', 'WRITE', 'EXTERNAL', 'DESTRUCTIVE']);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const NetworkPolicy = z.enum(['NO_NETWORK', 'ALLOWLIST_ONLY', 'FULL_OUTBOUND', 'CUSTOM']);
export type NetworkPolicy = z.infer<typeof NetworkPolicy>;

export const ApprovalStatus = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'ALWAYS_ALLOW_TASK']);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

export const FailureClass = z.enum([
  'TRANSIENT',
  'AUTH',
  'PERMISSION',
  'INVALID_INPUT',
  'TOOL_UNAVAILABLE',
  'NETWORK',
  'ENVIRONMENT',
  'MODEL',
  'USER_REQUIRED',
  'FATAL',
]);
export type FailureClass = z.infer<typeof FailureClass>;

export const MembershipRole = z.enum(['Owner', 'Admin', 'Member', 'Viewer']);
export type MembershipRole = z.infer<typeof MembershipRole>;

export const ComputerPersistence = z.enum(['persistent', 'ephemeral']);
export type ComputerPersistence = z.infer<typeof ComputerPersistence>;

export const PermissionProfile = z.enum(['read-only', 'standard', 'elevated', 'custom']);
export type PermissionProfile = z.infer<typeof PermissionProfile>;

export const EventType = z.enum([
  'task.created',
  'task.started',
  'task.paused',
  'task.resumed',
  'task.completed',
  'task.failed',
  'task.cancelled',
  'task.status',
  'agent.created',
  'agent.updated',
  'vm.created',
  'vm.started',
  'vm.stopped',
  'vm.crashed',
  'vm.heartbeat',
  'tool.requested',
  'tool.started',
  'tool.completed',
  'tool.failed',
  'tool.denied',
  'browser.opened',
  'browser.clicked',
  'browser.navigated',
  'approval.requested',
  'approval.approved',
  'approval.rejected',
  'plan.created',
  'plan.revised',
  'plan.approved',
  'plan.rejected',
  'plan.updated',
  'verification.started',
  'verification.passed',
  'verification.failed',
  'checkpoint.created',
  'checkpoint.restored',
  'agent.message.sent',
  'compaction.completed',
  'loop.detected',
  'budget.warning',
]);
export type EventType = z.infer<typeof EventType>;

export const ObservationSchema = z.object({
  status: z.enum(['success', 'error', 'needs_approval', 'needs_auth']),
  summary: z.string(),
  data: z.record(z.unknown()).default({}),
  artifacts: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  untrusted: z.boolean().default(true),
});
export type Observation = z.infer<typeof ObservationSchema>;

export const SuccessCriterionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('http'), url: z.string().url(), status: z.number().int() }),
  z.object({ type: z.literal('file_exists'), path: z.string() }),
  z.object({ type: z.literal('test'), command: z.string() }),
]);
export type SuccessCriterion = z.infer<typeof SuccessCriterionSchema>;

export const PlanStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  approved: z.boolean().default(false),
  status: z.enum(['pending', 'running', 'done', 'skipped', 'failed']).default('pending'),
});
export type PlanStep = z.infer<typeof PlanStepSchema>;

export const TaskPlanSchema = z.object({
  goal: z.string(),
  assumptions: z.array(z.string()).default([]),
  steps: z.array(PlanStepSchema),
  dependencies: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  toolsRequired: z.array(z.string()).default([]),
  expectedOutputs: z.array(z.string()).default([]),
  verificationStrategy: z.string(),
});
export type TaskPlan = z.infer<typeof TaskPlanSchema>;

export const AgentEnvelopeSchema = z.object({
  kind: z.enum(['TASK', 'RESULT', 'QUESTION', 'HANDOFF', 'BLOCKER', 'REQUEST_APPROVAL', 'STATUS']),
  fromAgentId: z.string(),
  toAgentId: z.string(),
  taskId: z.string(),
  payload: z.record(z.unknown()),
  allowedScope: z.array(z.string()).default([]),
  deadline: z.string().datetime().optional(),
});
export type AgentEnvelope = z.infer<typeof AgentEnvelopeSchema>;

export function createId(prefix = 'ob'): string {
  return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

export { redact, redactValue, pinoRedactPaths } from './redact.js';

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return [...bytes].reduce((acc, b) => acc + b.toString(16).padStart(2, '0'), '');
}

export async function hashSha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
