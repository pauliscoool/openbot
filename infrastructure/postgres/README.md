# PostgreSQL

Local development uses the `postgres` service in `docker-compose.yml` (Postgres 16).

```
docker compose up -d postgres
pnpm db:migrate
```
