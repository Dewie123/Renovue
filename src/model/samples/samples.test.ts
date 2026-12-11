import { describe, expect, it } from 'vitest';
import { findFaces, roomOutline, solvePlan } from '../../geometry/plan';
import { pointInPolygon } from '../../geometry/vec';
import { presetProject } from '../designPresets';
import { footprint } from '../builtins';
import { variantById } from '../furniture';
import { Project } from '../types';
import { canon, ensureActivePreset } from '../workspace';
import { packReno, loadProjectBytes } from '../renoFile';
import { SAMPLE_HOMES, sampleHomes } from './index';

// Internal floor area each flat type should come to, m² (HDB quotes a little more: its figure
// counts the walls and the air-con ledge).
const AREA: Record<string, [number, number]> = {
  'preset-modern-organic': [78, 95],
  'preset-contemporary-luxury': [93, 112],
  'preset-warm-modern-vintage': [55, 70],
  'preset-wabi-sabi-japandi': [38, 50],
};

const project = sampleHomes();
const homes = project.presets.map((pr) => ({ pr, p: presetProject(project, pr) }));

describe('the sample homes', () => {
  it('are one valid project of four presets, opened on the first', () => {
    expect(() => Project.parse(project)).not.toThrow();
    expect(project.presets.map((x) => x.id)).toEqual(SAMPLE_HOMES.map((s) => s.id));
    expect(project.presets).toHaveLength(4);
    expect(project.activePresetId).toBe(project.presets[0].id);
    // Already a workspace: opening it must not add an "unsaved changes" copy.
    expect(ensureActivePreset(project)).toBe(project);
    for (const pr of project.presets) {
      expect(pr.camera).toBeDefined();
      expect(pr.thumbnail?.startsWith('data:image/jpeg;base64,')).toBe(true);
    }
  });

  it('are the same every time they are built', () => {
    expect(canon(sampleHomes())).toBe(canon(project));
  });

  it('survive being saved and opened', () => {
    const back = loadProjectBytes(packReno(project)).project;
    expect(back.presets.map((x) => x.name)).toEqual(project.presets.map((x) => x.name));
    expect(canon(back.walls)).toBe(canon(project.walls));
  });

  for (const { pr, p } of homes) {
    describe(pr.name, () => {
      const level = p.levels[0].id;
      const faces = findFaces(p, level);
      const outlines = Object.values(p.rooms).map((r) => ({ r, o: roomOutline(faces, r.seed) }));

      it('has every room closed and named, and the floor area of its flat type', () => {
        for (const { r, o } of outlines) {
          expect(o, `${r.name} is not closed`).toBeDefined();
          expect(r.name.length).toBeGreaterThan(0);
        }
        // Every enclosed space is a room: no nameless leftover between the walls.
        expect(faces.length).toBe(outlines.length);
        const total = outlines.reduce((t, x) => t + (x.o?.areaM2 ?? 0), 0);
        const [lo, hi] = AREA[pr.id];
        expect(total).toBeGreaterThan(lo);
        expect(total).toBeLessThan(hi);
      });

      it('has a household shelter, a bathroom, a main door and a window in every bedroom and the living room', () => {
        const names = Object.values(p.rooms).map((r) => r.name);
        expect(names).toContain('Household shelter');
        expect(names.some((n) => /bathroom/i.test(n))).toBe(true);
        expect(Object.values(p.openings).filter((o) => o.style === 'main')).toHaveLength(1);
        const solved = solvePlan(p, level);
        for (const { r, o } of outlines) {
          if (!/bedroom|living/i.test(r.name)) continue;
          const walls = new Set(o!.edgeWalls);
          const windows = Object.values(p.openings).filter((x) => x.kind === 'window' && walls.has(x.wallId));
          expect(windows.length, `${r.name} has no window`).toBeGreaterThan(0);
        }
        // Openings fit inside their walls.
        for (const o of Object.values(p.openings)) {
          const ws = solved.walls.get(o.wallId);
          expect(ws, `opening ${o.id} has no wall`).toBeDefined();
          expect(o.offset - o.width / 2, `${o.kind} ${o.id} runs past the start of its wall`).toBeGreaterThan(0);
          expect(o.offset + o.width / 2, `${o.kind} ${o.id} runs past the end of its wall`).toBeLessThan(ws!.length);
        }
      });

      it('uses only finishes and furniture that exist', () => {
        const known = new Set(Object.keys(p.materials));
        const used: string[] = [...Object.values(p.surfaces)];
        for (const b of Object.values(p.builtins)) used.push(...Object.values(b.materials));
        for (const f of Object.values(p.features)) used.push(f.materialId, ...(f.backMaterialId ? [f.backMaterialId] : []));
        for (const t of Object.values(p.treatments)) used.push(t.materialId, t.sheerMaterialId);
        for (const c of Object.values(p.ceilings)) used.push(c.materialId);
        for (const o of Object.values(p.openings)) used.push(...[o.leafMaterialId, o.frameMaterialId].filter((x): x is string => !!x));
        for (const r of Object.values(p.rooms)) if (r.skirting.height > 0) used.push(r.skirting.materialId);
        const missing = [...new Set(used)].filter((id) => !known.has(id));
        expect(missing).toEqual([]);
        expect(Object.keys(p.builtins).length).toBeGreaterThan(30);
        for (const b of Object.values(p.builtins)) {
          if (b.wallId) expect(p.walls[b.wallId], `${b.name} is fixed to a missing wall`).toBeDefined();
        }
        expect(variantById('v:sofa-curved')).toBeDefined();
      });

      it('has its lights inside rooms and its switches wired to lights that exist', () => {
        for (const l of Object.values(p.lights)) {
          const inside = outlines.some(({ o }) => o && pointInPolygon(l.position, o.inner));
          expect(inside, `light at ${l.position.x}, ${l.position.y} is outside every room`).toBe(true);
        }
        const switches = Object.values(p.electrical).filter((e) => e.kind.startsWith('switch'));
        expect(switches.length).toBeGreaterThan(1);
        for (const e of Object.values(p.electrical)) {
          expect(p.walls[e.wallId ?? '']).toBeDefined();
          expect(e.wallId).toBeDefined();
          for (const id of e.controls) expect(p.lights[id], `${e.label} controls a missing light`).toBeDefined();
        }
      });

      it('keeps loose furniture inside the home', () => {
        const xs = Object.values(p.walls).flatMap((w) => [w.a.x, w.b.x]);
        const ys = Object.values(p.walls).flatMap((w) => [w.a.y, w.b.y]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        // Inside the outer faces of the outer walls (75 mm beyond their centre lines).
        for (const b of Object.values(p.builtins)) {
          for (const c of footprint(b)) {
            const where = `${b.name} at ${Math.round(c.x)}, ${Math.round(c.y)}`;
            expect(c.x, where).toBeGreaterThanOrEqual(x0 + 75 - 1);
            expect(c.x, where).toBeLessThanOrEqual(x1 - 75 + 1);
            expect(c.y, where).toBeGreaterThanOrEqual(y0 + 75 - 1);
            expect(c.y, where).toBeLessThanOrEqual(y1 - 75 + 1);
          }
        }
      });
    });
  }
});
