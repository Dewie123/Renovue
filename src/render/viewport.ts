// The 3D viewport: WebGPU renderer, CAD-style camera, walk mode, scene rebuilds, picking.
import * as THREE from 'three/webgpu';
import CameraControls from 'camera-controls';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { ceilingHeightAt, stripLights } from '../geometry/custom3d';
import type { Project, Vec2 } from '../model/types';
import { buildScene, setOverlayExposure, type BuiltScene, type SurfaceInfo } from '../geometry/build3d';
import { roomOnSide } from '../geometry/plan';
import { activeSun, autoEv100, buildLights, estimateIndoorLux, exposureFromEv, whiteBalanceK } from './lighting';
import { SG } from '../model/presets';
import type { AccurateQuality, AccurateRenderer, AccurateStatus } from './accurate';

// Linearly transformed cosines for rectangular area lights (LED strips in coves).
THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());

/** Ask for the adapter's full per-stage texture/sampler budget (default is 16). */
async function raiseLimits(out: Record<string, number>) {
  try {
    const adapter = await (navigator as any).gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return;
    for (const k of ['maxSampledTexturesPerShaderStage', 'maxSamplersPerShaderStage']) {
      const v = adapter.limits?.[k];
      if (typeof v === 'number' && v > 16) out[k] = v;
    }
  } catch { /* fall back to defaults */ }
}

CameraControls.install({
  THREE: {
    Vector2: THREE.Vector2, Vector3: THREE.Vector3, Vector4: THREE.Vector4, Quaternion: THREE.Quaternion,
    Matrix4: THREE.Matrix4, Spherical: THREE.Spherical, Box3: THREE.Box3, Sphere: THREE.Sphere,
    Raycaster: THREE.Raycaster,
  },
});

/** Writes nothing to the image; such meshes only cast shadows. */
const shadowOnlyMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export type NavMode = 'orbit' | 'walk';
export type MouseScheme = 'cad' | 'blender' | 'sketchup';
export type StandardView = 'top' | 'front' | 'back' | 'left' | 'right' | 'iso';

export interface ViewOptions {
  levelId: string;
  hideCeilings: boolean;
  cutHeight?: number;
  phase?: 'proposed' | 'existing' | 'changes';
}

export interface ViewportStats {
  fps: number;
  ev100: number;
  indoorLux: number;
  backend: string;
  accurate?: AccurateStatus;
}

let changeFill: THREE.MeshBasicMaterial | null = null;
/** Shared see-through amber for version-history change marks. */
function changeFillMat() {
  // Not tone-mapped: the scene's exposure would otherwise darken the marks to near-invisible.
  changeFill ??= new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
  return changeFill;
}

export class Viewport {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly persp: THREE.PerspectiveCamera;
  readonly ortho: THREE.OrthographicCamera;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  controls: CameraControls;
  private building: BuiltScene | null = null;
  private lights: THREE.Group | null = null;
  private bounce = new THREE.AmbientLight(0xffffff, 0);
  private sun = new THREE.DirectionalLight(0xffffff, 0);
  private shadowProxy: THREE.Group | null = null;
  private windowLights: THREE.Group | null = null;
  private timer = new THREE.Timer();
  private frames = 0;
  private fpsTime = 0;
  private ready: Promise<void>;
  private disposed = false;
  private nav: NavMode = 'orbit';
  private keys = new Set<string>();
  private selectionHelper: THREE.BoxHelper | null = null;
  /** Version history: outlines around items changed in the version being previewed. */
  private changeMatch: ((info: SurfaceInfo) => boolean) | null = null;
  private changeMarks: THREE.Group | null = null;
  private needsRender = true;
  private ro: ResizeObserver;
  /** Keyboard walking (W A S D). Off for the follower panes of the compare view. */
  acceptKeys = true;
  private accurate: AccurateRenderer | null = null;
  private accurateOn = false;
  private accurateQuality: AccurateQuality = 'good';
  /** EV100 metered from the path-traced image (auto exposure in accurate mode). */
  private accurateEv: number | null = null;
  private realtimeEv = 6;
  private last: { project: Project; opts: ViewOptions } | null = null;
  stats: ViewportStats = { fps: 0, ev100: 6, indoorLux: 0, backend: '' };
  onStats?: (s: ViewportStats) => void;
  eyeHeight = SG.eyeHeight / 1000;

