// Singapore defaults. Every value is an editable preset; `source` records where it came from.
import type { ElectricalKind, LightKind, Material, WallType } from './types';

export const SG = {
  ceilingHeight: 2600, // newer HDB; older flats 2400-2500 (Qanvast / PropertyGuru)
  minFalseCeilingClearance: 2400, // HDB renovation guideline
  eyeHeight: 1600,
} as const;

export const WALL_PRESETS: Record<WallType, { label: string; thickness: number; noHack: boolean }> = {
  rc: { label: 'RC wall (structural)', thickness: 150, noHack: true },
  lightweight: { label: 'Precast lightweight partition', thickness: 90, noHack: false },
  drywall: { label: 'Drywall / dry partition', thickness: 100, noHack: false },
  brick: { label: 'Brick wall', thickness: 115, noHack: false },
  glass: { label: 'Glass partition', thickness: 12, noHack: false },
  custom: { label: 'Custom', thickness: 100, noHack: false },
};

export const DOOR_PRESETS = [
  { label: 'Main door 900 × 2100', width: 900, height: 2100, style: 'main' },
  { label: 'Bedroom door 800 × 2100', width: 800, height: 2100, style: 'swing' },
  { label: 'Bathroom door 750 × 2100', width: 750, height: 2100, style: 'swing' },
  { label: 'Sliding door 1600 × 2100', width: 1600, height: 2100, style: 'sliding' },
  { label: 'Bi-fold 1800 × 2100', width: 1800, height: 2100, style: 'bifold' },
] as const;

export const WINDOW_PRESETS = [
  { label: 'Casement 1200 × 1200, sill 900', width: 1200, height: 1200, sill: 900, style: 'casement' },
  { label: 'Full-height 1800 × 2000, sill 300', width: 1800, height: 2000, sill: 300, style: 'sliding' },
  { label: 'Bathroom top-hung 600 × 600, sill 1500', width: 600, height: 600, sill: 1500, style: 'tophung' },
  { label: 'Kitchen 1500 × 1000, sill 1050', width: 1500, height: 1000, sill: 1050, style: 'casement' },
] as const;

/** Electrical point defaults (common Singapore practice, AFFL). Confirm with your LEW. */
export const ELECTRICAL_PRESETS: Record<ElectricalKind, { label: string; elevation: number; symbol: string; source: string }> = {
  'socket-13a': { label: '13A socket (BS 1363)', elevation: 300, symbol: 'S', source: 'common practice' },
  'socket-13a-twin': { label: 'Twin 13A socket', elevation: 300, symbol: 'S2', source: 'common practice' },
  'socket-usb': { label: '13A socket + USB', elevation: 300, symbol: 'SU', source: 'common practice' },
  'socket-15a': { label: '15A socket', elevation: 300, symbol: 'S15', source: 'older HDB flats' },
  'switch-1g': { label: '1-gang switch', elevation: 1350, symbol: '1G', source: 'common practice' },
  'switch-2g': { label: '2-gang switch', elevation: 1350, symbol: '2G', source: 'common practice' },
  'switch-3g': { label: '3-gang switch', elevation: 1350, symbol: '3G', source: 'common practice' },
  'isolator-20a': { label: '20A DP isolator', elevation: 1500, symbol: 'ISO', source: 'common practice' },
  'water-heater': { label: 'Water heater switch 20A', elevation: 1450, symbol: 'WH', source: 'outside bathroom, common practice' },
  cooker: { label: 'Cooker / hob point', elevation: 300, symbol: 'CK', source: 'under counter' },
  aircon: { label: 'Aircon isolator', elevation: 2300, symbol: 'AC', source: 'near fan coil' },
  data: { label: 'Data point (RJ45)', elevation: 300, symbol: 'D', source: 'common practice' },
  tv: { label: 'TV point', elevation: 300, symbol: 'TV', source: 'common practice; ~1100 behind wall-mounted TV' },
  doorbell: { label: 'Doorbell', elevation: 1500, symbol: 'DB', source: 'common practice' },
  smoke: { label: 'Smoke detector', elevation: 2600, symbol: 'SD', source: 'ceiling' },
  thermostat: { label: 'Thermostat / controller', elevation: 1350, symbol: 'T', source: 'common practice' },
};

