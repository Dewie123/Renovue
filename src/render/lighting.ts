// Photometric indoor lights, natural light by time of day, and exposure.
import * as THREE from 'three/webgpu';
import type { Light, Project, Room } from '../model/types';
import { lightRgb, WB_NEUTRAL } from './color';
import { daylightState, type DaylightState } from './daylight';
import type { StripLight } from '../geometry/custom3d';

const M = 0.001;

/**
 * Things on this layer are drawn in the view but left out of the room probe: the glowing faces of
 * light fittings (their light is already in the scene as a real light; the probe counting the glow
 * as well would light the room twice) and editing overlays such as the selection box.
 */
export const LAYER_VIEW_ONLY = 1;

/** Luminous intensity (cd) of a source emitting `lumens` uniformly into a cone of full angle `beamDeg`. */
export function candelaFromLumens(lumens: number, beamDeg: number): number {
  const half = Math.min(179.9, beamDeg) * 0.5 * (Math.PI / 180);
  const solid = 2 * Math.PI * (1 - Math.cos(half));
  return lumens / Math.max(solid, 1e-4);
}

export interface LightBuildResult {
  group: THREE.Group;
  /** Total luminous flux switched on, lm (for the approximate bounce estimate). */
  totalLumens: number;
}

/**
 * Re-colour built lights for a new white balance, in place. The lights themselves are kept:
 * replacing them makes three.js work out every material's lighting again (about half a second),
 * which is too slow for dragging the time of day.
 */
export function retintLights(group: THREE.Group, wbK: number) {
  for (const holder of group.children) {
    const cct = holder.userData.cct as number | undefined;
    if (!cct) continue;
    const [r, g, b] = lightRgb(cct, wbK);
    holder.traverse((o) => {
      if ((o as THREE.Light).isLight) (o as THREE.Light).color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.emissive && m.emissiveIntensity > 0) m.emissive.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    });
  }
}

export function buildLights(
  project: Project, levelId: string, ceilingOf: (l: Light) => number, maxShadows = 10, wbK = WB_NEUTRAL, strips: StripLight[] = [],
): LightBuildResult {
  const group = new THREE.Group();
  group.name = 'lights';
  let total = 0;
  let shadows = 0;
  for (const l of Object.values(project.lights)) {
    if (l.levelId !== levelId) continue;
    const ceiling = ceilingOf(l);
    const h = (l.elevation ?? ceiling - 15) * M;
    const color = new THREE.Color().setRGB(...lightRgb(l.cct, wbK), THREE.LinearSRGBColorSpace);
    const flux = l.on ? l.lumens * l.dimmer : 0;
    total += flux;
    const holder = new THREE.Group();
    holder.userData.lightId = l.id;
    holder.userData.cct = l.cct;
    holder.position.set(l.position.x * M, h, l.position.y * M);
    // Visible fitting (emissive disc) so the source shows in renders.
    const r = Math.max(0.02, (l.size * M) / 2);
    // The lit face at its real luminance, L = flux / (pi * area), so it reads as a light source
    // (it is far brighter than the wall it sits in) and blooms a little; off, it is a plain disc.
    const emissiveStrength = flux > 0 ? Math.min(60000, flux / (Math.PI * Math.PI * r * r)) : 0;
    const fitting = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 0.01, 24),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: emissiveStrength, roughness: 0.4 }),
    );
    fitting.position.y = l.kind === 'pendant' ? 0 : 0.008;
    fitting.userData.lightId = l.id;
    fitting.layers.set(LAYER_VIEW_ONLY);
    holder.add(fitting);
    if (flux > 0) {
      if (l.kind === 'downlight' || l.kind === 'spot' || l.kind === 'track') {
        const cd = candelaFromLumens(flux, l.beamAngle * 1.25);
        const s = new THREE.SpotLight(color, cd, 0, Math.min(Math.PI / 2 - 0.01, ((l.beamAngle * 1.25) / 2) * (Math.PI / 180)), 0.6, 2);
        s.position.set(0, -0.01, 0);
        s.target.position.set(0, -1, 0);
        holder.add(s, s.target);
        if (shadows < maxShadows) {
          s.castShadow = true;
          // A sharper map with a tighter blur: a wide blur on a coarse map shows as grain on the walls.
          s.shadow.mapSize.set(1024, 1024);
          s.shadow.bias = -0.0005;
          s.shadow.radius = 1.5;
          shadows++;
        }
      } else {
        // Ceiling-mounted diffusers emit into the lower hemisphere; lamps and pendants all round.
        const lowerOnly = l.kind === 'ceiling' || l.kind === 'wall';
        const cd = flux / (lowerOnly ? 2 * Math.PI : 4 * Math.PI);
        const p = new THREE.PointLight(color, cd, 0, 2);
        p.position.set(0, l.kind === 'ceiling' ? -0.05 : 0, 0);
        if (shadows < maxShadows) {
          p.castShadow = true;
          p.shadow.mapSize.set(512, 512);
          p.shadow.bias = -0.001;
          shadows++;
        }
        holder.add(p);
      }
    }
    group.add(holder);
  }
  for (const s of strips) {
    if (s.lumens <= 0) continue;
    group.add(stripLight(s, wbK));
    total += s.lumens;
  }
  return { group, totalLumens: total };
}

