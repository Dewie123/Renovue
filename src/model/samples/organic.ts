// Modern Organic, in a 4-room HDB flat (about 90 m²): warm, natural, serene.
// Honey travertine, natural oak, camel bouclé, jute, linen, sage and terracotta; curved shapes;
// olive trees; low late-afternoon sun through sheer linen. Brief: reference/themes.md, section 1.
import { Home } from './kit';
import { drawFlat, fitBath, fitKitchen, fitYard, type FlatSpec, type Style } from './flat';
import { fitBedroom, fitMaster, fitStudy } from './rooms';

export const ORGANIC_FLAT: FlatSpec = {
  livW: 3800, beds: [2900, 2900], masterW: 3000, bedD: 3300, corrD: 1100, bandD: 3000, bathD: 2400,
  kitchenW: 3200, yardW: 1700, bathW: 1950, hsW: 1900, hsD: 1900,
};

const STYLE: Style = {
  floor: 'timber-oak-natural', bedFloor: 'timber-oak-natural', kitchenFloor: 'stone-limestone', wetFloor: 'stone-limestone', wetWall: 'stone-travertine',
  wall: 'paint-cream', skirting: { materialId: 'skirting-oak', height: 70 }, door: 'laminate-oak',
  kitchen: { front: 'laminate-oak', upper: 'laminate-sage', top: 'stone-travertine-slab', splash: 'stone-travertine', handle: 'metal-brass', pull: 'edge' },
  wardrobe: { front: 'laminate-oak', handle: 'metal-brass', pull: 'edge', doors: 'swing' },
  vanity: { front: 'laminate-oak', top: 'stone-travertine-slab', tap: 'metal-brass', basin: 'vessel' },
  cct: 2900, dim: 0.55,
};

const LINEN = { kind: 'day-night' as const, material: 'fabric-dimout-linen', sheer: 'fabric-sheer-linen', open: 0.85 };

