# Local development

```
docker compose up -d postgres redis
pnpm install
pnpm db:migrate
pnpm dev
pnpm doctor
```

Demo mode is the default. Set `OPENBOT_DEMO_MODE=false` and `OPENBOT_VM_PROVIDER=docker` after building `infrastructure/vm-images/openbot-guest`.
