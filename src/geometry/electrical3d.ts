// Electrical points in 3D: true-size BS 1363-style faceplates on the wall face at their AFFL
// height, with recognisable faces (socket slots, rockers, RJ45, coax, neon indicators), so
// the homeowner can judge positions against furniture, counters and splashbacks.
import * as THREE from 'three/webgpu';
import type { ElectricalKind, ElectricalPoint, Project } from '../model/types';
import { PLATE_SIZE } from '../model/electricalSpec';
export { PLATE_SIZE };
import type { WallSolved } from './plan';

const M = 0.001;


const PX_PER_MM = 3;
const faceCache = new Map<ElectricalKind, THREE.CanvasTexture>();

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Draw the face of a plate (mm coordinates, origin top-left). */
function drawFace(kind: ElectricalKind): THREE.CanvasTexture {
  const cached = faceCache.get(kind);
  if (cached) return cached;
  const [w, h] = PLATE_SIZE[kind];
  const c = document.createElement('canvas');
  c.width = Math.round(w * PX_PER_MM);
  c.height = Math.round(h * PX_PER_MM);
  const g = c.getContext('2d')!;
  g.scale(PX_PER_MM, PX_PER_MM);
  // Plate with a soft bevel.
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#fbfbf9');
  grad.addColorStop(1, '#ecebe7');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d6d4ce';
  g.lineWidth = 1.2;
  g.strokeRect(0.6, 0.6, w - 1.2, h - 1.2);

  const slot = (x: number, y: number, sw: number, sh: number) => {
    g.fillStyle = '#2b2b2b';
    roundRect(g, x - sw / 2, y - sh / 2, sw, sh, 0.8);
    g.fill();
  };
  /** BS 1363 socket face centred at (cx, cy): earth on top, live/neutral below. */
  const bsSocket = (cx: number, cy: number) => {
    slot(cx, cy - 11, 4, 8);
    slot(cx - 11, cy + 8, 7, 4);
    slot(cx + 11, cy + 8, 7, 4);
  };
  const rocker = (cx: number, cy: number, rw: number, rh: number, neon = false) => {
    g.fillStyle = '#f4f3ef';
    g.strokeStyle = '#c9c6bf';
    g.lineWidth = 0.8;
    roundRect(g, cx - rw / 2, cy - rh / 2, rw, rh, 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#dedbd4';
    g.fillRect(cx - rw / 2 + 1, cy, rw - 2, rh / 2 - 1);
    if (neon) {
      g.fillStyle = '#d23a2a';
      g.beginPath();
      g.arc(cx, cy - rh / 2 - 5, 1.8, 0, Math.PI * 2);
      g.fill();
    }
  };
  const text = (s: string, x: number, y: number, size = 6) => {
    g.fillStyle = '#6b6862';
    g.font = `600 ${size}px Segoe UI, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  };

  switch (kind) {
    case 'socket-13a':
    case 'socket-15a':
      bsSocket(w / 2 - 6, h / 2 + 2);
      rocker(w - 16, h / 2 - 16, 10, 16);
      if (kind === 'socket-15a') text('15A', w / 2 - 6, h - 10);
      break;
    case 'socket-13a-twin':
      bsSocket(w * 0.27, h / 2 + 4);
      bsSocket(w * 0.73, h / 2 + 4);
      rocker(w * 0.27, 16, 14, 10);
      rocker(w * 0.73, 16, 14, 10);
      break;
    case 'socket-usb':
      bsSocket(w * 0.3, h / 2 + 4);
      rocker(w * 0.3, 16, 14, 10);
      slot(w * 0.72, h / 2 - 8, 12, 4.5);
      slot(w * 0.72, h / 2 + 8, 9, 3.5);
      text('USB', w * 0.72, h - 12, 5);
      break;
    case 'cooker':
      rocker(w * 0.3, h / 2, 26, 40, true);
      text('COOKER', w * 0.3, h - 9, 5);
      bsSocket(w * 0.72, h / 2 + 4);
      break;
    case 'switch-1g':
      rocker(w / 2, h / 2, 24, 40);
      break;
    case 'switch-2g':
      rocker(w / 2 - 13, h / 2, 22, 40);
      rocker(w / 2 + 13, h / 2, 22, 40);
      break;
    case 'switch-3g':
      for (let i = -1; i <= 1; i++) rocker(w / 2 + i * 21, h / 2, 18, 40);
      break;
    case 'isolator-20a':
    case 'aircon':
    case 'water-heater':
      rocker(w / 2, h / 2 + 4, 26, 40, true);
      text(kind === 'water-heater' ? 'WATER HEATER' : kind === 'aircon' ? 'AIRCON' : '20A DP', w / 2, h - 8, 5);
      break;
    case 'data':
      g.fillStyle = '#2b2b2b';
      g.fillRect(w / 2 - 7, h / 2 - 6, 14, 12);
      g.fillStyle = '#f2f1ed';
      g.fillRect(w / 2 - 3, h / 2 + 3, 6, 3);
      text('DATA', w / 2, h - 12);
      break;
    case 'tv':
      g.fillStyle = '#b9b6ae';
      g.beginPath();
      g.arc(w / 2, h / 2, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2b2b2b';
      g.beginPath();
      g.arc(w / 2, h / 2, 2, 0, Math.PI * 2);
      g.fill();
      text('TV', w / 2, h - 12);
      break;
    case 'doorbell':
      g.fillStyle = '#d8d5ce';
      g.beginPath();
      g.arc(w / 2, h / 2, 12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f7f6f2';
      g.beginPath();
      g.arc(w / 2, h / 2, 9, 0, Math.PI * 2);
      g.fill();
      break;
    case 'smoke':
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#f5f4f0';
      g.beginPath();
      g.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#d0cdc6';
      for (let r = 12; r < w / 2 - 6; r += 8) {
        g.beginPath();
        g.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = '#d23a2a';
      g.beginPath();
      g.arc(w / 2 + 14, h / 2, 1.8, 0, Math.PI * 2);
      g.fill();
      break;
    case 'thermostat':
      g.fillStyle = '#1d2226';
      roundRect(g, w / 2 - 26, 16, 52, 30, 3);
      g.fill();
      g.fillStyle = '#7fd3ff';
      g.font = '600 14px Segoe UI, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('24°', w / 2, 31);
      for (let i = -1; i <= 1; i++) rocker(w / 2 + i * 18, h - 20, 12, 10);
      break;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  faceCache.set(kind, tex);
  return tex;
}

const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xf2f1ed, roughness: 0.35 });
const faceMaterials = new Map<ElectricalKind, THREE.MeshStandardMaterial>();
function faceMaterial(kind: ElectricalKind) {
  let m = faceMaterials.get(kind);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: drawFace(kind), roughness: 0.3, transparent: kind === 'smoke' });
    faceMaterials.set(kind, m);
  }
  return m;
}

/** Plan position (mm) and outward unit normal of a wall-mounted point; null if its wall is gone. */
export function electricalPlacement(e: ElectricalPoint, solved: Map<string, WallSolved>) {
  if (!e.wallId) return null;
  const ws = solved.get(e.wallId);
  if (!ws) return null;
  const s = e.side === 'L' ? 1 : -1;
  const n = { x: ws.normal.x * s, y: ws.normal.y * s };
  const along = { x: ws.wall.a.x + ws.dir.x * e.offset, y: ws.wall.a.y + ws.dir.y * e.offset };
  const face = { x: along.x + n.x * (ws.wall.thickness / 2), y: along.y + n.y * (ws.wall.thickness / 2) };
  return { face, normal: n, ws };
}

export function buildElectrical(
  project: Project, levelId: string, solved: Map<string, WallSolved>, floorOf: (p: { x: number; y: number }) => number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'electrical';
  for (const e of Object.values(project.electrical)) {
    if (e.levelId !== levelId) continue;
    const [w, h] = PLATE_SIZE[e.kind];
    const info = { key: `electrical:${e.id}`, kind: 'electrical' as const, id: e.id, label: e.label || e.kind };
    if (e.kind === 'smoke' || !e.wallId) {
      // Ceiling-mounted (or free-standing): a disc / plate facing down at the given elevation.
      const p = e.position ?? (e.wallId ? electricalPlacement(e, solved)?.face : undefined);
      if (!p) continue;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry((w * M) / 2, (w * M) / 2, 0.035, 40), bodyMaterial);
      const y = (floorOf(p) + e.elevation) * M - 0.0175;
      disc.position.set(p.x * M, y, p.y * M);
      disc.userData.surface = info;
      const face = new THREE.Mesh(new THREE.CircleGeometry((w * M) / 2 - 0.001, 40), faceMaterial(e.kind));
      face.rotation.x = Math.PI / 2;
      face.position.set(p.x * M, y - 0.0176, p.y * M);
      face.userData.surface = info;
      group.add(disc, face);
      continue;
    }
    const pl = electricalPlacement(e, solved);
    if (!pl) continue;
    // Sit on top of any wall feature (tiles, fluted panel, slats) covering this spot.
    const build = featureBuildUp(project, e);
    pl.face = { x: pl.face.x + pl.normal.x * build, y: pl.face.y + pl.normal.y * build };
    const depth = 0.01;
    const plate = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w * M, h * M, depth), bodyMaterial);
    body.position.z = depth / 2;
    const face = new THREE.Mesh(new THREE.PlaneGeometry((w - 1) * M, (h - 1) * M), faceMaterial(e.kind));
    face.position.z = depth + 0.0003;
    body.userData.surface = info;
    face.userData.surface = info;
    body.castShadow = true;
    plate.add(body, face);
    plate.position.set(pl.face.x * M, (floorOf(pl.face) + e.elevation) * M, pl.face.y * M);
    plate.rotation.y = Math.atan2(pl.normal.x, pl.normal.y);
    group.add(plate);
  }
  return group;
}

/** Thickness (mm) that wall features add over the wall face at an electrical point. */
export function featureBuildUp(project: Project, e: ElectricalPoint): number {
  let t = 0;
  for (const f of Object.values(project.features)) {
    if (f.wallId !== e.wallId || f.side !== e.side) continue;
    if (e.offset < f.start || e.offset > f.end || e.elevation < f.bottom || e.elevation > f.top) continue;
    const d = Math.max(f.depth, 2);
    const total = f.kind === 'fluted' ? 6 + d : f.kind === 'slats' ? 3 + d : f.kind === 'panelled' ? 3 : f.kind === 'shelf' ? 0 : d;
    t = Math.max(t, total);
  }
  return t;
}
