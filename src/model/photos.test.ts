import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { MAX_PHOTOS, nextPhotoName, withPhoto, withoutPhoto } from './photos';
import { Project, type Photo } from './types';
import { captureDesign, ensureActivePreset } from './workspace';
import { loadProjectBytes, packReno } from './renoFile';

// A 1x1 JPEG, as a data URL.
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const photo = (i: number): Photo => ({ id: `photo-${i}`, name: `Photo ${i}`, createdAt: 1000 + i, width: 1920, height: 1080, src: JPEG, presetName: 'Option A' });

describe('photos kept with the project', () => {
  it('a project from before photos opens with none', () => {
    const raw = JSON.parse(JSON.stringify(sampleProject())) as Record<string, unknown>;
    delete raw.photos;
    expect(Project.parse(raw).photos).toEqual([]);
  });

  it('adds the newest first, drops the oldest beyond the limit, and names them in order', () => {
    let p = sampleProject();
    expect(nextPhotoName(p)).toBe('Photo 1');
    for (let i = 1; i <= MAX_PHOTOS + 3; i++) p = withPhoto(p, photo(i));
    expect(p.photos).toHaveLength(MAX_PHOTOS);
    expect(p.photos[0].id).toBe(`photo-${MAX_PHOTOS + 3}`);
    expect(p.photos.at(-1)!.id).toBe('photo-4');
    expect(p.photos.map((x) => x.name)).not.toContain(nextPhotoName(p));
    expect(withoutPhoto(p, 'photo-10').photos.some((x) => x.id === 'photo-10')).toBe(false);
  });

  it('photos are not part of a design: presets do not copy them, and adding one leaves the active preset matching', () => {
    const p = ensureActivePreset(sampleProject());
    const q = withPhoto(p, photo(1));
    expect('photos' in captureDesign(q)).toBe(false);
    // Still the same preset, with no "(unsaved changes)" copy made.
    const again = ensureActivePreset(q);
    expect(again.presets).toHaveLength(p.presets.length);
    expect(again.activePresetId).toBe(p.activePresetId);
  });

  it('survive saving and opening a .reno file, stored as image files rather than text', () => {
    const p = withPhoto(withPhoto(ensureActivePreset(sampleProject()), photo(1)), photo(2));
    const bytes = packReno(p);
    const back = loadProjectBytes(bytes);
    expect(back.project.photos.map((x) => x.name)).toEqual(['Photo 2', 'Photo 1']);
    expect(back.project.photos[0].src).toBe(JPEG);
    expect(back.project.photos[0].presetName).toBe('Option A');
  });
});
