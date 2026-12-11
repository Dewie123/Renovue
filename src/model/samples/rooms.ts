// Bedrooms, furnished from a list of picks so that each home's style chooses the pieces and the
// arrangement stays one that fits an HDB bedroom (bed head on a side wall, wardrobe clear of the
// door, a way round the bed).
import { Home, mid, type Piece, type Rect } from './kit';
import { bedroomPoints, wardrobe, type Flat, type Style } from './flat';

type V = `v:${string}`;
export interface BedroomLook {
  bed: V; bedPiece?: Piece;
  night: V; nightPiece?: Piece;
  /** A lamp on each nightstand, or pendants hung over them. */
  lamp?: V; lampPiece?: Piece; pendant?: V; pendantPiece?: Piece; wallLight?: V;
  art?: V; artPiece?: Piece;
  rug?: V; rugPiece?: Piece;
  plant?: V; plantPiece?: Piece;
  curtain: { kind: 'curtain' | 'sheer' | 'day-night' | 'roman' | 'roller'; material: string; sheer?: string; open?: number };
  /** Finish of the wall behind the bed. */
  accent?: string;
  /** A feature on the wall behind the bed instead of paint. */
  headboard?: { kind: 'slats' | 'fluted' | 'panelled' | 'finish'; materialId: string; backMaterialId?: string; panelsX?: number; panelsY?: number; module?: number; gap?: number; depth?: number; led?: number };
  aircon?: boolean;
  /** Cove ceiling with hidden light (the luxury home). */
  cove?: boolean;
  extras?: (h: Home, r: Rect) => void;
}


function dress(h: Home, r: Rect, win: string, look: BedroomLook, st: Style) {
  const c = look.curtain;
  h.curtain(win, c.kind, c.material, { open: c.open ?? 0.75, ...(c.sheer ? { sheerMaterialId: c.sheer } : {}), ...(c.kind === 'roman' || c.kind === 'roller' ? { mount: 'recess' as const, drop: 'sill' as const } : {}) });
  if (look.aircon !== false) h.against('aircon', { x: r.x0, y: r.y0 + 600 }, mid(r));
  if (look.cove) h.ceiling(roomIdAt(h, r), { kind: 'perimeter', height: 2400, band: 450, cove: true, coveCct: st.cct, coveLumensPerM: 600 });
}

function roomIdAt(h: Home, r: Rect): string {
  const m = mid(r);
  const hit = Object.values(h.p.rooms).find((q) => q.seed.x > r.x0 && q.seed.x < r.x1 && q.seed.y > r.y0 && q.seed.y < r.y1);
  if (!hit) throw new Error(`No room at ${m.x}, ${m.y}`);
  return hit.id;
}

/** The master bedroom: bed head on the outer side wall, wardrobe beside it towards the door. */
export function fitMaster(h: Home, f: Flat, st: Style, look: BedroomLook) {
  const r = f.master;
  const c = mid(r);
  const bw = h.size(look.bed, look.bedPiece).w;
  const wardW = Math.min(1700, r.y1 - r.y0 - (bw + 2 * 560) - 150);
  const yb = r.y0 + 150 + 530 + bw / 2;
  const bed = h.against(look.bed, { x: r.x1, y: yb }, c, look.bedPiece);
  const ny = [yb - bw / 2 - 290, yb + bw / 2 + 290];
  for (const y of ny) {
    const n = h.against(look.night, { x: r.x1, y }, c, look.nightPiece);
    if (look.lamp) h.on(look.lamp, r.x1 - 75 - n.depth / 2, y, n.height + n.elevation, 0, look.lampPiece);
    if (look.pendant) h.put(look.pendant, r.x1 - 75 - n.depth / 2, y, 0, look.pendantPiece);
    if (look.wallLight) h.against(look.wallLight, { x: r.x1, y }, c);
  }
  if (look.headboard) {
    const hb = look.headboard;
    h.feature({ x: r.x1, y: Math.max(r.y0 + 80, yb - bw / 2 - 620) }, { x: r.x1, y: yb + bw / 2 + 620 }, c, {
      kind: hb.kind, materialId: hb.materialId, backMaterialId: hb.backMaterialId, panelsX: hb.panelsX ?? 4, panelsY: hb.panelsY ?? 1,
      module: hb.module ?? 40, gap: hb.gap ?? 15, depth: hb.depth ?? 20, top: 2400, ledLumensPerM: hb.led ?? 0, ledCct: st.cct, label: 'Headboard wall',
    });
  } else if (look.accent) h.paintFace(r.x1, yb, c, look.accent);
  if (look.art) h.against(look.art, { x: r.x1, y: yb }, c, { elev: bed.height + 250, ...look.artPiece });
  wardrobe(h, { x: r.x1, y: r.y1 - 75 - wardW / 2 }, c, st, wardW);
  if (look.rug) h.put(look.rug, r.x1 - 1500, yb, 90, look.rugPiece);
  if (look.plant) h.inCorner(look.plant, { x: r.x0, y: r.y0 }, c, look.plantPiece);
  const lights = h.downlights({ ...r, y1: r.y1 - 600 }, 1, 2, { cct: st.cct, dimmer: st.dim }, 900);
  bedroomPoints(h, r, { x: r.x0, y: f.yB + 150 }, ny.map((y) => ({ x: r.x1, y: y + 180 })), lights);
  dress(h, r, f.win.master, look, st);
  look.extras?.(h, r);
}

