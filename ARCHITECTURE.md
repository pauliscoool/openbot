# Architecture

```
OpenBot Web
    |
    v
OpenBot API  (/api/v1)
    |
    +-- PostgreSQL (source of truth)
    +-- Redis (BullMQ + optional pub/sub)
    |
    v
Agent Worker  (leases)
    |
    v
Agent Runtime (state machine)
    |
    +-- ModelProvider (xAI / OpenAI-compatible / Anthropic / mock)
    +-- Permission engine
    +-- Tool runtime
    +-- ComputeProvider (Docker | Simulated | Firecracker stub)
            |
            v
        Guest agent (in VM)
```

Phases 1–5 implement a runnable local product. Phases 6–10 (memory, multi-agent, Firecracker, MCP, connectors, scheduler) are typed interfaces only.
