import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

export type OpenBotUpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'
  | 'unavailable';

export type OpenBotUpdateStatus = {
  state: OpenBotUpdateState;
  version?: string;
  percent?: number;
  message?: string;
};

contextBridge.exposeInMainWorld('openbotDesktop', {
  isDesktop: true,
  getUpdateStatus: (): Promise<OpenBotUpdateStatus> => ipcRenderer.invoke('openbot:update-status'),
  checkForUpdates: (): Promise<OpenBotUpdateStatus> => ipcRenderer.invoke('openbot:check-for-updates'),
  downloadUpdate: (): Promise<OpenBotUpdateStatus> => ipcRenderer.invoke('openbot:download-update'),
  installUpdate: (): Promise<void> => ipcRenderer.invoke('openbot:install-update'),
  onUpdateStatus: (handler: (status: OpenBotUpdateStatus) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, status: OpenBotUpdateStatus) => {
      handler(status);
    };
    ipcRenderer.on('openbot:update-status', listener);
    return () => {
      ipcRenderer.removeListener('openbot:update-status', listener);
    };
  },
});
