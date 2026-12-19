import { sprite } from '../engine/assets';
import { smoothstep } from './noise';
import { GRID_H, GRID_W } from '../core/map';
import { project, type View } from './projection';
import { paintLeaf } from './yard-leaves';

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
  const wind = Math.sin(time * 0.82) * 0.026 + Math.sin(time * 1.57) * 0.012;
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
    Math.PI + 0.35 + wind,
  );
  bough(c, 'forest_stands_birch', w + 62, 104, 420, Math.PI - 0.24 + wind);
  bough(c, 'orchard_fg_branch', 5, -112, -174, -0.35 + wind * 1.7);
  bough(c, 'forest_stands_beech', 42, h - 112, 442, 0.19 + wind);
  bough(c, 'orchard_fg_grass_b', 150, h - 93, -112, -0.52 + wind * 2);
  if (time > 0) {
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
    const t = (time * (0.116 + depth * 0.087) + i * 0.59) % 1;
    const x =
      view.x + (view.w + 400) * ((i * 0.311 + t * 0.45) % 1) - 200 + 35 * Math.sin(k + t * 8);
    const y = view.y + view.h * t + Math.sin(k + t * 11) * 24;
    paintLeaf(
      c,
      x,
      y,
      {
        x,
        y,
        height: 20,
        size: 12 * depth,
        angle: k + t * 7,
        turning: 0.18 + 0.82 * Math.abs(Math.sin(k + t * 12)),
        alpha: 0.83 * Math.sin(t * Math.PI),
        colour: i,
      },
      1,
      view.rot,
    );
  }
  c.restore();
}
