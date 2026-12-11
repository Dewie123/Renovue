const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('renoview', {
  isElectron: true,
  saveProject: (suggestedName, json) => ipcRenderer.invoke('project:save', { suggestedName, json }),
  openProject: () => ipcRenderer.invoke('project:open'),
});
