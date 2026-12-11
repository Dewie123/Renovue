// A sample 2-bedroom-style flat used for first launch and as the golden test scene.
import type { Ceiling, ElectricalKind, ElectricalPoint, Light, Opening, Project, Room, Wall, WallFeature, WindowTreatment } from './types';
import { DEFAULT_MATERIALS, ELECTRICAL_PRESETS, LIGHT_PRESETS, OPENING_DEFAULTS, SG, SKIRTING_DEFAULT, WALL_PRESETS } from './presets';

const L1 = 'level-1';

function walls(): Record<string, Wall> {
  const out: Record<string, Wall> = {};
  const add = (id: string, ax: number, ay: number, bx: number, by: number, type: 'rc' | 'lightweight') => {
    out[id] = {
      id, levelId: L1, a: { x: ax, y: ay }, b: { x: bx, y: by },
      thickness: type === 'rc' ? 200 : WALL_PRESETS.lightweight.thickness,
      height: SG.ceilingHeight, type, phase: 'existing', noHack: type === 'rc',
    };
  };
  // Outer RC shell (centrelines), split at every T-junction.
  add('w-top-l', 0, 0, 5000, 0, 'rc');
  add('w-top-r', 5000, 0, 9000, 0, 'rc');
  add('w-right-t', 9000, 0, 9000, 3800, 'rc');
  add('w-right-b', 9000, 3800, 9000, 7000, 'rc');
  add('w-bot-r', 9000, 7000, 7000, 7000, 'rc');
  add('w-bot-m', 7000, 7000, 5000, 7000, 'rc');
  add('w-bot-l', 5000, 7000, 0, 7000, 'rc');
  add('w-left', 0, 7000, 0, 0, 'rc');
  // Internal lightweight partitions.
  add('w-mid-t', 5000, 0, 5000, 3800, 'lightweight');
  add('w-mid-b', 5000, 3800, 5000, 7000, 'lightweight');
  add('w-cross-l', 5000, 3800, 7000, 3800, 'lightweight');
  add('w-cross-r', 7000, 3800, 9000, 3800, 'lightweight');
  add('w-bath', 7000, 3800, 7000, 7000, 'lightweight');
  return out;
}

function openings(): Record<string, Opening> {
  const list: Opening[] = [
    { id: 'o-main', wallId: 'w-left', kind: 'door', style: 'main', offset: 1500, width: 900, height: 2100, sill: 0, flipX: false, flipY: false, glassTransmittance: 0, ...OPENING_DEFAULTS },
    { id: 'o-bed', wallId: 'w-mid-t', kind: 'door', style: 'swing', offset: 3000, width: 800, height: 2100, sill: 0, flipX: false, flipY: true, glassTransmittance: 0, ...OPENING_DEFAULTS },
    { id: 'o-kitchen', wallId: 'w-mid-b', kind: 'opening', style: 'opening', offset: 1600, width: 1200, height: 2100, sill: 0, flipX: false, flipY: false, glassTransmittance: 0, ...OPENING_DEFAULTS },
    { id: 'o-bath', wallId: 'w-cross-r', kind: 'door', style: 'swing', offset: 1000, width: 750, height: 2100, sill: 0, flipX: false, flipY: false, glassTransmittance: 0, ...OPENING_DEFAULTS },
    { id: 'o-win-living', wallId: 'w-top-l', kind: 'window', style: 'sliding', offset: 2500, width: 2400, height: 2000, sill: 300, flipX: false, flipY: false, glassTransmittance: 0.7, ...OPENING_DEFAULTS },
    { id: 'o-win-bed', wallId: 'w-top-r', kind: 'window', style: 'casement', offset: 2000, width: 1500, height: 1200, sill: 900, flipX: false, flipY: false, glassTransmittance: 0.7, ...OPENING_DEFAULTS },
    { id: 'o-win-kitchen', wallId: 'w-bot-m', kind: 'window', style: 'casement', offset: 1000, width: 1200, height: 1000, sill: 1050, flipX: false, flipY: false, glassTransmittance: 0.7, ...OPENING_DEFAULTS },
    { id: 'o-win-bath', wallId: 'w-right-b', kind: 'window', style: 'tophung', offset: 1600, width: 600, height: 600, sill: 1500, flipX: false, flipY: false, glassTransmittance: 0.72, ...OPENING_DEFAULTS, glass: 'frosted' },
  ];
  return Object.fromEntries(list.map((o) => [o.id, o]));
}

