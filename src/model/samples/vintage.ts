// Warm Modern Vintage, in a 3-room HDB flat (about 66 m²): collected, colourful, lived in.
// Walnut wainscot under olive paint, herringbone oak, emerald velvet, cognac leather, a Persian
// rug, terrazzo and subway tile, brass, a ceiling fan; warm lamps in the early evening.
// Brief: reference/themes.md, section 3.
import { Home } from './kit';
import { drawFlat, fitBath, fitKitchen, type FlatSpec, type Style } from './flat';
import { fitBedroom, fitMaster } from './rooms';

export const VINTAGE_FLAT: FlatSpec = {
  livW: 3600, beds: [2900], masterW: 3100, bedD: 3200, corrD: 1050, bandD: 2750, bathD: 2400,
  kitchenW: 2600, yardW: 0, bathW: 1700, hsW: 1800, hsD: 1900, bathFromKitchen: true,
};

const STYLE: Style = {
  floor: 'timber-herringbone-oak', bedFloor: 'timber-walnut', kitchenFloor: 'cement-terrazzo', wetFloor: 'cement-terrazzo', wetWall: 'tile-subway-white',
  wall: 'paint-cream', skirting: { materialId: 'skirting-oak', height: 100, profile: 'classic' }, door: 'laminate-walnut',
  kitchen: { front: 'laminate-sage', upper: 'laminate-walnut', top: 'quartz-white', splash: 'tile-subway-white', handle: 'metal-brass', pull: 'knob' },
  wardrobe: { front: 'laminate-walnut', handle: 'metal-brass', pull: 'knob', doors: 'swing' },
  vanity: { front: 'laminate-walnut', top: 'quartz-white', tap: 'metal-brass', basin: 'vessel' },
  cct: 2700, dim: 0.5,
};

const DRAPES = { kind: 'day-night' as const, material: 'fabric-velvet-rust', sheer: 'fabric-sheer-white', open: 0.8 };

