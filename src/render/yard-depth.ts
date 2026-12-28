import { sprite } from '../engine/assets';
import { calmMotion } from './lighting';
import { hash2, smoothstep } from './noise';
import { GRID_H, GRID_W } from '../core/map';
import { project, viewX, viewY, type View } from './projection';
import { windAt } from './wind';
import { leafDrift, paintLeaf } from './yard-leaves';

type Brush = CanvasRenderingContext2D;

function bough(c: Brush, key: string, x: number, y: number, width: number, tilt: number) {
  const tree = sprite(key);
  if (!tree) return;
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(Math.sign(width), 1);
  c.drawImage(tree.img, -Math.abs(width) / 2, 0, Math.abs(width), (Math.abs(width) * tree.h) / tree.w);
  c.restore();
}

// The close branches belong to the wide composition. They stay registered
// to the yard during a pan and leave the picture before the first zoom step.
// Pressing, dragging and selecting tools never change their opacity.
export const YARD_OVERVIEW = .69;

export function yardFringe(c: Brush, view: View, time: number) {
  const { w, h, rot } = view;
  if (view.zoom >= .75) return;
  const centre = project(view, GRID_W / 2, GRID_H / 2);
  const x = centre.x - w / 2, y = centre.y - h / 2;
  const offset = Math.hypot(x - view.x, y - view.y);
  const strength = (1 - smoothstep(YARD_OVERVIEW, .75, view.zoom)) * (1 - smoothstep(0, 76, offset));
  if (strength <= .005) return;
  const still = time <= 0 || calmMotion();
  // Sample the perimeter on this side of the house. The weight of the
  // wood delays the larger limbs while the grass follows the gust at once.
  const push = (gx: number, gy: number, trait: number, lag: number) => still ? 0
    : windAt(time - lag, viewX(rot, gx), viewY(rot, gy), trait, rot);
  c.save();
  c.beginPath();
  c.rect(view.x, view.y, w, h);
  c.clip();
  c.translate(x, y);
  c.globalAlpha *= strength;
  // A far crown, a nearer fork, and grass below the lens.
  bough(
    c,
    rot ? 'forest_stands_oak' : 'forest_stands_beech',
    -40,
    94,
    -375,
    Math.PI + 0.35 + .038 * push(0, 11, .38, .23),
  );
  bough(c, 'forest_stands_birch', w + 62, 104, 420, Math.PI - 0.24 + .046 * push(11, 0, .74, .11));
  bough(c, 'orchard_fg_branch', 5, -112, -174, -0.35 - .068 * push(0, 11, .42, .07));
  bough(c, 'forest_stands_beech', 42, h - 112, 442, 0.19 - .042 * push(11, GRID_H, .56, .26));
  bough(c, 'orchard_fg_grass_b', 150, h - 93, -112, -0.52 - .11 * push(12, GRID_H, .86, 0));
  if (!still) {
    c.translate(-x, -y);
    nearLeaves(c, view, time);
  }
  c.restore();
}

function nearLeaves(c: Brush, view: View, time: number) {
  c.save();
  c.beginPath();
  c.rect(view.x, view.y, view.w, view.h);
  c.clip();
  for (let i = 0; i < 10; i++) {
    const k = i * 7.91;
    const depth = 0.3 + (i % 5) * 0.18;
    const rate = .116 + depth * .087;
    const cycle = time * rate + i * .59;
    const fall = Math.floor(cycle), t = cycle - fall;
    const age = t / rate;
    const seed = hash2(i, fall, 23);
    const start = (i * .311 + .23 * seed) % 1;
    const drift = leafDrift(time - age, age, GRID_W * start, GRID_H * (1 - start), seed);
    const bank = k + age * (2.1 + seed);
    const slip = Math.sin(bank) * (18 + depth * 29);
    const across = (view.w + 260) * start - 200 + (view.w * .14 * t + drift * (64 + depth * 53)) + slip;
    const x = view.x + (view.rot ? view.w - across : across);
    const y = view.y + view.h * t + Math.sin(bank * 2) * 10;
    paintLeaf(
      c,
      x,
      y,
      {
        x,
        y,
        height: 20,
        size: 12 * depth,
        angle: k + t * 7 + .57 * Math.cos(bank),
        turning: 0.18 + 0.82 * Math.abs(Math.sin(bank)),
        alpha: 0.83 * Math.sin(t * Math.PI),
        colour: i,
      },
      1,
      view.rot,
    );
  }
  c.restore();
}
