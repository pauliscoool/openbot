# Admin panel (planned)

The control-plane admin UI is **Phase 10**. This build has no admin chrome.

Operators use:

- `GET /api/v1/system/health`
- `openbot doctor`
- Postgres `audit_logs` and `usage_records`
- Docker Desktop / compose logs

Do not add a fake admin dashboard.
