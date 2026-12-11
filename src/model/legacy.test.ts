import { beforeEach, describe, expect, it } from 'vitest';
import type { Patch } from 'immer';
import { Project } from './types';
import { sampleProject } from './sample';
import { useProject } from './store';
import { openPreset } from './designPresets';
import { activePreset } from './workspace';
import { upgradeHistoryPatches } from './legacy';
import { loadProjectBytes } from './renoFile';
import { strToU8 } from 'fflate';

/** A schema-2 project as older versions saved it: finishes in schemes. */
function legacyProject(schemes: { id: string; name: string; surfaces: Record<string, string> }[], active: string, presets: unknown[] = []) {
  const { surfaces: _s, ...rest } = JSON.parse(JSON.stringify(sampleProject())) as Record<string, unknown>;
  return { ...rest, schema: 2, schemes, activeSchemeId: active, presets };
}

const A = { id: 's-a', name: 'Warm oak', surfaces: { 'room:r-living:floor': 'spc-oak-natural' } };
const B = { id: 's-b', name: 'Grey tile', surfaces: { 'room:r-living:floor': 'tile-porcelain-grey-600' } };

describe('schemes → surfaces upgrade (schema 2 → 3)', () => {
  beforeEach(() => useProject.getState().load(sampleProject()));

  it('takes the active scheme as the finishes', () => {
    const p = Project.parse(legacyProject([A], 's-a'));
    expect(p.schema).toBe(3);
    expect(p.surfaces['room:r-living:floor']).toBe('spc-oak-natural');
    expect('schemes' in p).toBe(false);
    // A single scheme is just the design: no presets are invented.
    expect(p.presets).toEqual([]);
  });

  it('turns every scheme into a preset when there were several, so none is lost', () => {
    const p = Project.parse(legacyProject([A, B], 's-b'));
    expect(p.surfaces['room:r-living:floor']).toBe('tile-porcelain-grey-600');
    expect(p.presets.map((x) => x.name)).toEqual(['Warm oak', 'Grey tile']);
    useProject.getState().load(p);
    // The current design is the active scheme's preset...
    expect(activePreset(useProject.getState().project)?.name).toBe('Grey tile');
    // ...and the other scheme can be switched to.
    openPreset(p.presets[0].id);
    expect(useProject.getState().project.surfaces['room:r-living:floor']).toBe('spc-oak-natural');
  });

  it('keeps existing presets and adds only the inactive schemes', () => {
    const stored = { id: 'p1', name: 'Option A', createdAt: 1, updatedAt: 1, design: { ...legacyProject([A], 's-a'), name: undefined } };
    const p = Project.parse(legacyProject([A, B], 's-a', [stored]));
    expect(p.presets.map((x) => x.name)).toEqual(['Option A', 'Grey tile']);
    // The stored preset's design was upgraded too.
    const d = p.presets[0].design as Record<string, unknown>;
    expect(d.schemes).toBeUndefined();
    expect((d.surfaces as Record<string, string>)['room:r-living:floor']).toBe('spc-oak-natural');
  });

  it('opens an old .reno.json file', () => {
    const { project } = loadProjectBytes(strToU8(JSON.stringify(legacyProject([A, B], 's-a'))));
    expect(project.surfaces['room:r-living:floor']).toBe('spc-oak-natural');
    expect(project.presets).toHaveLength(2);
  });

  it('leaves current projects alone', () => {
    const p = sampleProject();
    expect(Project.parse(p)).toEqual(p);
  });
});

describe('version history upgrade', () => {
  it('maps the active scheme to surfaces and drops what no longer exists', () => {
    const patches: Patch[] = [
      { op: 'replace', path: ['schemes', 1, 'surfaces', 'wall:w1:L'], value: 'paint-sage' },
      { op: 'replace', path: ['schemes', 0, 'surfaces', 'wall:w1:L'], value: 'paint-white' },
      { op: 'replace', path: ['schemes', 1, 'name'], value: 'x' },
      { op: 'replace', path: ['activeSchemeId'], value: 's-a' },
      { op: 'replace', path: ['walls', 'w1', 'height'], value: 2600 },
      { op: 'add', path: ['presets', 0], value: { id: 'p', name: 'P', design: { schemes: [A], activeSchemeId: 's-a', walls: {} } } },
    ];
    const out = upgradeHistoryPatches(patches, 1);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({ op: 'replace', path: ['surfaces', 'wall:w1:L'], value: 'paint-sage' });
    expect(out[1].path).toEqual(['walls', 'w1', 'height']);
    const design = (out[2] as { value: { design: Record<string, unknown> } }).value.design;
    expect(design.schemes).toBeUndefined();
    expect(design.surfaces).toEqual(A.surfaces);
  });
});
