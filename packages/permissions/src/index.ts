import { ErrorCode, OpenBotError, type PermissionClass, type PermissionProfile, type NetworkPolicy } from '@openbot/shared';
import { DESTRUCTIVE_COMMAND_RE, getTool, type ToolDefinition } from '@openbot/tool-definitions';

const PROFILE_ALLOW: Record<PermissionProfile, PermissionClass[]> = {
  'read-only': ['SAFE', 'READ'],
  standard: ['SAFE', 'READ', 'WRITE', 'EXECUTE', 'NETWORK', 'EXTERNAL_SIDE_EFFECT'],
  elevated: ['SAFE', 'READ', 'WRITE', 'EXECUTE', 'NETWORK', 'AUTHENTICATION', 'EXTERNAL_SIDE_EFFECT'],
  custom: ['SAFE', 'READ', 'WRITE', 'EXECUTE', 'NETWORK', 'AUTHENTICATION', 'EXTERNAL_SIDE_EFFECT', 'DESTRUCTIVE'],
};

export interface PolicyContext {
  profile: PermissionProfile;
  allowedTools: string[];
  extraDeniedClasses?: PermissionClass[];
  alwaysAllowTools?: string[];
  networkPolicy?: NetworkPolicy;
  allowedDomains?: string[];
}

export interface PolicyDecision {
  allow: boolean;
  requireApproval: boolean;
  reason: string;
  tool: ToolDefinition;
}

export function evaluateToolPolicy(
  toolName: string,
  params: Record<string, unknown>,
  ctx: PolicyContext,
): PolicyDecision {
  const tool = getTool(toolName);
  if (!tool) {
    throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, `Unknown tool ${toolName}`);
  }
  if (ctx.allowedTools.length && !ctx.allowedTools.includes('*') && !ctx.allowedTools.includes(toolName)) {
    return { allow: false, requireApproval: false, reason: 'Tool is not on the agent allowlist.', tool };
  }
  const allowed = PROFILE_ALLOW[ctx.profile];
  for (const cls of tool.permissions) {
    if (!allowed.includes(cls) || ctx.extraDeniedClasses?.includes(cls)) {
      return { allow: false, requireApproval: false, reason: `Permission class ${cls} is not granted.`, tool };
    }
  }
  if (toolName === 'terminal.exec') {
    const command = String(params.command ?? '');
    if (DESTRUCTIVE_COMMAND_RE.test(command) && ctx.profile !== 'custom' && ctx.profile !== 'elevated') {
      return { allow: false, requireApproval: false, reason: 'Destructive command blocked by policy.', tool };
    }
    if (DESTRUCTIVE_COMMAND_RE.test(command)) {
      return { allow: true, requireApproval: true, reason: 'Destructive command requires approval.', tool };
    }
  }
  if (ctx.alwaysAllowTools?.includes(toolName)) {
    return { allow: true, requireApproval: false, reason: 'Always allowed for this task.', tool };
  }
  if (tool.permissions.includes('NETWORK')) {
    const policy = ctx.networkPolicy ?? 'ALLOWLIST_ONLY';
    if (policy === 'NO_NETWORK') {
      return { allow: false, requireApproval: false, reason: 'Network is disabled for this agent.', tool };
    }
    if (policy === 'ALLOWLIST_ONLY') {
      const url = typeof params.url === 'string' ? params.url : '';
      if (url) {
        try {
          const host = new URL(url).hostname.toLowerCase();
          const allow = ctx.allowedDomains ?? [];
          if (!allow.length || !allow.some((d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`))) {
            return { allow: false, requireApproval: false, reason: 'Host is not on the network allowlist.', tool };
          }
        } catch {
          return { allow: false, requireApproval: false, reason: 'Invalid URL.', tool };
        }
      } else if (!(ctx.allowedDomains ?? []).length && toolName === 'http.request') {
        return { allow: false, requireApproval: false, reason: 'Allowlist is empty; outbound HTTP is denied.', tool };
      }
    }
  }
  const needsApproval =
    tool.riskLevel === 'DESTRUCTIVE' ||
    tool.riskLevel === 'EXTERNAL' ||
    tool.permissions.includes('AUTHENTICATION') ||
    tool.permissions.includes('EXTERNAL_SIDE_EFFECT') ||
    tool.permissions.includes('DESTRUCTIVE');
  return {
    allow: true,
    requireApproval: needsApproval,
    reason: needsApproval ? 'High-risk action requires approval.' : 'Allowed.',
    tool,
  };
}

export function assertAllowed(decision: PolicyDecision): void {
  if (!decision.allow) {
    throw new OpenBotError(ErrorCode.TOOL_NOT_ALLOWED, decision.reason);
  }
}
