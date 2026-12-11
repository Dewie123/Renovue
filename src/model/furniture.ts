// Loose furniture, lamps, decor and plants: catalogue entries (the same shape as carpentry, so
// they are placed, moved, resized and finished the same way) and a list of ready-made variants
// ("Curved sofa – bouclé", "Paper lantern pendant"…) that the Carpentry panel shows as tiles.
//
// Pure data and maths, no three.js. The 3D shapes are in geometry/furniture3d.ts, the plan symbols
// in ui/PlanBuiltins.tsx. Dimensions are typical retail sizes; every one can be edited per item.
import type { BuiltIn, BuiltInKind, BuiltInTemplate, MaterialCategory } from './types';
import type { CatalogueEntry, ParamDef, SlotDef } from './builtins';

export type FurnitureGroup = 'Seating' | 'Tables' | 'Beds' | 'Storage & display' | 'Rugs & cushions' | 'Lamps & fans' | 'Decor' | 'Plants';
export const FURNITURE_GROUPS: FurnitureGroup[] = ['Seating', 'Tables', 'Beds', 'Storage & display', 'Rugs & cushions', 'Lamps & fans', 'Decor', 'Plants'];

const num = (key: string, label: string, d: number, unit = 'mm', min?: number, max?: number, step = 10): ParamDef => ({ key, label, type: 'number', default: d, unit, min, max, step });
const bool = (key: string, label: string, d: boolean): ParamDef => ({ key, label, type: 'bool', default: d });
const sel = (key: string, label: string, d: string, options: [string, string][]): ParamDef => ({ key, label, type: 'select', default: d, options });

const SOFT: MaterialCategory[] = ['fabric'];
const HARD: MaterialCategory[] = ['timber', 'metal', 'laminate', 'paint', 'stone', 'plastic', 'concrete', 'glass', 'other'];
const ANY: MaterialCategory[] = [...HARD, 'fabric', 'tile', 'wallpaper', 'vinyl'];
const slot = (s: string, label: string, d: string, categories: MaterialCategory[]): SlotDef => ({ slot: s, label, default: d, categories });
const U = (d = 'fabric-boucle-cream', label = 'Upholstery') => slot('cushion', label, d, SOFT);
const FR = (d = 'timber-oak-natural', label = 'Legs / frame') => slot('frame', label, d, HARD);
const TOP = (d = 'timber-oak-natural', label = 'Top') => slot('top', label, d, HARD);
const ACC = (d = 'fabric-linen-flax', label = 'Scatter cushions') => slot('accent', label, d, ANY);
const SHADE = (d = 'fabric-linen-white') => slot('shade', 'Shade', d, ['fabric', 'glass', 'metal', 'plastic', 'other']);
const POT = (d = 'ceramic-matte-white', label = 'Pot / vessel') => slot('pot', label, d, HARD);
const LEAF = (d = 'leaf-green') => slot('leaf', 'Leaves', d, ['other', 'fabric']);

/** Lamp settings shared by every piece that gives light. */
const LAMP = (lumens: number, cct = 2700): ParamDef[] => [
  bool('on', 'Switched on', true),
  num('lumens', 'Light output', lumens, 'lm', 0, 6000, 50),
  num('cct', 'Colour temperature', cct, 'K', 1800, 6500, 100),
];

type Entry = Omit<CatalogueEntry, 'group'> & { group: FurnitureGroup };
const item = (kind: BuiltInKind, label: string, group: FurnitureGroup, w: number, d: number, h: number, o: Partial<Entry> & Pick<Entry, 'params' | 'slots' | 'note'>): Entry => ({
  kind, label, group, width: w, depth: d, height: h, elevation: 0, mount: 'floor', solid: false, loose: true, free: true, ...o,
});

