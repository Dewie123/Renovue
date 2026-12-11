const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('renoview', {
  isElectron: true,
  setTheme: (theme) => ipcRenderer.send('theme:set', theme),
  // App version / channel and automatic updates
  appInfo: () => ipcRenderer.invoke('app:info'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdateStatus: (cb) => ipcRenderer.on('update:status', (_e, s) => cb(s)),
  // Project files (.reno)
  saveProjectAs: (suggestedName, bytes) => ipcRenderer.invoke('project:saveAs', { suggestedName, bytes }),
  writeProject: (filePath, bytes) => ipcRenderer.invoke('project:write', { filePath, bytes }),
  openProjectDialog: () => ipcRenderer.invoke('project:open'),
  readProject: (filePath) => ipcRenderer.invoke('project:read', filePath),
  recentFiles: () => ipcRenderer.invoke('recent:list'),
  launchFile: () => ipcRenderer.invoke('app:launchFile'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onOpenFile: (cb) => ipcRenderer.on('app:open-file', (_e, p) => cb(p)),
  onCloseRequest: (cb) => ipcRenderer.on('app:close-request', () => {
    ipcRenderer.send('app:close-ack');
    cb();
  }),
  closeNow: () => ipcRenderer.send('app:close-now'),
  // Exports
  exportSave: (suggestedName, data, filterName, extensions) =>
    ipcRenderer.invoke('export:save', { suggestedName, data, filterName, extensions }),
  exportPdf: (suggestedName, html) => ipcRenderer.invoke('export:pdf', { suggestedName, html }),
});
