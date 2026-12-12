// Built-ins catalogue and pure placement logic (no three.js): footprints, wall snapping, free
// wall runs, door-leaf splitting and convex overlap tests. Used by the plan editor, the 3D
// builder and the inspector.
//
// Dimensions follow common Singapore HDB / condo practice (see each entry's `note`). Every value
// is only a starting point: all dimensions and parameters are editable per item.
import type { BuiltIn, BuiltInKind, BuiltInTemplate, MaterialCategory, Project, Vec2 } from './types';
import { solvePlan, type WallSolved } from '../geometry/plan';
import { add, dot, mul, perp, sub } from '../geometry/vec';
import { FURNITURE, FURNITURE_GROUPS, isLoose, type FurnitureGroup } from './furniture';

export type BuiltInGroup = 'Kitchen' | 'Wardrobe & storage' | 'Bathroom' | 'Appliances & services' | 'Custom' | 'Others' | FurnitureGroup;
/** Carpentry first, then the loose furniture and decor that dress the home. */
export const BUILTIN_GROUPS: BuiltInGroup[] = ['Kitchen', 'Wardrobe & storage', 'Bathroom', 'Appliances & services', 'Custom', 'Others', ...FURNITURE_GROUPS];

export type ParamValue = number | string | boolean;

export interface ParamDef {
  key: string;
  label: string;
  type: 'number' | 'bool' | 'select';
  default: ParamValue;
  options?: [string, string][];
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
}

export interface SlotDef {
  slot: string;
  label: string;
  default: string;
  categories: MaterialCategory[];
}

export interface CatalogueEntry {
  kind: BuiltInKind;
  label: string;
  group: BuiltInGroup;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  /** Where it hangs: drawn dashed in the plan when above eye level. */
  mount: 'floor' | 'wall' | 'ceiling';
  /** Solid carcass / body that should not overlap other solid built-ins. */
  solid: boolean;
  /** Belongs in a wet room (WC, bathroom, shower). */
  wet?: boolean;
  /** Placement fills the free wall run at the click (capped). */
  fillsRun?: boolean;
  /** Loose furniture or decor, not carpentry: left out of carpentry quantities. */
  loose?: boolean;
  /** Part of the building (a refuse chute), not something a contractor makes: left out of the carpentry schedule. */
  structure?: boolean;
  /** Stands anywhere: it is not pulled back against a nearby wall when placed or moved. */
  free?: boolean;
  params: ParamDef[];
  slots: SlotDef[];
  note: string;
}

// ---- Material slots ---------------------------------------------------------------------------

const CARPENTRY: MaterialCategory[] = ['laminate', 'timber', 'paint', 'plastic', 'metal', 'stone', 'glass', 'other'];
const S = {
  carcass: (d = 'carcass-white', label = 'Carcass / body'): SlotDef => ({ slot: 'carcass', label, default: d, categories: CARPENTRY }),
  front: (d = 'laminate-white', label = 'Doors / fronts'): SlotDef => ({ slot: 'front', label, default: d, categories: CARPENTRY }),
  plinth: (d = 'laminate-white'): SlotDef => ({ slot: 'plinth', label: 'Plinth / kick', default: d, categories: CARPENTRY }),
  top: (d = 'quartz-white', label = 'Counter top'): SlotDef => ({ slot: 'top', label, default: d, categories: ['stone', 'tile', 'timber', 'laminate', 'metal', 'concrete', 'plastic'] }),
  handle: (d = 'metal-gunmetal'): SlotDef => ({ slot: 'handle', label: 'Handles', default: d, categories: ['metal', 'plastic', 'timber'] }),
  sink: (d = 'stainless-steel'): SlotDef => ({ slot: 'sink', label: 'Sink', default: d, categories: ['metal', 'plastic', 'stone'] }),
  tap: (d = 'metal-chrome'): SlotDef => ({ slot: 'tap', label: 'Tap / fittings', default: d, categories: ['metal'] }),
  ceramic: (d = 'ceramic-white', label = 'Ceramic'): SlotDef => ({ slot: 'ceramic', label, default: d, categories: ['plastic', 'stone', 'metal'] }),
  glass: (d = 'glass-clear'): SlotDef => ({ slot: 'glass', label: 'Glass', default: d, categories: ['glass'] }),
  mirror: (d = 'mirror-silver'): SlotDef => ({ slot: 'mirror', label: 'Mirror', default: d, categories: ['metal', 'glass'] }),
  appliance: (d = 'stainless-steel', label = 'Appliance finish'): SlotDef => ({ slot: 'appliance', label, default: d, categories: ['metal', 'plastic', 'other', 'glass'] }),
  cushion: (d = 'fabric-linen', label = 'Cushion / upholstery'): SlotDef => ({ slot: 'cushion', label, default: d, categories: ['fabric'] }),
  body: (d = 'appliance-white'): SlotDef => ({ slot: 'body', label: 'Casing', default: d, categories: ['plastic', 'metal', 'other'] }),
  frame: (d = 'metal-chrome'): SlotDef => ({ slot: 'frame', label: 'Profiles / fittings', default: d, categories: ['metal'] }),
};

