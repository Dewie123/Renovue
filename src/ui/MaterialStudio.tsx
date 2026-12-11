import { NumberField } from './NumberField';
// Material Studio: turn a photo of a real sample into a to-scale, colour-corrected material.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Material, MaterialCategory, PatternType } from '../model/types';
import { newId, useProject } from '../model/store';
import { assignMaterial } from '../model/commands';
import { correct, averageColor, FINISH_PRESETS, rectify, toDataUrl, whiteBalanceFrom, type Pt } from '../render/photo';
import { lrvOf, srgbToHex } from '../render/color';
import { MaterialSwatch } from './MaterialSwatch';
import { TILE_SIZES } from '../model/presets';
import { Dialog } from './Dialog';
import { ImagePlus, Palette, Pipette } from 'lucide-react';

type StudioTab = 'basics' | 'photo' | 'pattern' | 'finish';

const PATTERNS: { id: PatternType; label: string }[] = [
  { id: 'none', label: 'Continuous (no joints)' },
  { id: 'stack', label: 'Stack / grid' },
  { id: 'bond-half', label: 'Running bond ½' },
  { id: 'bond-third', label: 'Running bond ⅓ (planks)' },
  { id: 'vertical-stack', label: 'Vertical stack' },
  { id: 'herringbone', label: 'Herringbone' },
  { id: 'basketweave', label: 'Basketweave' },
];

const CATEGORIES: MaterialCategory[] = ['tile', 'vinyl', 'concrete', 'timber', 'laminate', 'stone', 'paint', 'wallpaper', 'fabric', 'metal', 'other'];

