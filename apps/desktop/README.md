# OpenBot desktop

Electron shell that packages the UI, local API/worker runtime, and embedded PostgreSQL into a native installer.

| Platform | Script | Artifacts |
|----------|--------|-----------|
| Windows | `pnpm dist:win` | `release/OpenBot-Setup-*.exe` (NSIS) |
| macOS | `pnpm dist:mac` | `release/OpenBot-*-arm64.dmg` / `.zip`, `…-x64.dmg` / `.zip` |
| Linux | `pnpm dist:linux` | AppImage + deb under `release/` |

From the repo root:

```bash
pnpm install
pnpm dist:mac   # or dist:win / dist:linux
```

Dev (unpackaged):

```bash
pnpm desktop:dev
```

## macOS

### Build steps

1. Prefer building **on a Mac**. Cross-building a DMG from Windows/Linux is not supported here.
2. `pnpm install` (pulls `@embedded-postgres/darwin-arm64` and `darwin-x64`).
3. `pnpm dist:mac` — builds **arm64 and x64** sequentially. Each arch gets matching Postgres binaries copied into `dist/pgsql` before electron-builder runs.
4. Optional single-arch: `pnpm --filter @openbot/desktop exec node scripts/build.mjs --mac --arm64` or `--x64`.

Outputs land in `release/` (for example `OpenBot-0.1.0-arm64.dmg`).

### Apple Silicon vs Intel

| Machine | Default Postgres package | Typical artifact |
|---------|--------------------------|------------------|
| Apple Silicon (M1/M2/M3…) | `@embedded-postgres/darwin-arm64` | `*-arm64.dmg` / `.zip` |
| Intel Mac | `@embedded-postgres/darwin-x64` | `*-x64.dmg` / `.zip` |

Install the arch that matches the Mac. Rosetta can run x64 builds on Apple Silicon, but native arm64 is preferred.

### Unsigned local builds

`electron-builder.yml` sets `forceCodeSigning: false`, and `build.mjs` sets `CSC_IDENTITY_AUTO_DISCOVERY=false`, so you do **not** need an Apple Developer ID for local packages.

Gatekeeper will still warn on first open of an unsigned app:

1. Right-click the app → **Open**, or
2. System Settings → Privacy & Security → allow OpenBot after the blocked launch.

For distribution outside your machine, sign and notarize with a Developer ID (not configured in this repo’s local defaults).

### Data paths

User data (Postgres data dir, logs, secrets) lives under:

`~/Library/Application Support/OpenBot`

### Tray / menu bar

On macOS the app adds a **menu bar extra** (tray) with Show / Quit, plus a standard application menu (Hide, Quit ⌘Q). Closing the window hides to the Dock/tray; the engine keeps running until Quit.

## Auto-updates (GitHub Releases)

Installed builds check [pauliscoool/openbot](https://github.com/pauliscoool/openbot/releases) on startup and every few hours via `electron-updater`.

| Step | Behavior |
|------|----------|
| Check | Main process queries GitHub Releases for a newer version than the installed app |
| Download | Auto-downloads when an update is found (or when the user chooses **Download update**) |
| UI | Blue cloud↑ badge next to the profile row + **Download update** in the profile menu |
| Install | **Update ready** modal → **Restart to update** stops the engine and runs `quitAndInstall` |

### Publishing a release that clients can install

1. Bump `apps/desktop/package.json` `version` (must be **greater** than what users already have).
2. Build: `pnpm dist:win` (and mac/linux as needed).
3. Publish artifacts **and** updater metadata from `release/`:
   - Windows: `OpenBot-Setup-{version}.exe`, `latest.yml`, `OpenBot-Setup-{version}.exe.blockmap`
   - Prefer `electron-builder --publish always` (or `onTag`) so GitHub gets `latest.yml` automatically.
4. Users on **0.1.0** (no updater) need **one manual install** of a build that includes this updater; later updates apply in-app.

### Dev / unpackaged limitations

Auto-update does **not** run against an unpackaged `electron .` / `pnpm desktop:dev` session (no `app-update.yml` / install path). To preview the badge + modal:

```bash
# Windows PowerShell
$env:OPENBOT_FAKE_UPDATE='1'; pnpm desktop:dev
```

Fake mode sets status to **ready** with version `0.99.0`. **Restart to update** is a no-op (does not relaunch).

## Linux

### Build steps

1. Prefer building on a **Linux x64** host (or Linux CI). AppImage/deb packing is skipped on Windows/macOS after preparing binaries.
2. `pnpm install` (pulls `@embedded-postgres/linux-x64`).
3. From the repo root: `pnpm dist:linux`.

That command:

1. Bundles the desktop runtime
2. Copies linux-x64 Postgres into `dist/pgsql` and marks binaries executable
3. Builds the web UI production payload
4. On Linux only: runs electron-builder for **AppImage** and **deb** → `release/OpenBot-*.AppImage` / `OpenBot-*.deb`

On non-Linux hosts, step 4 logs a skip message so you can still validate config/deps from Windows.

### Limitations

- Packaged Postgres is **x64 only** (`@embedded-postgres/linux-x64`).
- Guest execution stays **simulated** by default (`OPENBOT_VM_PROVIDER=simulated`) — same as Windows/macOS until you configure a real VM provider.
- System tray needs a desktop tray host (most GNOME/KDE/XFCE setups). If tray creation fails, closing the window quits instead of hiding.
- AppImage may need FUSE/`libfuse` on some distros; `.deb` installs as a normal package.
- Do not reuse a Windows/macOS `pgdata` directory under Linux binaries — recreate the cluster per OS.

### Data paths

User data (Postgres data dir, logs, secrets): `~/.config/OpenBot`
