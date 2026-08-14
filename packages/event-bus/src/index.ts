import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import { getDb, taskEvents } from '@openbot/database';
import { createId, type EventType } from '@openbot/shared';

export interface DomainEvent {
  id: string;
  type: EventType | string;
  organizationId: string;
  taskId?: string;
  agentId?: string;
  vmId?: string;
  actor: string;
  summary: string;
  payload: Record<string, unknown>;
  correlationId?: string;
  severity?: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR' | 'CRITICAL';
  createdAt: Date;
}

const local = new EventEmitter();
local.setMaxListeners(200);

let redis: Redis | undefined;

export function getEventRedis(url: string): Redis {
  redis ??= new Redis(url, { maxRetriesPerRequest: null });
  return redis;
}

export async function publishEvent(event: Omit<DomainEvent, 'id' | 'createdAt'> & { id?: string }): Promise<DomainEvent> {
  const full: DomainEvent = {
    ...event,
    id: event.id ?? createId('evt'),
    createdAt: new Date(),
    severity: event.severity ?? 'INFO',
  };
  const db = getDb();
  await db.insert(taskEvents).values({
    id: full.id,
    organizationId: full.organizationId,
    taskId: full.taskId,
    agentId: full.agentId,
    vmId: full.vmId,
    actor: full.actor,
    type: full.type,
    summary: full.summary,
    payload: full.payload,
    correlationId: full.correlationId,
    severity: full.severity,
    createdAt: full.createdAt,
  });
  local.emit('event', full);
  if (full.taskId) local.emit(`task:${full.taskId}`, full);
  if (full.agentId) local.emit(`agent:${full.agentId}`, full);
  if (full.vmId) local.emit(`vm:${full.vmId}`, full);
  return full;
}

export function subscribe(channel: string, handler: (e: DomainEvent) => void): () => void {
  local.on(channel, handler);
  return () => local.off(channel, handler);
}

export function toSse(event: DomainEvent): string {
  return `id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`;
}

let workerBeatAt = 0;

export function touchWorkerHeartbeat(): void {
  workerBeatAt = Date.now();
}

export function isWorkerHeartbeatFresh(maxMs = 45_000): boolean {
  return workerBeatAt > 0 && Date.now() - workerBeatAt < maxMs;
}
