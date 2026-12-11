// Pictures for the Artwork piece and the television, painted in code on a 2D canvas (no image
// files, so nothing to license or download). Each style is a small recipe; `seed` varies it, so two
// pictures of the same style on one wall are not identical.

export type ArtStyle =
  | 'abstract-warm' | 'abstract-cool' | 'arches' | 'line' | 'ink' | 'landscape' | 'botanical' | 'field' | 'textile' | 'gold' | 'screen';

function rng(seed: number) {
  let h = (seed * 2654435761) >>> 0;
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTES: Record<string, { paper: string; inks: string[] }> = {
  'abstract-warm': { paper: '#ece2d0', inks: ['#b4633f', '#d9a441', '#7a4a32', '#e7c9a5', '#3f3a34', '#c98b6b'] },
  'abstract-cool': { paper: '#e9ebe8', inks: ['#34506b', '#7f9aa8', '#c5d0cf', '#1f2c3a', '#a7b7a4', '#d8c9a8'] },
  arches: { paper: '#efe5d3', inks: ['#c2714b', '#dba55a', '#8c9a78', '#40403c', '#e3c4a4', '#a85a44'] },
  field: { paper: '#e8dfcf', inks: ['#a65a3c', '#d7b98f', '#5f6b52', '#2f2c2a', '#c98d5a'] },
  landscape: { paper: '#e9e4d8', inks: ['#cbd3cf', '#9fb0a8', '#768b80', '#55685f', '#3a4a45', '#e6cfae'] },
  botanical: { paper: '#f0ebdf', inks: ['#4d6a45', '#6f8a5c', '#2f4631', '#8fa57c'] },
  textile: { paper: '#e4d9c4', inks: ['#b8a078', '#8c5a3c', '#3f3a34', '#d9c8a6', '#a3673f'] },
  gold: { paper: '#1f1d1b', inks: ['#c9a04e', '#e3c37a', '#8a6a2c', '#f0dca0'] },
};

/** Soft speckle so flat colour reads as paint or paper rather than plastic. */
function grain(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, amount: number) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

/** A blob with a wobbly edge (a brush shape). */
function blob(g: CanvasRenderingContext2D, r: () => number, cx: number, cy: number, rx: number, ry: number, wob = 0.18) {
  const n = 28;
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28];
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wob * (Math.sin(a * 2 + ph[0]) * 0.5 + Math.sin(a * 3 + ph[1]) * 0.3 + Math.sin(a * 5 + ph[2]) * 0.2);
    const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}

