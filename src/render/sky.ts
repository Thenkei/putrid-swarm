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
  c.fillStyle = '#28354b';
  c.beginPath();
  c.arc(0, 0, 1, 0, Math.PI * 2);
  c.fill();
  // One fixed limb, one ellipse which crosses the centre at first quarter.
  c.beginPath();
  c.arc(0, 0, 1, -Math.PI / 2, Math.PI / 2);
  c.ellipse(0, 0, Math.abs(1 - 2 * lit), 1, 0, Math.PI / 2, -Math.PI / 2, lit < 0.5);
  c.closePath();
  c.clip();
  const face = c.createLinearGradient(-1, 0.6, 1, -0.6);
  face.addColorStop(0, '#98b1cb');
  face.addColorStop(0.52, '#fff0cc');
  face.addColorStop(1, '#fffdf0');
  c.fillStyle = face;
  c.fillRect(-1, -1, 2, 2);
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

// A gabled shadow projected onto the ground before tracks, traps and route highlights.
// The sun crosses the same world coordinates in both orientations of the yard.
export function drawRoofShadow(c: Brush, view: View, progress: number) {
  const { shadowX: dx, shadowY: dy, twilight } = daylightAt(progress);
  if (twilight >= 1) return;
  const at = (x: number, y: number) => project(view, HOUSE_CENTER.x + x, HOUSE_CENTER.y + y);
  const foot = at(0, 0);
  const ridge = at(dx, dy);
  const g = c.createLinearGradient(foot.x, foot.y, ridge.x, ridge.y);
  g.addColorStop(0, '#181427');
  g.addColorStop(1, '#282037');
  c.save();
  c.fillStyle = g;
  c.globalAlpha = 0.095 * (1 - twilight);
  // Overlapping silhouettes soften the far edge without a full-frame blur.
  for (const scale of [0.93, 1, 1.07]) {
    const x = dx * scale,
      y = dy * scale;
    const sign = y < 0 ? -1 : 1;
    const w = 1.85 * sign;
    c.beginPath();
    for (const [a, b] of [
      [-w, -w],
      [-w + x * 0.74, -w + y * 0.74],
      [x, w * 0.45 + y],
      [w + x * 0.74, w + y * 0.74],
      [w, w],
      [-w, w],
    ] as const) {
      const p = at(a, b);
      c.lineTo(p.x, p.y);
    }
    c.closePath();
    c.fill();
  }
  c.restore();
}
