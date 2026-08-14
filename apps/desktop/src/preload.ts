import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('openbotDesktop', {
  isDesktop: true,
});
