# Agent runtime

The runtime is an explicit persisted state machine. The worker holds a lease (`tasks.lease_owner`) so two workers cannot run the same task.

Budgets: iterations, wall-clock, tokens, tool calls, retries.

Loop detection hashes tool calls, observations, and state. Repeated unsuccessful hashes interrupt the loop.

Tool/web/file content is wrapped in `<untrusted>` and cannot raise permissions.
