// Renders the app icon (build/icon.png, 512x512) from an inline SVG. Usage: node scripts/make-icon.mjs build/icon.png
import { chromium } from 'playwright';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2d6cdf"/><stop offset="1" stop-color="#173a7a"/></linearGradient>
<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd37a"/><stop offset="1" stop-color="#e09a2c"/></linearGradient></defs>
<rect x="16" y="16" width="480" height="480" rx="96" fill="url(#g)"/>
<path d="M256 92 L420 176 L420 360 L256 444 L92 360 L92 176 Z" fill="none" stroke="#fff" stroke-width="22" stroke-linejoin="round"/>
<path d="M92 176 L256 260 L420 176 M256 260 L256 444" fill="none" stroke="#fff" stroke-width="22" stroke-linejoin="round"/>
<path d="M150 236 L230 276 L230 300 L150 260 Z" fill="url(#w)"/>
</svg>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await p.screenshot({ path: process.argv[2], omitBackground: true });
await b.close();