export function warmModernVintage(): Home {
  const h = new Home('Warm Modern Vintage', { hour: 18.3, weather: 'partly', northAngle: 90 });
  const f = drawFlat(h, VINTAGE_FLAT, STYLE);
  const { xL, yB, yE } = f;
  const lc = { x: xL / 2, y: 1700 };

  // ---- Living: walnut wainscot and olive paint, a sideboard with a lamp, velvet sofa, Persian rug.
  h.paintFace(0, 1600, lc, 'paint-olive');
  h.feature({ x: 0, y: 150 }, { x: 0, y: f.hs.y0 - 150 }, lc, { kind: 'panelled', materialId: 'timber-walnut', panelsX: 8, panelsY: 1, top: 1000, depth: 22, label: 'Walnut wainscot' });
  h.against('v:sideboard-walnut', { x: 0, y: 1700 }, lc, { off: 25 });
  h.on('v:lamp-table-mushroom', 300, 1050, 750, 0);
  h.on('v:vase-flowers', 300, 1750, 750, 0, { materials: { pot: 'ceramic-celadon' } });
  h.on('v:books-row', 290, 2300, 750, 90);
  h.against('v:art-warm', { x: 0, y: 1500 }, lc, { elev: 1250, w: 800, h: 1000 });
  h.against('v:art-round', { x: 0, y: 2450 }, lc, { elev: 1450, w: 600, h: 600 });
  h.against('v:sofa-velvet', { x: xL, y: 1750 }, lc, { materials: { cushion: 'fabric-velvet-emerald', accent: 'fabric-velvet-mustard' } });
  h.put('v:rug-persian', 1850, 1750, 90, { w: 2500, d: 1800 });
  h.put('v:coffee-round', 1800, 1750, 0, { materials: { top: 'timber-walnut' } });
  h.on('v:books-stack', 1700, 1700, 360, 15);
  h.on('v:vase-bottle', 1950, 1850, 360, 0, { materials: { pot: 'ceramic-terracotta' } });
  h.put('v:armchair-sling', 1150, 2850, 205, { materials: { cushion: 'leather-cognac' } });
  h.put('v:lamp-floor-drum', xL - 400, 420, 0);
  h.put('v:plant-rubber', 450, 480, 0, { materials: { pot: 'ceramic-terracotta' } });
  h.put('v:fan-walnut', 1800, 1750, 0);
  h.against('v:art-botanical', { x: xL, y: 1400 }, lc, { elev: 1250 });
  h.against('v:art-line', { x: xL, y: 2050 }, lc, { elev: 1250 });
  h.against('aircon', { x: xL, y: 2750 }, lc, { elev: 2100 });
  h.curtain(f.win.living, 'day-night', DRAPES.material, { sheerMaterialId: DRAPES.sheer, open: 0.85 });
  const liv = h.downlights({ x0: 0, y0: 0, x1: xL, y1: yB }, 2, 1, { cct: 2700, dimmer: 0.4, lumens: 500 }, 700);

  // ---- Dining: a small round table, wishbone chairs, a brass dome.
  const dc = { x: 1550, y: (yB + f.hs.y0) / 2 + 30 };
  h.put('v:dining-small', dc.x, dc.y, 0, { materials: { top: 'timber-walnut', frame: 'timber-walnut' } });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    h.put('v:chair-wishbone', dc.x + Math.cos(a) * 740, dc.y + Math.sin(a) * 740, (a * 180) / Math.PI + 90);
  }
  h.put('v:pendant-dome', dc.x, dc.y, 0, { w: 480, d: 480 });
  h.on('v:vase-eucalyptus', dc.x, dc.y, 750, 0, { materials: { pot: 'ceramic-celadon' } });
  h.against('shoe-cabinet', { x: xL, y: yE - 420 }, lc, { w: 650, materials: { front: 'laminate-walnut', top: 'laminate-walnut', handle: 'metal-brass' }, params: { handle: 'knob' } });
  h.against('v:mirror-round', { x: f.hs.x1, y: f.hs.y0 + 480 }, { x: xL, y: yE - 900 }, { w: 650, h: 650, materials: { frame: 'metal-brass' } });
  h.put('v:rug-runner', (f.hs.x1 + xL) / 2 + 60, yE - 950, 90, { w: 1400, d: 650, materials: { rug: 'rug-persian-indigo' } });
  const entry = [h.light((f.hs.x1 + xL) / 2, yE - 900, 'downlight', { cct: 2700, dimmer: 0.5 })];
  const corr = h.downlights(f.corridor, 1, 1, { cct: 2700, dimmer: 0.45, lumens: 500 });
  h.point('switch-3g', f.hs.x1, yE - 350, { x: xL, y: yE - 900 }, { controls: [...liv, ...entry, ...corr], label: 'Living, dining, corridor' });
  h.point('socket-13a-twin', 0, 900, lc, { elevation: 300 });
  h.point('socket-13a-twin', xL, 3000, lc, { elevation: 300 });
  h.point('aircon', xL, 2300, lc);

  // ---- Kitchen (with the washer: this flat has no service yard) and bathrooms.
  fitKitchen(h, f.kitchen, STYLE, { washer: true });
  fitBath(h, f.bathC, STYLE, 'left', { mirror: 'round', heater: true });
  fitBath(h, f.bathM, STYLE, 'top-left', { mirror: 'round' });

  // ---- Bedrooms.
  fitMaster(h, f, STYLE, {
    bed: 'v:bed-timber', bedPiece: { materials: { frame: 'timber-walnut', accent: 'fabric-velvet-mustard' } },
    night: 'v:nightstand-walnut', lamp: 'v:lamp-table-gourd', lampPiece: { w: 280, d: 280, h: 480 },
    art: 'v:art-warm', artPiece: { w: 800, h: 1000 }, rug: 'v:rug-persian', plant: 'v:plant-palm', plantPiece: { materials: { pot: 'ceramic-terracotta' } },
    curtain: DRAPES, accent: 'paint-mustard',
  });
  fitBedroom(h, f, 0, STYLE, {
    bed: 'v:bed-slat', bedPiece: { materials: { frame: 'timber-walnut', accent: 'fabric-velvet-rust' } }, night: 'v:side-round', lamp: 'v:lamp-table-mushroom',
    art: 'v:art-round', rug: 'v:rug-berber', rugPiece: { w: 2000, d: 1500 }, plant: 'v:plant-snake', plantPiece: { materials: { pot: 'ceramic-terracotta' } },
    curtain: DRAPES, accent: 'paint-olive',
  });
  return h;
}

export const VINTAGE_CAMERA = { position: [3.2, 1.35, 4.9] as [number, number, number], target: [0.7, 0.95, 1.2] as [number, number, number], fov: 62, ortho: false };
