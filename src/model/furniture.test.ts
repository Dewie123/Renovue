import { beforeEach, describe, expect, it } from 'vitest';
import { useProject } from './store';
import { sampleProject } from './sample';
import { Project, type BuiltIn } from './types';
import { CATALOGUE, catalogueEntry, createBuiltin } from './builtins';
import { FURNITURE, VARIANTS, isLoose, lampLight, variantById } from './furniture';
import { DEFAULT_MATERIALS, LIBRARY_ADDITIONS, MATERIAL_LIBRARY } from './presets';
import { newPreset } from './designPresets';
import { activePreset } from './workspace';
import { builtinShapes } from '../geometry/builtins3d';
import { lampSources } from '../render/lighting';
import { findFaces, roomOutline, solvePlan, type RoomOutline } from '../geometry/plan';

const st = () => useProject.getState();
const LIB = new Set(DEFAULT_MATERIALS.map((m) => m.id));
const LVL = () => sampleProject().levels[0].id;

describe('loose furniture', () => {
  beforeEach(() => st().load(sampleProject()));

  it('every piece and every ready-made variant uses finishes that are in the library', () => {
    for (const e of FURNITURE) for (const s of e.slots) expect(LIB.has(s.default), `${e.kind}.${s.slot} -> ${s.default}`).toBe(true);
    for (const v of VARIANTS) for (const [slot, id] of Object.entries(v.materials)) expect(LIB.has(id), `${v.id}.${slot} -> ${id}`).toBe(true);
  });

  it('variants are valid: unique ids, known options, option values the piece offers', () => {
    expect(new Set(VARIANTS.map((v) => v.id)).size).toBe(VARIANTS.length);
    expect(VARIANTS.length).toBeGreaterThan(120);
    for (const v of VARIANTS) {
      expect(v.id.startsWith('v:')).toBe(true);
      expect(isLoose(v.kind), v.id).toBe(true);
      const entry = catalogueEntry(v.kind);
      for (const [key, value] of Object.entries(v.params)) {
        const def = entry.params.find((d) => d.key === key);
        expect(def, `${v.id}: option ${key}`).toBeTruthy();
        if (def?.type === 'select') expect(def.options!.map(([k]) => k), `${v.id}: ${key}=${value}`).toContain(value);
      }
      for (const slot of Object.keys(v.materials)) expect(entry.slots.some((s) => s.slot === slot), `${v.id}: slot ${slot}`).toBe(true);
      expect(variantById(v.id)).toBe(v);
    }
    // Every furniture kind is offered in at least one ready-made form.
    for (const e of FURNITURE) expect(VARIANTS.some((v) => v.kind === e.kind), e.kind).toBe(true);
  });

  it('every catalogue item and every variant builds real geometry, inside a sensible envelope', () => {
    const p = sampleProject();
    const specs = [
      ...CATALOGUE.map((c) => createBuiltin(c.kind, p.levels[0].id, { x: 2000, y: 2000 }, p, `t-${c.kind}`, 1)),
      ...VARIANTS.map((v) => createBuiltin(v.kind, p.levels[0].id, { x: 2000, y: 2000 }, p, `t-${v.id}`, 1, undefined, v)),
    ];
    for (const b of specs) {
      const shapes = builtinShapes(b);
      expect(shapes.size, `${b.id} has shapes`).toBeGreaterThan(0);
      let tris = 0;
      for (const g of shapes.values()) {
        const pos = g.getAttribute('position');
        tris += pos.count / 3;
        for (let i = 0; i < pos.count; i++) {
          const ok = Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i));
          if (!ok) throw new Error(`${b.id}: a vertex is not a number`);
        }
        g.dispose();
      }
      // Furniture is drawn every frame in a home with dozens of pieces: keep each one light.
      if (isLoose(b.kind)) expect(tris, `${b.id} triangles`).toBeLessThan(60000);
    }
  });

  it('furniture stays where it is put; pieces that live against a wall still snap to it', () => {
    const p = sampleProject();
    const solved = solvePlan(p, p.levels[0].id).walls;
    const near = { x: 300, y: 3000 }; // 300 mm from the living room's west wall
    const chair = createBuiltin('armchair', p.levels[0].id, near, p, 'a', 400, solved, variantById('v:armchair-tub'));
    expect(chair.wallId).toBeUndefined();
    expect(chair.rotation).toBe(0);
    const sofa = createBuiltin('sofa', p.levels[0].id, near, p, 's', 400, solved, variantById('v:sofa-3'));
    expect(sofa.wallId).toBeTruthy();
  });

  it('a lamp gives light only when it is switched on, from where its bulb is', () => {
    const p = sampleProject();
    const lvl = p.levels[0].id;
    const lamp = createBuiltin('floor-lamp', lvl, { x: 2000, y: 3000 }, p, 'l1', 1, undefined, variantById('v:lamp-floor-drum'));
    expect(lampLight(lamp)).toMatchObject({ lumens: 800, spread: 'all' });
    expect(lampLight({ ...lamp, params: { ...lamp.params, on: false } })).toBeNull();
    expect(lampLight({ ...lamp, params: { ...lamp.params, lumens: 0 } })).toBeNull();
    expect(lampLight(createBuiltin('sofa', lvl, { x: 0, y: 0 }, p, 's', 1))).toBeNull();
    const fan = createBuiltin('ceiling-fan', lvl, { x: 2000, y: 3000 }, p, 'f1', 1);
    expect(lampLight(fan)).toBeNull(); // the fan's light kit starts switched off
    const project: Project = { ...p, builtins: { ...p.builtins, l1: lamp, f1: fan } };
    const faces = findFaces(project, lvl);
    const outlines = new Map<string, RoomOutline>();
    for (const r of Object.values(project.rooms)) { const o = roomOutline(faces, r.seed); if (o) outlines.set(r.id, o); }
    const src = lampSources(project, lvl, outlines);
    expect(src).toHaveLength(1);
    expect(src[0].id).toBe('l1');
    // The bulb is over the middle of the lamp's footprint, below its top.
    expect(src[0].pos[0]).toBeCloseTo(2, 1);
    expect(src[0].pos[2]).toBeCloseTo(3, 1);
    expect(src[0].pos[1]).toBeGreaterThan(1);
    expect(src[0].pos[1]).toBeLessThan(lamp.height / 1000);
    // Turned a quarter, an arc lamp's shade swings round with it.
    const arc = createBuiltin('floor-lamp', lvl, { x: 2000, y: 3000 }, p, 'l2', 1, undefined, variantById('v:lamp-floor-arc'));
    const a0 = lampSources({ ...p, builtins: { l2: arc } }, lvl, outlines)[0].pos;
    const a90 = lampSources({ ...p, builtins: { l2: { ...arc, rotation: 90 } as BuiltIn } }, lvl, outlines)[0].pos;
    expect(Math.abs(a0[0] - a90[0]) + Math.abs(a0[2] - a90[2])).toBeGreaterThan(0.5);
  });
});

