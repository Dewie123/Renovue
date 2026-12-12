// The reference board: the pictures and the colour scheme kept with the project
// (model/references.ts), there to glance at while drawing. It is meant to stay out of the way:
//
//   - At rest it is only the picture, with the colour scheme as a row of dots under it. Its
//     controls (name, eyedropper, colours, remove, roll up, close, the other pictures, the resize
//     corner) appear while the mouse is over it.
//   - It starts small, in the bottom right corner of the plan, and its edges catch on the edges of
//     the plan and 3D panes when it is dragged near them.
//   - While you are drawing or dragging in the plan or the 3D view and the pointer comes near it,
//     it fades and lets the clicks through, so it never blocks a wall being placed.
//   - It is opened and closed with the Reference button in the left rail (or View > Reference
//     board). The enlarge button in its bar shows it large in the middle of the window; Esc, the
//     button again or a click outside puts it back.
//   - Rolled up, it is a small chip: a thumbnail and the colour dots.
//
// Where it is and how big is remembered on this computer; what is on it is saved in the project.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ImagePlus, Images, Maximize2, Minimize2, Minus, Palette, Pipette, Plus, Trash2, X } from 'lucide-react';
import { useProject } from '../model/store';
import {
  MAX_REFERENCE_IMAGES, addReferenceImage, addReferenceSwatch, hexFromRgb, normalHex, removeReferenceImage, removeReferenceSwatch,
  renameReferenceImage, updateReferenceSwatch,
} from '../model/references';
import type { ReferenceImage, ReferenceSwatch } from '../model/types';
import { useUI } from './uiStore';
import { toast } from './Toast';

/** What an empty board says it is for. */
const BOARD_INTRO = 'Use this reference board to pin up your floorplan, reference images, and plan out your color scheme.';

// ---- Where the board is (remembered on this computer) -------------------------------------------

interface Box { x: number; y: number; w: number; h: number; min: boolean }
const BOX_KEY = 'renovue.referenceBoard.v2';
const MIN_W = 200;
const MIN_H = 150;
/** Height of the app's title bar: the board cannot be dragged up underneath it. */
const TOP = 40;
/** Gap kept to a pane's edge when the board catches on it, and how near it must come to catch. */
const EDGE_GAP = 10;
const EDGE_CATCH = 14;
/** How near the pointer comes, while drawing or dragging, before the board fades out of the way. */
const NEAR = 28;

function clampBox(b: Box): Box {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.max(MIN_W, Math.min(b.w, vw - 16));
  const h = Math.max(MIN_H, Math.min(b.h, vh - TOP - 16));
  // Some of it always stays on screen, so it can be caught again.
  return { ...b, w, h, x: Math.max(80 - w, Math.min(b.x, vw - 80)), y: Math.max(TOP, Math.min(b.y, vh - 60)) };
}

function storedBox(): Box | null {
  try {
    const v = JSON.parse(localStorage.getItem(BOX_KEY) ?? 'null') as Partial<Box> | null;
    if (v && [v.x, v.y, v.w, v.h].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      return clampBox({ x: v.x!, y: v.y!, w: v.w!, h: v.h!, min: !!v.min });
    }
  } catch { /* nothing remembered */ }
  return null;
}

const panes = () => [...document.querySelectorAll('.view-pane')].map((el) => el.getBoundingClientRect());

/** The first time: small, in the bottom right corner of the plan (the first pane). */
function defaultBox(): Box {
  const [w, h] = [260, 210];
  const r = panes()[0];
  const right = r ? r.right : window.innerWidth;
  const bottom = r ? r.bottom : window.innerHeight - 30;
  return clampBox({ x: right - w - EDGE_GAP, y: bottom - h - EDGE_GAP, w, h, min: false });
}

