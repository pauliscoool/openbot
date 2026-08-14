/** DEFERRED — Phase 7+. Cron lives on the worker, never in the browser. */
export const SCHEDULER_PHASE = 7 as const;
export interface ScheduleSpec {
  timezone: string;
  cron?: string;
  onceAt?: Date;
}
export interface Scheduler {
  enqueue(_agentId: string, _spec: ScheduleSpec): Promise<string>;
}