export const FURNITURE: Entry[] = [
  // ---- Seating ---------------------------------------------------------------------------------
  item('sofa', 'Sofa', 'Seating', 2200, 950, 780, {
    free: false,
    params: [
      sel('style', 'Shape', 'straight', [['straight', 'Straight'], ['curved', 'Curved'], ['platform', 'Low platform'], ['chaise', 'With chaise (L-shape)'], ['chesterfield', 'Buttoned, rolled arms']]),
      num('seats', 'Seat cushions (0 = auto)', 0, '', 0, 6, 1),
      bool('arms', 'Arms', true),
      sel('legs', 'Base', 'timber', [['timber', 'Short legs'], ['plinth', 'Plinth to the floor'], ['none', 'Sits on the floor']]),
      num('scatter', 'Scatter cushions', 3, '', 0, 8, 1),
      sel('chaiseSide', 'Chaise on the', 'right', [['left', 'Left'], ['right', 'Right']]),
    ],
    slots: [U(), FR(), ACC()],
    note: 'Three-seater about 2200 wide, 900–1000 deep, seat 420–450 high. Leave 900 mm to walk past.',
  }),
  item('armchair', 'Armchair', 'Seating', 820, 820, 760, {
    params: [sel('style', 'Style', 'tub', [['tub', 'Tub (curved back)'], ['club', 'Club (square)'], ['sling', 'Sling lounge chair'], ['slipper', 'Slipper (no arms)'], ['wing', 'Wing back']]), bool('swivel', 'Swivel base', false), num('scatter', 'Cushion', 0, '', 0, 1, 1)],
    slots: [U(), FR(), ACC()],
    note: 'About 800 × 800. A pair facing the sofa needs 450 mm to the coffee table.',
  }),
  item('dining-chair', 'Dining chair', 'Seating', 480, 540, 820, {
    params: [sel('style', 'Style', 'upholstered', [['upholstered', 'Upholstered'], ['timber', 'Timber, slatted back'], ['rattan', 'Cane back'], ['wishbone', 'Wishbone'], ['shell', 'Shell on metal legs']]), bool('arms', 'Arms', false)],
    slots: [U('fabric-linen-flax', 'Seat / upholstery'), FR()],
    note: 'Seat 450–480 high for a 750 table. Allow 600 mm of table edge per person.',
  }),
  item('bench', 'Bench', 'Seating', 1400, 400, 450, {
    params: [sel('style', 'Style', 'legs', [['legs', 'On legs'], ['slab', 'Slab ends'], ['block', 'Solid block']]), bool('padded', 'Padded seat', true)],
    slots: [U('fabric-linen-flax', 'Seat pad'), FR('timber-oak-natural', 'Bench')],
    note: 'Seat height 430–460. At the foot of a bed, about two-thirds of its width.',
  }),
  item('stool', 'Stool / pouf', 'Seating', 420, 420, 450, {
    params: [sel('style', 'Style', 'round', [['round', 'Round stool'], ['bar', 'Bar stool'], ['pouf', 'Pouf'], ['drum', 'Timber drum'], ['saddle', 'Saddle seat']])],
    slots: [U('fabric-boucle-cream', 'Seat'), FR()],
    note: 'Stool 450 high; bar stool 650 (counter) or 750 (bar). Set the height to suit.',
  }),
  // ---- Tables ----------------------------------------------------------------------------------
  item('coffee-table', 'Coffee table', 'Tables', 1200, 650, 360, {
    params: [
      sel('shape', 'Top', 'rect', [['rect', 'Rectangular'], ['round', 'Round / oval'], ['pebble', 'Pebble (organic)'], ['nest', 'Nest of two']]),
      sel('base', 'Base', 'slab', [['slab', 'Slab ends'], ['legs', 'Legs'], ['drum', 'Drum / plinth'], ['block', 'Solid block']]),
      num('topThickness', 'Top thickness', 40, 'mm', 10, 120, 5),
    ],
    slots: [TOP('stone-travertine-slab'), FR('stone-travertine-slab', 'Base')],
    note: 'Two-thirds the sofa length, top level with the seat (350–450), 400–450 mm from the sofa.',
  }),
  item('side-table', 'Side table / nightstand', 'Tables', 450, 450, 520, {
    params: [sel('style', 'Style', 'round', [['round', 'Round on a stem'], ['square', 'Square on legs'], ['drum', 'Drum'], ['nightstand', 'Nightstand with drawer'], ['cube', 'Stone cube'], ['stump', 'Timber stump']])],
    slots: [TOP(), FR('metal-black', 'Base / legs')],
    note: 'Top level with the sofa arm or mattress, about 500–600 high.',
  }),
  item('dining-table', 'Dining table', 'Tables', 1800, 950, 750, {
    params: [
      sel('shape', 'Top', 'rect', [['rect', 'Rectangular'], ['round', 'Round'], ['oval', 'Oval'], ['boat', 'Soft rectangle']]),
      sel('base', 'Base', 'legs', [['legs', 'Four legs'], ['pedestal', 'Pedestal'], ['trestle', 'Trestle'], ['slab', 'Slab ends'], ['drum', 'Fluted drum']]),
      num('topThickness', 'Top thickness', 40, 'mm', 12, 100, 2),
    ],
    slots: [TOP(), FR('timber-oak-natural', 'Base / legs')],
    note: '750 high. 1800 × 900 seats six, round 1200 seats four to five. Keep 900 mm clear behind chairs.',
  }),
  item('console-table', 'Console table', 'Tables', 1400, 380, 800, {
    free: false,
    params: [sel('style', 'Style', 'legs', [['legs', 'Slim legs'], ['slab', 'Slab ends (waterfall)'], ['drawers', 'With drawers'], ['arch', 'Arched base']])],
    slots: [TOP(), FR('metal-black', 'Base / legs')],
    note: 'Behind a sofa or in an entry: 300–400 deep, 750–850 high.',
  }),
  // ---- Beds ------------------------------------------------------------------------------------
  item('bed', 'Bed', 'Beds', 1620, 2150, 1100, {
    free: false,
    params: [
      sel('style', 'Style', 'upholstered', [['upholstered', 'Upholstered'], ['timber', 'Timber with headboard'], ['platform', 'Low platform'], ['slat', 'Slatted headboard'], ['wing', 'Winged headboard']]),
      num('mattressHeight', 'Mattress top', 520, 'mm', 200, 800),
      num('pillows', 'Pillows', 4, '', 0, 6, 1),
      bool('throw', 'Throw at the foot', true),
      bool('duvet', 'Duvet', true),
    ],
    slots: [U('fabric-linen-flax', 'Headboard / frame fabric'), FR('timber-oak-natural', 'Frame / legs'), slot('bedding', 'Bedding', 'fabric-cotton-white', SOFT), slot('pillow', 'Pillows', 'fabric-cotton-white', SOFT), ACC('fabric-linen-sage', 'Throw / accent cushions')],
    note: 'Width sets the size: single 1000, super single 1150, queen 1620, king 1930 (frame included). Length about 2150.',
  }),
  // ---- Storage & display -----------------------------------------------------------------------
  item('sideboard', 'Sideboard / credenza', 'Storage & display', 1800, 450, 750, {
    free: false,
    params: [sel('fronts', 'Doors', 'plain', [['plain', 'Plain'], ['fluted', 'Fluted (reeded)'], ['cane', 'Cane panels'], ['slatted', 'Slatted'], ['drawers', 'Drawers']]), sel('legs', 'Base', 'legs', [['legs', 'Legs'], ['plinth', 'Plinth'], ['metal', 'Metal frame'], ['float', 'Wall-hung']]), num('leaves', 'Doors (0 = auto)', 0, '', 0, 8, 1)],
    slots: [slot('carcass', 'Body', 'timber-walnut', HARD), slot('front', 'Doors', 'timber-walnut', [...HARD, 'fabric']), FR('metal-brass', 'Legs / handles'), TOP('timber-walnut')],
    note: '400–500 deep, 700–800 high; under a TV or artwork, or against the dining wall.',
  }),
  item('bookshelf', 'Bookshelf', 'Storage & display', 1000, 320, 2000, {
    free: false,
    params: [num('shelves', 'Shelves', 5, '', 1, 10, 1), num('bays', 'Bays (0 = auto)', 0, '', 0, 6, 1), bool('back', 'Back panel', true), sel('fill', 'On the shelves', 'mixed', [['mixed', 'Books and objects'], ['books', 'Books'], ['objects', 'A few objects'], ['empty', 'Empty']]), bool('led', 'Shelf lighting', false), sel('frame', 'Frame', 'box', [['box', 'Boxed'], ['ladder', 'Open, metal uprights']])],
    slots: [slot('carcass', 'Shelves / body', 'timber-oak-natural', HARD), FR('metal-black', 'Uprights'), POT('ceramic-sand', 'Objects')],
    note: 'Shelves 280–350 deep, about 350 mm apart for books.',
  }),
  item('display-cabinet', 'Display cabinet', 'Storage & display', 900, 400, 1900, {
    free: false,
    params: [num('shelves', 'Shelves', 4, '', 1, 8, 1), bool('led', 'Lit inside', true), sel('doors', 'Doors', 'glass', [['glass', 'Glass'], ['fluted', 'Fluted glass'], ['open', 'Open']]), num('base', 'Solid base height', 0, 'mm', 0, 900)],
    slots: [slot('carcass', 'Body', 'timber-walnut', HARD), FR('metal-brass', 'Door frames / legs'), slot('glass', 'Glass', 'glass-clear', ['glass']), POT('ceramic-matte-white', 'Objects')],
    note: 'Glass-fronted, 350–450 deep. Light inside shows what is on the shelves.',
  }),
  // ---- Rugs & cushions -------------------------------------------------------------------------
  item('rug', 'Rug', 'Rugs & cushions', 2400, 1700, 12, {
    params: [sel('shape', 'Shape', 'rect', [['rect', 'Rectangular'], ['round', 'Round / oval'], ['organic', 'Organic'], ['runner', 'Runner (fringed ends)']]), bool('border', 'Border', false), bool('fringe', 'Fringe', false)],
    slots: [slot('rug', 'Rug', 'rug-wool-ivory', ['fabric', 'other']), ACC('fabric-jute', 'Border / fringe')],
    note: 'Living room: large enough for the front legs of every seat (about 2400 × 1700 or 3000 × 2000). Under a dining table: 600 mm beyond it all round.',
  }),
  item('cushion', 'Cushion', 'Rugs & cushions', 450, 450, 140, {
    elevation: 450,
    params: [sel('shape', 'Shape', 'square', [['square', 'Square'], ['lumbar', 'Lumbar'], ['round', 'Round'], ['bolster', 'Bolster'], ['floor', 'Floor cushion']]), num('tilt', 'Leaning back', 0, '°', 0, 80, 5)],
    slots: [U('fabric-linen-flax', 'Cover')],
    note: 'Set "Bottom above floor" to the seat it sits on (0 for a floor cushion).',
  }),
  // ---- Lamps & fans ----------------------------------------------------------------------------
  item('table-lamp', 'Table lamp', 'Lamps & fans', 320, 320, 520, {
    elevation: 520,
    params: [sel('shade', 'Shade', 'drum', [['drum', 'Drum'], ['cone', 'Tapered'], ['dome', 'Metal dome'], ['globe', 'Glass globe'], ['mushroom', 'Mushroom'], ['lantern', 'Paper lantern']]), sel('base', 'Base', 'urn', [['urn', 'Ceramic urn'], ['stem', 'Slim stem'], ['block', 'Stone block'], ['gourd', 'Gourd']]), ...LAMP(450)],
    slots: [SHADE(), POT('ceramic-sand', 'Base')],
    note: 'Set "Bottom above floor" to the table it stands on. It lights the room like a real lamp.',
  }),
  item('floor-lamp', 'Floor lamp', 'Lamps & fans', 420, 420, 1550, {
    params: [sel('style', 'Style', 'drum', [['drum', 'Shade on a stem'], ['arc', 'Arc'], ['tripod', 'Tripod'], ['column', 'Paper column'], ['torchiere', 'Uplighter'], ['reading', 'Reading arm']]), ...LAMP(800)],
    slots: [SHADE(), FR('metal-black', 'Stem / base')],
    note: 'Beside a sofa or reading chair; shade bottom about eye level when seated.',
  }),
  item('pendant-lamp', 'Pendant lamp', 'Lamps & fans', 500, 500, 350, {
    elevation: 1700, mount: 'ceiling',
    params: [sel('style', 'Style', 'drum', [['drum', 'Linen drum'], ['lantern', 'Paper lantern'], ['dome', 'Metal dome'], ['globe', 'Glass globe'], ['cluster', 'Cluster of globes'], ['linear', 'Linear bar'], ['cone', 'Woven cone'], ['disc', 'Stacked discs']]), num('drop', 'Cord length', 700, 'mm', 0, 3000), ...LAMP(900)],
    slots: [SHADE(), FR('metal-brass', 'Fittings')],
    note: 'Over a dining table: bottom 700–800 mm above the top (1450–1550 above the floor). Elsewhere keep 2100 clear.',
  }),
  item('wall-light', 'Wall light', 'Lamps & fans', 140, 160, 300, {
    elevation: 1550, mount: 'wall', free: false,
    params: [sel('style', 'Style', 'updown', [['updown', 'Up / down cylinder'], ['globe', 'Globe on a plate'], ['arm', 'Swing arm with shade'], ['picture', 'Picture light'], ['halfmoon', 'Plaster half-moon']]), ...LAMP(350)],
    slots: [SHADE('glass-opal'), FR('metal-brass', 'Body')],
    note: 'Centre about 1500–1650 above the floor; beside a bed about 1100–1200.',
  }),
  item('ceiling-fan', 'Ceiling fan', 'Lamps & fans', 1300, 1300, 380, {
    elevation: 2220, mount: 'ceiling',
    params: [num('blades', 'Blades', 3, '', 2, 6, 1), bool('light', 'Light kit', true), bool('on', 'Light switched on', false), num('lumens', 'Light output', 1500, 'lm', 0, 6000, 50), num('cct', 'Colour temperature', 3000, 'K', 1800, 6500, 100)],
    slots: [slot('top', 'Blades', 'timber-walnut', HARD), FR('metal-black', 'Motor / rod'), SHADE('glass-opal')],
    note: 'Blades at least 2300 above the floor and 500 from any wall. 1200–1400 mm sweep suits most rooms.',
  }),
  // ---- Decor -----------------------------------------------------------------------------------
  item('vase', 'Vase / vessel', 'Decor', 220, 220, 350, {
    elevation: 750,
    params: [sel('shape', 'Shape', 'bottle', [['bottle', 'Bottle'], ['urn', 'Urn'], ['cylinder', 'Cylinder'], ['moon', 'Moon jar'], ['bowl', 'Bowl'], ['amphora', 'Amphora'], ['donut', 'Ring vase']]), sel('stems', 'In it', 'none', [['none', 'Nothing'], ['branch', 'Bare branches'], ['pampas', 'Pampas grass'], ['flowers', 'Flowers'], ['eucalyptus', 'Leafy stems']])],
    slots: [POT(), LEAF('leaf-olive'), slot('trunk', 'Stems', 'bark-brown', HARD)],
    note: 'Set "Bottom above floor" to the surface it stands on (0 for a floor vase).',
  }),
  item('books', 'Books', 'Decor', 280, 220, 110, {
    elevation: 400,
    params: [sel('arrangement', 'Arrangement', 'stack', [['stack', 'Stack'], ['row', 'Row, upright']]), num('count', 'Books', 3, '', 1, 12, 1), bool('object', 'Object on top', true)],
    slots: [POT('ceramic-sand', 'Object on top')],
    note: 'A stack on a coffee table or a row on a shelf.',
  }),
  item('sculpture', 'Sculpture / object', 'Decor', 250, 250, 400, {
    elevation: 750,
    params: [sel('style', 'Form', 'spheres', [['spheres', 'Stacked spheres'], ['arch', 'Arch'], ['knot', 'Knot'], ['ring', 'Ring on a base'], ['totem', 'Totem'], ['stones', 'Balanced stones'], ['bust', 'Abstract head'], ['candles', 'Candlesticks'], ['tray', 'Tray with objects']])],
    slots: [slot('top', 'Sculpture', 'stone-travertine-slab', HARD), FR('metal-brass', 'Base / accents')],
    note: 'Set "Bottom above floor" to the surface it stands on.',
  }),
  item('artwork', 'Artwork', 'Decor', 900, 35, 1200, {
    elevation: 1000, mount: 'wall', free: false,
    params: [
      sel('art', 'Picture', 'abstract-warm', [['abstract-warm', 'Abstract, warm earth'], ['abstract-cool', 'Abstract, cool'], ['arches', 'Arches and suns'], ['line', 'Line drawing'], ['ink', 'Ink wash'], ['landscape', 'Soft landscape'], ['botanical', 'Botanical'], ['field', 'Colour field'], ['textile', 'Woven wall hanging'], ['gold', 'Gilded leaf']]),
      sel('frame', 'Frame', 'thin', [['thin', 'Thin frame'], ['box', 'Box frame with mount'], ['none', 'Canvas, no frame'], ['round', 'Round']]),
      num('seed', 'Variation', 1, '', 1, 99, 1),
    ],
    slots: [FR('timber-oak-natural', 'Frame')],
    note: 'Centre at eye level, about 1450–1550 above the floor; 150–250 above a sofa or sideboard.',
  }),
  item('standing-mirror', 'Mirror', 'Decor', 700, 60, 1800, {
    free: false,
    params: [sel('shape', 'Shape', 'arch', [['rect', 'Rectangular'], ['arch', 'Arched'], ['round', 'Round'], ['pill', 'Pill'], ['pebble', 'Organic']]), bool('lean', 'Leaning on the wall', true)],
    slots: [FR('metal-brass', 'Frame'), slot('mirror', 'Mirror', 'mirror-silver', ['metal', 'glass'])],
    note: 'A full-length mirror leans at about 5°. For a wall mirror switch leaning off and set its height above the floor.',
  }),
  item('tv', 'Television', 'Decor', 1450, 60, 840, {
    elevation: 950, mount: 'wall', free: false,
    params: [bool('stand', 'On a stand (not wall-hung)', false), bool('on', 'Showing a picture', false)],
    slots: [slot('body', 'Casing', 'metal-black', ['metal', 'plastic'])],
    note: '65-inch is 1450 × 840. Centre at seated eye level, 1000–1200 above the floor.',
  }),
  item('screen', 'Screen / room divider', 'Decor', 1800, 40, 1800, {
    params: [sel('style', 'Style', 'shoji', [['shoji', 'Shoji (paper and lattice)'], ['slat', 'Timber slats'], ['cane', 'Cane panels'], ['solid', 'Solid panels']]), num('panels', 'Panels', 3, '', 1, 6, 1), bool('zigzag', 'Folded (zig-zag)', true)],
    slots: [FR('timber-ash', 'Frame'), SHADE('paper-washi')],
    note: 'Free-standing; folded panels stand by themselves.',
  }),
  // ---- Plants ----------------------------------------------------------------------------------
  item('plant', 'Plant', 'Plants', 700, 700, 1600, {
    params: [
      sel('species', 'Plant', 'olive', [['olive', 'Olive tree'], ['fiddle', 'Fiddle-leaf fig'], ['palm', 'Areca palm'], ['monstera', 'Monstera'], ['snake', 'Snake plant'], ['fern', 'Fern'], ['bonsai', 'Bonsai'], ['rubber', 'Rubber plant'], ['bamboo', 'Bamboo'], ['grass', 'Ornamental grass'], ['trailing', 'Trailing pothos']]),
      sel('pot', 'Pot', 'taper', [['taper', 'Tapered'], ['cylinder', 'Cylinder'], ['bowl', 'Low bowl'], ['basket', 'Woven basket'], ['legs', 'On a stand']]),
      num('seed', 'Variation', 1, '', 1, 99, 1),
    ],
    slots: [POT('ceramic-matte-white', 'Pot'), LEAF(), slot('trunk', 'Trunk / stems', 'bark-brown', HARD)],
    note: 'Width and height set the size of the whole plant with its pot.',
  }),
];