/** A box being dragged catches on the edges of the plan and 3D panes, so it tucks neatly into a corner. */
function catchEdges(b: Box): Box {
  let { x, y } = b;
  for (const r of panes()) {
    if (Math.abs(x - (r.left + EDGE_GAP)) < EDGE_CATCH) x = r.left + EDGE_GAP;
    if (Math.abs(x + b.w - (r.right - EDGE_GAP)) < EDGE_CATCH) x = r.right - EDGE_GAP - b.w;
    if (Math.abs(y - (r.top + EDGE_GAP)) < EDGE_CATCH) y = r.top + EDGE_GAP;
    if (Math.abs(y + b.h - (r.bottom - EDGE_GAP)) < EDGE_CATCH) y = r.bottom - EDGE_GAP - b.h;
  }
  return { ...b, x, y };
}

// ---- Bringing a picture in ----------------------------------------------------------------------

/** Longest side a stored picture may have. Larger ones are scaled down: this is for looking at, not printing. */
const MAX_SIDE = 2400;
const KEEP_AS_IS = 1.5 * 1024 * 1024;

const readDataUrl = (f: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(f);
});

/** A picture file as a data URL small enough to keep in the project, with its size in pixels. */
async function importImage(f: File): Promise<{ src: string; width: number; height: number }> {
  const bmp = await createImageBitmap(f);
  try {
    const side = Math.max(bmp.width, bmp.height);
    if (side <= MAX_SIDE && f.size <= KEEP_AS_IS && /^image\/(jpeg|png|webp)$/.test(f.type)) {
      return { src: await readDataUrl(f), width: bmp.width, height: bmp.height };
    }
    const k = Math.min(1, MAX_SIDE / side);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#ffffff'; // a transparent drawing becomes black on JPEG otherwise
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return { src: canvas.toDataURL('image/jpeg', 0.9), width: canvas.width, height: canvas.height };
  } finally {
    bmp.close();
  }
}

/** Add picture files to the board. Returns the id of the last one added. */
async function addFiles(files: File[]): Promise<string | null> {
  let last: string | null = null;
  let refused = 0;
  for (const f of files) {
    if (!f.type.startsWith('image/')) { refused++; continue; }
    try {
      const im = await importImage(f);
      const name = f.name.replace(/\.[^.]+$/, '') || 'Picture';
      const added = addReferenceImage(name, im.src, im.width, im.height);
      if (!added) { toast(`The board holds ${MAX_REFERENCE_IMAGES} pictures. Remove one to add another.`); break; }
      last = added.id;
    } catch {
      refused++;
    }
  }
  if (refused) toast(refused === 1 ? 'That file is not a picture the board can show (use JPG, PNG or WebP).' : `${refused} files are not pictures the board can show (use JPG, PNG or WebP).`);
  return last;
}

const copyCode = (s: ReferenceSwatch) => {
  const code = s.color.toUpperCase();
  void navigator.clipboard?.writeText(code).then(() => toast(`Copied ${s.name ? `${s.name}: ` : ''}${code}.`, { ms: 2000 }));
};

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

// ---- The board ----------------------------------------------------------------------------------

