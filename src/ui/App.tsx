import { openProject, saveProject } from './fileio';
import { useEffect } from 'react';
import { useProject } from '../model/store';
import { useUI } from './uiStore';
import { Toolbar } from './Toolbar';
import { Viewport3D } from './Viewport3D';
import { Plan2D } from './Plan2D';
import { SidePanel } from './SidePanel';
import { Inspector } from './Inspector';
import { StatusBar } from './StatusBar';
import { applyTheme } from './theme';

export function App() {
  const layout = useUI((s) => s.layout);

  // Tint the installed app's window buttons to the saved theme.
  useEffect(() => applyTheme(useUI.getState().theme), []);

  // Global shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const ui = useUI.getState();
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useProject.getState().undo();
      } else if (ctrl && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        useProject.getState().redo();
      } else if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveProject();
      } else if (ctrl && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void openProject();
      } else if (e.key === 'Escape') {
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
          {layout !== '3d' && (
            <div className="view-pane">
              <Plan2D />
            </div>
          )}
          {layout !== 'plan' && (
            <div className="view-pane">
              <Viewport3D />
            </div>
          )}
        </div>
        <Inspector />
      </div>
      <StatusBar />
    </div>
  );
}
