// Contemporary Luxury, in a 5-room HDB flat (about 107 m²): polished, dramatic, evening.
// Honey onyx lit from behind, marble underfoot, walnut and black lacquer, brass, velvet in taupe
// and navy; cove light round the ceiling and the lamps doing the work after dusk.
// Brief: reference/themes.md, section 2.
import { Home } from './kit';
import { drawFlat, fitBath, fitKitchen, fitYard, type FlatSpec, type Style } from './flat';
import { fitBedroom, fitMaster, fitStudy } from './rooms';

export const LUXURY_FLAT: FlatSpec = {
  livW: 4500, beds: [3000, 3000], masterW: 3300, bedD: 3500, corrD: 1200, bandD: 3500, bathD: 2400,
  kitchenW: 3400, yardW: 1700, bathW: 2100, hsW: 2000, hsD: 2100,
};

const STYLE: Style = {
  floor: 'tile-marble-600x1200', bedFloor: 'timber-walnut', kitchenFloor: 'tile-marble-600x1200', wetFloor: 'sintered-stone-grey', wetWall: 'stone-marble-white',
  wall: 'paint-greige', skirting: { materialId: 'skirting-black', height: 80 }, door: 'laminate-walnut',
  kitchen: { front: 'laminate-charcoal', upper: 'laminate-black-gloss', top: 'quartz-calacatta', splash: 'quartz-calacatta', handle: 'metal-brass', pull: 'edge' },
  wardrobe: { front: 'laminate-walnut', handle: 'metal-brass', pull: 'edge', doors: 'sliding' },
  vanity: { front: 'laminate-charcoal', top: 'stone-marble-nero', tap: 'metal-brass', basin: 'undermount' },
  cct: 3000, dim: 0.6,
};

const DRAPES = { kind: 'day-night' as const, material: 'fabric-blackout-grey', sheer: 'fabric-sheer-white', open: 0.6 };