export function ReferencePanel() {
  const open = useUI((s) => s.refOpen);
  const planBusy = useUI((s) => s.planBusy);
  const board = useProject((s) => s.project.references);
  const [box, setBox] = useState<Box | null>(storedBox);
  /** The picture, or the colour scheme opened up for editing. */
  const [mode, setMode] = useState<'pictures' | 'colours'>('pictures');
  const [current, setCurrent] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [picking, setPicking] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState(false);
  /** Shown large in the middle of the window (the enlarge button), for a proper look. */
  const [big, setBig] = useState(false);
  /** Faded and letting clicks through, because work is going on underneath it. */
  const [ghost, setGhost] = useState(false);
  const root = useRef<HTMLElement | null>(null);

  // Its place is worked out the first time it is shown (the panes exist by then).
  useLayoutEffect(() => {
    if (open && !box) setBox(defaultBox());
  }, [open, box]);
  useEffect(() => {
    if (!box) return;
    try { localStorage.setItem(BOX_KEY, JSON.stringify(box)); } catch { /* not remembered */ }
  }, [box]);
  useEffect(() => {
    const onResize = () => setBox((b) => (b ? clampBox(b) : b));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Opening it from the rail always shows the board itself, not the chip it was rolled up to.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) setBox((b) => (b?.min ? { ...b, min: false } : b));
    if (!open) setBig(false);
    wasOpen.current = open;
  }, [open]);

  // Enlarged: Esc or a click outside puts it back where it was.
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || isTyping(e.target)) return;
      e.stopPropagation(); // not also "back to the Select tool"
      setBig(false);
    };
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setBig(false); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', down, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', down, true); };
  }, [big]);

  // Out of the way while work goes on underneath: a drag that began outside the board, or a wall or
  // room half drawn in the plan, with the pointer on or near the board.
  const planBusyRef = useRef(planBusy);
  planBusyRef.current = planBusy;
  useEffect(() => {
    if (!open || big) { setGhost(false); return; }
    let outside = false;
    const check = (e: PointerEvent) => {
      const r = root.current?.getBoundingClientRect();
      const near = !!r && e.clientX > r.left - NEAR && e.clientX < r.right + NEAR && e.clientY > r.top - NEAR && e.clientY < r.bottom + NEAR;
      setGhost(near && (outside || planBusyRef.current));
    };
    const down = (e: PointerEvent) => { outside = !root.current?.contains(e.target as Node); check(e); };
    const up = (e: PointerEvent) => { outside = false; check(e); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', check, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', check, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [open, big]);

  // Dragging by the bar, and resizing by the corner.
  const gesture = useRef<null | { kind: 'move' | 'size'; px: number; py: number; box: Box }>(null);
  const begin = (kind: 'move' | 'size') => (e: React.PointerEvent) => {
    if (!box || e.button !== 0 || (e.target as Element).closest('button, input')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { kind, px: e.clientX, py: e.clientY, box };
    setMoving(true);
  };
  const during = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    setBox(clampBox(g.kind === 'move' ? catchEdges({ ...g.box, x: g.box.x + dx, y: g.box.y + dy }) : { ...g.box, w: g.box.w + dx, h: g.box.h + dy }));
  };
  const end = () => { gesture.current = null; setMoving(false); };

  const image = board.images.find((x) => x.id === current) ?? board.images[0] ?? null;
  useEffect(() => { if (!image) setPicking(false); }, [image]);
  useEffect(() => { setRenaming(false); }, [image?.id]);

  const take = async (files: File[]) => {
    if (!files.length) return;
    setMode('pictures');
    const id = await addFiles(files);
    if (id) setCurrent(id);
  };

  if (!open || !box) return null;

  // Rolled up: a chip where the board's bottom right corner is.
  if (box.min) {
    return (
      <button
        ref={(el) => { root.current = el; }}
        className={`refchip${ghost ? ' ghost' : ''}`}
        style={{ right: Math.max(4, window.innerWidth - (box.x + box.w)), bottom: Math.max(4, window.innerHeight - (box.y + box.h)) }}
        onClick={() => setBox({ ...box, min: false })}
        title="Open the reference board" aria-label="Open the reference board"
      >
        {image ? <img src={image.src} alt="" draggable={false} /> : <Images size={16} />}
        {board.swatches.length > 0 && (
          <span className="refchip-dots">{board.swatches.slice(0, 5).map((s) => <i key={s.id} style={{ background: s.color }} />)}</span>
        )}
      </button>
    );
  }

  const editing = mode === 'colours';
  const cls = ['refboard', big && 'big', ghost && 'ghost', over && 'over', editing && 'editing', (picking || renaming || moving) && 'busy'].filter(Boolean).join(' ');
  return (
    <div
      ref={(el) => { root.current = el; }}
      className={cls}
      style={big ? undefined : { left: box.x, top: box.y, width: box.w, height: box.h }}
      tabIndex={-1}
      onPaste={(e) => {
        const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
        if (files.length) { e.preventDefault(); void take(files); }
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        void take([...e.dataTransfer.files]);
      }}
    >
      {editing ? <Colours /> : (
        <Pictures
          images={board.images} image={image} picking={picking}
          onSelect={setCurrent} onFiles={(f) => void take(f)} onStopPicking={() => setPicking(false)}
        />
      )}
      {!editing && board.swatches.length > 0 && (
        <div className="refboard-dots">
          {board.swatches.map((s) => (
            <button key={s.id} style={{ background: s.color }} onClick={() => copyCode(s)} title={`${s.name ? `${s.name}  ` : ''}${s.color.toUpperCase()}  (click to copy)`} aria-label={`Copy ${s.color}`} />
          ))}
        </div>
      )}

      {/* The controls: over the picture, and only while the mouse is on the board. */}
      <div className="refboard-bar chrome" onPointerDown={big ? undefined : begin('move')} onPointerMove={during} onPointerUp={end} onPointerCancel={end}>
        {editing ? <span className="refboard-name">Colour scheme</span>
          : !image ? <span className="refboard-name">References</span>
            : renaming ? (
              <input
                className="refboard-rename" defaultValue={image.name} autoFocus spellCheck={false} aria-label="Picture name"
                onFocus={(e) => e.target.select()}
                onBlur={(e) => { renameReferenceImage(image.id, e.target.value.trim() || image.name); setRenaming(false); }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setRenaming(false); } }}
              />
            ) : <span className="refboard-name" onDoubleClick={() => setRenaming(true)} title="Drag to move the board. Double-click to rename the picture.">{image.name}</span>}
        {!editing && image && (
          <>
            <button
              className={picking ? 'on' : ''} onClick={() => setPicking(!picking)} aria-label="Eyedropper" aria-pressed={picking}
              title="Eyedropper: click a colour in the picture to add it to the colour scheme (Esc to stop)"
            ><Pipette size={14} /></button>
            <button
              title="Remove this picture from the board" aria-label="Remove picture"
              onClick={() => {
                const i = board.images.indexOf(image);
                const next = board.images[i + 1] ?? board.images[i - 1];
                removeReferenceImage(image.id);
                if (next) setCurrent(next.id);
              }}
            ><Trash2 size={14} /></button>
          </>
        )}
        <button
          className={editing ? 'on' : ''} onClick={() => { setMode(editing ? 'pictures' : 'colours'); setPicking(false); }} aria-pressed={editing}
          title={editing ? 'Back to the pictures' : 'Colour scheme: add, name and change colours'} aria-label="Colour scheme"
        ><Palette size={14} /></button>
        <button
          className={big ? 'on' : ''} onClick={() => setBig(!big)} aria-pressed={big} aria-label="Enlarge"
          title={big ? 'Back to its small size (Esc)' : 'Enlarge: show the board large in the middle of the window'}
        >{big ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
        {!big && <button onClick={() => { setBox({ ...box, min: true }); setPicking(false); }} title="Roll up to a small chip" aria-label="Minimise"><Minus size={14} /></button>}
        <button onClick={() => useUI.getState().set({ refOpen: false })} title="Close (the Reference button on the left opens it again)" aria-label="Close"><X size={14} /></button>
      </div>
      {!big && <div className="refboard-grip chrome" onPointerDown={begin('size')} onPointerMove={during} onPointerUp={end} onPointerCancel={end} title="Drag to resize" />}
    </div>
  );
}

