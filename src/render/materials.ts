// Builds three.js materials from model materials. UVs are in metres, so a texture repeat equals
// 1000 / (real period in mm). Cached by a content hash so edits rebuild only what changed.
import * as THREE from 'three/webgpu';
import type { Material } from '../model/types';
import { albedoLinear } from './color';
import { loadImage, renderPattern } from './patterns';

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
  if (!usesPattern && !m.map) {
    const [r, g, b] = albedoLinear(m.color, m.lrv);
    mat.color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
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
    // Draw flat-colour version immediately, then the photo version when loaded.
    const flat = renderPattern(m, null);
    apply(flat.canvas, flat.periodW, flat.periodH);
    if (m.map) {
      loadImage(m.map).then((img) => {
        const res = renderPattern(m, img);
        apply(res.canvas, res.periodW, res.periodH);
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
