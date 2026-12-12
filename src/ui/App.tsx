import { isProjectFile, newProject, openDroppedFile, openProject, saveProject } from './fileio';
import { DialogHost } from './Dialog';
import { ToastHost } from './Toast';
import { switchToPreset } from './PresetsTab';
import { CompareView, stopCompare } from './CompareView';
import { LayoutSyncBar } from './LayoutSync';
import { initAppInfo } from './updates';
import { MATERIAL_MIME } from './dropTarget';
import { useEffect } from 'react';
import { historyHooks, REPAIR_LABEL, useProject } from '../model/store';
import { HistoryPanel, PreviewBanner } from './HistoryPanel';
import { toast } from './Toast';
import { useUI } from './uiStore';
import { Toolbar } from './Toolbar';
import { Viewport3D } from './Viewport3D';
import { Plan2D } from './Plan2D';
import { SidePanel } from './SidePanel';
import { Inspector } from './Inspector';
import { StatusBar } from './StatusBar';
import { applyTheme } from './theme';
import { ReferencePanel } from './ReferencePanel';
import { Tour } from './Tour';

export function App() {
  const layout = useUI((s) => s.layout);
  // Comparing options is read-only: the properties pane steps aside to give the views room.
  const comparing = useUI((s) => !!s.compare);
  const historyOpen = useUI((s) => s.historyOpen);

  // While an older version is previewed, edits are paused: say why instead of silently ignoring them.
  useEffect(() => {
    let last = 0;
    historyHooks.onBlockedEdit = () => {
      if (Date.now() - last < 2500) return;
      last = Date.now();
      toast('You are viewing an older version. Restore it, or go back to the current version, to make changes.');
    };
    historyHooks.onRepair = () => {
      toast('This plan had walls drawn on top of each other. They have been repaired, so rooms get their floors and doors and windows show again.', {
        ms: 12000, action: { label: 'Undo', onClick: () => { if (useProject.getState().past.at(-1)?.label === REPAIR_LABEL) useProject.getState().undo(); } },
      });
    };
  }, []);

  // Version, channel and update status from Electron (no-op in a browser).
  useEffect(() => { void initAppInfo(); }, []);

  // Tint the installed app's window buttons to the saved theme.
  useEffect(() => applyTheme(useUI.getState().theme), []);

  // File shortcuts work everywhere, including while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); void saveProject({ as: e.shiftKey }); }
      else if (k === 'o' && !e.shiftKey) { e.preventDefault(); void openProject(); }
      else if (k === 'n' && !e.shiftKey) { e.preventDefault(); void newProject(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Alt+1…9 switches to design preset 1…9 (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[1-9]$/.test(e.code)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const pr = useProject.getState().project.presets[Number(e.code.slice(5)) - 1];
      if (!pr) return;
      e.preventDefault();
      void switchToPreset(pr.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Drop a .reno (or old .reno.json) file anywhere on the window to open it. Material drags
  // carry their own type and are left to the plan / 3D view.
  useEffect(() => {
    const isFileDrag = (e: DragEvent) => !!e.dataTransfer && e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes(MATERIAL_MIME);
    const over = (e: DragEvent) => { if (isFileDrag(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; } };
    const drop = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      const f = [...(e.dataTransfer!.files)].find((x) => isProjectFile(x.name));
      if (f) void openDroppedFile(f);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);

  // Global shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const ui = useUI.getState();
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.altKey && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        if (ui.historyOpen) useProject.getState().previewVersion(null);
        ui.set({ historyOpen: !ui.historyOpen });
      } else if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useProject.getState().undo();
      } else if (ctrl && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        useProject.getState().redo();
      } else if (e.key === 'Escape') {
        if (ui.historyOpen) return; // the history panel handles Esc (leave the preview, then close)
        if (ui.compare) { stopCompare(); return; }
        ui.setTool('select');
        ui.select(null);
      } else if (!ctrl && ui.navMode !== 'walk') {
        const map: Record<string, Parameters<typeof ui.setTool>[0]> = {
          v: 'select', w: 'wall', r: 'room', d: 'door', n: 'window', l: 'light', e: 'electrical', m: 'measure', b: 'builtin',
        };
        const tool = map[e.key.toLowerCase()];
        if (tool) ui.setTool(tool);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app">
      <Toolbar />
      <div className="workspace">
        <SidePanel />
        <div className={`views layout-${layout}`}>
          <PreviewBanner />
          {layout !== '3d' && (
            <div className="view-pane" data-tour="plan">
              <Plan2D />
            </div>
          )}
          {layout !== 'plan' && (
            <div className="view-pane" data-tour="view3d">
              <Viewport3D />
            </div>
          )}
          {comparing && <CompareView />}
          {!comparing && <LayoutSyncBar />}
        </div>
        {historyOpen ? <HistoryPanel /> : !comparing && <Inspector />}
      </div>
      <StatusBar />
      <ReferencePanel />
      <Tour />
      <DialogHost />
      <ToastHost />
    </div>
  );
}
