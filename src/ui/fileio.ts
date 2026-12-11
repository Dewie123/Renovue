import { parseProject, serializeProject, useProject } from '../model/store';
import { emptyProject, sampleProject } from '../model/sample';

interface Bridge {
  isElectron: boolean;
  saveProject: (name: string, json: string) => Promise<string | null>;
  openProject: () => Promise<{ path: string; json: string } | null>;
}
const bridge = (window as unknown as { renoview?: Bridge }).renoview;

const AUTOSAVE_KEY = 'renoview.autosave';

export async function saveProject() {
  const { project, markSaved } = useProject.getState();
  const json = serializeProject(project);
  const name = `${project.name.replace(/[^\w\- ]+/g, '').trim() || 'home'}.reno.json`;
  if (bridge?.isElectron) {
    const path = await bridge.saveProject(name, json);
    if (path) markSaved(path);
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
  markSaved(name);
}

export async function openProject() {
  if (bridge?.isElectron) {
    const res = await bridge.openProject();
    if (res) useProject.getState().load(parseProject(res.json), res.path);
    return;
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    try {
      useProject.getState().load(parseProject(await f.text()), f.name);
    } catch (e) {
      alert(`Could not open this file: ${String(e)}`);
    }
  };
  input.click();
}

export function newProject(sample = false) {
  useProject.getState().load(sample ? sampleProject() : emptyProject());
}

/** Autosave to local storage every 30 s when there are unsaved changes; restore on start. */
export function startAutosave() {
  try {
    const saved = localStorage.getItem(AUTOSAVE_KEY);
    if (saved) useProject.getState().load(parseProject(saved));
  } catch {
    localStorage.removeItem(AUTOSAVE_KEY);
  }
  let last = -1;
  const id = window.setInterval(() => {
    const { revision, project } = useProject.getState();
    if (revision === last) return;
    last = revision;
    try {
      localStorage.setItem(AUTOSAVE_KEY, serializeProject(project));
    } catch {
      /* storage full (large textures) - file save still works */
    }
  }, 30000);
  window.addEventListener('beforeunload', () => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, serializeProject(useProject.getState().project));
    } catch {
      /* ignore */
    }
  });
  return () => window.clearInterval(id);
}
