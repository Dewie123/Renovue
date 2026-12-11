// Electron main process. In dev it loads the live Vite server; in production the built files.
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const DEV_URL = process.env.RENOVIEW_DEV_URL || 'http://localhost:5173';
const isDev = !app.isPackaged;

// Make sure WebGPU is available on every Windows GPU driver.
app.commandLine.appendSwitch('enable-unsafe-webgpu');
app.commandLine.appendSwitch('enable-features', 'Vulkan,WebGPU');

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 1000,
    backgroundColor: '#1e1f22',
    title: '3Drenoview',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (isDev) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.handle('project:save', async (_e, { suggestedName, json }) => {
  const res = await dialog.showSaveDialog({
    defaultPath: suggestedName || 'home.reno.json',
    filters: [{ name: '3Drenoview project', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.writeFile(res.filePath, json, 'utf8');
  return res.filePath;
});

ipcMain.handle('project:open', async () => {
  const res = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: '3Drenoview project', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return { path: res.filePaths[0], json: await fs.readFile(res.filePaths[0], 'utf8') };
});

// ---- Exports (DXF, CSV, PDF report) ----------------------------------------------------------
ipcMain.handle('export:save', async (_e, { suggestedName, data, filterName, extensions }) => {
  const res = await dialog.showSaveDialog({
    defaultPath: suggestedName,
    filters: [{ name: filterName || 'File', extensions: extensions && extensions.length ? extensions : ['*'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.writeFile(res.filePath, data, 'utf8');
  return res.filePath;
});

// Render the report HTML in a hidden window and print it to PDF (A4, backgrounds on).
ipcMain.handle('export:pdf', async (_e, { suggestedName, html }) => {
  const res = await dialog.showSaveDialog({
    defaultPath: suggestedName || 'report.pdf',
    filters: [{ name: 'PDF document', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return null;
  const tmp = path.join(require('node:os').tmpdir(), `renoview-report-${process.pid}-${Date.now()}.html`);
  await fs.writeFile(tmp, html, 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
  try {
    await win.loadFile(tmp);
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
    await fs.writeFile(res.filePath, pdf);
    return res.filePath;
  } finally {
    win.destroy();
    fs.unlink(tmp).catch(() => {});
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
