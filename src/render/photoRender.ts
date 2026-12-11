// Render photo: a path-traced still of the home from the live view's camera. Unlike the live view
// (which approximates bounce light), every ray of light is followed as it bounces round the room,
// so the picture has true soft shadows, colour bleeding, reflections and light falling off away
// from the windows. It takes from seconds to minutes, so it only ever runs when the user asks.
//
// The tracing is done by three-gpu-pathtracer's WebGPU path tracer (MIT) in its own canvas and
// its own WebGPU device, so the live view is untouched; noise is removed at the end with Open
// Image Denoise (weights bundled in public/oidn, Apache 2.0).
import * as THREE from 'three/webgpu';
import { OIDNDenoiser, WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { initUNetFromURL } from 'oidn-webgpu';
import type { Project } from '../model/types';
import { buildScene } from '../geometry/build3d';
import { ceilingHeightAt, stripLights } from '../geometry/custom3d';
import { SG } from '../model/presets';
import { buildLights, lampSources, whiteBalanceK } from './lighting';
import { daylightState, type DaylightState } from './daylight';

export interface PhotoCamera { position: [number, number, number]; target: [number, number, number]; fov: number }

export interface PhotoOptions {
  width: number;
  height: number;
  /** Light paths followed per pixel. More = cleaner and slower. */
  samples: number;
  camera: PhotoCamera;
  /** The live view's exposure (renderer.toneMappingExposure) and tone curve, so the photo matches it. */
  exposure: number;
  toneMapping: THREE.ToneMapping;
  /** Leave the ceilings off (a view down into the home from above). */
  openTop?: boolean;
  /** The home after the renovation (default) or as it is today. */
  phase?: 'proposed' | 'existing';
  /** Correct the colour cast of the lighting, as a camera's automatic white balance does (default on). */
  whiteBalance?: boolean;
  /** Clean the finished picture with the denoiser. */
  denoise?: boolean;
}

export interface PhotoProgress {
  stage: 'preparing' | 'rendering' | 'denoising' | 'done';
  /** 0..1 of the whole job. */
  fraction: number;
  samples: number;
  /** Seconds left, once it can be estimated. */
  secondsLeft?: number;
}

export interface PhotoJob {
  /** The picture as it forms; put it on screen to watch. */
  canvas: HTMLCanvasElement;
  /** Stop a render that is under way. */
  cancel(): void;
  /** Settles when the picture is finished; rejects with 'cancelled' or the reason it could not be made. */
  done: Promise<void>;
  /** Brighten or darken the finished picture, in photographic stops (0 = as metered). Costs nothing: no re-render. */
  setBrightness(stops: number): void;
  /** The finished picture as a PNG, at the current brightness. */
  toBlob(): Promise<Blob>;
  /** The finished picture as a JPEG data URL, at the current brightness; null before it is ready. */
  toJpeg(quality?: number): string | null;
  /** Free the graphics memory once the picture is no longer on screen. */
  dispose(): void;
}

/** Thrown when this computer's graphics cannot trace a photo at all (as opposed to a render that went wrong). */
export class PhotoUnsupported extends Error {}

/** Said when the photo renderer cannot start on this computer. */
export const NO_WEBGPU = 'The graphics in this computer (or its driver) cannot run the photo renderer. It needs a feature called WebGPU, which older graphics chips and out-of-date drivers do not have.';

export function photoSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

type Gains = readonly [number, number, number];

/** The sky as a picture wrapped round the scene (equirectangular, real brightness in cd/m²): it lights the home through the windows. */
function skyTexture(d: DaylightState): { texture: THREE.DataTexture; setGains: (g: Gains) => void } {
  const W = 512, H = 256;
  const base = new Float32Array(W * H * 4);
  const data = new Float32Array(W * H * 4);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return mix(mix(hash(xi, yi), hash(xi + 1, yi), sx), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), sx), sy);
  };
  const fbm = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.25 + noise(x * 4.4, y * 4.4) * 0.125 + noise(x * 9, y * 9) * 0.0625;
  const edge = mix(0.78, 0.12, d.cloudCover);
  // The live view's sky blue is chosen to look right on screen; as a light source it would tint
  // every shadow deep blue, so the colour is pulled part of the way to grey (a real clear sky is paler).
  const pale = (c: readonly number[]) => { const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map((v) => mix(v, y, 0.45)); };
  const zenith = pale(d.zenith), horizon = pale(d.horizon);
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    const y = Math.sin(lat), c = Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI;
      const x = c * Math.cos(lon), z = c * Math.sin(lon);
      const k = Math.pow(smooth(0, 0.7, y), 0.6);
      const near = Math.max(0, x * d.dir[0] + y * d.dir[1] + z * d.dir[2]);
      // The glow round the sun is kept soft: the sun itself is a separate light.
      const glow = Math.pow(near, 8);
      const px = (x / Math.max(y, 0.04)) * 0.55, pz = (z / Math.max(y, 0.04)) * 0.55;
      const n = fbm(px * 1.6 + 3.7, pz * 1.6 + 1.3) / 0.9375;
      const amount = smooth(edge, edge + 0.3, n) * smooth(0, 0.1, y) * mix(0.85, 1, d.cloudCover);
      const shade = mix(1, 0.62, smooth(edge + 0.25, edge + 0.75, n));
      const up = smooth(-0.04, 0.02, y);
      const o = (j * W + i) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const clear = mix(horizon[ch], zenith[ch], k) + d.sunGlow[ch] * glow;
        const sky = mix(clear, d.cloud[ch] * shade, amount);
        base[o + ch] = Math.max(0.02, mix(d.ground[ch], sky, up));
      }
      base[o + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  const setGains = (g: Gains) => {
    for (let k = 0; k < base.length; k += 4) {
      data[k] = base[k] * g[0]; data[k + 1] = base[k + 1] * g[1]; data[k + 2] = base[k + 2] * g[2]; data[k + 3] = 1;
    }
    t.needsUpdate = true;
  };
  setGains([1, 1, 1]);
  return { texture: t, setGains };
}