function rooms(): Record<string, Room> {
  const list: Room[] = [
    { id: 'r-living', levelId: L1, name: 'Living / Dining', seed: { x: 2500, y: 3500 }, ceilingHeight: SG.ceilingHeight, floorOffset: 0, skirting: { ...SKIRTING_DEFAULT } },
    { id: 'r-bed', levelId: L1, name: 'Bedroom', seed: { x: 7000, y: 1900 }, ceilingHeight: SG.ceilingHeight, floorOffset: 0, skirting: { ...SKIRTING_DEFAULT } },
    { id: 'r-kitchen', levelId: L1, name: 'Kitchen', seed: { x: 6000, y: 5400 }, ceilingHeight: SG.ceilingHeight, floorOffset: 0, skirting: { ...SKIRTING_DEFAULT } },
    { id: 'r-bath', levelId: L1, name: 'Bathroom', seed: { x: 8000, y: 5400 }, ceilingHeight: SG.ceilingHeight, floorOffset: -30, skirting: { ...SKIRTING_DEFAULT, height: 0 } },
  ];
  return Object.fromEntries(list.map((r) => [r.id, r]));
}

function lights(): Record<string, Light> {
  const dl = LIGHT_PRESETS.downlight;
  const mk = (id: string, x: number, y: number, kind: Light['kind'] = 'downlight'): Light => {
    const p = LIGHT_PRESETS[kind];
    return {
      id, levelId: L1, name: '', kind, position: { x, y }, lumens: p.lumens, cct: kind === 'ceiling' ? 4000 : dl.cct,
      cri: 90, beamAngle: p.beamAngle, dimmer: 1, on: true, size: p.size,
    };
  };
  const list = [
    mk('l-liv-1', 1250, 1750), mk('l-liv-2', 3750, 1750), mk('l-liv-3', 1250, 5250), mk('l-liv-4', 3750, 5250),
    mk('l-bed-1', 7000, 1900, 'ceiling'),
    mk('l-kit-1', 6000, 4800), mk('l-kit-2', 6000, 6200),
    mk('l-bath-1', 8000, 5400),
  ];
  return Object.fromEntries(list.map((l) => [l.id, l]));
}

function electrical(): Record<string, ElectricalPoint> {
  const mk = (
    id: string, kind: ElectricalKind, wallId: string, offset: number, side: 'L' | 'R', elevation?: number, controls: string[] = [], label = '',
  ): ElectricalPoint => ({
    id, levelId: L1, kind, wallId, offset, side, elevation: elevation ?? ELECTRICAL_PRESETS[kind].elevation, controls, label,
  });
  const list = [
    // Living / dining
    mk('e-liv-sw', 'switch-2g', 'w-left', 2150, 'L', undefined, ['l-liv-1', 'l-liv-2', 'l-liv-3', 'l-liv-4'], 'Living lights'),
    mk('e-liv-s1', 'socket-13a-twin', 'w-left', 4200, 'L'),
    mk('e-liv-tv', 'tv', 'w-mid-t', 1500, 'L', 1100, [], 'TV'),
    mk('e-liv-tvs', 'socket-13a-twin', 'w-mid-t', 1500, 'L', 1250),
    mk('e-liv-data', 'data', 'w-mid-t', 1500, 'L', 300),
    mk('e-liv-ac', 'aircon', 'w-top-l', 4500, 'L'),
    mk('e-liv-s2', 'socket-usb', 'w-bot-l', 1500, 'L'),
    // Bedroom
    mk('e-bed-sw', 'switch-1g', 'w-mid-t', 2420, 'R', undefined, ['l-bed-1'], 'Bedroom light'),
    mk('e-bed-s1', 'socket-usb', 'w-right-t', 900, 'L', 600, [], 'Bedside'),
    mk('e-bed-s2', 'socket-usb', 'w-right-t', 2900, 'L', 600, [], 'Bedside'),
    mk('e-bed-ac', 'aircon', 'w-top-r', 3400, 'L'),
    // Kitchen
    mk('e-kit-sw', 'switch-1g', 'w-mid-b', 2350, 'R', undefined, ['l-kit-1', 'l-kit-2'], 'Kitchen lights'),
    mk('e-kit-s1', 'socket-13a-twin', 'w-bath', 1300, 'L', 1100, [], 'Counter'),
    mk('e-kit-s2', 'socket-13a-twin', 'w-bath', 2600, 'L', 1100, [], 'Counter'),
    mk('e-kit-ck', 'cooker', 'w-bath', 1950, 'L', 300, [], 'Hob'),
    mk('e-kit-wh', 'water-heater', 'w-cross-l', 1700, 'L', undefined, [], 'Bath water heater'),
    // Bathroom (switch outside, in the bedroom)
    mk('e-bath-sw', 'switch-1g', 'w-cross-r', 1550, 'R', undefined, ['l-bath-1'], 'Bathroom light'),
  ];
  return Object.fromEntries(list.map((e) => [e.id, e]));
}

