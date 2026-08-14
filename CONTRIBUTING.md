# Contributing to OpenBot

Thanks for helping. OpenBot is a real open-source project: readable source, PRs welcome, and a protected default branch.

## Ground rules

1. **Do not push directly to `main`.** Open a pull request. Branch protection requires review before merge.
2. **Never commit secrets.** No `.env`, API keys, tokens, credentials, or personal AppData. Use `.env.example` as the template.
3. Use **Node 20+** and **pnpm** (see `packageManager` in root `package.json`).
4. Keep the agent runtime, model providers, and VM providers as **separate packages**.
5. Do not fake unfinished features in the UI.
6. Add tests with each subsystem (permissions, state machine, SSRF, loop detection).
7. Run `pnpm test` and `pnpm typecheck` before opening a PR.

## Workflow

```bash
git checkout -b feat/short-description
# ... changes ...
pnpm typecheck
pnpm test
git push -u origin HEAD
# open a PR against main
```

Fill out the PR template. Link related issues. Keep diffs focused.

## Coding norms (short)

- TypeScript throughout; prefer typed package boundaries over cross-app imports.
- Match existing naming and file layout in the package you touch.
- Prefer small, reviewable PRs over megadiffs.
- Installer binaries belong in **GitHub Releases**, not git (`release/` is gitignored).

## Reporting security issues

Do not file public issues with exploit details. See [SECURITY.md](SECURITY.md).

## Code owners

Pull requests request review from the owners listed in [`.github/CODEOWNERS`](.github/CODEOWNERS).
