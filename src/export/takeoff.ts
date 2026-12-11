// Quantity takeoff and cost estimate for the current design. Pure functions only.
//
// What is measured:
//  - Wall faces: along-wall face length (from the mitred leftRange/rightRange) x visible height,
//    minus every opening on that wall (clipped to the face). Visible height is the wall height,
//    capped at the room's ceiling height when the face is inside a room (false ceilings).
//    Faces with no room on that side (the outside of the shell) are only counted when the
//    design assigns them a material explicitly; otherwise they are reported as excluded.
//  - Floors and ceilings: the room's finished inner polygon area.
//  - Skirting: the room's inner perimeter minus the widths of doors and openings on its walls.
//
// Ordering assumptions (all exported as TAKEOFF_ASSUMPTIONS so the report can print them):
//  - Paint: 2 coats at 10 m² per litre per coat, rounded up to whole litres per material.
//  - Unit materials (anything with a tile/plank pattern): pieces = ceil(area x (1 + waste) / piece area),
//    waste 10 % for stack and bond layouts, 15 % for herringbone, chevron and basketweave.
//    Rounding is per material across all its surfaces (offcuts are reused between rooms).
//  - Cost = order quantity x price in the material's price unit (m², piece, litre, m).
//    For m² pricing of unit materials, the order area (pieces x piece area, waste included) is used.
import type { Material, PatternType, Project } from '../model/types';
import { DEFAULT_SURFACES } from '../model/presets';
import { roomOnSide, type WallSolved } from '../geometry/plan';
import { analyseLevel, round, surfaceMaterialId, WET_ROOM } from './common';

export const PAINT_COATS = 2;
export const PAINT_COVERAGE_M2_PER_L = 10;
export const WASTE_STANDARD = 0.1;
export const WASTE_COMPLEX = 0.15;

export const TAKEOFF_ASSUMPTIONS = [
  `Wall areas are net of doors, windows and openings; height is the wall height, capped at the room's ceiling height.`,
  `Outside faces of the shell (no room on that side) are excluded unless the design assigns them a material.`,
  `Paint: ${PAINT_COATS} coats at ${PAINT_COVERAGE_M2_PER_L} m² per litre per coat, rounded up to whole litres. Allow extra for primer/sealer on new plaster or skim coat.`,
  `Tiles and planks: ${WASTE_STANDARD * 100}% cutting waste for stack and bond layouts, ${WASTE_COMPLEX * 100}% for herringbone, chevron and basketweave; counts rounded up per material.`,
  `Skirting length is the room's inner perimeter minus door and opening widths.`,
  `Costs use the price and unit set on each material (Material Studio). Rows without a price are left blank. Prices in S$, excluding labour, adhesive, grout, GST and delivery.`,
];

export type SurfaceKind = 'wall' | 'floor' | 'ceiling';

export interface TakeoffSurface {
  key: string;
  kind: SurfaceKind;
  label: string;
  roomId?: string;
  roomName?: string;
  /** Net area, m². */
  areaM2: number;
  /** For walls: gross face area before openings, m². */
  grossM2?: number;
  /** For walls: total opening area deducted, m². */
  openingsM2?: number;
  /** True when the design assigns the material; false when it is the default finish. */
  assigned: boolean;
}

export interface TakeoffRow {
  materialId: string;
  name: string;
  category: Material['category'] | 'missing';
  supplier?: string;
  code?: string;
  brand?: string;
  surfaces: TakeoffSurface[];
  wallM2: number;
  floorM2: number;
  ceilingM2: number;
  /** Total net area across all surfaces, m². */
  areaM2: number;
  /** Paint litres (paint category only). */
  litres?: number;
  /** Unit materials: piece size and count including waste. */
  pieces?: number;
  pieceSizeMm?: [number, number];
  wastePct?: number;
  /** Area actually bought for unit materials (pieces x piece area), m². */
  orderM2?: number;
  price?: number;
  priceUnit?: Material['priceUnit'];
  /** Quantity used for costing, in priceUnit. */
  costQty?: number;
  cost?: number;
  /** Why the row has no cost, when it doesn't. */
  costNote?: string;
}

export interface SkirtingRoom {
  roomId: string;
  roomName: string;
  perimeterM: number;
  deductM: number;
  lengthM: number;
}