export function modernOrganic(): Home {
  // The window wall faces west, so the late sun comes in low across the living room.
  const h = new Home('Modern Organic', { hour: 17.25, weather: 'sunny', northAngle: 90 });
  const f = drawFlat(h, ORGANIC_FLAT, STYLE);
  const { xL, yB, yE } = f;
  const lc = { x: xL / 2, y: 1800 };

  // ---- Living: travertine wall with a stone centre panel and a long ledge, curved sofa, jute.
  h.feature({ x: 0, y: 250 }, { x: 0, y: 3350 }, lc, { kind: 'panelled', materialId: 'stone-travertine-slab', panelsX: 3, panelsY: 2, top: 2600, depth: 18, label: 'Travertine wall' });
  h.feature({ x: 0, y: 1250 }, { x: 0, y: 2350 }, lc, { kind: 'finish', materialId: 'plaster-limewash-sand', top: 2600, depth: 70, ledLumensPerM: 500, ledCct: 2700, label: 'Stone feature' });
  h.against('v:bench-stone', { x: 0, y: 1800 }, lc, { w: 3000, d: 400, h: 380, name: 'Travertine ledge' });
  h.on('v:vase-moon', 260, 800, 380, 0, { materials: { pot: 'ceramic-terracotta' } });
  h.on('v:vase-ring', 250, 1150, 380, 90, { materials: { pot: 'ceramic-sand' } });
  h.on('v:books-stack', 250, 2600, 380, 20);
  h.on('v:vase-branch', 260, 2950, 380, 0, { materials: { pot: 'ceramic-terracotta' } });
  h.against('v:sofa-curved', { x: xL, y: 1850 }, lc, { w: 2700, materials: { cushion: 'fabric-boucle-oat', accent: 'fabric-linen-flax' } });
  h.put('v:rug-jute', 1900, 1850, 90, { w: 3000, d: 2300 });
  h.put('v:coffee-low-timber', 1750, 1850, 90, { w: 1400, d: 750, materials: { top: 'timber-teak', frame: 'timber-teak' } });
  h.on('v:vase-bowl', 1750, 1550, 300, 0);
  h.on('v:sculpture-knot', 1720, 2150, 300, 30);
  h.put('v:armchair-tub', 1050, 3050, 200, { materials: { cushion: 'fabric-linen-terracotta' } });
  // Planter ledge under the window, with ferns; olive trees either side.
  h.against('v:bench-stone', { x: 1750, y: 0 }, lc, { w: 2300, d: 380, h: 300, name: 'Planter ledge' });
  for (const [x, s] of [[900, 2], [1500, 5], [2150, 3], [2650, 7]] as const) h.on('v:plant-fern', x, 265, 300, 0, { w: 340, d: 340, h: 420, params: { species: 'fern', pot: 'bowl', seed: s }, materials: { pot: 'ceramic-terracotta' } });
  h.inCorner('v:plant-olive', { x: xL, y: 0 }, lc, { h: 2050, materials: { pot: 'ceramic-terracotta' } });
  h.put('v:plant-olive', 600, 3600, 0, { h: 1950, params: { seed: 4 }, materials: { pot: 'ceramic-terracotta' } });
  h.curtain(f.win.living, 'sheer', 'fabric-sheer-linen', { open: 0.9 });
  h.against('aircon', { x: xL, y: 1850 }, lc, { elev: 2150 });
  const liv = h.downlights({ x0: 0, y0: 0, x1: xL, y1: yB }, 2, 2, { cct: 2900, dimmer: 0.45, lumens: 600 }, 850);

  // ---- Dining: round oak table, cane chairs, a woven pendant; art on the wall.
  const dc = { x: 1850, y: (yB + f.hs.y0) / 2 + 20 };
  h.put('v:dining-round', dc.x, dc.y, 0, { w: 1250, d: 1250 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    h.put('v:chair-rattan', dc.x + Math.cos(a) * 880, dc.y + Math.sin(a) * 880, (a * 180) / Math.PI + 90, { materials: { frame: 'timber-oak-natural' } });
  }
  h.put('v:pendant-cone', dc.x, dc.y, 0, { w: 620, d: 620, params: { style: 'cone', lumens: 1100, cct: 2700 } });
  h.on('v:vase-eucalyptus', dc.x, dc.y, 750, 0, { materials: { pot: 'ceramic-sand' } });
  h.against('v:art-botanical', { x: 0, y: dc.y - 400 }, lc);
  h.against('v:art-arches', { x: 0, y: dc.y + 350 }, lc, { elev: 1150 });
  // Entrance: shoe cabinet by the door, a round mirror, a runner.
  h.against('shoe-cabinet', { x: xL, y: yE - 420 }, lc, { w: 650, materials: { front: 'laminate-oak', top: 'stone-travertine-slab', handle: 'metal-brass' }, params: { handle: 'edge' } });
  h.against('v:mirror-round', { x: f.hs.x1, y: f.hs.y0 + 480 }, { x: xL, y: yE - 900 }, { w: 700, h: 700 });
  h.put('v:rug-runner', (f.hs.x1 + xL) / 2, yE - 1000, 90, { w: 1500, d: 700 });
  const entry = [h.light((f.hs.x1 + xL) / 2, yE - 900, 'downlight', { cct: 2900, dimmer: 0.5 }), h.light(dc.x + 900, dc.y + 400, 'downlight', { cct: 2900, dimmer: 0.4 })];
  const corr = h.downlights(f.corridor, 2, 1, { cct: 2900, dimmer: 0.45, lumens: 500 }, 1200);
  h.point('switch-3g', f.hs.x1, yE - 350, { x: xL, y: yE - 900 }, { controls: [...liv, ...entry, ...corr], label: 'Living, dining, corridor' });
  h.point('socket-13a-twin', 0, 2700, lc, { elevation: 300 });
  h.point('socket-13a-twin', xL, 3150, lc, { elevation: 300 });
  h.point('aircon', xL, 2450, lc);

  // ---- Kitchen, yard, bathrooms.
  fitKitchen(h, f.kitchen, STYLE, { ledWall: true });
  if (f.yard) fitYard(h, f.yard, STYLE);
  fitBath(h, f.bathC, STYLE, 'top-left', { mirror: 'round' });
  fitBath(h, f.bathM, STYLE, 'top-left', { mirror: 'round' });

  // ---- Bedrooms.
  fitMaster(h, f, STYLE, {
    bed: 'v:bed-queen', bedPiece: { materials: { cushion: 'fabric-linen-flax', accent: 'fabric-linen-sage' } },
    night: 'v:nightstand', lamp: 'v:lamp-table-linen', lampPiece: { materials: { pot: 'ceramic-terracotta' } },
    art: 'v:art-landscape', artPiece: { w: 1300, h: 800, materials: { frame: 'timber-oak-natural' } },
    rug: 'v:rug-organic', plant: 'v:plant-fiddle', curtain: LINEN, accent: 'paint-sage',
  });
  fitBedroom(h, f, 1, STYLE, {
    bed: 'v:bed-slat', bedPiece: { materials: { accent: 'fabric-linen-terracotta' } }, night: 'v:side-drum', lamp: 'v:lamp-table-globe',
    art: 'v:art-arches', rug: 'v:rug-jute-round', rugPiece: { w: 1700, d: 1700 }, plant: 'v:plant-rubber', curtain: LINEN, accent: 'plaster-limewash-sand',
  });
  fitStudy(h, f, 0, STYLE, {
    desk: { materials: { top: 'timber-oak-natural', front: 'laminate-oak', handle: 'metal-brass' } }, chair: 'v:chair-arm', chairPiece: { materials: { frame: 'timber-oak-natural' } },
    shelf: 'v:bookshelf-oak', shelfPiece: { w: 1200 }, seat: 'v:armchair-slipper', seatPiece: { materials: { cushion: 'fabric-boucle-oat' } },
    lamp: 'v:lamp-floor-tripod', deskLamp: 'v:lamp-table-brass', rug: 'v:rug-ribbed', rugPiece: { w: 2000, d: 1400 }, art: 'v:art-line', artPiece: { materials: { frame: 'timber-oak-natural' } },
    plant: 'v:plant-monstera', curtain: { kind: 'sheer', material: 'fabric-sheer-linen', open: 0.85 },
  });
  return h;
}

/** Where the 3D view opens for this home. */
export const ORGANIC_CAMERA = { position: [3.35, 1.35, 5.3] as [number, number, number], target: [0.9, 1.0, 1.3] as [number, number, number], fov: 60, ortho: false };