function ceilings(): Record<string, Ceiling> {
  const base = { band: 600, walls: [] as string[], cove: true, coveLip: 120, coveLumensPerM: 800, coveCct: 3000, coveOn: true, materialId: 'paint-ceiling' };
  const list: Ceiling[] = [
    // Living: perimeter false ceiling at 2.4 m with a cove LED washing the 2.6 m slab.
    { ...base, id: 'c-living', roomId: 'r-living', kind: 'perimeter', height: 2400 },
    // Bedroom: L-box along the window wall (curtain pelmet / aircon trunking), no cove.
    { ...base, id: 'c-bed', roomId: 'r-bed', kind: 'lbox', height: 2350, band: 450, walls: ['w-top-r'], cove: false },
  ];
  return Object.fromEntries(list.map((c) => [c.id, c]));
}

function features(): Record<string, WallFeature> {
  const base = { depth: 12, module: 40, gap: 20, panelsX: 3, panelsY: 1, ledLumensPerM: 0, ledCct: 3000, label: '' };
  const list: WallFeature[] = [
    // TV feature wall: oak fluted panel full height, with a backlit LED at the top.
    { ...base, id: 'f-tv', wallId: 'w-mid-t', side: 'L', kind: 'fluted', start: 300, end: 2700, bottom: 0, top: 2400, depth: 12, module: 30, materialId: 'fluted-oak', label: 'TV feature wall', ledLumensPerM: 400 },
    // Kitchen splashback between counter and wall cabinets.
    { ...base, id: 'f-splash', wallId: 'w-bath', side: 'L', kind: 'finish', start: 600, end: 3100, bottom: 900, top: 1500, depth: 10, materialId: 'tile-subway-white', label: 'Splashback' },
    // Bedroom headboard wall: walnut slats on black felt.
    { ...base, id: 'f-bed', wallId: 'w-right-t', side: 'L', kind: 'slats', start: 900, end: 2900, bottom: 0, top: 2350, depth: 20, module: 40, gap: 15, materialId: 'slat-walnut', backMaterialId: 'felt-black', label: 'Headboard slats' },
  ];
  return Object.fromEntries(list.map((f) => [f.id, f]));
}

function treatments(): Record<string, WindowTreatment> {
  const base = { mount: 'ceiling' as const, drop: 'floor' as const, overlap: 150, open: 0.7, tilt: 20, sheerMaterialId: 'fabric-sheer-white', side: 'auto' as const };
  const list: WindowTreatment[] = [
    { ...base, id: 't-living', openingId: 'o-win-living', kind: 'day-night', materialId: 'fabric-dimout-linen', open: 0.75 },
    { ...base, id: 't-bed', openingId: 'o-win-bed', kind: 'curtain', materialId: 'fabric-blackout-grey', open: 0.8 },
    { ...base, id: 't-kitchen', openingId: 'o-win-kitchen', kind: 'roller', mount: 'recess', materialId: 'blind-roller-white', open: 0.35 },
    { ...base, id: 't-bath', openingId: 'o-win-bath', kind: 'venetian', mount: 'recess', materialId: 'blind-venetian-white', open: 0, tilt: 35 },
  ];
  return Object.fromEntries(list.map((t) => [t.id, t]));
}

export function sampleProject(): Project {
  return {
    schema: 1,
    name: 'Sample flat',
    units: 'mm',
    levels: [{ id: L1, name: 'Level 1', elevation: 0, defaultHeight: SG.ceilingHeight }],
    walls: walls(),
    openings: openings(),
    rooms: rooms(),
    materials: Object.fromEntries(DEFAULT_MATERIALS.map((m) => [m.id, m])),
    lights: lights(),
    electrical: electrical(),
    objects: {},
    ceilings: ceilings(),
    features: features(),
    treatments: treatments(),
    schemes: [
      {
        id: 'scheme-a', name: 'Scheme A',
        surfaces: {
          'room:r-living:floor': 'spc-oak-natural',
          'room:r-bed:floor': 'spc-oak-natural',
          'room:r-kitchen:floor': 'tile-porcelain-grey-600',
          'room:r-bath:floor': 'tile-porcelain-grey-600',
        },
      },
    ],
    activeSchemeId: 'scheme-a',
    environment: {
      daylight: { enabled: true, hour: 19.5, northAngle: 0, sky: 'sunny' },
      exposureMode: 'auto', ev100: 6, toneMapping: 'neutral', whiteBalance: 'auto', realtimeBounce: 1,
    },
    views: [],
  };
}

export function emptyProject(): Project {
  const p = sampleProject();
  return {
    ...p, name: 'Untitled home', walls: {}, openings: {}, rooms: {}, lights: {},
    schemes: [{ id: 'scheme-a', name: 'Scheme A', surfaces: {} }],
  };
}
