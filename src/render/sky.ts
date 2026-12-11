// What is outside the home: a simple sky above the horizon and ground below it, drawn behind the
// scene. It is what you see through windows and around the model, and it is in real units, so by
// day it is far brighter than the room and at night nearly black, as from a real camera.
import * as THREE from 'three/webgpu';
import { mix, normalWorldGeometry, smoothstep, uniform, vec4, max } from 'three/tsl';

export interface Sky {
  node: any;
  /** Zenith and horizon colours (linear), already multiplied by their luminance. */
  set(zenith: THREE.Color, horizon: THREE.Color, ground: THREE.Color): void;
  /** Never let the surroundings fall below this on-screen brightness (the model must not float in black). */
  setFloor(sceneValue: number): void;
}

export function createSky(): Sky {
  const zenith = uniform(new THREE.Color(0, 0, 0));
  const horizon = uniform(new THREE.Color(0, 0, 0));
  const ground = uniform(new THREE.Color(0, 0, 0));
  const floor = uniform(0);
  const y = normalWorldGeometry.y;
  const up = mix(horizon, zenith, smoothstep(0, 0.55, y));
  const rgb = mix(ground, up, smoothstep(-0.04, 0.02, y));
  const node = vec4(max(rgb, floor), 1);
  return {
    node,
    set: (z, h, g) => { zenith.value.copy(z); horizon.value.copy(h); ground.value.copy(g); },
    setFloor: (v) => { floor.value = v; },
  };
}
