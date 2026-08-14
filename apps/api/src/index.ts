import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import { createAuth, handleAuthHttp } from './auth.js';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { eq, and, desc, sql, inArray, isNotNull } from 'drizzle-orm';
import { getConfig } from '@openbot/config';
import {
  getDb,
  agents,
  agentVersions,
  tasks,
  taskPlans,
  taskEvents,
  approvals,
  virtualComputers,
  artifacts,
  auditLogs,
  memberships,
  planVersions,
  routines,
  users,
} from '@openbot/database';
import { publishEvent, subscribe, toSse, isWorkerHeartbeatFresh } from '@openbot/event-bus';
import { createComputeProvider, computeProviderLabel } from '@openbot/vm-runtime';
import { createStorage } from '@openbot/storage';
import { transition } from '@openbot/agent-runtime';
import { createId, ErrorCode, OpenBotError, TaskPlanSchema } from '@openbot/shared';
import { requireSession } from './session.js';
import { createLogger } from './logger.js';
import { AGENT_TEMPLATES } from './templates.js';
import { createAndEnqueueTask } from './enqueue-task.js';
import { computeNextRunAt, normalizeTriggers, runRoutineNow, startRoutineTicker } from './routines.js';
import {
  deleteProvider,
  listProviders,
  listSelectableModels,
  upsertBuiltinProvider,
  upsertCustomProvider,
} from './providers.js';

const DEFAULT_BOT_AVATAR = JSON.stringify({ kind: 'blob', shape: 'cloud', eyes: 'dashes' });
const DEFAULT_BOT_ACCENT = '#8B5CF6';
const AGENT_PATCH_KEYS = [
  'name',
  'title',
  'description',
  'avatar',
  'accent',
  'notifyEnabled',
  'systemInstructions',
  'personality',
  'model',
  'modelProvider',
  'status',
] as const;

const logger = createLogger('api');

function sendError(reply: { status: (n: number) => { send: (b: unknown) => unknown } }, err: unknown) {
  if (err instanceof OpenBotError) {
    const status =
      err.code === ErrorCode.UNAUTHORIZED
        ? 401
        : err.code === ErrorCode.FORBIDDEN
          ? 403
          : err.code === ErrorCode.AGENT_NOT_FOUND || err.code === ErrorCode.TASK_NOT_FOUND
            ? 404
            : err.code === ErrorCode.RATE_LIMITED
              ? 429
              : 400;
    return reply.status(status).send({ error: { code: err.code, message: err.message, details: err.details } });
  }
  logger.error({ err }, 'unhandled');
  return reply.status(500).send({
    error: { code: 'INTERNAL', message: 'The control plane hit an unexpected error. Check API logs.' },
  });
}

export type StartApiOptions = {
  enqueue?: (taskId: string, jobId?: string) => Promise<void>;
};

