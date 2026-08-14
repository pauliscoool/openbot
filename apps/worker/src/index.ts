import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { getConfig } from '@openbot/config';
import { runTask } from '@openbot/agent-runtime';
import { touchWorkerHeartbeat } from '@openbot/event-bus';
import pino from 'pino';
import { pinoRedactPaths } from '@openbot/shared';

const cfg = getConfig();
const log = pino({ name: 'worker', level: cfg.OPENBOT_LOG_LEVEL, redact: { paths: pinoRedactPaths, remove: true } });
const connection = new Redis(cfg.OPENBOT_REDIS_URL, { maxRetriesPerRequest: null });
const workerId = `worker-${process.pid}-${Math.random().toString(16).slice(2, 8)}`;

const worker = new Worker(
  'openbot-tasks',
  async (job) => {
    const taskId = String(job.data.taskId);
    log.info({ taskId, workerId, jobId: job.id }, 'running task');
    await runTask(taskId, { workerId });
  },
  { connection, concurrency: cfg.OPENBOT_MAX_CONCURRENT_TASKS },
);

worker.on('failed', (job, err) => {
  log.error({ err, jobId: job?.id }, 'job failed');
});

log.info({ workerId }, 'OpenBot worker listening');

setInterval(() => {
  touchWorkerHeartbeat();
  void connection.set('openbot:worker:heartbeat', String(Date.now()), 'EX', 30);
}, 10_000);
touchWorkerHeartbeat();
void connection.set('openbot:worker:heartbeat', String(Date.now()), 'EX', 30);

process.on('SIGTERM', async () => {
  await worker.close();
  process.exit(0);
});
