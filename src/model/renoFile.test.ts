import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync, strFromU8 } from 'fflate';
import { loadProjectBytes, packReno, renoThumbnail, RenoFileError } from './renoFile';
import { sampleProject } from './sample';
import { serializeProject } from './store';
import { Project } from './types';

// A 1x1 PNG as a data URL, standing in for a material photo.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function withPhotos() {
  const p = sampleProject();
  const ids = Object.keys(p.materials);
  p.materials[ids[0]].map = PNG;
  p.materials[ids[1]].map = PNG; // the same photo twice: stored once
  return p;
}

describe('.reno file', () => {
  it('round-trips a project exactly, photos included', () => {
    const p = withPhotos();
    const back = loadProjectBytes(packReno(p)).project;
    expect(back).toEqual(Project.parse(p));
  });

  it('stores photos as real image files, deduplicated, not inside the JSON', () => {
    const files = unzipSync(packReno(withPhotos()));
    const textures = Object.keys(files).filter((n) => n.startsWith('textures/'));
    expect(textures).toHaveLength(1);
    expect(textures[0]).toMatch(/\.png$/);
    expect(files[textures[0]].slice(1, 4)).toEqual(strToU8('PNG'));
    expect(strFromU8(files['project.json'])).not.toContain('data:image');
    expect(JSON.parse(strFromU8(files['manifest.json'])).format).toBe('renovue');
  });

  it('includes a plan thumbnail', () => {
    expect(renoThumbnail(packReno(sampleProject()))).toMatch(/^<svg|<\?xml/);
  });

  it('still opens legacy .reno.json text files', () => {
    const p = sampleProject();
    const { project, manifest } = loadProjectBytes(strToU8(serializeProject(p)));
    expect(manifest).toBeNull();
    expect(project.name).toBe(p.name);
  });

  it('still opens .reno files saved before the rename (format "3drenoview")', () => {
    const p = sampleProject();
    const files = unzipSync(packReno(p));
    const m = JSON.parse(strFromU8(files['manifest.json']));
    files['manifest.json'] = strToU8(JSON.stringify({ ...m, format: '3drenoview' }));
    expect(loadProjectBytes(zipSync(files)).project.name).toBe(p.name);
  });

  it('refuses files from a newer app and non-project files with a clear message', () => {
    const files = unzipSync(packReno(sampleProject()));
    const m = JSON.parse(strFromU8(files['manifest.json']));
    files['manifest.json'] = strToU8(JSON.stringify({ ...m, fileVersion: 99 }));
    expect(() => loadProjectBytes(zipSync(files))).toThrow(/newer version/);
    expect(() => loadProjectBytes(strToU8('hello'))).toThrow(RenoFileError);
    expect(() => loadProjectBytes(zipSync({ 'a.txt': strToU8('x') }))).toThrow(/not a Renovue/);
  });

  it('is much smaller than the old JSON when photos are present', () => {
    const p = sampleProject();
    // A ~300 KB "photo" (random bytes compress badly, like a real JPEG).
    const raw = new Uint8Array(300_000).map(() => Math.floor(Math.random() * 256));
    let s = '';
    for (let i = 0; i < raw.length; i += 0x8000) s += String.fromCharCode(...raw.subarray(i, i + 0x8000));
    p.materials[Object.keys(p.materials)[0]].map = `data:image/jpeg;base64,${btoa(s)}`;
    const json = serializeProject(p).length;
    const reno = packReno(p).length;
    expect(reno).toBeLessThan(json * 0.8);
  });
});
