import { contextBridge, ipcRenderer } from 'electron';
const invoke = async (channel: string, ...args: unknown[]) => {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
contextBridge.exposeInMainWorld('desktop', {
  load: () => invoke('data:load'), save: (data: unknown) => invoke('data:save', data),
  exportBackup: () => invoke('data:export'), previewImport: () => invoke('data:preview'),
  confirmImport: (token: string) => invoke('data:import',token), restoreBackup: () => invoke('data:restore'),
  openExternal: (url: string) => invoke('app:open',url), version: () => invoke('app:version')
});
