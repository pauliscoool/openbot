import { app, BrowserWindow, dialog, ipcMain, Menu, Tray, nativeImage, shell } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { allocateDesktopPorts, desktopEnv } from './env';

let runtime: ChildProcess | undefined;
let mainWindow: BrowserWindow | undefined;
let splash: BrowserWindow | undefined;
let tray: Tray | undefined;
let webPort = 0;
let shuttingDown = false;
/** User chose Quit from the tray (or second-instance teardown) — allow window destroy + runtime stop. */
let allowQuit = false;

function resourcesDir(): string {
  if (app.isPackaged) return process.resourcesPath;
  return join(app.getAppPath(), 'dist');
}

function iconPath(): string {
  const candidates = [
    join(process.resourcesPath, 'icon.png'),
    join(process.resourcesPath, 'build', 'icon.png'),
    join(app.getAppPath(), 'build', 'icon.png'),
    join(app.getAppPath(), 'build', 'icon-16.png'),
    join(app.getAppPath(), '..', 'build', 'icon.png'),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return '';
}

/** 16×16 purple cloud brand PNG when no app icon is available (Tray requires a real image on Windows). */
function fallbackTrayImage(): Electron.NativeImage {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAQ0lEQVR42mPg4uL6TwlmGNwG1Fi9xcBEG4BNMzaDGMjRjNcAYjQTNODr169YMTZDGMixHRkzUKJ5kBlAjiFDIC8QgwFT0cueoAPqBgAAAABJRU5ErkJggg==',
    'base64',
  );
  const img = nativeImage.createFromBuffer(png);
  if (!img.isEmpty()) return img;
  return nativeImage.createEmpty();
}

function trayImage(): Electron.NativeImage {
  const path = iconPath();
  if (path) {
    const img = nativeImage.createFromPath(path);
    if (!img.isEmpty()) {
      // Windows notification area looks best at 16px; macOS menu bar prefers template images
      const sized = img.resize({ width: 16, height: 16 });
      if (process.platform === 'darwin') sized.setTemplateImage(true);
      return sized;
    }
  }
  const fallback = fallbackTrayImage();
  if (process.platform === 'darwin') fallback.setTemplateImage(true);
  return fallback;
}

/** Standard macOS application menu (Edit / Window). Other platforms keep no menu bar chrome. */
function setupApplicationMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          {
            label: 'Quit OpenBot',
            accelerator: 'Command+Q',
            click: () => {
              allowQuit = true;
              app.quit();
            },
          },
        ],
      },
      { role: 'editMenu' },
      { role: 'windowMenu' },
    ]),
  );
}

function createSplash(): BrowserWindow {
  const win = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    resizable: false,
    show: true,
    backgroundColor: '#07080A',
    icon: iconPath() || undefined,
  });
  const html = join(app.getAppPath(), 'dist', 'splash.html');
  void win.loadFile(html);
  return win;
}

async function waitForUi(timeoutMs = 90_000): Promise<void> {
  const url = `http://127.0.0.1:${webPort}`;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status > 0) return;
    } catch {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw new Error('OpenBot UI did not start. Check logs in your OpenBot app data folder.');
}

function tailLog(file: string, max = 2500): string {
  try {
    const text = readFileSync(file, 'utf8');
    return text.slice(-max).trim();
  } catch {
    return '';
  }
}

function startRuntime(ports: { pg: number; api: number; web: number }, logFile: string): ChildProcess {
  const userData = app.getPath('userData');
  const resourcesPath = resourcesDir();
  const env = desktopEnv({
    userData,
    resourcesPath,
    ports,
    extra: {
      OPENBOT_USER_DATA: userData,
      OPENBOT_REPO_ROOT: app.isPackaged ? '' : join(app.getAppPath(), '..', '..'),
      NODE_ENV: app.isPackaged ? 'production' : 'development',
      ELECTRON_RUN_AS_NODE: '1',
    },
  });

  const runtimeFile = app.isPackaged
    ? join(process.resourcesPath, 'runtime.cjs')
    : join(app.getAppPath(), 'dist', 'runtime.cjs');

  const log = createWriteStream(logFile, { flags: 'a' });
  log.write(`\n--- ${new Date().toISOString()} ---\n`);

  const child = spawn(process.execPath, [runtimeFile], {
    env,
    cwd: userData,
    windowsHide: process.platform === 'win32',
    // Own process group on macOS/Linux so stopRuntime can signal the whole tree.
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });

  child.stdout?.on('data', (chunk) => {
    const text = chunk.toString();
    log.write(text);
    process.stdout.write(text);
  });
  child.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    log.write(text);
    process.stderr.write(text);
  });
  child.on('exit', (code) => {
    log.write(`\n[exit ${code}]\n`);
    log.end();
    if (code && code !== 0 && !shuttingDown) {
      const detail = tailLog(logFile) || `The OpenBot engine stopped unexpectedly (code ${code}).`;
      void dialog.showErrorBox('OpenBot', detail.slice(-1500));
    }
  });
  return child;
}

function killProcessTree(pid: number): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/F', '/T', '/PID', String(pid)], {
      windowsHide: true,
      stdio: 'ignore',
    });
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
}