const HANDLE: ParamDef = {
  key: 'handle', label: 'Handle style', type: 'select', default: 'bar',
  options: [['bar', 'Bar pull'], ['knob', 'Knob'], ['jpull', 'Recessed J-pull (handleless)'], ['edge', 'Edge profile'], ['none', 'Push-to-open']],
};
const num = (key: string, label: string, d: number, unit = 'mm', min?: number, max?: number, step = 10): ParamDef => ({ key, label, type: 'number', default: d, unit, min, max, step });
const bool = (key: string, label: string, d: boolean): ParamDef => ({ key, label, type: 'bool', default: d });
const sel = (key: string, label: string, d: string, options: [string, string][]): ParamDef => ({ key, label, type: 'select', default: d, options });
const LEAVES = num('leaves', 'Leaves (0 = auto)', 0, '', 0, 12, 1);

export const CATALOGUE: CatalogueEntry[] = [
  // ---- Kitchen ---------------------------------------------------------------------------------
  {
    kind: 'kitchen-base', label: 'Base cabinet run + counter', group: 'Kitchen', width: 2400, depth: 600, height: 900, elevation: 0,
    mount: 'floor', solid: true, fillsRun: true,
    params: [
      num('plinth', 'Plinth', 100, 'mm', 0, 200),
      num('topThickness', 'Top thickness', 20, 'mm', 12, 60, 2),
      num('overhang', 'Overhang', 25, 'mm', 0, 60, 5),
      num('upstand', 'Upstand (0 = none)', 0, 'mm', 0, 600),
      HANDLE, LEAVES,
      num('drawerUnits', 'Drawer stacks', 1, '', 0, 8, 1),
      sel('sink', 'Sink', 'single', [['none', 'None'], ['single', 'Single bowl'], ['double', 'Double bowl']]),
      sel('sinkMount', 'Sink mounting', 'undermount', [['undermount', 'Undermount'], ['topmount', 'Top-mount (inset)']]),
      num('sinkAt', 'Sink centre at', 1900, 'mm', 0, 10000),
      sel('hob', 'Hob', 'gas-3', [['none', 'None'], ['gas-2', 'Gas, 2 burners'], ['gas-3', 'Gas, 3 burners'], ['induction-3', 'Induction, 3 zones'], ['induction-4', 'Induction, 4 zones']]),
      num('hobAt', 'Hob centre at', 900, 'mm', 0, 10000),
      bool('ovenUnder', 'Built-in oven under hob', false),
    ],
    slots: [S.carcass(), S.front(), S.plinth(), S.top(), S.handle(), S.sink(), S.tap(), S.appliance('glass-ceramic-black', 'Hob / oven glass')],
    note: 'Carcass 720–770 on a 100 mm plinth, 20 mm quartz top: counter at 850–900 mm (SG typical). Depth 600 incl. doors, 25 mm overhang.',
  },
  {
    kind: 'kitchen-wall', label: 'Wall cabinets', group: 'Kitchen', width: 900, depth: 350, height: 700, elevation: 1500,
    mount: 'wall', solid: true,
    params: [HANDLE, LEAVES, bool('dishRack', 'Dish rack (open base)', false), bool('led', 'LED strip underneath', true), bool('liftUp', 'Lift-up doors', false)],
    slots: [S.carcass(), S.front(), S.handle(), S.frame('stainless-steel')],
    note: 'Depth 300–350, 700 tall, underside 1450–1500 AFFL (550–600 above the counter).',
  },
  {
    kind: 'kitchen-tall', label: 'Tall / larder unit', group: 'Kitchen', width: 600, depth: 600, height: 2200, elevation: 0,
    mount: 'floor', solid: true,
    params: [num('plinth', 'Plinth', 100, 'mm', 0, 200), HANDLE, bool('oven', 'Built-in oven', true), num('ovenAt', 'Oven bottom AFFL', 850, 'mm', 300, 1500), bool('microwave', 'Built-in microwave / steam oven above', false)],
    slots: [S.carcass(), S.front(), S.plinth(), S.handle(), S.appliance('glass-ceramic-black', 'Oven glass')],
    note: '600 × 600, 2100–2400 tall. Built-in oven 595 × 595 at about 850–900 AFFL.',
  },
  {
    kind: 'fridge', label: 'Fridge + housing', group: 'Kitchen', width: 700, depth: 700, height: 2200, elevation: 0,
    mount: 'floor', solid: true,
    params: [num('fridgeHeight', 'Fridge height', 1800, 'mm', 1200, 2100), sel('style', 'Fridge', '2door', [['2door', 'Two-door (freezer below)'], ['side', 'Side-by-side'], ['single', 'Single door']]), bool('panels', 'Side panels (housing)', true), HANDLE],
    slots: [S.appliance('stainless-steel', 'Fridge finish'), S.carcass(), S.front(), S.handle()],
    note: 'Leave 50–100 mm around the fridge for ventilation. Typical 2-door fridge 600–700 wide, 1700–1850 tall.',
  },
  {
    kind: 'cooker-hood', label: 'Cooker hood', group: 'Kitchen', width: 900, depth: 500, height: 900, elevation: 1550,
    mount: 'wall', solid: false,
    params: [sel('style', 'Style', 'chimney', [['chimney', 'Chimney (canopy + flue cover)'], ['slimline', 'Slimline / integrated']])],
    slots: [S.appliance('stainless-steel', 'Hood finish'), S.glass()],
    note: 'Bottom 650–750 mm above a gas hob (about 1550–1650 AFFL). Width at least the hob width.',
  },
  // ---- Wardrobe & storage ----------------------------------------------------------------------
  {
    kind: 'wardrobe', label: 'Wardrobe', group: 'Wardrobe & storage', width: 1800, depth: 600, height: 2400, elevation: 0,
    mount: 'floor', solid: true,
    params: [
      sel('doors', 'Doors', 'swing', [['swing', 'Swing (hinged)'], ['sliding', 'Sliding']]),
      LEAVES, num('topCabinet', 'Top cabinet (0 = none)', 0, 'mm', 0, 900),
      num('plinth', 'Plinth', 80, 'mm', 0, 200), HANDLE,
    ],
    slots: [S.carcass(), S.front('laminate-oak'), S.plinth('laminate-oak'), S.handle()],
    note: 'Depth 600 (550 min for hangers). Swing leaves ≤ 600; sliding 2–3 panels. Full height to the ceiling or with a top cabinet.',
  },
  {
    kind: 'walk-in', label: 'Walk-in open shelving', group: 'Wardrobe & storage', width: 2000, depth: 500, height: 2200, elevation: 0,
    mount: 'floor', solid: true,
    params: [num('bays', 'Bays (0 = auto)', 0, '', 0, 10, 1), num('shelves', 'Shelves per bay', 1, '', 0, 8, 1), bool('rods', 'Hanging rods', true)],
    slots: [S.carcass('laminate-oak'), S.frame('metal-black')],
    note: 'Open shelving 450–550 deep; hanging rod at about 1700 (long) or 1000 + 2000 (double hang).',
  },
  {
    kind: 'tv-console', label: 'TV console', group: 'Wardrobe & storage', width: 1800, depth: 400, height: 350, elevation: 250,
    mount: 'floor', solid: true,
    params: [bool('floating', 'Floating (wall-hung)', true), LEAVES, sel('handle', 'Handle style', 'none', HANDLE.options!), bool('niche', 'Open centre niche', true)],
    slots: [S.carcass('laminate-oak'), S.front('laminate-oak'), S.handle()],
    note: 'Depth 350–450. Floating consoles typically 200–300 off the floor, top at 500–600.',
  },
  {
    kind: 'shelving', label: 'Feature shelving', group: 'Wardrobe & storage', width: 1200, depth: 300, height: 1800, elevation: 300,
    mount: 'wall', solid: false,
    params: [num('shelves', 'Shelves', 4, '', 1, 12, 1), num('thickness', 'Shelf thickness', 25, 'mm', 12, 60, 1), bool('sides', 'Side panels', true)],
    slots: [S.carcass('laminate-walnut', 'Shelves')],
    note: 'Shelves 250–350 deep, about 350 apart.',
  },
  {
    kind: 'shoe-cabinet', label: 'Shoe cabinet', group: 'Wardrobe & storage', width: 900, depth: 380, height: 1100, elevation: 150,
    mount: 'floor', solid: true,
    params: [LEAVES, HANDLE],
    slots: [S.carcass(), S.front('laminate-white'), S.handle(), S.top('laminate-oak', 'Top')],
    note: 'Depth 350–400, height 1000–1200 (or full height). Raised 150 for slippers underneath.',
  },
  {
    kind: 'desk', label: 'Study table / built-in desk', group: 'Wardrobe & storage', width: 1200, depth: 600, height: 750, elevation: 0,
    mount: 'floor', solid: true,
    params: [num('thickness', 'Top thickness', 25, 'mm', 12, 60, 1), bool('pedestal', 'Drawer pedestal', true), sel('support', 'Support', 'panel', [['panel', 'Side panel'], ['floating', 'Floating (wall-fixed)']]), HANDLE],
    slots: [S.top('laminate-oak', 'Desk top'), S.carcass(), S.front(), S.handle()],
    note: 'Desk top 720–760 AFFL, 550–600 deep.',
  },
  {
    kind: 'platform-bed', label: 'Platform bed (storage)', group: 'Wardrobe & storage', width: 1600, depth: 2100, height: 400, elevation: 0,
    mount: 'floor', solid: true,
    params: [bool('drawers', 'Storage drawers', true), bool('mattress', 'Show mattress', true), num('headboard', 'Headboard (0 = none)', 0, 'mm', 0, 1500)],
    slots: [S.carcass('laminate-oak'), S.front('laminate-oak'), S.cushion('fabric-mattress', 'Mattress')],
    note: 'Queen 1600 × 2000 mattress (+100). Platform 300–450 high.',
  },
  {
    kind: 'bay-seat', label: 'Bay window seat', group: 'Wardrobe & storage', width: 1800, depth: 600, height: 450, elevation: 0,
    mount: 'floor', solid: true,
    params: [bool('drawers', 'Drawers', true), bool('cushion', 'Seat cushion', true)],
    slots: [S.carcass(), S.front(), S.top('laminate-oak', 'Seat top'), S.cushion()],
    note: 'Built over the bay ledge: seat 450 high, 500–600 deep.',
  },
  {
    kind: 'drawer-unit', label: 'Chest of drawers', group: 'Wardrobe & storage', width: 800, depth: 450, height: 900, elevation: 0,
    mount: 'floor', solid: true,
    params: [num('drawers', 'Drawers per column', 4, '', 1, 10, 1), num('columns', 'Columns', 1, '', 1, 4, 1), num('plinth', 'Plinth', 60, 'mm', 0, 200), HANDLE],
    slots: [S.carcass(), S.front('laminate-oak'), S.plinth('laminate-oak'), S.handle()],
    note: 'Built-in drawers 400–500 deep; 4–5 drawers in 900–1200 height. Columns of 400–600 wide.',
  },
  // ---- Bathroom --------------------------------------------------------------------------------
  {
    kind: 'vanity', label: 'Vanity cabinet + basin', group: 'Bathroom', width: 800, depth: 480, height: 500, elevation: 350,
    mount: 'wall', solid: true, wet: true,
    params: [sel('basin', 'Basin', 'vessel', [['vessel', 'Top-mount (vessel)'], ['undermount', 'Under-mount'], ['none', 'None']]), num('basinAt', 'Basin at (0 = middle)', 0, 'mm', 0, 3000), sel('fronts', 'Fronts', 'drawers', [['drawers', '2 drawers'], ['doors', 'Doors']]), sel('handle', 'Handle style', 'jpull', HANDLE.options!), num('topThickness', 'Top thickness', 20, 'mm', 12, 50, 2)],
    slots: [S.carcass(), S.front('laminate-oak'), S.top('solid-surface-white', 'Vanity top'), S.ceramic(), S.tap(), S.handle()],
    note: 'Wall-hung, 450–500 deep, top at 800–850 AFFL.',
  },
  {
    kind: 'mirror-cabinet', label: 'Mirror cabinet', group: 'Bathroom', width: 800, depth: 140, height: 700, elevation: 1150,
    mount: 'wall', solid: true, wet: true,
    params: [LEAVES, bool('led', 'LED strip underneath', true)],
    slots: [S.carcass(), S.mirror()],
    note: 'Depth 120–150, centred at about eye height (1500–1600).',
  },
  {
    kind: 'mirror', label: 'Wall mirror', group: 'Bathroom', width: 700, depth: 20, height: 900, elevation: 1050,
    mount: 'wall', solid: false,
    params: [sel('shape', 'Shape', 'rect', [['rect', 'Rectangle'], ['round', 'Round / pill']])],
    slots: [S.mirror(), S.frame('metal-black')],
    note: 'Top at about 1950 AFFL.',
  },
  {
    kind: 'wc', label: 'WC', group: 'Bathroom', width: 380, depth: 540, height: 400, elevation: 0,
    mount: 'floor', solid: true, wet: true,
    params: [sel('type', 'Type', 'wall-hung', [['wall-hung', 'Wall-hung + concealed cistern'], ['floor', 'Floor-mounted close-coupled']]), num('flushAt', 'Flush plate AFFL', 1050, 'mm', 700, 1400)],
    slots: [S.ceramic(), S.frame('metal-chrome')],
    note: 'Wall-hung pan 360 × 540, rim at 400 AFFL; close-coupled 380 × 680 incl. cistern. Keep 200 to the side wall and 600 clear in front.',
  },
  {
    kind: 'basin', label: 'Basin (wall-hung / pedestal)', group: 'Bathroom', width: 500, depth: 420, height: 850, elevation: 0,
    mount: 'wall', solid: true, wet: true,
    params: [sel('type', 'Type', 'wall-hung', [['wall-hung', 'Wall-hung'], ['pedestal', 'Pedestal']])],
    slots: [S.ceramic(), S.tap()],
    note: 'Rim at about 850 AFFL.',
  },
  {
    kind: 'shower', label: 'Shower screen + mixer', group: 'Bathroom', width: 1200, depth: 900, height: 2000, elevation: 0,
    mount: 'floor', solid: false, wet: true,
    params: [
      sel('layout', 'Screen layout', 'straight', [['straight', 'Straight (wall to wall)'], ['corner', 'Corner (front + right return)'], ['none', 'No screen (open)']]),
      sel('door', 'Door', 'swing', [['fixed', 'Fixed panel (walk-in)'], ['swing', 'Hinged door'], ['sliding', 'Sliding']]),
      num('glass', 'Glass thickness', 10, 'mm', 6, 12, 1),
      bool('mixer', 'Mixer + rain shower', true), num('mixerAt', 'Mixer at (0 = middle)', 0, 'mm', 0, 3000),
      num('rainHead', 'Rain head size', 250, 'mm', 150, 400),
      sel('drain', 'Drain', 'linear', [['linear', 'Linear drain'], ['trap', 'Floor trap'], ['none', 'None']]),
    ],
    slots: [S.glass(), S.frame(), S.tap()],
    note: '8–10 mm tempered glass, 2000 high. Mixer at about 1100, rain head at 2100–2200 AFFL. Footprint is the shower area.',
  },
  {
    kind: 'bathtub', label: 'Bathtub (built-in)', group: 'Bathroom', width: 1700, depth: 750, height: 560, elevation: 0,
    mount: 'floor', solid: true, wet: true,
    params: [bool('filler', 'Wall spout + mixer', true)],
    slots: [S.ceramic('ceramic-white', 'Bath (acrylic)'), S.carcass('ceramic-white'), S.tap()],
    note: '1500–1700 × 700–750, rim at 560–600.',
  },
  {
    kind: 'towel-rail', label: 'Towel rail', group: 'Bathroom', width: 600, depth: 80, height: 40, elevation: 1200,
    mount: 'wall', solid: false, wet: true,
    params: [sel('style', 'Style', 'double', [['single', 'Single bar'], ['double', 'Double bar'], ['ladder', 'Heated ladder']])],
    slots: [S.tap('metal-chrome')],
    note: 'Bar at 1100–1300 AFFL.',
  },
  {
    kind: 'floor-trap', label: 'Floor trap / linear drain', group: 'Bathroom', width: 150, depth: 150, height: 5, elevation: 0,
    mount: 'floor', solid: false, wet: true,
    params: [sel('style', 'Style', 'trap', [['trap', 'Square floor trap'], ['linear', 'Linear drain']])],
    slots: [S.tap('stainless-steel')],
    note: 'Fall the floor 1:100 towards the trap.',
  },
  // ---- Services --------------------------------------------------------------------------------
  {
    kind: 'aircon', label: 'Aircon fan coil (wall-mounted)', group: 'Appliances & services', width: 900, depth: 230, height: 300, elevation: 2050,
    mount: 'wall', solid: true,
    params: [],
    slots: [S.body()],
    note: 'Fan coil 800–1100 × 290–320 × 220–250, top at least 50–100 below the ceiling (about 2200–2350 AFFL).',
  },
  {
    kind: 'water-heater', label: 'Water heater', group: 'Appliances & services', width: 700, depth: 400, height: 400, elevation: 2150,
    mount: 'ceiling', solid: true, wet: true,
    params: [sel('type', 'Type', 'storage', [['storage', 'Storage (horizontal, near ceiling)'], ['instant', 'Instant (in shower)']])],
    slots: [S.body()],
    note: 'Horizontal storage heater 25–40 L hung under the bathroom ceiling, or an instant heater at about 1500.',
  },
  {
    kind: 'washer', label: 'Washing machine / dryer', group: 'Appliances & services', width: 600, depth: 600, height: 850, elevation: 0,
    mount: 'floor', solid: true,
    params: [sel('type', 'Type', 'washer', [['washer', 'Front-load washer'], ['dryer', 'Dryer'], ['stack', 'Washer + dryer stacked']])],
    slots: [S.body(), S.glass()],
    note: 'Front-loaders are about 600 × 600 × 850. Leave 20–30 mm each side and about 100 behind for hoses; stacked pair about 1700 tall.',
  },
  // ---- Custom ----------------------------------------------------------------------------------
  {
    kind: 'custom', label: 'Custom cabinet', group: 'Custom', width: 900, depth: 450, height: 900, elevation: 0,
    mount: 'floor', solid: true,
    params: [
      sel('fronts', 'Fronts', 'doors', [['doors', 'Doors'], ['drawers', 'Drawers'], ['glass', 'Glass doors'], ['open', 'Open shelves'], ['panel', 'Plain block (appliance or mock-up)']]),
      num('count', 'Doors / drawers (0 = auto)', 0, '', 0, 12, 1),
      num('shelves', 'Shelves inside', 2, '', 0, 10, 1),
      num('plinth', 'Plinth (0 = none)', 0, 'mm', 0, 200),
      HANDLE,
    ],
    slots: [S.carcass(), S.front(), S.plinth(), S.handle(), S.glass()],
    note: 'Any box you need: set its size, height above the floor and fronts. Save it to My carpentry to reuse it.',
  },
  // ---- Others ----------------------------------------------------------------------------------
  {
    kind: 'refuse-chute', label: 'Refuse chute', group: 'Others', width: 700, depth: 700, height: 2600, elevation: 0,
    mount: 'floor', solid: true, structure: true,
    params: [
      sel('hopper', 'Hopper (the flap you open)', 'front', [['front', 'On the front'], ['left', 'On the left side'], ['right', 'On the right side'], ['none', 'None (common chute outside the flat)']]),
      num('hopperAt', 'Hopper bottom AFFL', 800, 'mm', 300, 1400),
      num('hopperWidth', 'Hopper width', 400, 'mm', 250, 600),
      num('hopperHeight', 'Hopper height', 330, 'mm', 200, 500),
    ],
    slots: [
      { slot: 'carcass', label: 'Shaft walls', default: 'paint-white', categories: ['paint', 'tile', 'stone', 'concrete', 'laminate', 'other'] },
      S.appliance('stainless-steel', 'Hopper door'),
    ],
    note: 'The concrete rubbish shaft of an HDB flat, usually in the kitchen or service yard. It is part of the building and cannot be hacked or moved; set the height to your ceiling height. Shaft about 600–750 square, hopper about 400 × 330 at 800 AFFL.',
  },
  ...FURNITURE,
];