export async function startApi(options: StartApiOptions = {}) {
  const cfg = getConfig();
  const auth = createAuth();
  const db = getDb();
  const inline = cfg.OPENBOT_QUEUE_DRIVER === 'inline' || Boolean(options.enqueue);
  const redis = inline ? null : new Redis(cfg.OPENBOT_REDIS_URL, { maxRetriesPerRequest: null });
  const queue = redis ? new Queue('openbot-tasks', { connection: redis }) : null;
  const enqueue =
    options.enqueue ??
    (async (taskId: string, jobId?: string) => {
      if (!queue) throw new Error('Task queue is not configured');
      await queue.add('run', { taskId }, { jobId: jobId ?? taskId, removeOnComplete: 100 });
    });
  const compute = createComputeProvider(cfg);
  const storage = createStorage();

  async function provisionComputer(
    agentId: string,
    organizationId: string,
    agentName: string,
    persistence: string,
  ): Promise<string | null> {
    try {
      const vmId = createId('vm');
      const inst = await compute.create(vmId, {
        name: `${agentName}'s computer`,
        persistence: persistence === 'ephemeral' ? 'ephemeral' : 'persistent',
        memoryBytes: cfg.OPENBOT_MAX_VM_MEMORY,
        cpu: cfg.OPENBOT_MAX_VM_CPU,
        networkPolicy: 'ALLOWLIST_ONLY',
        allowedDomains: [],
        demo: cfg.OPENBOT_DEMO_MODE,
      });
      await db.insert(virtualComputers).values({
        id: vmId,
        organizationId,
        agentId,
        name: `${agentName}'s computer`,
        provider: computeProviderLabel(cfg),
        persistence: persistence === 'ephemeral' ? 'ephemeral' : 'persistent',
        lifecycle: inst.lifecycle,
        containerId: inst.containerId,
        volumeName: inst.volumeName,
        demo: cfg.OPENBOT_DEMO_MODE,
      });
      return vmId;
    } catch (err) {
      logger.warn({ err, agentId }, 'could not provision computer');
      return null;
    }
  }

  async function hydrateStoredComputers(): Promise<void> {
    const rows = await db.select().from(virtualComputers);
    for (const row of rows) {
      try {
        compute.hydrate?.({
          id: row.id,
          guestToken: '',
          endpoint: '',
          lifecycle: row.lifecycle,
        });
        await compute.health(row.id);
      } catch {
        try {
          await compute.create(row.id, {
            name: row.name,
            persistence: row.persistence === 'ephemeral' ? 'ephemeral' : 'persistent',
            memoryBytes: row.memoryBytes,
            cpu: row.cpuLimit,
            networkPolicy: row.networkPolicy,
            allowedDomains: row.allowedDomains ?? [],
            demo: row.demo,
          });
        } catch (err) {
          logger.warn({ err, id: row.id }, 'could not hydrate computer');
        }
      }
    }
  }

  const app = Fastify({ logger: false, bodyLimit: 8_000_000 });
  await app.register(cors, { origin: cfg.OPENBOT_WEB_URL, credentials: true });
  await app.register(cookie);
  await app.register(websocket);
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  if (!cfg.OPENBOT_DESKTOP) {
    await app.register(swagger, {
      openapi: {
        info: { title: 'OpenBot API', version: '1.0.0' },
        servers: [{ url: '/api/v1' }],
      },
    });
    await app.register(swaggerUi, { routePrefix: '/api/docs' });
  }

  app.addHook('preHandler', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    if (req.url.startsWith('/api/auth')) return;
    const origin = req.headers.origin;
    if (origin && origin !== cfg.OPENBOT_WEB_URL && origin !== cfg.OPENBOT_API_URL) {
      return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'CSRF origin rejected' } });
    }
  });

  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    if (req.url.startsWith('/api/auth')) {
      done(null, body);
      return;
    }
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    async handler(req, reply) {
      return handleAuthHttp(auth, req, reply);
    },
  });

  app.get('/health', async () => ({ ok: true, service: 'api' }));
  app.get('/ready', async () => {
    if (redis) await redis.ping();
    return { ok: true };
  });

  app.get('/api/v1/system/health', async () => {
    const hb = redis ? await redis.get('openbot:worker:heartbeat') : null;
    return {
      database: true,
      redis: inline ? 'inline' : (await redis!.ping()) === 'PONG',
      worker: isWorkerHeartbeatFresh() || Boolean(hb && Date.now() - Number(hb) < 45_000),
      vm: cfg.OPENBOT_DEMO_MODE ? 'demo' : cfg.OPENBOT_VM_PROVIDER,
      model: cfg.OPENBOT_MODEL_PROVIDER,
      demo: cfg.OPENBOT_DEMO_MODE,
      desktop: cfg.OPENBOT_DESKTOP,
    };
  });

  app.get('/api/v1/auth/config', async () => ({
    github: Boolean(cfg.GITHUB_CLIENT_ID && cfg.GITHUB_CLIENT_SECRET),
    demo: cfg.OPENBOT_DEMO_MODE,
  }));

  app.get('/api/v1/me', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      return { user: s.user, organizationId: s.organizationId, role: s.role, demo: cfg.OPENBOT_DEMO_MODE };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.patch('/api/v1/me', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const body = req.body as { name?: string; image?: string | null };
      const patch: { name?: string; image?: string | null; updatedAt: Date } = { updatedAt: new Date() };
      if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
      if ('image' in body) {
        if (body.image === null || body.image === '') patch.image = null;
        else if (typeof body.image === 'string') {
          if (body.image.length > 1_500_000) {
            throw new OpenBotError(ErrorCode.VALIDATION_ERROR, 'Image is too large');
          }
          patch.image = body.image;
        }
      }
      await db.update(users).set(patch).where(eq(users.id, s.user.id));
      const [user] = await db.select().from(users).where(eq(users.id, s.user.id)).limit(1);
      return { user };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/providers', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      return await listProviders(s.organizationId);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/providers/models', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const models = await listSelectableModels(s.organizationId);
      return { models };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.put('/api/v1/providers/custom', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const body = req.body as {
        id?: string;
        name: string;
        baseUrl: string;
        apiKey: string;
        models?: { id: string; name: string }[];
      };
      const provider = await upsertCustomProvider(s.organizationId, {
        id: body.id,
        name: body.name,
        baseUrl: body.baseUrl,
        apiKey: body.apiKey,
        models: body.models ?? [],
      });
      return { provider };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.put('/api/v1/providers/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as { apiKey?: string; name?: string; baseUrl?: string; models?: { id: string; name: string }[] };
      if (id.startsWith('custom.')) {
        const provider = await upsertCustomProvider(s.organizationId, {
          id,
          name: body.name || 'Custom',
          baseUrl: body.baseUrl || '',
          apiKey: body.apiKey || '',
          models: body.models ?? [],
        });
        return { provider };
      }
      if (!body.apiKey?.trim()) throw new OpenBotError(ErrorCode.VALIDATION_ERROR, 'API key is required');
      const provider = await upsertBuiltinProvider(s.organizationId, id, body.apiKey);
      return { provider };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.delete('/api/v1/providers/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      await deleteProvider(s.organizationId, id);
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/templates/agents', async () => ({ templates: AGENT_TEMPLATES }));

  app.get('/api/v1/stats', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const org = s.organizationId;
      const [agentCount] = await db.select({ n: sql<number>`count(*)` }).from(agents).where(eq(agents.organizationId, org));
      const [taskCount] = await db
        .select({ n: sql<number>`count(*)` })
        .from(tasks)
        .where(and(eq(tasks.organizationId, org), inArray(tasks.status, ['EXECUTING', 'TOOL_CALL', 'OBSERVING', 'PLANNING'])));
      const [approvalCount] = await db
        .select({ n: sql<number>`count(*)` })
        .from(approvals)
        .where(and(eq(approvals.organizationId, org), eq(approvals.status, 'PENDING')));
      const [vmCount] = await db
        .select({ n: sql<number>`count(*)` })
        .from(virtualComputers)
        .where(and(eq(virtualComputers.organizationId, org), inArray(virtualComputers.lifecycle, ['RUNNING', 'READY', 'IDLE'])));
      const recent = await db
        .select()
        .from(taskEvents)
        .where(eq(taskEvents.organizationId, org))
        .orderBy(desc(taskEvents.createdAt))
        .limit(12);
      return {
        agents: Number(agentCount?.n ?? 0),
        activeTasks: Number(taskCount?.n ?? 0),
        pendingApprovals: Number(approvalCount?.n ?? 0),
        onlineComputers: Number(vmCount?.n ?? 0),
        recent,
        demo: cfg.OPENBOT_DEMO_MODE,
      };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/search', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const q = String((req.query as { q?: string }).q ?? '').toLowerCase();
      const agentHits = await db.select().from(agents).where(eq(agents.organizationId, s.organizationId));
      const taskHits = await db.select().from(tasks).where(eq(tasks.organizationId, s.organizationId));
      const eventHits = await db.select().from(taskEvents).where(eq(taskEvents.organizationId, s.organizationId)).orderBy(desc(taskEvents.createdAt)).limit(80);
      return {
        agents: agentHits.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 8),
        tasks: taskHits.filter((t) => t.title.toLowerCase().includes(q) || t.objective.toLowerCase().includes(q)).slice(0, 8),
        events: eventHits.filter((e) => e.summary.toLowerCase().includes(q) || e.type.toLowerCase().includes(q)).slice(0, 8),
      };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/agents', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const rows = await db.select().from(agents).where(eq(agents.organizationId, s.organizationId)).orderBy(desc(agents.updatedAt));
      const active = await db
        .select({ agentId: tasks.agentId, status: tasks.status })
        .from(tasks)
        .where(
          and(
            eq(tasks.organizationId, s.organizationId),
            inArray(tasks.status, [
              'CREATED',
              'QUEUED',
              'PLANNING',
              'EXECUTING',
              'TOOL_CALL',
              'OBSERVING',
              'VERIFYING',
              'RECOVERING',
              'WAITING_FOR_USER',
              'WAITING_FOR_AUTH',
              'WAITING_FOR_APPROVAL',
              'AWAITING_APPROVAL',
              'PAUSED',
            ]),
          ),
        );
      const byAgent = new Map<string, string>();
      for (const t of active) {
        const working = [
          'CREATED',
          'QUEUED',
          'PLANNING',
          'EXECUTING',
          'TOOL_CALL',
          'OBSERVING',
          'VERIFYING',
          'RECOVERING',
        ].includes(t.status);
        const prev = byAgent.get(t.agentId);
        if (working) byAgent.set(t.agentId, 'WORKING');
        else if (prev !== 'WORKING') byAgent.set(t.agentId, 'WAITING');
      }
      return {
        agents: rows.map((a) => ({
          ...a,
          status: byAgent.get(a.id) ?? (a.status === 'WORKING' || a.status === 'WAITING' ? 'ONLINE' : a.status),
        })),
      };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/agents', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const body = req.body as Record<string, unknown>;
      const id = createId('agt');
      const versionId = createId('ver');
      const providerStatus = await listProviders(s.organizationId);
      const firstConfigured = providerStatus.providers.find((p) => p.configured);
      const defaultProvider = String(
        body.modelProvider ?? firstConfigured?.id ?? cfg.OPENBOT_MODEL_PROVIDER,
      );
      const defaultModel = String(
        body.model ?? firstConfigured?.models[0]?.id ?? cfg.OPENBOT_MODEL,
      );
      const snapshot = {
        name: String(body.name ?? 'New Bot'),
        systemInstructions: String(body.systemInstructions ?? 'You are a careful OpenBot teammate.'),
        personality: String(body.personality ?? 'Professional'),
        modelProvider: defaultProvider,
        model: defaultModel,
        toolPermissions: Array.isArray(body.toolPermissions) ? body.toolPermissions.map(String) : ['*'],
        permissionProfile: String(body.permissionProfile ?? 'standard'),
        networkPolicy: String(body.networkPolicy ?? 'ALLOWLIST_ONLY'),
        allowedDomains: Array.isArray(body.allowedDomains)
          ? body.allowedDomains.map(String)
          : String(body.allowedDomains ?? '')
              .split(',')
              .map((d) => d.trim())
              .filter(Boolean),
        computerPersistence: String(body.computerPersistence ?? 'persistent'),
      };
      await db.insert(agents).values({
        id,
        organizationId: s.organizationId,
        createdByUserId: s.user.id,
        name: snapshot.name,
        title: String(body.title ?? ''),
        description: String(body.description ?? ''),
        avatar: typeof body.avatar === 'string' && body.avatar ? body.avatar : DEFAULT_BOT_AVATAR,
        accent: String(body.accent ?? DEFAULT_BOT_ACCENT),
        notifyEnabled: body.notifyEnabled !== false && body.notifyEnabled !== 'false',
        systemInstructions: snapshot.systemInstructions,
        personality: snapshot.personality,
        modelProvider: snapshot.modelProvider,
        model: snapshot.model,
        toolPermissions: snapshot.toolPermissions as string[],
        permissionProfile: snapshot.permissionProfile,
        networkPolicy: snapshot.networkPolicy as 'ALLOWLIST_ONLY',
        allowedDomains: snapshot.allowedDomains,
        computerPersistence: snapshot.computerPersistence,
        currentVersionId: versionId,
        status: 'ONLINE',
      });
      await db.insert(agentVersions).values({
        id: versionId,
        agentId: id,
        organizationId: s.organizationId,
        version: 1,
        snapshot,
      });
      await db.insert(auditLogs).values({
        id: createId('aud'),
        organizationId: s.organizationId,
        actorUserId: s.user.id,
        action: 'agent.create',
        resourceType: 'agent',
        resourceId: id,
        result: 'success',
      });
      const vmId = await provisionComputer(id, s.organizationId, snapshot.name, snapshot.computerPersistence);
      if (vmId) {
        await db.update(agents).set({ vmId, updatedAt: new Date() }).where(eq(agents.id, id));
      }
      const [agent] = await db.select().from(agents).where(eq(agents.id, id)).limit(1);
      return reply.status(201).send({ id, agent });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/agents/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [row] = await db
        .select()
        .from(agents)
        .where(and(eq(agents.id, id), eq(agents.organizationId, s.organizationId)))
        .limit(1);
      if (!row) throw new OpenBotError(ErrorCode.AGENT_NOT_FOUND, 'Agent not found');
      return { agent: row };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.patch('/api/v1/agents/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      for (const key of AGENT_PATCH_KEYS) {
        if (key in body) patch[key] = body[key];
      }
      await db
        .update(agents)
        .set(patch as Partial<typeof agents.$inferInsert>)
        .where(and(eq(agents.id, id), eq(agents.organizationId, s.organizationId)));
      const [agent] = await db
        .select()
        .from(agents)
        .where(and(eq(agents.id, id), eq(agents.organizationId, s.organizationId)))
        .limit(1);
      return { ok: true, agent };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.delete('/api/v1/agents/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      await db.delete(agents).where(and(eq(agents.id, id), eq(agents.organizationId, s.organizationId)));
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/agents/:id/export', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [row] = await db.select().from(agents).where(and(eq(agents.id, id), eq(agents.organizationId, s.organizationId)));
      if (!row) throw new OpenBotError(ErrorCode.AGENT_NOT_FOUND, 'Agent not found');
      return {
        name: row.name,
        description: row.description,
        instructions: row.systemInstructions,
        tools: row.toolPermissions,
        permissions: { profile: row.permissionProfile, network: row.networkPolicy },
        skills: [],
      };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/agents/:id/computer', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [row] = await db
        .select()
        .from(agents)
        .where(and(eq(agents.id, id), eq(agents.organizationId, s.organizationId)))
        .limit(1);
      if (!row) throw new OpenBotError(ErrorCode.AGENT_NOT_FOUND, 'Agent not found');
      if (row.vmId) return { id: row.vmId, existing: true };
      const vmId = await provisionComputer(id, s.organizationId, row.name, row.computerPersistence);
      if (!vmId) throw new OpenBotError(ErrorCode.VM_START_FAILED, 'Could not start a computer for this bot');
      await db.update(agents).set({ vmId, updatedAt: new Date() }).where(eq(agents.id, id));
      return { id: vmId, existing: false };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/agents/:id/events', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const rows = await db
        .select()
        .from(taskEvents)
        .where(and(eq(taskEvents.organizationId, s.organizationId), eq(taskEvents.agentId, id)))
        .orderBy(desc(taskEvents.createdAt))
        .limit(200);
      return { events: rows.reverse() };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/agents/:id/routines', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const rows = await db
        .select()
        .from(routines)
        .where(and(eq(routines.agentId, id), eq(routines.organizationId, s.organizationId)))
        .orderBy(desc(routines.updatedAt));
      return { routines: rows };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/routines', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const body = req.body as { agentId: string; name?: string; instruction?: string; enabled?: boolean; triggers?: unknown };
      const [agent] = await db
        .select()
        .from(agents)
        .where(and(eq(agents.id, body.agentId), eq(agents.organizationId, s.organizationId)))
        .limit(1);
      if (!agent) throw new OpenBotError(ErrorCode.AGENT_NOT_FOUND, 'Agent not found');
      const triggers = normalizeTriggers(body.triggers);
      const enabled = body.enabled !== false;
      const id = createId('rtn');
      await db.insert(routines).values({
        id,
        organizationId: s.organizationId,
        agentId: body.agentId,
        createdByUserId: s.user.id,
        name: String(body.name ?? ''),
        instruction: String(body.instruction ?? ''),
        enabled,
        triggers,
        nextRunAt: enabled ? computeNextRunAt(triggers) : null,
      });
      const [routine] = await db.select().from(routines).where(eq(routines.id, id)).limit(1);
      return reply.status(201).send({ id, routine });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/routines/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [routine] = await db
        .select()
        .from(routines)
        .where(and(eq(routines.id, id), eq(routines.organizationId, s.organizationId)))
        .limit(1);
      if (!routine) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Routine not found');
      const runs = await db
        .select()
        .from(tasks)
        .where(eq(tasks.routineId, id))
        .orderBy(desc(tasks.createdAt))
        .limit(40);
      return { routine, runs };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.patch('/api/v1/routines/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [existing] = await db
        .select()
        .from(routines)
        .where(and(eq(routines.id, id), eq(routines.organizationId, s.organizationId)))
        .limit(1);
      if (!existing) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Routine not found');
      const body = req.body as { name?: string; instruction?: string; enabled?: boolean; triggers?: unknown };
      const triggers = body.triggers !== undefined ? normalizeTriggers(body.triggers) : existing.triggers;
      const enabled = body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled;
      await db
        .update(routines)
        .set({
          name: body.name !== undefined ? String(body.name) : existing.name,
          instruction: body.instruction !== undefined ? String(body.instruction) : existing.instruction,
          enabled,
          triggers,
          nextRunAt: enabled ? computeNextRunAt(triggers, new Date()) : null,
          updatedAt: new Date(),
        })
        .where(eq(routines.id, id));
      const [routine] = await db.select().from(routines).where(eq(routines.id, id)).limit(1);
      return { ok: true, routine };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.delete('/api/v1/routines/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      await db.delete(routines).where(and(eq(routines.id, id), eq(routines.organizationId, s.organizationId)));
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/routines/:id/test-run', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [routine] = await db
        .select()
        .from(routines)
        .where(and(eq(routines.id, id), eq(routines.organizationId, s.organizationId)))
        .limit(1);
      if (!routine) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Routine not found');
      if (!routine.instruction.trim()) {
        throw new OpenBotError(ErrorCode.INVALID_TASK, 'Add an instruction before running this routine');
      }
      const [agent] = await db.select().from(agents).where(eq(agents.id, routine.agentId)).limit(1);
      const taskId = await runRoutineNow({ routine, vmId: agent?.vmId, enqueue });
      return { id: taskId, taskId };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/tasks', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const body = req.body as {
        agentId: string;
        title?: string;
        objective: string;
        planFirst?: boolean;
        vmId?: string;
        parentTaskId?: string;
      };
      if (!body.objective?.trim()) throw new OpenBotError(ErrorCode.INVALID_TASK, 'Objective is required');
      const [agentRow] = await db
        .select()
        .from(agents)
        .where(and(eq(agents.id, body.agentId), eq(agents.organizationId, s.organizationId)))
        .limit(1);
      if (!agentRow) throw new OpenBotError(ErrorCode.AGENT_NOT_FOUND, 'Agent not found');
      const id = await createAndEnqueueTask({
        organizationId: s.organizationId,
        agentId: body.agentId,
        userId: s.user.id,
        title: body.title,
        objective: body.objective,
        planFirst: body.planFirst ?? true,
        vmId: body.vmId ?? agentRow.vmId,
        parentTaskId: body.parentTaskId,
        enqueue,
      });
      return reply.status(201).send({ id });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/tasks', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const q = req.query as { agentId?: string; routineId?: string };
      const rows = await db.select().from(tasks).where(eq(tasks.organizationId, s.organizationId)).orderBy(desc(tasks.createdAt));
      return {
        tasks: rows.filter((t) => {
          if (q.agentId && t.agentId !== q.agentId) return false;
          if (q.routineId && t.routineId !== q.routineId) return false;
          return true;
        }),
      };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/tasks/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [task] = await db.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.organizationId, s.organizationId)));
      if (!task) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Task not found');
      const [plan] = await db.select().from(taskPlans).where(eq(taskPlans.taskId, id)).orderBy(desc(taskPlans.version)).limit(1);
      const events = await db.select().from(taskEvents).where(eq(taskEvents.taskId, id)).orderBy(taskEvents.createdAt);
      const files = await db.select().from(artifacts).where(eq(artifacts.taskId, id));
      const pending = await db.select().from(approvals).where(eq(approvals.taskId, id));
      return { task, plan, events, artifacts: files, approvals: pending };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  for (const action of ['pause', 'resume', 'cancel'] as const) {
    app.post(`/api/v1/tasks/:id/${action}`, async (req, reply) => {
      try {
        const s = await requireSession(auth, req);
        const id = (req.params as { id: string }).id;
        const [task] = await db.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.organizationId, s.organizationId)));
        if (!task) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Task not found');
        if (action === 'pause') {
          await db.update(tasks).set({ pauseRequested: true }).where(eq(tasks.id, id));
          await transition(id, 'PAUSED').catch(() => undefined);
        }
        if (action === 'resume') {
          await db.update(tasks).set({ pauseRequested: false }).where(eq(tasks.id, id));
          await enqueue(id, `${id}-resume-${Date.now()}`);
        }
        if (action === 'cancel') {
          await db.update(tasks).set({ cancelRequested: true }).where(eq(tasks.id, id));
          await transition(id, 'CANCELLED', { completedAt: new Date() }).catch(async () => {
            await db.update(tasks).set({ status: 'CANCELLED', completedAt: new Date() }).where(eq(tasks.id, id));
          });
        }
        return { ok: true };
      } catch (err) {
        return sendError(reply, err);
      }
    });
  }

  app.post('/api/v1/tasks/:id/plan/approve', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as { plan?: unknown };
      const [plan] = await db.select().from(taskPlans).where(eq(taskPlans.taskId, id)).limit(1);
      if (!plan) throw new OpenBotError(ErrorCode.INVALID_TASK, 'No plan to approve');
      const next = body.plan ? TaskPlanSchema.parse(body.plan) : TaskPlanSchema.parse(plan.plan);
      next.steps = next.steps.map((st) => ({ ...st, approved: true }));
      await db.update(taskPlans).set({ plan: next, status: 'approved', version: plan.version + 1 }).where(eq(taskPlans.id, plan.id));
      await db.insert(planVersions).values({
        id: createId('pv'),
        organizationId: s.organizationId,
        taskId: id,
        planId: plan.id,
        version: plan.version + 1,
        plan: next,
      });
      await publishEvent({
        type: 'plan.approved',
        organizationId: s.organizationId,
        taskId: id,
        actor: s.user.id,
        summary: 'Plan approved',
        payload: next as unknown as Record<string, unknown>,
      });
      await enqueue(id, `${id}-approved-${Date.now()}`);
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/tasks/:id/plan/reject', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      await db.update(taskPlans).set({ status: 'rejected' }).where(eq(taskPlans.taskId, id));
      await transition(id, 'CANCELLED', { completedAt: new Date(), errorMessage: 'Plan rejected' }).catch(async () => {
        await db.update(tasks).set({ status: 'CANCELLED', completedAt: new Date(), errorMessage: 'Plan rejected' }).where(eq(tasks.id, id));
      });
      await publishEvent({
        type: 'plan.rejected',
        organizationId: s.organizationId,
        taskId: id,
        actor: s.user.id,
        summary: 'Plan rejected',
        payload: {},
      });
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/tasks/:id/plan/revise', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as { instruction: string };
      await publishEvent({
        type: 'plan.revised',
        organizationId: s.organizationId,
        taskId: id,
        actor: s.user.id,
        summary: 'User requested a plan revision',
        payload: { instruction: body.instruction },
      });
      await db.update(tasks).set({ status: 'PLANNING', objective: body.instruction }).where(eq(tasks.id, id));
      await enqueue(id, `${id}-revise-${Date.now()}`);
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/approvals', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const rows = await db
        .select()
        .from(approvals)
        .where(and(eq(approvals.organizationId, s.organizationId), eq(approvals.status, 'PENDING')));
      return { approvals: rows };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/approvals/:id/decide', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as { decision: 'approve' | 'reject' | 'always' };
      const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
      if (!row || row.organizationId !== s.organizationId) throw new OpenBotError(ErrorCode.FORBIDDEN, 'Approval not found');
      const status = body.decision === 'reject' ? 'REJECTED' : body.decision === 'always' ? 'ALWAYS_ALLOW_TASK' : 'APPROVED';
      await db
        .update(approvals)
        .set({ status, decidedByUserId: s.user.id, decidedAt: new Date() })
        .where(eq(approvals.id, id));
      await publishEvent({
        type: body.decision === 'reject' ? 'approval.rejected' : 'approval.approved',
        organizationId: s.organizationId,
        taskId: row.taskId,
        actor: s.user.id,
        summary: `Approval ${status}`,
        payload: { approvalId: id, tool: row.toolName },
      });
      await db.insert(auditLogs).values({
        id: createId('aud'),
        organizationId: s.organizationId,
        actorUserId: s.user.id,
        action: `approval.${body.decision}`,
        resourceType: 'approval',
        resourceId: id,
        result: status,
        metadata: { tool: row.toolName },
      });
      if (body.decision !== 'reject') {
        await enqueue(row.taskId, `${row.taskId}-appr-${Date.now()}`);
      } else {
        await db.update(tasks).set({ status: 'FAILED', errorMessage: 'Approval rejected' }).where(eq(tasks.id, row.taskId));
      }
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/vms', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      // Computers are 1:1 with bots — never list orphan / standalone computers.
      const rows = await db
        .select()
        .from(virtualComputers)
        .where(and(eq(virtualComputers.organizationId, s.organizationId), isNotNull(virtualComputers.agentId)));
      return { computers: rows };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  /** Standalone computer create is disabled — computers are provisioned with bots only. */
  app.post('/api/v1/vms', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const body = req.body as { name?: string; agentId?: string };
      if (!body.agentId) {
        throw new OpenBotError(
          ErrorCode.INVALID_TASK,
          'Computers are created with bots. Create a bot or open a bot’s computer instead.',
        );
      }
      const [agent] = await db
        .select()
        .from(agents)
        .where(and(eq(agents.id, body.agentId), eq(agents.organizationId, s.organizationId)));
      if (!agent) throw new OpenBotError(ErrorCode.INVALID_TASK, 'Bot not found');
      if (agent.vmId) {
        const [existing] = await db.select().from(virtualComputers).where(eq(virtualComputers.id, agent.vmId));
        return { id: agent.vmId, demo: existing?.demo ?? cfg.OPENBOT_DEMO_MODE, existing: true };
      }
      const vmId = await provisionComputer(agent.id, s.organizationId, agent.name, agent.computerPersistence);
      if (!vmId) throw new OpenBotError(ErrorCode.VM_NOT_READY, 'Could not provision computer');
      await db.update(agents).set({ vmId, updatedAt: new Date() }).where(eq(agents.id, agent.id));
      return { id: vmId, demo: cfg.OPENBOT_DEMO_MODE };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/vms/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [row] = await db
        .select()
        .from(virtualComputers)
        .where(and(eq(virtualComputers.id, id), eq(virtualComputers.organizationId, s.organizationId)));
      if (!row) throw new OpenBotError(ErrorCode.VM_NOT_READY, 'Computer not found');
      return { computer: row };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  for (const action of ['start', 'stop', 'restart'] as const) {
    app.post(`/api/v1/vms/:id/${action}`, async (req, reply) => {
      try {
        const s = await requireSession(auth, req);
        const id = (req.params as { id: string }).id;
        const [row] = await db
          .select()
          .from(virtualComputers)
          .where(and(eq(virtualComputers.id, id), eq(virtualComputers.organizationId, s.organizationId)));
        if (!row) throw new OpenBotError(ErrorCode.VM_NOT_READY, 'Computer not found');
        await compute[action](id);
        const lifecycle = action === 'stop' ? 'STOPPED' : action === 'start' ? 'RUNNING' : 'RUNNING';
        await db
          .update(virtualComputers)
          .set({ lifecycle, updatedAt: new Date() })
          .where(eq(virtualComputers.id, id));
        return { ok: true, lifecycle };
      } catch (err) {
        return sendError(reply, err);
      }
    });
  }

  /** Ensure simulated/real VM is hydrated and ready for live preview — used on Open computer. */
  app.post('/api/v1/vms/:id/ensure', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [row] = await db
        .select()
        .from(virtualComputers)
        .where(and(eq(virtualComputers.id, id), eq(virtualComputers.organizationId, s.organizationId)));
      if (!row) throw new OpenBotError(ErrorCode.VM_NOT_READY, 'Computer not found');
      try {
        compute.hydrate?.({
          id: row.id,
          guestToken: '',
          endpoint: '',
          lifecycle: row.lifecycle,
        });
        await compute.health(row.id);
      } catch {
        await compute.create(row.id, {
          name: row.name,
          persistence: row.persistence === 'ephemeral' ? 'ephemeral' : 'persistent',
          memoryBytes: row.memoryBytes,
          cpu: row.cpuLimit,
          networkPolicy: row.networkPolicy,
          allowedDomains: row.allowedDomains ?? [],
          demo: row.demo,
        });
      }
      try {
        await compute.start(row.id);
      } catch {
        /* already running */
      }
      await db
        .update(virtualComputers)
        .set({ lifecycle: 'READY', updatedAt: new Date() })
        .where(eq(virtualComputers.id, id));
      const [fresh] = await db.select().from(virtualComputers).where(eq(virtualComputers.id, id));
      return { computer: fresh ?? { ...row, lifecycle: 'READY' } };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/vms/:id/screenshot', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const buf = await compute.screenshot(id);
      const looksSvg = buf.slice(0, 200).toString('utf8').includes('<svg');
      reply.header('content-type', looksSvg ? 'image/svg+xml' : 'image/jpeg');
      reply.header('cache-control', 'no-store');
      return reply.send(buf);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/vms/:id/files', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const path = String((req.query as { path?: string }).path ?? '/workspace');
      return compute.listFiles(id, path);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/vms/:id/file', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const path = String((req.query as { path?: string }).path ?? '/workspace/README.md');
      return compute.readFile(id, path);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.put('/api/v1/vms/:id/file', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as { path: string; content: string };
      await compute.writeFile(id, body.path, body.content);
      return { ok: true };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/vms/:id/exec', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const body = req.body as { command: string; cwd?: string; timeoutMs?: number };
      return compute.exec(id, {
        command: body.command,
        cwd: body.cwd,
        timeoutMs: body.timeoutMs,
      });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.post('/api/v1/vms/:id/snapshot', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      return compute.snapshot(id);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/vms/:id/terminal', { websocket: true }, (socket, req) => {
    void (async () => {
      try {
        await requireSession(auth, req);
        const id = (req.params as { id: string }).id;
        let cwd = '/workspace';
        const isWin = process.platform === 'win32';
        socket.send(
          JSON.stringify({
            type: 'ready',
            provider: computeProviderLabel(cfg),
            shell: isWin ? 'powershell' : 'bash',
            cwd,
            message: isWin
              ? 'Local PowerShell — commands run in this bot’s workspace folder on your PC.'
              : 'Local bash — commands run in this bot’s workspace folder.',
          }),
        );
        socket.on('message', (raw: Buffer) => {
          void (async () => {
            try {
              const parsed = JSON.parse(raw.toString()) as { command?: string; cwd?: string };
              if (parsed.cwd) cwd = parsed.cwd;
              const cmd = (parsed.command ?? '').trim();
              if (!cmd) {
                socket.send(JSON.stringify({ exitCode: 0, stdout: '', stderr: '', cwd }));
                return;
              }
              // Lightweight cd tracking for interactive feel (still one-shot exec per line).
              if (/^cd(\s|$)/i.test(cmd) || (isWin && /^Set-Location\b/i.test(cmd))) {
                const arg = cmd.replace(/^(cd|Set-Location)\s*/i, '').replace(/^["']|["']$/g, '').trim();
                if (!arg || arg === '~') {
                  cwd = '/workspace';
                } else if (arg.startsWith('/workspace')) {
                  cwd = arg;
                } else if (arg.startsWith('/') || /^[a-zA-Z]:/.test(arg)) {
                  socket.send(
                    JSON.stringify({
                      exitCode: 1,
                      stdout: '',
                      stderr: 'Stay under /workspace\n',
                      cwd,
                    }),
                  );
                  return;
                } else {
                  cwd = `${cwd.replace(/\/$/, '')}/${arg}`.replace(/\/+/g, '/');
                }
                const listed = await compute.listFiles(id, cwd).catch(() => null);
                if (!listed?.isDir) {
                  cwd = '/workspace';
                  socket.send(
                    JSON.stringify({
                      exitCode: 1,
                      stdout: '',
                      stderr: `Directory not found\n`,
                      cwd,
                    }),
                  );
                  return;
                }
                socket.send(JSON.stringify({ exitCode: 0, stdout: '', stderr: '', cwd }));
                return;
              }
              const result = await compute.exec(id, { command: cmd, cwd });
              socket.send(JSON.stringify({ ...result, cwd }));
            } catch (err) {
              socket.send(
                JSON.stringify({
                  exitCode: 1,
                  stdout: '',
                  stderr: err instanceof Error ? err.message : String(err),
                  cwd,
                }),
              );
            }
          })();
        });
      } catch (err) {
        socket.send(JSON.stringify({ error: err instanceof Error ? err.message : 'unauthorized' }));
        socket.close();
      }
    })();
  });

  app.get('/api/v1/artifacts/:id', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      const [row] = await db.select().from(artifacts).where(and(eq(artifacts.id, id), eq(artifacts.organizationId, s.organizationId)));
      if (!row) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Artifact not found');
      const bytes = await storage.get(row.storagePath);
      reply.header('content-type', row.mimeType);
      reply.header('content-disposition', `attachment; filename="${row.filename}"`);
      return reply.send(bytes);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/activity', async (req, reply) => {
    try {
      const s = await requireSession(auth, req);
      const rows = await db
        .select()
        .from(taskEvents)
        .where(eq(taskEvents.organizationId, s.organizationId))
        .orderBy(desc(taskEvents.createdAt))
        .limit(200);
      return { events: rows };
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/events/tasks/:id', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      reply.hijack();
      reply.raw.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      const off = subscribe(`task:${id}`, (e) => {
        reply.raw.write(toSse(e));
      });
      req.raw.on('close', off);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/events/agents/:id', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      reply.hijack();
      reply.raw.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      const off = subscribe(`agent:${id}`, (e) => reply.raw.write(toSse(e)));
      req.raw.on('close', off);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  app.get('/api/v1/events/vms/:id', async (req, reply) => {
    try {
      await requireSession(auth, req);
      const id = (req.params as { id: string }).id;
      reply.hijack();
      reply.raw.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
      });
      const off = subscribe(`vm:${id}`, (e) => reply.raw.write(toSse(e)));
      req.raw.on('close', off);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  await hydrateStoredComputers();
  const stopTicker = startRoutineTicker(enqueue);
  logger.info('OpenBot API: no agent seed on start (bots are created only by the user)');

  await app.listen({ port: cfg.OPENBOT_API_PORT, host: cfg.OPENBOT_LISTEN_HOST });
  logger.info({ port: cfg.OPENBOT_API_PORT, host: cfg.OPENBOT_LISTEN_HOST }, 'OpenBot API listening');
  return {
    app,
    close: async () => {
      stopTicker();
      await app.close();
      await queue?.close();
      if (redis) await redis.quit();
    },
  };
}

if (process.env.OPENBOT_API_AS_LIBRARY !== '1') {
  startApi().catch((err) => {
    logger.error(err, 'API failed to start');
    process.exit(1);
  });
}
