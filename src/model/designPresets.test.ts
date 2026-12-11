import { beforeEach, describe, expect, it } from 'vitest';
import { useProject } from './store';
import { sampleProject } from './sample';
import { assignMaterial } from './commands';
import { applyPreset, deletePreset, designUnstored, duplicatePreset, matchingPreset, nextPresetName, savePreset, updatePreset } from './designPresets';
import { loadProjectBytes, packReno } from './renoFile';

const st = () => useProject.getState();
const floorKey = () => `room:${Object.keys(st().project.rooms)[0]}:floor`;
const floorOf = () => {
  const p = st().project;
  return (p.schemes.find((s) => s.id === p.activeSchemeId) ?? p.schemes[0]).surfaces[floorKey()];
};

describe('design presets', () => {
  beforeEach(() => st().load(sampleProject()));

  it('stores the design and switches between presets', () => {
    expect(designUnstored(st().project)).toBe(true);
    assignMaterial(floorKey(), 'paint-white');
    const a = savePreset('Option A');
    assignMaterial(floorKey(), 'paint-sage');
    expect(designUnstored(st().project)).toBe(true);
    const b = savePreset('Option B');
    expect(nextPresetName(st().project)).toBe('Option C');

    applyPreset(a);
    expect(floorOf()).toBe('paint-white');
    expect(st().project.activePresetId).toBe(a);
    expect(matchingPreset(st().project)?.id).toBe(a);
    applyPreset(b);
    expect(floorOf()).toBe('paint-sage');
    // Presets and the project name survive a switch.
    expect(st().project.presets.map((p) => p.name)).toEqual(['Option A', 'Option B']);
    expect(st().project.name).toBe(sampleProject().name);
  });

  it('switching is one undo step', () => {
    assignMaterial(floorKey(), 'paint-white');
    const a = savePreset('A');
    assignMaterial(floorKey(), 'paint-sage');
    savePreset('B');
    applyPreset(a);
    expect(floorOf()).toBe('paint-white');
    st().undo();
    expect(floorOf()).toBe('paint-sage');
  });

  it('update, duplicate and delete', () => {
    const a = savePreset('A');
    assignMaterial(floorKey(), 'paint-sage');
    expect(designUnstored(st().project)).toBe(true);
    updatePreset(a);
    expect(designUnstored(st().project)).toBe(false);
    const c = duplicatePreset(a)!;
    expect(st().project.presets.map((p) => p.name)).toEqual(['A', 'A copy']);
    deletePreset(a);
    expect(st().project.activePresetId).toBeUndefined();
    expect(st().project.presets.map((p) => p.id)).toEqual([c]);
  });

  it('presets round-trip through a .reno file', () => {
    assignMaterial(floorKey(), 'paint-sage');
    savePreset('A', { thumbnail: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
    const back = loadProjectBytes(packReno(st().project)).project;
    expect(back.presets).toHaveLength(1);
    expect(back.presets[0].thumbnail).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    st().load(back);
    expect(designUnstored(st().project)).toBe(false);
  });
});
