import { beforeEach, describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { useProject } from './store';
import { Project } from './types';
import { loadProjectBytes, packReno } from './renoFile';
import { addWall } from './commands';
import { newPreset, openPreset } from './designPresets';
import {
  MAX_REFERENCE_IMAGES, addReferenceImage, addReferenceSwatch, hexFromRgb, normalHex, removeReferenceImage, removeReferenceSwatch,
  renameReferenceImage, updateReferenceSwatch,
} from './references';

// A 1x1 PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const st = () => useProject.getState();
const board = () => st().project.references;

describe('colour codes', () => {
  it('reads the ways a colour is typed', () => {
    expect(normalHex('#AABBCC')).toBe('#aabbcc');
    expect(normalHex('abc')).toBe('#aabbcc');
    expect(normalHex('  #1a2B3c ')).toBe('#1a2b3c');
    expect(normalHex('#abcd')).toBeNull();
    expect(normalHex('beige')).toBeNull();
  });
  it('writes a colour from its channels', () => {
    expect(hexFromRgb(255, 0, 127.6)).toBe('#ff0080');
    expect(hexFromRgb(-4, 300, 9)).toBe('#00ff09');
  });
});

describe('the reference board', () => {
  beforeEach(() => st().load(sampleProject()));

  it('holds pictures and colours, without making undo steps', () => {
    const a = addReferenceImage('Floor plan', PNG, 1, 1)!;
    addReferenceImage('Mood', PNG, 1, 1);
    renameReferenceImage(a.id, 'HDB floor plan');
    expect(board().images.map((x) => x.name)).toEqual(['HDB floor plan', 'Mood']);
    expect(addReferenceSwatch('#C9B8A3', 'Walls')).toBe(true);
    expect(addReferenceSwatch('c9b8a3')).toBe(true); // the same colour again: kept once
    expect(addReferenceSwatch('not a colour')).toBe(false);
    expect(board().swatches.map((s) => [s.color, s.name])).toEqual([['#c9b8a3', 'Walls']]);
    const sw = board().swatches[0];
    updateReferenceSwatch(sw.id, { color: '#112233', name: 'Feature wall' });
    updateReferenceSwatch(sw.id, { color: 'nonsense' }); // ignored
    expect(board().swatches[0]).toMatchObject({ color: '#112233', name: 'Feature wall' });
    expect(st().dirty).toBe(true);
    expect(st().past).toHaveLength(0);
    removeReferenceImage(a.id);
    removeReferenceSwatch(sw.id);
    expect(board()).toEqual({ images: [expect.objectContaining({ name: 'Mood' })], swatches: [] });
  });

  it('is not taken away by undo, and is the same board in every option', () => {
    addReferenceImage('Floor plan', PNG, 1, 1);
    addReferenceSwatch('#445566');
    addWall({ x: -5000, y: -5000 }, { x: -3000, y: -5000 }, { type: 'lightweight', thickness: 90 }, 'level-1');
    st().undo();
    expect(board().images).toHaveLength(1);
    const first = st().project.activePresetId!;
    newPreset('Option B');
    expect(board().images).toHaveLength(1);
    addReferenceSwatch('#778899');
    openPreset(first);
    expect(board().swatches.map((s) => s.color)).toEqual(['#445566', '#778899']);
    // The board is not part of a design: no option's stored copy carries it.
    for (const pr of st().project.presets) expect(pr.design.references).toBeUndefined();
  });

  it('stops at a full board', () => {
    for (let i = 0; i < MAX_REFERENCE_IMAGES; i++) expect(addReferenceImage(`p${i}`, PNG, 1, 1)).not.toBeNull();
    expect(addReferenceImage('one too many', PNG, 1, 1)).toBeNull();
    expect(board().images).toHaveLength(MAX_REFERENCE_IMAGES);
  });

  it('is saved in the .reno file, each picture as an image file', () => {
    addReferenceImage('Floor plan', PNG, 1, 1);
    addReferenceSwatch('#445566', 'Walls', 'Floor plan');
    const back = loadProjectBytes(packReno(st().project, 'test')).project;
    expect(back.references).toEqual(board());
    expect(back.references.images[0].src).toBe(PNG);
  });

  it('is empty in a project saved before it existed', () => {
    const { references: _r, ...old } = sampleProject();
    expect(Project.parse(old).references).toEqual({ images: [], swatches: [] });
  });
});