// ---- Ready-made variants ------------------------------------------------------------------------

type V = Omit<BuiltInTemplate, 'id' | 'elevation' | 'params' | 'materials'> & { id: string; elevation?: number; params?: BuiltInTemplate['params']; materials?: BuiltInTemplate['materials'] };
const v = (id: string, kind: BuiltInKind, name: string, w: number, d: number, h: number, params: BuiltInTemplate['params'] = {}, materials: BuiltInTemplate['materials'] = {}, elevation?: number): V => ({ id: `v:${id}`, kind, name, width: w, depth: d, height: h, params, materials, elevation });

const RAW: V[] = [
  // Seating
  v('sofa-3', 'sofa', 'Sofa, three-seat – bouclé', 2200, 950, 780),
  v('sofa-2', 'sofa', 'Sofa, two-seat – linen', 1650, 900, 780, { scatter: 2 }, { cushion: 'fabric-linen-flax' }),
  v('sofa-curved', 'sofa', 'Curved sofa – bouclé', 2600, 1150, 740, { style: 'curved', legs: 'plinth', scatter: 3 }),
  v('sofa-platform', 'sofa', 'Low platform sofa – linen', 2400, 1000, 640, { style: 'platform', legs: 'none', scatter: 4 }, { cushion: 'fabric-linen-white', frame: 'timber-ash' }),
  v('sofa-chaise', 'sofa', 'L-shaped sofa with chaise', 2800, 1650, 780, { style: 'chaise', scatter: 4 }, { cushion: 'fabric-linen-charcoal' }),
  v('sofa-velvet', 'sofa', 'Velvet sofa – emerald', 2100, 920, 800, { legs: 'timber', scatter: 2 }, { cushion: 'fabric-velvet-emerald', frame: 'metal-brass', accent: 'fabric-velvet-mustard' }),
  v('sofa-chesterfield', 'sofa', 'Chesterfield – cognac leather', 2100, 920, 760, { style: 'chesterfield', scatter: 0 }, { cushion: 'leather-cognac', frame: 'timber-walnut' }),
  v('sofa-leather', 'sofa', 'Leather sofa – black', 2200, 920, 760, { scatter: 0, legs: 'timber' }, { cushion: 'leather-black', frame: 'metal-chrome' }),
  v('armchair-tub', 'armchair', 'Tub chair – bouclé', 780, 780, 740),
  v('armchair-swivel', 'armchair', 'Swivel tub chair – velvet', 800, 800, 760, { swivel: true }, { cushion: 'fabric-velvet-taupe', frame: 'metal-brass' }),
  v('armchair-club', 'armchair', 'Club chair – leather', 860, 860, 780, { style: 'club' }, { cushion: 'leather-cognac', frame: 'timber-walnut' }),
  v('armchair-sling', 'armchair', 'Sling lounge chair', 700, 800, 760, { style: 'sling' }, { cushion: 'leather-cognac', frame: 'timber-oak-natural' }),
  v('armchair-slipper', 'armchair', 'Slipper chair – linen', 680, 760, 760, { style: 'slipper' }, { cushion: 'fabric-linen-white' }),
  v('armchair-wing', 'armchair', 'Wing chair – velvet rust', 800, 850, 1050, { style: 'wing' }, { cushion: 'fabric-velvet-rust', frame: 'timber-walnut' }),
  v('chair-upholstered', 'dining-chair', 'Dining chair – upholstered', 480, 540, 820),
  v('chair-timber', 'dining-chair', 'Dining chair – timber', 460, 500, 800, { style: 'timber' }),
  v('chair-rattan', 'dining-chair', 'Dining chair – cane back', 480, 520, 820, { style: 'rattan' }, { frame: 'timber-walnut', cushion: 'rattan-cane' }),
  v('chair-wishbone', 'dining-chair', 'Wishbone chair', 540, 510, 760, { style: 'wishbone' }, { cushion: 'fabric-jute', frame: 'timber-ash' }),
  v('chair-shell', 'dining-chair', 'Shell chair – velvet', 500, 540, 800, { style: 'shell' }, { cushion: 'fabric-velvet-navy', frame: 'metal-brass' }),
  v('chair-arm', 'dining-chair', 'Dining armchair – bouclé', 560, 560, 800, { arms: true }, { cushion: 'fabric-boucle-cream', frame: 'timber-walnut' }),
  v('bench-oak', 'bench', 'Bench – oak, padded', 1400, 400, 450),
  v('bench-slab', 'bench', 'Bench – timber slab', 1600, 380, 430, { style: 'slab', padded: false }, { frame: 'timber-walnut' }),
  v('bench-stone', 'bench', 'Bench – travertine block', 1200, 380, 420, { style: 'block', padded: false }, { frame: 'stone-travertine-slab' }),
  v('stool-round', 'stool', 'Round stool – timber', 380, 380, 450, {}, { cushion: 'timber-oak-natural' }),
  v('stool-bar', 'stool', 'Bar stool – leather', 400, 420, 750, { style: 'bar' }, { cushion: 'leather-cognac', frame: 'metal-black' }),
  v('stool-pouf', 'stool', 'Pouf – bouclé', 550, 550, 380, { style: 'pouf' }),
  v('stool-pouf-jute', 'stool', 'Pouf – jute', 500, 500, 350, { style: 'pouf' }, { cushion: 'fabric-jute' }),
  v('stool-drum', 'stool', 'Drum stool – walnut', 360, 360, 440, { style: 'drum' }, { frame: 'timber-walnut' }),
  // Tables
  v('coffee-travertine', 'coffee-table', 'Coffee table – travertine slab', 1200, 650, 340),
  v('coffee-round', 'coffee-table', 'Coffee table – round oak', 900, 900, 360, { shape: 'round', base: 'legs' }, { top: 'timber-oak-natural', frame: 'timber-oak-natural' }),
  v('coffee-pebble', 'coffee-table', 'Coffee table – pebble', 1100, 750, 330, { shape: 'pebble', base: 'drum' }, { top: 'timber-walnut', frame: 'timber-walnut' }),
  v('coffee-marble', 'coffee-table', 'Coffee table – marble and brass', 1100, 1100, 380, { shape: 'round', base: 'legs', topThickness: 25 }, { top: 'stone-marble-nero', frame: 'metal-brass' }),
  v('coffee-nest', 'coffee-table', 'Nest of tables – glass and bronze', 1000, 700, 420, { shape: 'nest', base: 'legs', topThickness: 12 }, { top: 'glass-tinted-bronze', frame: 'metal-bronze' }),
  v('coffee-block', 'coffee-table', 'Coffee table – plaster block', 1000, 1000, 320, { base: 'block' }, { top: 'plaster-limewash-white', frame: 'plaster-limewash-white' }),
  v('coffee-low-timber', 'coffee-table', 'Low table – dark timber', 1300, 700, 300, { base: 'slab', topThickness: 50 }, { top: 'timber-black-stain', frame: 'timber-black-stain' }),
  v('side-round', 'side-table', 'Side table – round, black', 420, 420, 520),
  v('side-brass', 'side-table', 'Side table – marble and brass', 400, 400, 550, {}, { top: 'stone-marble-white', frame: 'metal-brass' }),
  v('side-drum', 'side-table', 'Side table – timber drum', 400, 400, 450, { style: 'drum' }, { top: 'timber-oak-natural', frame: 'timber-oak-natural' }),
  v('side-cube', 'side-table', 'Side table – travertine cube', 400, 400, 420, { style: 'cube' }, { top: 'stone-travertine-slab', frame: 'stone-travertine-slab' }),
  v('side-stump', 'side-table', 'Side table – timber stump', 360, 360, 430, { style: 'stump' }, { top: 'timber-teak', frame: 'timber-teak' }),
  v('nightstand', 'side-table', 'Nightstand – oak, one drawer', 500, 420, 520, { style: 'nightstand' }, { top: 'timber-oak-natural', frame: 'timber-oak-natural' }),
  v('nightstand-walnut', 'side-table', 'Nightstand – walnut', 500, 420, 520, { style: 'nightstand' }, { top: 'timber-walnut', frame: 'timber-walnut' }),
  v('dining-rect', 'dining-table', 'Dining table – oak, six seats', 1800, 950, 750),
  v('dining-round', 'dining-table', 'Dining table – round pedestal', 1300, 1300, 750, { shape: 'round', base: 'pedestal' }, { top: 'timber-oak-natural', frame: 'timber-oak-natural' }),
  v('dining-marble', 'dining-table', 'Dining table – marble, fluted drum', 2200, 1050, 750, { shape: 'oval', base: 'drum', topThickness: 30 }, { top: 'stone-marble-white', frame: 'metal-bronze' }),
  v('dining-walnut', 'dining-table', 'Dining table – walnut trestle', 2000, 950, 750, { base: 'trestle' }, { top: 'timber-walnut', frame: 'timber-walnut' }),
  v('dining-small', 'dining-table', 'Dining table – round, four seats', 1000, 1000, 750, { shape: 'round', base: 'pedestal', topThickness: 25 }, { top: 'stone-travertine-slab', frame: 'stone-travertine-slab' }),
  v('dining-slab', 'dining-table', 'Dining table – ash slab ends', 1800, 900, 740, { shape: 'boat', base: 'slab' }, { top: 'timber-ash', frame: 'timber-ash' }),
  v('console-legs', 'console-table', 'Console – black legs, oak top', 1400, 380, 800),
  v('console-stone', 'console-table', 'Console – travertine waterfall', 1500, 380, 780, { style: 'slab' }, { top: 'stone-travertine-slab', frame: 'stone-travertine-slab' }),
  v('console-drawers', 'console-table', 'Console – walnut with drawers', 1300, 400, 800, { style: 'drawers' }, { top: 'timber-walnut', frame: 'timber-walnut' }),
  v('console-arch', 'console-table', 'Console – arched, plaster', 1400, 380, 800, { style: 'arch' }, { top: 'plaster-limewash-white', frame: 'plaster-limewash-white' }),
  // Beds
  v('bed-queen', 'bed', 'Queen bed – upholstered', 1620, 2150, 1100),
  v('bed-king', 'bed', 'King bed – upholstered, winged', 1980, 2200, 1250, { style: 'wing' }, { cushion: 'fabric-velvet-taupe' }),
  v('bed-timber', 'bed', 'Queen bed – timber', 1600, 2100, 950, { style: 'timber' }, { frame: 'timber-walnut' }),
  v('bed-platform', 'bed', 'Low platform bed', 1900, 2300, 650, { style: 'platform', mattressHeight: 400, pillows: 2 }, { frame: 'timber-ash', bedding: 'fabric-linen-white', pillow: 'fabric-linen-white', accent: 'fabric-linen-flax' }),
  v('bed-slat', 'bed', 'Queen bed – slatted headboard', 1600, 2100, 1000, { style: 'slat' }, { frame: 'timber-oak-natural' }),
  v('bed-single', 'bed', 'Single bed', 1000, 2000, 900, { pillows: 1 }),
  // Storage
  v('sideboard-walnut', 'sideboard', 'Sideboard – walnut', 1800, 450, 750),
  v('sideboard-fluted', 'sideboard', 'Sideboard – fluted oak', 2000, 450, 720, { fronts: 'fluted', legs: 'plinth' }, { carcass: 'timber-oak-natural', front: 'timber-oak-natural', top: 'stone-travertine-slab' }),
  v('sideboard-cane', 'sideboard', 'Sideboard – cane doors', 1600, 420, 780, { fronts: 'cane' }, { carcass: 'timber-teak', front: 'rattan-cane', top: 'timber-teak', frame: 'timber-teak' }),
  v('sideboard-lacquer', 'sideboard', 'Sideboard – black lacquer and brass', 2000, 450, 700, { legs: 'metal' }, { carcass: 'laminate-black-gloss', front: 'laminate-black-gloss', top: 'stone-marble-nero', frame: 'metal-brass' }),
  v('sideboard-float', 'sideboard', 'Wall-hung credenza – ash', 2200, 400, 420, { legs: 'float', fronts: 'slatted' }, { carcass: 'timber-ash', front: 'timber-ash', top: 'timber-ash' }, 350),
  v('bookshelf-oak', 'bookshelf', 'Bookshelf – oak', 1000, 320, 2000),
  v('bookshelf-low', 'bookshelf', 'Low bookshelf – walnut', 1400, 320, 900, { shelves: 2 }, { carcass: 'timber-walnut' }),
  v('bookshelf-ladder', 'bookshelf', 'Open shelving – black steel and oak', 1200, 350, 2000, { frame: 'ladder', back: false }),
  v('bookshelf-lit', 'bookshelf', 'Lit shelving – walnut', 1800, 350, 2300, { led: true, fill: 'objects' }, { carcass: 'timber-walnut' }),
  v('display-glass', 'display-cabinet', 'Display cabinet – walnut and brass', 900, 400, 1900),
  v('display-fluted', 'display-cabinet', 'Display cabinet – fluted glass, black', 1000, 420, 2000, { doors: 'fluted', base: 700 }, { carcass: 'timber-black-stain', frame: 'metal-black' }),
  // Rugs and cushions
  v('rug-ivory', 'rug', 'Rug – ivory wool', 2400, 1700, 14),
  v('rug-large', 'rug', 'Rug – large, ivory wool', 3000, 2000, 14),
  v('rug-jute', 'rug', 'Rug – jute', 2400, 1700, 12, { border: true }, { rug: 'fabric-jute', accent: 'fabric-jute' }),
  v('rug-jute-round', 'rug', 'Rug – round jute', 2000, 2000, 12, { shape: 'round' }, { rug: 'fabric-jute' }),
  v('rug-persian', 'rug', 'Rug – Persian red', 2400, 1700, 10, { fringe: true }, { rug: 'rug-persian-red', accent: 'fabric-linen-white' }),
  v('rug-persian-blue', 'rug', 'Rug – Persian indigo', 3000, 2000, 10, { fringe: true }, { rug: 'rug-persian-indigo', accent: 'fabric-linen-white' }),
  v('rug-berber', 'rug', 'Rug – Berber diamonds', 2400, 1700, 22, { fringe: true }, { rug: 'rug-berber', accent: 'rug-wool-ivory' }),
  v('rug-ribbed', 'rug', 'Rug – ribbed sand', 2400, 1700, 14, {}, { rug: 'rug-ribbed-sand' }),
  v('rug-organic', 'rug', 'Rug – organic shape', 2200, 1600, 16, { shape: 'organic' }, { rug: 'rug-wool-ivory' }),
  v('rug-runner', 'rug', 'Runner – jute', 2400, 750, 10, { shape: 'runner' }, { rug: 'fabric-jute', accent: 'fabric-jute' }),
  v('rug-silk-grey', 'rug', 'Rug – silk grey', 3000, 2000, 10, {}, { rug: 'rug-silk-grey' }),
  v('rug-tatami', 'rug', 'Tatami mat', 1800, 900, 55, { border: true }, { rug: 'fabric-tatami', accent: 'fabric-linen-charcoal' }),
  v('cushion-square', 'cushion', 'Cushion – linen', 450, 450, 140),
  v('cushion-velvet', 'cushion', 'Cushion – velvet mustard', 450, 450, 140, {}, { cushion: 'fabric-velvet-mustard' }),
  v('cushion-lumbar', 'cushion', 'Lumbar cushion – bouclé', 600, 320, 130, { shape: 'lumbar' }, { cushion: 'fabric-boucle-cream' }),
  v('cushion-bolster', 'cushion', 'Bolster – linen', 700, 200, 200, { shape: 'bolster' }),
  v('cushion-floor', 'cushion', 'Floor cushion (zabuton)', 600, 600, 90, { shape: 'floor' }, { cushion: 'fabric-linen-charcoal' }, 0),
  // Lamps and fans
  v('lamp-table-linen', 'table-lamp', 'Table lamp – ceramic, linen shade', 320, 320, 520),
  v('lamp-table-brass', 'table-lamp', 'Table lamp – brass dome', 260, 260, 420, { shade: 'dome', base: 'stem' }, { shade: 'metal-brass', pot: 'metal-brass' }),
  v('lamp-table-mushroom', 'table-lamp', 'Table lamp – mushroom, opal glass', 280, 280, 360, { shade: 'mushroom', base: 'stem' }, { shade: 'glass-opal', pot: 'metal-brass' }),
  v('lamp-table-globe', 'table-lamp', 'Table lamp – globe on stone', 220, 220, 300, { shade: 'globe', base: 'block' }, { shade: 'glass-opal', pot: 'stone-travertine-slab' }),
  v('lamp-table-lantern', 'table-lamp', 'Table lamp – paper lantern', 300, 300, 450, { shade: 'lantern', base: 'stem' }, { shade: 'paper-washi', pot: 'timber-black-stain' }),
  v('lamp-table-gourd', 'table-lamp', 'Table lamp – gourd, pleated shade', 360, 360, 600, { shade: 'cone', base: 'gourd' }, { shade: 'fabric-linen-flax', pot: 'ceramic-celadon' }),
  v('lamp-floor-drum', 'floor-lamp', 'Floor lamp – linen shade', 420, 420, 1550),
  v('lamp-floor-arc', 'floor-lamp', 'Floor lamp – arc', 1500, 380, 1950, { style: 'arc' }, { shade: 'metal-brass', frame: 'metal-brass' }),
  v('lamp-floor-tripod', 'floor-lamp', 'Floor lamp – tripod', 600, 600, 1500, { style: 'tripod' }, { frame: 'timber-oak-natural' }),
  v('lamp-floor-paper', 'floor-lamp', 'Floor lamp – paper column', 320, 320, 1300, { style: 'column' }, { shade: 'paper-washi', frame: 'timber-ash' }),
  v('lamp-floor-torchiere', 'floor-lamp', 'Floor lamp – uplighter', 300, 300, 1750, { style: 'torchiere' }, { shade: 'glass-opal', frame: 'metal-bronze' }),
  v('lamp-floor-reading', 'floor-lamp', 'Floor lamp – reading arm', 500, 280, 1350, { style: 'reading', lumens: 500 }, { shade: 'metal-black', frame: 'metal-black' }),
  v('pendant-drum', 'pendant-lamp', 'Pendant – linen drum', 500, 500, 300, {}, {}, 1700),
  v('pendant-lantern', 'pendant-lamp', 'Pendant – paper lantern', 600, 600, 500, { style: 'lantern' }, { shade: 'paper-washi', frame: 'metal-black' }, 1600),
  v('pendant-dome', 'pendant-lamp', 'Pendant – brass dome', 400, 400, 260, { style: 'dome' }, { shade: 'metal-brass' }, 1500),
  v('pendant-globe', 'pendant-lamp', 'Pendant – opal globe', 300, 300, 300, { style: 'globe' }, { shade: 'glass-opal' }, 1700),
  v('pendant-cluster', 'pendant-lamp', 'Pendant – bronze globe cluster', 700, 700, 650, { style: 'cluster', lumens: 1800 }, { shade: 'glass-opal', frame: 'metal-bronze' }, 1500),
  v('pendant-linear', 'pendant-lamp', 'Linear chandelier – brass', 1400, 120, 120, { style: 'linear', lumens: 2200 }, { shade: 'glass-opal', frame: 'metal-brass' }, 1500),
  v('pendant-cone', 'pendant-lamp', 'Pendant – woven rattan', 550, 550, 400, { style: 'cone' }, { shade: 'rattan-cane', frame: 'metal-black' }, 1550),
  v('pendant-disc', 'pendant-lamp', 'Pendant – stacked discs', 550, 550, 280, { style: 'disc' }, { shade: 'paper-washi', frame: 'timber-ash' }, 1650),
  v('wall-updown', 'wall-light', 'Wall light – up / down', 90, 110, 220, {}, { shade: 'glass-opal', frame: 'metal-black' }, 1600),
  v('wall-globe', 'wall-light', 'Wall light – globe on brass', 160, 190, 200, { style: 'globe' }, {}, 1550),
  v('wall-arm', 'wall-light', 'Wall light – swing arm', 180, 420, 320, { style: 'arm' }, { shade: 'fabric-linen-white', frame: 'metal-brass' }, 1150),
  v('wall-picture', 'wall-light', 'Picture light – brass', 400, 160, 70, { style: 'picture', lumens: 250 }, { shade: 'metal-brass' }, 1900),
  v('wall-halfmoon', 'wall-light', 'Wall light – plaster half-moon', 300, 120, 150, { style: 'halfmoon' }, { shade: 'plaster-limewash-white', frame: 'plaster-limewash-white' }, 1600),
  v('fan-walnut', 'ceiling-fan', 'Ceiling fan – walnut, with light', 1300, 1300, 380, {}, {}, 2220),
  v('fan-white', 'ceiling-fan', 'Ceiling fan – white, no light', 1200, 1200, 320, { light: false }, { top: 'laminate-white', frame: 'frame-white' }, 2280),
  v('fan-black', 'ceiling-fan', 'Ceiling fan – black, five blades', 1400, 1400, 380, { blades: 5 }, { top: 'timber-black-stain', frame: 'metal-black' }, 2220),
  // Decor
  v('vase-bottle', 'vase', 'Vase – matte white', 180, 180, 320),
  v('vase-branch', 'vase', 'Vase with branches', 260, 260, 400, { shape: 'urn', stems: 'branch' }, { pot: 'ceramic-sand' }),
  v('vase-pampas', 'vase', 'Floor vase with pampas', 320, 320, 600, { shape: 'amphora', stems: 'pampas' }, { pot: 'ceramic-terracotta', leaf: 'leaf-pampas' }, 0),
  v('vase-moon', 'vase', 'Moon jar', 300, 300, 300, { shape: 'moon' }),
  v('vase-flowers', 'vase', 'Vase of flowers', 200, 200, 280, { shape: 'cylinder', stems: 'flowers' }, { pot: 'glass-clear' }),
  v('vase-eucalyptus', 'vase', 'Vase with leafy stems', 220, 220, 340, { shape: 'bottle', stems: 'eucalyptus' }, { pot: 'ceramic-black' }),
  v('vase-bowl', 'vase', 'Bowl – stoneware', 320, 320, 110, { shape: 'bowl' }, { pot: 'ceramic-sand' }),
  v('vase-ring', 'vase', 'Ring vase', 240, 80, 260, { shape: 'donut' }, { pot: 'ceramic-terracotta' }),
  v('vase-celadon', 'vase', 'Vase – celadon', 200, 200, 300, { shape: 'urn' }, { pot: 'ceramic-celadon' }),
  v('books-stack', 'books', 'Book stack with object', 280, 220, 110),
  v('books-row', 'books', 'Row of books', 400, 200, 260, { arrangement: 'row', count: 9, object: false }),
  v('sculpture-spheres', 'sculpture', 'Sculpture – stacked spheres', 200, 200, 420),
  v('sculpture-arch', 'sculpture', 'Sculpture – arch', 300, 100, 300, { style: 'arch' }, { top: 'plaster-limewash-white' }),
  v('sculpture-knot', 'sculpture', 'Sculpture – knot', 260, 200, 200, { style: 'knot' }, { top: 'ceramic-matte-white' }),
  v('sculpture-ring', 'sculpture', 'Sculpture – brass ring', 300, 100, 360, { style: 'ring' }, { top: 'metal-brass', frame: 'stone-marble-nero' }),
  v('sculpture-totem', 'sculpture', 'Sculpture – totem', 200, 200, 700, { style: 'totem' }, { top: 'timber-black-stain' }),
  v('sculpture-stones', 'sculpture', 'Balanced stones', 220, 180, 260, { style: 'stones' }, { top: 'stone-limestone' }),
  v('sculpture-bust', 'sculpture', 'Sculpture – abstract head', 220, 240, 420, { style: 'bust' }, { top: 'stone-marble-white', frame: 'stone-marble-nero' }),
  v('candles', 'sculpture', 'Candlesticks – brass', 260, 120, 300, { style: 'candles' }, { top: 'metal-brass', frame: 'ceramic-matte-white' }),
  v('tray', 'sculpture', 'Tray with objects', 420, 280, 160, { style: 'tray' }, { top: 'timber-walnut', frame: 'metal-brass' }),
  v('art-warm', 'artwork', 'Artwork – abstract, warm', 900, 35, 1200, {}, {}, 1000),
  v('art-cool', 'artwork', 'Artwork – abstract, cool', 1200, 35, 900, { art: 'abstract-cool' }, { frame: 'metal-black' }, 1050),
  v('art-arches', 'artwork', 'Artwork – arches', 600, 30, 800, { art: 'arches', frame: 'box' }, {}, 1100),
  v('art-line', 'artwork', 'Artwork – line drawing', 500, 30, 700, { art: 'line', frame: 'box' }, { frame: 'metal-black' }, 1150),
  v('art-ink', 'artwork', 'Artwork – ink wash', 700, 30, 1400, { art: 'ink' }, { frame: 'timber-black-stain' }, 800),
  v('art-landscape', 'artwork', 'Artwork – landscape', 1400, 40, 900, { art: 'landscape' }, { frame: 'metal-brass' }, 1050),
  v('art-botanical', 'artwork', 'Artwork – botanical', 500, 30, 700, { art: 'botanical', frame: 'box' }, {}, 1150),
  v('art-field', 'artwork', 'Artwork – large colour field', 1600, 40, 1600, { art: 'field', frame: 'none' }, {}, 700),
  v('art-gold', 'artwork', 'Artwork – gilded', 1000, 40, 1000, { art: 'gold' }, { frame: 'metal-brass' }, 1000),
  v('art-textile', 'artwork', 'Woven wall hanging', 700, 30, 1100, { art: 'textile', frame: 'none' }, { frame: 'timber-ash' }, 950),
  v('art-round', 'artwork', 'Artwork – round', 800, 30, 800, { art: 'arches', frame: 'round' }, { frame: 'timber-walnut' }, 1150),
  v('mirror-arch', 'standing-mirror', 'Floor mirror – arched, brass', 700, 60, 1800),
  v('mirror-rect', 'standing-mirror', 'Floor mirror – black frame', 650, 50, 1700, { shape: 'rect' }, { frame: 'metal-black' }),
  v('mirror-round', 'standing-mirror', 'Wall mirror – round', 800, 30, 800, { shape: 'round', lean: false }, {}, 1100),
  v('mirror-pill', 'standing-mirror', 'Wall mirror – pill', 500, 30, 1300, { shape: 'pill', lean: false }, { frame: 'timber-oak-natural' }, 700),
  v('mirror-pebble', 'standing-mirror', 'Wall mirror – organic', 700, 30, 950, { shape: 'pebble', lean: false }, { frame: 'metal-black' }, 950),
  v('tv-65', 'tv', 'Television 65″, wall-hung', 1450, 60, 840, {}, {}, 950),
  v('tv-55', 'tv', 'Television 55″ on stand', 1230, 250, 760, { stand: true }, {}, 500),
  v('screen-shoji', 'screen', 'Shoji screen', 1800, 40, 1800),
  v('screen-slat', 'screen', 'Slatted screen – oak', 1500, 40, 1900, { style: 'slat', zigzag: false }, { frame: 'timber-oak-natural' }),
  v('screen-cane', 'screen', 'Cane screen', 1500, 35, 1700, { style: 'cane' }, { frame: 'timber-walnut', shade: 'rattan-cane' }),
  // Plants
  v('plant-olive', 'plant', 'Olive tree', 900, 900, 1900),
  v('plant-fiddle', 'plant', 'Fiddle-leaf fig', 700, 700, 1700, { species: 'fiddle', pot: 'basket' }, { leaf: 'leaf-dark', pot: 'fabric-jute' }),
  v('plant-palm', 'plant', 'Areca palm', 1000, 1000, 1800, { species: 'palm', pot: 'cylinder' }, { pot: 'ceramic-terracotta' }),
  v('plant-monstera', 'plant', 'Monstera', 800, 800, 1000, { species: 'monstera' }, { leaf: 'leaf-dark' }),
  v('plant-snake', 'plant', 'Snake plant', 350, 350, 800, { species: 'snake', pot: 'cylinder' }, { leaf: 'leaf-dark', pot: 'ceramic-black' }),
  v('plant-fern', 'plant', 'Fern on a stand', 550, 550, 850, { species: 'fern', pot: 'legs' }),
  v('plant-bonsai', 'plant', 'Bonsai', 450, 300, 400, { species: 'bonsai', pot: 'bowl' }, { pot: 'ceramic-black', leaf: 'leaf-dark' }, 750),
  v('plant-rubber', 'plant', 'Rubber plant', 600, 600, 1400, { species: 'rubber' }, { leaf: 'leaf-dark', pot: 'ceramic-sand' }),
  v('plant-bamboo', 'plant', 'Bamboo', 600, 600, 2000, { species: 'bamboo', pot: 'cylinder' }, { pot: 'ceramic-black', trunk: 'leaf-olive' }),
  v('plant-grass', 'plant', 'Ornamental grass', 500, 500, 900, { species: 'grass', pot: 'bowl' }, { leaf: 'leaf-pampas', pot: 'ceramic-sand' }),
  v('plant-trailing', 'plant', 'Trailing pothos', 400, 300, 600, { species: 'trailing', pot: 'cylinder' }, {}, 1400),
  v('plant-small', 'plant', 'Small potted plant', 250, 250, 320, { species: 'rubber', pot: 'cylinder' }, {}, 750),
];