/** Degree of chromatic adaptation (0 = none, camera at D65; 1 = full, everything neutral). */
const ADAPTATION = 0.85;

/**
 * The white point the view is balanced to. 'auto' models partial chromatic adaptation of the eye
 * to the dominant illuminant (in mired space): daylight when meaningful daylight is coming in,
 * otherwise the lumen-weighted colour temperature of the fixtures that are on.
 */
export function whiteBalanceK(project: Project, levelId: string): number {
  const env = project.environment;
  if (env.whiteBalance !== 'auto') return env.whiteBalance;
  let lm = 0;
  let mired = 0;
  for (const l of Object.values(project.lights)) {
    if (l.levelId !== levelId || !l.on) continue;
    const f = l.lumens * l.dimmer;
    lm += f;
    mired += f * (1e6 / l.cct);
  }
  const sun = daylightState(project.daylight);
  // Daylight dominates once outdoor diffuse light is a few thousand lux.
  const dayWeight = Math.min(1, sun.diffuse / 3000);
  const lampMired = lm > 0 ? mired / lm : 1e6 / WB_NEUTRAL;
  const srcMired = dayWeight * (1e6 / 6000) + (1 - dayWeight) * lampMired;
  const neutral = 1e6 / WB_NEUTRAL;
  return 1e6 / (neutral + ADAPTATION * (srcMired - neutral));
}

/**
 * Approximate average indoor illuminance (lux) for exposure and the real-time bounce estimate.
 * Integrating-sphere model: E = Φ / (A_total (1 − ρ)), with daylight through glazing added.
 */
export function estimateIndoorLux(project: Project, rooms: Room[], totalLumens: number, roomAreaM2: number, sun: DaylightState) {
  const rho = 0.55;
  const heightM = (rooms[0]?.ceilingHeight ?? 2600) / 1000;
  const floor = Math.max(roomAreaM2, 1);
  const perim = 4 * Math.sqrt(floor);
  const surfaces = 2 * floor + perim * heightM;
  let windowFlux = 0;
  for (const o of Object.values(project.openings)) {
    if (o.kind !== 'window') continue;
    const area = (o.width * o.height) / 1e6;
    // Vertical glazing sees about half of the sky; direct sun adds a fraction on average.
    windowFlux += area * o.glassTransmittance * (sun.diffuse * 0.5 + sun.direct * 0.06);
  }
  return (totalLumens + windowFlux) / (surfaces * (1 - rho));
}

/** EV100 that renders an average-luminance scene like a camera metering for mid grey, plus +1 EV for "eye" brightness. */
export function autoEv100(avgLux: number) {
  const L = Math.max(0.5, (avgLux * 0.55) / Math.PI); // cd/m2 of an average surface
  return Math.log2((L * 100) / 12.5) - 1.0;
}

/** three.js exposure multiplier from EV100 (saturation-based sensitivity). */
export function exposureFromEv(ev100: number) {
  return 1 / (1.2 * Math.pow(2, ev100));
}

/** Strip height used for LED tape light sources, m. */
const STRIP_H = 0.03;

/**
 * A linear LED strip (cove or backlit feature) as a one-sided rectangular area light: local X
 * along the strip, emitting along `facing`. Luminance L = flux / (pi * area) (Lambertian).
 */
function stripLight(s: StripLight, wbK: number): THREE.RectAreaLight {
  const a = new THREE.Vector3(...s.a);
  const b = new THREE.Vector3(...s.b);
  const len = Math.max(0.01, a.distanceTo(b));
  const light = new THREE.RectAreaLight(0xffffff, s.lumens / (Math.PI * len * STRIP_H), len, STRIP_H);
  light.color.setRGB(...lightRgb(s.cct, wbK), THREE.LinearSRGBColorSpace);
  const z = new THREE.Vector3(...s.facing).normalize().negate(); // lights emit along -Z
  const x = b.clone().sub(a).normalize();
  x.addScaledVector(z, -x.dot(z)).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  light.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  light.position.copy(a).add(b).multiplyScalar(0.5);
  light.name = `strip:${s.id}`;
  light.userData.cct = s.cct;
  return light;
}
