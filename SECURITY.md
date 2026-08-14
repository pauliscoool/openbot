# Security Policy

## Reporting a vulnerability

**Do not** open a public GitHub issue for security bugs, and do not include exploit details in public PRs.

Preferred: use [GitHub private vulnerability advisories](https://github.com/pauliscoool/openbot/security/advisories/new) for this repository.

If that is unavailable, contact the maintainers privately via GitHub (@pauliscoool).

We will acknowledge reports as quickly as we can and coordinate a fix and disclosure timeline.

## Threat model

User input, web pages, files, tool output, and future MCP servers are untrusted. Agents are treated as hostile by default.

## Guarantees in this build

- Provider API keys never leave the API/worker
- Log redaction for tokens, passwords, cookies
- Tool policy evaluated before every call
- Paths constrained to `/workspace`
- HTTP tool SSRF guards (localhost, link-local, private ranges)
- Guest agent requires a bearer token
- Docker socket is mounted only on the worker, never inside the guest
- Default network policy is allowlist, not full outbound
- Default permissions are **standard**, not unrestricted; destructive and external actions require approval

## Known self-host risk

Mounting `docker.sock` on the worker is equivalent to root on the Docker host. Isolate the worker.

## Secrets in contributions

Never commit `.env`, API keys, or machine-local AppData. See [CONTRIBUTING.md](CONTRIBUTING.md).
