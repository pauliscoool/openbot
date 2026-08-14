<div align="center">

<img src="apps/desktop/build/icon.svg" alt="OpenBot" width="128" height="128" />

# OpenBot

**Local desktop AI agents with their own computers.**

OpenBot — created by **Paul Dimov**. © Paul Dimov.

[![License](https://img.shields.io/badge/license-Apache%202.0-7C3AED?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-8B5CF6?style=flat-square)](package.json)
[![pnpm](https://img.shields.io/badge/pnpm-10-a855f7?style=flat-square)](package.json)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-6366F1?style=flat-square)](#quick-start)

</div>

---

OpenBot is an open-source **native desktop app** for running persistent AI agents inside isolated virtual computers.

Install it, create a teammate, give it instructions and tools, assign a job. The agent plans, waits for approval when needed, uses a terminal / browser / filesystem inside a sandbox, verifies its work, and leaves artifacts you can inspect.

This is not a website and not a toy chatbot. Long-running work runs in a local worker; state lives in an embedded PostgreSQL database; the UI is a subscriber.

<p align="center">
  <img src="apps/desktop/build/blob-mark.svg" alt="" width="72" height="72" />
</p>

## Quick start

### Windows installer

Grab the latest **Setup.exe** from [Releases](https://github.com/pauliscoool/openbot/releases), or build it yourself:

```bash
pnpm install
pnpm dist:win
```

That writes `release/OpenBot-Setup-0.1.0.exe` (gitignored — ship via GitHub Releases, not the repo). Run Setup.exe → Start Menu / desktop shortcut → app opens. Default mode needs no Docker and no separate Postgres.

Data lives under `%APPDATA%\OpenBot`.

### From source (all platforms)

```bash
pnpm install
pnpm desktop:dev    # Electron shell + local stack
```

macOS / Linux installers:

```bash
pnpm dist:mac
pnpm dist:linux
```

Server-style `pnpm dev` (API + worker + Next in a browser) is available for control-plane work. The product you ship is the desktop binary.

## Features

- **Desktop-first** — Electron shell with embedded PostgreSQL; one installer, native window
- **Agent teammates** — persistent bots with purple cloud blob avatars, chat, and typing presence
- **Virtual computers** — simulated by default; Docker guest path available for real isolation
- **Approvals** — destructive and external actions require human OK; agents are treated as hostile
- **Bring your keys** — settings for API keys and model picker (xAI / OpenAI-compatible / Anthropic / mock)
- **Monorepo control plane** — typed packages for runtime, tools, permissions, VMs, and providers

## Architecture

```
OpenBot.exe  →  UI window + local API + worker + embedded PostgreSQL
                      ↓
                 Tools → VM (simulated in installer; Docker later)
```

| Path | Role |
|------|------|
| `apps/desktop` | Electron main, splash, installer (Windows / macOS / Linux) |
| `apps/web` | Desktop UI (`DesktopShell`, chat, settings) |
| `apps/api` | Control plane HTTP API |
| `apps/worker` | Agent leases and long-running jobs |
| `packages/agent-runtime` | Agent state machine |
| `packages/model-providers` | LLM providers |
| `packages/vm-runtime` | Compute / VM providers |
| `packages/ui` | Blob avatars, tokens, shared UI |
| `docs/` | Architecture and development guides |

Deeper maps: [ARCHITECTURE.md](ARCHITECTURE.md) · [docs/architecture/](docs/architecture/)

## Contributing

PRs only — **no direct pushes to `main`**. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Report vulnerabilities privately (GitHub Security Advisories). Details in [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE)
