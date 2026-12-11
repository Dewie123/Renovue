// The live view's post-processing: screen-space bounce light and contact shading (SSGI), temporal
// anti-aliasing (TRAA) and a soft glow around bright sources (bloom), on three.js's RenderPipeline.
//
// What each part is for, in the terms of a room:
//  - SSGI gathers the light that surfaces on screen send to each other, so a lit wall warms the floor
//    next to it, and darkens the places where surfaces meet (corners, under furniture). Without it
//    every unlit surface has the same flat grey, which is the main thing that makes a room look fake.
//  - TRAA removes the stair-stepping on edges and also averages the SSGI noise over frames.
//  - Bloom makes a lamp, a cove strip or a sunlit patch bleed a little into its surroundings, as a
//    camera lens would.
import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, diffuseColor, normalView, velocity, sample, vec4, uniform,
  packNormalToRGB, unpackRGBToNormal, min, step, mix, float, smoothstep, luminance, max,
} from 'three/tsl';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ao as gtao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

/** How much work the live view does per frame. 'low' draws the scene with no screen effects. */
export type QualityTier = 'high' | 'medium' | 'low';

/** How much of its brightness the sky backdrop gives to the glow, against a lamp's 1. */
const BACKDROP_GLOW = 0.1;

/** Pixels along one face of the room probe. */
export const PROBE_FACE = 96;

export interface LivePipeline {
  readonly tier: QualityTier;
  render(): void;
  /** Bloom's threshold is in scene units, so it follows the exposure. `day`: 0 at night, 1 in daylight. */
  setExposure(exposure: number, day?: number): void;
  /** Colour gains applied to the finished picture (automatic white balance). */
  setGains(gains: [number, number, number]): void;
  /** Frames the temporal effects need to settle after the picture changes. */
  readonly settleFrames: number;
  /** Where the room probe draws the scene so that it reuses this pipeline's shaders (see below). */
  readonly probeScene: ProbeScene;
  dispose(): void;
}

/**
 * A small render target laid out exactly like the scene pass's, with the same outputs.
 *
 * Why: a material's shader is compiled once per distinct set of outputs it writes. The effects need
 * the scene drawn with extra outputs (surface colour, normals, motion), which is a different shader
 * from a plain draw. If the room probe drew the scene plainly, every material would be compiled a
 * second time, and on a typical graphics card that froze the view for four to five seconds whenever
 * a 3D view opened. Drawing the probe into a target with the same outputs reuses the shaders.
 */
export interface ProbeScene {
  target: THREE.RenderTarget;
  mrt: unknown | null;
}

/**
 * Build the pipeline for one camera. Every tier goes through it, so the automatic
 * white balance applies to all; 'low' is the scene alone with the renderer's own anti-aliasing.
 */