const BY_KIND = new Map(CATALOGUE.map((c) => [c.kind, c]));
export const catalogueEntry = (kind: BuiltInKind): CatalogueEntry => BY_KIND.get(kind)!;

/** A parameter value with its catalogue default. */
export function param<T extends ParamValue>(b: BuiltIn, key: string): T {
  if (key in b.params) return b.params[key] as T;
  const def = catalogueEntry(b.kind).params.find((p) => p.key === key);
  return def?.default as T;
}

/** The catalogue default material for a slot. */
export function slotDefault(b: Pick<BuiltIn, 'kind'>, slot: string): string {
  return catalogueEntry(b.kind).slots.find((s) => s.slot === slot)?.default ?? SLOT_FALLBACK[slot] ?? 'laminate-white';
}

/** Materials for parts a kind uses without exposing the slot (e.g. a J-pull channel on a bed). */
const SLOT_FALLBACK: Record<string, string> = {
  handle: 'metal-alu', frame: 'metal-chrome', tap: 'metal-chrome', top: 'quartz-white', front: 'laminate-white',
  carcass: 'carcass-white', plinth: 'laminate-white', ceramic: 'ceramic-white', mirror: 'mirror-silver', glass: 'glass-clear',
  sink: 'stainless-steel', appliance: 'stainless-steel', body: 'appliance-white', cushion: 'fabric-linen',
};

