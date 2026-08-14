import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  bigint,
  jsonb,
  index,
  uniqueIndex,
  pgEnum,
} from 'drizzle-orm/pg-core';

export const taskStatusEnum = pgEnum('task_status', [
  'CREATED',
  'QUEUED',
  'PLANNING',
  'AWAITING_APPROVAL',
  'EXECUTING',
  'TOOL_CALL',
  'OBSERVING',
  'VERIFYING',
  'RECOVERING',
  'PAUSED',
  'WAITING_FOR_USER',
  'WAITING_FOR_AUTH',
  'WAITING_FOR_APPROVAL',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

export const vmLifecycleEnum = pgEnum('vm_lifecycle', [
  'CREATE',
  'BOOT',
  'READY',
  'RUNNING',
  'IDLE',
  'SUSPENDED',
  'STOPPED',
  'DESTROYED',
  'UNHEALTHY',
]);

export const membershipRoleEnum = pgEnum('membership_role', ['Owner', 'Admin', 'Member', 'Viewer']);
export const approvalStatusEnum = pgEnum('approval_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'ALWAYS_ALLOW_TASK',
]);
export const networkPolicyEnum = pgEnum('network_policy', [
  'NO_NETWORK',
  'ALLOWLIST_ONLY',
  'FULL_OUTBOUND',
  'CUSTOM',
]);
export const agentStatusEnum = pgEnum('agent_status', [
  'ONLINE',
  'WORKING',
  'WAITING',
  'PAUSED',
  'OFFLINE',
  'ERROR',
]);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
};

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  ...timestamps,
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    ...timestamps,
  },
  (t) => [index('accounts_user_id_idx').on(t.userId)],
);

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ...timestamps,
});

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  ...timestamps,
});

export const memberships = pgTable(
  'memberships',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: membershipRoleEnum('role').notNull().default('Owner'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('memberships_org_user_idx').on(t.organizationId, t.userId),
    index('memberships_user_id_idx').on(t.userId),
  ],
);

export const agents = pgTable(
  'agents',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    title: text('title').notNull().default(''),
    description: text('description').notNull().default(''),
    avatar: text('avatar'),
    accent: text('accent').notNull().default('#8B5CF6'),
    notifyEnabled: boolean('notify_enabled').notNull().default(true),
    systemInstructions: text('system_instructions').notNull(),
    personality: text('personality').notNull().default('Professional'),
    modelProvider: text('model_provider').notNull().default('mock'),
    model: text('model').notNull().default('grok-4.5'),
    reasoningLevel: text('reasoning_level').notNull().default('medium'),
    temperature: integer('temperature'),
    toolPermissions: jsonb('tool_permissions').$type<string[]>().notNull().default([]),
    permissionProfile: text('permission_profile').notNull().default('standard'),
    networkPolicy: networkPolicyEnum('network_policy').notNull().default('ALLOWLIST_ONLY'),
    allowedDomains: jsonb('allowed_domains').$type<string[]>().notNull().default([]),
    computerPersistence: text('computer_persistence').notNull().default('persistent'),
    vmId: text('vm_id'),
    status: agentStatusEnum('status').notNull().default('OFFLINE'),
    currentVersionId: text('current_version_id'),
    ...timestamps,
  },
  (t) => [index('agents_org_idx').on(t.organizationId), index('agents_status_idx').on(t.status)],
);

export const agentVersions = pgTable(
  'agent_versions',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id').notNull(),
    version: integer('version').notNull(),
    snapshot: jsonb('snapshot').notNull(),
    ...timestamps,
  },
  (t) => [index('agent_versions_agent_idx').on(t.agentId)],
);

