// A light probe for the room the camera is in: a small cube-map picture of the room, taken from its
// middle, that the renderer then uses in three ways.
//  1. Bounce light. Every surface is lit by the probe as its surroundings, so light that left a lamp,
//     hit the walls and came back is in the picture at its real strength and colour. Taking the probe
//     again with the previous one in place adds the next bounce; a few rounds settle.
//  2. Reflections. Polished stone, glass, metal and lacquer mirror the room instead of nothing.
//  3. Metering. The probe is the room's real brightness, so exposure is set from it like a camera's
//     light meter, not from an estimate.
import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { PROBE_FACE, type ProbeScene } from './pipeline';
import type { Metering } from './metering';

export { castGains, exposureFromMetering, withWorkLight, workLightLux, workLightShare, type Metering } from './metering';

const SIZE = PROBE_FACE;

export class RoomProbe {
  readonly target = new THREE.CubeRenderTarget(SIZE, { type: THREE.HalfFloatType });
  private camera = new THREE.CubeCamera(0.05, 300, this.target);
  /** Copies one finished face from the pipeline-shaped target into the cube map. */
  private blit: THREE.QuadMesh | null = null;
  private blitSource: THREE.Texture | null = null;

  get texture() {
    return this.target.texture;
  }

  /**
   * Photograph the scene from `at` (metres). With `via`, each face is drawn into the pipeline's
   * twin target (so the scene pass's shaders are reused) and then copied into the cube map.
   */
  update(renderer: THREE.WebGPURenderer, scene: THREE.Scene, at: THREE.Vector3, via: ProbeScene | null) {
    const cube = this.camera;
    cube.position.copy(at);
    if (cube.coordinateSystem !== renderer.coordinateSystem) {
      cube.coordinateSystem = renderer.coordinateSystem;
      cube.updateCoordinateSystem();
    }
    cube.updateMatrixWorld(true);
    const r = renderer as any;
    const saved = { tm: renderer.toneMapping, cs: renderer.outputColorSpace, rt: renderer.getRenderTarget(), mrt: r.getMRT() };
    renderer.toneMapping = THREE.NoToneMapping;
    try {
      if (!via) {
        cube.update(r, scene);
      } else {
        renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace as THREE.ColorSpace;
        if (!this.blit || this.blitSource !== via.target.textures[0]) {
          (this.blit?.material as THREE.Material | undefined)?.dispose();
          const m = new THREE.NodeMaterial();
          m.fragmentNode = texture(via.target.textures[0]) as any;
          m.depthTest = false;
          m.depthWrite = false;
          this.blit = new THREE.QuadMesh(m);
          this.blitSource = via.target.textures[0];
        }
        for (let face = 0; face < 6; face++) {
          renderer.setRenderTarget(via.target);
          r.setMRT(via.mrt);
          renderer.render(scene, cube.children[face] as THREE.Camera);
          r.setMRT(null);
          renderer.setRenderTarget(this.target, face);
          this.blit.render(renderer as any);
        }
      }
    } finally {
      renderer.toneMapping = saved.tm;
      renderer.outputColorSpace = saved.cs;
      r.setMRT(saved.mrt);
      renderer.setRenderTarget(saved.rt);
    }
    this.target.texture.needsPMREMUpdate = true;
  }

  /** Read the probe back and measure it. Resolves null if the read fails. */
  async meter(renderer: THREE.WebGPURenderer): Promise<Metering | null> {
    try {
      const lum: number[] = [];
      const px3: number[] = [];
      for (let face = 0; face < 6; face++) {
        const px = (await renderer.readRenderTargetPixelsAsync(this.target as any, 0, 0, SIZE, SIZE, 0, face)) as unknown as ArrayLike<number>;
        const half = px instanceof Uint16Array;
        for (let i = 0; i < SIZE * SIZE; i += 3) {
          let r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
          if (half) { r = THREE.DataUtils.fromHalfFloat(r); g = THREE.DataUtils.fromHalfFloat(g); b = THREE.DataUtils.fromHalfFloat(b); }
          const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (Number.isFinite(y)) { lum.push(Math.max(0, y)); px3.push(r, g, b); }
        }
      }
      if (!lum.length) return null;
      const sorted = lum.slice().sort((a, b) => a - b);
      const bright = sorted[Math.floor(sorted.length * 0.85)];
      // A window onto a bright sky, or a patch of sun on the floor, is a hundred times brighter than
      // the room. A photographer exposes for the room and lets those burn out; so does this meter.
      const clip = bright * 4;
      let sum = 0;
      for (const v of sorted) sum += Math.min(v, clip);
      // The cast is read off the lit surfaces only: lamps and glints (far above the walls) and
      // unlit corners would each skew it.
      const lo = sorted[Math.floor(sorted.length * 0.3)];
      const hi = bright * 1.5;
      const cast: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < lum.length; i++) {
        if (lum[i] < lo || lum[i] > hi) continue;
        cast[0] += px3[i * 3]; cast[1] += px3[i * 3 + 1]; cast[2] += px3[i * 3 + 2];
      }
      return { mean: sum / sorted.length, bright, cast };
    } catch {
      return null;
    }
  }

  dispose() {
    (this.blit?.material as THREE.Material | undefined)?.dispose();
    this.target.dispose();
  }
}