// ---- Frame and footprint ------------------------------------------------------------------------

/** Width axis u and front direction f in plan. */
export function frameOf(rotationDeg: number): { u: Vec2; f: Vec2 } {
  const r = (rotationDeg * Math.PI) / 180;
  const u = { x: Math.cos(r), y: Math.sin(r) };
  return { u, f: perp(u) };
}

/** Plan point at local (x along the width, z towards the front). */
export function localToPlan(b: Pick<BuiltIn, 'position' | 'rotation'>, x: number, z: number): Vec2 {
  const { u, f } = frameOf(b.rotation);
  return add(add(b.position, mul(u, x)), mul(f, z));
}

/** Footprint corners: back-left, back-right, front-right, front-left. */
export function footprint(b: Pick<BuiltIn, 'position' | 'rotation' | 'width' | 'depth'>): Vec2[] {
  return [localToPlan(b, 0, 0), localToPlan(b, b.width, 0), localToPlan(b, b.width, b.depth), localToPlan(b, 0, b.depth)];
}

export function centreOf(b: Pick<BuiltIn, 'position' | 'rotation' | 'width' | 'depth'>): Vec2 {
  return localToPlan(b, b.width / 2, b.depth / 2);
}

/** Position (back-left corner) that puts the footprint centre at `c`. */
export function positionForCentre(c: Vec2, rotation: number, width: number, depth: number): Vec2 {
  const { u, f } = frameOf(rotation);
  return sub(sub(c, mul(u, width / 2)), mul(f, depth / 2));
}

