# Tool system

Tools are registered in `@openbot/tool-definitions` with Zod schemas, risk, `parallel_safe`, and execution environment.

The permission engine in `@openbot/permissions` runs before every call. High-risk tools create an approval row and pause the task.