  constructor(private container: HTMLElement) {
    // Textured, relief-mapped materials (map + normal + roughness) on top of many
    // shadow-casting lights exceed WebGPU's default 16 sampled textures per stage;
    // the limits object is filled from the adapter before init() requests the device.
    const requiredLimits: Record<string, number> = {};
    this.renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, requiredLimits } as any);
    // Transparent canvas: the empty space around the home shows the page (light neutral, see
    // .viewport3d in app.css) instead of a coloured sky, so the model reads like a drawing.
    this.renderer.setClearColor(0xffffff, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.tabIndex = 0;

    const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    this.persp = new THREE.PerspectiveCamera(60, aspect, 0.05, 500);
    this.ortho = new THREE.OrthographicCamera(-10 * aspect, 10 * aspect, 10, -10, -100, 500);
    this.camera = this.persp;
    this.persp.position.set(4.5, 14, 14);
    this.controls = new CameraControls(this.camera, this.renderer.domElement);
    this.controls.setTarget(4.5, 0, 3.5, false);
    this.controls.dollyToCursor = true;
    this.controls.infinityDolly = false;
    this.controls.minDistance = 0.3;
    this.controls.maxDistance = 120;
    this.controls.smoothTime = 0.12;
    this.controls.draggingSmoothTime = 0.06;
    this.setMouseScheme('cad');

    // No scene background: sunlight and sky light still enter through the windows.
    this.scene.background = null;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    const sc = this.sun.shadow.camera;
    sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 0.5; sc.far = 80;
    this.scene.add(this.bounce, this.sun, this.sun.target);

    this.ready = raiseLimits(requiredLimits).then(() => this.renderer.init()).then(() => {
      const backend = (this.renderer.backend as any)?.isWebGPUBackend ? 'WebGPU' : 'WebGL2 (fallback)';
      this.stats.backend = backend;
      this.resize();
      this.renderer.setAnimationLoop(() => this.tick());
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    this.controls.addEventListener('update', () => (this.needsRender = true));
  }

  whenReady() {
    return this.ready;
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.acceptKeys) { this.keys.clear(); return; }
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (e.type === 'keydown') this.keys.add(e.code);
    else this.keys.delete(e.code);
  };

  setMouseScheme(s: MouseScheme) {
    const A = CameraControls.ACTION;
    const m = this.controls.mouseButtons;
    if (s === 'cad') {
      // AutoCAD-like: middle drag pans, shift+middle orbits; left orbits for convenience, wheel zooms to cursor.
      m.left = A.ROTATE; m.middle = A.TRUCK; m.right = A.TRUCK; m.wheel = A.DOLLY;
    } else if (s === 'blender') {
      m.left = A.NONE; m.middle = A.ROTATE; m.right = A.NONE; m.wheel = A.DOLLY;
    } else {
      m.left = A.ROTATE; m.middle = A.ROTATE; m.right = A.TRUCK; m.wheel = A.DOLLY;
    }
    if (this.camera === this.ortho) m.wheel = A.ZOOM;
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    const aspect = w / h;
    this.persp.aspect = aspect;
    this.persp.updateProjectionMatrix();
    const halfH = (this.ortho.top - this.ortho.bottom) / 2;
    this.ortho.left = -halfH * aspect;
    this.ortho.right = halfH * aspect;
    this.ortho.updateProjectionMatrix();
    this.accurate?.resized();
    this.needsRender = true;
  }

  setOrtho(on: boolean) {
    const target = new THREE.Vector3();
    this.controls.getTarget(target);
    const pos = this.camera.position.clone();
    this.camera = on ? this.ortho : this.persp;
    this.camera.position.copy(pos);
    const prev = this.controls;
    const next = new CameraControls(this.camera, this.renderer.domElement);
    next.dollyToCursor = true;
    next.smoothTime = prev.smoothTime;
    next.draggingSmoothTime = prev.draggingSmoothTime;
    next.mouseButtons = { ...prev.mouseButtons };
    next.setLookAt(pos.x, pos.y, pos.z, target.x, target.y, target.z, false);
    if (on) {
      const d = pos.distanceTo(target);
      const halfH = Math.tan((this.persp.fov * Math.PI) / 360) * d;
      const aspect = this.persp.aspect;
      this.ortho.top = halfH; this.ortho.bottom = -halfH;
      this.ortho.left = -halfH * aspect; this.ortho.right = halfH * aspect;
      this.ortho.zoom = 1;
      this.ortho.updateProjectionMatrix();
      next.mouseButtons.wheel = CameraControls.ACTION.ZOOM;
    }
    next.addEventListener('update', () => (this.needsRender = true));
    prev.dispose();
    this.controls = next;
    this.needsRender = true;
  }

  isOrtho() {
    return this.camera === this.ortho;
  }

  setNavMode(mode: NavMode) {
    this.nav = mode;
    if (mode === 'walk') {
      if (this.isOrtho()) this.setOrtho(false);
      const t = new THREE.Vector3();
      this.controls.getTarget(t);
      const p = this.camera.position;
      const dir = new THREE.Vector3(t.x - p.x, 0, t.z - p.z);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
      dir.normalize();
      const eye = new THREE.Vector3(t.x, this.eyeHeight, t.z);
      // First-person: the target sits just in front of the eye; dragging rotates in place.
      this.controls.minDistance = this.controls.maxDistance = 1e-3;
      this.controls.azimuthRotateSpeed = -0.3;
      this.controls.polarRotateSpeed = -0.3;
      this.controls.setLookAt(eye.x, eye.y, eye.z, eye.x + dir.x * 1e-3, eye.y, eye.z + dir.z * 1e-3, true);
      this.controls.mouseButtons.wheel = CameraControls.ACTION.NONE;
      this.persp.fov = 70;
      this.persp.updateProjectionMatrix();
    } else {
      this.controls.minDistance = 0.3;
      this.controls.maxDistance = 120;
      this.controls.azimuthRotateSpeed = 1;
      this.controls.polarRotateSpeed = 1;
      this.persp.fov = 60;
      this.persp.updateProjectionMatrix();
      const p = this.camera.position;
      const t = new THREE.Vector3();
      this.controls.getTarget(t);
      const dir = t.clone().sub(p).setY(0).normalize();
      this.controls.setLookAt(p.x - dir.x * 6, p.y + 6, p.z - dir.z * 6, p.x, 0, p.z, true);
      this.controls.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    }
  }

  getNavMode() {
    return this.nav;
  }

  /** Frame the building from a standard direction. */
  standardView(v: StandardView) {
    const box = this.building ? new THREE.Box3().setFromObject(this.building.group) : new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(9, 2.6, 7));
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.z) * 1.2 + 2;
    const pos: Record<StandardView, [number, number, number]> = {
      top: [c.x, c.y + r * 1.4, c.z + 0.001],
      front: [c.x, c.y + 1, c.z + r * 1.3],
      back: [c.x, c.y + 1, c.z - r * 1.3],
      left: [c.x - r * 1.3, c.y + 1, c.z],
      right: [c.x + r * 1.3, c.y + 1, c.z],
      iso: [c.x + r * 0.8, c.y + r * 0.9, c.z + r * 0.9],
    };
    if (this.nav === 'walk') this.setNavMode('orbit');
    const [x, y, z] = pos[v];
    this.controls.setLookAt(x, y, z, c.x, v === 'top' ? 0 : c.y * 0.5, c.z, true);
  }

  fitAll() {
    if (!this.building) return;
    const box = new THREE.Box3().setFromObject(this.building.group);
    this.controls.fitToBox(box, true, { paddingTop: 0.5, paddingBottom: 0.5, paddingLeft: 0.5, paddingRight: 0.5 });
  }

  /**
   * A small JPEG of the current 3D view (preset thumbnails). Renders a frame and copies the canvas
   * in the same task, while the WebGPU frame is still readable. Null if the copy fails.
   */
  capture(maxW = 360): string | null {
    try {
      this.renderer.render(this.scene, this.camera);
      const src = this.renderer.domElement;
      // A centred 16:10 crop, so thumbnails share one shape whatever the pane's proportions.
      const aspect = 16 / 10;
      let sw = src.width;
      let sh = sw / aspect;
      if (sh > src.height) { sh = src.height; sw = sh * aspect; }
      const sx = (src.width - sw) / 2;
      const sy = (src.height - sh) / 2;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(Math.min(maxW, sw)));
      c.height = Math.max(1, Math.round(c.width / aspect));
      const ctx = c.getContext('2d')!;
      // The 3D canvas is transparent: give the thumbnail a neutral backdrop.
      ctx.fillStyle = '#2a2c31';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82);
    } catch {
      return null;
    }
  }

  getCameraState() {
    const t = new THREE.Vector3();
    this.controls.getTarget(t);
    const p = this.camera.position;
    return { position: [p.x, p.y, p.z] as [number, number, number], target: [t.x, t.y, t.z] as [number, number, number], fov: this.persp.fov, ortho: this.isOrtho() };
  }

  /** Move the camera to a saved state; `smooth` false jumps there (used to keep compare panes in step). */
  setCameraState(s: { position: [number, number, number]; target: [number, number, number]; fov: number; ortho: boolean }, smooth = true) {
    if (s.ortho !== this.isOrtho()) this.setOrtho(s.ortho);
    this.persp.fov = s.fov;
    this.persp.updateProjectionMatrix();
    this.controls.setLookAt(...s.position, ...s.target, smooth);
    if (!smooth) this.needsRender = true;
  }

  /** Rebuild the building, lights and environment from the project. */
  /** Toggle the physically based path-traced mode (WebGPU only). */
  async setAccurate(on: boolean) {
    this.accurateOn = on;
    this.needsRender = true;
    if (!on) {
      this.stats.accurate = undefined;
      this.applyEv(this.realtimeEv);
      this.onStats?.({ ...this.stats });
      return;
    }
    await this.ready;
    if (!(this.renderer.backend as any)?.isWebGPUBackend) {
      this.stats.accurate = { stage: 'unsupported', samples: 0, message: 'Accurate mode needs WebGPU (not available in this window).' };
      this.onStats?.({ ...this.stats });
      return;
    }
    if (!this.accurate) {
      const { AccurateRenderer } = await import('./accurate');
      this.accurate = new AccurateRenderer(this.renderer, () => this.camera);
      this.accurate.onStatus = (st) => {
        if (this.accurateOn) this.stats.accurate = st;
      };
      this.accurate.onMeter = (ev) => {
        this.accurateEv = ev;
        if (this.accurateOn && this.last?.project.environment.exposureMode === 'auto') this.applyEv(ev);
      };
      this.accurate.setQuality(this.accurateQuality);
    }
    if (this.last && this.accurateOn) this.accurate.setProject(this.last.project, this.last.opts.levelId);
  }

  setAccurateQuality(q: AccurateQuality) {
    this.accurateQuality = q;
    this.accurate?.setQuality(q);
  }

  private applyEv(ev: number) {
    this.stats.ev100 = ev;
    this.renderer.toneMappingExposure = exposureFromEv(ev);
    setOverlayExposure(this.renderer.toneMappingExposure);
    this.needsRender = true;
  }

  isAccurate() {
    return this.accurateOn;
  }

  isAccurateFromAbove() {
    return this.accurateOn && !!this.accurate?.isCameraAbove();
  }

  update(project: Project, opts: ViewOptions) {
    this.last = { project, opts };
    if (this.accurateOn && this.accurate) this.accurate.setProject(project, opts.levelId);
    if (this.building) {
      this.scene.remove(this.building.group);
      this.building.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
    }
    if (this.lights) this.scene.remove(this.lights);
    if (this.shadowProxy) {
      this.scene.remove(this.shadowProxy);
      this.shadowProxy.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
      this.shadowProxy = null;
    }
    this.building = buildScene(project, { ...opts, onTextureReady: () => (this.needsRender = true) });
    this.scene.add(this.building.group);
    if (this.changeMatch) this.applyChangeMarks();
    // When ceilings are hidden or walls cut away for viewing, light must still behave as in the real,
    // closed home: an invisible full-height copy of the shell casts the shadows.
    if (opts.hideCeilings || opts.cutHeight !== undefined) {
      const full = buildScene(project, { levelId: opts.levelId, hideCeilings: false });
      full.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const info = m.userData.surface as SurfaceInfo | undefined;
        const keep = info && (info.kind === 'ceiling' || (opts.cutHeight !== undefined && (info.kind === 'wall' || info.kind === 'reveal')));
        m.material = shadowOnlyMaterial;
        m.castShadow = !!keep;
        m.receiveShadow = false;
        m.visible = !!keep;
        m.userData = {};
      });
      this.shadowProxy = full.group;
      this.scene.add(full.group);
    }

    const rooms = Object.values(project.rooms).filter((r) => r.levelId === opts.levelId);
    const roomOutlines = this.building.roomOutlines;
    const ceilingOf = (l: { position: { x: number; y: number } }) =>
      ceilingHeightAt(project, roomOutlines, l.position) ?? SG.ceilingHeight;
    const wbK = whiteBalanceK(project, opts.levelId);
    const strips = stripLights(project, opts.levelId, roomOutlines, this.building.solved);
    const env = project.environment;
    const sun = activeSun(env, wbK);

    // Shadow budget. WebGPU allows 16 samplers per fragment stage (a hard limit, unlike sampled
    // textures). Material maps (colour, normal, roughness), the rect-light LTC tables and the
    // shadow/comparison samplers all share it; measured: 6 non-shadow samplers + 10 shadows fit.
    // Priority: sun, then window skylights (they stop daylight leaking through walls), then the
    // light fittings. Lights beyond the budget still light the room, just without shadows.
    const SHADOW_BUDGET = 10;
    const sunShadow = !!sun && sun.direct > 0;
    const windowShadowCap = Math.max(0, SHADOW_BUDGET - (sunShadow ? 1 : 0));
    const exteriorWindows = sun && sun.diffuse > 5 ? this.countExteriorWindows(roomOutlines) : 0;
    const windowShadows = Math.min(exteriorWindows, windowShadowCap);
    const fittingShadows = Math.max(0, SHADOW_BUDGET - (sunShadow ? 1 : 0) - windowShadows);
    const lights = buildLights(project, opts.levelId, ceilingOf, fittingShadows, wbK, strips);
    this.lights = lights.group;
    this.scene.add(this.lights);

    // Natural light.
    const box = new THREE.Box3().setFromObject(this.building.group);
    const centre = box.isEmpty() ? new THREE.Vector3(4.5, 0, 3.5) : box.getCenter(new THREE.Vector3());
    if (sun && sun.direct > 0) {
      this.sun.visible = true;
      this.sun.intensity = sun.direct; // lux
      this.sun.color.setRGB(...sun.sunColor, THREE.LinearSRGBColorSpace);
      this.sun.position.copy(centre).addScaledVector(sun.dir, 40);
      this.sun.target.position.copy(centre);
    } else {
      this.sun.visible = false;
    }
    // Approximate indirect light for the real-time view (the path tracer computes it exactly).
    let area = 0;
    for (const o of roomOutlines.values()) area += o.areaM2;
    const lux = estimateIndoorLux(project, rooms, lights.totalLumens, area, sun);
    this.stats.indoorLux = lux;
    // Ambient light approximates inter-reflected light: about ρ_avg of the average illuminance.
    // (three.js ambient intensity is irradiance in lux; diffuse radiance = albedo · E / π.)
    this.bounce.intensity = lux * 0.5 * env.realtimeBounce;

    // Skylight through each window: a wide, soft, shadowed source just inside the glass, so it
    // lights the room it faces and nothing behind walls. Its flux = area × transmittance × E_vertical.
    if (this.windowLights) {
      this.scene.remove(this.windowLights);
      this.windowLights = null;
    }
    if (sun && sun.diffuse > 5) {
      let shadowsLeft = windowShadows;
      const g = new THREE.Group();
      const polys = [...roomOutlines.entries()].map(([id, o]) => ({ id, poly: o.centre }));
      for (const ws of this.building.solved.values()) {
        for (const o of ws.openings) {
          if (o.kind !== 'window') continue;
          const inL = roomOnSide(ws, 'L', polys);
          const inR = roomOnSide(ws, 'R', polys);
          if (inL && inR) continue; // internal window
          if (!inL && !inR) continue;
          const s = inL ? 1 : -1;
          const area = (o.width * o.height) / 1e6;
          const Ev = sun.diffuse * 0.5 + (sun.direct > 0 ? sun.diffuse * 0.15 : 0);
          const flux = area * o.glassTransmittance * Ev;
          const half = (80 * Math.PI) / 180;
          const cd = flux / (2 * Math.PI * (1 - Math.cos(half)));
          const light = new THREE.SpotLight(new THREE.Color().setRGB(0.92, 0.96, 1.0, THREE.LinearSRGBColorSpace), cd, 0, half, 1, 2);
          const cx = ws.wall.a.x + ws.dir.x * o.offset;
          const cy = ws.wall.a.y + ws.dir.y * o.offset;
          const inset = ws.wall.thickness / 2 + 30;
          const px = cx + ws.normal.x * s * inset;
          const py = cy + ws.normal.y * s * inset;
          const h = o.sill + o.height * 0.55;
          light.position.set(px / 1000, h / 1000, py / 1000);
          light.target.position.set((px + ws.normal.x * s * 1000) / 1000, (h - 250) / 1000, (py + ws.normal.y * s * 1000) / 1000);
          light.castShadow = shadowsLeft-- > 0;
          light.shadow.mapSize.set(512, 512);
          light.shadow.radius = 8;
          light.shadow.bias = -0.001;
          g.add(light, light.target);
        }
      }
      this.windowLights = g;
      this.scene.add(g);
    }
    const ev = env.exposureMode === 'auto' ? autoEv100(lux) : env.ev100;
    this.realtimeEv = ev;
    this.applyEv(this.accurateOn && env.exposureMode === 'auto' && this.accurateEv !== null ? this.accurateEv : ev);
    this.renderer.toneMapping = env.toneMapping === 'agx' ? THREE.AgXToneMapping : env.toneMapping === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    this.needsRender = true;
  }

  getBuilding() {
    return this.building;
  }

  /** Return the surface under a client-space point. */
  pick(clientX: number, clientY: number): { info: SurfaceInfo; point: THREE.Vector3; object: THREE.Object3D } | null {
    if (!this.building) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = [this.building.group];
    if (this.lights) targets.push(this.lights);
    const hits = ray.intersectObjects(targets, true);
    for (const h of hits) {
      if ((h.object as any).material?.userData?.isGlass) continue;
      const lightId = h.object.userData.lightId;
      if (lightId) return { info: { key: `light:${lightId}`, kind: 'object', id: lightId, label: 'Light' }, point: h.point, object: h.object };
      const info = h.object.userData.surface as SurfaceInfo | undefined;
      if (info) return { info, point: h.point, object: h.object };
    }
    return null;
  }

  /** Outline (amber) every mesh whose surface info matches; null clears. Survives scene rebuilds. */
  setChangeMarks(match: ((info: SurfaceInfo) => boolean) | null) {
    this.changeMatch = match;
    this.applyChangeMarks();
  }

  private applyChangeMarks() {
    if (this.changeMarks) {
      this.scene.remove(this.changeMarks);
      this.changeMarks.traverse((o) => { if ((o as THREE.Mesh).isMesh || (o as THREE.LineSegments).isLineSegments) (o as THREE.Mesh).geometry.dispose(); });
      this.changeMarks = null;
    }
    if (this.changeMatch && this.building) {
      const g = new THREE.Group();
      g.name = 'history-changes';
      const seen = new Set<string>();
      this.building.group.updateMatrixWorld(true);
      this.building.group.traverse((o) => {
        const info = o.userData.surface as SurfaceInfo | undefined;
        if (!info || !(o as THREE.Mesh).isMesh || !this.changeMatch!(info)) return;
        // One outline per item part (a wall face, a built-in slot), not per sub-mesh.
        const k = `${info.key}:${o.id}`;
        if (seen.has(k)) return;
        seen.add(k);
        // A see-through amber volume (lines alone are 1 px and vanish at a distance) plus its edges.
        const bb = new THREE.Box3().setFromObject(o);
        if (bb.isEmpty()) return;
        const sz = bb.getSize(new THREE.Vector3()).addScalar(0.02);
        const fill = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), changeFillMat());
        bb.getCenter(fill.position);
        fill.renderOrder = 10;
        g.add(fill);
        const edges = new THREE.BoxHelper(o, 0xffb020);
        (edges.material as THREE.LineBasicMaterial).toneMapped = false;
        g.add(edges);
      });
      this.changeMarks = g;
      this.scene.add(g);
    }
    this.needsRender = true;
  }

  highlight(object: THREE.Object3D | null) {
    if (this.selectionHelper) {
      this.scene.remove(this.selectionHelper);
      this.selectionHelper.dispose();
      this.selectionHelper = null;
    }
    if (object) {
      this.selectionHelper = new THREE.BoxHelper(object, 0x3b82f6);
      this.scene.add(this.selectionHelper);
    }
    this.needsRender = true;
  }

  invalidate() {
    this.needsRender = true;
  }

  private tick() {
    if (this.disposed) return;
    this.timer.update();
    const dt = Math.min(0.1, this.timer.getDelta());
    let moved = this.controls.update(dt);
    if (this.nav === 'walk') moved = this.walk(dt) || moved;
    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime > 0.5) {
      this.stats.fps = this.frames / this.fpsTime;
      this.frames = 0;
      this.fpsTime = 0;
      this.onStats?.({ ...this.stats });
    }
    if (this.accurateOn && this.accurate && this.stats.accurate?.stage !== 'unsupported') {
      if (moved) this.accurate.cameraMoved();
      if (this.accurate.renderSample()) {
        this.needsRender = false;
        return;
      }
    }
    if (moved || this.needsRender) {
      this.needsRender = false;
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** Windows in an exterior wall that face exactly one room (those get a skylight). */
  private countExteriorWindows(roomOutlines: Map<string, { centre: Vec2[] }>): number {
    if (!this.building) return 0;
    const polys = [...roomOutlines.entries()].map(([id, o]) => ({ id, poly: o.centre }));
    let n = 0;
    for (const ws of this.building.solved.values()) {
      for (const o of ws.openings) {
        if (o.kind !== 'window') continue;
        if (!!roomOnSide(ws, 'L', polys) !== !!roomOnSide(ws, 'R', polys)) n++;
      }
    }
    return n;
  }

  private walk(dt: number): boolean {
    const k = this.keys;
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.0 : 1.4) * dt;
    let f = 0;
    let s = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
    if (!f && !s) return false;
    const t = new THREE.Vector3();
    this.controls.getTarget(t);
    const p = this.camera.position.clone();
    const fwd = t.clone().sub(p).setY(0).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const step = fwd.multiplyScalar(f * speed).add(right.multiplyScalar(s * speed));
    // No collision: walk straight through walls to get from room to room quickly.
    this.controls.setLookAt(p.x + step.x, this.eyeHeight, p.z + step.z, t.x + step.x, t.y, t.z + step.z, false);
    return true;
  }

  dispose() {
    this.disposed = true;
    this.ro.disconnect();
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    this.controls.dispose();
    this.accurate?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