/** Plan → local (x along width, z towards front). */
export function planToLocal(b: Pick<BuiltIn, 'position' | 'rotation'>, p: Vec2): { x: number; z: number } {
  const { u, f } = frameOf(b.rotation);
  const d = sub(p, b.position);
  return { x: dot(d, u), z: dot(d, f) };
}

export function pointInBuiltin(b: BuiltIn, p: Vec2, margin = 0): boolean {
  const l = planToLocal(b, p);
  return l.x >= -margin && l.x <= b.width + margin && l.z >= -margin && l.z <= b.depth + margin;
}

/** Vertical extent above the finished floor. */
export const verticalRange = (b: BuiltIn): [number, number] => [b.elevation, b.elevation + b.height];

/** Separating-axis overlap test for two convex polygons; `shrink` ignores touching edges. */
export function convexOverlap(a: Vec2[], b: Vec2[], shrink = 1): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const e = sub(q, p);
      const L = Math.hypot(e.x, e.y);
      if (L < 1e-9) continue;
      const n = { x: -e.y / L, y: e.x / L };
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
      for (const v of a) { const t = dot(v, n); amin = Math.min(amin, t); amax = Math.max(amax, t); }
      for (const v of b) { const t = dot(v, n); bmin = Math.min(bmin, t); bmax = Math.max(bmax, t); }
      if (amax - shrink <= bmin || bmax - shrink <= amin) return false;
    }
  }
  return true;
}

