// Electron main process. In dev it loads the live Vite server; in production the built files.
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const DEV_URL = process.env.RENOVIEW_DEV_URL || 'http://localhost:5173';
const isDev = !app.isPackaged;
// Release channel, written into the packaged package.json by electron-builder.config.cjs:
// 'production' (Renovue) or 'test' (Renovue Test). Unpackaged runs are 'dev'.
const CHANNEL = isDev ? 'dev' : (require('../package.json').renovueChannel || 'production');
// Tests run against a throwaway profile so they never touch the user's recent files or recovery data.
if (process.env.RENOVIEW_USER_DATA) app.setPath('userData', process.env.RENOVIEW_USER_DATA);
else if (CHANNEL === 'production' && !process.windowsStore) {
  // (Production only: the Test app must never take over the real profile.)
  // The app was renamed from 3Drenoview, which moved its profile folder (%APPDATA%\<productName>).
  // On the first run under the new name, carry the old profile over so recent files, crash
  // recovery and settings survive.
  const fsSync = require('node:fs');
  const oldDir = path.join(app.getPath('appData'), '3Drenoview');
  const newDir = app.getPath('userData');
  try {
    if (oldDir !== newDir && fsSync.existsSync(oldDir) && !fsSync.existsSync(newDir)) fsSync.renameSync(oldDir, newDir);
  } catch (e) {
    console.warn('Could not move the old 3Drenoview profile:', e);
  }
}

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
    title: 'Renovue',
    // Packaged builds take the icon from the .exe; this covers dev and the taskbar before that.
    icon: path.join(__dirname, '..', isDev ? 'public' : 'dist', 'favicon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: OVERLAY.dark.color, symbolColor: OVERLAY.dark.symbolColor, height: TITLE_BAR_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // Links out of the app (Community › Reddit) open in the computer's own browser, never in an app
  // window, and only for the sites the app itself links to.
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if (u.protocol === 'https:' && (u.hostname === 'www.reddit.com' || u.hostname === 'reddit.com')) void shell.openExternal(u.href);
    } catch { /* not a link */ }
    return { action: 'deny' };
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
  // Closing asks the page first, so it can offer to save. If the page doesn't acknowledge within
  // 1.5 s (crashed, still loading) the window just closes.
  let allowClose = false;
  win.on('close', (e) => {
    if (allowClose || quittingForUpdate || win.webContents.isCrashed()) return;
    e.preventDefault();
    let acked = false;
    ipcMain.once('app:close-ack', () => { acked = true; });
    win.webContents.send('app:close-request');
    setTimeout(() => {
      if (!acked && !win.isDestroyed()) { allowClose = true; win.close(); }
    }, 1500);
  });
  ipcMain.removeAllListeners('app:close-now');
  ipcMain.on('app:close-now', () => {
    allowClose = true;
    if (!win.isDestroyed()) win.close();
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

// ---- Project files (.reno) -----------------------------------------------------------------
// Writes are atomic: the new file goes to <path>.tmp, the previous version is kept as
// <path>.bak, then the temp file is renamed over the original. A crash mid-save can never leave a
// half-written project behind.
const PROJECT_FILTERS = [{ name: 'Renovue project', extensions: ['reno'] }];
const OPEN_FILTERS = [{ name: 'Renovue project', extensions: ['reno', 'json'] }];
const RECENT_MAX = 10;
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');

async function readRecent() {
  try {
    const list = JSON.parse(await fs.readFile(recentFile(), 'utf8'));
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}
async function addRecent(p) {
  const list = [p, ...(await readRecent()).filter((x) => x.toLowerCase() !== p.toLowerCase())].slice(0, RECENT_MAX);
  await fs.writeFile(recentFile(), JSON.stringify(list), 'utf8').catch(() => {});
  app.addRecentDocument(p); // Windows jump list
}

async function atomicWrite(file, bytes) {
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, Buffer.from(bytes));
  try {
    await fs.copyFile(file, file + '.bak');
  } catch {
    /* first save: nothing to back up */
  }
  await fs.rename(tmp, file);
}

ipcMain.handle('project:saveAs', async (e, { suggestedName, bytes }) => {
  const res = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: suggestedName || 'home.reno',
    filters: PROJECT_FILTERS,
  });
  if (res.canceled || !res.filePath) return null;
  await atomicWrite(res.filePath, bytes);
  await addRecent(res.filePath);
  return res.filePath;
});

ipcMain.handle('project:write', async (_e, { filePath, bytes }) => {
  await atomicWrite(filePath, bytes);
  await addRecent(filePath);
  return filePath;
});

ipcMain.handle('project:open', async (e) => {
  const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    properties: ['openFile'],
    filters: OPEN_FILTERS,
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const bytes = await fs.readFile(res.filePaths[0]);
  await addRecent(res.filePaths[0]);
  return { path: res.filePaths[0], bytes: new Uint8Array(bytes) };
});

ipcMain.handle('project:read', async (_e, filePath) => {
  const bytes = await fs.readFile(filePath);
  await addRecent(filePath);
  return new Uint8Array(bytes);
});

