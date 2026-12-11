// Accurate (path-traced) rendering: physically based light transport with real bounce light,
// colour bleeding, soft shadows and glossy reflections. Uses three-gpu-pathtracer on WebGPU.
import * as THREE from 'three/webgpu';
import { OIDNDenoiser, WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { initUNetFromURL } from 'oidn-webgpu';
import { GradientEquirectTexture } from 'three-gpu-pathtracer';
import type { Project } from '../model/types';
import { buildScene } from '../geometry/build3d';
import { buildLights, sunState, whiteBalanceK } from './lighting';
import { SG } from '../model/presets';
import { ceilingHeightAt, stripLights } from '../geometry/custom3d';

export interface AccurateStatus {
  stage: 'idle' | 'building' | 'compiling' | 'rendering' | 'denoising' | 'complete' | 'unsupported' | 'error';
  samples: number;
  message?: string;
}

export type AccurateQuality = 'draft' | 'good' | 'best';
export const QUALITY_SAMPLES: Record<AccurateQuality, number> = { draft: 64, good: 256, best: 1024 };

/** Sample counts at which the image is metered for auto exposure. */
const METER_AT = [6, 48, 200];

export class AccurateRenderer {
  private meterTarget = new THREE.RenderTarget(96, 64, { type: THREE.FloatType, depthBuffer: false });
  private metered = 0;
  private metering = false;
  private denoiser: OIDNDenoiser | null = null;
  /** Called with a camera EV100 measured from the rendered (linear, physical) image. */
  onMeter?: (ev100: number) => void;
  private pt: WebGPUPathTracer;
  private scene = new THREE.Scene();
  private env = new GradientEquirectTexture(256);
  private ceilings: THREE.Mesh[] = [];
  private building: THREE.Group | null = null;
  private lights: THREE.Group | null = null;
  private sun = new THREE.DirectionalLight(0xffffff, 0);
  private ready = false;
  private pendingProject: Project | null = null;
  private building$: Promise<void> | null = null;
  private maxCeiling = SG.ceilingHeight / 1000;
  private cameraAbove = false;
  status: AccurateStatus = { stage: 'idle', samples: 0 };
  onStatus?: (s: AccurateStatus) => void;

  constructor(private renderer: THREE.WebGPURenderer, private getCamera: () => THREE.Camera) {
    this.pt = new WebGPUPathTracer(renderer);
    this.pt.maxBounces = 12;
    // Camera rays that miss the home are transparent (the page shows through, like the realtime
    // view); rays that leave through glass still see the sky. 0 = TRANSMISSIVE_BACKGROUND_ENVIRONMENT.
    (this.pt as any).transmissiveBackground = 0;
    this.pt.filterGlossyFactor = 0.5;
    this.pt.clampIndirect = 20;
    this.pt.minSamples = 1;
    this.pt.renderDelay = 60;
    this.pt.fadeDuration = 200;
    this.setQuality('good');
    try {
      this.denoiser = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: './oidn/rt_hdr_alb_nrm.tza' });
      this.pt.setDenoiser(this.denoiser);
      this.denoiser.addEventListener('error', (e: any) => {
        console.warn('Denoiser unavailable', e.error);
        this.pt.setDenoiser(null);
        this.denoiser = null;
      });
    } catch (e) {
      console.warn('Denoiser unavailable', e);
    }
    this.pt.addEventListener('progress', (e: any) => {
      const samples = e.samples?.avg ?? this.status.samples;
      this.setStatus({ stage: e.stage, samples });
      const next = METER_AT[this.metered];
      if (next !== undefined && samples >= next) this.meter();
    });
    this.pt.addEventListener('complete', () => this.setStatus({ stage: 'complete', samples: this.status.samples }));
    this.scene.add(this.sun, this.sun.target);
    this.env.mapping = THREE.EquirectangularReflectionMapping;
  }

  private setStatus(s: AccurateStatus) {
    this.status = s;
    this.onStatus?.(s);
  }

  setQuality(q: AccurateQuality) {
    this.pt.maxSamples = QUALITY_SAMPLES[q];
    this.restart();
  }

  private restart() {
    this.metered = 0;
    if (this.ready) this.pt.reset();
  }

  /**
   * Auto exposure from the path-traced image itself: log-average luminance of the view, in cd/m²,
   * converted to EV100 with the same reflected-light calibration (K = 12.5) and −1 EV bias as the
   * real-time estimate. This is what a camera's matrix meter would do in the same room.
   */
  private async meter() {
    if (this.metering || !this.onMeter) return;
    this.metering = true;
    this.metered++;
    try {
      this.pt.renderTo(this.meterTarget, { output: 'accumulated', resize: false });
      const px = (await this.renderer.readRenderTargetPixelsAsync(this.meterTarget, 0, 0, 96, 64)) as Float32Array;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 0.5) continue; // empty space around the model is not part of the scene
        const L = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        if (!Number.isFinite(L)) continue;
        sum += Math.log(Math.max(1e-3, L));
        n++;
      }
      if (n > 0) {
        const Lavg = Math.exp(sum / n);
        this.onMeter(Math.log2((Math.max(0.5, Lavg) * 100) / 12.5) - 1.0);
      }
    } catch (e) {
      console.warn('Metering failed', e);
    } finally {
      this.metering = false;
    }
  }

  /** Rebuild the traced scene from the project (geometry, materials, lights, daylight). */
  setProject(project: Project, levelId: string) {
    this.pendingProject = project;
    if (this.building$) return;
    this.building$ = (async () => {
      while (this.pendingProject) {
        const p = this.pendingProject;
        this.pendingProject = null;
        await this.build(p, levelId);
      }
      this.building$ = null;
    })().catch((e) => {
      this.building$ = null;
      this.setStatus({ stage: 'error', samples: 0, message: String(e) });
    });
  }

  private async build(project: Project, levelId: string) {
    this.setStatus({ stage: 'building', samples: 0 });
    if (this.building) this.scene.remove(this.building);
    if (this.lights) this.scene.remove(this.lights);
    // The real, closed home: full-height walls and ceilings.
    const built = buildScene(project, { levelId, hideCeilings: false });
    this.building = built.group;
    this.ceilings = [];
    let maxCeil = 0;
    built.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshPhysicalMaterial;
      if (mat?.userData?.isGlass) {
        // Physically based glazing: thin transmissive glass with the specified transmittance.
        // Tint keeps its hue at the specified luminous transmittance; frosted glass scatters.
        const t = (mat.userData.transmittance as number | undefined) ?? 0.7;
        const tint = new THREE.Color((mat.userData.tint as string | undefined) ?? '#ffffff');
        const lum = 0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b || 1;
        const haze = (mat.userData.haze as number | undefined) ?? 0;
        const g = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color().setRGB((tint.r / lum) * t, (tint.g / lum) * t, (tint.b / lum) * t, THREE.LinearSRGBColorSpace),
          transmission: 1, roughness: haze > 0 ? 0.45 : 0.0,
          ior: 1.52, thickness: 0.006, metalness: 0, side: THREE.DoubleSide,
        });
        m.material = g;
      }
      const info = m.userData.surface;
      if (info?.kind === 'ceiling') {
        this.ceilings.push(m);
        m.geometry.computeBoundingBox();
        maxCeil = Math.max(maxCeil, m.geometry.boundingBox!.max.y);
      }
      if (info?.kind === 'top') m.visible = false;
    });
    this.maxCeiling = maxCeil || SG.ceilingHeight / 1000;
    this.scene.add(built.group);

    const wbK = whiteBalanceK(project, levelId);
    const strips = stripLights(project, levelId, built.roomOutlines, built.solved);
    const lights = buildLights(project, levelId, (l) => ceilingHeightAt(project, built.roomOutlines, l.position) ?? SG.ceilingHeight, 0, wbK, strips);
    // Physical source sizes give correct soft shadows; the emissive discs would double count.
    lights.group.traverse((o) => {
      const any = o as any;
      if (any.isSpotLight || any.isPointLight) {
        const holder = o.parent;
        const id = holder?.userData.lightId as string | undefined;
        const l = id ? project.lights[id] : undefined;
        any.radius = Math.max(0.01, ((l?.size ?? 80) / 1000) / 2);
        any.visibleToCameraRays = true;
        any.castShadow = true;
      }
      const m = o as THREE.Mesh;
      if (m.isMesh) m.visible = false;
    });
    this.lights = lights.group;
    this.scene.add(lights.group);

    // Daylight: sun + sky environment (radiance in cd/m², same units as the fixtures).
    const d = project.environment.daylight;
    const sun = d.enabled ? sunState(d, wbK) : null;
    const box = new THREE.Box3().setFromObject(built.group);
    const centre = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    if (sun && sun.direct > 0) {
      this.sun.visible = true;
      this.sun.intensity = sun.direct;
      this.sun.color.setRGB(...sun.sunColor, THREE.LinearSRGBColorSpace);
      this.sun.position.copy(centre).addScaledVector(sun.dir, 50);
      this.sun.target.position.copy(centre);
    } else {
      this.sun.visible = false;
      this.sun.intensity = 0;
    }
    const skyL = sun ? sun.diffuse / Math.PI : 0.3; // uniform-sky luminance
    const groundL = sun ? (0.15 * (sun.diffuse + sun.direct * Math.max(0, sun.dir.y))) / Math.PI : 0.05;
    const sky = new THREE.Color(sun ? sun.skyHex : '#0c1222');
    // Keep the sky's hue but set its luminance physically.
    const lum = 0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b || 1;
    this.env.topColor.setRGB((sky.r / lum) * skyL, (sky.g / lum) * skyL, (sky.b / lum) * skyL, THREE.LinearSRGBColorSpace);
    this.env.bottomColor.setRGB(groundL, groundL * 0.95, groundL * 0.85, THREE.LinearSRGBColorSpace);
    this.env.exponent = 0.6;
    this.env.update();
    this.scene.environment = this.env;
    this.scene.background = null; // renderer clear colour/alpha → transparent around the model
    this.scene.environmentIntensity = 1;
    this.scene.backgroundIntensity = 1;

    this.updateCeilingSides(true);
    this.setStatus({ stage: 'compiling', samples: 0 });
    await this.pt.setScene(this.scene, this.getCamera());
    this.ready = true;
    this.metered = 0;
  }

  /**
   * Inside the home, ceilings are solid both ways. Viewed from above, ceilings are seen through
   * from their back so you can look into the rooms (light inside still bounces off their faces).
   */
  private updateCeilingSides(force = false) {
    const cam = this.getCamera();
    const above = cam.position.y > this.maxCeiling + 0.05;
    if (!force && above === this.cameraAbove) return false;
    this.cameraAbove = above;
    for (const c of this.ceilings) {
      const mat = (c.material as THREE.Material).clone();
      mat.side = above ? THREE.FrontSide : THREE.DoubleSide;
      c.material = mat;
    }
    return true;
  }

  isCameraAbove() {
    return this.cameraAbove;
  }

  cameraMoved() {
    if (!this.ready) return;
    if (this.updateCeilingSides()) this.pt.updateMaterials();
    this.pt.setCamera(this.getCamera());
    this.pt.updateCamera();
    this.metered = 0;
  }

  resized() {
    this.restart();
  }

  /** Accumulate one round of samples and present. Returns false when nothing could be drawn yet. */
  renderSample(): boolean {
    if (!this.ready) return false;
    this.pt.renderSample();
    return true;
  }

  async sampleCount() {
    if (!this.ready) return 0;
    const c = await this.pt.getSampleCountsAsync();
    return c.avg;
  }

  dispose() {
    this.pt.dispose();
    this.env.dispose();
    this.meterTarget.dispose();
  }
}