// ---- Door leaves --------------------------------------------------------------------------------

/** Split [x0, x1] into `count` equal leaves (count 0 = fewest leaves no wider than maxLeaf). */
export function splitLeaves(x0: number, x1: number, maxLeaf = 600, count = 0): [number, number][] {
  const w = x1 - x0;
  if (w <= 0) return [];
  const n = count > 0 ? Math.round(count) : Math.max(1, Math.ceil(w / maxLeaf - 1e-6));
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([x0 + (w * i) / n, x0 + (w * (i + 1)) / n]);
  return out;
}

// ---- Walls: snapping and free runs --------------------------------------------------------------

export interface WallSnap {
  wallId: string;
  side: 'L' | 'R';
  rotation: number;
  position: Vec2;
  /** Along-wall extent of the finished face. */
  faceStart: number;
  faceEnd: number;
  /** Along-wall coordinate of the footprint centre. */
  along: number;
  ws: WallSolved;
}

const s = (side: 'L' | 'R') => (side === 'L' ? 1 : -1);

/** Rotation that puts the back of a unit against a wall face (front facing into the room). */
export function rotationForFace(ws: WallSolved, side: 'L' | 'R'): number {
  const u = side === 'L' ? ws.dir : mul(ws.dir, -1);
  return (Math.atan2(u.y, u.x) * 180) / Math.PI;
}