export const virtualComputers = pgTable(
  'virtual_computers',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    agentId: text('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    provider: text('provider').notNull().default('docker'),
    persistence: text('persistence').notNull().default('persistent'),
    lifecycle: vmLifecycleEnum('lifecycle').notNull().default('CREATE'),
    containerId: text('container_id'),
    volumeName: text('volume_name'),
    guestTokenHash: text('guest_token_hash'),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }),
    cpuLimit: integer('cpu_limit').notNull().default(1),
    memoryBytes: bigint('memory_bytes', { mode: 'number' }).notNull().default(2 * 1024 * 1024 * 1024),
    networkPolicy: networkPolicyEnum('network_policy').notNull().default('ALLOWLIST_ONLY'),
    allowedDomains: jsonb('allowed_domains').$type<string[]>().notNull().default([]),
    browserProfilePath: text('browser_profile_path'),
    demo: boolean('demo').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('vms_org_idx').on(t.organizationId),
    index('vms_agent_idx').on(t.agentId),
    index('vms_lifecycle_idx').on(t.lifecycle),
  ],
);

export const vmSnapshots = pgTable(
  'vm_snapshots',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    vmId: text('vm_id')
      .notNull()
      .references(() => virtualComputers.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    providerSnapshotId: text('provider_snapshot_id'),
    ...timestamps,
  },
  (t) => [index('vm_snapshots_vm_idx').on(t.vmId)],
);

export const vmEvents = pgTable(
  'vm_events',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    vmId: text('vm_id')
      .notNull()
      .references(() => virtualComputers.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('vm_events_vm_idx').on(t.vmId, t.createdAt)],
);

export const tasks = pgTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    agentId: text('agent_id')
      .notNull()
      .references(() => agents.id),
    parentTaskId: text('parent_task_id'),
    routineId: text('routine_id'),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    objective: text('objective').notNull(),
    status: taskStatusEnum('status').notNull().default('CREATED'),
    currentStep: text('current_step'),
    vmId: text('vm_id').references(() => virtualComputers.id),
    planFirst: boolean('plan_first').notNull().default(true),
    tokenBudget: integer('token_budget').notNull().default(400000),
    toolBudget: integer('tool_budget').notNull().default(120),
    iterationBudget: integer('iteration_budget').notNull().default(80),
    durationBudgetMs: integer('duration_budget_ms').notNull().default(1800000),
    tokensUsed: integer('tokens_used').notNull().default(0),
    toolsUsed: integer('tools_used').notNull().default(0),
    iterations: integer('iterations').notNull().default(0),
    retryCount: integer('retry_count').notNull().default(0),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    cancelRequested: boolean('cancel_requested').notNull().default(false),
    pauseRequested: boolean('pause_requested').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    deadline: timestamp('deadline', { withTimezone: true }),
    finalReport: jsonb('final_report'),
    errorMessage: text('error_message'),
    errorCode: text('error_code'),
    ...timestamps,
  },
  (t) => [
    index('tasks_org_idx').on(t.organizationId),
    index('tasks_agent_idx').on(t.agentId),
    index('tasks_status_idx').on(t.status),
    index('tasks_created_idx').on(t.createdAt),
    index('tasks_lease_idx').on(t.leaseExpiresAt),
    index('tasks_routine_idx').on(t.routineId),
  ],
);

export const taskSteps = pgTable(
  'task_steps',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    status: text('status').notNull().default('pending'),
    approved: boolean('approved').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('task_steps_task_idx').on(t.taskId)],
);

export const taskEvents = pgTable(
  'task_events',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    agentId: text('agent_id'),
    vmId: text('vm_id'),
    actor: text('actor').notNull().default('system'),
    type: text('type').notNull(),
    summary: text('summary').notNull().default(''),
    payload: jsonb('payload').notNull().default({}),
    correlationId: text('correlation_id'),
    severity: text('severity').notNull().default('INFO'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('task_events_task_idx').on(t.taskId, t.createdAt),
    index('task_events_org_idx').on(t.organizationId, t.createdAt),
    index('task_events_type_idx').on(t.type),
  ],
);

export const taskPlans = pgTable(
  'task_plans',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    plan: jsonb('plan').notNull(),
    status: text('status').notNull().default('draft'),
    ...timestamps,
  },
  (t) => [index('task_plans_task_idx').on(t.taskId)],
);

export const planVersions = pgTable(
  'plan_versions',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id').notNull(),
    planId: text('plan_id')
      .notNull()
      .references(() => taskPlans.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    plan: jsonb('plan').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('plan_versions_plan_idx').on(t.planId)],
);