function stopRuntime(): Promise<void> {
  const child = runtime;
  runtime = undefined;
  if (!child?.pid) return Promise.resolve();
  const pid = child.pid;
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    child.once('exit', done);
    try {
      child.send('shutdown');
    } catch {
      /* no ipc */
    }
    timer = setTimeout(() => {
      killProcessTree(pid);
      setTimeout(resolve, 400);
    }, 4000);
  });
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray(): Tray {
  const image = trayImage();
  const t = new Tray(image);
  t.setToolTip('OpenBot');
  const rebuildMenu = () => {
    t.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: 'Show OpenBot',
          click: () => showMainWindow(),
        },
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            allowQuit = true;
            app.quit();
          },
        },
      ]),
    );
  };
  rebuildMenu();
  // Windows: single click / double-click both restore (notification area)
  t.on('click', () => showMainWindow());
  t.on('double-click', () => showMainWindow());
  return t;
}

function createMainWindow(): BrowserWindow {
  const isDarwin = process.platform === 'darwin';
  const isWin = process.platform === 'win32';
  // Windows: hidden + overlay controls. macOS: hiddenInset traffic lights. Linux: normal frame.
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#0A0A0A',
    autoHideMenuBar: !isDarwin,
    title: 'OpenBot',
    icon: iconPath() || undefined,
    ...(isDarwin
      ? { titleBarStyle: 'hiddenInset' as const }
      : isWin
        ? {
            titleBarStyle: 'hidden' as const,
            titleBarOverlay: {
              color: '#0A0A0A',
              symbolColor: '#F5F5F5',
              height: 40,
            },
          }
        : {}),
    webPreferences: {
      preload: join(app.getAppPath(), 'dist', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Embedded computer browser (<webview>) on the Computers workspace page
      webviewTag: true,
      // Keep timers / fetch / VM polling alive when minimized or unfocused
      backgroundThrottling: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Close → hide to tray. Engine, tasks, and computer sessions keep running.
  // Only Quit from the tray (allowQuit) or a failed boot tears down the runtime.
  win.on('close', (event) => {
    if (allowQuit || shuttingDown) return;
    // Windows/macOS: always prefer tray-hide when a tray exists.
    // If tray creation failed earlier, try once more before allowing quit.
    if (!tray) {
      try {
        tray = createTray();
      } catch (err) {
        console.warn('[openbot-desktop] tray unavailable on close', err);
      }
    }
    if (!tray) return;
    event.preventDefault();
    win.hide();
    tray.setToolTip('OpenBot — running in background');
  });

  win.on('show', () => {
    tray?.setToolTip('OpenBot');
  });

  // Explicitly no-op on blur/minimize — do not stop the engine or computer sessions
  win.on('blur', () => undefined);
  win.on('minimize', () => undefined);

  return win;
}

async function boot() {
  setupApplicationMenu();
  try {
    tray = createTray();
  } catch (err) {
    // Some Linux sessions lack a StatusNotifier/tray host — keep running without one.
    console.warn('[openbot-desktop] system tray unavailable', err);
    tray = undefined;
    // On Windows, a missing tray would kill tasks on window close — retry with fallback.
    if (process.platform === 'win32') {
      try {
        tray = createTray();
      } catch (err2) {
        console.warn('[openbot-desktop] Windows tray retry failed', err2);
      }
    }
  }
  splash = createSplash();
  const userData = app.getPath('userData');
  mkdirSync(join(userData, 'logs'), { recursive: true });
  const logFile = join(userData, 'logs', 'engine.log');
  const ports = await allocateDesktopPorts();
  webPort = ports.web;
  runtime = startRuntime(ports, logFile);
  try {
    await waitForUi();
    mainWindow = createMainWindow();
    await mainWindow.loadURL(`http://127.0.0.1:${webPort}`);
    splash.close();
    splash = undefined;
    mainWindow.show();
    mainWindow.focus();
  } catch (err) {
    splash?.close();
    const message = err instanceof Error ? err.message : String(err);
    const log = tailLog(logFile);
    await dialog.showMessageBox({
      type: 'error',
      title: 'OpenBot',
      message: 'OpenBot could not start',
      detail: log ? `${message}\n\n${log}` : message,
    });
    allowQuit = true;
    app.quit();
  }
}

// Window close hides to tray when present; without a tray (or after Quit), exit the app.
app.on('window-all-closed', () => {
  if (allowQuit || shuttingDown || !tray) app.quit();
});

app.on('activate', () => {
  showMainWindow();
});

app.on('before-quit', (event) => {
  if (shuttingDown) return;
  tray?.destroy();
  tray = undefined;
  if (!runtime) return;
  // Tray Quit, OS logout, or boot failure: stop engine cleanly, then quit for real.
  event.preventDefault();
  allowQuit = true;
  shuttingDown = true;
  void stopRuntime().finally(() => app.quit());
});

app.setName('OpenBot');
// macOS: ~/Library/Application Support/OpenBot — Linux: ~/.config/OpenBot — Windows: %APPDATA%\OpenBot
app.setPath('userData', join(app.getPath('appData'), 'OpenBot'));
if (process.platform === 'win32') {
  app.setAppUserModelId('com.openbot.app');
}

ipcMain.on('openbot:open-external', (_event, url: unknown) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    void shell.openExternal(url);
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
  app.whenReady().then(() => void boot());
}
