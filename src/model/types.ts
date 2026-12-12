// Core data model. All lengths are millimetres. Plan coordinates: x to the right, y downwards
// (screen convention). In 3D, plan (x, y) maps to world (x, y) => three.js (X = x, Z = y), Y is up.
import { z } from 'zod';
import { upgradeDaylight, upgradeLibrary, upgradeSchemes } from './legacy';
import { MATERIAL_LIBRARY } from './presets';
import { BuiltIn, BuiltInTemplate } from './builtinSchema';
export { BuiltIn, BuiltInKind, BuiltInTemplate } from './builtinSchema';

export const Vec2 = z.object({ x: z.number(), y: z.number() });
export type Vec2 = z.infer<typeof Vec2>;

export const WallType = z.enum(['rc', 'lightweight', 'drywall', 'brick', 'glass', 'custom']);
export type WallType = z.infer<typeof WallType>;

/** Renovation phase of an element: existing stays, demolish is hacked away, new is built. */
export const Phase = z.enum(['existing', 'new', 'demolish']);
export type Phase = z.infer<typeof Phase>;

export const Wall = z.object({
  id: z.string(),
  levelId: z.string(),
  a: Vec2,
  b: Vec2,
  thickness: z.number().positive(),
  height: z.number().positive(),
  type: WallType,
  phase: Phase.default('existing'),
  /** Structural walls (RC, shelter) must not be hacked. */
  noHack: z.boolean().default(false),
});
export type Wall = z.infer<typeof Wall>;

export const OpeningKind = z.enum(['door', 'window', 'opening']);
export type OpeningKind = z.infer<typeof OpeningKind>;

export const DoorStyle = z.enum(['swing', 'sliding', 'pocket', 'bifold', 'double', 'main']);
export const WindowStyle = z.enum(['casement', 'sliding', 'fixed', 'tophung']);

export const Opening = z.object({
  id: z.string(),
  wallId: z.string(),
  kind: OpeningKind,
  style: z.string().default('swing'),
  /** Distance along the wall from wall.a to the opening centre, mm. */
  offset: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  /** Height of the bottom of the opening above the floor. 0 for doors. */
  sill: z.number().min(0),
  /** Door hinge side / swing direction. */
  flipX: z.boolean().default(false),
  flipY: z.boolean().default(false),
  /** Visible light transmittance of the glazing, 0..1 (windows). */
  glassTransmittance: z.number().min(0).max(1).default(0.7),
  frameMaterialId: z.string().optional(),
  leafMaterialId: z.string().optional(),
  /** Glazing type (windows, glass doors). Sets the look; glassTransmittance sets the light through. */
  glass: z.enum(['clear', 'low-e', 'tinted-grey', 'tinted-bronze', 'frosted', 'reflective']).default('clear'),
  /** Pane divisions (mullions/transoms). 0 = automatic from the style and width. */
  panesX: z.number().int().min(0).max(12).default(0),
  panesY: z.number().int().min(0).max(8).default(0),
  /** Visible frame face width, mm. */
  frameWidth: z.number().min(20).max(150).default(50),
});
export type Opening = z.infer<typeof Opening>;

export const Room = z.object({
  id: z.string(),
  levelId: z.string(),
  name: z.string(),
  /** A point inside the room; the room outline is found from the walls around it. */
  seed: Vec2,
  ceilingHeight: z.number().positive(),
  /** Height of the finished floor above the level datum (step-downs in wet areas are negative). */
  floorOffset: z.number().default(0),
  /** Skirting along the walls (gaps left at doors and openings). Height 0 = none. */
  skirting: z.object({
    height: z.number().min(0), depth: z.number().min(0), materialId: z.string(),
    /** Shape of the top edge: square, a 45° bevel, a rounded-over top, or a stepped classic moulding. */
    profile: z.enum(['flat', 'bevel', 'round', 'classic']).default('flat'),
  })
    .default({ height: 80, depth: 12, materialId: 'skirting-white', profile: 'flat' }),
});
export type Room = z.infer<typeof Room>;

export const Level = z.object({
  id: z.string(),
  name: z.string(),
  elevation: z.number(),
  defaultHeight: z.number().positive(),
});
export type Level = z.infer<typeof Level>;