export function paintArt(style: ArtStyle, seed: number, wPx: number, hPx: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const w = (c.width = Math.max(8, Math.round(wPx)));
  const h = (c.height = Math.max(8, Math.round(hPx)));
  const g = c.getContext('2d')!;
  const r = rng(seed * 31 + style.length * 7 + style.charCodeAt(0));
  const pal = PALETTES[style] ?? PALETTES['abstract-warm'];
  const pick = () => pal.inks[Math.floor(r() * pal.inks.length)];
  const S = Math.min(w, h);
  g.fillStyle = pal.paper;
  g.fillRect(0, 0, w, h);
  switch (style) {
    case 'abstract-warm': case 'abstract-cool': {
      // Large overlapping brushed shapes with a few thin scratched lines.
      for (let i = 0; i < 7; i++) {
        g.globalAlpha = 0.55 + r() * 0.4;
        g.fillStyle = pick();
        blob(g, r, w * (0.15 + r() * 0.7), h * (0.15 + r() * 0.7), S * (0.16 + r() * 0.3), S * (0.14 + r() * 0.3), 0.3);
        g.fill();
      }
      g.globalAlpha = 0.8;
      g.strokeStyle = pal.inks[4] ?? '#333';
      g.lineWidth = Math.max(1, S * 0.006);
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(w * r(), h * r());
        g.bezierCurveTo(w * r(), h * r(), w * r(), h * r(), w * r(), h * r());
        g.stroke();
      }
      break;
    }
    case 'arches': {
      // Mid-century shapes: nested arches, a sun, a horizon block.
      const base = h * (0.72 + r() * 0.1);
      g.fillStyle = pal.inks[4];
      g.fillRect(0, base, w, h - base);
      const n = 2 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) {
        const cx = w * ((k + 0.5) / n) + (r() - 0.5) * w * 0.08;
        const R = (w / n) * (0.36 + r() * 0.1);
        for (let j = 0; j < 3; j++) {
          g.fillStyle = j === 1 ? pal.paper : pick();
          const rr = R * (1 - j * 0.3);
          g.beginPath();
          g.moveTo(cx - rr, base);
          g.lineTo(cx - rr, base - R * 1.1 + (R - rr));
          g.arc(cx, base - R * 1.1 + (R - rr), rr, Math.PI, 0);
          g.lineTo(cx + rr, base);
          g.closePath();
          g.fill();
        }
      }
      g.fillStyle = pal.inks[1];
      g.beginPath();
      g.arc(w * (0.25 + r() * 0.5), h * (0.16 + r() * 0.1), S * 0.09, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'line': {
      // One continuous line drawing on plain paper.
      g.strokeStyle = '#2b2927';
      g.lineWidth = Math.max(1.2, S * 0.008);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      let x = w * 0.3, y = h * 0.2;
      g.moveTo(x, y);
      for (let i = 0; i < 9; i++) {
        const nx = w * (0.2 + r() * 0.6), ny = h * (0.15 + ((i + 1) / 10) * 0.7);
        g.bezierCurveTo(x + (r() - 0.5) * w * 0.7, y + (r() - 0.2) * h * 0.15, nx + (r() - 0.5) * w * 0.7, ny - r() * h * 0.12, nx, ny);
        x = nx; y = ny;
      }
      g.stroke();
      g.fillStyle = 'rgba(196,126,90,0.55)';
      blob(g, r, w * (0.35 + r() * 0.3), h * (0.35 + r() * 0.3), S * 0.2, S * 0.24, 0.2);
      g.fill();
      break;
    }
    case 'ink': {
      // Sumi-e: a few wet, soft-edged strokes and a mountain line; a red seal.
      g.fillStyle = '#f1ece0';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        const y = h * (0.35 + i * 0.1 + r() * 0.05);
        const grd = g.createLinearGradient(0, y - h * 0.16, 0, y + h * 0.05);
        const a = 0.1 + i * 0.1;
        grd.addColorStop(0, 'rgba(30,30,32,0)');
        grd.addColorStop(0.75, `rgba(30,30,32,${a})`);
        grd.addColorStop(1, 'rgba(30,30,32,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= w; x += w / 24) g.lineTo(x, y - Math.abs(Math.sin(x / w * (3 + i) + r() * 0.4 + i)) * h * (0.16 - i * 0.02) * (0.6 + r() * 0.5));
        g.lineTo(w, y + h * 0.05);
        g.lineTo(0, y + h * 0.05);
        g.closePath();
        g.fill();
      }
      g.fillStyle = 'rgba(25,25,27,0.85)';
      blob(g, r, w * (0.6 + r() * 0.2), h * 0.2, S * 0.05, S * 0.05, 0.1);
      g.fill();
      g.fillStyle = '#a8322a';
      g.fillRect(w * 0.84, h * 0.86, S * 0.05, S * 0.05);
      break;
    }
    case 'landscape': {
      // Layered misty hills under a pale sky.
      const sky = g.createLinearGradient(0, 0, 0, h * 0.6);
      sky.addColorStop(0, '#dfe3df');
      sky.addColorStop(1, pal.inks[5]);
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = pal.inks[i];
        const y0 = h * (0.42 + i * 0.11);
        const ph = r() * 6, f = 1.5 + r() * 2;
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += w / 40) g.lineTo(x, y0 - (Math.sin((x / w) * f * Math.PI + ph) * 0.5 + Math.sin((x / w) * f * 2.7 * Math.PI + ph * 2) * 0.25) * h * 0.07);
        g.lineTo(w, h);
        g.closePath();
        g.fill();
      }
      break;
    }
    case 'botanical': {
      // A pressed stem with paired leaves.
      g.strokeStyle = pal.inks[2];
      g.lineWidth = Math.max(1, S * 0.008);
      const stems = 1 + Math.floor(r() * 2);
      for (let s = 0; s < stems; s++) {
        const x0 = w * (0.5 + (s - (stems - 1) / 2) * 0.3), lean = (r() - 0.5) * w * 0.25;
        g.beginPath();
        g.moveTo(x0, h * 0.92);
        g.quadraticCurveTo(x0 + lean * 0.2, h * 0.5, x0 + lean, h * 0.12);
        g.stroke();
        for (let i = 0; i < 9; i++) {
          const t = 0.12 + i * 0.09;
          const px = x0 + lean * t * t, py = h * (0.92 - t * 0.8);
          for (const side of [-1, 1]) {
            g.fillStyle = pick();
            g.save();
            g.translate(px, py);
            g.rotate(side * (0.9 - t * 0.4) - 0.1);
            g.beginPath();
            g.ellipse(0, -S * 0.09 * (1 - t * 0.5), S * 0.032, S * 0.09 * (1 - t * 0.5), 0, 0, Math.PI * 2);
            g.fill();
            g.restore();
          }
        }
      }
      break;
    }
    case 'field': {
      // Colour field: two or three soft-edged horizontal blocks.
      const n = 2 + Math.floor(r() * 2);
      let y = h * 0.08;
      for (let i = 0; i < n; i++) {
        const bh = ((h * 0.84) / n) * (0.8 + r() * 0.3);
        g.fillStyle = pick();
        g.globalAlpha = 0.92;
        blob(g, r, w / 2, y + bh / 2, w * 0.42, bh * 0.47, 0.04);
        g.fill();
        y += bh + h * 0.02;
      }
      break;
    }
    case 'textile': {
      // Woven bands with simple geometric motifs.
      let y = 0;
      while (y < h) {
        const bh = h * (0.04 + r() * 0.1);
        g.fillStyle = pick();
        g.fillRect(0, y, w, bh);
        if (r() < 0.5) {
          g.fillStyle = pick();
          const n = 6 + Math.floor(r() * 6);
          for (let i = 0; i < n; i++) {
            g.beginPath();
            g.moveTo((i / n) * w, y + bh);
            g.lineTo(((i + 0.5) / n) * w, y);
            g.lineTo(((i + 1) / n) * w, y + bh);
            g.fill();
          }
        }
        y += bh;
      }
      // Warp threads.
      g.globalAlpha = 0.12;
      g.fillStyle = '#000';
      for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
      break;
    }
    case 'gold': {
      // Gilded leaves on a dark ground.
      for (let i = 0; i < 16; i++) {
        g.fillStyle = pick();
        g.globalAlpha = 0.75 + r() * 0.25;
        g.save();
        g.translate(w * (0.1 + r() * 0.8), h * (0.1 + r() * 0.8));
        g.rotate(r() * Math.PI);
        g.beginPath();
        g.ellipse(0, 0, S * (0.03 + r() * 0.03), S * (0.08 + r() * 0.08), 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      break;
    }
    case 'screen': {
      // What a television shows: a wide dusk landscape.
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#1d3557');
      sky.addColorStop(0.5, '#e07a5f');
      sky.addColorStop(0.62, '#f2cc8f');
      sky.addColorStop(1, '#0b1320');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe9b8';
      g.beginPath();
      g.arc(w * 0.62, h * 0.58, h * 0.07, 0, Math.PI * 2);
      g.fill();
      for (let i = 0; i < 3; i++) {
        g.fillStyle = ['#2a3a4f', '#18243a', '#0b1320'][i];
        const y0 = h * (0.62 + i * 0.1);
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += w / 48) g.lineTo(x, y0 - Math.abs(Math.sin((x / w) * (3 + i * 2) + i * 2)) * h * 0.09);
        g.lineTo(w, h);
        g.fill();
      }
      break;
    }
  }
  g.globalAlpha = 1;
  if (style !== 'screen') grain(g, w, h, r, style === 'textile' ? 26 : 12);
  return c;
}
