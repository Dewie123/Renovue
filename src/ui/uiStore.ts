// Transient UI state (not saved in the project, not undoable).
import { create } from 'zustand';
import { applyTheme, storedTheme, type Theme } from './theme';

export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window' | 'opening' | 'light' | 'electrical' | 'measure' | 'roomLabel' | 'builtin';

export interface Selection {
  type: 'wall' | 'opening' | 'room' | 'light' | 'surface' | 'electrical' | 'object' | 'feature' | 'treatment' | 'builtin' | 'skirting';
  /** For 'skirting': the id of the room whose skirting it is. */
  id: string;
  /** For surfaces: the surface key. */
  key?: string;
}

interface UIState {
  tool: Tool;
  selection: Selection | null;
  levelId: string;
  hideCeilings: boolean;
  /** 3D shows the home after the renovation, before it, or the changes highlighted. */
  phase: 'proposed' | 'existing' | 'changes';
  layout: 'split' | 'plan' | '3d';
  navMode: 'orbit' | 'walk';
  /** Wall type used by the wall tool. */
  wallType: 'rc' | 'lightweight' | 'drywall' | 'brick' | 'glass';
  wallThickness: number;
  doorPreset: number;
  windowPreset: number;
  lightKind: 'downlight' | 'spot' | 'pendant' | 'ceiling' | 'wall' | 'strip' | 'track' | 'lamp';
  electricalKind: string;
  /** Catalogue kind placed by the built-in tool. */
  builtinKind: string;
  /** A My carpentry template placed by the built-in tool instead of builtinKind (null = catalogue item). */
  builtinTemplate: string | null;
  leftPanel: 'materials' | 'carpentry' | 'library' | 'lighting' | 'presets' | 'none';
  /** Version history panel (right side, in place of the properties pane). */
  historyOpen: boolean;
  /** Version history: outline what the previewed version changed. */
  historyHighlight: boolean;
  /** Whether the Plan button in the left rail has its tool list dropped down. */
  drawOpen: boolean;
  /** Presets: also move the 3D camera to the preset's saved camera when switching. */
  presetCamera: boolean;
  /** Settings › Developer Readouts: renderer, frame rate, exposure and light level in the 3D view (remembered). */
  devReadouts: boolean;
  /** The reference board (ReferencePanel): pictures and colours floating over the views. Remembered. */
  refOpen: boolean;
  /** A wall chain or a room rectangle is half drawn in the plan: the reference board keeps out from under the pointer. */
  planBusy: boolean;
  /** The guided tour of the app (Tour.tsx) is showing: on a first launch, or from Help. */
  tourOpen: boolean;
  /**
   * Compare view, over the plan and 3D panes: the options shown together ('current' = the design as
   * it is now, otherwise preset ids), side by side or split by a slider, each as its plan, its 3D view
   * or both. Null when not comparing.
   */
  compare: { ids: string[]; mode: 'side' | 'slider'; show: 'both' | '3d' | 'plan' } | null;
  /** Colour theme of the whole app (persisted outside the project). */
  theme: Theme;
  setTheme: (t: Theme) => void;
  setTool: (t: Tool) => void;
  select: (s: Selection | null) => void;
  set: (p: Partial<UIState>) => void;
}

export const useUI = create<UIState>((set) => ({
  tool: 'select',
  selection: null,
  levelId: 'level-1',
  hideCeilings: true,
  phase: 'proposed',
  layout: 'split',
  navMode: 'orbit',
  wallType: 'lightweight',
  wallThickness: 90,
  doorPreset: 1,
  windowPreset: 0,
  lightKind: 'downlight',
  electricalKind: 'socket-13a-twin',
  builtinKind: 'kitchen-base',
  builtinTemplate: null,
  // A new session starts on the plan: Plan tools dropped down, no side panel over the views.
  leftPanel: 'none',
  drawOpen: true,
  historyOpen: false,
  historyHighlight: true,
  presetCamera: false,
  devReadouts: readPref('devReadouts', false),
  refOpen: readPref('refOpen', false),
  planBusy: false,
  tourOpen: false,
  compare: null,
  theme: storedTheme(),
  setTheme: (theme) => { applyTheme(theme); set({ theme }); },
  // The Carpentry and Light tools work from their panels: choosing the tool opens the panel.
  setTool: (tool) => set(tool === 'builtin' ? { tool, leftPanel: 'carpentry' } : tool === 'light' ? { tool, leftPanel: 'lighting' } : { tool }),
  select: (selection) => set({ selection }),
  set: (p) => set((s) => {
    for (const k of PREFS) if (k in p) writePref(k, !!p[k]);
    // Opening Lighting arms the light tool, so a click in the plan places a fitting straight
    // away; leaving the panel puts the tool back to Select.
    if (p.leftPanel !== undefined && p.tool === undefined && p.leftPanel !== s.leftPanel) {
      if (p.leftPanel === 'lighting') return { ...p, tool: 'light' as Tool };
      if (s.leftPanel === 'lighting' && s.tool === 'light') return { ...p, tool: 'select' as Tool };
    }
    return p;
  }),
}));

/** UI settings remembered between sessions (localStorage, outside the project). */
const PREFS = ['devReadouts', 'refOpen'] as const;
function readPref(k: (typeof PREFS)[number], fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(`renovue.${k}`);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}
function writePref(k: (typeof PREFS)[number], v: boolean) {
  try { localStorage.setItem(`renovue.${k}`, v ? '1' : '0'); } catch { /* private mode: not remembered */ }
}
