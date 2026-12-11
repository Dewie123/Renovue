// The HDB flat the 3-, 4- and 5-room sample homes are drawn from, and the fittings every home
// needs whatever its style (kitchen runs, bathrooms, wardrobes, switches).
//
// The arrangement follows current BTO flats (see reference/execution-plan.md, Stage 5): the main
// door opens off the common corridor (bottom of the plan) straight into the living / dining room,
// which runs as one rectangle to the window wall (top); the household shelter stands beside the
// main door; the kitchen is entered from the dining end with the service yard beyond it; the
// bedrooms are in a row along the window wall, reached by a short corridor, with the master
// bedroom and its bathroom at the end; the common bathroom opens off the corridor (in the 3-room
// flat, off the kitchen). The bathrooms are set in from the outer wall (the air-con ledge).
import { Home, mid, rect, type Piece, type Pt, type Rect } from './kit';

export interface FlatSpec {
  /** Width of the living / dining room. */
  livW: number;
  /** Widths of the common bedrooms, in order from the living room. */
  beds: number[];
  masterW: number;
  /** Depth of the bedrooms, of the corridor in front of them, and of the kitchen band. */
  bedD: number; corrD: number; bandD: number;
  /** Depth of the bathrooms (and service yard), less than the band: the rest is the air-con ledge. */
  bathD: number;
  kitchenW: number; yardW: number; bathW: number;
  /** Household shelter, inside the bottom-left corner. */
  hsW: number; hsD: number;
  /** The common bathroom opens off the kitchen instead of the corridor (3-room). */
  bathFromKitchen?: boolean;
}

export interface Flat {
  spec: FlatSpec;
  xL: number; xM: number; xR: number; xK: number; xY: number; xMB: number;
  yB: number; yC: number; yE: number; yBath: number;
  living: Rect; corridor: Rect; beds: Rect[]; master: Rect; kitchen: Rect; yard: Rect | null; bathC: Rect; bathM: Rect; hs: Rect;
  win: { living: string; beds: string[]; master: string; kitchen: string };
}

/** Finishes and fittings that change with the style of the home. */
export interface Style {
  floor: string; bedFloor: string; kitchenFloor: string; wetFloor: string; wetWall: string;
  wall: string; ceiling?: string;
  skirting: { materialId: string; height: number; profile?: 'flat' | 'bevel' | 'round' | 'classic' } | null;
  door: string;
  kitchen: { front: string; upper: string; top: string; splash: string; handle: string; pull: string; appliance?: string };
  wardrobe: { front: string; handle: string; pull: string; doors: 'swing' | 'sliding' };
  vanity: { front: string; top: string; tap: string; basin: 'vessel' | 'undermount' };
  /** Warmth of the ceiling fittings, K, and how bright they are set (0..1). */
  cct: number; dim: number;
}