export interface ExcludedFace {
  key: string;
  wallId: string;
  side: 'L' | 'R';
  areaM2: number;
}

export interface Takeoff {
  /** The preset the design was last loaded from or saved to, or "Current design". */
  designName: string;
  rows: TakeoffRow[];
  skirting: { rooms: SkirtingRoom[]; totalM: number };
  excluded: ExcludedFace[];
  /** Rooms whose walls do not close (no floor/ceiling measured). */
  openRooms: string[];
  totals: { wallM2: number; floorM2: number; ceilingM2: number; cost: number; unpricedRows: number };
}

export function wasteFor(pattern: PatternType): number {
  if (pattern === 'none') return 0;
  return pattern === 'herringbone' || pattern === 'chevron' || pattern === 'basketweave' ? WASTE_COMPLEX : WASTE_STANDARD;
}

export function paintLitres(areaM2: number, coats = PAINT_COATS, coverage = PAINT_COVERAGE_M2_PER_L): number {
  if (areaM2 <= 0) return 0;
  return Math.ceil((areaM2 * coats) / coverage - 1e-9);
}

export function tileCount(areaM2: number, sizeWmm: number, sizeHmm: number, waste: number): number {
  if (areaM2 <= 0) return 0;
  const piece = (sizeWmm * sizeHmm) / 1e6;
  return Math.ceil((areaM2 * (1 + waste)) / piece - 1e-9);
}

/** Net area of one wall face in m², with gross and deducted opening areas. */
export function wallFaceArea(ws: WallSolved, side: 'L' | 'R', heightCap?: number) {
  const range = side === 'L' ? ws.leftRange : ws.rightRange;
  const u0 = Math.min(range[0], range[1]);
  const u1 = Math.max(range[0], range[1]);
  const h = Math.min(ws.wall.height, heightCap ?? Infinity);
  const gross = Math.max(0, u1 - u0) * h;
  let holes = 0;
  for (const o of ws.openings) {
    const a = Math.max(u0, o.offset - o.width / 2);
    const b = Math.min(u1, o.offset + o.width / 2);
    const lo = Math.max(0, o.sill);
    const hi = Math.min(h, o.sill + o.height);
    if (b > a && hi > lo) holes += (b - a) * (hi - lo);
  }
  return { grossM2: gross / 1e6, openingsM2: holes / 1e6, netM2: Math.max(0, gross - holes) / 1e6, lengthMm: u1 - u0 };
}

/** Which unit a material is bought in, and the per-unit logic for cost. */
function isUnitMaterial(m: Material): boolean {
  return m.pattern !== 'none' && m.category !== 'paint';
}

