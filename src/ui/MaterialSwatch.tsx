import { useEffect, useRef } from 'react';
import type { Material } from '../model/types';
import { loadImage, renderPattern } from '../render/patterns';
import { albedoLinear, srgbToHex, toSrgb } from '../render/color';

/** A small preview of a material at real-world scale (a 1.2 m square shown in `size` px). */
export function MaterialSwatch({ m, size = 48, spanMm = 1200 }: { m: Material; size?: number; spanMm?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    let cancelled = false;
    const draw = (img: HTMLImageElement | null) => {
      if (cancelled) return;
      ctx.clearRect(0, 0, size, size);
      if (m.pattern !== 'none') {
        const pat = renderPattern(m, img, 512);
        const pxPerMm = size / spanMm;
        const w = pat.periodW * pxPerMm;
        const h = pat.periodH * pxPerMm;
        for (let x = 0; x < size; x += w) for (let y = 0; y < size; y += h) ctx.drawImage(pat.canvas, x, y, w, h);
      } else if (img) {
        const pxPerMm = size / spanMm;
        const w = m.sizeW * pxPerMm;
        const h = m.sizeH * pxPerMm;
        for (let x = 0; x < size; x += w) for (let y = 0; y < size; y += h) ctx.drawImage(img, x, y, w, h);
      } else {
        const lin = albedoLinear(m.color, m.lrv);
        ctx.fillStyle = srgbToHex(lin.map(toSrgb) as [number, number, number]);
        ctx.fillRect(0, 0, size, size);
        if (m.metalness > 0.5 || m.clearcoat > 0.3 || m.roughness < 0.2) {
          const g = ctx.createLinearGradient(0, 0, size, size);
          g.addColorStop(0, 'rgba(255,255,255,0.35)');
          g.addColorStop(0.5, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, size, size);
        }
      }
    };
    draw(null);
    if (m.map) loadImage(m.map).then(draw).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [m, size, spanMm]);
  return <canvas ref={ref} width={size} height={size} className="swatch" />;
}
