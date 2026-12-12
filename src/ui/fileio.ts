// Saving, opening and recovering projects.
//
// Files: .reno (ZIP container, see model/renoFile.ts). Legacy .reno.json files still open; saving
// one goes through Save As to a new .reno so the old file is never overwritten in a new format.
//
// Installed app (Electron): native dialogs; Save writes in place after the first time, atomically
// (temp file + rename) and keeps the previous version as <name>.reno.bak. A recent-files list,
// double-click in Explorer and dragging a file onto the window all open projects.
// Browser (dev): Save downloads the file, Open uses a file picker.
//
// Recovery: every 30 s (and when the window is hidden) a snapshot goes to IndexedDB. On start,
// a snapshot with unsaved changes offers "Restore unsaved work?"; a clean one just reopens.
import { create } from 'zustand';
import { createElement } from 'react';
import { useProject } from '../model/store';
import { emptyProject } from '../model/sample';
import { sampleHomes } from '../model/samples';
import { loadProjectBytes, packReno, RenoFileError } from '../model/renoFile';
import { Project } from '../model/types';
import { askChoice } from './Dialog';
import { useUI } from './uiStore';
import { clearSnapshot, readSnapshot, writeSnapshot } from './recovery';
import { markTourSeen, tourSeen, wantsTour } from './tourSteps';

export interface RecentFile { path: string; name: string; mtime: number }

interface Bridge {
  isElectron: boolean;
  saveProjectAs: (suggestedName: string, bytes: Uint8Array) => Promise<string | null>;
  writeProject: (path: string, bytes: Uint8Array) => Promise<string>;
  openProjectDialog: () => Promise<{ path: string; bytes: Uint8Array } | null>;
  readProject: (path: string) => Promise<Uint8Array>;
  recentFiles: () => Promise<RecentFile[]>;
  launchFile: () => Promise<string | null>;
  pathForFile: (f: File) => string;
  onOpenFile: (cb: (path: string) => void) => void;
  onCloseRequest: (cb: () => void) => void;
  closeNow: () => void;
}
const bridge = (window as unknown as { renoview?: Partial<Bridge> }).renoview;
const electron = !!bridge?.isElectron && !!bridge.writeProject;
const api = bridge as Bridge;

const LEGACY_AUTOSAVE_KEY = 'renoview.autosave';
const APP_VERSION = '0.1.0';

