# PostgreSQL schema (Drizzle, Phases 1–5)

Database: PostgreSQL 16. ORM: Drizzle. IDs: UUIDv7 generated in-app (`newId()`), stored as `uuid`. Timestamps: `timestamptz`. Tenancy: `organization_id` on every important row; list queries lead with `(organization_id, ...)`.

Signup creates a personal `organizations` row (`personal=true`) and an `OWNER` membership. Single-user local installs still go through this path so multi-tenant checks are real from day one.

## Enums

`membership_role`, `agent_status`, `computer_persistence`, `network_policy`, `vm_status`, `vm_provider`, `vm_snapshot_kind`, `task_status`, `plan_status`, `approval_status`, `approval_scope`, `permission_risk`, `artifact_kind`, `audit_actor_type`, `usage_meter`, `secret_kind`, `event_severity`.

## Tables (Phase 1–5)

### Auth / tenancy

| Table | Key columns |
|---|---|
| **users** | id, email (unique), email_verified, name, image_url, password_hash, disabled_at, last_login_at |
| **sessions** | id, user_id, token (unique), expires_at, ip_address, user_agent, revoked_at |
| **oauth_accounts** | id, user_id, provider, provider_account_id, access_token, refresh_token, expires, scope, id_token, password_hash |
| **verifications** | id, identifier, value, purpose, expires_at, consumed_at |
| **organizations** | id, name, slug (unique), personal, quotas jsonb |
| **memberships** | id, organization_id, user_id, role; unique (org, user) |
| **api_keys** | id, organization_id, user_id, name, token_hash, prefix, expires_at, revoked_at |
| **tool_definitions** | id, name+version unique, json_schema, risk, timeout_ms, parallel_safe |

Better Auth maps `user/session/account/verification` onto `users/sessions/oauth_accounts/verifications`.

### Agents

| Table | Key columns |
|---|---|
| **agents** | id, organization_id, created_by_user_id, current_version_id, name, description, avatar, status, default_vm_id, deleted_at |
| **agent_versions** | id, organization_id, agent_id, version, system_instructions, personality, model_provider, model, tools jsonb, permissions jsonb, network_policy, computer_persistence, approval_policy |

### Virtual computers

| Table | Key columns |
|---|---|
| **virtual_computers** | id, organization_id, agent_id, name, provider, persistence, status, image_ref, runtime_id, volume_name, guest_agent_url, guest_token_hash, network_policy, domain_allowlist, cpu/memory/disk/pids, last_heartbeat_at |
| **vm_snapshots** | id, organization_id, vm_id, task_id, kind, image_ref, storage_key, checksum, size_bytes, reason |
| **vm_events** | id, organization_id, vm_id, type, severity, from_status, to_status, payload, correlation_id |
| **browser_sessions** | id, organization_id, vm_id (unique), profile_path, persist_cookies, last_url, last_screenshot_artifact_id |

Cookies stay in the guest volume, not Postgres.

### Tasks / plans / approvals

| Table | Key columns |
|---|---|
| **tasks** | id, organization_id, agent_id, agent_version_id, parent_task_id, created_by_user_id, vm_id, title, objective, status, budgets (token/tool/iteration/wall-clock/retry), success_criteria jsonb, timestamps |
| **task_steps** | id, organization_id, task_id, plan_version_id, ordinal, title, status, tool_name, input/output jsonb |
| **task_events** | id, organization_id, task_id, agent_id, vm_id, type, severity, from/to status, payload, correlation_id |
| **task_plans** | id, organization_id, task_id, status, current_version_id |
| **plan_versions** | id, organization_id, plan_id, version, goal, assumptions, steps jsonb, risks, expected_outputs, verification_strategy |
| **task_checkpoints** | id, organization_id, task_id, vm_id, vm_snapshot_id, reason, task_status, context_summary, state jsonb |
| **task_leases** | task_id PK, organization_id, worker_id, leased_at, heartbeat_at, expires_at |
| **context_summaries** | id, organization_id, task_id, checkpoint_id, summary, preserved_decisions, token_estimate |
| **approvals** | id, organization_id, task_id, agent_id, kind, tool_name, risk, params, status, scope, decided_by_user_id |

### Artifacts / secrets / audit / usage

| Table | Key columns |
|---|---|
| **artifacts** | id, organization_id, task_id, agent_id, vm_id, kind, filename, mime_type, size_bytes, storage_key, checksum_sha256, guest_path |
| **secrets** | id, organization_id, created_by_user_id, agent_id, name, kind, key_version, ciphertext/nonce/auth_tag/wrapped_dek bytea, expires_at, revoked_at |
| **audit_logs** | id, organization_id, actor_type, actor_user_id, actor_agent_id, action, resource_type, resource_id, ip, result, payload |
| **usage_records** | id, organization_id, user_id, agent_id, task_id, vm_id, meter, quantity, estimated_cost_usd, unit, model, occurred_at |

Secrets: AES-256-GCM with envelope encryption. KEK from `OPENBOT_SECRETS_KEK`. Never logged. Never bind-mounted into VMs.

## Indexes (pattern)

- Every FK column is indexed (Postgres does not do this automatically).
- Tenant lists: `(organization_id, created_at)`, `(organization_id, status)`.
- Partial: open tasks (`status not in COMPLETED/FAILED/CANCELLED`); pending approvals; live VM heartbeats.
- Unique: `users.email`, `sessions.token`, `memberships(org,user)`, `agents(org,name) WHERE deleted_at IS NULL`, `secrets(org,name)`.

## DEFERRED (no tables in Phases 1–5)

Empty interface packages only — do not create these tables yet:

| Concern | Package | Phase |
|---|---|---|
| Memory | `@openbot/memory` | 6 |
| Skills | `@openbot/skills` | 6 |
| Multi-agent messages / workspaces | `@openbot/orchestration` | 7 |
| Schedules | `@openbot/scheduler` | 7+ |
| MCP servers | `@openbot/mcp` | 9 |
| Connectors / OAuth apps | `@openbot/connectors` | 9 |
| Plugins | `@openbot/plugins` | 10 |

Omitted tables: `agent_memory`, `skills`, `plugins`, `mcp_servers`, `schedules`, `connectors`, `agent_messages`, `workspaces`.

## Access rule

Every API/worker query for tenant data **must** include `organization_id` from the session membership, not from a client-supplied id alone. Resource ids are unguessable (UUIDv7) but are not an authorization boundary.
