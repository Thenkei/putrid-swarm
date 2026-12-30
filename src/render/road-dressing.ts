// What is painted into the ground of a road once and for all, beside its surface: a dry-stone wall along the verge, or
// the river. The ground is laid down by leaning it (render/country-road.ts), which leaves what is upright upright: a wall
// painted here from the front, its stones level, comes out built along the slope.

import { sprite } from '../engine/assets';
import { hash2 } from './noise';
import { calmWater } from './river';

type Brush = CanvasRenderingContext2D;
/** How far the road has swung from its line, at a point along it. */
type Bend = (along: number) => number;

const STONES = ['yard_masonry_limestone', 'yard_masonry_moss', 'yard_masonry_moss'] as const;
const CAPSTONE = 'obj_props2_rock';
export const WALL_ART = [...new Set<string>([...STONES, CAPSTONE])];
const COURSES = 3;
const COURSE = 12;
/** From the foot of a wall to the top of its last stones. Nothing grows on its face. */
export const WALL_HEIGHT = COURSES * COURSE + 16;

/** A wall whose foot is `across` from the middle of the road, over the `length` of ground that comes back on itself. */
export function paintWall(c: Brush, length: number, across: number, bend: Bend): void {
  const foot = (x: number) => across + bend(x);
  // It darkens the grass it stands in, on the side it is seen from.
  c.save();
  for (let x = 0; x < length; x += 8) {
    const y = foot(x + 4);
    const shade = c.createLinearGradient(0, y - 8, 0, y + 17);
    shade.addColorStop(0, '#1c1209b8');
    shade.addColorStop(.36, '#1c120982');
    shade.addColorStop(1, '#1c120900');
    c.fillStyle = shade;
    c.fillRect(x, y - 8, 8, 25);
  }
  c.restore();
  const stone = (key: string, x: number, y: number, w: number, h: number, seed: number) => {
    const art = sprite(key);
    if (!art) return;
    // A stone across the end of the ground is laid at both ends of it.
    for (const at of x + w > length ? [x, x - length] : [x]) {
      c.save();
      c.translate(at + w / 2, y);
      c.rotate((hash2(seed, 5, 41) - .5) * .13);
      if (hash2(seed, 6, 41) > .5) c.scale(-1, 1);
      c.drawImage(art.img, -w / 2, -h, w, h);
      c.restore();
    }
  };
  const row = (course: number, least: number, more: number, lay: (x: number, w: number, seed: number) => void) => {
    let x = 0;
    for (let i = 0; x < length - least * .6; i++) {
      const seed = course * 997 + i + Math.round(across);
      const w = Math.min(least + more * hash2(seed, 1, 41), Math.max(least, length - x));
      lay(x, w, seed);
      x += w * .93;
    }
  };
  for (let course = 0; course < COURSES; course++) {
    // The joints: what is behind the stones is dark.
    c.fillStyle = '#2a2018';
    for (let x = 0; x < length; x += 8) c.fillRect(x, foot(x + 4) - (course + 1) * COURSE - 2, 8, COURSE + 2);
    row(course, 24, 24, (x, w, seed) =>
      stone(STONES[Math.floor(hash2(seed, 2, 41) * 3)]!, x, foot(x + w / 2) - course * COURSE + 1, w, COURSE + 2.5, seed));
    // The lower the darker.
    c.fillStyle = `rgba(44, 27, 18, ${.3 - .1 * course})`;
    for (let x = 0; x < length; x += 8) c.fillRect(x, foot(x + 4) - (course + 1) * COURSE - 1, 8, COURSE + 2);
  }
  row(COURSES, 27, 21, (x, w, seed) =>
    stone(CAPSTONE, x, foot(x + w / 2) - COURSES * COURSE + 5, w, 20 + 6 * hash2(seed, 3, 41), seed));
}

/** How a road is laid across the picture: how much it falls from one side to the other, and what lengths along and across it come to. */
export interface RoadLine { readonly fall: number; readonly along: number; readonly across: number }

/** The river beyond the far verge: `across` is where its water begins. */
export function paintWater(c: Brush, length: number, across: number, far: number, bend: Bend, shore: string | CanvasPattern, line: RoadLine): void {
  const water = calmWater();
  const edge = (x: number, out: number) => {
    const col = Math.round(x / 16) % (length / 16);
    return -(across + out + 13 * hash2(col, 3, 87) + 15 * Math.sin(col * Math.PI / 16)) + bend(x) * .5;
  };
  const beyond = (out: number, paint: string | CanvasPattern, opacity: number) => {
    c.globalAlpha = opacity;
    c.fillStyle = paint;
    c.beginPath();
    c.moveTo(0, -far);
    for (let x = 0; x <= length; x += 16) c.lineTo(x, edge(x, out));
    c.lineTo(length, -far);
    c.fill();
  };
  // Pebbles down to the water, wet and dark where it laps at them.
  beyond(-26, shore, .9);
  beyond(-8, '#2b2118', .5);
  beyond(0, '#4a3c30', 1);
  const pattern = water && c.createPattern(water, 'repeat');
  if (pattern && water) {
    // Ripples lie level whichever way the road goes: stand them up again, at a size that comes back on itself with the ground.
    const w = line.along * length / 3, h = line.fall * line.along * length / 5;
    pattern.setTransform(new DOMMatrix([1 / line.along, line.fall / line.across, 0, 1 / line.across, 0, 0]).scale(w / water.width, h / water.height));
    beyond(0, pattern, 1);
  }
  // The bank throws its shadow on the first yards.
  for (let i = 0; i < 5; i++) {
    c.globalAlpha = .13;
    c.strokeStyle = '#1b130d';
    c.lineWidth = 8 + i * 9;
    c.beginPath();
    for (let x = 0; x <= length; x += 16) c.lineTo(x, edge(x, 4 + i * 4));
    c.stroke();
  }
  c.globalAlpha = 1;
}

/**
 * The light on the ripples: a few short strokes that come and go, each in its own patch of the river. `place` lays a
 * point of the road in the picture; `from` and `to` are the stretch of it in view.
 */
export function glintsOn(c: Brush, across: number, from: number, to: number, time: number, place: (along: number, across: number) => { x: number; y: number }): void {
  c.save();
  c.fillStyle = '#fff0cf';
  for (let i = Math.floor(from / 26); i * 26 < to; i++) {
    const t = (time * (.34 + .4 * hash2(i, 1, 63)) + hash2(i, 2, 63)) % 1;
    const { x, y } = place(i * 26, -across - 76 - 320 * hash2(i, 3, 63));
    c.globalAlpha = .62 * Math.sin(Math.PI * t) ** 4;
    c.fillRect(x + t * 7, y, 5 + 15 * hash2(i, 4, 63) * Math.sin(Math.PI * t), 1.5);
  }
  c.restore();
}
