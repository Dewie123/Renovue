// The guided tour: the app dims, one part of it is lit up, and a card beside it says what it is
// for, with Back / Next / Skip. It only shows and tells: nothing underneath can be clicked while
// it is up. It starts by itself on a first launch (fileio.startSession decides) and from
// Help › Show the tour. What it says is in tourSteps.ts.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useUI } from './uiStore';
import { stopCompare } from './CompareView';
import { useProject } from '../model/store';
import { TOUR_STEPS, markTourSeen } from './tourSteps';
import { openExternal } from './links';

interface Rect { x: number; y: number; w: number; h: number }

/** Room left around a lit control, and between it and the card. */
const PAD = 5;
const GAP = 14;
const EDGE = 12;

function measure(selectors: string[]): Rect[] {
  const out: Rect[] = [];
  for (const sel of selectors) {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) continue;
    const x = Math.max(2, r.left - PAD);
    const y = Math.max(2, r.top - PAD);
    out.push({ x, y, w: Math.min(window.innerWidth - 2, r.right + PAD) - x, h: Math.min(window.innerHeight - 2, r.bottom + PAD) - y });
  }
  return out;
}

const rounded = (r: Rect, k = 7) =>
  `M${r.x + k} ${r.y}h${r.w - 2 * k}a${k} ${k} 0 0 1 ${k} ${k}v${r.h - 2 * k}a${k} ${k} 0 0 1 ${-k} ${k}h${-(r.w - 2 * k)}a${k} ${k} 0 0 1 ${-k} ${-k}v${-(r.h - 2 * k)}a${k} ${k} 0 0 1 ${k} ${-k}z`;

/** Beside the lit control where there is room (right, left, below, above), else the middle of the window. */
function place(target: Rect | undefined, w: number, h: number): { left: number; top: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, vw - w - EDGE));
  const clampY = (y: number) => Math.max(EDGE, Math.min(y, vh - h - EDGE));
  if (!target) return { left: (vw - w) / 2, top: (vh - h) / 2 };
  const midY = clampY(target.y + target.h / 2 - h / 2);
  const midX = clampX(target.x + target.w / 2 - w / 2);
  if (target.x + target.w + GAP + w + EDGE <= vw) return { left: target.x + target.w + GAP, top: midY };
  if (target.x - GAP - w >= EDGE) return { left: target.x - GAP - w, top: midY };
  if (target.y + target.h + GAP + h + EDGE <= vh) return { left: midX, top: target.y + target.h + GAP };
  if (target.y - GAP - h >= EDGE) return { left: midX, top: target.y - GAP - h };
  return { left: (vw - w) / 2, top: (vh - h) / 2 };
}

export function Tour() {
  const open = useUI((s) => s.tourOpen);
  const [i, setI] = useState(0);
  const [holes, setHoles] = useState<Rect[]>([]);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;

  /** The side panel and reference board as they were before the tour, to put back afterwards. */
  const before = useRef<{ leftPanel: ReturnType<typeof useUI.getState>['leftPanel']; refOpen: boolean } | null>(null);

  const close = useCallback(() => {
    markTourSeen();
    const b = before.current;
    before.current = null;
    useUI.getState().set({ tourOpen: false, ...(b ? { leftPanel: b.leftPanel === 'lighting' ? 'none' : b.leftPanel, refOpen: b.refOpen } : {}) });
  }, []);

  // Starting: from the first step, with everything the tour points at on screen.
  useEffect(() => {
    if (!open) return;
    setI(0);
    const ui = useUI.getState();
    if (ui.compare) stopCompare();
    if (ui.historyOpen) useProject.getState().previewVersion(null);
    before.current = { leftPanel: ui.leftPanel, refOpen: ui.refOpen };
    ui.set({ layout: 'split', drawOpen: true, leftPanel: 'none', historyOpen: false, navMode: 'orbit' });
    ui.setTool('select');
  }, [open]);

  // Some steps open what they talk about (the reference board, the Presets panel) to show it.
  useEffect(() => {
    if (!open || !before.current) return;
    const show = TOUR_STEPS[i].show;
    useUI.getState().set({ leftPanel: show?.panel ?? 'none', refOpen: show?.board ? true : before.current.refOpen, tool: 'select' });
  }, [open, i]);

  // Where the lit controls are: now, once the app has settled after the step, and when the window changes.
  const layout = useCallback(() => {
    setSize({ w: window.innerWidth, h: window.innerHeight });
    setHoles(measure(TOUR_STEPS[i].targets));
  }, [i]);
  useLayoutEffect(() => {
    if (!open) return;
    layout();
    const raf = requestAnimationFrame(layout);
    const late = window.setTimeout(layout, 250);
    window.addEventListener('resize', layout);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(late); window.removeEventListener('resize', layout); };
  }, [open, layout]);

  useLayoutEffect(() => {
    if (!open || !card.current) return;
    setPos(place(holes[0], card.current.offsetWidth, card.current.offsetHeight));
  }, [open, holes, i, size]);

  useEffect(() => { if (open) next.current?.focus(); }, [open, i]);

  // The keyboard belongs to the tour while it is up: the app's own shortcuts would act unseen.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) { e.stopPropagation(); return; }
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (i === TOUR_STEPS.length - 1) close(); else setI(i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); if (i > 0) setI(i - 1); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, i, close]);

  if (!open) return null;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={`Tour, step ${i + 1} of ${TOUR_STEPS.length}: ${step.title}`}>
      <svg className="tour-dim" width={size.w} height={size.h} aria-hidden>
        <path fillRule="evenodd" d={`M0 0H${size.w}V${size.h}H0Z${holes.map((r) => rounded(r)).join('')}`} />
        {holes.map((r, k) => <path key={k} className="tour-ring" d={rounded(r)} />)}
      </svg>
      <div ref={card} className="tour-card" style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}>
        <div className="tour-count">{i + 1} of {TOUR_STEPS.length}</div>
        <h3>{step.title}</h3>
        {step.body.map((p, k) => <p key={k}>{p}</p>)}
        <div className="tour-actions">
          {!last && <button className="tour-skip" onClick={close} title="Close the tour (Esc). Help › Show the tour plays it again.">Skip tour</button>}
          <span className="tour-space" />
          {step.link && <button onClick={() => openExternal(step.link!.url)}>{step.link.label}</button>}
          {i > 0 && <button onClick={() => setI(i - 1)}>Back</button>}
          <button ref={next} className="primary" onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
