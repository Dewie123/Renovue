import { describe, expect, it } from 'vitest';
import { sampleProject } from '../model/sample';
import { computeTakeoff, paintLitres, takeoffCsv, tileCount, wasteFor } from './takeoff';
import { computeElectrical, electricalCsv } from './electrical';
import { toCsv } from './common';
import { buildReportHtml } from './report';

const LIVING = ((5000 - 100 - 45) * (7000 - 200)) / 1e6; // 33.014 m²
const BEDROOM = ((4000 - 45 - 100) * (3800 - 100 - 45)) / 1e6; // 14.090 m²

describe('quantity takeoff', () => {
  const p = sampleProject();
  const t = computeTakeoff(p);
  const row = (id: string) => t.rows.find((r) => r.materialId === id)!;

  it('puts the living and bedroom floors into the SPC row', () => {
    const spc = row('spc-oak-natural');
    expect(spc).toBeDefined();
    const living = spc.surfaces.find((s) => s.key === 'room:r-living:floor')!;
    expect(living.areaM2).toBeCloseTo(33.01, 2);
    expect(living.assigned).toBe(true);
    expect(spc.floorM2).toBeCloseTo(LIVING + BEDROOM, 2);
    expect(spc.wallM2).toBe(0);
    // Bond pattern: 10 % waste, 1220 x 180 planks.
    expect(spc.wastePct).toBe(10);
    expect(spc.pieces).toBe(Math.ceil(((LIVING + BEDROOM) * 1.1) / (1.22 * 0.18)));
  });

  it('subtracts openings from wall faces', () => {
    const paint = row('paint-white');
    const face = paint.surfaces.find((s) => s.key === 'wall:w-top-l:L')!;
    // Inner face of the living room's top wall: 100 (RC half) to 4955 (partition half), 2600 high, 2400 x 2000 window.
    expect(face.grossM2).toBeCloseTo((4855 * 2600) / 1e6, 3);
    expect(face.openingsM2).toBeCloseTo(4.8, 3);
    expect(face.areaM2).toBeCloseTo((4855 * 2600) / 1e6 - 4.8, 3);
    // A door through a partition is cut from both faces.
    const bedDoorL = paint.surfaces.find((s) => s.key === 'wall:w-mid-t:L')!;
    const bedDoorR = paint.surfaces.find((s) => s.key === 'wall:w-mid-t:R')!;
    expect(bedDoorL.openingsM2).toBeCloseTo(0.8 * 2.1, 3);
    expect(bedDoorR.openingsM2).toBeCloseTo(0.8 * 2.1, 3);
  });

  it('excludes unassigned outside faces and uses wet-room defaults', () => {
    expect(t.excluded.some((e) => e.key === 'wall:w-top-l:R')).toBe(true);
    expect(t.rows.flatMap((r) => r.surfaces).some((s) => s.key === 'wall:w-top-l:R')).toBe(false);
    const bathWall = row('tile-bath-300x600');
    expect(bathWall.surfaces.every((s) => s.roomName === 'Bathroom')).toBe(true);
    expect(bathWall.wallM2).toBeGreaterThan(0);
  });

  it('includes an outside face once the scheme assigns it', () => {
    const q = sampleProject();
    q.schemes[0].surfaces['wall:w-top-l:R'] = 'paint-greige';
    const greige = computeTakeoff(q).rows.find((r) => r.materialId === 'paint-greige')!;
    expect(greige.surfaces.map((s) => s.key)).toEqual(['wall:w-top-l:R']);
  });

  it('measures floors and ceilings for every room', () => {
    expect(t.totals.floorM2).toBeCloseTo(t.totals.ceilingM2, 6);
    expect(row('paint-ceiling').ceilingM2).toBeCloseTo(t.totals.floorM2, 6);
    expect(t.openRooms).toEqual([]);
  });

  it('computes paint litres at 2 coats, 10 m²/L', () => {
    const paint = row('paint-white');
    expect(paint.litres).toBe(Math.ceil((paint.areaM2 * 2) / 10));
    expect(paintLitres(10)).toBe(2);
    expect(paintLitres(10.01)).toBe(3);
    expect(paintLitres(0)).toBe(0);
  });

  it('applies waste by pattern', () => {
    expect(wasteFor('stack')).toBe(0.1);
    expect(wasteFor('bond-half')).toBe(0.1);
    expect(wasteFor('herringbone')).toBe(0.15);
    expect(wasteFor('chevron')).toBe(0.15);
    expect(wasteFor('none')).toBe(0);
    expect(tileCount(3.6, 600, 600, 0.1)).toBe(11);
    expect(tileCount(3.6, 600, 600, 0)).toBe(10);
  });

  it('deducts door and opening widths from skirting', () => {
    const living = t.skirting.rooms.find((s) => s.roomId === 'r-living')!;
    expect(living.perimeterM).toBeCloseTo(2 * (4.855 + 6.8), 3);
    // Main door 900, bedroom door 800, kitchen opening 1200. The window does not count.
    expect(living.deductM).toBeCloseTo(2.9, 3);
    expect(living.lengthM).toBeCloseTo(2 * (4.855 + 6.8) - 2.9, 3);
  });

  it('costs rows by price unit', () => {
    const q = sampleProject();
    q.materials['spc-oak-natural'].price = 40;
    q.materials['spc-oak-natural'].priceUnit = 'm2';
    q.materials['paint-white'].price = 12;
    q.materials['paint-white'].priceUnit = 'litre';
    q.materials['tile-porcelain-grey-600'].price = 3.5;
    q.materials['tile-porcelain-grey-600'].priceUnit = 'piece';
    q.materials['paint-ceiling'].price = 5;
    q.materials['paint-ceiling'].priceUnit = 'm';
    const r = computeTakeoff(q);
    const get = (id: string) => r.rows.find((x) => x.materialId === id)!;
    const spc = get('spc-oak-natural');
    expect(spc.cost).toBeCloseTo(spc.orderM2! * 40, 2);
    expect(spc.orderM2!).toBeGreaterThan(spc.areaM2);
    expect(get('paint-white').cost).toBeCloseTo(get('paint-white').litres! * 12, 2);
    const tile = get('tile-porcelain-grey-600');
    expect(tile.cost).toBeCloseTo(tile.pieces! * 3.5, 2);
    expect(get('paint-ceiling').cost).toBeUndefined();
    expect(get('paint-ceiling').costNote).toMatch(/metre/);
    expect(r.totals.cost).toBeCloseTo(spc.cost! + get('paint-white').cost! + tile.cost!, 2);
  });

  it('writes CSV with quoting', () => {
    const csv = toCsv(takeoffCsv(t));
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('SPC plank 180×1220 – natural oak');
    expect(toCsv([['a,b', 'say "hi"', 3]])).toBe('﻿"a,b","say ""hi""",3\r\n');
  });
});