export function computeTakeoff(project: Project, levelIds?: string[]): Takeoff {
  const levels = levelIds ?? project.levels.map((l) => l.id);
  const surfaces: { materialId: string; s: TakeoffSurface }[] = [];
  const excluded: ExcludedFace[] = [];
  const skirting: SkirtingRoom[] = [];
  const openRooms: string[] = [];

  for (const levelId of levels) {
    const lp = analyseLevel(project, levelId);
    openRooms.push(...lp.openRooms.map((r) => r.name));
    const roomPolys = lp.rooms.map((r) => ({ id: r.room.id, poly: r.outline.centre }));

    // ---- Walls ----
    for (const ws of lp.plan.walls.values()) {
      for (const side of ['L', 'R'] as const) {
        const key = `wall:${ws.wall.id}:${side}`;
        const roomId = roomOnSide(ws, side, roomPolys);
        const room = roomId ? project.rooms[roomId] : undefined;
        const area = wallFaceArea(ws, side, room?.ceilingHeight);
        if (area.lengthMm < 0.5) continue;
        const assignedId = surfaceMaterialId(project, key);
        if (!room && !assignedId) {
          excluded.push({ key, wallId: ws.wall.id, side, areaM2: area.netM2 });
          continue;
        }
        const wet = room ? WET_ROOM.test(room.name) : false;
        const materialId = assignedId ?? (wet ? DEFAULT_SURFACES.wetWall : DEFAULT_SURFACES.wall);
        surfaces.push({
          materialId,
          s: {
            key, kind: 'wall', roomId, roomName: room?.name,
            label: `${room?.name ?? 'Outside'} – wall ${ws.wall.id} (${side}, ${(area.lengthMm / 1000).toFixed(2)} m)`,
            areaM2: area.netM2, grossM2: area.grossM2, openingsM2: area.openingsM2, assigned: !!assignedId,
          },
        });
      }
    }

    // ---- Floors, ceilings, skirting ----
    for (const { room, outline } of lp.rooms) {
      const wet = WET_ROOM.test(room.name);
      const floorKey = `room:${room.id}:floor`;
      const floorAssigned = surfaceMaterialId(project, floorKey);
      surfaces.push({
        materialId: floorAssigned ?? (wet ? DEFAULT_SURFACES.wetFloor : DEFAULT_SURFACES.floor),
        s: { key: floorKey, kind: 'floor', roomId: room.id, roomName: room.name, label: `${room.name} – floor`, areaM2: outline.areaM2, assigned: !!floorAssigned },
      });
      const ceilKey = `room:${room.id}:ceiling`;
      const ceilAssigned = surfaceMaterialId(project, ceilKey);
      surfaces.push({
        materialId: ceilAssigned ?? DEFAULT_SURFACES.ceiling,
        s: { key: ceilKey, kind: 'ceiling', roomId: room.id, roomName: room.name, label: `${room.name} – ceiling`, areaM2: outline.areaM2, assigned: !!ceilAssigned },
      });

      let deduct = 0;
      for (const wallId of outline.edgeWalls) {
        const ws = lp.plan.walls.get(wallId);
        if (!ws) continue;
        for (const o of ws.openings) if (o.kind !== 'window' && o.sill <= 0) deduct += o.width;
      }
      const perimeterM = outline.perimeterM;
      const deductM = Math.min(perimeterM, deduct / 1000);
      skirting.push({ roomId: room.id, roomName: room.name, perimeterM: round(perimeterM, 3), deductM: round(deductM, 3), lengthM: round(perimeterM - deductM, 3) });
    }
  }

  // ---- Group by material ----
  const byMat = new Map<string, TakeoffSurface[]>();
  for (const { materialId, s } of surfaces) {
    if (!byMat.has(materialId)) byMat.set(materialId, []);
    byMat.get(materialId)!.push(s);
  }

  const rows: TakeoffRow[] = [];
  for (const [materialId, list] of byMat) {
    const m = project.materials[materialId];
    const sum = (k?: SurfaceKind) => list.filter((s) => !k || s.kind === k).reduce((a, s) => a + s.areaM2, 0);
    const areaM2 = sum();
    const row: TakeoffRow = {
      materialId,
      name: m?.name ?? `Missing material (${materialId})`,
      category: m?.category ?? 'missing',
      supplier: m?.supplier, code: m?.code, brand: m?.brand,
      surfaces: list.sort((a, b) => a.label.localeCompare(b.label)),
      wallM2: round(sum('wall'), 3), floorM2: round(sum('floor'), 3), ceilingM2: round(sum('ceiling'), 3),
      areaM2: round(areaM2, 3),
    };
    if (m) {
      row.price = m.price;
      row.priceUnit = m.priceUnit;
      if (m.category === 'paint') row.litres = paintLitres(areaM2);
      if (isUnitMaterial(m)) {
        const waste = wasteFor(m.pattern);
        row.wastePct = waste * 100;
        row.pieceSizeMm = [m.sizeW, m.sizeH];
        row.pieces = tileCount(areaM2, m.sizeW, m.sizeH, waste);
        row.orderM2 = round((row.pieces * m.sizeW * m.sizeH) / 1e6, 3);
      }
      costRow(row);
    } else {
      row.costNote = 'Material not found in this project';
    }
    rows.push(row);
  }
  // Floors first, then walls, then ceilings; larger areas first within each.
  const rank = (r: TakeoffRow) => (r.floorM2 > 0 ? 0 : r.wallM2 > 0 ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || b.areaM2 - a.areaM2);

  const totalM = round(skirting.reduce((a, r) => a + r.lengthM, 0), 3);
  return {
    designName: project.presets.find((x) => x.id === project.activePresetId)?.name ?? 'Current design',
    rows,
    skirting: { rooms: skirting, totalM },
    excluded,
    openRooms,
    totals: {
      wallM2: round(rows.reduce((a, r) => a + r.wallM2, 0), 3),
      floorM2: round(rows.reduce((a, r) => a + r.floorM2, 0), 3),
      ceilingM2: round(rows.reduce((a, r) => a + r.ceilingM2, 0), 3),
      cost: round(rows.reduce((a, r) => a + (r.cost ?? 0), 0), 2),
      unpricedRows: rows.filter((r) => r.cost === undefined).length,
    },
  };
}

