import { eq, and, desc } from 'drizzle-orm';
import { getConfig, type AppConfig } from '@openbot/config';
import { getDb, tasks, agents, virtualComputers, taskPlans, taskContextSummaries, approvals, checkpoints, artifacts, usageRecords } from '@openbot/database';
import { publishEvent } from '@openbot/event-bus';
import { createComputeProvider, type ComputeProvider } from '@openbot/vm-runtime';
import { executeTool } from '@openbot/tool-runtime';
import { toolsForAllowlist, toModelTools } from '@openbot/tool-definitions';
import { createStorage } from '@openbot/storage';
import {
  createId,
  ErrorCode,
  OpenBotError,
  SuccessCriterionSchema,
  TaskPlanSchema,
  TERMINAL_TASK_STATUSES,
  type SuccessCriterion,
  type TaskStatus,
} from '@openbot/shared';
import type { ModelMessage, ModelProvider } from '@openbot/model-providers';
import { assertTransition } from './state-machine.js';
import { assembleMessages, compactEvents, wrapUntrusted } from './context.js';
import { LoopDetector, backoffMs, classifyFailure, hashPayload, RETRYABLE } from './loop-detect.js';
import { verifyCriteria } from './verification.js';
import { acquireLease, releaseLease } from './lease.js';
import { resolveAgentModelProvider } from './resolve-model.js';

export async function transition(taskId: string, to: TaskStatus, extra: Partial<typeof tasks.$inferInsert> = {}) {
  const db = getDb();
  const [row] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!row) throw new OpenBotError(ErrorCode.TASK_NOT_FOUND, 'Task not found');
  assertTransition(row.status, to);
  await db
    .update(tasks)
    .set({ status: to, updatedAt: new Date(), ...extra })
    .where(eq(tasks.id, taskId));
  await publishEvent({
    type: 'task.status',
    organizationId: row.organizationId,
    taskId,
    agentId: row.agentId,
    actor: 'runtime',
    summary: `${row.status} → ${to}`,
    payload: { from: row.status, to },
  });
}

async function checkpoint(taskId: string, kind: string, payload: Record<string, unknown> = {}) {
  const db = getDb();
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task) return;
  await db.insert(checkpoints).values({
    id: createId('cp'),
    organizationId: task.organizationId,
    taskId,
    kind,
    taskStatus: task.status,
    payload,
  });
  await publishEvent({
    type: 'checkpoint.created',
    organizationId: task.organizationId,
    taskId,
    actor: 'runtime',
    summary: `Checkpoint: ${kind}`,
    payload: { kind },
  });
}

/** Advance plan checklist statuses and broadcast for live todo UI. */
async function advancePlanSteps(
  taskId: string,
  organizationId: string,
  mode: 'start' | 'tool' | 'complete' | 'fail',
) {
  const db = getDb();
  const [planRow] = await db.select().from(taskPlans).where(eq(taskPlans.taskId, taskId)).limit(1);
  if (!planRow) return;
  const parsed = TaskPlanSchema.safeParse(planRow.plan);
  if (!parsed.success || !parsed.data.steps.length) return;
  const steps = parsed.data.steps.map((s) => ({ ...s }));

  if (mode === 'complete') {
    for (const s of steps) {
      if (s.status !== 'failed') s.status = 'done';
      s.approved = true;
    }
  } else if (mode === 'fail') {
    const running = steps.find((s) => s.status === 'running');
    if (running) running.status = 'failed';
  } else if (mode === 'start') {
    for (const s of steps) {
      s.status = 'pending';
      s.approved = true;
    }
    steps[0]!.status = 'running';
  } else {
    // tool completed → mark current running done, next pending → running
    const idx = steps.findIndex((s) => s.status === 'running');
    if (idx >= 0) {
      steps[idx]!.status = 'done';
      if (idx + 1 < steps.length) steps[idx + 1]!.status = 'running';
    } else {
      const pending = steps.findIndex((s) => s.status === 'pending' || !s.status);
      if (pending >= 0) steps[pending]!.status = 'running';
    }
  }

  const next = { ...parsed.data, steps };
  await db.update(taskPlans).set({ plan: next }).where(eq(taskPlans.id, planRow.id));
  await publishEvent({
    type: 'plan.updated',
    organizationId,
    taskId,
    actor: 'runtime',
    summary: mode === 'complete' ? 'Plan steps complete' : 'Plan step progress',
    payload: next as unknown as Record<string, unknown>,
  });
}

