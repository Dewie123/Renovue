// Core data model. All lengths are millimetres. Plan coordinates: x to the right, y downwards
// (screen convention). In 3D, plan (x, y) maps to world (x, y) => three.js (X = x, Z = y), Y is up.
import { z } from 'zod';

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

export const Scheme = z.object({
  id: z.string(),
  name: z.string(),
  /** Surface key -> material id. */
  surfaces: z.record(z.string(), z.string()),
});
export type Scheme = z.infer<typeof Scheme>;

export const ToneMap = z.enum(['neutral', 'agx', 'aces']);

/** Natural light: a simple sun arc driven by a time-of-day slider. */
export const Daylight = z.object({
  enabled: z.boolean(),
  /** Hour of day, 0..24 (e.g. 9.5 = 9:30 am). */
  hour: z.number().min(0).max(24),
  /** Degrees clockwise from plan-up to north (which way the home faces). */
  northAngle: z.number(),
  sky: z.enum(['sunny', 'cloudy']),
});
export type Daylight = z.infer<typeof Daylight>;

/** Viewing conditions: indoor fixtures plus optional natural light through the windows. */
export const Environment = z.object({
  daylight: Daylight,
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

export const Ceiling = z.object({
  id: z.string(),
  levelId: z.string(),
  kind: z.enum(['flat', 'lbox', 'cove', 'bulkhead']),
  /** Outline polygon in plan. */
  points: z.array(Vec2).min(3),
  /** Height of the underside above floor. */
  height: z.number().positive(),
  /** Depth of the drop / box. */
  depth: z.number().positive(),
  /** Cove recess width for cove ceilings. */
  coveWidth: z.number().default(150),
});
export type Ceiling = z.infer<typeof Ceiling>;

export const Project = z.object({
  schema: z.literal(1),
  name: z.string(),
  units: z.literal('mm'),
  levels: z.array(Level),
  walls: z.record(z.string(), Wall),
  openings: z.record(z.string(), Opening),
  rooms: z.record(z.string(), Room),
  materials: z.record(z.string(), Material),
  lights: z.record(z.string(), Light),
  electrical: z.record(z.string(), ElectricalPoint).default({}),
  objects: z.record(z.string(), SceneObject).default({}),
  ceilings: z.record(z.string(), Ceiling).default({}),
  schemes: z.array(Scheme).min(1),
  activeSchemeId: z.string(),
  environment: Environment,
  views: z.array(SavedView).default([]),
  /** Optional background reference image for the plan (visual only). */
  underlay: z
    .object({ src: z.string(), x: z.number(), y: z.number(), mmPerPx: z.number(), opacity: z.number() })
    .optional(),
});
export type Project = z.infer<typeof Project>;
