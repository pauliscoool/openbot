import { getConfig } from '@openbot/config';
import { getDb, tasks } from '@openbot/database';
import { publishEvent } from '@openbot/event-bus';
import { createId } from '@openbot/shared';

export async function createAndEnqueueTask(opts: {
  organizationId: string;
  agentId: string;
  userId: string;
  title?: string;
  objective: string;
  planFirst?: boolean;
  vmId?: string | null;
  parentTaskId?: string | null;
  routineId?: string | null;
  enqueue: (taskId: string, jobId?: string) => Promise<void>;
}): Promise<string> {
  const cfg = getConfig();
  const db = getDb();
  const id = createId('tsk');
  await db.insert(tasks).values({
    id,
    organizationId: opts.organizationId,
    agentId: opts.agentId,
    createdByUserId: opts.userId,
    parentTaskId: opts.parentTaskId ?? undefined,
    routineId: opts.routineId ?? undefined,
    title: opts.title || opts.objective.slice(0, 80),
    objective: opts.objective,
    status: 'CREATED',
    planFirst: opts.planFirst ?? true,
    vmId: opts.vmId ?? undefined,
    tokenBudget: cfg.OPENBOT_MAX_TASK_TOKENS,
    toolBudget: cfg.OPENBOT_MAX_TOOL_CALLS,
    iterationBudget: cfg.OPENBOT_MAX_TASK_ITERATIONS,
    durationBudgetMs: cfg.OPENBOT_MAX_TASK_DURATION_MS,
  });
  await publishEvent({
    type: 'task.created',
    organizationId: opts.organizationId,
    taskId: id,
    agentId: opts.agentId,
    actor: opts.userId,
    summary: 'Task created',
    payload: { planFirst: opts.planFirst ?? true, routineId: opts.routineId ?? null },
  });
  await opts.enqueue(id, id);
  return id;
}