export const MaterialCategory = z.enum([
  'paint', 'tile', 'stone', 'timber', 'vinyl', 'laminate', 'wallpaper', 'fabric',
  'metal', 'glass', 'concrete', 'plastic', 'other',
]);
export type MaterialCategory = z.infer<typeof MaterialCategory>;

export const PatternType = z.enum([
  'none', 'stack', 'bond-half', 'bond-third', 'herringbone', 'chevron', 'basketweave', 'vertical-stack',
]);
export type PatternType = z.infer<typeof PatternType>;

export const Material = z.object({
  id: z.string(),
  name: z.string(),
  category: MaterialCategory,
  brand: z.string().optional(),
  code: z.string().optional(),
  /** Base colour, sRGB hex. When a texture is present it is multiplied by this (usually white). */
  color: z.string(),
  /** Light reflectance value 0..100 (paints). When set, it overrides the colour's luminance. */
  lrv: z.number().min(0).max(100).optional(),
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1).default(0),
  /** Clear-coat for polished tiles and lacquers. */
  clearcoat: z.number().min(0).max(1).default(0),
  /** Fraction of light passing straight through (sheer fabric 0.5-0.7, light-filtering 0.1-0.3, blackout 0). */
  openness: z.number().min(0).max(1).default(0),
  /** Albedo texture as a data URL or asset path. Represents ONE tile/plank/repeat unless pattern=none. */
  map: z.string().optional(),
  normalMap: z.string().optional(),
  roughnessMap: z.string().optional(),
  /** Real-world size of one texture repeat (or one tile when a pattern is used), mm. */
  sizeW: z.number().positive().default(1000),
  sizeH: z.number().positive().default(1000),
  pattern: PatternType.default('none'),
  groutWidth: z.number().min(0).default(2),
  groutColor: z.string().default('#bdb8ae'),
  /** Per-tile brightness variation 0..1. */
  variation: z.number().min(0).max(1).default(0.04),
  rotation: z.number().default(0),
  price: z.number().optional(),
  priceUnit: z.enum(['m2', 'piece', 'litre', 'm']).optional(),
  supplier: z.string().optional(),
  notes: z.string().optional(),
});
export type Material = z.infer<typeof Material>;

export const LightKind = z.enum(['downlight', 'spot', 'pendant', 'ceiling', 'wall', 'strip', 'track', 'lamp']);
export type LightKind = z.infer<typeof LightKind>;

export const Light = z.object({
  id: z.string(),
  levelId: z.string(),
  name: z.string().default(''),
  kind: LightKind,
  position: Vec2,
  /** Height of the light's emitting point above the finished floor, mm. Undefined = at ceiling. */
  elevation: z.number().optional(),
  /** End point for linear lights (LED strips). */
  end: Vec2.optional(),
  lumens: z.number().min(0),
  /** For strips: lumens per metre is lumens / length. */
  cct: z.number().min(1500).max(10000),
  cri: z.number().min(0).max(100).default(90),
  beamAngle: z.number().min(1).max(360),
  dimmer: z.number().min(0).max(1).default(1),
  on: z.boolean().default(true),
  /** IES profile text, if supplied by the manufacturer. */
  ies: z.string().optional(),
  iesName: z.string().optional(),
  groupId: z.string().optional(),
  /** Physical diameter of the fitting, mm (for drawing and soft-shadow size). */
  size: z.number().positive().default(90),
});
export type Light = z.infer<typeof Light>;

export const SurfaceKey = z.string(); // `wall:<id>:L|R`, `room:<id>:floor|ceiling`, `opening:<id>:frame|leaf`, `object:<id>:<part>`


export const ToneMap = z.enum(['neutral', 'agx', 'aces']);

/**
 * Natural light: the time of day, the weather and which way the home faces. Part of a design, so
 * each preset keeps its own (a morning scheme and an evening scheme can sit side by side).
 */
export const Weather = z.enum(['sunny', 'partly', 'overcast']);
export type Weather = z.infer<typeof Weather>;
export const Daylight = z.object({
  /** Hour of day, 0..24 (e.g. 9.5 = 9:30 am). After sunset the home is lit by its fittings only. */
  hour: z.number().min(0).max(24).default(10),
  weather: Weather.default('sunny'),
  /** Degrees clockwise from plan-up to north (which way the home faces). */
  northAngle: z.number().default(0),
});
export type Daylight = z.infer<typeof Daylight>;
export const DAYLIGHT_DEFAULT: Daylight = { hour: 10, weather: 'sunny', northAngle: 0 };