export function contemporaryLuxury(): Home {
  // Just after sunset: the sky is deep blue and the home is lit from inside.
  const h = new Home('Contemporary Luxury', { hour: 19.3, weather: 'partly', northAngle: 0 });
  const f = drawFlat(h, LUXURY_FLAT, STYLE);
  const { xL, yB, yE } = f;
  const lc = { x: xL / 2, y: 1900 };

  // ---- Living: backlit onyx behind the television, a chaise sofa in taupe velvet, silk rug.
  h.feature({ x: 0, y: 300 }, { x: 0, y: 3350 }, lc, { kind: 'panelled', materialId: 'stone-onyx-honey', panelsX: 3, panelsY: 1, top: 2400, depth: 30, ledLumensPerM: 1100, ledCct: 2700, label: 'Backlit onyx wall' });
  h.against('v:sideboard-float', { x: 0, y: 1850 }, lc, { w: 2400, off: 30, materials: { carcass: 'laminate-black-gloss', front: 'laminate-black-gloss', top: 'stone-marble-nero' } });
  h.against('v:tv-65', { x: 0, y: 1850 }, lc, { off: 30 });
  h.on('v:sculpture-ring', 280, 950, 770, 90);
  h.on('v:vase-bottle', 280, 2750, 770, 0, { materials: { pot: 'ceramic-black' } });
  h.against('v:sofa-chaise', { x: xL, y: 1850 }, lc, { materials: { cushion: 'fabric-velvet-taupe', accent: 'fabric-velvet-navy' } });
  h.put('v:rug-silk-grey', 2150, 1850, 90, { w: 3000, d: 2100 });
  h.put('v:coffee-marble', 1950, 1850, 0, { w: 1000, d: 1000 });
  h.on('v:tray', 1950, 1850, 380, 20);
  h.put('v:armchair-club', 1500, 3250, 195, { materials: { cushion: 'fabric-velvet-navy' } });
  h.put('v:side-brass', 2250, 3350, 0);
  h.on('v:lamp-table-brass', 2250, 3350, 550, 0);
  h.put('v:lamp-floor-torchiere', xL - 330, 330, 0);
  h.put('v:plant-fiddle', 520, 3900, 0, { materials: { pot: 'ceramic-black' } });
  h.against('v:art-gold', { x: xL, y: 1500 }, lc, { w: 1100, h: 1100, elev: 1150 });
  h.against('aircon', { x: xL, y: 2900 }, lc, { elev: 2050 });
  h.curtain(f.win.living, 'day-night', DRAPES.material, { sheerMaterialId: DRAPES.sheer, open: 0.6 });
  h.ceiling('r-living', { kind: 'perimeter', height: 2400, band: 450, cove: true, coveCct: 3000, coveLumensPerM: 900 });
  const liv = h.downlights({ x0: 0, y0: 0, x1: xL, y1: yB }, 2, 2, { cct: 3000, dimmer: 0.5, lumens: 600 }, 1000);

  // ---- Dining: an oval marble table for six under a brass linear light; a lit display wall.
  const dc = { x: 2150, y: (yB + f.hs.y0) / 2 + 60 };
  h.put('v:dining-marble', dc.x, dc.y, 0, { w: 2100 });
  for (const dx of [-650, 0, 650]) {
    h.put('v:chair-arm', dc.x + dx, dc.y - 760, 0, { materials: { cushion: 'fabric-velvet-taupe' } });
    h.put('v:chair-arm', dc.x + dx, dc.y + 760, 180, { materials: { cushion: 'fabric-velvet-taupe' } });
  }
  h.put('v:pendant-linear', dc.x, dc.y, 0);
  h.on('v:vase-flowers', dc.x - 250, dc.y, 750, 0, { materials: { pot: 'ceramic-black' } });
  h.on('v:candles', dc.x + 350, dc.y, 750, 0);
  h.against('v:bookshelf-lit', { x: 0, y: dc.y }, lc, { w: 1800, materials: { carcass: 'laminate-walnut' } });
  // Entrance.
  h.against('shoe-cabinet', { x: xL, y: yE - 450 }, lc, { w: 700, materials: { front: 'laminate-walnut', top: 'stone-marble-nero', handle: 'metal-brass' }, params: { handle: 'edge' } });
  h.against('v:mirror-pill', { x: f.hs.x1, y: f.hs.y0 + 520 }, { x: xL, y: yE - 900 }, { materials: { frame: 'metal-brass' } });
  const entry = [h.light((f.hs.x1 + xL) / 2, yE - 950, 'downlight', { cct: 3000, dimmer: 0.6 }), h.light(dc.x + 1500, dc.y + 500, 'downlight', { cct: 3000, dimmer: 0.5 })];
  const corr = h.downlights(f.corridor, 3, 1, { cct: 3000, dimmer: 0.5, lumens: 500 }, 1000);
  h.point('switch-3g', f.hs.x1, yE - 350, { x: xL, y: yE - 900 }, { controls: [...liv, ...entry, ...corr], label: 'Living, dining, corridor' });
  h.point('socket-13a-twin', 0, 1300, lc, { elevation: 300, label: 'Television' });
  h.point('socket-13a-twin', xL, 3250, lc, { elevation: 300 });
  h.point('aircon', xL, 3300, lc);

  // ---- Kitchen, yard, bathrooms.
  fitKitchen(h, f.kitchen, STYLE, { ledWall: true });
  if (f.yard) fitYard(h, f.yard, STYLE);
  fitBath(h, f.bathC, STYLE, 'top-left', { mirror: 'cabinet' });
  fitBath(h, f.bathM, STYLE, 'top-left', { mirror: 'pill' });

  // ---- Bedrooms.
  fitMaster(h, f, STYLE, {
    bed: 'v:bed-king', bedPiece: { materials: { cushion: 'fabric-velvet-taupe', accent: 'fabric-velvet-navy' } },
    night: 'v:nightstand-walnut', pendant: 'v:pendant-globe', pendantPiece: { elev: 1250, params: { style: 'globe', lumens: 500, cct: 2700 } },
    headboard: { kind: 'panelled', materialId: 'fabric-velvet-taupe', panelsX: 6, panelsY: 1, depth: 40, led: 600 },
    rug: 'v:rug-silk-grey', rugPiece: { w: 2600, d: 1800 }, plant: 'v:plant-snake', plantPiece: { materials: { pot: 'ceramic-black' } }, curtain: DRAPES, cove: true,
  });
  fitBedroom(h, f, 1, STYLE, {
    bed: 'v:bed-queen', bedPiece: { materials: { cushion: 'fabric-velvet-navy', accent: 'fabric-velvet-taupe' } }, night: 'v:side-brass', lamp: 'v:lamp-table-brass',
    art: 'v:art-cool', rug: 'v:rug-ivory', rugPiece: { w: 2000, d: 1500 }, plant: 'v:plant-rubber', plantPiece: { materials: { pot: 'ceramic-black' } }, curtain: DRAPES, accent: 'paint-charcoal',
  });
  fitStudy(h, f, 0, STYLE, {
    desk: { materials: { top: 'laminate-walnut', front: 'laminate-walnut', handle: 'metal-brass' } }, chair: 'v:chair-upholstered', chairPiece: { materials: { cushion: 'leather-black' } },
    shelf: 'v:bookshelf-lit', shelfPiece: { w: 1500, materials: { carcass: 'laminate-walnut' } }, seat: 'v:armchair-club', seatPiece: { materials: { cushion: 'leather-cognac' } },
    lamp: 'v:lamp-floor-reading', deskLamp: 'v:lamp-table-brass', rug: 'v:rug-persian-blue', rugPiece: { w: 2100, d: 1500 }, art: 'v:art-gold', artPiece: { w: 800, h: 800 },
    plant: 'v:plant-fiddle', plantPiece: { materials: { pot: 'ceramic-black' } }, curtain: DRAPES, accent: 'paint-navy',
  });
  return h;
}

export const LUXURY_CAMERA = { position: [3.7, 1.35, 6.3] as [number, number, number], target: [1.0, 1.0, 1.6] as [number, number, number], fov: 60, ortho: false };