export function drawFlat(h: Home, s: FlatSpec, st: Style): Flat {
  const xL = s.livW;
  const xM = xL + s.beds.reduce((a, b) => a + b, 0);
  const xR = xM + s.masterW;
  const yB = s.bedD, yC = yB + s.corrD, yE = yC + s.bandD, yBath = yC + s.bathD;
  const xK = xL + s.kitchenW, xY = xK + s.yardW, xMB = xR - s.bathW;
  if (Math.abs(xY + s.bathW - xMB) > 1) throw new Error('Kitchen, yard and bathrooms must fill the band');

  // Outer shell: reinforced concrete.
  h.wall(0, 0, xR, 0, 'rc').wall(0, 0, 0, yE, 'rc').wall(0, yE, xK, yE, 'rc').wall(xK, yE, xK, yBath, 'rc')
    .wall(xK, yBath, xR, yBath, 'rc').wall(xR, 0, xR, yBath, 'rc');
  // Household shelter: thick concrete that may not be hacked.
  h.wall(0, yE - s.hsD, s.hsW, yE - s.hsD, 'rc', 200).wall(s.hsW, yE - s.hsD, s.hsW, yE, 'rc', 200);
  // Partitions.
  h.wall(xL, 0, xL, yB).wall(xL, yC, xL, yE).wall(xL, yB, xM, yB).wall(xL, yC, xR, yC).wall(xM, 0, xM, yC);
  let x = xL;
  const beds: Rect[] = [];
  s.beds.forEach((w, i) => {
    beds.push(rect(x, 0, x + w, yB));
    x += w;
    if (i < s.beds.length - 1) h.wall(x, 0, x, yB);
  });
  h.wall(xK, yC, xK, yBath);
  if (s.yardW > 0) h.wall(xY, yC, xY, yBath);
  h.wall(xMB, yC, xMB, yBath);
  h.wallsDone();

  const f: Flat = {
    spec: s, xL, xM, xR, xK, xY, xMB, yB, yC, yE, yBath,
    living: rect(0, 0, xL, yE), corridor: rect(xL, yB, xM, yC), beds, master: rect(xM, 0, xR, yC),
    kitchen: rect(xL, yC, xK, yE), yard: s.yardW > 0 ? rect(xK, yC, xY, yBath) : null,
    bathC: rect(xY, yC, xMB, yBath), bathM: rect(xMB, yC, xR, yBath), hs: rect(0, yE - s.hsD, s.hsW, yE),
    win: { living: '', beds: [], master: '', kitchen: '' },
  };

  const sk = st.skirting;
  const dry = { skirting: sk ? { ...sk } : null, ceiling: st.ceiling };
  h.room('r-living', 'Living / Dining', { x: xL / 2, y: 1500 }, { floor: st.floor, ...dry });
  beds.forEach((b, i) => h.room(`r-bed${i + 2}`, `Bedroom ${i + 2}`, mid(b), { floor: st.bedFloor, ...dry }));
  h.room('r-master', 'Master bedroom', mid(f.master), { floor: st.bedFloor, ...dry });
  h.room('r-kitchen', 'Kitchen', mid(f.kitchen), { floor: st.kitchenFloor, ...dry });
  if (f.yard) h.room('r-yard', 'Service yard', mid(f.yard), { floor: st.wetFloor, skirting: null });
  h.room('r-bath', 'Common bathroom', mid(f.bathC), { floor: st.wetFloor, wet: true });
  h.room('r-mbath', 'Master bathroom', mid(f.bathM), { floor: st.wetFloor, wet: true });
  h.room('r-hs', 'Household shelter', mid(f.hs), { floor: st.kitchenFloor, skirting: null });

  // Doors.
  const foyer = { x: (s.hsW + xL) / 2, y: yE - 900 };
  h.door(foyer.x, yE, { width: 1000, style: 'main', into: foyer, hinge: { x: xL, y: yE }, leaf: st.door });
  h.door(s.hsW, yE - s.hsD / 2, { width: 700, into: foyer, hinge: { x: s.hsW, y: yE }, leaf: 'laminate-white' });
  beds.forEach((b) => h.door(b.x0 + 600, yB, { into: mid(b), hinge: { x: b.x0, y: yB }, leaf: st.door }));
  h.door(xM, (yB + yC) / 2, { into: mid(f.master), hinge: { x: xM, y: yB }, leaf: st.door });
  // Off the kitchen the door is a bifold in the aisle between the two counter runs.
  if (s.bathFromKitchen) h.door(xY, (yC + yE) / 2, { width: 700, style: 'bifold', into: mid(f.bathC), hinge: { x: xY, y: yC }, leaf: st.door });
  else h.door(xY + (xM - xY) / 2, yC, { width: Math.min(700, xM - xY - 200), into: mid(f.bathC), hinge: { x: xY, y: yC }, leaf: st.door });
  h.door(xR - 1300, yC, { width: 700, into: mid(f.bathM), hinge: { x: xMB, y: yC }, leaf: st.door });
  h.gap(xL, (yC + yE) / 2, Math.min(1500, s.bandD - 1350), 2300);
  if (f.yard) h.door(xK, (yC + yBath) / 2 + 250, { width: 750, style: 'sliding', into: mid(f.yard), leaf: st.door });

  // Windows: living and bedrooms on the window wall, kitchen and wet rooms at the back.
  f.win.living = h.window(xL / 2, 0, { width: Math.min(3000, xL - 900), height: 1900, sill: 350, style: 'sliding' });
  f.win.beds = beds.map((b) => h.window(mid(b).x, 0, { width: 1800, height: 1500, sill: 700 }));
  f.win.master = h.window(mid(f.master).x, 0, { width: 2000, height: 1500, sill: 700 });
  f.win.kitchen = h.window((xL + xK) / 2, yE, { width: 1500, height: 1000, sill: 1050 });
  if (f.yard) h.window(mid(f.yard).x, yBath, { width: 900, height: 1000, sill: 1050 });
  h.window(mid(f.bathC).x, yBath, { width: 600, height: 600, sill: 1500, style: 'tophung', glass: 'frosted' });
  h.window(mid(f.bathM).x, yBath, { width: 600, height: 600, sill: 1500, style: 'tophung', glass: 'frosted' });

  // Wall finish everywhere dry; the wet rooms take their tile.
  for (const id of ['r-living', 'r-master', 'r-kitchen', ...beds.map((_, i) => `r-bed${i + 2}`)]) h.paint(id, st.wall);
  h.paint('r-bath', st.wetWall).paint('r-mbath', st.wetWall);
  return f;
}