/**
 * Build the home as it really is (closed, full height) with its lights, for tracing. `openTop`
 * leaves the ceilings off, for a picture looking down into the home from above.
 */
export function photoScene(project: Project, levelId: string, openTop: boolean, phase: 'proposed' | 'existing' = 'proposed') {
  const scene = new THREE.Scene();
  // White balance: a camera corrects the colour cast of the lighting on the finished frame. Light
  // adds up channel by channel, so tinting every source by the same amounts gives the same
  // picture; every source's colour is noted here so the tint can be set once it has been measured.
  const sources: { c: THREE.Color; base: [number, number, number] }[] = [];
  const tint = (c: THREE.Color) => { sources.push({ c, base: [c.r, c.g, c.b] }); return c; };
  const noShadow = (o: THREE.Object3D) => { (o as unknown as { visibleToShadowRays: boolean }).visibleToShadowRays = false; };
  const built = buildScene(project, { levelId, hideCeilings: openTop, phase });
  built.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.onBeforeRender = () => {};
    const mat = m.material as THREE.MeshPhysicalMaterial;
    if (mat?.userData?.isGlass) {
      // Real glazing: thin glass that lets most light through and reflects a little. Sampled
      // lights (the sun, the sky) are not shadowed by it; the sun is dimmed by its transmittance instead.
      const t = (mat.userData.transmittance as number | undefined) ?? 0.75;
      const glassTint = mat.color.clone().multiplyScalar(t);
      m.material = new THREE.MeshPhysicalMaterial({ color: glassTint, transmission: 1, roughness: 0, ior: 1.5, thickness: 0, metalness: 0, side: THREE.DoubleSide });
      noShadow(m);
    } else if (mat?.emissive && mat.emissiveIntensity > 0 && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0) {
      // Anything that glows is a real light source here. Materials are shared with the live view, so each is copied first.
      const glow = mat.clone();
      tint(glow.emissive);
      if (mat.userData?.glowOf || mat.name === 'Lamp bulb (on)') {
        // A lit shade or bulb: the lamp's measured output comes from the light placed at its bulb,
        // so the shade only glows enough to look lit, and does not shade its own bulb.
        glow.emissiveIntensity *= 0.15;
        noShadow(m);
      } else if (mat.name === 'LED strip') {
        noShadow(m);
      }
      m.material = glow;
    }
  });
  scene.add(built.group);

  const wbK = whiteBalanceK(project, levelId);
  const ceilingOf = (l: { position: { x: number; y: number } }) => ceilingHeightAt(project, built.roomOutlines, l.position) ?? SG.ceilingHeight;
  const strips = stripLights(project, levelId, built.roomOutlines, built.solved);
  const lights = buildLights(project, levelId, ceilingOf, 0, wbK, strips, lampSources(project, levelId, built.roomOutlines));
  lights.group.traverse((o) => {
    const l = o as THREE.SpotLight & { visibleToCameraRays?: boolean; radius?: number };
    if (l.isSpotLight || (l as unknown as THREE.PointLight).isPointLight) {
      const id = o.parent?.userData.lightId as string | undefined;
      // Ceiling fittings by their own size; a lamp among the furniture by the size of a bulb in its shade.
      const size = (id ? project.lights[id]?.size : undefined) ?? 120;
      // The fitting's real size gives the soft edge to its shadows.
      l.radius = Math.max(0.01, size / 2000);
      l.visibleToCameraRays = false;
      l.castShadow = true;
    }
    const any = o as THREE.Light;
    if (any.isLight) tint(any.color);
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      // The lit face of each fitting. The light itself comes from the lamp behind it, so the face
      // only glows enough to read as switched on (a tenth of the fitting's output) and casts no shadow.
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      tint(mat.emissive);
      mat.emissiveIntensity *= 0.1;
      m.material = mat;
      m.layers.set(0);
      noShadow(m);
    }
  });
  scene.add(lights.group);

  const day = daylightState(project.daylight, wbK);
  const box = new THREE.Box3().setFromObject(built.group);
  const centre = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  if (day.direct > 0) {
    const sun = new THREE.DirectionalLight(0xffffff, day.direct * 0.85);
    tint(sun.color.setRGB(...day.sunColor, THREE.LinearSRGBColorSpace));
    sun.position.copy(centre).addScaledVector(new THREE.Vector3(...day.dir), 60);
    sun.target.position.copy(centre);
    scene.add(sun, sun.target);
  }
  const sky = skyTexture(day);
  const env = sky.texture;
  scene.environment = env;
  scene.background = env;
  const setGains = (g: Gains) => {
    for (const s of sources) s.c.setRGB(s.base[0] * g[0], s.base[1] * g[1], s.base[2] * g[2], THREE.LinearSRGBColorSpace);
    sky.setGains(g);
  };
  scene.environmentIntensity = 1;
  scene.backgroundIntensity = 1;
  return { scene, env, day, setGains };
}