/** Recent files for the File menu (Electron only; empty in a browser). */
export const useRecent = create<{ files: RecentFile[] }>(() => ({ files: [] }));
export async function refreshRecent() {
  if (electron) useRecent.setState({ files: await api.recentFiles() });
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const isReno = (p: string | null) => !!p && /\.reno$/i.test(p);
function suggestedName() {
  const { project, filePath } = useProject.getState();
  if (filePath) return baseName(filePath).replace(/(\.reno)?\.json$/i, '').replace(/\.reno$/i, '') + '.reno';
  return `${project.name.replace(/[^\w\- ]+/g, '').trim() || 'home'}.reno`;
}

async function showError(title: string, e: unknown) {
  const message = e instanceof RenoFileError ? e.message : e instanceof Error ? e.message : String(e);
  await askChoice({ title, message, choices: [{ id: 'ok', label: 'OK', kind: 'primary' }], cancelId: 'ok' });
}

/** Save. Returns true when the project ended up saved (false: cancelled or failed). */
export async function saveProject(opts: { as?: boolean } = {}): Promise<boolean> {
  // Saving always saves the current design, never a version being previewed.
  useProject.getState().previewVersion(null);
  const { project, filePath, markSaved, timeline, versionNames } = useProject.getState();
  let bytes: Uint8Array;
  try {
    bytes = packReno(project, APP_VERSION, { entries: timeline, names: versionNames });
  } catch (e) {
    await showError('Could not save', e);
    return false;
  }
  try {
    if (electron) {
      const path = !opts.as && isReno(filePath) ? await api.writeProject(filePath!, bytes) : await api.saveProjectAs(suggestedName(), bytes);
      if (!path) return false;
      markSaved(path);
      void refreshRecent();
    } else {
      const name = suggestedName();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      markSaved(name);
    }
  } catch (e) {
    await showError('Could not save', e);
    return false;
  }
  void snapshotNow();
  return true;
}

/**
 * Before replacing the open project: offer to save unsaved changes.
 * Returns true to go ahead, false when the user cancelled.
 */
export async function confirmDiscard(action = 'continuing'): Promise<boolean> {
  const { dirty, filePath, project } = useProject.getState();
  if (!dirty) return true;
  const name = filePath ? baseName(filePath) : project.name || 'this project';
  const r = await askChoice({
    title: `Save changes to ${name}?`,
    message: `Your changes will be lost if you don't save them before ${action}.`,
    choices: [
      { id: 'cancel', label: 'Cancel' },
      { id: 'discard', label: "Don't save" },
      { id: 'save', label: 'Save', kind: 'primary' },
    ],
    cancelId: 'cancel',
  });
  if (r === 'cancel') return false;
  if (r === 'save') return saveProject();
  return true;
}

function loadBytes(bytes: Uint8Array, path: string | null) {
  const { project, history } = loadProjectBytes(bytes);
  // A legacy .json keeps its name for display, but Save will ask for a new .reno path.
  useProject.getState().load(project, path, history ?? undefined);
  void snapshotNow();
}

export async function openProject() {
  if (!(await confirmDiscard('opening another project'))) return;
  if (electron) {
    try {
      const res = await api.openProjectDialog();
      if (res) loadBytes(res.bytes, res.path);
      void refreshRecent();
    } catch (e) {
      await showError('Could not open this file', e);
    }
    return;
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.reno,.json,application/json';
  input.onchange = () => { const f = input.files?.[0]; if (f) void openDroppedFile(f, false); };
  input.click();
}

/** Open a file from the recent list (Electron). */
export async function openPath(path: string, ask = true) {
  if (ask && !(await confirmDiscard('opening another project'))) return;
  try {
    loadBytes(await api.readProject(path), path);
  } catch (e) {
    await showError('Could not open this file', e);
  }
  void refreshRecent();
}

/** A project file dropped on the window (or picked in a browser). */
export async function openDroppedFile(f: File, ask = true) {
  if (ask && !(await confirmDiscard('opening another project'))) return;
  try {
    const path = electron && api.pathForFile ? api.pathForFile(f) || f.name : f.name;
    loadBytes(new Uint8Array(await f.arrayBuffer()), path);
  } catch (e) {
    await showError('Could not open this file', e);
  }
  void refreshRecent();
}

export const isProjectFile = (name: string) => /\.reno$|\.json$/i.test(name);

export async function newProject(sample = false) {
  if (!(await confirmDiscard('starting a new project'))) return;
  useProject.getState().load(sample ? sampleHomes() : emptyProject());
  // Start on the plan: Plan tools open, no side panel, nothing selected.
  useUI.getState().set({ leftPanel: 'none', drawOpen: true, tool: 'select', selection: null, compare: null, layout: 'split' });
  void snapshotNow();
}

// ---- Recovery snapshots ---------------------------------------------------------------------

let lastSnapRevision = -1;
let lastSnapDirty: boolean | null = null;

async function snapshotNow() {
  const { revision, dirty, filePath, timeline, versionNames, preview } = useProject.getState();
  const project = preview?.current ?? useProject.getState().project;
  if (revision === lastSnapRevision && dirty === lastSnapDirty) return;
  lastSnapRevision = revision;
  lastSnapDirty = dirty;
  try {
    await writeSnapshot({ bytes: packReno(project, APP_VERSION, { entries: timeline, names: versionNames }), dirty, filePath, name: project.name, savedAt: Date.now() });
  } catch {
    /* IndexedDB unavailable: saving to a file still works */
  }
}

function timeAgo(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'less than a minute ago';
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const d = new Date(t);
  return `on ${d.toLocaleDateString()} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** Start of the session: restore or reopen work, then keep recovery snapshots up to date. */
export async function startSession() {
  // One-time move of the old localStorage autosave into the recovery store.
  const legacy = localStorage.getItem(LEGACY_AUTOSAVE_KEY);
  if (legacy) {
    try {
      const p = Project.parse(JSON.parse(legacy));
      if (!(await readSnapshot().catch(() => undefined))) {
        await writeSnapshot({ bytes: packReno(p, APP_VERSION), dirty: false, filePath: null, name: p.name, savedAt: Date.now() });
      }
    } catch {
      /* unreadable: drop it */
    }
    localStorage.removeItem(LEGACY_AUTOSAVE_KEY);
  }

  const launch = electron ? await api.launchFile() : null;
  const snap = await readSnapshot().catch(() => undefined);
  let opened = false;
  if (snap?.dirty) {
    const r = await askChoice({
      title: 'Restore unsaved work?',
      message: createElement('span', null,
        'The last session of ', createElement('b', null, snap.filePath ? baseName(snap.filePath) : snap.name),
        ` ended with changes that were not saved (last kept ${timeAgo(snap.savedAt)}).`),
      choices: [
        { id: 'discard', label: 'Discard' },
        { id: 'restore', label: 'Restore', kind: 'primary' },
      ],
      cancelId: 'restore',
    });
    if (r === 'restore') {
      try {
        { const r = loadProjectBytes(snap.bytes); useProject.getState().load(r.project, snap.filePath, r.history ?? undefined); }
        useProject.setState({ dirty: true });
        opened = true;
      } catch (e) {
        await showError('Could not restore', e);
      }
    } else {
      await clearSnapshot().catch(() => {});
    }
  }
  if (!opened && launch) {
    await openPath(launch, false);
    opened = true;
  }
  if (!opened && snap && !snap.dirty) {
    try {
      { const r = loadProjectBytes(snap.bytes); useProject.getState().load(r.project, snap.filePath, r.history ?? undefined); }
      opened = true;
    } catch {
      /* fall through to the sample */
    }
  }
  if (!opened && electron) {
    // Nothing to restore (e.g. last time ended with "Don't save"): reopen the last project file.
    const recent = await api.recentFiles().catch(() => []);
    if (recent[0]) await openPath(recent[0].path, false);
  }
  lastSnapRevision = useProject.getState().revision;
  lastSnapDirty = useProject.getState().dirty;
  void refreshRecent();

  // The tour shows itself once, on a computer where the app has never been used. Someone who
  // already has work here (an update brought the tour to them) is not interrupted: Help has it.
  if (!tourSeen()) {
    const used = !!snap || !!launch || (electron ? (await api.recentFiles().catch(() => [])).length > 0 : false);
    if (wantsTour({ seen: false, used })) useUI.getState().set({ tourOpen: true });
    else markTourSeen();
  }

  window.setInterval(() => void snapshotNow(), 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void snapshotNow(); });

  if (electron) {
    // Double-clicked a .reno while the app was already open.
    api.onOpenFile((p) => void openPath(p));
    // Closing the window: offer to save first.
    api.onCloseRequest(async () => {
      const { dirty } = useProject.getState();
      if (!dirty) {
        await snapshotNow(); // a clean snapshot reopens this project next time
        return api.closeNow();
      }
      const ok = await confirmDiscard('closing');
      if (!ok) return;
      if (useProject.getState().dirty) await clearSnapshot().catch(() => {}); // "Don't save"
      else await snapshotNow();
      api.closeNow();
    });
  } else {
    window.addEventListener('beforeunload', (e) => {
      void snapshotNow();
      // Production browser build: the browser's own "Leave site?" prompt. Not in dev, where
      // Vite reloads the page on its own.
      if (import.meta.env.PROD && useProject.getState().dirty) e.preventDefault();
    });
  }
}