export const LIGHT_PRESETS: Record<LightKind, { label: string; lumens: number; cct: number; beamAngle: number; size: number }> = {
  downlight: { label: 'LED downlight 9 W', lumens: 800, cct: 3000, beamAngle: 90, size: 90 },
  spot: { label: 'Recessed spotlight 7 W', lumens: 550, cct: 3000, beamAngle: 36, size: 75 },
  pendant: { label: 'Pendant', lumens: 900, cct: 2700, beamAngle: 120, size: 300 },
  ceiling: { label: 'Ceiling light 24 W', lumens: 2400, cct: 4000, beamAngle: 160, size: 400 },
  wall: { label: 'Wall light', lumens: 400, cct: 3000, beamAngle: 120, size: 150 },
  strip: { label: 'LED strip 10 W/m', lumens: 900, cct: 3000, beamAngle: 120, size: 10 },
  track: { label: 'Track spot 10 W', lumens: 850, cct: 3000, beamAngle: 24, size: 70 },
  lamp: { label: 'Table / floor lamp', lumens: 600, cct: 2700, beamAngle: 300, size: 300 },
};

export const TILE_SIZES = [
  [300, 300], [300, 600], [600, 600], [600, 1200], [800, 800], [750, 1500],
] as const;

type MatSeed = Partial<Material> & Pick<Material, 'id' | 'name' | 'category' | 'color' | 'roughness'>;

const mat = (m: MatSeed): Material => ({
  metalness: 0, clearcoat: 0, openness: 0, sizeW: 1000, sizeH: 1000, pattern: 'none', groutWidth: 2,
  groutColor: '#bdb8ae', variation: 0.04, rotation: 0, ...m,
});

/**
 * Library 2: finishes for loose furniture, lamps, decor and plants. The names choose the surface
 * detail drawn for each (render/procedural.ts): bouclé, velvet, leather, jute, cane, rugs, washi…
 */
