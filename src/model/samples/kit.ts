// A small kit for writing a sample home in code: walls are given as plain lines and split
// themselves at every junction, doors and windows are placed by a plan point, carpentry is put
// against the wall face that looks towards a point, and a room's walls are painted in one call.
// Everything is in millimetres, x to the right and y down, as in the plan.
import type {
  BuiltIn, BuiltInKind, BuiltInTemplate, Ceiling, Daylight, ElectricalKind, ElectricalPoint, Light, LightKind, Material, Opening,
  Project, Room, TreatmentKind, Wall, WallFeature, WallType, WindowTreatment,
} from '../types';
import { DEFAULT_MATERIALS, ELECTRICAL_PRESETS, LIGHT_PRESETS, MATERIAL_LIBRARY, OPENING_DEFAULTS, SG, SKIRTING_DEFAULT } from '../presets';
import { catalogueEntry, positionForCentre, positionOnFace, rotationForFace } from '../builtins';
import { variantById } from '../furniture';
import { findFaces, roomOutline, solvePlan, type WallSolved } from '../../geometry/plan';
import { pointInPolygon } from '../../geometry/vec';

export const L1 = 'level-1';

export interface Pt { x: number; y: number }
/** A rectangle of the plan between wall centre lines. */
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });
export const mid = (r: Rect): Pt => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });

/** What to place: a catalogue kind or a ready-made variant ('v:...'), with anything to change. */
export interface Piece {
  w?: number; d?: number; h?: number; elev?: number;
  params?: BuiltIn['params'];
  materials?: BuiltIn['materials'];
  name?: string;
}

interface Seg { ax: number; ay: number; bx: number; by: number; type: WallType; thickness: number }

const WALL_T: Record<string, number> = { rc: 150, lightweight: 100, brick: 115, drywall: 100, glass: 12, custom: 100 };

export class Home {
  private segs: Seg[] = [];
  private n = 0;
  private solved: Map<string, WallSolved> | null = null;
  readonly p: Project;

  constructor(name: string, daylight: Daylight) {
    this.p = {
      schema: 3, name, units: 'mm',
      levels: [{ id: L1, name: 'Level 1', elevation: 0, defaultHeight: SG.ceilingHeight }],
      walls: {}, openings: {}, rooms: {},
      materials: Object.fromEntries(DEFAULT_MATERIALS.map((m) => [m.id, m])),
      materialLibrary: MATERIAL_LIBRARY,
      lights: {}, electrical: {}, objects: {}, ceilings: {}, features: {}, treatments: {}, builtins: {}, builtinTemplates: {},
      surfaces: {},
      daylight,
      environment: {
        daylight: { enabled: true, hour: daylight.hour, northAngle: daylight.northAngle, sky: 'sunny' },
        exposureMode: 'auto', ev100: 6, toneMapping: 'neutral', whiteBalance: 'auto', realtimeBounce: 1,
      },
      views: [], presets: [], photos: [], references: { images: [], swatches: [] },
    };
  }

  private id(prefix: string) { return `${prefix}${++this.n}`; }

  // ---- Walls ------------------------------------------------------------------------------------

  /** A straight wall between two points. Call wallsDone() once every wall has been given. */
  wall(ax: number, ay: number, bx: number, by: number, type: WallType = 'lightweight', thickness = WALL_T[type]) {
    this.segs.push({ ax, ay, bx, by, type, thickness });
    return this;
  }

  /** Split the walls at every junction and add them to the project. */
  wallsDone() {
    const onSeg = (s: Seg, x: number, y: number) => {
      if (s.ax === s.bx) return Math.abs(x - s.ax) < 1 && y > Math.min(s.ay, s.by) + 1 && y < Math.max(s.ay, s.by) - 1;
      return Math.abs(y - s.ay) < 1 && x > Math.min(s.ax, s.bx) + 1 && x < Math.max(s.ax, s.bx) - 1;
    };
    let i = 0;
    for (const s of this.segs) {
      const cuts = new Set<number>();
      for (const o of this.segs) {
        if (o === s) continue;
        for (const [x, y] of [[o.ax, o.ay], [o.bx, o.by]] as const) if (onSeg(s, x, y)) cuts.add(s.ax === s.bx ? y : x);
      }
      const vertical = s.ax === s.bx;
      const from = vertical ? s.ay : s.ax;
      const to = vertical ? s.by : s.bx;
      const dir = Math.sign(to - from);
      const stops = [from, ...[...cuts].sort((a, b) => (a - b) * dir), to];
      for (let k = 0; k < stops.length - 1; k++) {
        const id = `w${++i}`;
        const a = vertical ? { x: s.ax, y: stops[k] } : { x: stops[k], y: s.ay };
        const b = vertical ? { x: s.ax, y: stops[k + 1] } : { x: stops[k + 1], y: s.ay };
        const w: Wall = { id, levelId: L1, a, b, thickness: s.thickness, height: SG.ceilingHeight, type: s.type, phase: 'existing', noHack: s.type === 'rc' };
        this.p.walls[id] = w;
      }
    }
    this.solved = null;
    return this;
  }

