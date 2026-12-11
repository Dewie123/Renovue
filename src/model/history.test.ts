import { describe, expect, it } from 'vitest';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { sampleProject } from './sample';
import { useProject } from './store';
import { changesOf, compact, groupVersions, ORIGIN, stateAt, VERSION_GAP_MS, type TimelineEntry } from './history';
import { loadProjectBytes, packReno } from './renoFile';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const st = () => useProject.getState();
const rename = (name: string) => st().update('Rename project', (d) => void (d.name = name));

describe('version history', () => {
  it('records every edit, and undo/redo as steps of their own', () => {
    st().load(sampleProject());
    rename('A');
    rename('B');
    st().undo();
    st().redo();
    expect(st().timeline.map((e) => e.label)).toEqual(['Rename project', 'Rename project', 'Undo: Rename project', 'Redo: Rename project']);
  });

  it('reconstructs the state after any step, and before the first', () => {
    st().load(sampleProject());
    const original = st().project.name;
    rename('A');
    rename('B');
    rename('C');
    const [a, b] = st().timeline;
    expect(stateAt(st().project, st().timeline, a.id).name).toBe('A');
    expect(stateAt(st().project, st().timeline, b.id).name).toBe('B');
    expect(stateAt(st().project, st().timeline, ORIGIN).name).toBe(original);
  });

  it('keeps undone work reachable even after a new edit replaces it', () => {
    st().load(sampleProject());
    rename('Kept');
    st().undo();
    rename('Other');
    const kept = st().timeline[0];
    expect(stateAt(st().project, st().timeline, kept.id).name).toBe('Kept');
  });

  it('previews without changing the design, and pauses edits', () => {
    st().load(sampleProject());
    rename('A');
    rename('B');
    const a = st().timeline[0];
    st().previewVersion(a.id);
    expect(st().project.name).toBe('A');
    rename('ignored');
    expect(st().preview?.current.name).toBe('B');
    st().previewVersion(null);
    expect(st().project.name).toBe('B');
    expect(st().timeline).toHaveLength(2);
  });

  it('restores as a new step that keeps later versions and can be undone', () => {
    st().load(sampleProject());
    rename('A');
    rename('B');
    const a = st().timeline[0];
    st().previewVersion(a.id);
    st().restoreVersion(a.id, 'Restored A');
    expect(st().preview).toBeNull();
    expect(st().project.name).toBe('A');
    expect(st().timeline.map((e) => e.label)).toEqual(['Rename project', 'Rename project', 'Restored A']);
    const b = st().timeline[1];
    expect(stateAt(st().project, st().timeline, b.id).name).toBe('B'); // the later version is still there
    st().undo();
    expect(st().project.name).toBe('B');
  });

  it('groups steps into versions by pauses, sessions and names', () => {
    const e = (id: string, at: number, session = 's'): TimelineEntry => ({ id, label: id, at, session, kind: 'edit', redo: [], undo: [] });
    const list = [e('a', 0), e('b', 1000), e('c', 1000 + VERSION_GAP_MS + 1), e('d', 1000 + VERSION_GAP_MS + 2, 't'), e('e', 1000 + VERSION_GAP_MS + 3, 't')];
    expect(groupVersions(list, {}).map((v) => v.id)).toEqual(['b', 'c', 'e']);
    expect(groupVersions(list, { d: 'Named' }).map((v) => v.id)).toEqual(['b', 'c', 'd', 'e']);
  });

  it('lists what a version changed', () => {
    st().load(sampleProject());
    const wall = Object.keys(st().project.walls)[0];
    st().update('Move wall', (d) => void (d.walls[wall].thickness += 10));
    st().update('Paint', (d) => void (d.schemes[0].surfaces[`wall:${wall}:L`] = 'paint-sage'));
    const c = changesOf(st().timeline);
    expect([...c.walls]).toEqual([wall]);
    expect([...c.surfaces]).toEqual([`wall:${wall}:L`]);
  });

  it('compacts old versions into one step with the same effect', () => {
    st().load(sampleProject());
    const original = st().project.name;
    rename('A');
    rename('B');
    const old = st().timeline.map((e) => ({ ...e, at: e.at - 30 * 24 * 3600 * 1000 }));
    const c = compact(old, {});
    expect(c).toHaveLength(1);
    expect(stateAt(st().project, c, ORIGIN).name).toBe(original);
  });

  it('is saved in the .reno file, photos stored once, and reopens', () => {
    st().load(sampleProject());
    const m = Object.keys(st().project.materials)[0];
    st().update('Add photo', (d) => void (d.materials[m].map = PNG));
    rename('Saved');
    const bytes = packReno(st().project, '0', { entries: st().timeline, names: { [st().timeline[0].id]: 'With photo' } });
    expect(Object.keys(unzipSync(bytes)).filter((n) => n.startsWith('textures/'))).toHaveLength(1);
    const r = loadProjectBytes(bytes);
    expect(r.history?.entries).toHaveLength(2);
    expect(r.history?.names[st().timeline[0].id]).toBe('With photo');
    const first = r.history!.entries[0];
    expect(stateAt(r.project, r.history!.entries, first.id).materials[m].map).toBe(PNG);
    expect(stateAt(r.project, r.history!.entries, ORIGIN).materials[m].map).not.toBe(PNG);
  });

  it('drops history that does not belong to the saved project', () => {
    st().load(sampleProject());
    rename('X');
    const files = unzipSync(packReno(st().project, '0', { entries: st().timeline, names: {} }));
    const p = JSON.parse(strFromU8(files['project.json']));
    p.name = 'Edited outside Renovue';
    files['project.json'] = strToU8(JSON.stringify(p));
    const r = loadProjectBytes(zipSync(files));
    expect(r.project.name).toBe('Edited outside Renovue');
    expect(r.history).toBeNull();
  });
});
