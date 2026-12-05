import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Deja la geometría lista para fusionarse: no indexada, con uv y (opcional) color.
 */
export function prep(g: THREE.BufferGeometry, color?: THREE.ColorRepresentation): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') geo.deleteAttribute(name);
  }
  const n = geo.attributes.position.count;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (color !== undefined) {
    const c = new THREE.Color(color);
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return geo;
}

/** Proyección de UV en caja según la normal dominante, en unidades de mundo. */
export function boxUV(g: THREE.BufferGeometry, scale = 1): THREE.BufferGeometry {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, x * scale, z * scale);
    else if (nx >= nz) uv.setXY(i, z * scale, y * scale);
    else uv.setXY(i, x * scale, y * scale);
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * Acumula piezas por material y produce una sola malla con grupos:
 * una llamada de dibujo por material en lugar de una por pieza.
 */
export class MeshBuilder {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();

  add(
    key: string,
    geo: THREE.BufferGeometry,
    x = 0, y = 0, z = 0,
    rx = 0, ry = 0, rz = 0,
    sx = 1, sy = 1, sz = 1,
    uvScale = 1,
    color?: THREE.ColorRepresentation,
  ): this {
    const g = prep(geo.clone(), color);
    this.e.set(rx, ry, rz);
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sz));
    g.applyMatrix4(this.m);
    if (uvScale > 0) boxUV(g, uvScale);
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key)!.push(g);
    return this;
  }

  box(key: string, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, uvScale = 1, rx = 0, rz = 0): this {
    return this.add(key, BOX, x, y, z, rx, ry, rz, w, h, d, uvScale);
  }

  keys(): string[] {
    return [...this.parts.keys()];
  }

  build(materials: Record<string, THREE.Material>): THREE.Mesh {
    const keys = this.keys();
    const merged: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    for (const k of keys) {
      const list = this.parts.get(k)!;
      // Si alguna pieza tiene color y otra no, se iguala.
      const anyColor = list.some((g) => g.attributes.color);
      if (anyColor) for (const g of list) if (!g.attributes.color) prep(g, 0xffffff);
      merged.push(mergeGeometries(list, false)!);
      mats.push(materials[k] ?? materials.default);
    }
    const anyColor = merged.some((g) => g.attributes.color);
    if (anyColor) for (const g of merged) if (!g.attributes.color) prep(g, 0xffffff);
    const geo = mergeGeometries(merged, true)!;
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return new THREE.Mesh(geo, mats);
  }

  /** Fusiona todo en una única geometría (para mallas con colores por vértice). */
  buildGeometry(): THREE.BufferGeometry {
    const all: THREE.BufferGeometry[] = [];
    for (const list of this.parts.values()) all.push(...list);
    const anyColor = all.some((g) => g.attributes.color);
    if (anyColor) for (const g of all) if (!g.attributes.color) prep(g, 0xffffff);
    const geo = mergeGeometries(all, false)!;
    geo.computeBoundingSphere();
    return geo;
  }
}

export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
export const CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
export const CONE = new THREE.ConeGeometry(0.5, 1, 12);
export const CONE8 = new THREE.ConeGeometry(0.5, 1, 8);
export const SPHERE = new THREE.SphereGeometry(0.5, 12, 8);
export const ICO = new THREE.IcosahedronGeometry(0.5, 1);
export const DODECA = new THREE.DodecahedronGeometry(0.5, 0);

/** Prisma triangular (tejado a dos aguas o frontón). Base en y=0, cumbrera en y=h, a lo largo de X. */
export function prismGeometry(w: number, d: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0);
  shape.lineTo(d / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Deforma vértices con ruido para que las rocas/follaje no se vean perfectos. */
export function jitter(g: THREE.BufferGeometry, amount: number, seed = 1): THREE.BufferGeometry {
  const pos = g.attributes.position;
  const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const offsets = new Map<string, [number, number, number]>();
  let s = seed;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
  for (let i = 0; i < pos.count; i++) {
    const k = key(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (!offsets.has(k)) offsets.set(k, [r() * amount, r() * amount, r() * amount]);
    const o = offsets.get(k)!;
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  g.computeVertexNormals();
  return g;
}