export function createLivePipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
  tier: QualityTier,
): LivePipeline {
  // The parallel (orthographic) camera gets the scene, the glow and the white balance only: the
  // bounce and contact-shading effects are built for a perspective view. It still draws with the
  // same outputs as the perspective pass, so it reuses that pass's compiled shaders.
  const flat = !(camera as THREE.PerspectiveCamera).isPerspectiveCamera;
  // Which parts run. A diagnostic override (localStorage 'renovue.fx', e.g. {"traa":false}) lets one
  // part be switched off to find what a slow or wrong picture comes from.
  const parts = {
    ao: flat ? 'none' : tier === 'high' ? 'ssgi' : tier === 'medium' ? 'gtao' : 'none',
    traa: !flat && tier !== 'low',
    bloom: tier !== 'low',
  };
  try { Object.assign(parts, JSON.parse(localStorage.getItem('renovue.fx') ?? '{}')); } catch { /* keep the tier's parts */ }
  const needsMrt = parts.ao !== 'none' || parts.traa || (flat && tier !== 'low');

  // With TRAA the scene pass has no MSAA: TRAA does the anti-aliasing and needs single-sample depth.
  const scenePass = pass(scene, camera, (parts.traa ? { samples: 0 } : {}) as any) as any;
  const colour = scenePass.getTextureNode('output');
  let composite: any = colour;
  const disposables: { dispose(): void }[] = [];
  let depth: any = null;
  let vel: any = null;
  let mrtNode: unknown | null = null;
  if (needsMrt) {
    mrtNode = mrt({
      output,
      diffuseColor,
      normal: packNormalToRGB(normalView),
      velocity,
    });
    scenePass.setMRT(mrtNode);
    const diffuse = scenePass.getTextureNode('diffuseColor');
    depth = scenePass.getTextureNode('depth');
    const normalTex = scenePass.getTextureNode('normal');
    vel = scenePass.getTextureNode('velocity');
    // Albedo and packed normals need only 8 bits a channel; the defaults are half-float.
    scenePass.getTexture('diffuseColor').type = THREE.UnsignedByteType;
    scenePass.getTexture('normal').type = THREE.UnsignedByteType;
    const sceneNormal = sample((uv: any) => unpackRGBToNormal(normalTex.sample(uv)));
    if (parts.ao === 'ssgi') {
      const gi = ssgi(colour, depth, sceneNormal, camera as THREE.PerspectiveCamera) as any;
      gi.sliceCount.value = 2;
      gi.stepCount.value = 8;
      gi.radius.value = 6; // metres a bounce is searched over: about one room
      gi.thickness.value = 0.5;
      gi.giIntensity.value = 3; // local colour bleed only: the room probe already carries the room's bounce
      gi.aoIntensity.value = 1.3;
      gi.backfaceLighting.value = 0;
      gi.useTemporalFiltering = parts.traa;
      composite = vec4(colour.rgb.mul(gi.a).add(diffuse.rgb.mul(gi.rgb)), colour.a);
      disposables.push(gi);
    } else if (parts.ao === 'gtao') {
      // Medium: contact shading only, at half resolution. No bounce colour.
      const aoPass = gtao(depth, sceneNormal, camera as THREE.PerspectiveCamera) as any;
      aoPass.resolutionScale = 0.5;
      aoPass.radius.value = 0.6;
      aoPass.useTemporalFiltering = parts.traa;
      const aoTex = aoPass.getTextureNode();
      composite = vec4(colour.rgb.mul(aoTex.r), colour.a);
      disposables.push(aoPass);
    }
  }

  let image: any = composite;
  if (parts.traa) {
    image = traa(composite, depth, vel, camera as THREE.PerspectiveCamera) as any;
    disposables.push(image);
  }

  const threshold = uniform(1);
  // A lamp's face is thousands of times brighter than the room. Fed to the bloom as is, it would
  // flood the picture, so the bloom sees it capped at a few times white.
  const cap = uniform(1);
  let lit: any = image.rgb;
  if (parts.bloom) {
    // By day the sky outside is as far above white as a lamp is, but it fills whole windows (and,
    // seen from outside, the whole picture): at a lamp's strength its glow would fog the room. The
    // backdrop (nothing drawn there: depth at the far plane) glows at a fraction of that.
    const far = step(0.9999999, (depth ?? scenePass.getTextureNode('depth')).r);
    // Only what is brighter than white glows (the threshold is applied here, not in the bloom, so
    // that the backdrop can be turned down after it).
    const bright = smoothstep(threshold, threshold.mul(1.05), luminance(image.rgb));
    // Capped by scaling the colour, not channel by channel: clipping red and green before blue
    // turns the glow of a warm sun patch a sickly yellow-green.
    const peak = max(max(image.r, image.g), max(image.b, 1e-6));
    const source = (image.rgb.mul(min(float(1), cap.div(peak))) as any).mul(bright).mul(mix(float(1), float(BACKDROP_GLOW), far));
    const glow = bloom(vec4(source, 1 as any), 0.3, 0.6, 0) as any;
    disposables.push(glow);
    lit = image.rgb.add(glow.rgb);
  }

  // The probe's twin of the scene pass's target: same formats, same outputs, same sample count.
  const src = scenePass.renderTarget as THREE.RenderTarget;
  const probeTarget = new THREE.RenderTarget(PROBE_FACE, PROBE_FACE, { type: THREE.HalfFloatType, samples: parts.traa ? 0 : (renderer as any).samples ?? 0 });
  probeTarget.texture.name = 'output';
  const probeDepth = new THREE.DepthTexture(PROBE_FACE, PROBE_FACE);
  (probeDepth as any).isRenderTargetTexture = true;
  probeDepth.name = 'depth';
  probeTarget.depthTexture = probeDepth;
  for (const t of src.textures.slice(1)) {
    const c = probeTarget.texture.clone();
    c.name = t.name;
    c.type = t.type;
    probeTarget.textures.push(c);
  }
  const probeScene: ProbeScene = { target: probeTarget, mrt: mrtNode };

  const gains = uniform(new THREE.Vector3(1, 1, 1));
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = vec4(lit.mul(gains), image.a) as any;

  return {
    tier,
    settleFrames: !parts.traa ? 0 : tier === 'high' ? 40 : 16,
    probeScene,
    render: () => pipeline.render(),
    setExposure: (exposure: number, day = 0) => {
      // Only what would be clipped to white on screen (well above 1 after exposure) glows.
      threshold.value = 1.6 / Math.max(1e-9, exposure);
      // By day the things above white are large (sunlit floor, bright curtains), not small lamps:
      // they glow less, or the room fills with haze.
      cap.value = (5 - 2.8 * day) / Math.max(1e-9, exposure);
    },
    setGains: (g) => { gains.value.set(g[0], g[1], g[2]); },
    dispose: () => {
      for (const d of disposables) d.dispose();
      probeTarget.dispose();
      scenePass.dispose();
      pipeline.dispose();
    },
  };
}