describe('material library upgrades', () => {
  beforeEach(() => st().load(sampleProject()));

  it('a project from before the furniture finishes is given them, with no extra preset', () => {
    newPreset('B');
    const old = JSON.parse(JSON.stringify(st().project)) as Record<string, unknown> & { presets: { design: Record<string, unknown> }[] };
    const added = LIBRARY_ADDITIONS[2].map((m) => m.id);
    const strip = (d: Record<string, unknown>) => {
      delete d.materialLibrary;
      for (const id of added) delete (d.materials as Record<string, unknown>)[id];
    };
    strip(old);
    for (const pr of old.presets) strip(pr.design);
    expect((old.materials as Record<string, unknown>)['fabric-boucle-cream']).toBeUndefined();
    st().load(Project.parse(old));
    const p = st().project;
    expect(p.materialLibrary).toBe(MATERIAL_LIBRARY);
    for (const id of added) expect(p.materials[id], id).toBeTruthy();
    expect(p.presets.map((x) => x.name)).toEqual(['Option A', 'B']);
    expect(activePreset(p)?.name).toBe('B');
  });

  it('a material deleted from an up-to-date project stays deleted', () => {
    const cur = JSON.parse(JSON.stringify(st().project)) as Record<string, unknown>;
    delete (cur.materials as Record<string, unknown>)['fabric-velvet-rust'];
    const p = Project.parse(cur);
    expect(p.materials['fabric-velvet-rust']).toBeUndefined();
    expect(LVL()).toBeTruthy();
  });
});
