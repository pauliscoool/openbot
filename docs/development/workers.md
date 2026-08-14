# Dual-worker leases

Postgres columns `tasks.lease_owner` and `tasks.lease_expires_at` are the canonical lock.

A worker may take a task only when the lease is empty or expired. Heartbeats renew the lease. This is covered by `acquireLease` in `@openbot/agent-runtime`. Run two worker processes against the same Redis/Postgres to confirm in integration environments.
