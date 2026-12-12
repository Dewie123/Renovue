import { useProject } from '../model/store';
import { deleteSelection } from '../model/commands';
import { useUI } from './uiStore';
import { getViewport } from './Viewport3D';
import { newProject, openPath, openProject, refreshRecent, saveProject, useRecent } from './fileio';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { autoQualityTier, qualitySetting, setQualitySetting, subscribeQuality, TIER_LABEL } from '../render/quality';
import { ExportDialog } from './ExportDialog';
import { AboutDialog } from './AboutDialog';
import { RenderPhotoDialog } from './RenderPhotoDialog';
import { checkForUpdates, installUpdate, useAppInfo } from './updates';
import { Moon, Redo2, Sun, Undo2 } from 'lucide-react';
import { REDDIT_NAME, REDDIT_URL, openExternal } from './links';

/** A menu entry: an action, a check/radio toggle, a heading or a separator. */
type Item =
  | { sep: true }
  | { heading: string }
  | { label: string; onClick: () => void; shortcut?: string; checked?: boolean; radio?: boolean; disabled?: boolean; title?: string };

type MenuDef = { id: string; label: string; items: Item[] };

export function Toolbar() {
  const ui = useUI();
  // Re-render when the 3D quality setting, or what Automatic settled on, changes.
  const quality = useSyncExternalStore(subscribeQuality, qualitySetting);
  useSyncExternalStore(subscribeQuality, autoQualityTier);
  const [exportOpen, setExportOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState<'new' | 'gallery' | null>(null);
  const { channel, updates } = useAppInfo();
  const [open, setOpen] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const recent = useRecent((s) => s.files);
  useEffect(() => { if (open === 'file') void refreshRecent(); }, [open]);
  const { undo, redo, past, future, dirty, filePath, project } = useProject();
  const docName = filePath ? filePath.split(/[\\/]/).pop()! : project.name || 'Untitled';
  const activeName = project.presets.find((x) => x.id === project.activePresetId)?.name;

  // The window title follows the document (taskbar / Alt+Tab).
  useEffect(() => {
    document.title = `${dirty ? '• ' : ''}${docName} — Renovue`;
  }, [docName, dirty]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!barRef.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [open]);

  // Menus follow the layout: 3D-only controls disappear with the 3D view. Drawing tools live in
  // the left tool column (Photoshop-style), which only shows while the plan is open.
  const has3d = ui.layout !== 'plan';

  const allMenus: (MenuDef & { show?: boolean })[] = [
    {
      id: 'file', label: 'File', items: [
        { label: 'New empty project', shortcut: 'Ctrl+N', onClick: () => void newProject(false) },
        { label: 'Open sample homes', onClick: () => void newProject(true) },
        { sep: true },
        { label: 'Open…', shortcut: 'Ctrl+O', onClick: () => void openProject() },
        ...(recent.length ? [
          { heading: 'Recent' },
          ...recent.slice(0, 6).map((r) => ({ label: r.name, title: r.path, onClick: () => void openPath(r.path) })),
        ] as Item[] : []),
        { sep: true },
        { label: 'Save', shortcut: 'Ctrl+S', onClick: () => void saveProject() },
        { label: 'Save as…', shortcut: 'Ctrl+Shift+S', onClick: () => void saveProject({ as: true }) },
        { sep: true },
        { label: 'Export…', onClick: () => setExportOpen(true), title: 'Quantities, cost, electrical schedule, DXF plan, PDF report' },
      ],
    },
    {
      id: 'edit', label: 'Edit', items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !past.length, onClick: undo },
        { label: 'Redo', shortcut: 'Ctrl+Y', disabled: !future.length, onClick: redo },
        { sep: true },
        {
          label: 'History', shortcut: 'Ctrl+Alt+Shift+H', checked: ui.historyOpen,
          title: 'See every version of this project, preview any of them and restore it',
          onClick: () => { if (ui.historyOpen) useProject.getState().previewVersion(null); ui.set({ historyOpen: !ui.historyOpen }); },
        },
        { sep: true },
        { label: 'Delete selection', shortcut: 'Del', disabled: !ui.selection, onClick: () => { deleteSelection(ui.selection); ui.select(null); } },
        { label: 'Deselect', shortcut: 'Esc', disabled: !ui.selection, onClick: () => ui.select(null) },
      ],
    },
    {
      id: 'view', label: 'View', items: [
        { heading: 'Layout' },
        { label: '2D plan + 3D', radio: true, checked: ui.layout === 'split', onClick: () => ui.set({ layout: 'split' }) },
        { label: '2D plan only', radio: true, checked: ui.layout === 'plan', onClick: () => ui.set({ layout: 'plan' }) },
        { label: '3D only', radio: true, checked: ui.layout === '3d', onClick: () => ui.set({ layout: '3d' }) },
        ...(has3d ? [
          { heading: '3D camera' },
          { label: 'Top view', onClick: () => { ui.set({ navMode: 'orbit' }); getViewport()?.standardView('top'); } },
          { label: 'Walk at eye height', checked: ui.navMode === 'walk', onClick: () => ui.set({ navMode: ui.navMode === 'walk' ? 'orbit' : 'walk' }) },
          { heading: '3D show' },
          { label: 'Ceilings', checked: !ui.hideCeilings, onClick: () => ui.set({ hideCeilings: !ui.hideCeilings }) },
        ] as Item[] : []),
        { sep: true },
        {
          label: 'Reference board', checked: ui.refOpen, onClick: () => ui.set({ refOpen: !ui.refOpen }),
          title: 'Your floor plan, reference pictures and colour scheme, kept beside your work. Also the Reference button on the left.',
        },
        { heading: 'Theme' },
        { label: 'Dark', radio: true, checked: ui.theme === 'dark', onClick: () => ui.setTheme('dark') },
        { label: 'Light', radio: true, checked: ui.theme === 'light', onClick: () => ui.setTheme('light') },
      ],
    },
    {
      id: 'render', label: 'Render', show: has3d, items: [
        { heading: 'Show the home' },
        { label: 'After renovation', radio: true, checked: ui.phase === 'proposed', onClick: () => ui.set({ phase: 'proposed' }) },
        { label: 'Before (existing)', radio: true, checked: ui.phase === 'existing', onClick: () => ui.set({ phase: 'existing' }) },
        { label: 'Show changes (demolish / build)', radio: true, checked: ui.phase === 'changes', onClick: () => ui.set({ phase: 'changes' }) },
        { sep: true },
        { heading: 'Photo' },
        {
          label: 'Render photo…', onClick: () => setPhotoOpen('new'),
          title: 'Make a photo-realistic picture of the 3D view as it is now. You choose the size and quality first; nothing is rendered until you confirm.',
        },
        { label: `Photos (${project.photos.length})…`, disabled: project.photos.length === 0, onClick: () => setPhotoOpen('gallery'), title: 'The photos rendered in this project' },
      ],
    },
    {
      id: 'settings', label: 'Settings', items: [
        {
          label: 'Developer Readouts', checked: ui.devReadouts, onClick: () => ui.set({ devReadouts: !ui.devReadouts }),
          title: 'Show the renderer, frame rate, exposure (EV) and average light level (lux) in the corner of the 3D view',
        },
        { sep: true },
        { heading: '3D view quality' },
        {
          label: quality === 'auto' ? `Automatic (${TIER_LABEL[autoQualityTier()]} on this computer)` : 'Automatic', radio: true, checked: quality === 'auto',
          onClick: () => setQualitySetting('auto'), title: 'Measures this computer and picks the best quality that still moves smoothly',
        },
        { label: 'High', radio: true, checked: quality === 'high', onClick: () => setQualitySetting('high'), title: 'Bounce light, contact shadows, reflections, glow and smooth edges' },
        { label: 'Medium', radio: true, checked: quality === 'medium', onClick: () => setQualitySetting('medium'), title: 'Contact shadows, reflections, glow and smooth edges; lighter on the graphics card' },
        { label: 'Low', radio: true, checked: quality === 'low', onClick: () => setQualitySetting('low'), title: 'No screen effects: for older laptops' },
      ],
    },
    {
      id: 'help', label: 'Help', items: [
        ...(updates.state === 'ready' ? [{ label: `Restart to install ${updates.version}`, onClick: () => void installUpdate() }] : []),
        { label: 'Check for updates', disabled: channel === 'dev' || updates.state === 'disabled' || updates.state === 'checking' || updates.state === 'downloading', onClick: () => { void checkForUpdates(); setAboutOpen(true); } },
        { label: 'Show the tour', onClick: () => ui.set({ tourOpen: true }), title: 'A short walk through the main parts of the app' },
        { sep: true },
        { label: 'About Renovue', onClick: () => setAboutOpen(true) },
      ],
    },
    {
      id: 'community', label: 'Community', items: [
        {
          label: `Reddit - ${REDDIT_NAME}`, onClick: () => openExternal(REDDIT_URL),
          title: 'Opens the Renovue community on Reddit in your browser: ask questions, share your designs and suggest features',
        },
      ],
    },
  ];

  const menus = allMenus.filter((m) => m.show !== false);

  return (
    <div className="toolbar menubar titlebar" ref={barRef}>
      <span className="brand"><img src="./favicon.png" alt="" width={18} height={18} /> Renovue
        {channel !== 'production' && (
          <span className={`channel-badge ${channel}`} title={channel === 'test' ? 'Renovue Test: test builds, separate data' : 'Development build'}>
            {channel === 'test' ? 'TEST' : 'DEV'}
          </span>
        )}
      </span>
      <nav className="menus">
        {menus.map((m) => (
          <div key={m.id} className="menu">
            <button
              className={`menu-title${open === m.id ? ' open' : ''}`} data-tour={`menu-${m.id}`}
              onClick={() => setOpen(open === m.id ? null : m.id)}
              onPointerEnter={() => open && open !== m.id && setOpen(m.id)}
            >{m.label}</button>
            {open === m.id && (
              <div className="menu-list" role="menu">
                {m.items.map((it, i) => {
                  if ('sep' in it) return <div key={i} className="menu-sep" />;
                  if ('heading' in it) return <div key={i} className="menu-heading">{it.heading}</div>;
                  return (
                    <button
                      key={i} role="menuitem" className="menu-item" disabled={it.disabled} title={it.title}
                      onClick={() => { it.onClick(); setOpen(null); }}
                    >
                      <span className="mark">{it.checked ? (it.radio ? '●' : '✓') : ''}</span>
                      <span className="label">{it.label}</span>
                      {it.shortcut && <span className="shortcut">{it.shortcut}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </nav>

      {/* Empty title-bar space drags the window; the document name sits in the middle. */}
      <div className="titlebar-doc" title={filePath ?? 'Not saved yet'}>
        <span className="doc-name">{docName}</span>
        {dirty && <span className="doc-dirty" title="Unsaved changes" />}
        {activeName && (
          <button
            className="doc-preset" onClick={() => ui.set({ leftPanel: 'presets' })}
            title={`You are working in the preset “${activeName}”. Click to see every preset.`}
          >{activeName}</button>
        )}
      </div>

      {/* Always-visible essentials: undo/redo, current tool, render mode, time of day. */}
      <div className="quick">
        <button className="icon-btn" disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 size={16} /></button>
        <button className="icon-btn" disabled={!future.length} onClick={redo} title="Redo (Ctrl+Y)" aria-label="Redo"><Redo2 size={16} /></button>
        <button
          className="icon-btn" onClick={() => ui.setTheme(ui.theme === 'dark' ? 'light' : 'dark')}
          title={ui.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} aria-label="Toggle theme"
        >{ui.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
      </div>
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {photoOpen && <RenderPhotoDialog start={photoOpen} onClose={() => setPhotoOpen(null)} />}
    </div>
  );
}