ipcMain.handle('recent:list', async () => {
  const out = [];
  for (const p of await readRecent()) {
    try {
      const st = await fs.stat(p);
      out.push({ path: p, name: path.basename(p), mtime: st.mtimeMs });
    } catch {
      /* moved or deleted: hide it */
    }
  }
  return out;
});

// A project passed on the command line (double-click in Explorer → "Renovue.exe file.reno").
const fileArg = (argv) => argv.slice(1).find((a) => /\.(reno|json)$/i.test(a) && !a.endsWith('package.json')) || null;
let launchFile = fileArg(process.argv);
ipcMain.handle('app:launchFile', () => {
  const f = launchFile;
  launchFile = null;
  return f;
});

// ---- Exports (DXF, CSV, PDF report) ----------------------------------------------------------
ipcMain.handle('export:save', async (_e, { suggestedName, data, filterName, extensions }) => {
  const res = await dialog.showSaveDialog({
    defaultPath: suggestedName,
    filters: [{ name: filterName || 'File', extensions: extensions && extensions.length ? extensions : ['*'] }],
  });
  if (res.canceled || !res.filePath) return null;
  // Text (DXF, CSV, SVG) arrives as a string, pictures as bytes.
  await fs.writeFile(res.filePath, data, typeof data === 'string' ? 'utf8' : undefined);
  return res.filePath;
});

// Render the report HTML in a hidden window and print it to PDF (A4, backgrounds on).
ipcMain.handle('export:pdf', async (_e, { suggestedName, html }) => {
  const res = await dialog.showSaveDialog({
    defaultPath: suggestedName || 'report.pdf',
    filters: [{ name: 'PDF document', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return null;
  const tmp = path.join(require('node:os').tmpdir(), `renovue-report-${process.pid}-${Date.now()}.html`);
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

// One window: opening a .reno while the app runs hands it to the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const f = fileArg(argv);
    if (f) win.webContents.send('app:open-file', f);
  });
}

// ---- App info and automatic updates -------------------------------------------------------
// The installed app checks the public releases repo (see electron-builder.config.cjs "publish") on
// start and every 4 hours, downloads a newer version in the background, then tells the page
// ('update:status' → "Update ready, restart"). Restart installs it silently and reopens the app;
// otherwise it installs the next time the app is closed. Disabled in dev, and when
// RENOVUE_NO_UPDATE is set (automated tests).
let quittingForUpdate = false;
const updates = { state: 'idle', version: null, percent: 0, message: '' };
const sendUpdate = () => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('update:status', { ...updates });
};
const setUpdate = (patch) => { Object.assign(updates, patch); sendUpdate(); };
let autoUpdater = null;
// Installed from the Microsoft Store (process.windowsStore): the Store delivers updates, and the
// package folder cannot be written by an installer, so the app's own updater stays off.
const fromStore = Boolean(process.windowsStore);
const updatesEnabled = !isDev && !fromStore && !process.env.RENOVUE_NO_UPDATE;

function initUpdater() {
  if (!updatesEnabled) { setUpdate({ state: 'disabled', message: isDev ? 'Updates are off in development.' : fromStore ? 'Updates are installed by the Microsoft Store.' : 'Updates are turned off.' }); return; }
  autoUpdater = require('electron-updater').autoUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  // Installer files keep the same name in every release, which would confuse block-level
  // (differential) downloads; always download the whole installer instead.
  autoUpdater.disableDifferentialDownload = true;
  const logFile = path.join(app.getPath('userData'), 'updates.log');
  const log = (level) => (...a) => fs.appendFile(logFile, `${new Date().toISOString()} [${level}] ${a.join(' ')}\n`).catch(() => {});
  autoUpdater.logger = { info: log('info'), warn: log('warn'), error: log('error'), debug: () => {} };
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking', message: '' }));
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'none', version: null, message: '' }));
  autoUpdater.on('update-available', (i) => setUpdate({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => setUpdate({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => setUpdate({ state: 'ready', version: i.version, percent: 100 }));
  autoUpdater.on('error', (e) => {
    // No release published yet (404) is normal for a fresh channel: report "up to date".
    const msg = String(e && e.message || e);
    if (/404|Cannot find channel|HttpError: 404/i.test(msg)) setUpdate({ state: 'none', message: '' });
    else setUpdate({ state: 'error', message: msg.split('\n')[0].slice(0, 200) });
  });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000); // let the window and the 3D view start first
  setInterval(check, 4 * 60 * 60 * 1000);
}

ipcMain.handle('app:info', () => ({ version: app.getVersion(), channel: CHANNEL, updates: { ...updates } }));
ipcMain.handle('update:check', async () => {
  if (!autoUpdater) return { ...updates };
  if (updates.state === 'downloading' || updates.state === 'ready') return { ...updates };
  try { await autoUpdater.checkForUpdates(); } catch { /* reported through 'error' */ }
  return { ...updates };
});
ipcMain.on('update:install', () => {
  if (!autoUpdater || updates.state !== 'ready') return;
  quittingForUpdate = true;
  // Silent install (the app already asked about unsaved work), then start the new version.
  autoUpdater.quitAndInstall(true, true);
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  initUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
