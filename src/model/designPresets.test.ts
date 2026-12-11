import { beforeEach, describe, expect, it } from 'vitest';
import { useProject } from './store';
import { sampleProject } from './sample';
import { assignMaterial } from './commands';
import { deletePreset, duplicatePreset, newPreset, nextPresetName, openPreset, applyLayoutToPresets, keepLayoutHere, presetProject } from './designPresets';
import { activePreset, ensureActivePreset, pendingLayoutChanges } from './workspace';
import { loadProjectBytes, packReno } from './renoFile';

const st = () => useProject.getState();
const floorKey = () => `room:${Object.keys(st().project.rooms)[0]}:floor`;
const floorOf = () => st().project.surfaces[floorKey()];
const firstWall = () => Object.keys(st().project.walls)[0];
const moveWall = (dx: number) => st().update('Move wall', (d) => { d.walls[firstWall()].a.x += dx; });

describe('presets as tabs in a workspace', () => {
  beforeEach(() => st().load(sampleProject()));

  it('a project always has an open preset ("Option A")', () => {
    expect(st().project.presets.map((p) => p.name)).toEqual(['Option A']);
    expect(activePreset(st().project)?.name).toBe('Option A');
  });

  it('edits stay in the preset they were made in when switching', () => {
    const a = st().project.activePresetId!;
    assignMaterial(floorKey(), 'paint-white');
    const b = newPreset('Option B');
    expect(st().project.activePresetId).toBe(b);
    expect(floorOf()).toBe('paint-white'); // a new option starts as a copy
    assignMaterial(floorKey(), 'paint-sage');

    openPreset(a);
    expect(floorOf()).toBe('paint-white');
    openPreset(b);
    expect(floorOf()).toBe('paint-sage'); // kept without any "update" step
    expect(st().project.presets.map((p) => p.name)).toEqual(['Option A', 'Option B']);
    expect(st().project.name).toBe(sampleProject().name);
    expect(nextPresetName(st().project)).toBe('Option C');
  });

  it('switching is one undo step', () => {
    const a = st().project.activePresetId!;
    newPreset('B');
    assignMaterial(floorKey(), 'paint-sage');
    openPreset(a);
    expect(floorOf()).not.toBe('paint-sage');
    st().undo();
    expect(floorOf()).toBe('paint-sage');
  });

  it('duplicate copies the live design; delete opens a neighbour and keeps the last one', () => {
    const a = st().project.activePresetId!;
    assignMaterial(floorKey(), 'paint-sage');
    const c = duplicatePreset(a)!;
    expect(presetProject(st().project, st().project.presets.find((p) => p.id === c)!).surfaces[floorKey()]).toBe('paint-sage');
    expect(deletePreset(a)).toBe(true);
    expect(st().project.activePresetId).toBe(c);
    expect(floorOf()).toBe('paint-sage');
    expect(deletePreset(c)).toBe(false);
    expect(st().project.presets).toHaveLength(1);
  });

  it('File > Save writes every preset, the open one as it is now', () => {
    const a = st().project.activePresetId!;
    newPreset('B');
    assignMaterial(floorKey(), 'paint-sage');
    const back = loadProjectBytes(packReno(st().project)).project;
    expect(back.presets).toHaveLength(2);
    st().load(back);
    expect(floorOf()).toBe('paint-sage');
    openPreset(a);
    expect(floorOf()).not.toBe('paint-sage');
  });

  it('a file from an older version with an unstored working copy loses nothing', () => {
    const p = st().project;
    const old = { ...p, surfaces: { ...p.surfaces, [floorKey()]: 'paint-sage' } };
    const fixed = ensureActivePreset(old);
    expect(fixed.presets.map((x) => x.name)).toEqual(['Option A', 'Option A (unsaved changes)']);
    expect(activePreset(fixed)?.name).toBe('Option A (unsaved changes)');
  });

  it('layout changes are offered to the other presets, and copied only when asked', () => {
    const a = st().project.activePresetId!;
    const b = newPreset('B');
    assignMaterial(floorKey(), 'paint-sage'); // a finish: never offered
    expect(pendingLayoutChanges(st().project)).toEqual([]);
    moveWall(100);
    const ch = pendingLayoutChanges(st().project);
    expect(ch).toEqual([{ coll: 'walls', id: firstWall() }]);

    applyLayoutToPresets(ch, [a]);
    expect(pendingLayoutChanges(st().project)).toEqual([]);
    const x = st().project.walls[firstWall()].a.x;
    openPreset(a);
    expect(st().project.walls[firstWall()].a.x).toBe(x); // the wall fix arrived
    expect(floorOf()).not.toBe('paint-sage'); // the finish did not
    openPreset(b);
  });

  it('"only this option" stops offering a change', () => {
    newPreset('B');
    moveWall(50);
    keepLayoutHere(pendingLayoutChanges(st().project));
    expect(pendingLayoutChanges(st().project)).toEqual([]);
  });
});

describe('daylight is part of a design', () => {
  beforeEach(() => st().load(sampleProject()));

  it('each preset keeps its own time of day and weather', () => {
    const a = st().project.activePresetId!;
    st().update('Time of day', (d) => { d.daylight.hour = 8; });
    const b = newPreset('Evening')!;
    st().update('Time of day', (d) => { d.daylight.hour = 19; d.daylight.weather = 'overcast'; });
    openPreset(a);
    expect(st().project.daylight).toMatchObject({ hour: 8, weather: 'sunny' });
    openPreset(b);
    expect(st().project.daylight).toMatchObject({ hour: 19, weather: 'overcast' });
    // And it survives a save.
    const back = loadProjectBytes(packReno(st().project)).project;
    expect(presetProject(back, back.presets.find((x) => x.id === a)!).daylight.hour).toBe(8);
    expect(back.daylight.hour).toBe(19);
  });

  it('a file from before daylight opens with a sunny mid-morning, the same presets and its facing', () => {
    newPreset('B');
    // Strip what an older version would not have written; its daylight lived in the camera settings.
    const raw = JSON.parse(JSON.stringify(st().project));
    delete raw.daylight;
    raw.environment.daylight = { enabled: true, hour: 19.5, northAngle: 40, sky: 'cloudy' };
    for (const pr of raw.presets) delete pr.design.daylight;
    const old = loadProjectBytes(new TextEncoder().encode(JSON.stringify(raw))).project;
    expect(old.daylight).toEqual({ hour: 10, weather: 'sunny', northAngle: 40 });
    st().load(old);
    // No "(unsaved changes)" copy: the stored designs are read with today's defaults.
    expect(st().project.presets.map((x) => x.name)).toEqual(['Option A', 'B']);
    expect(activePreset(st().project)?.name).toBe('B');
    openPreset(st().project.presets[0].id);
    expect(st().project.daylight.hour).toBe(10);
  });
});