/** How bright the finished picture should be on average (0..1 on screen), ignoring blown-out windows and lamps. */
const METER_TARGET = 0.43;
/** Samples after which the exposure is re-metered while the picture forms. */
const METER_AT = [1, 2, 3, 5, 8, 12, 20, 32];
/** Samples after which the white balance is measured, and how much of the colour cast is removed. */
const WB_AT = 4;
const WB_STRENGTH = 0.68;

/** How fast this computer traced its last photo (pixels x samples a second), remembered to estimate the next. */
const RATE_KEY = 'renovue.photoRate';
export function estimateSeconds(width: number, height: number, samples: number): number | null {
  const rate = Number(localStorage.getItem(RATE_KEY));
  return rate > 0 ? (width * height * samples) / rate + 5 : null;
}

export function renderPhoto(project: Project, levelId: string, opts: PhotoOptions, onProgress: (p: PhotoProgress) => void): PhotoJob {
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  let cancelled = false;
  let stop: (() => void) | null = null;
  let disposeAll: (() => void) | null = null;
  let reblit: (() => void) | null = null;
  let metered = opts.exposure;
  let stops = 0;
  const done = (async (): Promise<void> => {
    onProgress({ stage: 'preparing', fraction: 0, samples: 0 });
    let renderer: THREE.WebGPURenderer;
    try {
      renderer = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: false, trackTimestamp: true } as never);
      await renderer.init();
    } catch (e) {
      console.warn('Photo renderer could not start', e);
      throw new PhotoUnsupported(NO_WEBGPU);
    }
    if (!(renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
      renderer.dispose();
      throw new PhotoUnsupported(NO_WEBGPU);
    }
    renderer.setPixelRatio(1);
    renderer.setSize(opts.width, opts.height, false);
    renderer.toneMapping = opts.toneMapping;
    renderer.toneMappingExposure = metered;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const camera = new THREE.PerspectiveCamera(opts.camera.fov, opts.width / opts.height, 0.05, 200);
    camera.position.set(...opts.camera.position);
    camera.lookAt(...opts.camera.target);
    camera.updateMatrixWorld(true);

    const { scene, env, setGains } = photoScene(project, levelId, !!opts.openTop, opts.phase);
    // Finishes are drawn a moment after their materials are made; wait for them.
    await new Promise((r) => setTimeout(r, 1500));
    scene.updateMatrixWorld(true);

    const pt = new WebGPUPathTracer(renderer);
    pt.maxBounces = 10;
    pt.filterGlossyFactor = 0.5;
    pt.clampIndirect = 30;
    pt.dynamicLowRes = false;
    pt.renderDelay = 0;
    pt.fadeDuration = 0;
    pt.minSamples = 1;
    pt.maxSamples = opts.samples;
    let denoiser: OIDNDenoiser | null = null;
    if (opts.denoise !== false) {
      denoiser = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: './oidn/rt_hdr_alb_nrm.tza' });
      pt.setDenoiser(denoiser);
    }
    let disposed = false;
    disposeAll = () => {
      if (disposed) return;
      disposed = true;
      reblit = null;
      try { pt.dispose(); } catch { /* already gone */ }
      env.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      renderer.dispose();
    };
    try {
      if (cancelled) throw new Error('cancelled');
      let started = 0;
      let finished = false;
      let failed: Error | null = null;
      let sampled = 0;
      pt.addEventListener('progress', (e: { stage: string; progress: number | null; samples?: { avg: number; samplesPerSecond: number } }) => {
        if (e.stage === 'rendering' && e.samples) {
          if (!started) started = performance.now();
          sampled = e.samples.avg;
          const f = Math.min(1, e.samples.avg / opts.samples);
          const elapsed = (performance.now() - started) / 1000;
          const left = elapsed > 2.5 && f > 0.004 ? (elapsed / f) * (1 - f) : undefined;
          onProgress({ stage: 'rendering', fraction: 0.05 + 0.87 * f, samples: Math.floor(e.samples.avg), secondsLeft: left });
        } else if (e.stage === 'denoising') {
          onProgress({ stage: 'denoising', fraction: 0.92 + 0.08 * (e.progress ?? 0), samples: opts.samples });
        } else {
          onProgress({ stage: 'preparing', fraction: 0.05 * (e.progress ?? 0.5), samples: 0 });
        }
      });
      pt.addEventListener('complete', () => { finished = true; });
      denoiser?.addEventListener('error', (e: { error: Error }) => {
        // Without the denoiser the picture is still complete, only grainier.
        console.warn('Photo denoiser unavailable', e.error);
        pt.setDenoiser(null);
      });
      await pt.setScene(scene, camera);

      // The exposure is metered from the picture itself, the way a camera does it: the average of
      // what is on screen (leaving out blown-out windows and lamps) is steered to a mid tone.
      const probe = document.createElement('canvas');
      probe.width = 64;
      probe.height = Math.max(8, Math.round((64 * opts.height) / opts.width));
      const pc = probe.getContext('2d', { willReadFrequently: true })!;
      // White balance, measured once from the first few samples: the average colour of the mid
      // tones (the paler surfaces above all) is pulled most of the way to neutral (not all the way, and within limits, so a room
      // that is meant to be warm or coloured stays so). The picture then starts again with the
      // sources tinted to match, which costs those few samples.
      let balanced = opts.whiteBalance === false;
      const balance = () => {
        pc.drawImage(canvas, 0, 0, probe.width, probe.height);
        const px = pc.getImageData(0, 0, probe.width, probe.height).data;
        const lin = (v: number) => Math.pow(v / 255, 2.2);
        let r = 0, g = 0, b = 0, n = 0;
        for (let k = 0; k < px.length; k += 4) {
          const y = (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
          if (y < 0.06 || y > 0.94) continue;
          // Strongly coloured surfaces (an oak floor, a red armchair) say little about the light,
          // so the nearly neutral ones (walls, ceilings, white goods) count for most.
          const hi = Math.max(px[k], px[k + 1], px[k + 2]), lo = Math.min(px[k], px[k + 1], px[k + 2]);
          const w = Math.pow(1 - (hi - lo) / Math.max(1, hi), 3);
          r += w * lin(px[k]); g += w * lin(px[k + 1]); b += w * lin(px[k + 2]); n++;
        }
        if (n < px.length / 40 || r <= 0 || g <= 0 || b <= 0) return false;
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const lim = (v: number) => Math.min(2.2, Math.max(0.5, v));
        const raw = [r, g, b].map((c) => lim(Math.pow(y / c, WB_STRENGTH)));
        const gy = 0.2126 * raw[0] + 0.7152 * raw[1] + 0.0722 * raw[2];
        const gains: Gains = [raw[0] / gy, raw[1] / gy, raw[2] / gy];
        if (Math.max(...gains.map((v) => Math.abs(v - 1))) < 0.03) return false;
        setGains(gains);
        pt.updateLights();
        pt.updateMaterials();
        pt.updateEnvironment();
        pt.reset();
        return true;
      };
      const meter = () => {
        pc.drawImage(canvas, 0, 0, probe.width, probe.height);
        const px = pc.getImageData(0, 0, probe.width, probe.height).data;
        let sum = 0, n = 0, peak = 0;
        for (let k = 0; k < px.length; k += 4) {
          const y = (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
          peak = Math.max(peak, y);
          if (y > 0.97) continue;
          sum += y; n++;
        }
        // Nothing drawn yet (or a home in total darkness): there is nothing to meter.
        if (peak < 0.01) return false;
        if (n < px.length / 16) { metered *= 0.5; renderer.toneMappingExposure = metered * Math.pow(2, stops); return true; }
        const m = Math.max(0.02, sum / n);
        if (Math.abs(m - METER_TARGET) < 0.03) return true;
        metered *= Math.min(3.5, Math.max(0.3, Math.pow(METER_TARGET / m, 1.5)));
        renderer.toneMappingExposure = metered * Math.pow(2, stops);
        return true;
      };
      await new Promise<void>((resolve, reject) => {
        let raf = 0;
        let next = 0;
        stop = () => { cancelAnimationFrame(raf); reject(new Error('cancelled')); };
        const tick = () => {
          if (cancelled) return;
          try {
            pt.renderSample();
            if (!balanced && sampled >= WB_AT) {
              balanced = true;
              if (balance()) { sampled = 0; next = 0; started = 0; }
            } else if (next < METER_AT.length && sampled >= METER_AT[next] && meter()) next++;
          } catch (e) {
            failed = e as Error;
          }
          if (failed) { reject(failed); return; }
          if (finished) { resolve(); return; }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      });
      if (started) {
        const secs = (performance.now() - started) / 1000;
        if (secs > 0.5) localStorage.setItem(RATE_KEY, String(Math.round((opts.width * opts.height * opts.samples) / secs)));
      }
      stop = null;
      reblit = () => { renderer.toneMappingExposure = metered * Math.pow(2, stops); pt.renderSample(); };
      reblit();
      onProgress({ stage: 'done', fraction: 1, samples: opts.samples });
    } catch (e) {
      disposeAll();
      throw e;
    }
  })();
  return {
    canvas,
    cancel: () => { cancelled = true; stop?.(); disposeAll?.(); },
    done,
    setBrightness: (s: number) => { stops = s; reblit?.(); },
    toBlob: () => new Promise<Blob>((resolve, reject) => {
      if (!reblit) { reject(new Error('The picture is not ready.')); return; }
      // Draw once more and take it in the same frame: the canvas is cleared once it has been shown.
      reblit();
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be read back from the graphics card.'))), 'image/png');
    }),
    toJpeg: (quality = 0.93) => {
      if (!reblit) return null;
      reblit();
      return canvas.toDataURL('image/jpeg', quality);
    },
    dispose: () => { cancelled = true; disposeAll?.(); },
  };
}
