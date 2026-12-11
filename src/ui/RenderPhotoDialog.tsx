// Render photo: a path-traced still of the 3D view, made only when the user asks for it.
// Set-up (shape, size, quality) -> Render photo -> progress with the time left and Cancel ->
// the finished picture (brightness, download) -> kept with the project under Photos.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Download, Images, Trash2 } from 'lucide-react';
import { useProject } from '../model/store';
import type { Photo } from '../model/types';
import { addPhoto, removePhoto } from '../model/photos';
import { estimateSeconds, NO_WEBGPU, photoSupported, PhotoUnsupported, renderPhoto, type PhotoJob, type PhotoProgress } from '../render/photoRender';
import { safeFileName } from '../export/common';
import { saveBlob } from '../export/save';
import { askChoice, Dialog } from './Dialog';
import { useUI } from './uiStore';
import { getViewport } from './Viewport3D';
import { toast } from './Toast';
import './photo.css';

const SHAPES = [
  { id: 'view', label: 'As the 3D view', note: 'what you see now', aspect: 0 },
  { id: '16:9', label: 'Wide', note: '16 : 9', aspect: 16 / 9 },
  { id: '4:3', label: 'Classic', note: '4 : 3', aspect: 4 / 3 },
  { id: '1:1', label: 'Square', note: '1 : 1', aspect: 1 },
  { id: '4:5', label: 'Tall', note: '4 : 5', aspect: 4 / 5 },
] as const;
const SIZES = [
  { id: 's', label: 'Small', edge: 1280 },
  { id: 'm', label: 'Medium', edge: 1920 },
  { id: 'l', label: 'Large', edge: 2560 },
  { id: 'xl', label: 'Extra large', edge: 3840 },
] as const;
const QUALITIES = [
  { id: 'draft', label: 'Draft', note: 'quick look', samples: 64 },
  { id: 'good', label: 'Good', note: 'for sharing', samples: 256 },
  { id: 'best', label: 'Best', note: 'cleanest, slowest', samples: 1024 },
] as const;

type Phase =
  | { k: 'setup' }
  | { k: 'rendering' }
  | { k: 'fresh'; photoId: string }
  | { k: 'view'; photo: Photo }
  | { k: 'gallery' }
  | { k: 'failed'; message: string; unsupported: boolean };