// ---- Rooms every home has ------------------------------------------------------------------------

/**
 * A galley kitchen in a rectangle entered from the left: hob, hood, wall cabinets and the fridge
 * along the top wall, the sink under the window along the bottom wall.
 */
export function fitKitchen(h: Home, r: Rect, st: Style, o: { washer?: boolean; ledWall?: boolean } = {}) {
  const c = mid(r);
  const k = st.kitchen;
  const fronts = { front: k.front, plinth: k.front, handle: k.handle, top: k.top };
  const W = r.x1 - r.x0 - 100;
  const run = W - 720;
  const x0 = r.x0 + 50;
  h.against('fridge', { x: r.x1 - 50 - 350, y: r.y0 }, c, { params: { handle: k.pull, panels: true }, materials: { front: k.front, handle: k.handle, ...(k.appliance ? { appliance: k.appliance } : {}) } });
  const hobAt = Math.round(run * 0.55);
  h.against('kitchen-base', { x: x0 + run / 2, y: r.y0 }, c, {
    w: run, name: 'Kitchen base run (hob)',
    params: { hob: 'induction-3', hobAt, ovenUnder: true, sink: 'none', drawerUnits: 1, handle: k.pull }, materials: fronts,
  });
  const hoodX = x0 + hobAt;
  h.against('cooker-hood', { x: hoodX, y: r.y0 }, c, { params: { style: 'slimline' }, w: 900, h: 500, elev: 1550, materials: k.appliance ? { appliance: k.appliance } : {} });
  const upper = { front: k.upper, handle: k.handle };
  const leftW = hoodX - 450 - x0;
  const rightW = x0 + run - (hoodX + 450);
  if (leftW >= 300) h.against('kitchen-wall', { x: x0 + leftW / 2, y: r.y0 }, c, { w: leftW, params: { handle: k.pull, led: !!o.ledWall }, materials: upper });
  if (rightW >= 300) h.against('kitchen-wall', { x: hoodX + 450 + rightW / 2, y: r.y0 }, c, { w: rightW, params: { handle: k.pull, led: !!o.ledWall }, materials: upper });
  h.feature({ x: x0, y: r.y0 }, { x: x0 + run, y: r.y0 }, c, { kind: 'finish', materialId: k.splash, bottom: 900, top: 1500, depth: 10, label: 'Splashback' });
  // Sink run under the window.
  const washer = o.washer ? 650 : 0;
  const sinkRun = W - washer - 25; // the wall at this end is the thicker outer wall
  h.against('kitchen-base', { x: x0 + washer + sinkRun / 2, y: r.y1 }, c, {
    w: sinkRun, name: 'Kitchen base run (sink)',
    params: { hob: 'none', sink: 'single', sinkAt: Math.round(sinkRun / 2), sinkMount: 'undermount', drawerUnits: 1, handle: k.pull, upstand: 60 }, materials: fronts,
  });
  if (o.washer) h.against('washer', { x: x0 + 300, y: r.y1 }, c, { params: { type: 'washer' } });
  h.downlights(r, 2, 1, { cct: Math.max(3000, st.cct), dimmer: st.dim }, 800);
  h.point('cooker', hoodX, r.y0, c, { elevation: 300, label: 'Hob' });
  h.point('socket-13a-twin', x0 + 350, r.y0, c, { elevation: 1100, label: 'Counter' });
  h.point('socket-13a-twin', c.x + 500, r.y1, c, { elevation: 1100, label: 'Counter' });
  h.point('switch-1g', r.x0, c.y + (r.y1 - r.y0) / 2 - 500, { x: 0, y: c.y }, { label: 'Kitchen lights' });
}