describe('electrical schedule', () => {
  const p = sampleProject();
  const s = computeElectrical(p);

  it('groups points by room and links switches to lights', () => {
    expect(s.points.length).toBe(Object.keys(p.electrical).length);
    expect(s.lights.length).toBe(Object.keys(p.lights).length);
    const living = s.rooms.find((r) => r.roomName === 'Living / Dining')!;
    const sw = living.points.find((x) => x.id === 'e-liv-sw')!;
    expect(sw.controls.length).toBe(4);
    expect(sw.elevationMm).toBe(1350);
    expect(sw.side).toBe('L');
    const bathLight = s.lights.find((l) => l.id === 'l-bath-1')!;
    expect(bathLight.roomName).toBe('Bathroom');
    // The bathroom switch is outside the bathroom, in the bedroom.
    const bathSw = s.points.find((x) => x.id === 'e-bath-sw')!;
    expect(bathSw.roomName).toBe('Bedroom');
    expect(bathLight.switches).toEqual([bathSw.ref]);
  });

  it('counts points per type and carries design checks', () => {
    const twin = s.counts.find((c) => c.kind === 'socket-13a-twin')!;
    expect(twin.count).toBe(4);
    expect(s.counts.reduce((a, c) => a + c.count, 0)).toBe(s.points.length);
    expect(s.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(toCsv(electricalCsv(s))).toContain('Twin 13A socket');
  });

  it('builds a printable report', () => {
    const html = buildReportHtml(p, { date: '1 Jan 2027' });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<svg');
    expect(html).toContain('Quantities &amp; cost estimate');
    expect(html).toContain('Electrical schedule');
    expect(html).toContain('Design checks');
  });
});
