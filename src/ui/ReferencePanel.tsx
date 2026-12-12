// The reference board: a small window that floats over the plan and the 3D view, holding the
// pictures and the colour scheme kept with the project (model/references.ts). It can be dragged
// anywhere by its title bar, resized by its corner, rolled up to just the title bar, and closed
// (View > Reference board, or the pictures button in the title bar, brings it back). Where it is
// and how big is remembered on this computer; what is on it is saved in the project.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ImagePlus, Minus, Pipette, Plus, Trash2, X } from 'lucide-react';
import { useProject } from '../model/store';
import {
  MAX_REFERENCE_IMAGES, addReferenceImage, addReferenceSwatch, hexFromRgb, normalHex, removeReferenceImage, removeReferenceSwatch,
  renameReferenceImage, updateReferenceSwatch,
} from '../model/references';
import type { ReferenceImage } from '../model/types';
import { useUI } from './uiStore';
import { toast } from './Toast';

// ---- Where the window is (remembered on this computer) ------------------------------------------

interface Box { x: number; y: number; w: number; h: number; min: boolean }
const BOX_KEY = 'renovue.referenceBoard';
const MIN_W = 260;
const MIN_H = 240;
/** Height of the app's title bar: the window cannot be dragged up underneath it. */
const TOP = 40;

function clampBox(b: Box): Box {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.max(MIN_W, Math.min(b.w, vw - 16));
  const h = Math.max(MIN_H, Math.min(b.h, vh - TOP - 16));
  // Some of the title bar always stays on screen, so the window can be caught again.
  return { ...b, w, h, x: Math.max(100 - w, Math.min(b.x, vw - 100)), y: Math.max(TOP, Math.min(b.y, vh - 36)) };
}

function storedBox(): Box {
  try {
    const v = JSON.parse(localStorage.getItem(BOX_KEY) ?? 'null') as Partial<Box> | null;
    if (v && [v.x, v.y, v.w, v.h].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      return clampBox({ x: v.x!, y: v.y!, w: v.w!, h: v.h!, min: !!v.min });
    }
  } catch { /* nothing remembered */ }
  return clampBox({ x: window.innerWidth - 420, y: 96, w: 380, h: 440, min: false });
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

/** What an empty board says it is for (shown on a tab with nothing on it yet). */
const BOARD_INTRO = 'Use this reference board to pin up your floorplan, reference images, and plan out your color scheme.';

// ---- The window ---------------------------------------------------------------------------------

export function ReferencePanel() {
  const open = useUI((s) => s.refOpen);
  const board = useProject((s) => s.project.references);
  const [box, setBox] = useState<Box>(storedBox);
  const [tab, setTab] = useState<'pictures' | 'colours'>('pictures');
  const [current, setCurrent] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(BOX_KEY, JSON.stringify(box)); } catch { /* not remembered */ }
  }, [box]);
  useEffect(() => {
    const onResize = () => setBox((b) => clampBox(b));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Dragging by the title bar, and resizing by the corner.
  const gesture = useRef<null | { kind: 'move' | 'size'; px: number; py: number; box: Box }>(null);
  const begin = (kind: 'move' | 'size') => (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button, input')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { kind, px: e.clientX, py: e.clientY, box };
  };
  const during = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    setBox(clampBox(g.kind === 'move' ? { ...g.box, x: g.box.x + dx, y: g.box.y + dy } : { ...g.box, w: g.box.w + dx, h: g.box.h + dy }));
  };
  const end = () => { gesture.current = null; };

  const image = board.images.find((x) => x.id === current) ?? board.images[0] ?? null;

  const take = async (files: File[]) => {
    if (!files.length) return;
    setTab('pictures');
    const id = await addFiles(files);
    if (id) setCurrent(id);
  };

  if (!open) return null;
  return (
    <div
      className={`refboard${box.min ? ' min' : ''}${over ? ' over' : ''}`}
      style={{ left: box.x, top: box.y, width: box.w, height: box.min ? undefined : box.h }}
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
      <div className="refboard-bar" onPointerDown={begin('move')} onPointerMove={during} onPointerUp={end} onPointerCancel={end} onDoubleClick={(e) => { if (!(e.target as Element).closest('button')) setBox({ ...box, min: !box.min }); }}>
        <span className="refboard-title">References</span>
        {!box.min && (
          <div className="refboard-tabs">
            <button className={tab === 'pictures' ? 'on' : ''} onClick={() => setTab('pictures')}>Pictures{board.images.length ? ` ${board.images.length}` : ''}</button>
            <button className={tab === 'colours' ? 'on' : ''} onClick={() => setTab('colours')}>Colours{board.swatches.length ? ` ${board.swatches.length}` : ''}</button>
          </div>
        )}
        <span className="refboard-gap" />
        <button className="icon-btn" onClick={() => setBox({ ...box, min: !box.min })} title={box.min ? 'Open the board again' : 'Roll up to the title bar'} aria-label={box.min ? 'Restore' : 'Minimise'}>
          {box.min ? <ChevronDown size={15} /> : <Minus size={15} />}
        </button>
        <button className="icon-btn" onClick={() => useUI.getState().set({ refOpen: false })} title="Close (View › Reference board brings it back)" aria-label="Close"><X size={15} /></button>
      </div>
      {!box.min && (
        <>
          {tab === 'pictures'
            ? <Pictures images={board.images} image={image} onSelect={setCurrent} onFiles={(f) => void take(f)} />
            : <Colours />}
          <div className="refboard-grip" onPointerDown={begin('size')} onPointerMove={during} onPointerUp={end} onPointerCancel={end} title="Drag to resize" />
        </>
      )}
    </div>
  );
}

