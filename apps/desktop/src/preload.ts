import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('openbotDesktop', {
  isDesktop: true,
  openExternal: (url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      ipcRenderer.send('openbot:open-external', url);
    }
  },
});
