// Printable plan as a self-contained SVG string (no DOM needed): walls, openings with door
// swings, rooms with names and areas, wall dimensions, lights and electrical symbols.
// Coordinates are plan millimetres (y down, same as SVG), so the viewBox is the plan itself.
import type { Project } from '../model/types';
import { buildPlanDrawing, type Layer, type Prim } from './drawing';

export const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STROKE: Record<Layer, string> = {
  WALLS: '#111', OPENINGS: '#0e7490', ROOMS: '#9ca3af', CARPENTRY: '#8b5e34', FURNITURE: '#6b7280', DIMENSIONS: '#b91c1c', ELECTRICAL: '#7c3aed', LIGHTS: '#b45309',
};

const f = (v: number) => (Math.round(v * 10) / 10).toString();

export interface PlanSvgOptions {
  /** Hide layers, e.g. to print a clean finishes plan without electrical. */
  hide?: Layer[];
  /** Margin around the drawing, mm. */
  margin?: number;
  /** Area to show instead of the drawing's own extent (to line several plans up, e.g. when comparing). */
  bounds?: PlanBounds;
  /** Leave out the scale bar (and the room kept for it). */
  noScaleBar?: boolean;
}

export type PlanBounds = { minX: number; minY: number; maxX: number; maxY: number };

/** The extent of a level's plan drawing, mm. */
export function planBounds(project: Project, levelId: string): PlanBounds {
  return buildPlanDrawing(project, levelId).bounds;
}

export function planSvg(project: Project, levelId: string, opts: PlanSvgOptions = {}): string {
  const d = buildPlanDrawing(project, levelId);
  const hide = new Set(opts.hide ?? []);
  const m = opts.margin ?? 600;
  const { minX, minY, maxX, maxY } = opts.bounds ?? d.bounds;
  const x0 = minX - m;
  const y0 = minY - m;
  const w = maxX - minX + 2 * m;
  const h = maxY - minY + 2 * m + (opts.noScaleBar ? 0 : 500); // room for the scale bar
  const parts: string[] = [];
  const el = (p: Prim): string => {
    const stroke = STROKE[p.layer];
    switch (p.t) {
      case 'poly': {
        const pts = p.pts.map((q) => `${f(q.x)},${f(q.y)}`).join(' ');
        const fill = p.role === 'wall' ? '#4b5563' : p.role === 'opening' ? '#fff' : p.role === 'room' ? '#f8fafc' : p.role === 'carpentry' ? '#f3ebe1' : 'none';
        const sw = p.role === 'wall' ? 12 : p.role === 'room' ? 4 : p.role === 'carpentry' || p.role === 'overhead' ? 8 : 10;
        const dash = p.role === 'overhead' ? ' stroke-dasharray="60 40"' : '';
        const tag = p.closed ? 'polygon' : 'polyline';
        return `<${tag} points="${pts}" fill="${fill}" stroke="${p.role === 'wall' ? '#111' : stroke}" stroke-width="${sw}"${dash}/>`;
      }
      case 'line':
        return `<line x1="${f(p.a.x)}" y1="${f(p.a.y)}" x2="${f(p.b.x)}" y2="${f(p.b.y)}" stroke="${stroke}" stroke-width="${p.role === 'thin' ? 6 : p.layer === 'LIGHTS' ? 30 : 10}" stroke-linecap="round"/>`;
      case 'circle':
        return `<circle cx="${f(p.c.x)}" cy="${f(p.c.y)}" r="${f(p.r)}" fill="#fff" stroke="${stroke}" stroke-width="10"/>`;
      case 'arc': {
        const sx = p.c.x + p.r * Math.cos(p.start);
        const sy = p.c.y + p.r * Math.sin(p.start);
        const ex = p.c.x + p.r * Math.cos(p.end);
        const ey = p.c.y + p.r * Math.sin(p.end);
        const large = p.end - p.start > Math.PI ? 1 : 0;
        return `<path d="M${f(sx)},${f(sy)} A${f(p.r)},${f(p.r)} 0 ${large} 1 ${f(ex)},${f(ey)}" fill="none" stroke="${stroke}" stroke-width="6" stroke-dasharray="30 20"/>`;
      }
      case 'text': {
        const rot = p.rot ? ` transform="rotate(${f((p.rot * 180) / Math.PI)} ${f(p.p.x)} ${f(p.p.y)})"` : '';
        const weight = p.role === 'room' || p.role === 'symbol' ? 700 : 400;
        const fill = p.role === 'room' ? '#111' : p.role === 'area' ? '#4b5563' : stroke;
        return `<text x="${f(p.p.x)}" y="${f(p.p.y)}" font-size="${f(p.h)}" font-weight="${weight}" fill="${fill}" text-anchor="middle" dominant-baseline="central"${rot}>${escapeXml(p.text)}</text>`;
      }
    }
  };
  for (const p of d.prims) if (!hide.has(p.layer)) parts.push(el(p));

  // Scale bar: 0-1-2 m.
  if (!opts.noScaleBar) {
    const sbx = minX;
    const sby = maxY + m * 0.6 + 200;
    parts.push(
      `<g class="scalebar"><rect x="${f(sbx)}" y="${f(sby)}" width="1000" height="60" fill="#111"/>`
      + `<rect x="${f(sbx + 1000)}" y="${f(sby)}" width="1000" height="60" fill="#fff" stroke="#111" stroke-width="8"/>`
      + `<text x="${f(sbx)}" y="${f(sby + 180)}" font-size="110" fill="#111">0</text>`
      + `<text x="${f(sbx + 1000)}" y="${f(sby + 180)}" font-size="110" fill="#111" text-anchor="middle">1 m</text>`
      + `<text x="${f(sbx + 2000)}" y="${f(sby + 180)}" font-size="110" fill="#111" text-anchor="middle">2 m</text>`
      + `<text x="${f(sbx + 2400)}" y="${f(sby + 60)}" font-size="110" fill="#4b5563">Dimensions in mm (wall centrelines)</text></g>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x0)} ${f(y0)} ${f(w)} ${f(h)}" font-family="Segoe UI, Arial, sans-serif" preserveAspectRatio="xMidYMid meet">`
    + `<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" fill="#fff"/>`
    + parts.join('')
    + '</svg>';
}
