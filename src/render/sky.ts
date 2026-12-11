// What is outside the home: a sky above the horizon with drifting-looking clouds and a glow around
// the sun, and ground below it, drawn behind the scene. It is what you see through windows and
// around the model, and it is in real units, so by day it is far brighter than the room and at
// night nearly black, as from a real camera. The room probe sees it too: that is how sky light
// comes in through the windows.
import * as THREE from 'three/webgpu';
import { dot, float, max, mix, mx_fractal_noise_float, normalWorldGeometry, pow, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { DaylightState } from './daylight';

export interface Sky {
  node: any;
  /** Take the sky colours, clouds and sun position from the daylight state. */
  set(d: DaylightState): void;
  /** Never let the surroundings fall below this on-screen brightness (the model must not float in black). */
  setFloor(sceneValue: number): void;
  /** Scale the whole backdrop as drawn (1 = real brightness). The probe always reads it at 1. */
  setGain(gain: number): void;
}

export function createSky(): Sky {
  const zenith = uniform(new THREE.Color(0, 0, 0));
  const horizon = uniform(new THREE.Color(0, 0, 0));
  const ground = uniform(new THREE.Color(0, 0, 0));
  const glow = uniform(new THREE.Color(0, 0, 0));
  const cloud = uniform(new THREE.Color(0, 0, 0));
  const sunDir = uniform(new THREE.Vector3(0, 1, 0));
  const cover = uniform(0);
  const floor = uniform(0);
  const gain = uniform(1);
  const dir = normalWorldGeometry.normalize();
  const y = dir.y;
  // Blue deepens quickly above the horizon haze.
  const clear = mix(horizon, zenith, pow(smoothstep(0, 0.7, y), 0.6));
  const nearSun = max(dot(dir, sunDir), 0);
  const lit = clear.add(glow.mul(pow(nearSun, 8).add(pow(nearSun, 96).mul(3))));
  // Clouds: noise on a flat layer overhead, so they bunch up towards the horizon as real ones do.
  const p = dir.xz.div(max(y, 0.04)).mul(0.55);
  const n = mx_fractal_noise_float(vec3(p, 3.7), 4, 2.1, 0.5).mul(0.5).add(0.5);
  const edge = mix(float(0.78), float(0.12), cover);
  const amount = smoothstep(edge, edge.add(0.3), n).mul(smoothstep(0.0, 0.1, y)).mul(mix(float(0.85), float(1), cover));
  // Thick parts of a cloud are darker underneath.
  const shade = mix(float(1), float(0.62), smoothstep(edge.add(0.25), edge.add(0.75), n));
  const sky = mix(lit, cloud.mul(shade), amount);
  const rgb = mix(ground, sky, smoothstep(-0.04, 0.02, y));
  const node = vec4(max(rgb.mul(gain), floor), 1);
  return {
    node,
    set: (d) => {
      zenith.value.setRGB(...d.zenith, THREE.LinearSRGBColorSpace);
      horizon.value.setRGB(...d.horizon, THREE.LinearSRGBColorSpace);
      ground.value.setRGB(...d.ground, THREE.LinearSRGBColorSpace);
      glow.value.setRGB(...d.sunGlow, THREE.LinearSRGBColorSpace);
      cloud.value.setRGB(...d.cloud, THREE.LinearSRGBColorSpace);
      sunDir.value.set(...d.dir);
      cover.value = d.cloudCover;
    },
    setFloor: (v) => { floor.value = v; },
    setGain: (v) => { gain.value = v; },
  };
}
