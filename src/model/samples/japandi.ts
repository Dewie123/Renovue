// Wabi-sabi Japandi, in a 2-room Flexi HDB flat (about 46 m²): quiet, low, imperfect.
// Limewash plaster, microcement underfoot, pale ash and oak, washi paper, jute and linen; low
// furniture, timber beams, a shoji screen, a single branch in a vase; soft morning light.
// Brief: reference/themes.md, section 4.
//
// The 2-room flat has no corridor and no separate kitchen: the main door opens into one room that
// holds the kitchen run, the dining table and the living area up to the window wall; the bedroom
// takes the other half of the window wall, with the bathroom behind it and the household shelter
// beside the main door.
import { Home, mid, rect } from './kit';
import { fitBath, wardrobe, type Style } from './flat';

const W = 6600, H = 7000;
const X = 3500;            // living column | bedroom
const YB = 3400;           // bedroom | bathroom and kitchen
const BX = 4900, BY = 5700; // bathroom's left and bottom walls
const HSW = 1700, HSY = 5200;

const STYLE: Style = {
  floor: 'cement-microcement-warm', bedFloor: 'timber-ash', kitchenFloor: 'cement-microcement-warm', wetFloor: 'cement-microcement-light', wetWall: 'plaster-limewash-sand',
  wall: 'plaster-limewash-white', skirting: null, door: 'timber-ash',
  kitchen: { front: 'timber-ash', upper: 'plaster-limewash-white', top: 'cement-microcement-light', splash: 'plaster-limewash-sand', handle: 'metal-matt-black', pull: 'none' },
  wardrobe: { front: 'timber-ash', handle: 'metal-matt-black', pull: 'none', doors: 'sliding' },
  vanity: { front: 'timber-ash', top: 'cement-microcement-light', tap: 'metal-matt-black', basin: 'vessel' },
  cct: 2700, dim: 0.45,
};

