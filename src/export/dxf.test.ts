import { describe, expect, it } from 'vitest';
import { sampleProject } from '../model/sample';
import { dxfText, projectToDxf } from './dxf';
import { LAYERS } from './drawing';
import { planSvg } from './planSvg';
import { createBuiltin } from '../model/builtins';
import { variantById } from '../model/furniture';

/** Parse DXF into (code, value) pairs. */
function pairs(dxf: string): [number, string][] {
  const lines = dxf.split('\r\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const out: [number, string][] = [];
  for (let i = 0; i < lines.length; i += 2) out.push([Number(lines[i]), lines[i + 1]]);
  return out;
}

describe('DXF export', () => {
  const p = sampleProject();
  // The sample has carpentry only; a sofa and a small vase put the furniture layer to use.
  p.builtins.sofa = createBuiltin('sofa', 'level-1', { x: 2500, y: 3500 }, p, 'sofa', 1, undefined, variantById('v:sofa-3'));
  p.builtins.vase = createBuiltin('vase', 'level-1', { x: 2500, y: 4500 }, p, 'vase', 1, undefined, variantById('v:vase-moon'));
  const dxf = projectToDxf(p, 'level-1');
  const pr = pairs(dxf);

  it('is well-formed R12 with all sections', () => {
    expect(dxf.split('\r\n').filter(Boolean).length % 2).toBe(0);
    for (const [code] of pr) expect(Number.isInteger(code)).toBe(true);
    const zeros = pr.filter(([c]) => c === 0).map(([, v]) => v);
    expect(zeros[0]).toBe('SECTION');
    expect(zeros[zeros.length - 1]).toBe('EOF');
    const sections = pr.filter(([c], i) => c === 2 && pr[i - 1]?.[1] === 'SECTION').map(([, v]) => v);
    expect(sections).toEqual(['HEADER', 'TABLES', 'ENTITIES']);
    expect(dxf).toContain('AC1009');
    expect(zeros.filter((v) => v === 'SECTION').length).toBe(zeros.filter((v) => v === 'ENDSEC').length);
  });

  it('loose furniture is drawn on its own layer; small decor is left out', () => {
    const onFurniture = pr.filter(([c, v]) => c === 8 && v === 'FURNITURE').length;
    expect(onFurniture).toBeGreaterThan(0);
    const without = pairs(projectToDxf(sampleProject(), 'level-1'));
    const carp = (x: [number, string][]) => x.filter(([c, v]) => c === 8 && v === 'CARPENTRY').length;
    expect(carp(pr)).toBe(carp(without));
    const onlyVase = sampleProject();
    onlyVase.builtins.vase = p.builtins.vase;
    expect(pairs(projectToDxf(onlyVase, 'level-1')).some(([c, v]) => c === 8 && v === 'FURNITURE')).toBe(false);
  });

  it('declares every layer and uses them', () => {
    for (const layer of LAYERS) {
      expect(pr.some(([c, v], i) => c === 2 && v === layer && pr[i - 1][1] === 'LAYER')).toBe(true);
      expect(pr.some(([c, v]) => c === 8 && v === layer)).toBe(true);
    }
  });

  it('writes one closed wall polyline per wall, with y flipped', () => {
    const polys = pr.filter(([c, v], i) => c === 0 && v === 'POLYLINE' && pr[i + 1][1] === 'WALLS');
    expect(polys.length).toBe(Object.keys(p.walls).length);
    // Plan y runs 0..7000 downwards, so DXF y is negative (dimensions sit up to ~0.7 m outside the shell).
    const ys = pr.filter(([c]) => c === 20).map(([, v]) => Number(v));
    expect(Math.min(...ys)).toBeLessThan(-6900);
    expect(Math.max(...ys)).toBeLessThan(1000);
    const seqends = pr.filter(([c, v]) => c === 0 && v === 'SEQEND').length;
    expect(seqends).toBe(pr.filter(([c, v]) => c === 0 && v === 'POLYLINE').length);
  });

  it('labels rooms, dimensions, lights and electrical points', () => {
    expect(dxf).toContain('Living / Dining');
    expect(dxf).toContain('33.01 m2');
    expect(dxf).toContain('\r\n5000\r\n'); // w-top-l dimension text
    const circles = pr.filter(([c, v], i) => c === 0 && v === 'CIRCLE' && pr[i + 1][1] === 'LIGHTS');
    expect(circles.length).toBe(Object.keys(p.lights).length);
    const texts = pr.filter(([c, v], i) => c === 0 && v === 'TEXT' && pr[i + 1][1] === 'ELECTRICAL');
    expect(texts.length).toBe(Object.keys(p.electrical).length);
    expect(pr.some(([c, v]) => c === 0 && v === 'ARC')).toBe(true); // door swings
  });

  it('keeps text 8-bit safe', () => {
    expect(dxfText('Tile 600×600 – 2 m²')).toBe('Tile 600x600 - 2 m2');
    expect(/[^\x00-\x7f]/.test(dxf)).toBe(false);
  });

  it('renders the same drawing as SVG', () => {
    const svg = planSvg(p, 'level-1');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('Living / Dining');
    expect((svg.match(/<polygon/g) ?? []).length).toBeGreaterThanOrEqual(Object.keys(p.walls).length);
  });
});