export const taskContextSummaries = pgTable(
  'task_context_summaries',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    summary: text('summary').notNull(),
    decisions: jsonb('decisions').$type<string[]>().notNull().default([]),
    unresolved: jsonb('unresolved').$type<string[]>().notNull().default([]),
    fileChanges: jsonb('file_changes').$type<string[]>().notNull().default([]),
    urls: jsonb('urls').$type<string[]>().notNull().default([]),
    eventCursor: text('event_cursor'),
    ...timestamps,
  },
  (t) => [index('task_summaries_task_idx').on(t.taskId)],
);

export const taskLeases = pgTable(
  'task_leases',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .unique()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    owner: text('owner').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index('task_leases_expires_idx').on(t.expiresAt)],
);

export const approvals = pgTable(
  'approvals',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    agentId: text('agent_id').notNull(),
    toolName: text('tool_name').notNull(),
    params: jsonb('params').notNull(),
    reason: text('reason').notNull(),
    expectedConsequence: text('expected_consequence').notNull(),
    riskLevel: text('risk_level').notNull(),
    status: approvalStatusEnum('status').notNull().default('PENDING'),
    decidedByUserId: text('decided_by_user_id'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('approvals_task_idx').on(t.taskId),
    index('approvals_org_status_idx').on(t.organizationId, t.status),
  ],
);

export const artifacts = pgTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    agentId: text('agent_id'),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    size: integer('size').notNull(),
    storagePath: text('storage_path').notNull(),
    checksum: text('checksum').notNull(),
    kind: text('kind').notNull().default('file'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('artifacts_task_idx').on(t.taskId), index('artifacts_org_idx').on(t.organizationId)],
);

export const secrets = pgTable(
  'secrets',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull(),
    ciphertext: text('ciphertext').notNull(),
    scope: text('scope').notNull().default('organization'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('secrets_org_name_idx').on(t.organizationId, t.name)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    actorUserId: text('actor_user_id'),
    actorAgentId: text('actor_agent_id'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    result: text('result').notNull(),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('audit_org_idx').on(t.organizationId, t.createdAt),
    index('audit_resource_idx').on(t.resourceType, t.resourceId),
  ],
);

export const usageRecords = pgTable(
  'usage_records',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id'),
    agentId: text('agent_id'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    reasoningTokens: integer('reasoning_tokens').notNull().default(0),
    toolCalls: integer('tool_calls').notNull().default(0),
    vmRuntimeMs: integer('vm_runtime_ms').notNull().default(0),
    estimatedCostUsd: text('estimated_cost_usd'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('usage_org_idx').on(t.organizationId, t.createdAt)],
);

export const featureFlags = pgTable('feature_flags', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  enabled: boolean('enabled').notNull().default(false),
  ...timestamps,
});

export const checkpoints = pgTable(
  'checkpoints',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    taskStatus: text('task_status').notNull(),
    vmSnapshotId: text('vm_snapshot_id'),
    contextSummaryId: text('context_summary_id'),
    planId: text('plan_id'),
    payload: jsonb('payload').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('checkpoints_task_idx').on(t.taskId, t.createdAt)],
);

export type RoutineTrigger = {
  id: string;
  type: 'interval' | 'cron';
  minutes?: number;
  expr?: string;
};

export const routines = pgTable(
  'routines',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    agentId: text('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull().default(''),
    instruction: text('instruction').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    triggers: jsonb('triggers').$type<RoutineTrigger[]>().notNull().default([]),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('routines_agent_idx').on(t.agentId),
    index('routines_org_idx').on(t.organizationId),
    index('routines_next_run_idx').on(t.nextRunAt),
  ],
);

export const schema = {
  users,
  sessions,
  accounts,
  verifications,
  organizations,
  memberships,
  agents,
  agentVersions,
  virtualComputers,
  vmSnapshots,
  vmEvents,
  routines,
  tasks,
  taskSteps,
  taskEvents,
  taskPlans,
  planVersions,
  taskContextSummaries,
  taskLeases,
  approvals,
  artifacts,
  secrets,
  auditLogs,
  usageRecords,
  featureFlags,
  checkpoints,
};