/** Back-left position for a unit of `width` centred at along-wall coordinate `along` on a face. */
export function positionOnFace(ws: WallSolved, side: 'L' | 'R', along: number, width: number): Vec2 {
  const face = add(add(ws.wall.a, mul(ws.dir, along)), mul(ws.normal, (s(side) * ws.wall.thickness) / 2));
  const u = side === 'L' ? ws.dir : mul(ws.dir, -1);
  return sub(face, mul(u, width / 2));
}

/**
 * Snap a unit (footprint centre `c`) back-against the nearest wall face when the centre is within
 * depth/2 + `tol` of that face. Keeps the unit on the face (clamped along it) and turns it to face
 * into the room.
 */
export function snapToWall(
  project: Project, levelId: string, c: Vec2, width: number, depth: number, tol: number, solved?: Map<string, WallSolved>,
): WallSnap | null {
  const walls = solved ?? solvePlan(project, levelId).walls;
  let best: { snap: WallSnap; score: number } | null = null;
  for (const ws of walls.values()) {
    for (const side of ['L', 'R'] as const) {
      const range = side === 'L' ? ws.leftRange : ws.rightRange;
      const f0 = Math.min(range[0], range[1]);
      const f1 = Math.max(range[0], range[1]);
      if (f1 - f0 < 50) continue;
      const rel = sub(c, ws.wall.a);
      const along = dot(rel, ws.dir);
      const off = dot(rel, ws.normal) * s(side) - ws.wall.thickness / 2; // distance in front of the face
      if (off < -ws.wall.thickness / 2 || off > depth / 2 + tol) continue;
      if (along < f0 - tol || along > f1 + tol) continue;
      const score = Math.abs(off - depth / 2);
      if (best && score >= best.score) continue;
      const half = width / 2;
      const a = f1 - f0 >= width ? Math.max(f0 + half, Math.min(f1 - half, along)) : (f0 + f1) / 2;
      best = {
        score,
        snap: { wallId: ws.wall.id, side, rotation: rotationForFace(ws, side), position: positionOnFace(ws, side, a, width), faceStart: f0, faceEnd: f1, along: a, ws },
      };
    }
  }
  return best?.snap ?? null;
}

/**
 * Free stretch of a wall face around `along`: the face minus doors, openings and windows whose
 * sill is below `topAFFL` (the unit would block them).
 */
export function freeRunAt(ws: WallSolved, side: 'L' | 'R', along: number, topAFFL: number, bottomAFFL = 0): [number, number] | null {
  const range = side === 'L' ? ws.leftRange : ws.rightRange;
  let lo = Math.min(range[0], range[1]);
  let hi = Math.max(range[0], range[1]);
  for (const o of ws.openings) {
    const blocks = o.sill < topAFFL && o.sill + o.height > bottomAFFL;
    if (!blocks) continue;
    const a = o.offset - o.width / 2 - 50; // frame / architrave
    const b = o.offset + o.width / 2 + 50;
    if (along >= a && along <= b) return null;
    if (b <= along) lo = Math.max(lo, b);
    if (a >= along) hi = Math.min(hi, a);
  }
  return hi - lo > 1 ? [lo, hi] : null;
}

export const MAX_DEFAULT_RUN = 3000;

/** Round to 5 mm: carpenters' drawings use whole millimetres; 5 keeps the numbers clean. */
const r5 = (v: number) => Math.round(v / 5) * 5;

/**
 * A new built-in of `kind` placed at plan point `p`, snapped to a nearby wall when there is one.
 * With a My carpentry `template`, its name, size, options and finishes are used as they are (no
 * run filling: the user chose the size).
 */
