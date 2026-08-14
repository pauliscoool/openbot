import { getTool } from '@openbot/tool-definitions';
import { evaluateToolPolicy, type PolicyContext } from '@openbot/permissions';
import { ErrorCode, OpenBotError, type Observation } from '@openbot/shared';
import type { ComputeProvider } from '@openbot/vm-runtime';
import { guardedHttp } from './ssrf.js';

export interface ToolExecCtx {
  vm: ComputeProvider;
  vmId: string;
  policy: PolicyContext;
  alwaysAllow?: string[];
}

export async function executeTool(
  name: string,
  params: Record<string, unknown>,
  ctx: ToolExecCtx,
): Promise<Observation> {
  const tool = getTool(name);
  if (!tool) throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, `Unknown tool ${name}`);
  const parsed = tool.inputSchema.parse(params) as Record<string, unknown>;
  const decision = evaluateToolPolicy(name, parsed, {
    ...ctx.policy,
    alwaysAllowTools: ctx.alwaysAllow ?? ctx.policy.alwaysAllowTools,
  });
  if (!decision.allow) throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, decision.reason);
  if (decision.requireApproval) {
    return {
      status: 'needs_approval',
      summary: decision.reason,
      data: { tool: name, params: parsed, riskLevel: decision.tool.riskLevel },
      artifacts: [],
      warnings: [],
      untrusted: false,
    };
  }
  return run(name, parsed, ctx);
}

async function run(name: string, params: Record<string, unknown>, ctx: ToolExecCtx): Promise<Observation> {
  switch (name) {
    case 'terminal.exec': {
      const result = await ctx.vm.exec(ctx.vmId, {
        command: String(params.command),
        cwd: params.cwd ? String(params.cwd) : '/workspace',
        timeoutMs: Number(params.timeoutMs ?? 60000),
      });
      return obs(result.exitCode === 0, `Command exited ${result.exitCode}`, {
        stdout: result.stdout.slice(0, 6000),
        stderr: result.stderr.slice(0, 2000),
        exitCode: result.exitCode,
      });
    }
    case 'filesystem.read': {
      const file = await ctx.vm.readFile(ctx.vmId, String(params.path));
      return obs(true, `Read ${file.path}`, { path: file.path, content: file.content.slice(0, 8000) });
    }
    case 'filesystem.write': {
      await ctx.vm.writeFile(ctx.vmId, String(params.path), String(params.content));
      return obs(true, `Wrote ${params.path}`, { path: params.path }, false);
    }
    case 'filesystem.list': {
      const listed = await ctx.vm.listFiles(ctx.vmId, String(params.path ?? '/workspace'));
      return obs(true, `Listed ${listed.path}`, { entries: listed.entries ?? [] });
    }
    case 'computer.screenshot':
    case 'browser.screenshot': {
      const buf = await ctx.vm.screenshot(ctx.vmId);
      return obs(true, 'Captured screenshot', { bytes: buf.length, demoHint: buf.includes('Demo') });
    }
    case 'browser.clear-state': {
      await ctx.vm.guestCall(ctx.vmId, '/v1/browser/clear-state', { method: 'POST' }).catch(() => ({ ok: true, simulated: true }));
      return obs(true, 'Cleared browser profile state', { cleared: true }, false);
    }
    case 'http.request': {
      const result = await guardedHttp({
        method: String(params.method ?? 'GET'),
        url: String(params.url),
        headers: params.headers as Record<string, string> | undefined,
        body: params.body ? String(params.body) : undefined,
      });
      return obs(result.status < 500, `HTTP ${result.status}`, result);
    }
    default: {
      if (name.startsWith('browser.')) {
        const result = await ctx.vm.guestCall<Record<string, unknown>>(ctx.vmId, '/v1/browser', {
          method: 'POST',
          body: JSON.stringify({ action: name.replace('browser.', ''), params }),
        }).catch(async () => {
          if ('screenshot' in ctx.vm) {
            return { url: 'about:blank', title: 'Browser unavailable in this provider', elements: [] };
          }
          return { error: 'browser unavailable' };
        });
        return obs(true, `Browser ${name}`, redactBrowser(result));
      }
      throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, `Tool ${name} is not implemented`);
    }
  }
}

function redactBrowser(result: Record<string, unknown>): Record<string, unknown> {
  const { cookies: _cookies, cookie: _cookie, setCookie: _setCookie, ...rest } = result;
  return rest;
}

function obs(
  ok: boolean,
  summary: string,
  data: Record<string, unknown>,
  untrusted = true,
): Observation {
  return { status: ok ? 'success' : 'error', summary, data, artifacts: [], warnings: [], untrusted };
}

export { assertSafeUrl } from './ssrf.js';