/**
 * Where daylight was kept before it became part of a design (inside the camera settings, and
 * switched off in the app at the time). Still read, for the home's facing, and still written, so
 * a file saved now opens in an older Renovue.
 */
const LegacyDaylight = z.object({
  enabled: z.boolean(),
  hour: z.number().min(0).max(24),
  northAngle: z.number(),
  sky: z.enum(['sunny', 'cloudy']),
});
const LEGACY_DAYLIGHT = { enabled: true, hour: 19.5, northAngle: 0, sky: 'sunny' as const };

/** Camera settings: how the picture is exposed and balanced. Not part of a design. */
export const Environment = z.object({
  /** Not used any more: see Project.daylight. */
  daylight: LegacyDaylight.default(LEGACY_DAYLIGHT),
  exposureMode: z.enum(['auto', 'manual']),
  /** Manual exposure, EV100. */
  ev100: z.number(),
  toneMapping: ToneMap,
  /**
   * White balance: 'auto' adapts partly to the dominant light (as the eye does), or a fixed
   * camera white in kelvin (6500 = daylight neutral, so warm lamps look warm).
   */
  whiteBalance: z.union([z.literal('auto'), z.number().min(2000).max(10000)]).default('auto'),
  /** Approximate indirect light in the real-time view (the path tracer is always physically based). */
  /** No longer used on WebGPU (the room probe measures bounce light); kept so old files open, and as the strength of the flat fallback. */
  realtimeBounce: z.number().min(0).max(1),
});
export type Environment = z.infer<typeof Environment>;

export const SavedView = z.object({
  id: z.string(),
  name: z.string(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  target: z.tuple([z.number(), z.number(), z.number()]),
  fov: z.number(),
  ortho: z.boolean().default(false),
});
export type SavedView = z.infer<typeof SavedView>;

/**
 * A rendered photo (Render photo), kept with the project so it can be looked at again later. The
 * picture is a JPEG data URL here and a real image file inside the .reno container.
 */
export const Photo = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.number(),
  width: z.number(),
  height: z.number(),
  src: z.string(),
  /** The preset it was taken in, by name (the preset may since have been renamed or deleted). */
  presetName: z.string().optional(),
});
export type Photo = z.infer<typeof Photo>;

/** A picture on the reference board (see model/references.ts): a data URL here, an image file inside .reno. */
export const ReferenceImage = z.object({
  id: z.string(),
  name: z.string(),
  src: z.string(),
  width: z.number(),
  height: z.number(),
  addedAt: z.number(),
});
export type ReferenceImage = z.infer<typeof ReferenceImage>;

/** One colour of the colour scheme on the reference board. */
export const ReferenceSwatch = z.object({
  id: z.string(),
  /** What it is for: "Walls", "Feature wall", a paint code. */
  name: z.string().default(''),
  /** sRGB hex, '#rrggbb'. */
  color: z.string(),
  /** The picture it was picked from, by name. */
  source: z.string().optional(),
});
export type ReferenceSwatch = z.infer<typeof ReferenceSwatch>;

/**
 * A design preset: a stored copy of the whole design (everything in the project except its name
 * and the presets themselves), with the camera and a thumbnail from when it was saved. Users keep
 * several and switch between them to compare options.
 */
export const DesignPreset = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  camera: z.object({
    position: z.tuple([z.number(), z.number(), z.number()]),
    target: z.tuple([z.number(), z.number(), z.number()]),
    fov: z.number(),
    ortho: z.boolean().default(false),
  }).optional(),
  /** JPEG data URL of the 3D view (stored as an image file inside .reno). */
  thumbnail: z.string().optional(),
  /** The design: a Project without name / presets / activePresetId. Validated when applied. */
  design: z.record(z.string(), z.unknown()),
});
export type DesignPreset = z.infer<typeof DesignPreset>;