/** A common bedroom as a bedroom: bed head on the left wall, wardrobe on the corridor wall. */
export function fitBedroom(h: Home, f: Flat, i: number, st: Style, look: BedroomLook) {
  const r = f.beds[i];
  const c = mid(r);
  const bw = h.size(look.bed, look.bedPiece).w;
  const yb = r.y0 + 150 + 200 + bw / 2;
  const bed = h.against(look.bed, { x: r.x0, y: yb }, c, look.bedPiece);
  const ny = yb + bw / 2 + 290;
  const n = h.against(look.night, { x: r.x0, y: ny }, c, look.nightPiece);
  if (look.lamp) h.on(look.lamp, r.x0 + 75 + n.depth / 2, ny, n.height + n.elevation, 0, look.lampPiece);
  if (look.wallLight) h.against(look.wallLight, { x: r.x0, y: ny }, c);
  if (look.accent) h.paintFace(r.x0, yb, c, look.accent);
  if (look.art) h.against(look.art, { x: r.x0, y: yb }, c, { elev: bed.height + 250, ...look.artPiece });
  const wardW = Math.min(1600, r.x1 - r.x0 - 1300);
  wardrobe(h, { x: r.x1 - 60 - wardW / 2, y: r.y1 }, c, st, wardW);
  if (look.rug) h.put(look.rug, r.x0 + 1650, yb + 250, 90, look.rugPiece);
  if (look.plant) h.inCorner(look.plant, { x: r.x1, y: r.y0 }, mid(r), look.plantPiece);
  const lights = h.downlights({ ...r, y1: r.y1 - 500 }, 1, 2, { cct: st.cct, dimmer: st.dim }, 800);
  bedroomPoints(h, r, { x: r.x0 + 1150, y: r.y1 }, [{ x: r.x0, y: ny + 180 }], lights);
  dress(h, r, f.win.beds[i], { ...look, aircon: false }, st);
  h.against('aircon', { x: r.x1, y: r.y0 + 600 }, c);
  look.extras?.(h, r);
}

export interface StudyLook {
  desk: Piece; chair: V; chairPiece?: Piece;
  shelf: V; shelfPiece?: Piece;
  seat?: V; seatPiece?: Piece; lamp?: V; lampPiece?: Piece; deskLamp?: V; deskLampPiece?: Piece;
  rug?: V; rugPiece?: Piece; art?: V; artPiece?: Piece; plant?: V; plantPiece?: Piece;
  curtain: BedroomLook['curtain'];
  accent?: string;
  extras?: (h: Home, r: Rect) => void;
}

/** A common bedroom as a study: desk on the right wall, shelves on the left, a chair to read in. */
export function fitStudy(h: Home, f: Flat, i: number, st: Style, look: StudyLook) {
  const r = f.beds[i];
  const c = mid(r);
  const dy = r.y0 + 1250;
  const desk = h.against('desk', { x: r.x1, y: dy }, c, { w: 1500, ...look.desk });
  h.put(look.chair, r.x1 - 75 - desk.depth - 330, dy, -90, look.chairPiece);
  if (look.deskLamp) h.on(look.deskLamp, r.x1 - 75 - desk.depth / 2, dy - desk.width / 2 + 250, desk.height, 0, look.deskLampPiece);
  if (look.accent) h.paintFace(r.x1, dy, c, look.accent);
  if (look.art) h.against(look.art, { x: r.x1, y: dy }, c, { elev: 1250, ...look.artPiece });
  const shelf = h.against(look.shelf, { x: r.x0, y: r.y0 + 1050 }, c, look.shelfPiece);
  if (look.seat) h.put(look.seat, r.x0 + 650, r.y0 + 1050 + shelf.width / 2 + 620, -60, look.seatPiece);
  if (look.lamp) h.put(look.lamp, r.x0 + 380, r.y1 - 1250, 0, look.lampPiece);
  if (look.rug) h.put(look.rug, c.x - 100, r.y0 + 1500, 90, look.rugPiece);
  if (look.plant) h.inCorner(look.plant, { x: r.x1, y: r.y1 }, mid(r), look.plantPiece);
  const lights = h.downlights({ ...r, y1: r.y1 - 300 }, 1, 2, { cct: st.cct, dimmer: st.dim }, 800);
  bedroomPoints(h, r, { x: r.x0 + 1150, y: r.y1 }, [{ x: r.x1, y: dy + 500 }], lights);
  const cu = look.curtain;
  h.curtain(f.win.beds[i], cu.kind, cu.material, { open: cu.open ?? 0.8, ...(cu.sheer ? { sheerMaterialId: cu.sheer } : {}), ...(cu.kind === 'roman' || cu.kind === 'roller' ? { mount: 'recess' as const, drop: 'sill' as const } : {}) });
  h.against('aircon', { x: r.x1, y: r.y1 - 700 }, c);
  look.extras?.(h, r);
}