  private walls(): Map<string, WallSolved> {
    this.solved ??= solvePlan(this.p, L1).walls;
    return this.solved;
  }

  /** The wall under a plan point, and how far along it the point is. */
  wallAt(x: number, y: number): { ws: WallSolved; along: number } {
    let best: { ws: WallSolved; along: number; d: number } | null = null;
    for (const ws of this.walls().values()) {
      const rx = x - ws.wall.a.x, ry = y - ws.wall.a.y;
      const along = rx * ws.dir.x + ry * ws.dir.y;
      const off = Math.abs(rx * ws.normal.x + ry * ws.normal.y);
      if (along < -1 || along > ws.length + 1 || off > ws.wall.thickness / 2 + 60) continue;
      if (!best || off < best.d) best = { ws, along, d: off };
    }
    if (!best) throw new Error(`No wall at ${x}, ${y}`);
    return best;
  }

  /** The face of a wall that looks towards a point. */
  private sideTowards(ws: WallSolved, to: Pt): 'L' | 'R' {
    const d = (to.x - ws.wall.a.x) * ws.normal.x + (to.y - ws.wall.a.y) * ws.normal.y;
    return d >= 0 ? 'L' : 'R';
  }

  // ---- Openings ---------------------------------------------------------------------------------

  private opening(x: number, y: number, o: Partial<Opening> & Pick<Opening, 'kind' | 'style' | 'width' | 'height' | 'sill'>): string {
    const { ws, along } = this.wallAt(x, y);
    const id = this.id('o');
    this.p.openings[id] = {
      id, wallId: ws.wall.id, offset: Math.round(along), flipX: false, flipY: false, glassTransmittance: o.kind === 'window' ? 0.7 : 0,
      ...OPENING_DEFAULTS, ...o,
    };
    this.solved = null;
    return id;
  }

  /**
   * A door centred on a plan point. `into` is a point in the room the leaf swings into and
   * `hinge` a point towards the side the hinges are on.
   */
  door(x: number, y: number, o: { width?: number; style?: string; into?: Pt; hinge?: Pt; leaf?: string } = {}): string {
    const { ws } = this.wallAt(x, y);
    // flipY puts the leaf on the right (-normal) side; flipX moves the hinge to the far end.
    const flipY = o.into ? this.sideTowards(ws, o.into) === 'R' : false;
    const flipX = o.hinge ? (o.hinge.x - x) * ws.dir.x + (o.hinge.y - y) * ws.dir.y > 0 : false;
    return this.opening(x, y, {
      kind: 'door', style: o.style ?? 'swing', width: o.width ?? 800, height: 2100, sill: 0, flipX, flipY,
      ...(o.leaf ? { leafMaterialId: o.leaf } : {}),
    });
  }

  /** A doorway with no door. */
  gap(x: number, y: number, width: number, height = 2100): string {
    return this.opening(x, y, { kind: 'opening', style: 'opening', width, height, sill: 0 });
  }

  window(x: number, y: number, o: { width: number; height?: number; sill?: number; style?: string; glass?: Opening['glass']; frame?: string }): string {
    return this.opening(x, y, {
      kind: 'window', style: o.style ?? 'casement', width: o.width, height: o.height ?? 1300, sill: o.sill ?? 900,
      ...(o.glass ? { glass: o.glass } : {}), ...(o.frame ? { frameMaterialId: o.frame } : {}),
    });
  }

  curtain(openingId: string, kind: TreatmentKind, materialId: string, o: Partial<WindowTreatment> = {}) {
    const id = this.id('t');
    this.p.treatments[id] = {
      id, openingId, kind, materialId, mount: 'ceiling', drop: 'floor', overlap: 150, open: 0.7, tilt: 20,
      sheerMaterialId: 'fabric-sheer-white', side: 'auto', ...o,
    };
    return id;
  }

  // ---- Rooms and finishes -----------------------------------------------------------------------

  room(id: string, name: string, seed: Pt, o: { floor?: string; wet?: boolean; skirting?: Partial<Room['skirting']> | null; ceiling?: string } = {}) {
    this.p.rooms[id] = {
      id, levelId: L1, name, seed, ceilingHeight: SG.ceilingHeight, floorOffset: o.wet ? -30 : 0,
      skirting: o.skirting === null || o.wet ? { ...SKIRTING_DEFAULT, height: 0 } : { ...SKIRTING_DEFAULT, ...o.skirting },
    };
    if (o.floor) this.p.surfaces[`room:${id}:floor`] = o.floor;
    if (o.ceiling) this.p.surfaces[`room:${id}:ceiling`] = o.ceiling;
    return this;
  }