export const ElectricalKind = z.enum([
  'socket-13a', 'socket-13a-twin', 'socket-usb', 'socket-15a', 'switch-1g', 'switch-2g', 'switch-3g',
  'isolator-20a', 'water-heater', 'cooker', 'aircon', 'data', 'tv', 'doorbell', 'smoke', 'thermostat',
]);
export type ElectricalKind = z.infer<typeof ElectricalKind>;

export const ElectricalPoint = z.object({
  id: z.string(),
  levelId: z.string(),
  kind: ElectricalKind,
  wallId: z.string().optional(),
  /** Which side of the wall (L/R) the point faces. */
  side: z.enum(['L', 'R']).default('L'),
  /** Along-wall offset from wall.a when wall-mounted, else plan position. */
  offset: z.number().default(0),
  position: Vec2.optional(),
  /** Height of the centre above finished floor (AFFL), mm. */
  elevation: z.number(),
  /** Light ids controlled by a switch. */
  controls: z.array(z.string()).default([]),
  label: z.string().default(''),
});
export type ElectricalPoint = z.infer<typeof ElectricalPoint>;

/** Parametric objects: built-ins, fixtures, furniture. */
export const ObjectKind = z.string();
export const SceneObject = z.object({
  id: z.string(),
  levelId: z.string(),
  kind: ObjectKind,
  name: z.string(),
  position: Vec2,
  elevation: z.number().default(0),
  /** Rotation in degrees about the vertical axis (clockwise in plan). */
  rotation: z.number().default(0),
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().positive(),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  phase: Phase.default('new'),
});
export type SceneObject = z.infer<typeof SceneObject>;

/**
 * False ceiling design for one room (gypsum board on a suspended frame).
 * - flat: the whole ceiling dropped to `height`.
 * - perimeter: a band `band` wide around every wall at `height`, the centre stays at slab level.
 * - lbox: a band along the chosen walls only (hides aircon trunking, forms a curtain pelmet).
 * - island: a dropped panel in the middle, `band` in from the walls.
 * A cove (perimeter / lbox / island) is an upturned lip on the band edge hiding an LED strip
 * that washes the upper ceiling.
 */
export const Ceiling = z.object({
  id: z.string(),
  roomId: z.string(),
  kind: z.enum(['flat', 'perimeter', 'lbox', 'island']),
  /** Underside of the false ceiling above the finished floor, mm. */
  height: z.number().positive(),
  /** Band width (perimeter / lbox) or inset from the walls (island), mm. */
  band: z.number().min(100).default(600),
  /** Wall ids the L-box runs along (lbox only). */
  walls: z.array(z.string()).default([]),
  cove: z.boolean().default(false),
  /** Height of the cove lip above the band, mm. */
  coveLip: z.number().min(50).default(120),
  /** Hidden LED strip in the cove. */
  coveLumensPerM: z.number().min(0).default(800),
  coveCct: z.number().min(1800).max(8000).default(3000),
  coveOn: z.boolean().default(true),
  materialId: z.string().default('paint-ceiling'),
});
export type Ceiling = z.infer<typeof Ceiling>;

/** Wall feature on one face of a wall: a finish zone or a built-up treatment. */
export const WallFeature = z.object({
  id: z.string(),
  wallId: z.string(),
  side: z.enum(['L', 'R']),
  kind: z.enum(['finish', 'slats', 'fluted', 'panelled', 'shelf']),
  /** Along-wall extent from wall.a, mm. */
  start: z.number(),
  end: z.number(),
  /** Vertical extent above the floor, mm. */
  bottom: z.number().min(0),
  top: z.number().positive(),
  /** Projection from the wall face, mm (finish thickness, slat depth, panel depth). */
  depth: z.number().min(0).default(10),
  materialId: z.string(),
  /** Backing behind slats / grooves. */
  backMaterialId: z.string().optional(),
  /** Slat or flute width, mm. */
  module: z.number().positive().default(40),
  /** Gap between slats, mm. */
  gap: z.number().min(0).default(20),
  /** Panelled: number of panels across and down. */
  panelsX: z.number().int().min(1).default(3),
  panelsY: z.number().int().min(1).default(1),
  /** LED strip along the top edge (backlit feature). */
  ledLumensPerM: z.number().min(0).default(0),
  ledCct: z.number().default(3000),
  label: z.string().default(''),
});
export type WallFeature = z.infer<typeof WallFeature>;

