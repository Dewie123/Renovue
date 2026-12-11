// Visual QA helper: opens the running dev server in Chromium, captures console errors and a screenshot.
// Usage: node scripts/snap.mjs [outfile.png] [url] [--wait=ms] [--eval="js to run before shot"] [--after=ms] [--chrome]
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const out = args.find((a) => a.endsWith('.png')) ?? 'snap.png';
const url = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const wait = Number((args.find((a) => a.startsWith('--wait=')) ?? '--wait=4000').slice(7));
const evalArg = args.find((a) => a.startsWith('--eval='));
const after = Number((args.find((a) => a.startsWith('--after=')) ?? '--after=1500').slice(8));
// --chrome uses the installed Google Chrome (real GPU, WebGPU) instead of Playwright's Chromium.
const useChrome = args.includes('--chrome');

const browser = await chromium.launch({
  headless: true,
  channel: useChrome ? 'chrome' : undefined,
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack ?? ''}`));
await page.addInitScript(() => localStorage.clear());
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(wait);
if (evalArg) {
  const r = await page.evaluate(evalArg.slice(7));
  if (r !== undefined) console.log("eval:", JSON.stringify(r));
  await page.waitForTimeout(after);
}
await page.screenshot({ path: out });
console.log(logs.length ? logs.join('\n') : 'no console errors');
await browser.close();