// ---- Pictures -----------------------------------------------------------------------------------

interface View { z: number; x: number; y: number }

function Pictures({ images, image, onSelect, onFiles }: { images: ReferenceImage[]; image: ReferenceImage | null; onSelect: (id: string) => void; onFiles: (f: File[]) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** null = fitted to the window. */
  const [view, setView] = useState<View | null>(null);
  const [picking, setPicking] = useState(false);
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

  // A different picture starts fitted, with the eyedropper put away.
  useEffect(() => { setView(null); setProbe(null); }, [image?.id]);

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
      setPicking(false);
      setProbe(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [picking]);

  const addInput = (
    <input
      type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp" multiple hidden
      onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }}
    />
  );

  if (!image) {
    return (
      <label className="refboard-empty">
        <ImagePlus size={24} />
        <b>{BOARD_INTRO}</b>
        <span>Click to choose pictures, drop them here, or paste a copied picture (Ctrl+V).</span>
        {addInput}
      </label>
    );
  }

  return (
    <div className="refboard-body">
      <div className="refboard-tools">
        <input
          className="refboard-name" value={image.name} aria-label="Picture name" spellCheck={false}
          onChange={(e) => renameReferenceImage(image.id, e.target.value)}
        />
        <button className="pb-btn icon" onClick={() => zoomAbout(1 / 1.3, size.w / 2, size.h / 2)} title="Zoom out (or scroll)">−</button>
        <button className="pb-btn" onClick={() => setView(null)} title="Fit the whole picture (or double-click it)">{Math.round(v.z * 100)}%</button>
        <button className="pb-btn icon" onClick={() => zoomAbout(1.3, size.w / 2, size.h / 2)} title="Zoom in (or scroll)">+</button>
        <button
          className={`pb-btn icon${picking ? ' on' : ''}`} onClick={() => { setPicking(!picking); setProbe(null); }}
          title="Eyedropper: click a colour in the picture to add it to Colours (Esc to stop)" aria-label="Eyedropper" aria-pressed={picking}
        ><Pipette size={14} /></button>
        <button
          className="pb-btn icon" title="Remove this picture from the board" aria-label="Remove picture"
          onClick={() => {
            const i = images.indexOf(image);
            const next = images[i + 1] ?? images[i - 1];
            removeReferenceImage(image.id);
            if (next) onSelect(next.id);
          }}
        ><Trash2 size={14} /></button>
      </div>
      <div
        ref={stage}
        className={`refboard-stage${picking ? ' picking' : ''}`}
        onWheel={(e) => { const p = local(e); zoomAbout(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }}
        onDoubleClick={() => { if (!picking) setView(null); }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (picking) {
            const hex = colourAt(local(e));
            if (!hex) return;
            const had = useProject.getState().project.references.swatches.some((s) => s.color === hex);
            if (had) toast(`${hex.toUpperCase()} is already in Colours.`, { ms: 2500 });
            else if (addReferenceSwatch(hex, '', image.name)) toast(`Added ${hex.toUpperCase()} to Colours.`, { ms: 2500 });
            else toast('The colour scheme is full. Remove a colour to add another.');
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
          <div className="refboard-probe" style={{ left: Math.min(probe.x + 14, size.w - 92), top: Math.max(4, probe.y - 34) }}>
            <i style={{ background: probe.hex }} />{probe.hex.toUpperCase()}
          </div>
        )}
      </div>
      <div className="refboard-strip">
        {images.map((im) => (
          <button key={im.id} className={`refboard-thumb${im.id === image.id ? ' on' : ''}`} onClick={() => onSelect(im.id)} title={im.name}>
            <img src={im.src} alt={im.name} draggable={false} />
          </button>
        ))}
        <label className="refboard-thumb add" title="Add pictures (or drop them on the board, or paste with Ctrl+V)">
          <Plus size={16} />
          {addInput}
        </label>
      </div>
    </div>
  );
}

// ---- Colours ------------------------------------------------------------------------------------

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
            <span>Add a colour below, or open a picture and use the eyedropper <Pipette size={12} /> to pick colours out of it.</span>
          </div>
        )}
        {swatches.map((s) => (
          <div key={s.id} className="refboard-swatch">
            <label className="chip" style={{ background: s.color }} title="Change this colour">
              <input type="color" value={s.color} onChange={(e) => updateReferenceSwatch(s.id, { color: e.target.value })} />
            </label>
            <button
              className="hex" title="Copy the colour code"
              onClick={() => { void navigator.clipboard?.writeText(s.color.toUpperCase()).then(() => toast(`Copied ${s.color.toUpperCase()}.`, { ms: 2000 })); }}
            >{s.color.toUpperCase()}</button>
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
          <Plus size={14} /> Add colour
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