const LIBRARY_2: Material[] = [
  // Upholstery
  mat({ id: 'fabric-boucle-cream', name: 'Bouclé – cream', category: 'fabric', color: '#e8e1d2', roughness: 1 }),
  mat({ id: 'fabric-boucle-oat', name: 'Bouclé – oat', category: 'fabric', color: '#cfc2aa', roughness: 1 }),
  mat({ id: 'fabric-linen-flax', name: 'Linen – flax', category: 'fabric', color: '#c9bba1', roughness: 0.95 }),
  mat({ id: 'fabric-linen-white', name: 'Linen – off white', category: 'fabric', color: '#ebe7dc', roughness: 0.95 }),
  mat({ id: 'fabric-linen-charcoal', name: 'Linen – charcoal', category: 'fabric', color: '#4b4a48', roughness: 0.95 }),
  mat({ id: 'fabric-linen-sage', name: 'Linen – sage', category: 'fabric', color: '#a2aa92', roughness: 0.95 }),
  mat({ id: 'fabric-linen-terracotta', name: 'Linen – terracotta', category: 'fabric', color: '#b4694b', roughness: 0.95 }),
  mat({ id: 'fabric-linen-indigo', name: 'Linen – indigo', category: 'fabric', color: '#34425e', roughness: 0.95 }),
  mat({ id: 'fabric-cotton-white', name: 'Cotton – washed white', category: 'fabric', color: '#f0eee8', roughness: 0.95 }),
  mat({ id: 'fabric-velvet-emerald', name: 'Velvet – emerald', category: 'fabric', color: '#1f5646', roughness: 0.85 }),
  mat({ id: 'fabric-velvet-mustard', name: 'Velvet – mustard', category: 'fabric', color: '#b58528', roughness: 0.85 }),
  mat({ id: 'fabric-velvet-taupe', name: 'Velvet – taupe', category: 'fabric', color: '#8b7a6a', roughness: 0.85 }),
  mat({ id: 'fabric-velvet-rust', name: 'Velvet – rust', category: 'fabric', color: '#964b2c', roughness: 0.85 }),
  mat({ id: 'fabric-velvet-navy', name: 'Velvet – navy', category: 'fabric', color: '#25304a', roughness: 0.85 }),
  mat({ id: 'leather-cognac', name: 'Leather – cognac', category: 'fabric', color: '#8c5330', roughness: 0.5 }),
  mat({ id: 'leather-black', name: 'Leather – black', category: 'fabric', color: '#1c1b1a', roughness: 0.42 }),
  mat({ id: 'leather-cream', name: 'Leather – cream', category: 'fabric', color: '#d9cdb8', roughness: 0.5 }),
  // Rugs and woven
  mat({ id: 'fabric-jute', name: 'Jute – natural', category: 'fabric', color: '#b59b70', roughness: 1 }),
  mat({ id: 'fabric-tatami', name: 'Tatami – rush straw', category: 'fabric', color: '#bcb482', roughness: 0.9 }),
  mat({ id: 'rug-wool-ivory', name: 'Rug – wool, ivory', category: 'fabric', color: '#e5ded0', roughness: 1 }),
  mat({ id: 'rug-wool-charcoal', name: 'Rug – wool, charcoal', category: 'fabric', color: '#4a4947', roughness: 1 }),
  mat({ id: 'rug-persian-red', name: 'Rug – Persian, madder red', category: 'fabric', color: '#8a3027', roughness: 1 }),
  mat({ id: 'rug-persian-indigo', name: 'Rug – Persian, indigo', category: 'fabric', color: '#2f3f5e', roughness: 1 }),
  mat({ id: 'rug-berber', name: 'Rug – Berber diamonds', category: 'fabric', color: '#e6dfd1', roughness: 1 }),
  mat({ id: 'rug-ribbed-sand', name: 'Rug – ribbed wool, sand', category: 'fabric', color: '#ccba9d', roughness: 1 }),
  mat({ id: 'rug-silk-grey', name: 'Rug – silk look, silver grey', category: 'fabric', color: '#aaa8a4', roughness: 0.7 }),
  mat({ id: 'rattan-cane', name: 'Rattan cane webbing', category: 'timber', color: '#c8a56e', roughness: 0.6 }),
  // Solid timber
  mat({ id: 'timber-oak-natural', name: 'Solid oak – natural oil', category: 'timber', color: '#c09d70', roughness: 0.68 }),
  mat({ id: 'timber-walnut', name: 'Solid walnut – oiled', category: 'timber', color: '#5c3f2e', roughness: 0.68 }),
  mat({ id: 'timber-ash', name: 'Solid ash – pale', category: 'timber', color: '#d6c29e', roughness: 0.68 }),
  mat({ id: 'timber-teak', name: 'Solid teak – oiled', category: 'timber', color: '#98683b', roughness: 0.68 }),
  mat({ id: 'timber-black-stain', name: 'Timber – black stained oak', category: 'timber', color: '#25211e', roughness: 0.68 }),
  mat({ id: 'timber-cedar-burnt', name: 'Timber – charred cedar', category: 'timber', color: '#2b2622', roughness: 0.8 }),
  // Stone and plaster
  mat({ id: 'stone-marble-white', name: 'Marble – Carrara white', category: 'stone', color: '#edeae4', roughness: 0.12, clearcoat: 0.6 }),
  mat({ id: 'stone-marble-nero', name: 'Marble – Nero Marquina', category: 'stone', color: '#1d1d1f', roughness: 0.1, clearcoat: 0.7 }),
  mat({ id: 'stone-marble-emperador', name: 'Marble – Emperador brown', category: 'stone', color: '#5a4233', roughness: 0.12, clearcoat: 0.6 }),
  mat({ id: 'stone-marble-verde', name: 'Marble – Verde Alpi green', category: 'stone', color: '#2f4a3c', roughness: 0.12, clearcoat: 0.6 }),
  mat({ id: 'stone-onyx-honey', name: 'Onyx – honey', category: 'stone', color: '#d8a868', roughness: 0.1, clearcoat: 0.7 }),
  mat({ id: 'stone-travertine-slab', name: 'Travertine – unfilled block', category: 'stone', color: '#d6c7ad', roughness: 0.65 }),
  mat({ id: 'stone-limestone', name: 'Limestone – honed', category: 'stone', color: '#d3c8b5', roughness: 0.7 }),
  mat({ id: 'plaster-limewash-white', name: 'Limewash plaster – chalk white', category: 'paint', color: '#eae5da', lrv: 76, roughness: 0.95 }),
  mat({ id: 'plaster-limewash-sand', name: 'Limewash plaster – sand', category: 'paint', color: '#d5c6ad', lrv: 58, roughness: 0.95 }),
  mat({ id: 'plaster-venetian-taupe', name: 'Venetian plaster – taupe', category: 'paint', color: '#a3978a', lrv: 32, roughness: 0.4 }),
  mat({ id: 'paint-cream', name: 'Paint – Warm Cream', category: 'paint', color: '#ece3d0', lrv: 76, roughness: 0.92 }),
  mat({ id: 'paint-mushroom', name: 'Paint – Mushroom', category: 'paint', color: '#b8ab9b', lrv: 42, roughness: 0.9 }),
  mat({ id: 'paint-olive', name: 'Paint – Olive', category: 'paint', color: '#77785a', lrv: 18, roughness: 0.9 }),
  mat({ id: 'paint-mustard', name: 'Paint – Ochre', category: 'paint', color: '#c49a4a', lrv: 35, roughness: 0.9 }),
  mat({ id: 'paint-charcoal', name: 'Paint – Charcoal', category: 'paint', color: '#3b3b3c', lrv: 5, roughness: 0.9 }),
  // Metal, glass, paper, ceramic
  mat({ id: 'metal-bronze', name: 'Aged bronze', category: 'metal', color: '#6a5037', roughness: 0.4, metalness: 1 }),
  mat({ id: 'metal-gold', name: 'Polished gold', category: 'metal', color: '#d4af6a', roughness: 0.15, metalness: 1 }),
  mat({ id: 'glass-tinted-bronze', name: 'Glass – bronze tint', category: 'glass', color: '#9e8566', roughness: 0.02 }),
  mat({ id: 'glass-smoked', name: 'Glass – smoked grey', category: 'glass', color: '#6f7377', roughness: 0.02 }),
  mat({ id: 'glass-opal', name: 'Opal glass (lamp shades)', category: 'other', color: '#f3f0e8', roughness: 0.3, clearcoat: 0.4 }),
  mat({ id: 'paper-washi', name: 'Washi paper', category: 'other', color: '#efe7d3', roughness: 0.95 }),
  mat({ id: 'ceramic-matte-white', name: 'Ceramic – matt white', category: 'other', color: '#ebe8e1', roughness: 0.75 }),
  mat({ id: 'ceramic-sand', name: 'Ceramic – sand stoneware', category: 'other', color: '#ccb898', roughness: 0.8 }),
  mat({ id: 'ceramic-terracotta', name: 'Terracotta – unglazed', category: 'other', color: '#b3684a', roughness: 0.85 }),
  mat({ id: 'ceramic-black', name: 'Ceramic – matt black', category: 'other', color: '#232221', roughness: 0.65 }),
  mat({ id: 'ceramic-celadon', name: 'Ceramic – celadon glaze', category: 'other', color: '#a8beac', roughness: 0.2, clearcoat: 0.7 }),
  mat({ id: 'laminate-black-gloss', name: 'Lacquer – gloss black', category: 'laminate', color: '#121213', roughness: 0.1, clearcoat: 0.8 }),
  // Plants
  mat({ id: 'leaf-green', name: 'Foliage – green', category: 'other', color: '#4d7638', roughness: 0.6 }),
  mat({ id: 'leaf-olive', name: 'Foliage – silver olive', category: 'other', color: '#7b8862', roughness: 0.7 }),
  mat({ id: 'leaf-dark', name: 'Foliage – deep green', category: 'other', color: '#2d4f31', roughness: 0.45 }),
  mat({ id: 'leaf-pampas', name: 'Foliage – dried pampas', category: 'other', color: '#d8c6a2', roughness: 0.95 }),
  mat({ id: 'bark-brown', name: 'Bark / stems – brown', category: 'other', color: '#69513f', roughness: 0.9 }),
];

