// Smoke test of the packaged app: launches release/win-unpacked/3Drenoview.exe, waits for the UI and
// the 3D view, screenshots it, prints console errors, then quits.
// Usage: node scripts/smoke-electron.mjs out.png
import { _electron as electron } from 'playwright';

const out = process.argv[2] ?? 'electron.png';
const app = await electron.launch({ executablePath: 'release/win-unpacked/3Drenoview.exe' });
const win = await app.firstWindow();
const logs = [];
win.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${m.type()}] ${m.text()}`));
win.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await win.waitForSelector('.viewport3d canvas', { timeout: 30000 });
await win.waitForTimeout(5000);
const backend = await win.evaluate(() => document.querySelector('.viewport-hud')?.textContent ?? '');
await win.screenshot({ path: out });
console.log('HUD:', backend);
console.log(logs.length ? logs.join('\n') : 'no console errors');
await app.close();
