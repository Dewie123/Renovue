// Incremental indexed mesh builder for planar polygons (with holes) and quads.
import * as THREE from 'three/webgpu';
import earcut from 'earcut';

export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  /** Add a planar polygon (with holes) given in a 2D (u,v) frame mapped to 3D by `map`. */
  polygon(outer: [number, number][], holes: [number, number][][], map: (u: number, v: number) => THREE.Vector3, normal: THREE.Vector3, uvMap: (u: number, v: number) => [number, number]) {
    const flat: number[] = [];
    const holeIdx: number[] = [];
    const all: [number, number][] = [...outer];
    for (const p of outer) flat.push(p[0], p[1]);
    for (const h of holes) {
      holeIdx.push(all.length);
      for (const p of h) {
        flat.push(p[0], p[1]);
        all.push(p);
      }
    }
    const tris = earcut(flat, holeIdx.length ? holeIdx : undefined, 2);
    const base = this.pos.length / 3;
    for (const [u, v] of all) {
      const p = map(u, v);
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(normal.x, normal.y, normal.z);
      const t = uvMap(u, v);
      this.uv.push(t[0], t[1]);
    }
    for (let i = 0; i < tris.length; i += 3) {
      const a = base + tris[i];
      const b = base + tris[i + 1];
      const c = base + tris[i + 2];
      // Orient each triangle to face `normal`.
      const pa = new THREE.Vector3(this.pos[a * 3], this.pos[a * 3 + 1], this.pos[a * 3 + 2]);
      const pb = new THREE.Vector3(this.pos[b * 3], this.pos[b * 3 + 1], this.pos[b * 3 + 2]);
      const pc = new THREE.Vector3(this.pos[c * 3], this.pos[c * 3 + 1], this.pos[c * 3 + 2]);
      const n = new THREE.Vector3().subVectors(pb, pa).cross(new THREE.Vector3().subVectors(pc, pa));
      if (n.dot(normal) >= 0) this.idx.push(a, b, c);
      else this.idx.push(a, c, b);
    }
  }
  /** Quad from 4 corners (counter-clockwise when seen from the normal side is not required). */
  quad(p: THREE.Vector3[], normal: THREE.Vector3, uvs: [number, number][]) {
    const base = this.pos.length / 3;
    p.forEach((q, i) => {
      this.pos.push(q.x, q.y, q.z);
      this.nor.push(normal.x, normal.y, normal.z);
      this.uv.push(uvs[i][0], uvs[i][1]);
    });
    const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
    if (n.dot(normal) >= 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  empty() {
    return this.idx.length === 0;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
