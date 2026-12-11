const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('renoview', {
  isElectron: true,
  setTheme: (theme) => ipcRenderer.send('theme:set', theme),
  saveProject: (suggestedName, json) => ipcRenderer.invoke('project:save', { suggestedName, json }),
  openProject: () => ipcRenderer.invoke('project:open'),
  exportSave: (suggestedName, data, filterName, extensions) =>
    ipcRenderer.invoke('export:save', { suggestedName, data, filterName, extensions }),
  exportPdf: (suggestedName, html) => ipcRenderer.invoke('export:pdf', { suggestedName, html }),
});