/** Built-in starter materials. Colours are linear-correct sRGB; paints carry LRVs. */
export const DEFAULT_MATERIALS: Material[] = [
  mat({ id: 'paint-white', name: 'Paint – Pure White (matt)', category: 'paint', color: '#f2f1ec', lrv: 85, roughness: 0.92 }),
  mat({ id: 'paint-ceiling', name: 'Paint – Ceiling White (flat)', category: 'paint', color: '#f4f4f0', lrv: 88, roughness: 0.95 }),
  mat({ id: 'paint-greige', name: 'Paint – Warm Greige', category: 'paint', color: '#cfc6b8', lrv: 58, roughness: 0.9 }),
  mat({ id: 'paint-sage', name: 'Paint – Sage Green', category: 'paint', color: '#a9b49a', lrv: 44, roughness: 0.9 }),
  mat({ id: 'paint-navy', name: 'Paint – Deep Navy', category: 'paint', color: '#2d3a4f', lrv: 7, roughness: 0.88 }),
  mat({ id: 'paint-terracotta', name: 'Paint – Terracotta', category: 'paint', color: '#b86f52', lrv: 22, roughness: 0.9 }),
  mat({
    id: 'tile-porcelain-grey-600', name: 'Porcelain tile 600×600 – light grey (matt)', category: 'tile',
    color: '#c9c7c2', roughness: 0.55, sizeW: 600, sizeH: 600, pattern: 'stack', groutWidth: 2, groutColor: '#b3b0a9', variation: 0.05,
  }),
  mat({
    id: 'tile-marble-600x1200', name: 'Polished porcelain 600×1200 – white marble look', category: 'tile',
    color: '#ece9e4', roughness: 0.08, clearcoat: 0.6, sizeW: 1200, sizeH: 600, pattern: 'stack', groutWidth: 1.5, groutColor: '#d9d6d0', variation: 0.06,
  }),
  mat({
    id: 'tile-subway-white', name: 'Ceramic subway 75×300 – gloss white', category: 'tile',
    color: '#f3f2ee', roughness: 0.12, clearcoat: 0.5, sizeW: 300, sizeH: 75, pattern: 'bond-half', groutWidth: 2, groutColor: '#d8d6d0', variation: 0.03,
  }),
  mat({
    id: 'tile-bath-300x600', name: 'Wall tile 300×600 – warm beige', category: 'tile',
    color: '#d8cdbd', roughness: 0.35, sizeW: 600, sizeH: 300, pattern: 'stack', groutWidth: 2, groutColor: '#c2b8a8', variation: 0.05,
  }),
  mat({
    id: 'spc-oak-natural', name: 'SPC plank 180×1220 – natural oak', category: 'vinyl',
    color: '#b38a5e', roughness: 0.5, sizeW: 1220, sizeH: 180, pattern: 'bond-third', groutWidth: 0.6, groutColor: '#6d5338', variation: 0.12,
  }),
  mat({
    id: 'timber-herringbone-oak', name: 'Engineered oak herringbone 90×600', category: 'timber',
    color: '#a87d52', roughness: 0.45, sizeW: 600, sizeH: 90, pattern: 'herringbone', groutWidth: 0.5, groutColor: '#5e4630', variation: 0.14,
  }),
  mat({ id: 'quartz-white', name: 'Quartz – pure white', category: 'stone', color: '#efeeea', roughness: 0.1, clearcoat: 0.8 }),
  mat({ id: 'quartz-calacatta', name: 'Quartz – calacatta look', category: 'stone', color: '#e9e6e0', roughness: 0.1, clearcoat: 0.8 }),
  mat({ id: 'laminate-walnut', name: 'Laminate – walnut', category: 'laminate', color: '#6b4a32', roughness: 0.45 }),
  mat({ id: 'laminate-white', name: 'Laminate – matt white', category: 'laminate', color: '#eeede8', roughness: 0.6 }),
  mat({ id: 'laminate-charcoal', name: 'Laminate – charcoal', category: 'laminate', color: '#3a3a3a', roughness: 0.5 }),
  mat({
    id: 'spc-oak-grey', name: 'SPC plank 228×1520 – grey washed oak', category: 'vinyl',
    color: '#a39d93', roughness: 0.5, sizeW: 1520, sizeH: 228, pattern: 'bond-third', groutWidth: 0.6, groutColor: '#6f6a62', variation: 0.1,
  }),
  mat({
    id: 'spc-walnut', name: 'SPC plank 180×1220 – walnut', category: 'vinyl',
    color: '#6e4b33', roughness: 0.45, sizeW: 1220, sizeH: 180, pattern: 'bond-third', groutWidth: 0.6, groutColor: '#3e2a1c', variation: 0.12,
  }),
  mat({
    id: 'lvt-stone-grey', name: 'Vinyl tile (LVT) 457×457 – stone grey', category: 'vinyl',
    color: '#8f8c86', roughness: 0.55, sizeW: 457, sizeH: 457, pattern: 'stack', groutWidth: 0.8, groutColor: '#6b6964', variation: 0.06,
  }),
  mat({ id: 'concrete-screed', name: 'Cement screed – natural', category: 'concrete', color: '#9a9893', roughness: 0.8 }),
  mat({ id: 'cement-microcement-light', name: 'Microcement / cement skim – light grey', category: 'concrete', color: '#b9b6b0', roughness: 0.6 }),
  mat({ id: 'cement-microcement-warm', name: 'Microcement – warm greige', category: 'concrete', color: '#b3a796', roughness: 0.6 }),
  mat({ id: 'cement-polished', name: 'Polished concrete – sealed', category: 'concrete', color: '#8e8c88', roughness: 0.25, clearcoat: 0.5 }),
  mat({ id: 'cement-terrazzo', name: 'Cement terrazzo – white chip', category: 'concrete', color: '#d6d2ca', roughness: 0.3, clearcoat: 0.4 }),
  mat({ id: 'metal-black', name: 'Powder-coat black (frames)', category: 'metal', color: '#1d1d1d', roughness: 0.5, metalness: 0.3 }),
  mat({ id: 'metal-alu', name: 'Aluminium (frames)', category: 'metal', color: '#c4c6c8', roughness: 0.35, metalness: 1 }),
  mat({ id: 'metal-brass', name: 'Brushed brass', category: 'metal', color: '#c9a464', roughness: 0.3, metalness: 1 }),
  mat({ id: 'metal-chrome', name: 'Chrome', category: 'metal', color: '#e6e6e6', roughness: 0.05, metalness: 1 }),
  mat({ id: 'ceramic-white', name: 'Sanitary ceramic – white', category: 'plastic', color: '#f5f5f3', roughness: 0.08, clearcoat: 1 }),
  mat({ id: 'fabric-linen', name: 'Fabric – natural linen', category: 'fabric', color: '#d6cdbd', roughness: 0.95 }),
  mat({ id: 'fabric-grey', name: 'Fabric – mid grey', category: 'fabric', color: '#8a8a88', roughness: 0.95 }),
  mat({ id: 'glass-clear', name: 'Glass – clear', category: 'glass', color: '#ffffff', roughness: 0.02 }),
  // Frames
  mat({ id: 'frame-white', name: 'Powder-coat white (frames)', category: 'metal', color: '#ecebe7', roughness: 0.45, metalness: 0.1 }),
  mat({ id: 'frame-champagne', name: 'Anodised champagne (frames)', category: 'metal', color: '#c8b48f', roughness: 0.35, metalness: 0.8 }),
  mat({ id: 'frame-woodgrain', name: 'Woodgrain aluminium (frames)', category: 'metal', color: '#7a5639', roughness: 0.55, metalness: 0.1 }),
  // Skirting
  mat({ id: 'skirting-white', name: 'Skirting – white PVC/MDF', category: 'plastic', color: '#efeee9', roughness: 0.45 }),
  mat({ id: 'skirting-oak', name: 'Skirting – oak veneer', category: 'timber', color: '#b08a60', roughness: 0.5 }),
  mat({ id: 'skirting-black', name: 'Skirting – black aluminium', category: 'metal', color: '#202020', roughness: 0.45, metalness: 0.4 }),
  // Curtains and blinds
  mat({ id: 'fabric-sheer-white', name: 'Sheer – white voile', category: 'fabric', color: '#f4f2ec', roughness: 1, openness: 0.6 }),
  mat({ id: 'fabric-sheer-linen', name: 'Sheer – linen look', category: 'fabric', color: '#e3dccf', roughness: 1, openness: 0.5 }),
  mat({ id: 'fabric-dimout-linen', name: 'Curtain – linen dim-out', category: 'fabric', color: '#cfc5b3', roughness: 0.95, openness: 0.05 }),
  mat({ id: 'fabric-blackout-grey', name: 'Curtain – blackout charcoal', category: 'fabric', color: '#55565a', roughness: 0.95 }),
  mat({ id: 'fabric-blackout-beige', name: 'Curtain – blackout beige', category: 'fabric', color: '#c9b89c', roughness: 0.95 }),
  mat({ id: 'fabric-velvet-green', name: 'Curtain – velvet olive', category: 'fabric', color: '#5d6346', roughness: 0.8 }),
  mat({ id: 'blind-roller-white', name: 'Roller blind – white screen 5%', category: 'fabric', color: '#e9e7e1', roughness: 0.9, openness: 0.05 }),
  mat({ id: 'blind-roller-grey', name: 'Roller blind – grey blackout', category: 'fabric', color: '#8d8c88', roughness: 0.9 }),
  mat({ id: 'blind-zebra-beige', name: 'Zebra blind – beige', category: 'fabric', color: '#d8cdb9', roughness: 0.9, openness: 0.3 }),
  mat({ id: 'blind-venetian-white', name: 'Venetian – white aluminium 25 mm', category: 'metal', color: '#efeeea', roughness: 0.4, metalness: 0.2 }),
  mat({ id: 'blind-venetian-timber', name: 'Venetian – basswood 50 mm', category: 'timber', color: '#a57d55', roughness: 0.55 }),
  // Feature walls
  mat({ id: 'slat-oak', name: 'Timber slats – oak', category: 'timber', color: '#b48d62', roughness: 0.5 }),
  mat({ id: 'slat-walnut', name: 'Timber slats – walnut', category: 'timber', color: '#5f412d', roughness: 0.5 }),
  mat({ id: 'felt-black', name: 'Acoustic felt – black', category: 'fabric', color: '#1e1e1f', roughness: 1 }),
  mat({ id: 'fluted-white', name: 'Fluted panel – white', category: 'plastic', color: '#eeede8', roughness: 0.55 }),
  mat({ id: 'fluted-oak', name: 'Fluted panel – oak veneer', category: 'timber', color: '#b89268', roughness: 0.5 }),
  mat({ id: 'wallpaper-grasscloth', name: 'Wallpaper – grasscloth sand', category: 'wallpaper', color: '#c7b694', roughness: 0.9 }),
  mat({ id: 'stone-travertine', name: 'Travertine slab – honed', category: 'stone', color: '#d9cbb3', roughness: 0.5, sizeW: 1200, sizeH: 600, pattern: 'stack', groutWidth: 1, groutColor: '#c4b59c', variation: 0.08 }),
  mat({ id: 'paint-limewash-clay', name: 'Limewash – clay', category: 'paint', color: '#b99c84', lrv: 40, roughness: 0.95 }),
  // Built-ins: carpentry laminates, counter tops, sanitary and appliance finishes
  mat({ id: 'laminate-oak', name: 'Laminate – natural oak', category: 'laminate', color: '#b8946a', roughness: 0.5 }),
  mat({ id: 'laminate-greige', name: 'Laminate – greige (matt)', category: 'laminate', color: '#c2b8a8', roughness: 0.55 }),
  mat({ id: 'laminate-sage', name: 'Laminate – sage green (matt)', category: 'laminate', color: '#9ba68f', roughness: 0.55 }),
  mat({ id: 'laminate-navy', name: 'Laminate – deep navy (matt)', category: 'laminate', color: '#2e3a4e', roughness: 0.5 }),
  mat({ id: 'laminate-ash-grey', name: 'Laminate – ash grey woodgrain', category: 'laminate', color: '#8e8a84', roughness: 0.5 }),
  mat({ id: 'lacquer-white-gloss', name: 'Lacquer / 2K paint – gloss white', category: 'laminate', color: '#f1f0ec', roughness: 0.12, clearcoat: 0.8 }),
  mat({ id: 'carcass-white', name: 'Carcass – white melamine board', category: 'laminate', color: '#eceae5', roughness: 0.55 }),
  mat({ id: 'sintered-stone-grey', name: 'Sintered stone – concrete grey (matt)', category: 'stone', color: '#8f8c87', roughness: 0.35, clearcoat: 0.2 }),
  mat({ id: 'sintered-stone-white', name: 'Sintered stone – statuario white', category: 'stone', color: '#e9e7e2', roughness: 0.15, clearcoat: 0.6 }),
  mat({ id: 'sintered-stone-black', name: 'Sintered stone – nero (matt)', category: 'stone', color: '#2a2a2b', roughness: 0.3, clearcoat: 0.3 }),
  mat({ id: 'solid-surface-white', name: 'Solid surface – white', category: 'stone', color: '#f2f1ed', roughness: 0.35, clearcoat: 0.2 }),
  mat({ id: 'stainless-steel', name: 'Stainless steel – brushed', category: 'metal', color: '#c9cbcc', roughness: 0.3, metalness: 1 }),
  mat({ id: 'metal-gunmetal', name: 'Gunmetal (handles, taps)', category: 'metal', color: '#5b5c5e', roughness: 0.35, metalness: 1 }),
  mat({ id: 'metal-matt-black', name: 'Matt black (taps, handles)', category: 'metal', color: '#1a1a1a', roughness: 0.55, metalness: 0.4 }),
  mat({ id: 'mirror-silver', name: 'Mirror – silver', category: 'metal', color: '#f3f3f3', roughness: 0.02, metalness: 1 }),
  mat({ id: 'glass-ceramic-black', name: 'Ceramic glass – black (hob, oven)', category: 'other', color: '#0e0e10', roughness: 0.05, clearcoat: 1 }),
  mat({ id: 'cast-iron', name: 'Cast iron – black (pan supports)', category: 'metal', color: '#1f1f1f', roughness: 0.65, metalness: 0.5 }),
  mat({ id: 'rubber-black', name: 'Rubber / gasket – black', category: 'plastic', color: '#161616', roughness: 0.85 }),
  mat({ id: 'appliance-white', name: 'Appliance plastic – white', category: 'plastic', color: '#f1f1ee', roughness: 0.35, clearcoat: 0.2 }),
  mat({ id: 'ceramic-matt-white', name: 'Sanitary ceramic – matt white', category: 'plastic', color: '#efefec', roughness: 0.4 }),
  mat({ id: 'fabric-mattress', name: 'Fabric – mattress white', category: 'fabric', color: '#ecebe6', roughness: 0.95 }),
  ...LIBRARY_2,
];

