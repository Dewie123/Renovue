// Photometric indoor lights, natural light by time of day, and exposure.
import * as THREE from 'three/webgpu';
import type { Light, Project, Room } from '../model/types';
import { lightRgb, WB_NEUTRAL } from './color';
import { daylightState, type DaylightState } from './daylight';
import type { StripLight } from '../geometry/custom3d';
import type { RoomOutline } from '../geometry/plan';
import { pointInPolygon } from '../geometry/vec';
import { localToPlan } from '../model/builtins';
import { lampLight } from '../model/furniture';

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

/** A lamp among the furniture (table lamp, floor lamp, pendant, wall light, fan light) as a light source. */
export interface LampSource {
  id: string;
  /** The bulb, in three.js metres. */
  pos: [number, number, number];
  lumens: number;
  cct: number;
  /** Where the fitting lets its light go. */
  spread: 'all' | 'down' | 'up';
}

const LAMP_EFFICIENCY = 0.68;
const LAMP_CONE = (72 * Math.PI) / 180;
const lampCandela = (l: LampSource) =>
  (l.lumens * LAMP_EFFICIENCY) / (l.spread === 'all' ? 4 * Math.PI : 2 * Math.PI * (1 - Math.cos(LAMP_CONE)));

/** Which lamps there are and of what sort; while this is unchanged, `adjustLamps` can update them in place. */
export const lampLayout = (lamps: LampSource[]) => lamps.filter((l) => l.lumens > 0).map((l) => `${l.id}:${l.spread}`).join(',');

/**
 * Move, dim or re-colour lamps that are already built (dragging a floor lamp across the room).
 * Returns the change in total light output, lm.
 */
export function adjustLamps(group: THREE.Group, lamps: LampSource[], wbK: number): number {
  const byId = new Map(lamps.map((l) => [l.id, l]));
  let total = 0;
  for (const holder of group.children) {
    const l = byId.get(holder.userData.lampId as string);
    if (!l) continue;
    holder.position.set(...l.pos);
    holder.userData.cct = l.cct;
    const [r, g, b] = lightRgb(l.cct, wbK);
    for (const o of holder.children) {
      const light = o as THREE.Light;
      if (!light.isLight) continue;
      light.intensity = lampCandela(l);
      light.color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    }
    total += l.lumens * LAMP_EFFICIENCY;
  }
  return total;
}

/** Every switched-on lamp on a level. Moving a sofa changes nothing here, so the lights are kept. */
export function lampSources(project: Project, levelId: string, roomOutlines: Map<string, RoomOutline>): LampSource[] {
  const out: LampSource[] = [];
  for (const b of Object.values(project.builtins ?? {})) {
    if (b.levelId !== levelId || b.phase === 'demolish') continue;
    const lamp = lampLight(b);
    if (!lamp) continue;
    const p = localToPlan(b, lamp.x, lamp.z);
    let floor = 0;
    for (const [roomId, o] of roomOutlines) {
      if (pointInPolygon(p, o.inner)) { floor = project.rooms[roomId]?.floorOffset ?? 0; break; }
    }
    const r3 = (v: number) => Math.round(v) * M;
    out.push({ id: b.id, pos: [r3(p.x), r3(floor + b.elevation + lamp.y), r3(p.y)], lumens: lamp.lumens, cct: lamp.cct, spread: lamp.spread });
  }
  return out;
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
  lamps: LampSource[] = [],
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
  for (const l of lamps) {
    if (!(l.lumens > 0)) continue;
    // Lamps cast no shadows of their own: the shadow budget belongs to the ceiling fittings and the
    // sun, and a shade spreads a lamp's light so widely that its shadows are faint anyway. About a
    // third of the bulb's light is lost in the shade.
    const flux = l.lumens * LAMP_EFFICIENCY;
    const holder = new THREE.Group();
    holder.userData.lampId = l.id;
    holder.userData.cct = l.cct;
    holder.position.set(...l.pos);
    const color = new THREE.Color().setRGB(...lightRgb(l.cct, wbK), THREE.LinearSRGBColorSpace);
    if (l.spread === 'all') {
      holder.add(new THREE.PointLight(color, lampCandela(l), 0, 2));
    } else {
      // A dome or an uplighter: a broad soft cone one way.
      const s = new THREE.SpotLight(color, lampCandela(l), 0, LAMP_CONE, 1, 2);
      s.target.position.set(0, l.spread === 'down' ? -1 : 1, 0);
      holder.add(s, s.target);
    }
    group.add(holder);
    total += flux;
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
