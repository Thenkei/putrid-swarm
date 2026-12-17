import { sprite } from '../engine/assets';
import { smoothstep } from './noise';
import type { Rot, View } from './projection';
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

// Sun through the tree line. The gaps sway at different rates; the lit
// side follows the world when the player looks from behind the house.
function shafts(c: Brush, w: number, h: number, rot: Rot, t: number, progress: number) {
  const strength =
    (1 - smoothstep(0.08, 0.38, progress) + smoothstep(0.57, 0.84, progress)) *
    (1 - smoothstep(0.86, 0.99, progress));
  if (strength < 0.01) return;
  c.save();
  if (progress < 0.5 !== (rot === 1)) {
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.globalAlpha *= strength;
  c.globalCompositeOperation = 'screen';
  c.transform(1, 0, 0.76, 1, 0, 0);
  const gold = c.createLinearGradient(0, 0, 0, h * 0.93);
  gold.addColorStop(0, '#ffdc8d31');
  gold.addColorStop(0.58, '#ffaa5012');
  gold.addColorStop(1, '#ff994400');
  c.fillStyle = gold;
  for (const [at, width] of [
    [0.016, 11],
    [0.039, 57],
    [0.11, 4],
    [0.155, 24],
    [0.24, 100],
    [0.35, 7],
  ] as const) {
    const x = w * at + Math.sin(at * 61 + t * 0.43) * 12;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + width, 0);
    c.lineTo(x + width * 1.6, h);
    c.lineTo(x - width * 0.56, h);
    c.fill();
  }
  c.restore();
}

// Near foliage is outside the playable lot. Keep it at the rim and pull it
// aside when the player zooms in or starts laying out the yard.
export function yardFringe(c: Brush, view: View, time: number, progress: number, strength: number) {
  const { w, h, rot } = view;
  if (strength <= 0.005) return;
  const wind = Math.sin(time * 0.82) * 0.026 + Math.sin(time * 1.57) * 0.012;
  const light = 1 - 0.52 * smoothstep(0.83, 1, progress);
  c.save();
  c.translate(view.x, view.y);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.globalAlpha = strength;
  const zoom = Math.max(0, view.zoom - 0.69);
  const retreat = Math.min(115, 77 * zoom);
  shafts(c, w, h, rot, time, progress);
  // A far crown, a nearer fork, and grass below the lens.
  bough(
    c,
    rot ? 'forest_stands_oak' : 'forest_stands_beech',
    -40 - retreat,
    94,
    -375,
    Math.PI + 0.35 + wind,
  );
  bough(c, 'forest_stands_birch', w + 62 + retreat, 104, 420, Math.PI - 0.24 + wind);
  bough(c, 'orchard_fg_branch', 5 - retreat, -112, -174, -0.35 + wind * 1.7);
  bough(c, 'forest_stands_beech', 42 - retreat, h - 112 + retreat, 442, 0.19 + wind);
  bough(c, 'orchard_fg_grass_b', 150 - retreat, h - 93 + retreat, -112, -0.52 + wind * 2);
  // Shade the out-of-focus border, leaving the house and the build grid clear.
  const shade = c.createRadialGradient(w * 0.5, h * 0.48, h * 0.38, w * 0.5, h * 0.48, w * 0.65);
  shade.addColorStop(0, 'rgba(22,12,10,0)');
  shade.addColorStop(1, 'rgba(17,10,9,' + (0.82 - 0.29 * light) + ')');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
  c.restore();
}

export function nearLeaves(c: Brush, view: View, time: number) {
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