const DEFAULT_ELEVATION = new Map(FURNITURE.map((e) => [e.kind, e.elevation]));
/** Ready-made furniture, as templates the Carpentry panel can place. */
export const VARIANTS: BuiltInTemplate[] = RAW.map((x) => ({
  id: x.id, kind: x.kind, name: x.name, width: x.width, depth: x.depth, height: x.height,
  elevation: x.elevation ?? DEFAULT_ELEVATION.get(x.kind) ?? 0, params: x.params ?? {}, materials: x.materials ?? {},
}));
const VARIANT_BY_ID = new Map(VARIANTS.map((x) => [x.id, x]));
export const variantById = (id: string | null | undefined): BuiltInTemplate | undefined => (id ? VARIANT_BY_ID.get(id) : undefined);

const LOOSE = new Set<BuiltInKind>(FURNITURE.map((e) => e.kind));
/** Loose furniture and decor (not carpentry): left out of carpentry quantities. */
export const isLoose = (kind: BuiltInKind) => LOOSE.has(kind);

// ---- Lamps as lights ----------------------------------------------------------------------------

export interface LampLight {
  /** Position in the item's own frame, mm: x along the width, y above its underside, z towards the front. */
  x: number; y: number; z: number;
  lumens: number;
  cct: number;
  /** 'all' shines every way (a shade or globe), 'down' mostly downwards (a dome), 'up' at the ceiling. */
  spread: 'all' | 'down' | 'up';
}

