// Photoshop-style tool column: one icon per drawing tool, grouped, with the shortcut in the tooltip.
// Lives at the top of the left rail and only shows while the 2D plan is open (tools act in the plan).
import { useUI, type Tool } from './uiStore';

/** `short` is the label printed under the icon; `label` is the full name in the tooltip. */
export const TOOLS: { id: Tool; label: string; short: string; key: string; group: number; icon: string }[] = [
  { id: 'select', label: 'Select / move', short: 'Select', key: 'V', group: 0, icon: 'M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-3-6.6L6 18z' },
  { id: 'wall', label: 'Wall', short: 'Wall', key: 'W', group: 1, icon: 'M3 9h18v6H3zM7 9l-3 6M12 9l-3 6M17 9l-3 6M21 10l-2.5 5' },
  { id: 'room', label: 'Room (rectangle)', short: 'Room', key: 'R', group: 1, icon: 'M4 5h16v14H4zM4 5l3 3M20 5l-3 3M4 19l3-3M20 19l-3-3' },
  { id: 'door', label: 'Door', short: 'Door', key: 'D', group: 2, icon: 'M3 20h4M17 20h4M7 20V7M7 7a13 13 0 0 1 13 13' },
  { id: 'window', label: 'Window', short: 'Window', key: 'N', group: 2, icon: 'M2 10h4M18 10h4M2 14h4M18 14h4M6 9h12v6H6zM6 12h12' },
  { id: 'opening', label: 'Opening (no door leaf)', short: 'Opening', key: '', group: 2, icon: 'M2 12h6M16 12h6M8 7v10M16 7v10' },
  { id: 'builtin', label: 'Carpentry & built-ins (opens the Carpentry panel)', short: 'Carpentry', key: 'B', group: 3, icon: 'M4 4h16v16H4zM12 4v16M10 11v2M14 11v2M4 17h16' },
  { id: 'light', label: 'Light fitting', short: 'Light', key: 'L', group: 4, icon: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM7.8 7.8l8.4 8.4M16.2 7.8l-8.4 8.4' },
  { id: 'electrical', label: 'Electrical point: sockets, switches, data, aircon', short: 'Power', key: 'E', group: 4, icon: 'M5 3.5h14a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5zM12 6.5v4M7.5 14.5h3M13.5 14.5h3' },
  { id: 'roomLabel', label: 'Name a room', short: 'Name', key: '', group: 5, icon: 'M5 5h14M12 5v14M9 19h6' },
  { id: 'measure', label: 'Measure', short: 'Measure', key: 'M', group: 5, icon: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2' },
];


const PENCIL = 'M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5zM13.5 7l3 3M4 20h5';

function ToolIcon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/**
 * The Plan button (top of the rail): a pencil with a chevron. Clicking it drops the drawing tools down beneath it
 * (and folds them away again). While folded, a small icon of the active tool sits on its corner,
 * so you can see which tool is in use; the shortcut keys work either way.
 */
export function ToolColumn() {
  const tool = useUI((s) => s.tool);
  const open = useUI((s) => s.drawOpen);
  const set = useUI((s) => s.set);
  const setTool = useUI((s) => s.setTool);
  const active = TOOLS.find((t) => t.id === tool);
  return (
    <div className={`tool-col draw-group${open ? ' open' : ''}`} role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      <button
        className={`rail-btn draw-btn${open ? ' open' : ''}${!open && tool !== 'select' ? ' busy' : ''}`}
        onClick={() => set({ drawOpen: !open })}
        aria-expanded={open}
        title={open ? 'Hide plan tools' : `Plan tools: walls, rooms, doors, windows, lights, points${active && tool !== 'select' ? ` (current: ${active.label})` : ''}`}
      >
        <ToolIcon d={PENCIL} />
        <span>Plan <i className="chev">{open ? '▴' : '▾'}</i></span>
        {!open && active && tool !== 'select' && <span className="draw-current"><ToolIcon d={active.icon} size={11} /></span>}
      </button>
      {open && (
        <div className="tool-drop">
          {TOOLS.map((t, i) => (
            <div key={t.id} className="tool-cell">
              {i > 0 && TOOLS[i - 1].group !== t.group && <span className="tool-gap" />}
              <button
                className={`tool-btn${tool === t.id ? ' active' : ''}`}
                onClick={() => setTool(t.id)}
                aria-pressed={tool === t.id}
                aria-label={t.label}
                data-tip={t.key ? `${t.label}  (${t.key})` : t.label}
              >
                <ToolIcon d={t.icon} />
                {t.key && <span className="tool-key">{t.key}</span>}
                <span className="tool-label">{t.short}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