export interface RuntimeDeps {
  cfg?: AppConfig;
  models?: ModelProvider;
  compute?: ComputeProvider;
  workerId?: string;
}

export async function runTask(taskId: string, deps: RuntimeDeps = {}): Promise<void> {
  const cfg = deps.cfg ?? getConfig();
  const db = getDb();
  const workerId = deps.workerId ?? `worker_${process.pid}`;
  if (!(await acquireLease(taskId, workerId))) return;

  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task || TERMINAL_TASK_STATUSES.includes(task.status)) {
    await releaseLease(taskId);
    return;
  }
  const [agent] = await db.select().from(agents).where(eq(agents.id, task.agentId)).limit(1);
  if (!agent) throw new OpenBotError(ErrorCode.AGENT_NOT_FOUND, 'Agent missing');

  const models = deps.models ?? (await resolveAgentModelProvider({
    organizationId: task.organizationId,
    modelProvider: agent.modelProvider,
  }));
  const compute = deps.compute ?? createComputeProvider(cfg);
  const storage = createStorage();
  const detector = new LoopDetector();
  const abort = new AbortController();
  const started = Date.now();
  let tokens = task.tokensUsed;
  let toolsUsed = task.toolsUsed;
  const extraMessages: ModelMessage[] = [];
  const alwaysRows = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.taskId, taskId), eq(approvals.status, 'ALWAYS_ALLOW_TASK')));
  const alwaysAllow: string[] = alwaysRows.map((a) => a.toolName);

  await db.update(agents).set({ status: 'WORKING', updatedAt: new Date() }).where(eq(agents.id, agent.id));

  const ensureVm = async () => {
    if (task.vmId) {
      const [vm] = await db.select().from(virtualComputers).where(eq(virtualComputers.id, task.vmId)).limit(1);
      if (vm && compute.hydrate && vm.containerId) {
        compute.hydrate({
          id: vm.id,
          containerId: vm.containerId ?? undefined,
          volumeName: vm.volumeName ?? undefined,
          guestToken: '',
          endpoint: '',
          lifecycle: vm.lifecycle,
        });
      }
      return task.vmId;
    }
    const id = createId('vm');
    const inst = await compute.create(id, {
      name: `${agent.name} computer`,
      persistence: agent.computerPersistence === 'ephemeral' ? 'ephemeral' : 'persistent',
      memoryBytes: cfg.OPENBOT_MAX_VM_MEMORY,
      cpu: cfg.OPENBOT_MAX_VM_CPU,
      networkPolicy: agent.networkPolicy,
      allowedDomains: agent.allowedDomains,
      demo: cfg.OPENBOT_DEMO_MODE,
    });
    await db.insert(virtualComputers).values({
      id,
      organizationId: task.organizationId,
      agentId: agent.id,
      name: inst.id,
      provider: cfg.OPENBOT_DEMO_MODE || cfg.OPENBOT_VM_PROVIDER === 'simulated' ? 'local' : cfg.OPENBOT_VM_PROVIDER,
      persistence: agent.computerPersistence,
      lifecycle: inst.lifecycle,
      containerId: inst.containerId,
      volumeName: inst.volumeName,
      demo: cfg.OPENBOT_DEMO_MODE,
      networkPolicy: agent.networkPolicy,
      allowedDomains: agent.allowedDomains,
    });
    await db.update(tasks).set({ vmId: id }).where(eq(tasks.id, taskId));
    task.vmId = id;
    await publishEvent({
      type: 'vm.created',
      organizationId: task.organizationId,
      taskId,
      agentId: agent.id,
      vmId: id,
      actor: 'runtime',
      summary: cfg.OPENBOT_DEMO_MODE ? 'Demo computer ready (not a real VM)' : 'Virtual computer started',
      payload: { demo: cfg.OPENBOT_DEMO_MODE },
    });
    return id;
  };

  try {
    const vmId = await ensureVm();
    await checkpoint(taskId, 'before_execution');

    if (task.planFirst && task.status === 'CREATED') {
      await transition(taskId, 'PLANNING');
      const planRes = await models.generate(
        {
          model: agent.model,
          jsonSchema: { type: 'object' },
          messages: assembleMessages({
            system: 'You are OpenBot planning a task. Return JSON matching the plan schema.',
            agent: agent.systemInstructions,
            objective: `PLAN_MODE\n${task.objective}`,
            recent: '',
            tools: '',
            policy: 'Do not execute tools in plan mode.',
          }),
        },
        abort.signal,
      );
      tokens += planRes.usage.inputTokens + planRes.usage.outputTokens;
      const parsed = TaskPlanSchema.parse(JSON.parse(planRes.text));
      parsed.steps = parsed.steps.map((s) => ({ ...s, status: s.status ?? 'pending', approved: false }));
      await db.insert(taskPlans).values({
        id: createId('plan'),
        organizationId: task.organizationId,
        taskId,
        version: 1,
        plan: parsed,
        status: 'awaiting_approval',
      });
      await publishEvent({
        type: 'plan.created',
        organizationId: task.organizationId,
        taskId,
        agentId: agent.id,
        actor: 'runtime',
        summary: 'Plan ready — review steps before execution',
        payload: parsed as unknown as Record<string, unknown>,
      });
      await checkpoint(taskId, 'after_plan');
      await transition(taskId, 'AWAITING_APPROVAL');
      await releaseLease(taskId);
      return;
    }

    const allow = agent.toolPermissions.length ? agent.toolPermissions : ['*'];
    const toolDefs = toolsForAllowlist(allow);
    const modelTools = toModelTools(toolDefs);
    const policy = {
      profile: agent.permissionProfile as 'read-only' | 'standard' | 'elevated' | 'custom',
      allowedTools: allow,
      alwaysAllowTools: alwaysAllow,
      networkPolicy: agent.networkPolicy,
      allowedDomains: agent.allowedDomains,
    };

    if (task.planFirst && task.status === 'AWAITING_APPROVAL') {
      const [planGate] = await db.select().from(taskPlans).where(eq(taskPlans.taskId, taskId)).limit(1);
      if (!planGate || planGate.status !== 'approved') {
        await releaseLease(taskId);
        return;
      }
    }

    if (task.status === 'WAITING_FOR_APPROVAL') {
      const [appr] = await db.select().from(approvals).where(eq(approvals.taskId, taskId)).orderBy(desc(approvals.updatedAt)).limit(1);
      if (!appr || (appr.status !== 'APPROVED' && appr.status !== 'ALWAYS_ALLOW_TASK')) {
        await releaseLease(taskId);
        return;
      }
      await transition(taskId, 'EXECUTING', { startedAt: task.startedAt ?? new Date() });
      const observation = await executeTool(appr.toolName, appr.params as Record<string, unknown>, {
        vm: compute,
        vmId,
        policy: { ...policy, alwaysAllowTools: [...alwaysAllow, appr.toolName] },
      });
      extraMessages.push({
        role: 'tool',
        name: appr.toolName,
        content: wrapUntrusted('tool', JSON.stringify(observation)),
      });
      await publishEvent({
        type: observation.status === 'error' ? 'tool.failed' : 'tool.completed',
        organizationId: task.organizationId,
        taskId,
        actor: 'runtime',
        summary: observation.summary,
        payload: { tool: appr.toolName, artifacts: observation.artifacts },
      });
      if (appr.status === 'ALWAYS_ALLOW_TASK' && !alwaysAllow.includes(appr.toolName)) alwaysAllow.push(appr.toolName);
    } else if (task.status === 'AWAITING_APPROVAL' || task.status === 'CREATED') {
      await transition(taskId, 'EXECUTING', { startedAt: task.startedAt ?? new Date() });
      await advancePlanSteps(taskId, task.organizationId, 'start');
    } else if (task.status === 'PAUSED' || task.status === 'WAITING_FOR_USER' || task.status === 'WAITING_FOR_AUTH') {
      await transition(taskId, 'EXECUTING');
    } else if (task.status === 'PLANNING') {
      await transition(taskId, 'EXECUTING', { startedAt: new Date() });
      await advancePlanSteps(taskId, task.organizationId, 'start');
    }

    for (let i = task.iterations; i < task.iterationBudget; i++) {
      await acquireLease(taskId, workerId);
      const [fresh] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
      if (!fresh || fresh.cancelRequested) {
        await transition(taskId, 'CANCELLED', { completedAt: new Date() });
        return;
      }
      if (fresh.pauseRequested || fresh.status === 'PAUSED') {
        await db.update(tasks).set({ pauseRequested: false }).where(eq(tasks.id, taskId));
        if (fresh.status !== 'PAUSED') await transition(taskId, 'PAUSED');
        await releaseLease(taskId);
        return;
      }
      if (Date.now() - started > task.durationBudgetMs) {
        throw new OpenBotError(ErrorCode.BUDGET_EXCEEDED, 'Wall-clock budget exceeded');
      }
      if (tokens > task.tokenBudget) throw new OpenBotError(ErrorCode.BUDGET_EXCEEDED, 'Token budget exceeded');
      if (toolsUsed >= task.toolBudget) throw new OpenBotError(ErrorCode.BUDGET_EXCEEDED, 'Tool budget exceeded');

      const [summary] = await db.select().from(taskContextSummaries).where(eq(taskContextSummaries.taskId, taskId)).limit(1);
      const [planRow] = await db.select().from(taskPlans).where(eq(taskPlans.taskId, taskId)).limit(1);

      const response = await models.generate(
        {
          model: agent.model,
          tools: modelTools,
          messages: assembleMessages(
            {
              system: 'You are an OpenBot agent operating inside an isolated computer. Use tools to make progress. When finished, reply with a final summary and no tool calls.',
              agent: `${agent.name}\n${agent.personality}\n${agent.systemInstructions}`,
              objective: task.objective,
              plan: planRow ? JSON.stringify(planRow.plan) : undefined,
              summary: summary?.summary,
              recent: extraMessages
                .slice(-8)
                .map((m) => `${m.role}: ${m.content.slice(0, 500)}`)
                .join('\n'),
              tools: modelTools.map((t) => t.name).join(', '),
              policy: [
                `Permission profile: ${agent.permissionProfile}. Network: ${agent.networkPolicy}.`,
                planRow
                  ? `Only execute approved plan steps: ${JSON.stringify(
                      (planRow.plan as { steps?: { title: string; approved?: boolean }[] }).steps?.filter((s) => s.approved) ?? [],
                    )}`
                  : '',
              ]
                .filter(Boolean)
                .join(' '),
            },
            extraMessages,
          ),
        },
        abort.signal,
      );
      tokens += response.usage.inputTokens + response.usage.outputTokens;
      await db.update(tasks).set({ iterations: i + 1, tokensUsed: tokens }).where(eq(tasks.id, taskId));

      await publishEvent({
        type: 'task.status',
        organizationId: task.organizationId,
        taskId,
        agentId: agent.id,
        actor: 'agent',
        summary: response.text.slice(0, 240) || 'Working',
        payload: { finishReason: response.finishReason },
      });

      if (!response.toolCalls.length) {
        await transition(taskId, 'VERIFYING');
        await publishEvent({
          type: 'verification.started',
          organizationId: task.organizationId,
          taskId,
          actor: 'runtime',
          summary: 'Verifying task success criteria',
          payload: {},
        });
        let criteria: SuccessCriterion[] = [];
        try {
          const maybe = (task.finalReport as { criteria?: unknown } | null)?.criteria;
          if (Array.isArray(maybe)) criteria = maybe.map((c) => SuccessCriterionSchema.parse(c));
        } catch {
          criteria = [];
        }
        if (!criteria.length) {
          criteria = [{ type: 'file_exists', path: '/workspace/README.md' }];
        }
        const result = await verifyCriteria(compute, vmId, criteria);
        const verified = await storage.put(Buffer.from(JSON.stringify(result, null, 2)), 'verification.json', `tasks/${taskId}`);
        await db.insert(artifacts).values({
          id: verified.id,
          organizationId: task.organizationId,
          taskId,
          agentId: agent.id,
          filename: 'verification.json',
          mimeType: 'application/json',
          size: verified.size,
          storagePath: verified.path,
          checksum: verified.checksum,
          kind: 'verification',
        });
        await checkpoint(taskId, 'after_verify', result as unknown as Record<string, unknown>);
        if (!result.passed) {
          await publishEvent({
            type: 'verification.failed',
            organizationId: task.organizationId,
            taskId,
            actor: 'runtime',
            summary: 'Verification failed; recovering',
            payload: result as unknown as Record<string, unknown>,
            severity: 'WARNING',
          });
          await transition(taskId, 'RECOVERING');
          extraMessages.push({
            role: 'user',
            content: wrapUntrusted('verification', JSON.stringify(result)),
          });
          await transition(taskId, 'EXECUTING');
          continue;
        }
        await publishEvent({
          type: 'verification.passed',
          organizationId: task.organizationId,
          taskId,
          actor: 'runtime',
          summary: 'Verification passed',
          payload: result as unknown as Record<string, unknown>,
          severity: 'SUCCESS',
        });
        const report = {
          summary: response.text,
          verification: result,
          warnings: cfg.OPENBOT_DEMO_MODE ? ['Ran with local computer workspace (not a cloud VM).'] : [],
        };
        await db.insert(usageRecords).values({
          id: createId('use'),
          organizationId: task.organizationId,
          taskId,
          agentId: agent.id,
          inputTokens: tokens,
          outputTokens: response.usage.outputTokens,
          toolCalls: toolsUsed,
        });
        await checkpoint(taskId, 'after_complete', report);
        await transition(taskId, 'COMPLETED', {
          completedAt: new Date(),
          finalReport: report,
        });
        await advancePlanSteps(taskId, task.organizationId, 'complete');
        await publishEvent({
          type: 'task.completed',
          organizationId: task.organizationId,
          taskId,
          agentId: agent.id,
          actor: 'runtime',
          summary: response.text.slice(0, 2000) || 'Done.',
          payload: report,
          severity: 'SUCCESS',
        });
        return;
      }

      for (const call of response.toolCalls) {
        await transition(taskId, 'TOOL_CALL');
        await publishEvent({
          type: 'tool.requested',
          organizationId: task.organizationId,
          taskId,
          agentId: agent.id,
          actor: 'agent',
          summary: `${call.name}`,
          payload: { arguments: call.arguments },
        });
        const observation = await executeTool(call.name, call.arguments, {
          vm: compute,
          vmId,
          policy,
        });
        toolsUsed += 1;
        await db.update(tasks).set({ toolsUsed }).where(eq(tasks.id, taskId));

        if (observation.status === 'needs_approval') {
          await db.insert(approvals).values({
            id: createId('appr'),
            organizationId: task.organizationId,
            taskId,
            agentId: agent.id,
            toolName: call.name,
            params: call.arguments,
            reason: observation.summary,
            expectedConsequence: `Execute ${call.name}`,
            riskLevel: String(observation.data.riskLevel ?? 'EXTERNAL'),
          });
          await publishEvent({
            type: 'approval.requested',
            organizationId: task.organizationId,
            taskId,
            agentId: agent.id,
            actor: 'runtime',
            summary: `Approval required: ${call.name}`,
            payload: { tool: call.name, params: call.arguments },
            severity: 'WARNING',
          });
          await transition(taskId, 'WAITING_FOR_APPROVAL');
          await checkpoint(taskId, 'before_risky_tool', { tool: call.name });
          await releaseLease(taskId);
          return;
        }

        if (observation.data.bytes && typeof observation.data.bytes === 'number') {
          const shot = await compute.screenshot(vmId);
          const stored = await storage.put(shot, 'screenshot.svg', `tasks/${taskId}`);
          await db.insert(artifacts).values({
            id: stored.id,
            organizationId: task.organizationId,
            taskId,
            agentId: agent.id,
            filename: 'screenshot.svg',
            mimeType: 'image/svg+xml',
            size: stored.size,
            storagePath: stored.path,
            checksum: stored.checksum,
            kind: 'screenshot',
          });
          observation.artifacts = [stored.id];
          observation.data = { artifactId: stored.id, bytes: stored.size };
        }

        const looped = detector.record(
          hashPayload({ name: call.name, arguments: call.arguments }),
          hashPayload(observation),
          hashPayload({ i, toolsUsed }),
        );
        if (looped) {
          await publishEvent({
            type: 'loop.detected',
            organizationId: task.organizationId,
            taskId,
            actor: 'runtime',
            summary: 'Repeated unsuccessful state — interrupting',
            payload: { tool: call.name },
            severity: 'WARNING',
          });
          extraMessages.push({
            role: 'user',
            content: 'LOOP DETECTED. Do not repeat the same tool call. Choose a different strategy or finish.',
          });
        }

        await transition(taskId, 'OBSERVING');
        await publishEvent({
          type: observation.status === 'error' ? 'tool.failed' : 'tool.completed',
          organizationId: task.organizationId,
          taskId,
          actor: 'runtime',
          summary: observation.summary,
          payload: { tool: call.name, artifacts: observation.artifacts },
        });
        if (observation.status === 'error') {
          await advancePlanSteps(taskId, task.organizationId, 'fail');
        } else {
          await advancePlanSteps(taskId, task.organizationId, 'tool');
        }
        extraMessages.push({
          role: 'assistant',
          content: response.text,
          toolCalls: [call],
        });
        extraMessages.push({
          role: 'tool',
          name: call.name,
          toolCallId: call.id,
          content: wrapUntrusted('tool', JSON.stringify(observation)),
        });
        await transition(taskId, 'EXECUTING');
      }

      if (extraMessages.length > 24) {
        const compacted = compactEvents(
          extraMessages.map((m) => ({ type: m.role, summary: m.content.slice(0, 180) })),
        );
        await db
          .insert(taskContextSummaries)
          .values({
            id: createId('sum'),
            organizationId: task.organizationId,
            taskId,
            summary: compacted.summary,
            decisions: compacted.decisions,
            unresolved: compacted.unresolved,
          })
          .catch(async () => {
            await db
              .update(taskContextSummaries)
              .set({ summary: compacted.summary, updatedAt: new Date() })
              .where(eq(taskContextSummaries.taskId, taskId));
          });
        extraMessages.splice(0, extraMessages.length - 8);
        await publishEvent({
          type: 'compaction.completed',
          organizationId: task.organizationId,
          taskId,
          actor: 'runtime',
          summary: 'Older events summarized',
          payload: {},
        });
      }
    }
    throw new OpenBotError(ErrorCode.BUDGET_EXCEEDED, 'Iteration budget exceeded');
  } catch (err) {
    const cls = classifyFailure(err);
    const message = err instanceof Error ? err.message : String(err);
    if (RETRYABLE.includes(cls) && task.retryCount < getConfig().OPENBOT_MAX_RETRIES) {
      await db.update(tasks).set({ retryCount: task.retryCount + 1 }).where(eq(tasks.id, taskId));
      await new Promise((r) => setTimeout(r, backoffMs(task.retryCount)));
      await releaseLease(taskId);
      return runTask(taskId, deps);
    }
    await db
      .update(tasks)
      .set({
        status: 'FAILED',
        errorMessage: message,
        errorCode: err instanceof OpenBotError ? err.code : ErrorCode.INVALID_TASK,
        completedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    await publishEvent({
      type: 'task.failed',
      organizationId: task.organizationId,
      taskId,
      agentId: agent.id,
      actor: 'runtime',
      summary: message,
      payload: { class: cls, errorCode: err instanceof OpenBotError ? err.code : undefined },
      severity: 'ERROR',
    });
  } finally {
    const [latest] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    const waiting =
      latest &&
      ['WAITING_FOR_USER', 'WAITING_FOR_AUTH', 'WAITING_FOR_APPROVAL', 'AWAITING_APPROVAL', 'PAUSED'].includes(
        latest.status,
      );
    const stillWorking =
      latest &&
      ['CREATED', 'QUEUED', 'PLANNING', 'EXECUTING', 'TOOL_CALL', 'OBSERVING', 'VERIFYING', 'RECOVERING'].includes(
        latest.status,
      );
    await db
      .update(agents)
      .set({
        status: waiting ? 'WAITING' : stillWorking ? 'WORKING' : 'ONLINE',
        updatedAt: new Date(),
      })
      .where(eq(agents.id, agent.id));
    await releaseLease(taskId);
  }
}

export { acquireLease, releaseLease, leaseIsAvailable } from './lease.js';
export { assertTransition, canTransition, TRANSITIONS } from './state-machine.js';
export { LoopDetector, hashPayload, classifyFailure, backoffMs } from './loop-detect.js';
export { assembleMessages, wrapUntrusted, compactEvents, UNTRUSTED_PREAMBLE } from './context.js';
export { verifyCriteria } from './verification.js';
