// Hand-written ASCII DXF (AutoCAD R12 / AC1009) of the floor plan. R12 is the most widely
// readable flavour (AutoCAD, LibreCAD, DraftSight, QCAD, SketchUp, Fusion, Illustrator), needs no
// entity handles, and is small enough to write without a library.
//
// Units are millimetres ($INSUNITS = 4). The plan's y axis points down; DXF's points up, so every
// y is negated. R12 has no LWPOLYLINE, so wall footprints are closed POLYLINE/VERTEX/SEQEND.
import type { Project, Vec2 } from '../model/types';
import { buildPlanDrawing, LAYER_ACI, LAYERS, type Prim } from './drawing';

const n = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};
const deg = (rad: number) => (rad * 180) / Math.PI;

/** R12 text is 8-bit: replace common typographic characters, drop the rest. */
export function dxfText(s: string): string {
  return s
    .replace(/[–—]/g, '-')
    .replace(/×/g, 'x')
    .replace(/²/g, '2')
    .replace(/°/g, '%%d')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7e]/g, '?');
}

class DxfWriter {
  private out: string[] = [];
  pair(code: number, value: string | number) {
    this.out.push(String(code), typeof value === 'number' ? n(value) : value);
  }
  pt(p: Vec2, base = 10) {
    this.pair(base, p.x);
    this.pair(base + 10, -p.y);
    this.pair(base + 20, 0);
  }
  toString() {
    return this.out.join('\r\n') + '\r\n';
  }
}

export function projectToDxf(project: Project, levelId?: string): string {
  const level = levelId ?? project.levels[0]?.id ?? 'level-1';
  const drawing = buildPlanDrawing(project, level);
  const w = new DxfWriter();
  const { bounds } = drawing;

  // HEADER
  w.pair(0, 'SECTION');
  w.pair(2, 'HEADER');
  w.pair(9, '$ACADVER');
  w.pair(1, 'AC1009');
  w.pair(9, '$INSUNITS');
  w.pair(70, 4);
  w.pair(9, '$MEASUREMENT');
  w.pair(70, 1);
  w.pair(9, '$EXTMIN');
  w.pt({ x: bounds.minX, y: bounds.maxY });
  w.pair(9, '$EXTMAX');
  w.pt({ x: bounds.maxX, y: bounds.minY });
  w.pair(0, 'ENDSEC');

  // TABLES: line type + layers
  w.pair(0, 'SECTION');
  w.pair(2, 'TABLES');
  w.pair(0, 'TABLE');
  w.pair(2, 'LTYPE');
  w.pair(70, 1);
  w.pair(0, 'LTYPE');
  w.pair(2, 'CONTINUOUS');
  w.pair(70, 0);
  w.pair(3, 'Solid line');
  w.pair(72, 65);
  w.pair(73, 0);
  w.pair(40, 0);
  w.pair(0, 'ENDTAB');
  w.pair(0, 'TABLE');
  w.pair(2, 'LAYER');
  w.pair(70, LAYERS.length);
  for (const name of LAYERS) {
    w.pair(0, 'LAYER');
    w.pair(2, name);
    w.pair(70, 0);
    w.pair(62, LAYER_ACI[name]);
    w.pair(6, 'CONTINUOUS');
  }
  w.pair(0, 'ENDTAB');
  w.pair(0, 'ENDSEC');

  // ENTITIES
  w.pair(0, 'SECTION');
  w.pair(2, 'ENTITIES');
  for (const p of drawing.prims) writePrim(w, p);
  w.pair(0, 'ENDSEC');
  w.pair(0, 'EOF');
  return w.toString();
}

function writePrim(w: DxfWriter, p: Prim) {
  switch (p.t) {
    case 'poly':
      w.pair(0, 'POLYLINE');
      w.pair(8, p.layer);
      w.pair(66, 1);
      w.pt({ x: 0, y: 0 });
      w.pair(70, p.closed ? 1 : 0);
      for (const v of p.pts) {
        w.pair(0, 'VERTEX');
        w.pair(8, p.layer);
        w.pt(v);
      }
      w.pair(0, 'SEQEND');
      w.pair(8, p.layer);
      break;
    case 'line':
      w.pair(0, 'LINE');
      w.pair(8, p.layer);
      w.pt(p.a, 10);
      w.pt(p.b, 11);
      break;
    case 'circle':
      w.pair(0, 'CIRCLE');
      w.pair(8, p.layer);
      w.pt(p.c);
      w.pair(40, p.r);
      break;
    case 'arc': {
      // Flipping y mirrors angles and reverses direction: plan [start, end] -> DXF [-end, -start] CCW.
      let s = deg(-p.end);
      let e = deg(-p.start);
      s = ((s % 360) + 360) % 360;
      e = ((e % 360) + 360) % 360;
      w.pair(0, 'ARC');
      w.pair(8, p.layer);
      w.pt(p.c);
      w.pair(40, p.r);
      w.pair(50, s);
      w.pair(51, e);
      break;
    }
    case 'text':
      w.pair(0, 'TEXT');
      w.pair(8, p.layer);
      w.pt(p.p, 10);
      w.pair(40, p.h);
      w.pair(1, dxfText(p.text));
      w.pair(50, ((deg(-p.rot) % 360) + 360) % 360);
      w.pair(72, 1); // centre
      w.pt(p.p, 11);
      w.pair(73, 2); // middle
      break;
  }
}
