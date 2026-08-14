CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE task_status AS ENUM (
    'CREATED','QUEUED','PLANNING','AWAITING_APPROVAL','EXECUTING','TOOL_CALL','OBSERVING',
    'VERIFYING','RECOVERING','PAUSED','WAITING_FOR_USER','WAITING_FOR_AUTH','WAITING_FOR_APPROVAL',
    'COMPLETED','FAILED','CANCELLED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vm_lifecycle AS ENUM (
    'CREATE','BOOT','READY','RUNNING','IDLE','SUSPENDED','STOPPED','DESTROYED','UNHEALTHY'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE membership_role AS ENUM ('Owner','Admin','Member','Viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE approval_status AS ENUM ('PENDING','APPROVED','REJECTED','EXPIRED','ALWAYS_ALLOW_TASK');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE network_policy AS ENUM ('NO_NETWORK','ALLOWLIST_ONLY','FULL_OUTBOUND','CUSTOM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE agent_status AS ENUM ('ONLINE','WORKING','WAITING','PAUSED','OFFLINE','ERROR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  token text NOT NULL UNIQUE,
  ip_address text,
  user_agent text,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS accounts (
  id text PRIMARY KEY,
  account_id text NOT NULL,
  provider_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounts_user_id_idx ON accounts(user_id);

CREATE TABLE IF NOT EXISTS verifications (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organizations (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memberships (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role membership_role NOT NULL DEFAULT 'Owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS memberships_org_user_idx ON memberships(organization_id, user_id);

CREATE TABLE IF NOT EXISTS agents (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by_user_id text NOT NULL REFERENCES users(id),
  name text NOT NULL,
  title text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  avatar text,
  accent text NOT NULL DEFAULT '#8B5CF6',
  notify_enabled boolean NOT NULL DEFAULT true,
  system_instructions text NOT NULL,
  personality text NOT NULL DEFAULT 'Professional',
  model_provider text NOT NULL DEFAULT 'mock',
  model text NOT NULL DEFAULT 'grok-4.5',
  reasoning_level text NOT NULL DEFAULT 'medium',
  temperature integer,
  tool_permissions jsonb NOT NULL DEFAULT '[]',
  permission_profile text NOT NULL DEFAULT 'standard',
  network_policy network_policy NOT NULL DEFAULT 'ALLOWLIST_ONLY',
  allowed_domains jsonb NOT NULL DEFAULT '[]',
  computer_persistence text NOT NULL DEFAULT 'persistent',
  vm_id text,
  status agent_status NOT NULL DEFAULT 'OFFLINE',
  current_version_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agents_org_idx ON agents(organization_id);

CREATE TABLE IF NOT EXISTS agent_versions (
  id text PRIMARY KEY,
  agent_id text NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  organization_id text NOT NULL,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS virtual_computers (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  agent_id text REFERENCES agents(id) ON DELETE SET NULL,
  name text NOT NULL,
  provider text NOT NULL DEFAULT 'docker',
  persistence text NOT NULL DEFAULT 'persistent',
  lifecycle vm_lifecycle NOT NULL DEFAULT 'CREATE',
  container_id text,
  volume_name text,
  guest_token_hash text,
  last_heartbeat_at timestamptz,
  cpu_limit integer NOT NULL DEFAULT 1,
  memory_bytes bigint NOT NULL DEFAULT 2147483648,
  network_policy network_policy NOT NULL DEFAULT 'ALLOWLIST_ONLY',
  allowed_domains jsonb NOT NULL DEFAULT '[]',
  browser_profile_path text,
  demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vm_snapshots (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  vm_id text NOT NULL REFERENCES virtual_computers(id) ON DELETE CASCADE,
  label text NOT NULL,
  provider_snapshot_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vm_events (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  vm_id text NOT NULL REFERENCES virtual_computers(id) ON DELETE CASCADE,
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  agent_id text NOT NULL REFERENCES agents(id),
  parent_task_id text,
  routine_id text,
  created_by_user_id text NOT NULL REFERENCES users(id),
  title text NOT NULL,
  objective text NOT NULL,
  status task_status NOT NULL DEFAULT 'CREATED',
  current_step text,
  vm_id text REFERENCES virtual_computers(id),
  plan_first boolean NOT NULL DEFAULT true,
  token_budget integer NOT NULL DEFAULT 400000,
  tool_budget integer NOT NULL DEFAULT 120,
  iteration_budget integer NOT NULL DEFAULT 80,
  duration_budget_ms integer NOT NULL DEFAULT 1800000,
  tokens_used integer NOT NULL DEFAULT 0,
  tools_used integer NOT NULL DEFAULT 0,
  iterations integer NOT NULL DEFAULT 0,
  retry_count integer NOT NULL DEFAULT 0,
  lease_owner text,
  lease_expires_at timestamptz,
  cancel_requested boolean NOT NULL DEFAULT false,
  pause_requested boolean NOT NULL DEFAULT false,
  started_at timestamptz,
  completed_at timestamptz,
  deadline timestamptz,
  final_report jsonb,
  error_message text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_org_idx ON tasks(organization_id);
CREATE INDEX IF NOT EXISTS tasks_status_idx ON tasks(status);

CREATE TABLE IF NOT EXISTS task_steps (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  approved boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS task_events (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text REFERENCES tasks(id) ON DELETE CASCADE,
  agent_id text,
  vm_id text,
  actor text NOT NULL DEFAULT 'system',
  type text NOT NULL,
  summary text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}',
  correlation_id text,
  severity text NOT NULL DEFAULT 'INFO',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_events_task_idx ON task_events(task_id, created_at);

CREATE TABLE IF NOT EXISTS task_plans (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  plan jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plan_versions (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text NOT NULL,
  plan_id text NOT NULL REFERENCES task_plans(id) ON DELETE CASCADE,
  version integer NOT NULL,
  plan jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS task_context_summaries (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  summary text NOT NULL,
  decisions jsonb NOT NULL DEFAULT '[]',
  unresolved jsonb NOT NULL DEFAULT '[]',
  file_changes jsonb NOT NULL DEFAULT '[]',
  urls jsonb NOT NULL DEFAULT '[]',
  event_cursor text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS task_leases (
  id text PRIMARY KEY,
  task_id text NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
  owner text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS approvals (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  tool_name text NOT NULL,
  params jsonb NOT NULL,
  reason text NOT NULL,
  expected_consequence text NOT NULL,
  risk_level text NOT NULL,
  status approval_status NOT NULL DEFAULT 'PENDING',
  decided_by_user_id text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS artifacts (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text REFERENCES tasks(id) ON DELETE CASCADE,
  agent_id text,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size integer NOT NULL,
  storage_path text NOT NULL,
  checksum text NOT NULL,
  kind text NOT NULL DEFAULT 'file',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS secrets (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  name text NOT NULL,
  ciphertext text NOT NULL,
  scope text NOT NULL DEFAULT 'organization',
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  actor_user_id text,
  actor_agent_id text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text NOT NULL,
  result text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS usage_records (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text,
  agent_id text,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  reasoning_tokens integer NOT NULL DEFAULT 0,
  tool_calls integer NOT NULL DEFAULT 0,
  vm_runtime_ms integer NOT NULL DEFAULT 0,
  estimated_cost_usd text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feature_flags (
  id text PRIMARY KEY,
  key text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE agents ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '';
ALTER TABLE agents ADD COLUMN IF NOT EXISTS notify_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS routine_id text;

CREATE INDEX IF NOT EXISTS tasks_routine_idx ON tasks(routine_id);

CREATE TABLE IF NOT EXISTS routines (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  agent_id text NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  created_by_user_id text NOT NULL REFERENCES users(id),
  name text NOT NULL DEFAULT '',
  instruction text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  triggers jsonb NOT NULL DEFAULT '[]',
  last_run_at timestamptz,
  next_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS routines_agent_idx ON routines(agent_id);
CREATE INDEX IF NOT EXISTS routines_org_idx ON routines(organization_id);
CREATE INDEX IF NOT EXISTS routines_next_run_idx ON routines(next_run_at);

CREATE TABLE IF NOT EXISTS checkpoints (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  kind text NOT NULL,
  task_status text NOT NULL,
  vm_snapshot_id text,
  context_summary_id text,
  plan_id text,
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
