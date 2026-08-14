# VM runtime

`ComputeProvider` is the only API the agent loop uses.

- `DockerProvider` — sibling containers + guest agent (Phase 3)
- `SimulatedComputeProvider` — labeled demo computer
- `FirecrackerProvider` — throws `PROVIDER_NOT_ENABLED` (Phase 8, Linux)

Windows hosts should use Docker Desktop + WSL2 or demo mode.
