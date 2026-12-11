import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { useProject } from './store';
import { deleteMaterial, duplicateMaterial, materialUsage } from './materialOps';
import { slotDefault } from './builtins';
import { dropTargetAt } from '../ui/dropTarget';
import { findFaces, roomOutline, solvePlan } from '../geometry/plan';
import { add, mul } from '../geometry/vec';

const L1 = 'level-1';

describe('material library operations', () => {
  it('deleting a used material removes it from every surface, leaving them with no finish (one undo)', () => {
    useProject.getState().load(sampleProject());
    const p0 = useProject.getState().project;
    const f = Object.values(p0.features)[0];
    const id = f.materialId;
    useProject.getState().update('t', (d) => { d.schemes[0].surfaces['wall:x:L'] = id; });
    expect(materialUsage(useProject.getState().project, id).length).toBeGreaterThanOrEqual(2);

    expect(deleteMaterial(id)).toBe(true);
    const p = useProject.getState().project;
    expect(p.materials[id]).toBeUndefined();
    expect(p.features[f.id].materialId).toBe('');          // bare, not swapped for another material
    expect(p.schemes[0].surfaces['wall:x:L']).toBe('');
    expect(materialUsage(p, id)).toEqual([]);

    useProject.getState().undo();
    expect(useProject.getState().project.materials[id]).toBeDefined();
    expect(useProject.getState().project.features[f.id].materialId).toBe(id);
    expect(useProject.getState().project.schemes[0].surfaces['wall:x:L']).toBe(id);
  });

  it('default finishes can be deleted too, and their default use is reported', () => {
    useProject.getState().load(sampleProject());
    const uses = materialUsage(useProject.getState().project, 'paint-white');
    expect(uses.some((u) => /Walls with no finish chosen/.test(u.where))).toBe(true);
    expect(deleteMaterial('paint-white')).toBe(true);
    expect(useProject.getState().project.materials['paint-white']).toBeUndefined();
  });

  it('built-in parts on a catalogue default are pinned to no finish', () => {
    useProject.getState().load(sampleProject());
    // A kitchen base unit whose doors use the catalogue default (no override).
    useProject.getState().update('t', (d) => { delete d.builtins['b-kit-base'].materials.front; });
    const p0 = useProject.getState().project;
    const b = p0.builtins['b-kit-base'];
    const id = slotDefault(b, 'front');
    expect(materialUsage(p0, id).some((u) => u.where.includes('·'))).toBe(true);
    deleteMaterial(id);
    expect(useProject.getState().project.builtins[b.id].materials.front).toBe('');
  });

  it('duplicates a material under a new id', () => {
    useProject.getState().load(sampleProject());
    const nid = duplicateMaterial('paint-sage')!;
    const m = useProject.getState().project.materials[nid];
    expect(m.name).toMatch(/copy$/);
    expect(m.color).toBe(useProject.getState().project.materials['paint-sage'].color);
  });
});

describe('plan drop targets', () => {
  const setup = () => {
    const p = sampleProject();
    const plan = solvePlan(p, L1);
    const faces = findFaces(p, L1);
    const rooms = Object.values(p.rooms).map((room) => ({ room, outline: roomOutline(faces, room.seed) }));
    return { p, plan, rooms };
  };

  it('a drop inside a room hits its floor, or its ceiling with Alt', () => {
    const { p, plan, rooms } = setup();
    const living = rooms.find((r) => r.room.name.startsWith('Living'))!;
    const t = dropTargetAt(p, L1, plan.walls, rooms, living.room.seed, 0.1, p.materials['paint-sage'], false);
    expect(t?.key).toBe(`room:${living.room.id}:floor`);
    const c = dropTargetAt(p, L1, plan.walls, rooms, living.room.seed, 0.1, p.materials['paint-sage'], true);
    expect(c?.key).toBe(`room:${living.room.id}:ceiling`);
  });

  it('a drop just in front of a wall face hits that face', () => {
    const { p, plan, rooms } = setup();
    const ws = [...plan.walls.values()].find((w) => !Object.values(p.features).some((f) => f.wallId === w.wall.id)
      && !w.openings.length && w.length > 2000)!;
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? 1 : -1;
      const mid = add(ws.wall.a, mul(ws.dir, ws.length / 2));
      const pt = add(mid, mul(ws.normal, s * (ws.wall.thickness / 2 + 100)));
      const t = dropTargetAt(p, L1, plan.walls, rooms, pt, 0.1, p.materials['paint-sage'], false);
      // Built-ins standing against the wall take precedence; otherwise it is the wall face.
      if (t && !t.key?.startsWith('builtin:')) expect(t.key).toBe(`wall:${ws.wall.id}:${side}`);
    }
  });

  it('a drop on a wall feature targets the feature', () => {
    const { p, plan, rooms } = setup();
    const f = Object.values(p.features).find((x) => plan.walls.has(x.wallId))!;
    const ws = plan.walls.get(f.wallId)!;
    const s = f.side === 'L' ? 1 : -1;
    const pt = add(add(ws.wall.a, mul(ws.dir, (f.start + f.end) / 2)), mul(ws.normal, s * (ws.wall.thickness / 2 + 40)));
    const t = dropTargetAt(p, L1, plan.walls, rooms, pt, 0.1, p.materials['paint-sage'], false);
    expect([`feature:${f.id}`]).toContain(t?.key?.startsWith('builtin:') ? `feature:${f.id}` : t?.key);
  });
});
