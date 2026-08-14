# Compose topology and storage

## Services

```text
                    ┌──────────┐
                    │   web    │  :3000   no secrets, no Docker
                    └────┬─────┘
                         │
                    ┌────▼─────┐
                    │   api    │  :3001   Postgres, Redis, Storage
                    └────┬─────┘          VM calls go to vm-runtime
                         │
              ┌──────────┼──────────┐
              │          │          │
        ┌─────▼──┐  ┌────▼────┐ ┌───▼────┐
        │postgres│  │  redis  │ │ worker │  BullMQ; model keys;
        └────────┘  └────▲────┘ └───┬────┘  no Docker socket
                         │          │
                         │     ┌────▼──────┐
                         │     │vm-runtime │  :7080
                         │     └────┬──────┘
                         │          │ DOCKER_HOST=tcp://docker-socket-proxy:2375
                         │     ┌────▼─────────────────┐
                         │     │ docker-socket-proxy    │  ONLY socket mount
                         │     └────────────────────────┘
                         │
                    guest containers (sibling)
                    networks: control + (proxy|egress|none)
```

Worker does **not** mount the Docker socket. It calls `OPENBOT_VM_RUNTIME_URL`. That keeps Engine API blast radius to one service.

`egress-proxy` is behind compose profile `allowlist` until Squid config generation is wired.

## StorageProvider

`packages/storage`: `LocalStorageProvider` (Phase 1–5) writes under `OPENBOT_STORAGE_PATH` with path-escape checks. Keys:

```text
org/{orgId}/tasks/{taskId}/artifacts/{artifactId}/{filename}
org/{orgId}/vms/{vmId}/snapshots/{snapshotId}.tar.gz
```

`S3StorageProvider` is a labeled stub (`OPENBOT_STORAGE_PROVIDER=s3` throws). Secrets never go through StorageProvider.

The `openbot-storage` named volume is shared by api, worker, and vm-runtime (Linux containers). It is not mounted into guests.
