import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export const PI = Math.PI,
  TAU = 2 * PI,
  clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(x, b));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function rng(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function surface(w: number, h: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!, w, h);
  return c;
}
export function texture(source: HTMLCanvasElement | HTMLImageElement, repeat = false) {
  const t = source instanceof HTMLCanvasElement ? new T.CanvasTexture(source) : new T.Texture(source);
  t.colorSpace = T.SRGBColorSpace;
  t.needsUpdate = true;
  if (repeat) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
  }
  return t;
}
export function mesh(parent: T.Object3D, g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const o = new T.Group();
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
export function box(
  p: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return mesh(p, new T.BoxGeometry(w, h, d), m, x, y, z);
}
export function rod(p: T.Object3D, m: T.Material, r: number, a: number[], b: number[], n = 8) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b),
    v = end.clone().sub(start);
  const o = mesh(p, new T.CylinderGeometry(r, r, v.length(), n), m);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  o.position.lerpVectors(start, end, 0.5);
  return o;
}
export function rail(p: T.Object3D, m: T.Material, r: number, points: number[][], n: number = 8) {
  for (let i = 1; i < points.length; i++) rod(p, m, r, points[i - 1]!, points[i]!, n);
}
export function quad(
  p: T.Object3D,
  m: T.Material,
  a: number[],
  b: number[],
  c: number[],
  d: number[],
  uv = [0, 0, 1, 0, 1, 1, 0, 1],
) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return mesh(p, g, m);
}
// Bake only direct children. Articulated parts remain independent.
export function bake<P extends T.Object3D>(p: P) {
  const sets = new Map<T.Material, T.BufferGeometry[]>();
  for (const child of [...p.children]) {
    if (!(child instanceof T.Mesh) || child.userData.keep) continue;
    const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    child.updateMatrix();
    g.applyMatrix4(child.matrix);
    if (!sets.has(child.material)) sets.set(child.material, []);
    sets.get(child.material)!.push(g);
    p.remove(child);
    child.geometry.dispose();
  }
  for (const [m, gs] of sets) {
    mesh(p, mergeGeometries(gs), m);
    for (const g of gs) g.dispose();
  }
  return p;
}
export const paint = (color: number, map: T.Texture | null = null, more: T.MeshLambertMaterialParameters = {}) =>
  new T.MeshLambertMaterial({ color, map, side: T.DoubleSide, ...more });
export const flat = (color: number, map: T.Texture | null = null, more: T.MeshBasicMaterialParameters = {}) =>
  new T.MeshBasicMaterial({ color, map, side: T.DoubleSide, ...more });
export function grain(c: CanvasRenderingContext2D, amount = 15) {
  const r = rng(217),
    w = c.canvas.width,
    h = c.canvas.height,
    p = c.getImageData(0, 0, w, h),
    d = p.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (r() + r() - 1) * amount;
    d[i] = d[i]! + k;
    d[i + 1] = d[i + 1]! + k;
    d[i + 2] = d[i + 2]! + k;
  }
  c.putImageData(p, 0, 0);
}
export function radial(stops: [number, string][]) {
  return texture(
    surface(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (const [p, color] of stops) g.addColorStop(p, color);
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }),
  );
}
export function shade(parent: T.Object3D, w: number, d: number, opacity = 0.8) {
  const mat = flat(
    0x211810,
    radial([
      [0, '#fff'],
      [0.56, '#fffa'],
      [1, '#fff0'],
    ]),
    { transparent: true, depthWrite: false, opacity },
  );
  const shadow = mesh(parent, new T.PlaneGeometry(w, d), mat, 0, 0.012, 0);
  shadow.rotation.x = -PI / 2;
  shadow.renderOrder = 1;
  return shadow;
}
