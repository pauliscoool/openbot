import { and, desc, eq, lte } from 'drizzle-orm';
import { getDb, routines, tasks, agents } from '@openbot/database';
import type { RoutineTrigger } from '@openbot/database';
import { TERMINAL_TASK_STATUSES, createId } from '@openbot/shared';
import { createAndEnqueueTask } from './enqueue-task.js';
import { createLogger } from './logger.js';

const logger = createLogger('routines');

export function computeNextRunAt(triggers: RoutineTrigger[], from = new Date()): Date | null {
  if (!triggers.length) return null;
  let soonest: Date | null = null;
  for (const trigger of triggers) {
    if (trigger.type === 'interval' && trigger.minutes && trigger.minutes > 0) {
      const minutes = Math.max(1, Math.min(trigger.minutes, 60 * 24 * 30));
      const next = new Date(from.getTime() + minutes * 60_000);
      if (!soonest || next < soonest) soonest = next;
    }
  }
  return soonest;
}

export function normalizeTriggers(raw: unknown): RoutineTrigger[] {
  if (!Array.isArray(raw)) return [];
  const out: RoutineTrigger[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.type === 'interval') {
      const minutes = Number(rec.minutes);
      if (!Number.isFinite(minutes) || minutes < 1) continue;
      out.push({
        id: typeof rec.id === 'string' ? rec.id : createId('trg'),
        type: 'interval',
        minutes: Math.max(1, Math.round(minutes)),
      });
    }
  }
  return out;
}

export async function runRoutineNow(opts: {
  routine: typeof routines.$inferSelect;
  vmId?: string | null;
  enqueue: (taskId: string, jobId?: string) => Promise<void>;
}): Promise<string | null> {
  const instruction = opts.routine.instruction.trim();
  if (!instruction) return null;
  const title = opts.routine.name.trim() || instruction.slice(0, 80);
  const taskId = await createAndEnqueueTask({
    organizationId: opts.routine.organizationId,
    agentId: opts.routine.agentId,
    userId: opts.routine.createdByUserId,
    title,
    objective: instruction,
    planFirst: false,
    vmId: opts.vmId,
    routineId: opts.routine.id,
    enqueue: opts.enqueue,
  });
  const db = getDb();
  const nextRunAt = opts.routine.enabled ? computeNextRunAt(opts.routine.triggers, new Date()) : null;
  await db
    .update(routines)
    .set({ lastRunAt: new Date(), nextRunAt, updatedAt: new Date() })
    .where(eq(routines.id, opts.routine.id));
  return taskId;
}

export function startRoutineTicker(enqueue: (taskId: string, jobId?: string) => Promise<void>): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const db = getDb();
      const due = await db
        .select()
        .from(routines)
        .where(and(eq(routines.enabled, true), lte(routines.nextRunAt, new Date())))
        .limit(20);
      for (const routine of due) {
        if (!routine.instruction.trim() || routine.triggers.length === 0) continue;
        const [latest] = await db
          .select({ status: tasks.status })
          .from(tasks)
          .where(eq(tasks.routineId, routine.id))
          .orderBy(desc(tasks.createdAt))
          .limit(1);
        if (latest && !(TERMINAL_TASK_STATUSES as string[]).includes(latest.status)) continue;
        const [agent] = await db.select({ vmId: agents.vmId }).from(agents).where(eq(agents.id, routine.agentId)).limit(1);
        await runRoutineNow({ routine, vmId: agent?.vmId, enqueue });
      }
    } catch (err) {
      logger.warn({ err }, 'routine tick failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), 15_000);
  void tick();
  return () => clearInterval(timer);
}