export function wabiSabiJapandi(): Home {
  const h = new Home('Wabi-sabi Japandi', { hour: 8.6, weather: 'partly', northAngle: 270 });
  // A soft morning: the window wall faces east and thin cloud takes the edge off the sun.
  h.wall(0, 0, W, 0, 'rc').wall(W, 0, W, H, 'rc').wall(0, H, W, H, 'rc').wall(0, 0, 0, H, 'rc');
  h.wall(0, HSY, HSW, HSY, 'rc', 200).wall(HSW, HSY, HSW, H, 'rc', 200);
  h.wall(X, 0, X, YB).wall(X, YB, W, YB).wall(BX, YB, BX, BY).wall(BX, BY, W, BY);
  h.wallsDone();

  const bed = rect(X, 0, W, YB), bath = rect(BX, YB, W, BY), hs = rect(0, HSY, HSW, H);
  const lc = { x: X / 2, y: 1700 };
  h.room('r-living', 'Living / Dining / Kitchen', lc, { floor: STYLE.floor, skirting: null });
  h.room('r-master', 'Bedroom', mid(bed), { floor: STYLE.bedFloor, skirting: null });
  h.room('r-bath', 'Bathroom', mid(bath), { floor: STYLE.wetFloor, wet: true });
  h.room('r-hs', 'Household shelter', mid(hs), { floor: STYLE.floor, skirting: null });

  const foyer = { x: 2600, y: H - 900 };
  h.door(2600, H, { width: 1000, style: 'main', into: foyer, hinge: { x: X, y: H }, leaf: 'timber-ash' });
  h.door(HSW, 6150, { width: 700, into: foyer, hinge: { x: HSW, y: HSY }, leaf: 'laminate-white' });
  h.door(X, 2850, { width: 850, style: 'sliding', into: mid(bed), leaf: 'timber-ash' });
  h.door(BX, 4550, { width: 700, style: 'bifold', into: mid(bath), hinge: { x: BX, y: YB }, leaf: 'timber-ash' });
  const winLiving = h.window(X / 2, 0, { width: 2600, height: 1900, sill: 350, style: 'sliding' });
  const winBed = h.window(mid(bed).x, 0, { width: 2000, height: 1500, sill: 700 });
  h.window(W, 6350, { width: 900, height: 1000, sill: 1050 });
  h.window(W, 5100, { width: 600, height: 600, sill: 1500, style: 'tophung', glass: 'frosted' });
  h.paint('r-living', STYLE.wall).paint('r-master', STYLE.wall).paint('r-bath', STYLE.wetWall);

  // ---- Living: a low platform sofa facing a floating ash shelf; jute, floor cushions, paper light.
  h.paintFace(0, 1650, lc, 'plaster-limewash-sand');
  h.against('v:sofa-platform', { x: 0, y: 1650 }, lc, { materials: { cushion: 'fabric-linen-flax', frame: 'timber-ash' } });
  h.against('v:art-textile', { x: 0, y: 1650 }, lc, { elev: 1150 });
  h.put('v:rug-jute', 1800, 1650, 90, { w: 2500, d: 1800 });
  h.put('v:coffee-low-timber', 1750, 1650, 90, { w: 1200, d: 650, materials: { top: 'timber-ash', frame: 'timber-ash' } });
  h.on('v:vase-branch', 1750, 1450, 300, 0, { materials: { pot: 'ceramic-sand' } });
  h.on('v:vase-bowl', 1750, 1950, 300, 0, { materials: { pot: 'ceramic-celadon' } });
  h.put('v:cushion-floor', 2500, 1150, 15, { materials: { cushion: 'fabric-linen-flax' } });
  h.put('v:cushion-floor', 2500, 2150, -10, { materials: { cushion: 'fabric-linen-sage' } });
  h.against('v:sideboard-float', { x: X, y: 1500 }, lc, { w: 2000, elev: 300, materials: { carcass: 'timber-ash', front: 'timber-ash', top: 'timber-ash' } });
  h.on('v:plant-bonsai', X - 270, 1000, 720, 90);
  h.on('v:vase-celadon', X - 270, 1950, 720, 0);
  h.against('v:art-ink', { x: X, y: 1500 }, lc, { elev: 1050, w: 600, h: 1200 });
  h.put('v:lamp-floor-paper', 330, 3120, 0, { w: 240, d: 240, h: 1050, params: { style: 'column', lumens: 450, cct: 2700 } });
  h.put('v:plant-bamboo', 400, 380, 0, { materials: { pot: 'ceramic-sand' } });
  h.against('aircon', { x: X, y: 650 }, lc, { elev: 2150 });
  h.curtain(winLiving, 'sheer', 'fabric-sheer-linen', { open: 0.7 });
  // Timber beams across the ceiling.
  for (const y of [700, 1900, 3100, 4300]) h.put('v:bench-stone', X / 2, y, 0, { w: X - 160, d: 130, h: 150, elev: 2450, materials: { frame: 'timber-ash' }, name: 'Ceiling beam' });

  // ---- Dining: a slab table with a bench against the shelter wall, under a paper pendant.
  const dc = { x: 1500, y: 4350 };
  h.against('v:bench-oak', { x: dc.x, y: HSY }, dc, { w: 1500, materials: { frame: 'timber-ash', cushion: 'fabric-linen-flax' } });
  h.put('v:dining-slab', dc.x, dc.y, 0, { w: 1500, d: 800, materials: { top: 'timber-ash', frame: 'timber-ash' } });
  for (const dx of [-380, 380]) h.put('v:chair-wishbone', dc.x + dx, dc.y - 640, 0, { materials: { frame: 'timber-ash' } });
  h.put('v:pendant-disc', dc.x, dc.y, 0, { params: { style: 'disc', lumens: 900, cct: 2700 } });
  h.on('v:vase-eucalyptus', dc.x, dc.y, 740, 0, { materials: { pot: 'ceramic-sand' } });
  h.put('v:screen-shoji', X - 80, 4300, 90, { w: 1400, params: { style: 'shoji', panels: 3, zigzag: false } });

  // ---- Kitchen: one run along the back wall, under the bathroom's side.
  const k = STYLE.kitchen;
  const kc = { x: 5200, y: 6200 };
  const run = 2200, x1 = W - 80, x0 = x1 - run;
  h.against('fridge', { x: x0 - 380, y: H }, kc, { params: { handle: 'none', panels: true }, materials: { front: k.front, handle: k.handle } });
  h.against('kitchen-base', { x: x0 + run / 2, y: H }, kc, {
    w: run, name: 'Kitchen run',
    params: { hob: 'induction-3', hobAt: 600, ovenUnder: false, sink: 'single', sinkAt: 1600, sinkMount: 'undermount', drawerUnits: 1, handle: 'none' },
    materials: { front: k.front, plinth: k.front, handle: k.handle, top: k.top },
  });
  h.against('kitchen-wall', { x: x0 + run / 2, y: H }, kc, { w: run, params: { handle: 'none', led: true }, materials: { front: k.upper, handle: k.handle } });
  h.feature({ x: x0, y: H }, { x: x1, y: H }, kc, { kind: 'finish', materialId: k.splash, bottom: 900, top: 1500, depth: 10, label: 'Splashback' });
  const kl = [h.light(4300, 6200, 'downlight', { cct: 3000, dimmer: 0.5 }), h.light(5700, 6300, 'downlight', { cct: 3000, dimmer: 0.5 })];
  h.point('cooker', x0 + 600, H, kc, { elevation: 300, label: 'Hob' });
  h.point('socket-13a-twin', x0 + 1100, H, kc, { elevation: 1100, label: 'Counter' });
  h.point('switch-1g', BX, 5400, { x: 4000, y: 5400 }, { controls: kl, label: 'Kitchen lights' });

  // ---- Entrance.
  h.against('shoe-cabinet', { x: HSW, y: H - 380 }, foyer, { w: 600, materials: { front: 'timber-ash', top: 'timber-ash', handle: 'metal-matt-black' }, params: { handle: 'none' } });
  const liv = [h.light(1750, 1100, 'downlight', { cct: 2700, dimmer: 0.35 }), h.light(1750, 2500, 'downlight', { cct: 2700, dimmer: 0.35 }), h.light(2600, 6000, 'downlight', { cct: 2700, dimmer: 0.45 }), h.light(4200, 4300, 'downlight', { cct: 2700, dimmer: 0.4 })];
  h.point('switch-3g', HSW, 5500, foyer, { controls: liv, label: 'Living, dining, entrance' });
  h.point('socket-13a-twin', 0, 2950, lc, { elevation: 300 });
  h.point('socket-13a-twin', X, 600, lc, { elevation: 300 });
  h.point('aircon', X, 250, lc);

  // ---- Bathroom.
  fitBath(h, bath, STYLE, 'left', { mirror: 'round', heater: true });

  // ---- Bedroom: a low platform bed against a slatted oak wall, lanterns, linen.
  const bc = mid(bed);
  const yb = 1200;
  h.feature({ x: W, y: 120 }, { x: W, y: 2500 }, bc, { kind: 'slats', materialId: 'slat-oak', backMaterialId: 'plaster-limewash-sand', module: 35, gap: 18, depth: 28, top: 1300, label: 'Slatted headboard' });
  h.against('v:bed-platform', { x: W, y: yb }, bc, { off: 30, materials: { frame: 'timber-ash', accent: 'fabric-linen-flax' } });
  h.put('v:side-stump', W - 330, 2420, 0);
  h.on('v:lamp-table-lantern', W - 330, 2420, 430, 0, { w: 240, d: 240, h: 360 });
  h.put('v:pendant-lantern', 4050, 550, 0, { w: 500, d: 500, h: 420, params: { style: 'lantern', lumens: 700, cct: 2700 } });
  wardrobe(h, { x: 5500, y: YB }, bc, STYLE, 1900);
  h.put('v:rug-jute', 4250, 1450, 0, { w: 1400, d: 2200 });
  h.against('v:art-ink', { x: X, y: 1300 }, bc, { elev: 900 });
  h.put('v:plant-snake', 3850, 2250, 0, { materials: { pot: 'ceramic-sand' } });
  h.curtain(winBed, 'day-night', 'fabric-dimout-linen', { sheerMaterialId: 'fabric-sheer-linen', open: 0.7 });
  h.against('aircon', { x: X, y: 650 }, bc, { elev: 2150 });
  const bl = [h.light(4600, 2700, 'downlight', { cct: 2700, dimmer: 0.4 })];
  h.point('switch-1g', X, 2250, bc, { controls: bl, label: 'Bedroom lights' });
  h.point('socket-usb', W, 2700, bc, { elevation: 600, label: 'Bedside' });
  h.point('aircon', X, 250, bc);
  return h;
}

export const JAPANDI_CAMERA = { position: [2.9, 1.3, 3.35] as [number, number, number], target: [0.7, 0.8, 1.0] as [number, number, number], fov: 62, ortho: false };
