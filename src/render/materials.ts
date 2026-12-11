// Builds three.js materials from model materials. UVs are in metres, so a texture repeat equals
// 1000 / (real period in mm). Cached by a content hash so edits rebuild only what changed.
import * as THREE from 'three/webgpu';
import type { Material } from '../model/types';
import { albedoLinear } from './color';
import { loadImage, renderPattern } from './patterns';
import { proceduralTile, reliefMaps, surfaceKind, swatchSizeMm, type SurfaceKind } from './procedural';

/** Fine relief from colour (wood pores, weave, stone pits), per surface kind. */
const DETAIL: Record<SurfaceKind, number> = { wood: 0.35, marble: 0.03, terrazzo: 0.08, mottle: 0.25, stone: 0.4, weave: 1.6, grasscloth: 1.2, none: 0 };

/** Run heavy texture generation after the current frame so scene rebuilds stay responsive. */
function later(fn: () => void) {
  setTimeout(fn, 0);
}

const cache = new Map<string, { key: string; mat: THREE.MeshPhysicalMaterial }>();

function contentKey(m: Material) {
  return JSON.stringify([
    m.color, m.lrv, m.roughness, m.metalness, m.clearcoat, m.map?.length, m.map?.slice(-64), m.sizeW, m.sizeH,
    m.pattern, m.groutWidth, m.groutColor, m.variation, m.rotation, m.normalMap?.slice(-64), m.category,
  ]);
}

export function getMaterial(m: Material | undefined, onTextureReady?: () => void): THREE.MeshPhysicalMaterial {
  if (!m) return fallback();
  const key = contentKey(m);
  const hit = cache.get(m.id);
  if (hit && hit.key === key) return hit.mat;
  hit?.mat.map?.dispose();
  hit?.mat.dispose();
  const mat = buildMaterial(m, onTextureReady);
  cache.set(m.id, { key, mat });
  return mat;
}

let fb: THREE.MeshPhysicalMaterial | null = null;
function fallback() {
  if (!fb) fb = new THREE.MeshPhysicalMaterial({ color: 0xcccccc, roughness: 0.9 });
  return fb;
}

function buildMaterial(m: Material, onTextureReady?: () => void): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: m.roughness,
    metalness: m.metalness,
    clearcoat: m.clearcoat,
    clearcoatRoughness: 0.05,
    side: m.category === 'fabric' ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.name = m.name;
  // Both faces of a wall or panel stop the sun. Left to the default (back faces only), sunlight
  // creeps in as a bright line where an outside wall meets the floor.
  mat.shadowSide = THREE.DoubleSide;
  if (m.openness > 0) {
    // Light-transmitting fabric (sheers, screens): seen-through in proportion to its openness.
    mat.transparent = true;
    mat.opacity = 1 - m.openness * 0.85;
    mat.depthWrite = false;
    mat.userData.openness = m.openness;
  }
  const usesPattern = m.pattern !== 'none';
  if (m.category === 'glass') {
    mat.transparent = true;
    mat.depthWrite = false;
    mat.opacity = 0.2;
    mat.userData.isGlass = true;
    mat.color.setRGB(1, 1, 1, THREE.LinearSRGBColorSpace);
    return mat;
  }
  const kind = surfaceKind(m);
  const tex = (c: HTMLCanvasElement, periodW: number, periodH: number, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    t.repeat.set(1000 / periodW, 1000 / periodH);
    t.rotation = (m.rotation * Math.PI) / 180;
    t.needsUpdate = true;
    return t;
  };
  /** Normal map (recessed grout + fine relief) and roughness map (matte grout, glossy faces). */
  const applyRelief = (mask: HTMLCanvasElement, color: HTMLCanvasElement, periodW: number, periodH: number, grout: boolean) => {
    const detail = m.map ? 0.25 : DETAIL[kind];
    if (!grout && detail === 0) return;
    const { normal, rough } = reliefMaps(mask, color, {
      strength: grout ? 1.6 : 1.2, detail, faceRoughness: m.roughness, groutRoughness: grout ? 0.92 : m.roughness,
    });
    mat.normalMap?.dispose();
    mat.normalMap = tex(normal, periodW, periodH, false);
    mat.normalScale.set(1, 1);
    if (grout) {
      mat.roughnessMap?.dispose();
      mat.roughnessMap = tex(rough, periodW, periodH, false);
      mat.roughness = 1;
    }
    mat.needsUpdate = true;
  };
  if (!usesPattern && !m.map) {
    const [r, g, b] = albedoLinear(m.color, m.lrv);
    mat.color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    if (kind !== 'none') {
      // Seamless procedural swatch (e.g. marble slab, microcement, linen weave).
      later(() => {
        const S = swatchSizeMm(kind);
        const ppm = Math.min(kind === 'weave' ? 12 : 1, 1024 / S);
        const c = proceduralTile(kind, m, S * ppm, S * ppm, ppm, 4242);
        const white = document.createElement('canvas');
        white.width = c.width;
        white.height = c.height;
        const wc = white.getContext('2d')!;
        wc.fillStyle = '#fff';
        wc.fillRect(0, 0, c.width, c.height);
        mat.map?.dispose();
        mat.map = tex(c, S, S, true);
        mat.color.setRGB(0.95, 0.95, 0.95, THREE.LinearSRGBColorSpace);
        applyRelief(white, c, S, S, false);
        onTextureReady?.();
      });
    }
    return mat;
  }
  // Textured: colour comes from the texture; keep multiplier white (capped albedo handled in texture).
  mat.color.setRGB(0.95, 0.95, 0.95, THREE.LinearSRGBColorSpace);
  const apply = (canvas: HTMLCanvasElement | HTMLImageElement, periodW: number, periodH: number) => {
    const tex = new THREE.CanvasTexture(canvas as HTMLCanvasElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 16;
    tex.repeat.set(1000 / periodW, 1000 / periodH);
    tex.rotation = (m.rotation * Math.PI) / 180;
    tex.needsUpdate = true;
    mat.map?.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
    onTextureReady?.();
  };
  if (usesPattern) {
    // Draw the flat-colour layout immediately, then the detailed version (photo or procedural).
    const flat = renderPattern(m, null);
    apply(flat.canvas, flat.periodW, flat.periodH);
    if (m.map) {
      loadImage(m.map).then((img) => {
        const res = renderPattern(m, img);
        apply(res.canvas, res.periodW, res.periodH);
        applyRelief(res.mask, res.canvas, res.periodW, res.periodH, m.groutWidth > 0);
      });
    } else {
      later(() => {
        const res = kind !== 'none' ? renderPattern(m, null, 2048, kind) : flat;
        if (res !== flat) apply(res.canvas, res.periodW, res.periodH);
        applyRelief(res.mask, res.canvas, res.periodW, res.periodH, m.groutWidth > 0);
        onTextureReady?.();
      });
    }
  } else if (m.map) {
    loadImage(m.map).then((img) => apply(img, m.sizeW, m.sizeH));
  }
  return mat;
}

export function disposeAllMaterials() {
  for (const { mat } of cache.values()) {
    mat.map?.dispose();
    mat.dispose();
  }
  cache.clear();
}
