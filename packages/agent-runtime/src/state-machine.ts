import { ErrorCode, OpenBotError, type TaskStatus } from '@openbot/shared';

const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  CREATED: ['QUEUED', 'PLANNING', 'EXECUTING', 'CANCELLED'],
  QUEUED: ['PLANNING', 'CANCELLED'],
  PLANNING: ['AWAITING_APPROVAL', 'EXECUTING', 'FAILED', 'CANCELLED', 'PAUSED'],
  AWAITING_APPROVAL: ['EXECUTING', 'PLANNING', 'CANCELLED', 'PAUSED'],
  EXECUTING: [
    'TOOL_CALL',
    'VERIFYING',
    'PAUSED',
    'WAITING_FOR_USER',
    'WAITING_FOR_AUTH',
    'WAITING_FOR_APPROVAL',
    'FAILED',
    'CANCELLED',
    'COMPLETED',
  ],
  TOOL_CALL: ['OBSERVING', 'WAITING_FOR_APPROVAL', 'FAILED', 'CANCELLED', 'PAUSED'],
  OBSERVING: ['EXECUTING', 'RECOVERING', 'FAILED', 'CANCELLED', 'PAUSED'],
  VERIFYING: ['COMPLETED', 'RECOVERING', 'FAILED'],
  RECOVERING: ['EXECUTING', 'FAILED', 'CANCELLED'],
  PAUSED: ['EXECUTING', 'CANCELLED'],
  WAITING_FOR_USER: ['EXECUTING', 'CANCELLED'],
  WAITING_FOR_AUTH: ['EXECUTING', 'CANCELLED'],
  WAITING_FOR_APPROVAL: ['EXECUTING', 'TOOL_CALL', 'CANCELLED', 'FAILED'],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: TaskStatus, to: TaskStatus): void {
  if (!canTransition(from, to)) {
    throw new OpenBotError(ErrorCode.INVALID_TASK, `Illegal transition ${from} → ${to}`);
  }
}

export { TRANSITIONS };