const PREFS_KEY = 'renovue.photoPrefs';
function loadPrefs(): { shape: string; size: string; quality: string } {
  try {
    return { shape: 'view', size: 'm', quality: 'good', ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    return { shape: 'view', size: 'm', quality: 'good' };
  }
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function roughly(seconds: number): string {
  if (seconds < 45) return 'under a minute';
  if (seconds < 90) return 'about a minute';
  if (seconds < 3600) return `about ${Math.round(seconds / 60)} minutes`;
  return `about ${(seconds / 3600).toFixed(1)} hours`;
}

/** The bytes of a data URL as a file. */
function dataUrlBlob(src: string): Blob {
  const [head, body] = src.split(',', 2);
  const mime = /^data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg';
  const bin = atob(body ?? '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function RenderPhotoDialog({ onClose, start }: { onClose: () => void; start: 'new' | 'gallery' }) {
  const photos = useProject((s) => s.project.photos);
  const projectName = useProject((s) => s.project.name);
  const [phase, setPhase] = useState<Phase>(start === 'gallery' ? { k: 'gallery' } : { k: 'setup' });
  const [prefs, setPrefs] = useState(loadPrefs);
  const [progress, setProgress] = useState<PhotoProgress>({ stage: 'preparing', fraction: 0, samples: 0 });
  const [brightness, setBrightness] = useState(0);
  const jobRef = useRef<PhotoJob | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const setup = useMemo(() => getViewport()?.photoSetup() ?? null, []);
  const preview = useMemo(() => (start === 'new' ? getViewport()?.capture(720) ?? null : null), [start]);

  const shape = SHAPES.find((x) => x.id === prefs.shape) ?? SHAPES[0];
  const size = SIZES.find((x) => x.id === prefs.size) ?? SIZES[1];
  const quality = QUALITIES.find((x) => x.id === prefs.quality) ?? QUALITIES[1];
  const aspect = shape.aspect || setup?.aspect || 16 / 9;
  // Even numbers of pixels, the long edge at the chosen size.
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const width = aspect >= 1 ? size.edge : even(size.edge * aspect);
  const height = aspect >= 1 ? even(size.edge / aspect) : size.edge;
  const estimate = estimateSeconds(width, height, quality.samples);
  const pick = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  };

  // The picture forms in the job's own canvas: show it while rendering and afterwards.
  useEffect(() => {
    const job = jobRef.current;
    const host = stageRef.current;
    if (!job || !host || (phase.k !== 'rendering' && phase.k !== 'fresh')) return;
    host.replaceChildren(job.canvas);
  }, [phase.k]);
  useEffect(() => () => { jobRef.current?.dispose(); jobRef.current = null; }, []);

  const endJob = () => { jobRef.current?.dispose(); jobRef.current = null; };

  const fail = (e: unknown) => {
    endJob();
    const unsupported = e instanceof PhotoUnsupported;
    const detail = String((e as Error)?.message ?? e);
    setPhase({ k: 'failed', unsupported, message: unsupported ? detail : `The photo could not be made with this computer's graphics. If it stopped part-way through, the graphics card most likely ran out of memory. (Detail: ${detail})` });
  };

  const startRender = () => {
    const vp = getViewport();
    const s = vp?.photoSetup();
    if (!vp || !s) return;
    if (!photoSupported()) { setPhase({ k: 'failed', unsupported: true, message: NO_WEBGPU }); return; }
    if (s.ortho) { setPhase({ k: 'failed', unsupported: false, message: 'A photo is taken with a real camera lens, so it cannot be made from the flat top view. Turn the 3D view to look into the home (or use Walk at eye height) and try again.' }); return; }
    const { project } = useProject.getState();
    const ui = useUI.getState();
    const level = project.levels.find((l) => l.id === ui.levelId) ?? project.levels[0];
    setBrightness(0);
    setProgress({ stage: 'preparing', fraction: 0, samples: 0 });
    try {
      const job = renderPhoto(project, level.id, {
        width, height, samples: quality.samples, camera: s.camera, exposure: s.exposure, toneMapping: s.toneMapping, whiteBalance: s.autoWhite,
        // Looking down from above the ceiling, the roof is left off, as in the live view.
        openTop: s.camera.position[1] > level.defaultHeight / 1000 + 0.05,
        phase: ui.phase === 'existing' ? 'existing' : 'proposed',
      }, setProgress);
      jobRef.current = job;
      setPhase({ k: 'rendering' });
      job.done.then(() => {
        if (jobRef.current !== job) return;
        const src = job.toJpeg();
        if (!src) throw new Error('The picture could not be read back from the graphics card.');
        const photo = addPhoto(src, width, height);
        setPhase({ k: 'fresh', photoId: photo.id });
      }).catch((e) => {
        if (jobRef.current !== job) return;
        if (String((e as Error)?.message) === 'cancelled') { endJob(); setPhase({ k: 'setup' }); } else fail(e);
      });
    } catch (e) {
      fail(e);
    }
  };

  const cancelRender = () => {
    const job = jobRef.current;
    jobRef.current = null;
    job?.cancel();
    setPhase({ k: 'setup' });
  };

  /** Closing while a photo is being made asks first: a slip of the mouse should not throw away minutes of work. */
  const close = async () => {
    if (phase.k === 'rendering') {
      const a = await askChoice({
        title: 'Stop rendering this photo?', message: 'The picture so far will be thrown away.', cancelId: 'keep',
        choices: [{ id: 'keep', label: 'Keep rendering' }, { id: 'stop', label: 'Stop', kind: 'danger' }],
      });
      if (a !== 'stop') return;
    }
    endJob();
    onClose();
  };

  /** Keep the stored copy in step with the brightness chosen for the finished picture. */
  const commitBrightness = () => {
    if (phase.k !== 'fresh') return;
    const src = jobRef.current?.toJpeg();
    if (!src) return;
    const { project } = useProject.getState();
    useProject.setState({ project: { ...project, photos: project.photos.map((x) => (x.id === phase.photoId ? { ...x, src } : x)) }, dirty: true });
  };

  const download = async () => {
    try {
      const base = safeFileName(projectName);
      if (phase.k === 'fresh' && jobRef.current) {
        const p = photos.find((x) => x.id === phase.photoId);
        const saved = await saveBlob(`${base}-${safeFileName(p?.name ?? 'photo')}.png`, await jobRef.current.toBlob(), 'PNG image');
        if (saved) toast(`Saved ${saved}`);
      } else if (phase.k === 'view') {
        const saved = await saveBlob(`${base}-${safeFileName(phase.photo.name)}.jpg`, dataUrlBlob(phase.photo.src), 'JPEG image');
        if (saved) toast(`Saved ${saved}`);
      }
    } catch (e) {
      toast(`The photo could not be saved: ${String((e as Error)?.message ?? e)}`);
    }
  };

  const remove = async (id: string, name: string) => {
    const a = await askChoice({
      title: `Delete ${name}?`, message: 'The picture is removed from this project. This cannot be undone.', cancelId: 'cancel',
      choices: [{ id: 'cancel', label: 'Cancel' }, { id: 'delete', label: 'Delete', kind: 'danger' }],
    });
    if (a !== 'delete') return;
    endJob();
    removePhoto(id);
    setPhase({ k: 'gallery' });
  };

  /** When a photo cannot be rendered: keep a picture of the live 3D view instead. */
  const useLiveView = () => {
    const cap = getViewport()?.captureFull();
    if (!cap) { toast('The 3D view could not be captured either.'); return; }
    const photo = addPhoto(cap.src, cap.width, cap.height);
    setPhase({ k: 'view', photo });
  };

  const fresh = phase.k === 'fresh' ? photos.find((x) => x.id === phase.photoId) : undefined;
  const title = phase.k === 'setup' ? 'Render photo'
    : phase.k === 'rendering' ? 'Rendering photo…'
    : phase.k === 'gallery' ? `Photos (${photos.length})`
    : phase.k === 'failed' ? 'The photo could not be rendered'
    : phase.k === 'fresh' ? fresh?.name ?? 'Photo' : phase.photo.name;

  const stageText = progress.stage === 'preparing' ? 'Getting the home ready…'
    : progress.stage === 'denoising' ? 'Cleaning up the last of the grain…'
    : progress.stage === 'done' ? 'Done'
    : progress.secondsLeft !== undefined ? `About ${clock(progress.secondsLeft)} left` : 'Working out how long it will take…';

  const actions =
    phase.k === 'setup' ? (
      <>
        {photos.length > 0 && <button onClick={() => setPhase({ k: 'gallery' })}><Images size={14} /> Photos ({photos.length})</button>}
        <span className="dlg-actions-note">Nothing is rendered until you press Render photo.</span>
        <button onClick={() => void close()}>Cancel</button>
        <button className="primary" disabled={!setup} onClick={startRender}><Camera size={14} /> Render photo</button>
      </>
    ) : phase.k === 'rendering' ? (
      <button onClick={cancelRender}>Cancel</button>
    ) : phase.k === 'fresh' || phase.k === 'view' ? (
      <>
        <button onClick={() => void remove(phase.k === 'fresh' ? phase.photoId : phase.photo.id, title)}><Trash2 size={14} /> Delete</button>
        <span className="dlg-actions-note">Kept with this project: find it again under Render ▸ Photos.</span>
        <button onClick={() => { endJob(); setPhase({ k: 'gallery' }); }}><Images size={14} /> All photos</button>
        <button onClick={() => { endJob(); setPhase({ k: 'setup' }); }}>Render another</button>
        <button className="primary" onClick={() => void download()}><Download size={14} /> Download</button>
      </>
    ) : phase.k === 'gallery' ? (
      <>
        <button onClick={() => void close()}>Close</button>
        <button className="primary" disabled={!getViewport()} onClick={() => setPhase({ k: 'setup' })}><Camera size={14} /> Render a new photo</button>
      </>
    ) : (
      <>
        <button onClick={() => void close()}>Close</button>
        {!phase.unsupported && <button onClick={() => setPhase({ k: 'setup' })}>Try again</button>}
        <button className="primary" onClick={useLiveView}>Keep a picture of the 3D view instead</button>
      </>
    );

  return (
    <Dialog title={title} icon={<Camera size={18} />} size="lg" className="photo-dlg" onClose={() => void close()} actions={actions}>
      {phase.k === 'setup' && (
        <div className="photo-setup">
          <div className="photo-preview">
            {preview ? <img src={preview} alt="The 3D view as it is now" /> : null}
            <div className="photo-preview-note">
              The photo is taken from where the 3D view is looking now, at the time of day and with the lights as they are set.
              Unlike the live view, it follows the light as it bounces round the rooms, so shadows, reflections and the fall of daylight come out as in a real photograph.
            </div>
          </div>
          <div className="photo-opts">
            <div>
              <div className="photo-opt-title">Shape</div>
              <div className="photo-choice">
                {SHAPES.map((x) => <button key={x.id} className={x.id === shape.id ? 'active' : ''} onClick={() => pick({ shape: x.id })}>{x.label}<small>{x.note}</small></button>)}
              </div>
            </div>
            <div>
              <div className="photo-opt-title">Size</div>
              <div className="photo-choice">
                {SIZES.map((x) => {
                  const w = aspect >= 1 ? x.edge : even(x.edge * aspect), h = aspect >= 1 ? even(x.edge / aspect) : x.edge;
                  return <button key={x.id} className={x.id === size.id ? 'active' : ''} onClick={() => pick({ size: x.id })}>{x.label}<small>{w} × {h}</small></button>;
                })}
              </div>
            </div>
            <div>
              <div className="photo-opt-title">Quality</div>
              <div className="photo-choice">
                {QUALITIES.map((x) => <button key={x.id} className={x.id === quality.id ? 'active' : ''} onClick={() => pick({ quality: x.id })}>{x.label}<small>{x.note}</small></button>)}
              </div>
            </div>
            <div className="photo-estimate">
              {estimate !== null
                ? <>On this computer this should take <b>{roughly(estimate)}</b>. You can cancel at any time.</>
                : <>The first photo shows how fast this computer is; after that the time is estimated here. Larger sizes and higher quality take longer. You can cancel at any time.</>}
            </div>
          </div>
        </div>
      )}
      {(phase.k === 'rendering' || phase.k === 'fresh') && (
        <>
          <div className="photo-stage" ref={stageRef} />
          {phase.k === 'rendering' ? (
            <div className="photo-progress">
              <div className="photo-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.fraction * 100)}>
                <i style={{ width: `${(progress.fraction * 100).toFixed(1)}%` }} />
              </div>
              <div className="photo-progress-text">{Math.round(progress.fraction * 100)}% · {stageText}</div>
            </div>
          ) : (
            <div className="photo-tools">
              <label htmlFor="photo-brightness">Brightness</label>
              <input
                id="photo-brightness" type="range" min={-2} max={2} step={0.1} value={brightness}
                onChange={(e) => { const v = Number(e.target.value); setBrightness(v); jobRef.current?.setBrightness(v); }}
                onPointerUp={commitBrightness} onKeyUp={commitBrightness}
              />
              <button disabled={brightness === 0} onClick={() => { setBrightness(0); jobRef.current?.setBrightness(0); commitBrightness(); }}>Reset</button>
              <span className="grow" />
              <span>{width} × {height}</span>
            </div>
          )}
        </>
      )}
      {phase.k === 'view' && (
        <>
          <div className="photo-stage"><img src={phase.photo.src} alt={phase.photo.name} /></div>
          <div className="photo-tools">
            <span>{new Date(phase.photo.createdAt).toLocaleString()}{phase.photo.presetName ? ` · ${phase.photo.presetName}` : ''}</span>
            <span className="grow" />
            <span>{phase.photo.width} × {phase.photo.height}</span>
          </div>
        </>
      )}
      {phase.k === 'gallery' && (
        photos.length === 0
          ? <div className="photo-empty">No photos yet. Render one and it is kept here with the project.</div>
          : (
            <div className="photo-grid">
              {photos.map((p) => (
                <button key={p.id} className="photo-card" onClick={() => setPhase({ k: 'view', photo: p })} title="Open">
                  <img src={p.src} alt={p.name} loading="lazy" />
                  <span>{p.name}</span>
                  <small>{p.width} × {p.height} · {new Date(p.createdAt).toLocaleDateString()}{p.presetName ? ` · ${p.presetName}` : ''}</small>
                </button>
              ))}
            </div>
          )
      )}
      {phase.k === 'failed' && (
        <div className="photo-fail">
          <p>{phase.message}</p>
          {phase.unsupported
            ? <p>The live 3D view still works on this computer. You can keep a picture of it instead: it is saved with the project and can be downloaded like a rendered photo.</p>
            : <p>You can try again (a smaller size needs less graphics memory), or keep a picture of the live 3D view instead.</p>}
        </div>
      )}
    </Dialog>
  );
}