const P = <T,>(b: Pick<BuiltIn, 'kind' | 'params'>, key: string, d: T): T => (key in b.params ? (b.params[key] as T) : d);
const lampDefault = (kind: BuiltInKind, key: string) => FURNITURE.find((e) => e.kind === kind)?.params.find((p) => p.key === key)?.default;

/** The light a piece gives when it is switched on, or null (not a lamp, switched off, or no output). */
export function lampLight(b: Pick<BuiltIn, 'kind' | 'params' | 'width' | 'depth' | 'height'>): LampLight | null {
  const kinds: BuiltInKind[] = ['table-lamp', 'floor-lamp', 'pendant-lamp', 'wall-light', 'ceiling-fan'];
  if (!kinds.includes(b.kind)) return null;
  if (b.kind === 'ceiling-fan' && !P(b, 'light', true)) return null;
  if (!P(b, 'on', lampDefault(b.kind, 'on') as boolean)) return null;
  const lumens = P(b, 'lumens', lampDefault(b.kind, 'lumens') as number);
  if (!(lumens > 0)) return null;
  const cct = P(b, 'cct', lampDefault(b.kind, 'cct') as number);
  const W = b.width, D = b.depth, H = b.height;
  const base = { x: W / 2, z: D / 2, lumens, cct };
  switch (b.kind) {
    case 'table-lamp': return { ...base, y: H * 0.72, spread: P<string>(b, 'shade', 'drum') === 'dome' ? 'down' : 'all' };
    case 'floor-lamp': {
      const style = P<string>(b, 'style', 'drum');
      if (style === 'arc') return { ...base, x: W - 190, y: H * 0.82, spread: 'down' };
      if (style === 'torchiere') return { ...base, y: H - 40, spread: 'up' };
      if (style === 'column') return { ...base, y: H * 0.55, spread: 'all' };
      if (style === 'reading') return { ...base, x: W - 110, y: H - 90, spread: 'down' };
      return { ...base, y: H - 170, spread: 'all' };
    }
    case 'pendant-lamp': {
      const style = P<string>(b, 'style', 'drum');
      return { ...base, y: H * 0.45, spread: style === 'dome' || style === 'cone' ? 'down' : 'all' };
    }
    case 'wall-light': return { ...base, z: D * 0.6, y: H / 2, spread: P<string>(b, 'style', 'updown') === 'picture' ? 'down' : 'all' };
    case 'ceiling-fan': return { ...base, y: 40, spread: 'down' };
    default: return null;
  }
}