export function MaterialStudio({ initial, onClose, applyTo }: { initial: Material | null; onClose: () => void; applyTo?: string }) {
  const update = useProject((s) => s.update);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [quad, setQuad] = useState<Pt[] | null>(null);
  const [wb, setWb] = useState<[number, number, number]>([1, 1, 1]);
  const [exposure, setExposure] = useState(1);
  const [flatten, setFlatten] = useState(0.6);
  const [pickingWhite, setPickingWhite] = useState(false);
  const [tab, setTab] = useState<StudioTab>(initial?.map ? 'photo' : 'basics');
  const [m, setM] = useState<Material>(() => initial ?? {
    id: newId('mat'), name: 'New material', category: 'tile', color: '#cccccc', roughness: 0.6, metalness: 0, clearcoat: 0, openness: 0,
    sizeW: 600, sizeH: 600, pattern: 'stack', groutWidth: 2, groutColor: '#b8b4ac', variation: 0.04, rotation: 0,
  });
  const [processed, setProcessed] = useState<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragIdx = useRef<number | null>(null);
  const VIEW = 420;

  // Load a photo.
  const onFile = (f: File) => {
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => {
      setImg(im);
      const w = im.naturalWidth;
      const h = im.naturalHeight;
      const inset = 0.08;
      setQuad([
        { x: w * inset, y: h * inset }, { x: w * (1 - inset), y: h * inset },
        { x: w * (1 - inset), y: h * (1 - inset) }, { x: w * inset, y: h * (1 - inset) },
      ]);
      setWb([1, 1, 1]);
      setExposure(1);
    };
    im.src = url;
  };

  const scale = img ? Math.min(VIEW / img.naturalWidth, VIEW / img.naturalHeight) : 1;

  // Draw the source photo with the quad.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img || !quad) return;
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    quad.forEach((p, i) => (i ? ctx.lineTo(p.x * scale, p.y * scale) : ctx.moveTo(p.x * scale, p.y * scale)));
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#3b82f6';
    quad.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x * scale, p.y * scale, 6, 0, Math.PI * 2);
      ctx.fill();
    });
    // tab: the canvas only exists while the Photo tab is shown, so redraw when it reappears.
  }, [img, quad, scale, tab]);

  // Rectify + correct whenever inputs change.
  useEffect(() => {
    if (!img || !quad) return;
    const t = setTimeout(() => {
      const aspect = m.sizeW / m.sizeH;
      const W = aspect >= 1 ? 768 : Math.round(768 * aspect);
      const H = aspect >= 1 ? Math.round(768 / aspect) : 768;
      const rect = rectify(img, quad, Math.max(8, W), Math.max(8, H));
      const out = correct(rect, { wb, exposure, flatten });
      setProcessed(out);
      const avg = averageColor(out);
      setM((prev) => ({ ...prev, map: toDataUrl(out), color: '#ffffff', lrv: undefined, notes: `Average colour ${srgbToHex(avg)} · approx. LRV ${lrvOf(srgbToHex(avg)).toFixed(0)}` }));
    }, 120);
    return () => clearTimeout(t);
  }, [img, quad, wb, exposure, flatten, m.sizeW, m.sizeH]);

  const toImg = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!quad || !img) return;
    const p = toImg(e);
    if (pickingWhite) {
      const c = canvasRef.current!;
      const d = c.getContext('2d')!.getImageData(Math.round(p.x * scale) - 2, Math.round(p.y * scale) - 2, 5, 5).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      setWb(whiteBalanceFrom([r / n, g / n, b / n]));
      setPickingWhite(false);
      return;
    }
    let best = -1;
    let bd = 20 / scale;
    quad.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) {
      dragIdx.current = best;
      (e.target as Element).setPointerCapture(e.pointerId);
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (dragIdx.current === null || !quad || !img) return;
    const p = toImg(e);
    const q = quad.slice();
    q[dragIdx.current] = { x: Math.max(0, Math.min(img.naturalWidth, p.x)), y: Math.max(0, Math.min(img.naturalHeight, p.y)) };
    setQuad(q);
  };
  const onUp = () => (dragIdx.current = null);

  const save = () => {
    update(initial ? 'Edit material' : 'Add material', (d) => void (d.materials[m.id] = m));
    if (applyTo && !initial) assignMaterial(applyTo, m.id);
    onClose();
  };

  const preview = useMemo(() => m, [m]);
  const isPaint = m.category === 'paint';
  const tabs: { id: StudioTab; label: string }[] = isPaint
    ? [{ id: 'basics', label: 'Colour' }, { id: 'finish', label: 'Finish & cost' }]
    : [{ id: 'basics', label: 'Basics' }, { id: 'photo', label: 'Photo' }, { id: 'pattern', label: 'Size & pattern' }, { id: 'finish', label: 'Finish & cost' }];
  const shown = tabs.some((t) => t.id === tab) ? tab : 'basics';

  return (
    <Dialog
      size="lg" className="studio" onClose={onClose}
      icon={<Palette size={18} />}
      title={initial ? `Edit material – ${initial.name}` : 'New material'}
      actions={<>
        <span className="dlg-actions-note">{m.notes ?? ''}</span>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={save}>{initial ? 'Save changes' : applyTo ? 'Add & apply' : 'Add to library'}</button>
      </>}
    >
      <div className="studio-body">
        <aside className="studio-preview">
          <MaterialSwatch m={preview} size={300} />
          <div className="studio-caption">1.2 m × 1.2 m at true scale</div>
          {processed && (
            <div className="studio-sample">
              <img src={processed.toDataURL()} alt="Corrected sample" />
              <div className="studio-caption">Corrected sample</div>
            </div>
          )}
        </aside>
        <section className="studio-main">
          <div className="tabs-underline" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={shown === t.id} className={shown === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
                {t.label}{t.id === 'photo' && m.map ? <span className="tab-dot" /> : null}
              </button>
            ))}
          </div>
          <div className="studio-tab">
            {shown === 'basics' && (
              <>
                <label>Name <input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></label>
                <div className="form-grid">
                  <label>Category
                    <select value={m.category} onChange={(e) => setM({ ...m, category: e.target.value as MaterialCategory, pattern: e.target.value === 'paint' ? 'none' : m.pattern })}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label>Brand <input value={m.brand ?? ''} onChange={(e) => setM({ ...m, brand: e.target.value })} /></label>
                  <label>Code <input value={m.code ?? ''} onChange={(e) => setM({ ...m, code: e.target.value })} /></label>
                </div>
                {isPaint ? (
                  <>
                    <div className="form-grid">
                      <label>Colour <input type="color" value={m.color} onChange={(e) => setM({ ...m, color: e.target.value, map: undefined })} /></label>
                      <label>Hex <input value={m.color} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && setM({ ...m, color: e.target.value })} /></label>
                      <label>LRV <NumberField min={0} max={100} value={m.lrv ?? Math.round(lrvOf(m.color))} onCommit={(v) => setM({ ...m, lrv: v })} /></label>
                    </div>
                    <p className="hint">Enter the manufacturer's colour (hex from the colour card) and its LRV (light reflectance value) from the spec sheet.</p>
                  </>
                ) : !m.map ? (
                  <>
                    <label className="inline">Colour (no photo) <input type="color" value={m.color} onChange={(e) => setM({ ...m, color: e.target.value })} /></label>
                    <p className="hint">For a true-to-life finish, add a photo of the sample in the Photo tab.</p>
                  </>
                ) : null}
              </>
            )}
            {shown === 'photo' && (
              <>
                <ol className="steps">
                  <li>Load a photo of <b>one</b> tile, plank or panel. Shoot square-on in soft daylight, no flash.</li>
                  <li>Drag the four blue corners onto the sample's edges.</li>
                  <li>Enter its real size in <b>Size &amp; pattern</b>.</li>
                  <li>Click <b>Pick white/grey</b>, then a neutral white or grey area (e.g. white paper in the photo).</li>
                </ol>
                <label
                  className={`dropzone${img ? ' small' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) onFile(f); }}
                >
                  <ImagePlus size={img ? 16 : 22} />
                  <span>{img ? 'Choose another photo' : 'Choose a photo, or drop one here'}</span>
                  <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
                </label>
                {img && (
                  <>
                    <canvas
                      ref={canvasRef}
                      className={`studio-canvas ${pickingWhite ? 'picking' : ''}`}
                      onPointerDown={onDown}
                      onPointerMove={onMove}
                      onPointerUp={onUp}
                    />
                    <div className="row">
                      <button className={pickingWhite ? 'active' : ''} onClick={() => setPickingWhite(!pickingWhite)}><Pipette size={14} /> Pick white/grey</button>
                      <button onClick={() => setWb([1, 1, 1])}>Reset colour</button>
                    </div>
                    <div className="form-grid two">
                      <label>Brightness {exposure.toFixed(2)}×<input type="range" min={0.4} max={2.5} step={0.01} value={exposure} onChange={(e) => setExposure(Number(e.target.value))} /></label>
                      <label>Remove uneven lighting {Math.round(flatten * 100)}%<input type="range" min={0} max={1} step={0.05} value={flatten} onChange={(e) => setFlatten(Number(e.target.value))} /></label>
                    </div>
                  </>
                )}
              </>
            )}
            {shown === 'pattern' && (
              <>
                <div className="form-grid two">
                  <label>Real width (mm) <NumberField min={1} value={m.sizeW} onCommit={(v) => setM({ ...m, sizeW: v })} /></label>
                  <label>Real height (mm) <NumberField min={1} value={m.sizeH} onCommit={(v) => setM({ ...m, sizeH: v })} /></label>
                </div>
                <div className="chip-row">
                  {TILE_SIZES.map(([w, h]) => (
                    <button key={`${w}x${h}`} className={m.sizeW === h && m.sizeH === w ? 'chip on' : 'chip'} onClick={() => setM({ ...m, sizeW: h, sizeH: w })}>{w}×{h}</button>
                  ))}
                </div>
                <div className="form-grid two">
                  <label>Layout pattern
                    <select value={m.pattern} onChange={(e) => setM({ ...m, pattern: e.target.value as PatternType })}>
                      {PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </label>
                  <label>Rotation (°) <NumberField step={45} value={m.rotation} onCommit={(v) => setM({ ...m, rotation: v })} /></label>
                </div>
                {m.pattern !== 'none' && (
                  <div className="form-grid">
                    <label>Grout / joint (mm) <NumberField step={0.5} min={0} value={m.groutWidth} onCommit={(v) => setM({ ...m, groutWidth: v })} /></label>
                    <label>Grout colour <input type="color" value={m.groutColor} onChange={(e) => setM({ ...m, groutColor: e.target.value })} /></label>
                    <label>Tile variation <input type="range" min={0} max={0.25} step={0.01} value={m.variation} onChange={(e) => setM({ ...m, variation: Number(e.target.value) })} /></label>
                  </div>
                )}
              </>
            )}
            {shown === 'finish' && (
              <>
                <div className="form-grid two">
                  <label>Finish
                    <select
                      value={FINISH_PRESETS.find((f) => Math.abs(f.roughness - m.roughness) < 0.01)?.id ?? 'custom'}
                      onChange={(e) => {
                        const f = FINISH_PRESETS.find((x) => x.id === e.target.value);
                        if (f) setM({ ...m, roughness: f.roughness, clearcoat: f.clearcoat });
                      }}
                    >
                      {FINISH_PRESETS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                      <option value="custom">Custom</option>
                    </select>
                  </label>
                  <label>Roughness {m.roughness.toFixed(2)}<input type="range" min={0} max={1} step={0.01} value={m.roughness} onChange={(e) => setM({ ...m, roughness: Number(e.target.value) })} /></label>
                </div>
                <div className="form-grid">
                  <label>Price (S$) <input type="number" value={m.price ?? ''} onChange={(e) => setM({ ...m, price: e.target.value ? Number(e.target.value) : undefined })} /></label>
                  <label>per
                    <select value={m.priceUnit ?? 'm2'} onChange={(e) => setM({ ...m, priceUnit: e.target.value as Material['priceUnit'] })}>
                      <option value="m2">m²</option><option value="piece">piece</option><option value="litre">litre</option><option value="m">m</option>
                    </select>
                  </label>
                  <label>Supplier <input value={m.supplier ?? ''} onChange={(e) => setM({ ...m, supplier: e.target.value })} /></label>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </Dialog>
  );
}
