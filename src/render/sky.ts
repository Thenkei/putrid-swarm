import { MOON_NIGHT } from '../core/epics';
import { HOUSE_CENTER } from '../core/map';
import { clamp01, smoothstep } from '../core/math';
import { project, TH, TW, type Rot, type View } from './projection';

type Brush = CanvasRenderingContext2D;

// A compressed lunar cycle for the seven campaign nights. The pack always arrives at full moon.
export function moonPhase(day: number) {
  const age = Math.min(1, Math.abs(day - MOON_NIGHT) / MOON_NIGHT);
  return { lit: (1 + Math.cos(age * Math.PI * 0.9)) / 2, waning: day > MOON_NIGHT };
}

export function paintMoon(c: Brush, x: number, y: number, r: number, day: number) {
  const { lit, waning } = moonPhase(day);
  c.save();
  c.translate(x, y);
  c.scale(waning ? -r : r, r);
  c.rotate(0.28);
  const halo = c.createRadialGradient(0, 0, 0.8, 0, 0, 3.2);
  halo.addColorStop(0, 'rgba(190,222,255,' + (0.16 + lit * 0.44) + ')');
  halo.addColorStop(1, 'rgba(151,192,255,0)');
  c.fillStyle = halo;
  c.fillRect(-4, -4, 8, 8);
  const face = c.createLinearGradient(-1, 0.6, 1, -0.6);
  face.addColorStop(0, '#98b1cb');
  face.addColorStop(0.52, '#fff0cc');
  face.addColorStop(1, '#fffdf0');
  c.fillStyle = face;
  c.beginPath();
  c.arc(0, 0, 1, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#74738942';
  for (const [a, b, size] of [
    [-0.27, -0.23, 0.33],
    [0.29, 0.34, 0.22],
    [-0.34, 0.59, 0.13],
    [0.44, -0.45, 0.14],
    [0.58, 0.08, 0.08],
  ] as const) {
    c.beginPath();
    c.arc(a, b, size, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  // A little wider than this drawn face: its dark limb must not shine.
  shadeMoon(c, x, y, r * 1.06, day, 'rgba(36,48,70,.3)');
}

/** The night over the side of a full painted moon that the sun does not reach that evening. Its seas still show under it. */
export function shadeMoon(c: Brush, x: number, y: number, r: number, day: number, layer = 'rgba(34,51,82,.165)') {
  const { lit, waning } = moonPhase(day);
  if (lit === 1) return;
  c.save();
  c.translate(x, y);
  c.scale(waning ? -r : r, r);
  c.rotate(0.28);
  c.fillStyle = layer;
  // Thin layers, each a little smaller and reaching a little further into the light: the night has no edge.
  for (let i = 0; i < 9; i++) {
    const limb = 1 - i * 0.011;
    const edge = limb * (1 - 2 * lit + (i - 4) * 0.13 * lit * (1 - lit));
    c.beginPath();
    c.arc(0, 0, limb, Math.PI / 2, -Math.PI / 2);
    c.ellipse(0, 0, Math.abs(edge), limb, 0, -Math.PI / 2, Math.PI / 2, edge < 0);
    c.fill();
  }
  c.restore();
}

export function daylightAt(progress: number) {
  const hour = clamp01(progress);
  const dawn = 1 - smoothstep(0.015, 0.27, hour);
  const sunset = smoothstep(0.53, 0.88, hour);
  const twilight = smoothstep(0.86, 1, hour);
  const angle = Math.PI * hour;
  return {
    dawn,
    sunset,
    twilight,
    shadowX: -4.7 * Math.cos(angle) - 0.55 * Math.sin(angle),
    shadowY: 5.2 * Math.cos(angle) - 0.55 * Math.sin(angle),
  };
}

// Same azimuth as the roof, per vertical pixel above the ground. The two
// cameras look in opposite directions, so both axes reverse together.
export function yardSun(rot: Rot, progress: number) {
  const { shadowX, shadowY, twilight } = daylightAt(progress);
  const height = 265;
  const scale = (rot ? -1 : 1) / (2 * height);
  return {
    x: (shadowX - shadowY) * TW * scale,
    y: (shadowX + shadowY) * TH * scale,
    strength: 1 - twilight,
  };
}

// Screen-space offsets from the house centre, before camera zoom.
export function roofOutline(x: number, y: number) {
  const u = .68 * x, v = .68 * y;
  const points = [
    [-132, 0], [0, -32], [132, 0], [0, 32], // masonry
    [u - 132, v], [u, v - 32], [u + 132, v], [u, v + 32], // eaves
    [x - 66, y + 16], [x + 66, y - 16], // ridge
  ] as const;
  // Walk the convex outline. Which wall receives the shadow changes continuously
  // around noon, including when the light shines straight down a wall.
  let first: readonly [number, number] = points[0];
  for (const p of points) if (p[0] < first[0]) first = p;
  const hull: (readonly [number, number])[] = [];
  let a = first;
  for (let i = 0; i < points.length; i++) {
    hull.push(a);
    let b: readonly [number, number] = a;
    for (const p of points) {
      const px = p[0] - a[0], py = p[1] - a[1];
      const bx = b[0] - a[0], by = b[1] - a[1];
      const cross = bx * py - by * px;
      if (cross < 0 || (cross === 0 && px * px + py * py > bx * bx + by * by)) b = p;
    }
    if (b === first) break;
    a = b;
  }
  return hull;
}

/** Yard pixels to one of the small canvas the roof's shadow is outlined on: stretched back to size it comes out soft on
 * every side, as the shadows of the trees do. */
const SOFT = 12;
/** What that canvas covers on each side of the house: the ridge under the lowest sun, and room for the soft edge. */
const REACH = { x: 408, y: 72 } as const;
let outlined: { readonly ink: Brush; rot: Rot; progress: number } | null = null;

function roofShape(rot: Rot, progress: number, dx: number, dy: number): HTMLCanvasElement | null {
  if (!outlined) {
    const canvas = document.createElement('canvas');
    canvas.width = 2 * REACH.x / SOFT;
    canvas.height = 2 * REACH.y / SOFT;
    const ink = canvas.getContext('2d');
    if (!ink) return null;
    ink.setTransform(1 / SOFT, 0, 0, 1 / SOFT, REACH.x / SOFT, REACH.y / SOFT);
    outlined = { ink, rot, progress: NaN };
  }
  const { ink } = outlined;
  if (outlined.rot === rot && outlined.progress === progress) return ink.canvas;
  Object.assign(outlined, { rot, progress });
  ink.clearRect(-REACH.x, -REACH.y, 2 * REACH.x, 2 * REACH.y);
  const g = ink.createLinearGradient(0, 0, dx, dy);
  g.addColorStop(0, '#181427');
  g.addColorStop(1, '#282037');
  ink.fillStyle = g;
  ink.globalAlpha = .095;
  // Sweep from the base to the eaves and ridge. The fixed corners do not
  // drift when the three projected outlines spread at the far edge.
  for (const scale of [.93, 1, 1.07]) {
    ink.beginPath();
    for (const [px, py] of roofOutline(dx * scale, dy * scale)) ink.lineTo(px, py);
    ink.closePath();
    ink.fill();
  }
  return ink.canvas;
}

// A gabled shadow projected onto the ground before tracks, traps and route highlights.
// The sun crosses the same world coordinates in both orientations of the yard.
export function drawRoofShadow(c: Brush, view: View, progress: number) {
  const sun = yardSun(view.rot, progress);
  if (!sun.strength) return;
  const root = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  // The painted footprint is wide and shallow. The collision diamond would
  // put its nearest corner halfway down the path, well beyond the steps.
  const shape = roofShape(view.rot, progress, sun.x * 246, sun.y * 246);
  if (!shape) return;
  const { zoom } = view;
  c.save();
  c.globalAlpha = sun.strength;
  c.drawImage(shape, root.x - REACH.x * zoom, root.y - REACH.y * zoom, 2 * REACH.x * zoom, 2 * REACH.y * zoom);
  c.restore();
}