/**
 * The library's version. Projects record the one they were made with (`materialLibrary`), and a
 * project from an older version is given the materials added since when it is opened
 * (model/legacy.ts), so new furniture finishes are there to choose in old files too.
 */
export const MATERIAL_LIBRARY = 2;
/** Materials added in each library version after the first. */
export const LIBRARY_ADDITIONS: Record<number, Material[]> = { 2: LIBRARY_2 };

/** Floor finish families shown in the floor material picker. */
export const FLOOR_TYPES = [
  { id: 'tiles', label: 'Tiles', categories: ['tile', 'stone'] },
  { id: 'vinyl', label: 'Vinyl (SPC / LVT)', categories: ['vinyl'] },
  { id: 'cement', label: 'Cement (screed / microcement / terrazzo)', categories: ['concrete'] },
  { id: 'timber', label: 'Timber / laminate', categories: ['timber', 'laminate'] },
] as const;

/** Glazing types: look (tint, haze) and default visible light transmittance. */
export const GLASS_TYPES = {
  clear: { label: 'Clear float', tint: '#ffffff', transmittance: 0.82, haze: 0 },
  'low-e': { label: 'Low-E (solar control)', tint: '#e4efe9', transmittance: 0.7, haze: 0 },
  'tinted-grey': { label: 'Tinted grey', tint: '#7f8589', transmittance: 0.45, haze: 0 },
  'tinted-bronze': { label: 'Tinted bronze', tint: '#9e8566', transmittance: 0.5, haze: 0 },
  frosted: { label: 'Frosted / acid-etched', tint: '#f3f5f5', transmittance: 0.72, haze: 1 },
  reflective: { label: 'Reflective (one-way look)', tint: '#8ea2b2', transmittance: 0.3, haze: 0 },
} as const;
export type GlassType = keyof typeof GLASS_TYPES;

/** Defaults for fields added to openings and rooms. */
export const OPENING_DEFAULTS = { glass: 'clear', panesX: 0, panesY: 0, frameWidth: 50 } as const;
export const SKIRTING_DEFAULT = { height: 80, depth: 12, materialId: 'skirting-white', profile: 'flat' as const };

export const DEFAULT_SURFACES = {
  wall: 'paint-white',
  ceiling: 'paint-ceiling',
  floor: 'tile-porcelain-grey-600',
  wetFloor: 'tile-porcelain-grey-600',
  wetWall: 'tile-bath-300x600',
  frame: 'metal-black',
  doorLeaf: 'laminate-white',
} as const;