  /** Give every wall face of a room one finish. */
  paint(roomId: string, materialId: string) {
    const room = this.p.rooms[roomId];
    const outline = roomOutline(findFaces(this.p, L1), room.seed);
    if (!outline) throw new Error(`Room ${roomId} is not closed`);
    for (const wallId of new Set(outline.edgeWalls)) {
      const ws = this.walls().get(wallId);
      if (!ws) continue;
      const m = { x: (ws.wall.a.x + ws.wall.b.x) / 2, y: (ws.wall.a.y + ws.wall.b.y) / 2 };
      const off = ws.wall.thickness / 2 + 40;
      const left = { x: m.x + ws.normal.x * off, y: m.y + ws.normal.y * off };
      const right = { x: m.x - ws.normal.x * off, y: m.y - ws.normal.y * off };
      if (pointInPolygon(left, outline.centre)) this.p.surfaces[`wall:${wallId}:L`] = materialId;
      if (pointInPolygon(right, outline.centre)) this.p.surfaces[`wall:${wallId}:R`] = materialId;
    }
    return this;
  }

  /** One wall face (the one looking towards `to`) in a finish. */
  paintFace(x: number, y: number, to: Pt, materialId: string) {
    const { ws } = this.wallAt(x, y);
    this.p.surfaces[`wall:${ws.wall.id}:${this.sideTowards(ws, to)}`] = materialId;
    return this;
  }

  surface(key: string, materialId: string) { this.p.surfaces[key] = materialId; return this; }

  /** A finish of the home's own (a colour the library does not have). */
  material(m: Pick<Material, 'id' | 'name' | 'category' | 'color' | 'roughness'> & Partial<Material>) {
    this.p.materials[m.id] = {
      metalness: 0, clearcoat: 0, openness: 0, sizeW: 1000, sizeH: 1000, pattern: 'none', groutWidth: 2, groutColor: '#bdb8ae',
      variation: 0.04, rotation: 0, ...m,
    };
    return this;
  }

  ceiling(roomId: string, c: Partial<Ceiling> & Pick<Ceiling, 'kind' | 'height'>, lboxAt: Pt[] = []) {
    const id = this.id('c');
    this.p.ceilings[id] = {
      id, roomId, band: 600, walls: lboxAt.map((q) => this.wallAt(q.x, q.y).ws.wall.id), cove: false, coveLip: 120, coveLumensPerM: 800,
      coveCct: 3000, coveOn: true, materialId: 'paint-ceiling', ...c,
    };
    return id;
  }

  /** A wall feature between two points of one wall, on the face looking towards `to`. */
  feature(a: Pt, b: Pt, to: Pt, f: Partial<WallFeature> & Pick<WallFeature, 'kind' | 'materialId'>) {
    const { ws, along: s0 } = this.wallAt(a.x, a.y);
    const s1 = (b.x - ws.wall.a.x) * ws.dir.x + (b.y - ws.wall.a.y) * ws.dir.y;
    const id = this.id('f');
    this.p.features[id] = {
      id, wallId: ws.wall.id, side: this.sideTowards(ws, to), start: Math.round(Math.min(s0, s1)), end: Math.round(Math.max(s0, s1)),
      bottom: 0, top: 2400, depth: 12, module: 40, gap: 20, panelsX: 3, panelsY: 1, ledLumensPerM: 0, ledCct: 3000, label: '', ...f,
    };
    return id;
  }

  // ---- Lights and electrical --------------------------------------------------------------------

  light(x: number, y: number, kind: LightKind = 'downlight', o: Partial<Light> = {}) {
    const pr = LIGHT_PRESETS[kind];
    const id = this.id('l');
    this.p.lights[id] = {
      id, levelId: L1, name: '', kind, position: { x, y }, lumens: pr.lumens, cct: pr.cct, cri: 90, beamAngle: pr.beamAngle, dimmer: 1,
      on: true, size: pr.size, ...o,
    };
    return id;
  }

