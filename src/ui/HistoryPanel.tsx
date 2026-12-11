// Version history (Edit → Version history), in the style of Google Docs: the project's versions,
// newest first under date headings, each expandable into its individual steps. Clicking a version
// or step previews it in the plan and 3D view with its changes outlined; "Restore this version"
// makes it the current design as a new step, so nothing is ever lost.
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, History, Pencil, RotateCcw, X } from 'lucide-react';
import { useProject } from '../model/store';
import { changesOf, describeChanges, groupVersions, isChanged, ORIGIN, type ChangeSet, type TimelineEntry, type Version } from '../model/history';
import type { SurfaceInfo } from '../geometry/build3d';
import { useUI } from './uiStore';

const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function dayLabel(t: number) {
  const d = new Date(t);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
export const whenLabel = (t: number) => `${dayLabel(t) === 'Today' ? '' : `${dayLabel(t)}, `}${time(t)}`;

/** The steps whose changes to outline for the previewed step: its version, up to that step. */
function previewSteps(timeline: TimelineEntry[], names: Record<string, string>, id: string): TimelineEntry[] {
  if (id === ORIGIN) return [];
  for (const v of groupVersions(timeline, names)) {
    const i = v.entries.findIndex((e) => e.id === id);
    if (i >= 0) return v.id === id ? v.entries : [v.entries[i]];
  }
  return [];
}

/** What the previewed version changed (null when not previewing or highlighting is off). */
export function usePreviewChanges(): ChangeSet | null {
  const preview = useProject((s) => s.preview);
  const timeline = useProject((s) => s.timeline);
  const names = useProject((s) => s.versionNames);
  const on = useUI((s) => s.historyHighlight);
  return useMemo(() => (preview && on ? changesOf(previewSteps(timeline, names, preview.id)) : null), [preview, timeline, names, on]);
}

/** 3D: does a mesh belong to something the previewed version changed? */
export function meshChanged(c: ChangeSet, info: SurfaceInfo): boolean {
  switch (info.kind) {
    case 'wall': case 'reveal': case 'top':
      return isChanged(c, 'wall', info.id, info.key) || isChanged(c, 'opening', info.id, info.key);
    case 'floor': case 'ceiling': case 'skirting': case 'threshold':
      return isChanged(c, 'room', info.id, info.key) || isChanged(c, 'ceiling', info.id, info.key);
    default:
      return isChanged(c, info.kind, info.id, info.key);
  }
}

/** Label for the version a step belongs to, e.g. "Today, 3:42 pm" or its name. */
function stepTitle(timeline: TimelineEntry[], names: Record<string, string>, id: string): string {
  if (id === ORIGIN) return 'the start of the history';
  const e = timeline.find((x) => x.id === id);
  return names[id] ? `“${names[id]}”` : e ? whenLabel(e.at) : 'this version';
}

export function HistoryPanel() {
  const timeline = useProject((s) => s.timeline);
  const names = useProject((s) => s.versionNames);
  const preview = useProject((s) => s.preview);
  const { previewVersion, restoreVersion, nameVersion } = useProject.getState();
  const ui = useUI();
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [namedOnly, setNamedOnly] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);

  const versions = useMemo(() => groupVersions(timeline, names).reverse(), [timeline, names]);
  const shown = namedOnly ? versions.filter((v) => v.name) : versions;
  const currentId = timeline[timeline.length - 1]?.id ?? ORIGIN;
  const viewing = preview?.id ?? currentId;
  const close = () => { previewVersion(null); ui.set({ historyOpen: false }); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === 'Escape' && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'))) {
        if (useProject.getState().preview) previewVersion(null);
        else close();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let lastDay = '';
  return (
    <aside className="inspector history-panel" aria-label="Version history">
      <header className="hist-head">
        <History size={16} />
        <h2>Version history</h2>
        <button className="icon-btn" onClick={close} title="Close version history (Esc)" aria-label="Close"><X size={16} /></button>
      </header>
      <div className="hist-tools">
        <label className="check"><input type="checkbox" checked={ui.historyHighlight} onChange={(e) => ui.set({ historyHighlight: e.target.checked })} /> Highlight changes</label>
        <label className="check"><input type="checkbox" checked={namedOnly} onChange={(e) => setNamedOnly(e.target.checked)} /> Named versions only</label>
      </div>
      {!timeline.length && <div className="hint">No changes yet. Every change you make is recorded here and saved with the project, so you can go back to any earlier version.</div>}
      <div className="hist-list">
        {shown.map((v) => {
          const day = dayLabel(v.end);
          const heading = day !== lastDay ? <div className="hist-day" key={`d-${v.id}`}>{day}</div> : null;
          lastDay = day;
          const isCurrent = v.id === currentId;
          const active = viewing === v.id;
          const containsViewing = v.entries.some((e) => e.id === viewing);
          const expanded = open.has(v.id);
          return (
            <div key={v.id}>
              {heading}
              <div className={`hist-version${active ? ' active' : ''}${containsViewing && !active ? ' within' : ''}`}>
                <div className="hist-row" role="button" tabIndex={0}
                  onClick={() => previewVersion(isCurrent ? null : v.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter') previewVersion(isCurrent ? null : v.id); }}>
                  <button
                    className={`icon-btn hist-caret${expanded ? ' open' : ''}`} aria-label={expanded ? 'Hide steps' : 'Show steps'}
                    onClick={(e) => { e.stopPropagation(); setOpen((s) => { const n = new Set(s); if (n.has(v.id)) n.delete(v.id); else n.add(v.id); return n; }); }}
                  ><ChevronRight size={14} /></button>
                  <div className="hist-main">
                    {naming === v.id ? (
                      <input
                        className="hist-name-input" autoFocus defaultValue={v.name ?? ''} placeholder="Name this version"
                        onClick={(e) => e.stopPropagation()}
                        onBlur={(e) => { nameVersion(v.id, e.target.value); setNaming(null); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); }
                        }}
                      />
                    ) : (
                      <div className="hist-title">{v.name ?? time(v.end)}</div>
                    )}
                    <div className="hist-sub">
                      {v.name && <span>{time(v.end)} · </span>}
                      {isCurrent && <span className="hist-current">Current version · </span>}
                      {summary(v)}
                    </div>
                  </div>
                  <button className="icon-btn hist-name-btn" title={v.name ? 'Rename this version' : 'Name this version'}
                    onClick={(e) => { e.stopPropagation(); setNaming(v.id); }}><Pencil size={13} /></button>
                </div>
                {expanded && (
                  <ol className="hist-steps">
                    {[...v.entries].reverse().map((e) => (
                      <li key={e.id} className={`hist-step${viewing === e.id ? ' active' : ''}`} role="button" tabIndex={0}
                        onClick={() => previewVersion(e.id === currentId ? null : e.id)}
                        onKeyDown={(ev) => { if (ev.key === 'Enter') previewVersion(e.id === currentId ? null : e.id); }}
                        title={describeChanges(changesOf([e])) || e.label}>
                        <span className="hist-step-label">{e.label}</span>
                        <span className="hist-step-time">{time(e.at)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          );
        })}
        {timeline.length > 0 && !namedOnly && (
          <div className={`hist-version origin${viewing === ORIGIN ? ' active' : ''}`}>
            <div className="hist-row" role="button" tabIndex={0} onClick={() => previewVersion(ORIGIN)} onKeyDown={(e) => { if (e.key === 'Enter') previewVersion(ORIGIN); }}>
              <span className="hist-caret-space" />
              <div className="hist-main">
                <div className="hist-title">Start of history</div>
                <div className="hist-sub">The project before the first recorded change</div>
              </div>
            </div>
          </div>
        )}
        {namedOnly && !shown.length && <div className="hint">No named versions yet. Use the pencil on a version to name it, e.g. “Before meeting the ID”.</div>}
      </div>
      {preview && (
        <div className="hist-foot">
          <button className="primary" onClick={() => restoreVersion(preview.id, `Restored version from ${stepTitle(timeline, names, preview.id)}`)}>
            <RotateCcw size={14} /> Restore this version
          </button>
          <button onClick={() => previewVersion(null)}>Back to current</button>
        </div>
      )}
    </aside>
  );
}

function summary(v: Version): string {
  const d = describeChanges(changesOf(v.entries));
  const n = v.entries.length;
  const labels = [...new Set(v.entries.map((e) => e.label))];
  const what = d || labels.slice(0, 2).join(', ');
  return `${n} ${n === 1 ? 'change' : 'changes'}${what ? ` · ${what}` : ''}`;
}

/** Shown over the plan and 3D view while an older version is previewed. */
export function PreviewBanner() {
  const preview = useProject((s) => s.preview);
  const timeline = useProject((s) => s.timeline);
  const names = useProject((s) => s.versionNames);
  const changes = usePreviewChanges();
  if (!preview) return null;
  const { previewVersion, restoreVersion } = useProject.getState();
  const title = stepTitle(timeline, names, preview.id);
  const d = changes ? describeChanges(changes) : '';
  return (
    <div className="preview-banner" role="status">
      <History size={15} />
      <span>Viewing the version from <b>{title}</b>{d ? <span className="pb-changes"> · changed: {d}</span> : null}. Editing is paused.</span>
      <button className="primary" onClick={() => restoreVersion(preview.id, `Restored version from ${title}`)}><RotateCcw size={13} /> Restore this version</button>
      <button onClick={() => previewVersion(null)}>Back to current</button>
    </div>
  );
}
