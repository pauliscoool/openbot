Firecracker microVMs are the intended production compute backend (Phase 8).

This directory is a placeholder. `FirecrackerProvider` in `@openbot/vm-runtime` throws `PROVIDER_NOT_ENABLED`.

Requirements (Linux only — will not run on Windows Docker Desktop):
- KVM
- Firecracker binary
- A minimal Linux rootfs with the OpenBot guest agent
- Jailer for extra isolation

Development uses Docker sibling containers or `OPENBOT_DEMO_MODE=true`.