export function createBuiltin(
  kind: BuiltInKind, levelId: string, p: Vec2, project: Project, id: string, tol = 300, solved?: Map<string, WallSolved>,
  template?: BuiltInTemplate,
): BuiltIn {
  if (template) kind = template.kind;
  const c = catalogueEntry(kind);
  const b: BuiltIn = template
    ? {
        id, levelId, kind, name: template.name, position: { x: 0, y: 0 }, rotation: 0, width: template.width, depth: template.depth,
        height: template.height, elevation: template.elevation, materials: { ...template.materials }, params: { ...template.params }, phase: 'new',
      }
    : {
        id, levelId, kind, name: c.label, position: { x: 0, y: 0 }, rotation: 0, width: c.width, depth: c.depth, height: c.height,
        elevation: c.elevation, materials: {}, params: {}, phase: 'new',
      };
  const snap = c.free ? null : snapToWall(project, levelId, p, b.width, b.depth, tol, solved);
  if (!snap) {
    b.position = positionForCentre(p, 0, b.width, b.depth);
    b.position = { x: r5(b.position.x), y: r5(b.position.y) };
    return b;
  }
  b.wallId = snap.wallId;
  b.side = snap.side;
  b.rotation = snap.rotation;
  let along = snap.along;
  if (c.fillsRun && !template) {
    const run = freeRunAt(snap.ws, snap.side, dot(sub(p, snap.ws.wall.a), snap.ws.dir), b.elevation + b.height);
    if (run) {
      const len = run[1] - run[0];
      b.width = Math.max(300, Math.floor(Math.min(len, MAX_DEFAULT_RUN)));
      const pa = dot(sub(p, snap.ws.wall.a), snap.ws.dir);
      along = len <= MAX_DEFAULT_RUN ? (run[0] + run[1]) / 2 : Math.max(run[0] + b.width / 2, Math.min(run[1] - b.width / 2, pa));
      b.params = { sinkAt: Math.round(b.width * 0.75), hobAt: Math.round(b.width * 0.3) };
    }
  }
  if (kind === 'shower' && !template) {
    // A shower usually spans the room between two walls: fill the face if it is short.
    const len = snap.faceEnd - snap.faceStart;
    if (len <= 2000) {
      b.width = Math.floor(len);
      along = (snap.faceStart + snap.faceEnd) / 2;
    }
  }
  b.position = positionOnFace(snap.ws, snap.side, along, b.width);
  return b;
}

/** Rotate a built-in 90° clockwise (in plan) about its footprint centre. Detaches it from its wall. */
export function rotated90(b: BuiltIn): Pick<BuiltIn, 'position' | 'rotation'> {
  const c = centreOf(b);
  const rotation = ((b.rotation + 90 + 540) % 360) - 180;
  return { position: positionForCentre(c, rotation, b.width, b.depth), rotation };
}

/**
 * Move a built-in so its footprint centre is at `c`; snap back-against a wall when close.
 * Returns the new placement fields.
 */
export function movedTo(
  project: Project, b: BuiltIn, c: Vec2, tol: number, solved?: Map<string, WallSolved>,
): Pick<BuiltIn, 'position' | 'rotation' | 'wallId' | 'side'> {
  const snap = catalogueEntry(b.kind).free ? null : snapToWall(project, b.levelId, c, b.width, b.depth, tol, solved);
  if (snap) return { position: snap.position, rotation: snap.rotation, wallId: snap.wallId, side: snap.side };
  const pos = positionForCentre(c, b.rotation, b.width, b.depth);
  return { position: { x: Math.round(pos.x), y: Math.round(pos.y) }, rotation: b.rotation, wallId: undefined, side: undefined };
}

/** Is a built-in hung above head height (drawn dashed in plan)? */
export const isOverhead = (b: BuiltIn) => b.elevation >= 1200;

/** Short label written on a built-in in plans ('' for items whose symbol says enough). */
export function planLabel(b: BuiltIn): string {
  const map: Partial<Record<BuiltIn['kind'], string>> = {
    'kitchen-wall': '', 'cooker-hood': '', aircon: 'FCU', 'water-heater': 'WH', 'mirror-cabinet': '', mirror: '', vanity: 'VANITY', basin: '',
    bathtub: 'BATH', 'towel-rail': '', 'floor-trap': '',
    'kitchen-tall': 'TALL', fridge: 'FRIDGE', wardrobe: 'WARDROBE', 'walk-in': 'OPEN WARDROBE', 'tv-console': 'TV CONSOLE',
    'shoe-cabinet': 'SHOE CAB', desk: 'DESK', 'platform-bed': 'PLATFORM BED', 'bay-seat': 'BAY SEAT', shelving: 'SHELVES',
    'drawer-unit': 'DRAWERS', washer: 'WM', 'refuse-chute': 'REFUSE CHUTE',
  };
  if (b.kind === 'custom') return (b.name || 'Custom').toUpperCase();
  if (isLoose(b.kind)) return ''; // furniture is drawn as itself; a label on every chair would bury the plan
  return map[b.kind] ?? (b.kind === 'kitchen-base' || b.kind === 'wc' || b.kind === 'shower' ? '' : catalogueEntry(b.kind).label.toUpperCase());
}


/**
 * Sum of carpentry run lengths and counts, for the schedule. Loose furniture and decor are not
 * carpentry (nobody quotes for a vase): they are left out unless `loose` asks for them alone.
 */
export function builtinSchedule(project: Project, which: 'carpentry' | 'loose' = 'carpentry') {
  const rows = new Map<string, { label: string; count: number; lengthMm: number }>();
  for (const b of Object.values(project.builtins ?? {})) {
    if (isLoose(b.kind) !== (which === 'loose')) continue;
    const c = catalogueEntry(b.kind);
    if (c.structure) continue;
    // Custom items are listed under their own names; catalogue items by kind.
    const key = b.kind === 'custom' ? `custom:${b.name || c.label}` : b.kind;
    const r = rows.get(key) ?? { label: b.kind === 'custom' ? b.name || c.label : c.label, count: 0, lengthMm: 0 };
    r.count += 1;
    r.lengthMm += b.width;
    rows.set(key, r);
  }
  return [...rows.entries()].map(([kind, r]) => ({ kind, ...r }));
}
