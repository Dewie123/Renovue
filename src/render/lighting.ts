// Photometric indoor lights, natural light by time of day, and exposure.
import * as THREE from 'three/webgpu';
import type { Daylight, Light, Project, Room } from '../model/types';
import { balanceHex, lightRgb, WB_NEUTRAL } from './color';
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

// ---- Natural light ---------------------------------------------------------------------------

export const TIME_PRESETS = [
  { label: 'Morning', hour: 9 },
  { label: 'Noon', hour: 12.5 },
  { label: 'Afternoon', hour: 15.5 },
  { label: 'Evening', hour: 18.75 },
  { label: 'Night', hour: 21 },
] as const;

/** Equatorial day: sunrise ~7:00, sunset ~19:10, near-overhead at ~13:05 (Singapore solar noon). */
const SUNRISE = 7.0;
const SUNSET = 19.15;

export function formatHour(h: number) {
  const hh = Math.floor(h) % 24;
  const mm = Math.round((h - Math.floor(h)) * 60);
  const ampm = hh < 12 ? 'am' : 'pm';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm === 60 ? 0 : mm).padStart(2, '0')} ${ampm}`;
}

export interface SunState {
  /** Unit vector towards the sun in three.js space. */
  dir: THREE.Vector3;
  altitudeDeg: number;
  /** Direct sun illuminance on a surface facing the sun, lux. */
  direct: number;
  /** Diffuse sky illuminance on a horizontal surface outdoors, lux. */
  diffuse: number;
  /** Linear RGB colour of the sunlight. */
  sunColor: [number, number, number];
  /** sRGB hex of the sky seen through the windows. */
  skyHex: string;
}

export function sunState(d: Daylight, wbK = WB_NEUTRAL): SunState {
  const t = (d.hour - SUNRISE) / (SUNSET - SUNRISE); // 0 at sunrise, 1 at sunset
  const day = t > 0 && t < 1;
  // Altitude along a near-overhead equatorial arc; azimuth sweeps east -> west (tilted slightly north).
  const altitude = day ? Math.sin(t * Math.PI) * 78 : -10 - 10 * Math.min(1, Math.abs(t < 0 ? t : t - 1) * 6);
  const bearing = 90 + 180 * Math.min(1, Math.max(0, t)) - 15 * Math.sin(Math.max(0, Math.min(1, t)) * Math.PI);
  const b = ((bearing + d.northAngle) * Math.PI) / 180;
  const alt = (altitude * Math.PI) / 180;
  const dir = new THREE.Vector3(Math.sin(b) * Math.cos(alt), Math.sin(alt), -Math.cos(b) * Math.cos(alt)).normalize();
  const s = Math.max(0, Math.sin(alt));
  // Twilight for ~40 min either side of sunrise/sunset.
  const twilight = day ? 1 : Math.max(0, 1 - Math.min(Math.abs(d.hour - SUNRISE), Math.abs(d.hour - SUNSET)) / 0.7);
  const sunny = d.sky === 'sunny';
  const direct = sunny && day ? 100000 * Math.pow(s, 0.65) : 0;
  const diffuse = (sunny ? 16000 * Math.pow(s, 0.5) : 18000 * (0.25 + 0.75 * s)) * (day ? 1 : 0) + 400 * twilight + 2;
  // Low sun is warm (~2500 K at horizon), high sun ~5500 K.
  const cct = 2600 + 2900 * Math.min(1, s * 2.2);
  const sunColor = lightRgb(cct, wbK);
  const skyHexRaw = !day && twilight < 0.05
    ? '#0c1222'
    : !day
      ? '#3a3550'
      : s < 0.25
        ? (sunny ? '#e7b48a' : '#a9aab0')
        : sunny ? '#9cc3ea' : '#c3c7cd';
  const skyHex = balanceHex(skyHexRaw, wbK);
  return { dir, altitudeDeg: altitude, direct, diffuse, sunColor, skyHex };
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
  const sun = activeSun(env);
  // Daylight dominates once outdoor diffuse light is a few thousand lux.
  const dayWeight = sun ? Math.min(1, sun.diffuse / 3000) : 0;
  const lampMired = lm > 0 ? mired / lm : 1e6 / WB_NEUTRAL;
  const srcMired = dayWeight * (1e6 / 6000) + (1 - dayWeight) * lampMired;
  const neutral = 1e6 / WB_NEUTRAL;
  return 1e6 / (neutral + ADAPTATION * (srcMired - neutral));
}

/**
 * Approximate average indoor illuminance (lux) for exposure and the real-time bounce estimate.
 * Integrating-sphere model: E = Φ / (A_total (1 − ρ)), with daylight through glazing added.
 */
/**
 * Daylight (sun, sky, window skylights) is switched off for now: the feature will be redesigned
 * later. The engine code stays; flipping this flag (and restoring the UI) brings it back.
 */
export const DAYLIGHT_FEATURE = false;

/** The sun/sky state to render with, or null when daylight is off (feature flag or project). */
export function activeSun(env: Project['environment'], wbK?: number): SunState | null {
  if (!DAYLIGHT_FEATURE || !env.daylight.enabled) return null;
  return sunState(env.daylight, wbK);
}

export function estimateIndoorLux(project: Project, rooms: Room[], totalLumens: number, roomAreaM2: number, sun: SunState | null) {
  const rho = 0.55;
  const heightM = (rooms[0]?.ceilingHeight ?? 2600) / 1000;
  const floor = Math.max(roomAreaM2, 1);
  const perim = 4 * Math.sqrt(floor);
  const surfaces = 2 * floor + perim * heightM;
  let windowFlux = 0;
  if (sun) {
    for (const o of Object.values(project.openings)) {
      if (o.kind !== 'window') continue;
      const area = (o.width * o.height) / 1e6;
      // Vertical glazing sees about half of the sky; direct sun adds a fraction on average.
      windowFlux += area * o.glassTransmittance * (sun.diffuse * 0.5 + sun.direct * 0.06);
    }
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
  return light;
}