  /** A grid of downlights over a rectangle, kept `inset` in from its edges. */
  downlights(r: Rect, nx: number, ny: number, o: Partial<Light> = {}, inset = 700): string[] {
    const ids: string[] = [];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const x = nx === 1 ? (r.x0 + r.x1) / 2 : r.x0 + inset + ((r.x1 - r.x0 - 2 * inset) * i) / (nx - 1);
        const y = ny === 1 ? (r.y0 + r.y1) / 2 : r.y0 + inset + ((r.y1 - r.y0 - 2 * inset) * j) / (ny - 1);
        ids.push(this.light(Math.round(x), Math.round(y), 'downlight', o));
      }
    }
    return ids;
  }

  /** A switch, socket or other point on the wall face looking towards `to`. */
  point(kind: ElectricalKind, x: number, y: number, to: Pt, o: Partial<ElectricalPoint> = {}) {
    const { ws, along } = this.wallAt(x, y);
    const id = this.id('e');
    this.p.electrical[id] = {
      id, levelId: L1, kind, wallId: ws.wall.id, offset: Math.round(along), side: this.sideTowards(ws, to),
      elevation: ELECTRICAL_PRESETS[kind].elevation, controls: [], label: '', ...o,
    };
    return id;
  }

  // ---- Carpentry and furniture ------------------------------------------------------------------

  private make(what: BuiltInKind | `v:${string}`, o: Piece): BuiltIn {
    const v: BuiltInTemplate | undefined = what.startsWith('v:') ? variantById(what) : undefined;
    if (what.startsWith('v:') && !v) throw new Error(`No furniture called ${what}`);
    const kind = (v ? v.kind : what) as BuiltInKind;
    const c = catalogueEntry(kind);
    if (!c) throw new Error(`No catalogue item called ${what}`);
    return {
      id: this.id('b'), levelId: L1, kind, name: o.name ?? v?.name ?? c.label, position: { x: 0, y: 0 }, rotation: 0,
      width: o.w ?? v?.width ?? c.width, depth: o.d ?? v?.depth ?? c.depth, height: o.h ?? v?.height ?? c.height,
      elevation: o.elev ?? v?.elevation ?? c.elevation,
      materials: { ...(v?.materials ?? {}), ...(o.materials ?? {}) }, params: { ...(v?.params ?? {}), ...(o.params ?? {}) }, phase: 'new',
    };
  }

  /** The size a piece would have, without placing it. */
  size(what: BuiltInKind | `v:${string}`, o: Piece = {}): { w: number; d: number; h: number } {
    const b = this.make(what, o);
    this.n--;
    return { w: b.width, d: b.depth, h: b.height };
  }

  /**
   * Put a piece with its back against a wall: `at` is the point on the wall where its middle goes,
   * `to` a point in the room it faces. `off` stands it that far clear of the wall.
   */
  against(what: BuiltInKind | `v:${string}`, at: Pt, to: Pt, o: Piece & { off?: number } = {}): BuiltIn {
    const b = this.make(what, o);
    const { ws, along } = this.wallAt(at.x, at.y);
    const side = this.sideTowards(ws, to);
    b.rotation = rotationForFace(ws, side);
    b.position = positionOnFace(ws, side, along, b.width);
    if (o.off) {
      const s = side === 'L' ? 1 : -1;
      b.position = { x: b.position.x + ws.normal.x * s * o.off, y: b.position.y + ws.normal.y * s * o.off };
    } else {
      b.wallId = ws.wall.id;
      b.side = side;
    }
    b.position = { x: Math.round(b.position.x), y: Math.round(b.position.y) };
    this.p.builtins[b.id] = b;
    return b;
  }

  /** Put a piece with its middle at a point, turned `rot` degrees (0 faces down the plan, towards +y). */
  put(what: BuiltInKind | `v:${string}`, x: number, y: number, rot = 0, o: Piece = {}): BuiltIn {
    const b = this.make(what, o);
    b.rotation = rot;
    const pos = positionForCentre({ x, y }, rot, b.width, b.depth);
    b.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
    this.p.builtins[b.id] = b;
    return b;
  }

  /**
   * Stand a piece in a corner of a room, clear of both walls: `corner` is where the two wall
   * centre lines meet and `to` a point inside the room.
   */
  inCorner(what: BuiltInKind | `v:${string}`, corner: Pt, to: Pt, o: Piece = {}, clear = 115): BuiltIn {
    const s = this.size(what, o);
    const sx = Math.sign(to.x - corner.x), sy = Math.sign(to.y - corner.y);
    return this.put(what, corner.x + sx * (clear + s.w / 2), corner.y + sy * (clear + s.d / 2), 0, o);
  }

  /** Half the thickness of the wall through a point: how far its face stands in from its centre line. */
  faceInset(x: number, y: number): number {
    return this.wallAt(x, y).ws.wall.thickness / 2;
  }

  /** Something standing on a piece of furniture: placed at a point, raised to that height. */
  on(what: `v:${string}`, x: number, y: number, top: number, rot = 0, o: Piece = {}): BuiltIn {
    return this.put(what, x, y, rot, { ...o, elev: top });
  }
}