function costRow(row: TakeoffRow) {
  if (row.price === undefined) {
    row.costNote = 'No price set';
    return;
  }
  const unit = row.priceUnit ?? 'm2';
  row.priceUnit = unit;
  let qty: number | undefined;
  if (unit === 'm2') qty = row.orderM2 ?? row.areaM2;
  else if (unit === 'piece') qty = row.pieces;
  else if (unit === 'litre') qty = row.litres;
  else if (unit === 'm') qty = undefined;
  if (qty === undefined) {
    row.costNote = unit === 'm'
      ? 'Priced per metre: not applicable to an area finish'
      : unit === 'piece' ? 'Priced per piece but the material has no tile/plank pattern'
      : 'Priced per litre but the material is not a paint';
    return;
  }
  row.costQty = qty;
  row.cost = round(qty * row.price, 2);
}

/** Human-readable order quantity for a row (e.g. "12 L", "102 pcs (36.72 m²)", "33.01 m²"). */
export function orderQuantityText(r: TakeoffRow): string {
  if (r.litres !== undefined) return `${r.litres} L`;
  if (r.pieces !== undefined) return `${r.pieces} pcs (${r.orderM2?.toFixed(2)} m²)`;
  return `${r.areaM2.toFixed(2)} m²`;
}

export const UNIT_LABEL: Record<NonNullable<Material['priceUnit']>, string> = { m2: 'm²', piece: 'pc', litre: 'L', m: 'm' };

export function takeoffCsv(t: Takeoff): (string | number | undefined)[][] {
  const rows: (string | number | undefined)[][] = [
    ['Design', t.designName],
    [],
    ['Material', 'Category', 'Supplier', 'Code', 'Wall m²', 'Floor m²', 'Ceiling m²', 'Total net m²', 'Paint L', 'Piece size mm', 'Waste %', 'Pieces', 'Order m²', 'Price S$', 'Per', 'Cost qty', 'Cost S$', 'Note', 'Surfaces'],
  ];
  for (const r of t.rows) {
    rows.push([
      r.name, r.category, r.supplier, r.code, r.wallM2.toFixed(2), r.floorM2.toFixed(2), r.ceilingM2.toFixed(2), r.areaM2.toFixed(2),
      r.litres, r.pieceSizeMm ? `${r.pieceSizeMm[0]}x${r.pieceSizeMm[1]}` : undefined, r.wastePct, r.pieces, r.orderM2?.toFixed(2),
      r.price, r.priceUnit ? UNIT_LABEL[r.priceUnit] : undefined, r.costQty, r.cost?.toFixed(2), r.costNote,
      r.surfaces.map((s) => `${s.label} ${s.areaM2.toFixed(2)} m²`).join('; '),
    ]);
  }
  rows.push([], ['Total cost S$ (priced rows)', t.totals.cost.toFixed(2)]);
  rows.push([], ['Skirting', 'Perimeter m', 'Less doors/openings m', 'Length m']);
  for (const s of t.skirting.rooms) rows.push([s.roomName, s.perimeterM.toFixed(2), s.deductM.toFixed(2), s.lengthM.toFixed(2)]);
  rows.push(['Total', '', '', t.skirting.totalM.toFixed(2)]);
  rows.push([], ['Surface detail'], ['Material', 'Surface key', 'Surface', 'Room', 'Gross m²', 'Openings m²', 'Net m²', 'Assigned in design']);
  for (const r of t.rows) {
    for (const s of r.surfaces) {
      rows.push([r.name, s.key, s.label, s.roomName, s.grossM2?.toFixed(2), s.openingsM2?.toFixed(2), s.areaM2.toFixed(2), s.assigned ? 'yes' : 'default']);
    }
  }
  rows.push([], ['Assumptions'], ...TAKEOFF_ASSUMPTIONS.map((a) => [a]));
  return rows;
}