// ---- Pictures -----------------------------------------------------------------------------------

interface View { z: number; x: number; y: number }

function Pictures({ images, image, picking, onSelect, onFiles, onStopPicking }: {
  images: ReferenceImage[]; image: ReferenceImage | null; picking: boolean;
  onSelect: (id: string) => void; onFiles: (f: File[]) => void; onStopPicking: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** null = fitted to the board. */
  const [view, setView] = useState<View | null>(null);
  const [probe, setProbe] = useState<{ x: number; y: number; hex: string } | null>(null);
  const pan = useRef<null | { px: number; py: number; view: View }>(null);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [!!image]);

  // A different picture starts fitted.
  useEffect(() => { setView(null); setProbe(null); }, [image?.id]);
  useEffect(() => { if (!picking) setProbe(null); }, [picking]);

  const fit = useCallback((): View => {
    if (!image || !size.w || !size.h) return { z: 1, x: 0, y: 0 };
    const z = Math.min(size.w / image.width, size.h / image.height);
    return { z, x: (size.w - image.width * z) / 2, y: (size.h - image.height * z) / 2 };
  }, [image, size]);
  const v = view ?? fit();

  const zoomAbout = (factor: number, cx: number, cy: number) => {
    const z = Math.max(fit().z * 0.5, Math.min(16, v.z * factor));
    setView({ z, x: cx - ((cx - v.x) / v.z) * z, y: cy - ((cy - v.y) / v.z) * z });
  };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // The eyedropper reads the picture's own pixels, from a copy drawn once per picture.
  const pixels = useRef<{ id: string; ctx: CanvasRenderingContext2D; k: number } | null>(null);
  useEffect(() => {
    pixels.current = null;
    if (!image || !picking) return;
    let cancelled = false;
    const im = new Image();
    im.onload = () => {
      if (cancelled) return;
      const k = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k));
      c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(im, 0, 0, c.width, c.height);
      // Stored size and decoded size agree except for an odd file; scale by what was stored.
      pixels.current = { id: image.id, ctx, k: c.width / image.width };
    };
    im.src = image.src;
    return () => { cancelled = true; };
  }, [image, picking]);

  /** The colour under a point of the stage: the average of a few pixels, so a speck of noise is not picked. */
  const colourAt = (p: { x: number; y: number }): string | null => {
    const px = pixels.current;
    if (!px || !image || px.id !== image.id) return null;
    const ix = Math.floor(((p.x - v.x) / v.z) * px.k);
    const iy = Math.floor(((p.y - v.y) / v.z) * px.k);
    const { width, height } = px.ctx.canvas;
    if (ix < 0 || iy < 0 || ix >= width || iy >= height) return null;
    const x0 = Math.max(0, ix - 1);
    const y0 = Math.max(0, iy - 1);
    const w = Math.min(width, ix + 2) - x0;
    const h = Math.min(height, iy + 2) - y0;
    const d = px.ctx.getImageData(x0, y0, w, h).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return hexFromRgb(r / n, g / n, b / n);
  };

  // Esc puts the eyedropper away (and goes no further: it would otherwise also drop the plan's tool).
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onStopPicking();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [picking, onStopPicking]);

  const addInput = (
    <input
      type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp" multiple hidden
      onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }}
    />
  );

  if (!image) {
    return (
      <label className="refboard-empty">
        <ImagePlus size={22} />
        <b>{BOARD_INTRO}</b>
        <span>Click to choose pictures, drop them here, or paste a copied picture (Ctrl+V).</span>
        {addInput}
      </label>
    );
  }

  return (
    <div
      ref={stage}
      className={`refboard-stage${picking ? ' picking' : ''}`}
      onWheel={(e) => { const p = local(e); zoomAbout(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }}
      onDoubleClick={(e) => { if (!picking && !(e.target as Element).closest('.refboard-strip')) setView(null); }}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest('.refboard-strip')) return;
        if (picking) {
          const hex = colourAt(local(e));
          if (!hex) return;
          const had = useProject.getState().project.references.swatches.some((s) => s.color === hex);
          if (had) toast(`${hex.toUpperCase()} is already in the colour scheme.`, { ms: 2500 });
          else if (!addReferenceSwatch(hex, '', image.name)) toast('The colour scheme is full. Remove a colour to add another.');
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { px: e.clientX, py: e.clientY, view: v };
      }}
      onPointerMove={(e) => {
        if (picking) {
          const p = local(e);
          const hex = colourAt(p);
          setProbe(hex ? { ...p, hex } : null);
          return;
        }
        const g = pan.current;
        if (g) setView({ ...g.view, x: g.view.x + e.clientX - g.px, y: g.view.y + e.clientY - g.py });
      }}
      onPointerUp={() => { pan.current = null; }}
      onPointerCancel={() => { pan.current = null; }}
      onPointerLeave={() => setProbe(null)}
    >
      <img
        src={image.src} alt={image.name} draggable={false}
        style={{ width: image.width, height: image.height, transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})`, imageRendering: v.z > 3 ? 'pixelated' : undefined }}
      />
      {picking && probe && (
        <div className="refboard-probe" style={{ left: Math.max(4, Math.min(probe.x + 14, size.w - 92)), top: Math.max(4, probe.y - 34) }}>
          <i style={{ background: probe.hex }} />{probe.hex.toUpperCase()}
        </div>
      )}
      {/* The other pictures, and adding more: along the bottom, while the mouse is on the board. */}
      <div className="refboard-strip chrome">
        {images.length > 1 && images.map((im) => (
          <button key={im.id} className={`refboard-thumb${im.id === image.id ? ' on' : ''}`} onClick={() => onSelect(im.id)} title={im.name}>
            <img src={im.src} alt={im.name} draggable={false} />
          </button>
        ))}
        <label className="refboard-thumb add" title="Add pictures (or drop them on the board, or paste with Ctrl+V)">
          <Plus size={15} />
          {addInput}
        </label>
      </div>
    </div>
  );
}

// ---- The colour scheme, opened up for editing ---------------------------------------------------

function Colours() {
  const swatches = useProject((s) => s.project.references.swatches);
  const [hex, setHex] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  // The colour dialog reports every movement of its cursor as "input"; only the colour it is closed
  // on ("change", which React does not pass on separately) is added.
  useEffect(() => {
    const el = picker.current;
    if (!el) return;
    const onChange = () => {
      if (!addReferenceSwatch(el.value)) toast('The colour scheme is full. Remove a colour to add another.');
    };
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, []);

  const typed = normalHex(hex);
  const addTyped = () => {
    if (!typed) return;
    if (!addReferenceSwatch(typed)) toast('The colour scheme is full. Remove a colour to add another.');
    setHex('');
  };

  return (
    <div className="refboard-body">
      <div className="refboard-colours">
        {swatches.length === 0 && (
          <div className="refboard-hint">
            <b>{BOARD_INTRO}</b>
            <span>Add a colour below, or go back to a picture and use the eyedropper <Pipette size={12} /> to pick colours out of it.</span>
          </div>
        )}
        {swatches.map((s) => (
          <div key={s.id} className="refboard-swatch">
            <label className="chip" style={{ background: s.color }} title="Change this colour">
              <input type="color" value={s.color} onChange={(e) => updateReferenceSwatch(s.id, { color: e.target.value })} />
            </label>
            <button className="hex" title="Copy the colour code" onClick={() => copyCode(s)}>{s.color.toUpperCase()}</button>
            <input
              className="name" value={s.name} placeholder={s.source ? `from ${s.source}` : 'What is it for?'} spellCheck={false} aria-label="Colour name"
              onChange={(e) => updateReferenceSwatch(s.id, { name: e.target.value })}
            />
            <button className="icon-btn" onClick={() => removeReferenceSwatch(s.id)} title="Remove this colour" aria-label="Remove colour"><X size={14} /></button>
          </div>
        ))}
      </div>
      <div className="refboard-add">
        <label className="pb-btn refboard-pick" title="Choose a colour to add">
          <Plus size={14} />
          <input ref={picker} type="color" defaultValue="#c9b8a3" />
        </label>
        <input
          className="refboard-hex" value={hex} placeholder="#hex code" spellCheck={false} aria-label="Colour code to add"
          onChange={(e) => setHex(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addTyped(); }}
        />
        <button className="pb-btn" disabled={!typed} onClick={addTyped} title="Add this colour code">
          {typed && <i className="refboard-dot" style={{ background: typed }} />}Add
        </button>
      </div>
    </div>
  );
}
