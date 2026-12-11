// Electron main process. In dev it loads the live Vite server; in production the built files.
const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const DEV_URL = process.env.RENOVIEW_DEV_URL || 'http://localhost:5173';
const isDev = !app.isPackaged;

// Make sure WebGPU is available on every Windows GPU driver.
app.commandLine.appendSwitch('enable-unsafe-webgpu');
app.commandLine.appendSwitch('enable-features', 'Vulkan,WebGPU');

// One merged title bar: the app draws its own menu bar in the window's top strip and Windows
// draws only the minimise / maximise / close buttons over its right end (titleBarOverlay).
// The overlay is tinted to match the app's theme (renderer calls 'theme:set').
const TITLE_BAR_HEIGHT = 36;
const OVERLAY = {
  dark: { color: '#1f2024', symbolColor: '#e7e8ea', bg: '#16171a' },
  light: { color: '#ffffff', symbolColor: '#1c1e22', bg: '#e9ebef' },
};

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 1000,
    backgroundColor: OVERLAY.dark.bg,
    title: '3Drenoview',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: OVERLAY.dark.color, symbolColor: OVERLAY.dark.symbolColor, height: TITLE_BAR_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // No application menu (it would add a second strip): the app's own menu bar replaces it.
  // Keep the developer shortcuts the default menu used to provide.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' || (input.control && input.shift && input.key.toUpperCase() === 'I')) {
      win.webContents.toggleDevTools();
      e.preventDefault();
    } else if (isDev && input.control && input.key.toUpperCase() === 'R') {
      win.webContents.reload();
      e.preventDefault();
    }
  });
  if (isDev) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.on('theme:set', (e, theme) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const o = OVERLAY[theme] || OVERLAY.dark;
  if (!win) return;
  win.setTitleBarOverlay({ color: o.color, symbolColor: o.symbolColor, height: TITLE_BAR_HEIGHT });
  win.setBackgroundColor(o.bg);
});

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
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