export const TreatmentKind = z.enum(['curtain', 'sheer', 'day-night', 'roller', 'zebra', 'venetian', 'vertical', 'roman']);
export type TreatmentKind = z.infer<typeof TreatmentKind>;

/** Curtains and blinds dressing an opening. */
export const WindowTreatment = z.object({
  id: z.string(),
  openingId: z.string(),
  kind: TreatmentKind,
  /** Ceiling track (floor-length) or mounted just above the window. */
  mount: z.enum(['ceiling', 'wall', 'recess']).default('ceiling'),
  /** Curtains: to floor or to sill. */
  drop: z.enum(['floor', 'sill']).default('floor'),
  /** Extra width each side of the opening, mm. */
  overlap: z.number().min(0).default(150),
  /** 0 = fully closed, 1 = fully open (drawn back / raised). */
  open: z.number().min(0).max(1).default(0.7),
  /** Venetian / vertical slat tilt, degrees (0 = open, 80 = nearly shut). */
  tilt: z.number().min(0).max(85).default(20),
  materialId: z.string(),
  /** Second layer for day-night curtains (the sheer). */
  sheerMaterialId: z.string().default('fabric-sheer-white'),
  /** Which side of the wall it hangs on; defaults to the room side. */
  side: z.enum(['auto', 'L', 'R']).default('auto'),
});
export type WindowTreatment = z.infer<typeof WindowTreatment>;

const ProjectShape = z.object({
  /**
   * 2: adds builtinTemplates and the drawer-unit, washer and custom built-ins.
   * 3: schemes removed; finishes live in `surfaces` (see model/legacy.ts).
   * Older data (recovery copies, presets, old files) is read and upgraded in place.
   */
  schema: z.union([z.literal(1), z.literal(2), z.literal(3)]).transform((): 3 => 3),
  name: z.string(),
  units: z.literal('mm'),
  levels: z.array(Level),
  walls: z.record(z.string(), Wall),
  openings: z.record(z.string(), Opening),
  rooms: z.record(z.string(), Room),
  materials: z.record(z.string(), Material),
  /** The version of the built-in material library this project has been given (see legacy.ts). */
  materialLibrary: z.number().default(MATERIAL_LIBRARY),
  lights: z.record(z.string(), Light),
  electrical: z.record(z.string(), ElectricalPoint).default({}),
  objects: z.record(z.string(), SceneObject).default({}),
  ceilings: z.record(z.string(), Ceiling).default({}),
  features: z.record(z.string(), WallFeature).default({}),
  treatments: z.record(z.string(), WindowTreatment).default({}),
  builtins: z.record(z.string(), BuiltIn).default({}),
  /** The user's own carpentry items ("My carpentry"), placed like catalogue items. */
  builtinTemplates: z.record(z.string(), BuiltInTemplate).default({}),
  /** The finish on each surface: surface key -> material id ('' = deliberately bare). */
  surfaces: z.record(z.string(), z.string()).default({}),
  /** Time of day, weather and facing. Files from before this get a sunny mid-morning. */
  daylight: Daylight.default(DAYLIGHT_DEFAULT),
  environment: Environment,
  views: z.array(SavedView).default([]),
  presets: z.array(DesignPreset).default([]),
  /** Rendered photos, newest first. They belong to the file, not to any one preset. */
  photos: z.array(Photo).default([]),
  /**
   * The reference board: pictures and a colour scheme to look at while drawing. They belong to the
   * file, not to any one preset. Files from before this have an empty board.
   */
  references: z.object({ images: z.array(ReferenceImage).default([]), swatches: z.array(ReferenceSwatch).default([]) })
    .default({ images: [], swatches: [] }),
  /** The preset the current design was last loaded from or saved to. */
  activePresetId: z.string().optional(),
  /** Optional background reference image for the plan (visual only). */
  underlay: z
    .object({ src: z.string(), x: z.number(), y: z.number(), mmPerPx: z.number(), opacity: z.number() })
    .optional(),
});
/** A project, with data from older versions (schemes) upgraded on the way in. */
export const Project = z.preprocess((raw) => upgradeLibrary(upgradeDaylight(upgradeSchemes(raw))), ProjectShape);
export type Project = z.infer<typeof ProjectShape>;
