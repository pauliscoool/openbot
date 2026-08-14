import { app, ipcMain, type BrowserWindow } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'
  | 'unavailable';

export type UpdateStatus = {
  state: UpdateState;
  version?: string;
  percent?: number;
  message?: string;
};

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const FAKE_VERSION = '0.99.0';

let status: UpdateStatus = { state: 'idle' };
let getMainWindow: () => BrowserWindow | undefined = () => undefined;
let onBeforeInstall: () => Promise<void> = async () => undefined;
let checkTimer: ReturnType<typeof setInterval> | undefined;
let started = false;

function broadcast(): void {
  const win = getMainWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send('openbot:update-status', status);
}

function setStatus(next: UpdateStatus): void {
  status = next;
  broadcast();
}

function fakeUpdatesEnabled(): boolean {
  return process.env.OPENBOT_FAKE_UPDATE === '1';
}

function configureAutoUpdater(): void {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  // Packaged builds read publish config from electron-builder (app-update.yml).
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: 'pauliscoool',
    repo: 'openbot',
    private: false,
  });
}

function wireAutoUpdaterEvents(): void {
  autoUpdater.on('checking-for-update', () => {
    setStatus({ state: 'checking', version: status.version, message: status.message });
  });

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    setStatus({
      state: 'available',
      version: info.version,
      message: `OpenBot ${info.version} is available.`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    setStatus({ state: 'idle' });
  });

  autoUpdater.on('download-progress', (progress) => {
    setStatus({
      state: 'downloading',
      version: status.version,
      percent: Math.round(progress.percent),
      message: status.message,
    });
  });

  autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
    setStatus({
      state: 'ready',
      version: info.version,
      percent: 100,
      message: `Restart to finish installing OpenBot ${info.version}.`,
    });
  });

  autoUpdater.on('error', (err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[openbot-desktop] auto-update error', message);
    // Keep a previously downloaded update ready if download already finished.
    if (status.state === 'ready') return;
    setStatus({
      state: app.isPackaged ? 'error' : 'unavailable',
      version: status.version,
      message: app.isPackaged
        ? message
        : 'Auto-updates only run in the installed (packaged) OpenBot build. Set OPENBOT_FAKE_UPDATE=1 to preview the UI.',
    });
  });
}

async function checkForUpdates(): Promise<UpdateStatus> {
  if (fakeUpdatesEnabled()) {
    setStatus({
      state: 'ready',
      version: FAKE_VERSION,
      percent: 100,
      message: `Restart to finish installing OpenBot ${FAKE_VERSION}.`,
    });
    return status;
  }

  if (!app.isPackaged) {
    setStatus({
      state: 'unavailable',
      message:
        'Auto-updates only run in the installed (packaged) OpenBot build. Set OPENBOT_FAKE_UPDATE=1 to preview the UI.',
    });
    return status;
  }

  try {
    setStatus({ state: 'checking', version: status.version });
    await autoUpdater.checkForUpdates();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[openbot-desktop] checkForUpdates failed', message);
    setStatus({ state: 'error', message });
  }
  return status;
}

async function downloadUpdate(): Promise<UpdateStatus> {
  if (fakeUpdatesEnabled()) {
    setStatus({
      state: 'ready',
      version: FAKE_VERSION,
      percent: 100,
      message: `Restart to finish installing OpenBot ${FAKE_VERSION}.`,
    });
    return status;
  }

  if (!app.isPackaged) {
    setStatus({
      state: 'unavailable',
      message:
        'Auto-updates only run in the installed (packaged) OpenBot build. Set OPENBOT_FAKE_UPDATE=1 to preview the UI.',
    });
    return status;
  }

  try {
    if (status.state === 'ready') return status;
    setStatus({
      state: 'downloading',
      version: status.version,
      percent: status.percent ?? 0,
      message: status.message,
    });
    await autoUpdater.downloadUpdate();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[openbot-desktop] downloadUpdate failed', message);
    setStatus({ state: 'error', version: status.version, message });
  }
  return status;
}

async function installUpdate(): Promise<void> {
  if (fakeUpdatesEnabled()) {
    console.info('[openbot-desktop] OPENBOT_FAKE_UPDATE=1 — skipping quitAndInstall');
    setStatus({
      state: 'ready',
      version: FAKE_VERSION,
      percent: 100,
      message: 'Fake update mode: install is a no-op in unpackaged/dev builds.',
    });
    return;
  }

  if (!app.isPackaged) {
    setStatus({
      state: 'unavailable',
      message: 'Install is only available in the packaged OpenBot build.',
    });
    return;
  }

  try {
    await onBeforeInstall();
    // isSilent=false, isForceRunAfter=true — relaunch after NSIS/AppImage apply.
    autoUpdater.quitAndInstall(false, true);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[openbot-desktop] installUpdate failed', message);
    setStatus({ state: 'error', version: status.version, message });
  }
}

export function setupAutoUpdates(options: {
  getMainWindow: () => BrowserWindow | undefined;
  onBeforeInstall: () => Promise<void>;
}): void {
  if (started) return;
  started = true;
  getMainWindow = options.getMainWindow;
  onBeforeInstall = options.onBeforeInstall;

  configureAutoUpdater();
  wireAutoUpdaterEvents();

  ipcMain.handle('openbot:update-status', () => status);
  ipcMain.handle('openbot:download-update', () => downloadUpdate());
  ipcMain.handle('openbot:install-update', () => installUpdate());
  ipcMain.handle('openbot:check-for-updates', () => checkForUpdates());

  // Initial check shortly after UI is up; then periodic.
  void checkForUpdates();
  checkTimer = setInterval(() => {
    void checkForUpdates();
  }, CHECK_INTERVAL_MS);
  if (typeof checkTimer.unref === 'function') checkTimer.unref();
}

export function getUpdateStatus(): UpdateStatus {
  return status;
}