/** A service yard: washer and dryer stacked, a sink cabinet. */
export function fitYard(h: Home, r: Rect, st: Style) {
  const c = mid(r);
  h.against('washer', { x: r.x1 - 50 - 300, y: r.y0 }, c, { params: { type: 'stack' }, h: 1700 });
  h.light(c.x, c.y + 550, 'ceiling', { cct: 4000, lumens: 1200, dimmer: st.dim });
}

/**
 * A bathroom: vanity with a mirror and the WC along one side wall, the shower across the far end
 * under the window. `door` says which wall the door is in, so the fittings go on the wall that
 * the door does not swing against.
 */
export function fitBath(h: Home, r: Rect, st: Style, door: 'top-left' | 'top-right' | 'left', o: { mirror?: 'cabinet' | 'round' | 'pill'; heater?: boolean } = {}) {
  const c = mid(r);
  // Fittings on the left wall unless the door is there (or at the left of the top wall).
  const onLeft = door === 'top-right';
  const wx = onLeft ? r.x0 : r.x1;
  const v = st.vanity;
  const vy = r.y0 + 100 + 400;
  h.against('vanity', { x: wx, y: vy }, c, { w: 700, params: { basin: v.basin, fronts: 'drawers', handle: 'jpull' }, materials: { carcass: v.front, front: v.front, top: v.top, tap: v.tap } });
  if (o.mirror === 'round' || o.mirror === 'pill') {
    h.against('mirror', { x: wx, y: vy }, c, { w: o.mirror === 'round' ? 650 : 500, h: o.mirror === 'round' ? 650 : 900, elev: 1100, params: { shape: 'round' }, materials: { frame: v.tap } });
  } else {
    h.against('mirror-cabinet', { x: wx, y: vy }, c, { w: 700, params: { led: true } });
  }
  h.against('wc', { x: wx, y: r.y0 + 1210 }, c, { params: { type: 'wall-hung' } });
  // The screen runs from wall face to wall face (the outer wall is thicker than the partitions).
  const sx0 = r.x0 + h.faceInset(r.x0, c.y), sx1 = r.x1 - h.faceInset(r.x1, c.y);
  const sw = sx1 - sx0;
  h.against('shower', { x: (sx0 + sx1) / 2, y: r.y1 }, c, { w: sw, d: Math.min(900, r.y1 - r.y0 - 1500), params: { layout: 'straight', door: 'swing', mixer: true, drain: 'linear' }, materials: { tap: v.tap, frame: v.tap } });
  h.against('towel-rail', { x: onLeft ? r.x1 : r.x0, y: r.y0 + (door === 'left' ? 450 : 1250) }, c, { w: 500, params: { style: 'double' }, materials: { tap: v.tap } });
  if (o.heater) h.against('water-heater', door === 'left' ? { x: c.x - 250, y: r.y0 } : { x: onLeft ? r.x1 : r.x0, y: r.y0 + 600 }, c, { params: { type: 'storage' } });
  h.light(c.x, c.y - 200, 'downlight', { cct: Math.max(3000, st.cct), dimmer: st.dim });
}

/** A built-in wardrobe against a wall, in the home's carpentry finish. */
export function wardrobe(h: Home, at: Pt, to: Pt, st: Style, w: number, o: Piece = {}) {
  const wd = st.wardrobe;
  return h.against('wardrobe', at, to, {
    w, h: 2400, params: { doors: wd.doors, handle: wd.pull, topCabinet: 0, ...(o.params ?? {}) },
    materials: { front: wd.front, plinth: wd.front, handle: wd.handle, ...(o.materials ?? {}) }, name: o.name,
  });
}

/** Switches, sockets and the air-con point a bedroom needs. */
export function bedroomPoints(h: Home, r: Rect, doorAt: Pt, bedside: Pt[], lights: string[]) {
  const c = mid(r);
  h.point('switch-1g', doorAt.x, doorAt.y, c, { controls: lights, label: 'Bedroom lights' });
  for (const b of bedside) h.point('socket-usb', b.x, b.y, c, { elevation: 600, label: 'Bedside' });
}
