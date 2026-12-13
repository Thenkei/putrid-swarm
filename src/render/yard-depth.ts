import { sprite } from '../engine/assets';
import { paintedSource } from './painted-pixel';
import { smoothstep } from './noise';
import type { Point, Rot, View } from './projection';
import { paintLeaf } from './yard-leaves';

type Brush = CanvasRenderingContext2D;

// Vector paths in the two 760px paintings. Keep the masonry, hinged doors and
// window openings fixed. The tiled overhangs and the stack stand above them.
const roofs = [
  {
    tiles: 'M0 318 L193 136 L204 111 L493 21 L515 49 L592 76 L742 255 L409 360 L218 155 L25 335 Z',
    stack: 'M508 0 H624 V146 L566 165 L511 117 Z',
    porch: 'M133 472 L196 401 L355 437 L316 506 Z M424 461 L674 372 L760 446 L511 526 Z',
  },
  {
    tiles: 'M0 340 L186 155 L197 143 L520 37 L760 320 L421 439 L204 200 L27 357 Z',
    stack: 'M235 0 H363 V95 L241 131 Z',
    porch: 'M131 469 L179 413 L318 449 L268 509 Z',
  },
] as const;

export const STACK_TRAVEL = 21;
const offsets = [12, STACK_TRAVEL, 6] as const;

export function tileOffset(look?: Point) {
  return { x: -(look?.x ?? 0) * offsets[0], y: -(look?.y ?? 0) * offsets[0] * .65 };
}
const relief = new WeakMap<CanvasImageSource, HTMLCanvasElement[]>();
function separate(image: CanvasImageSource, rot: Rot, w: number, h: number) {
  const cached = relief.get(image);
  if (cached) return cached;
  const { tiles, stack, porch } = roofs[rot];
  const layers = [tiles + (rot ? '' : stack), stack, porch].map((path, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = i === 1 ? 170 : i === 2 ? 530 : 448;
    const c = canvas.getContext('2d')!;
    c.clip(new Path2D(path));
    c.drawImage(image, 0, 0, w, h);
    return canvas;
  });
  relief.set(image, layers);
  return layers;
}

// The stack moves furthest. The rear slope is between the viewer and the stack.
export function roofRelief(c: Brush, rot: Rot, image: CanvasImageSource, w: number, h: number, look: Point) {
  const layers = separate(image, rot, w, h);
  function lift(index: 0 | 1 | 2) {
    const amount = offsets[index];
    const { x, y } = index === 0 ? tileOffset(look) : { x: -look.x * amount, y: -look.y * amount * .65 };
    const count = Math.ceil(Math.max(Math.abs(x), Math.abs(y)) / 3);
    for (let i = 1; i <= count; i++) c.drawImage(layers[index]!, (x * i) / count, (y * i) / count);
  }
  if (rot) lift(1);
  lift(0);
  if (!rot) lift(1);
  lift(2);
}

// Test only the additional silhouette, after the fixed wall and roof have missed.
export function hitsOverhang(
  image: CanvasImageSource,
  rot: Rot,
  w: number,
  h: number,
  look: Point,
  x: number,
  y: number,
) {
  if (y > 550 || x < -STACK_TRAVEL || x > w + STACK_TRAVEL || y < -STACK_TRAVEL) return false;
  return separate(image, rot, w, h).some((layer, i) => {
    const shift = offsets[i]!;
    return paintedSource(
      layer,
      (x + shift * look.x) / w,
      (y + shift * look.y * 0.65) / layer.height,
      w / layer.height,
      128,
    );
  });
}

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
function shafts(c: Brush, w: number, h: number, rot: Rot, t: number, progress: number, look: number) {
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
  c.transform(1, 0, 0.76, 1, look * 28, 0);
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
// aside when the player moves there, zooms in or starts laying out the yard.
export function yardFringe(c: Brush, view: View, time: number, progress: number, strength: number) {
  const { w, h, rot, look } = view;
  if (!look || strength <= 0.005) return;
  const x = look.x,
    y = look.y;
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
  shafts(c, w, h, rot, time, progress, x);
  // A far crown, a nearer fork with a much faster travel, and grass below the lens.
  bough(
    c,
    rot ? 'forest_stands_oak' : 'forest_stands_beech',
    -40 - x * 40 - retreat,
    94 - y * 30,
    -375,
    Math.PI + 0.35 + wind,
  );
  bough(c, 'forest_stands_birch', w + 62 - x * 47 + retreat, 104 - y * 36, 420, Math.PI - 0.24 + wind);
  bough(c, 'orchard_fg_branch', 5 - x * 95 - retreat, -112 - y * 64, -174, -0.35 + wind * 1.7);
  bough(c, 'forest_stands_beech', 42 - x * 69 - retreat, h - 112 - y * 55 + retreat, 442, 0.19 + wind);
  bough(c, 'orchard_fg_grass_b', 150 - x * 116 - retreat, h - 93 - y * 75 + retreat, -112, -0.52 + wind * 2);
  // Shade the out-of-focus border, leaving the house and the build grid clear.
  const shade = c.createRadialGradient(w * 0.5, h * 0.48, h * 0.38, w * 0.5, h * 0.48, w * 0.65);
  shade.addColorStop(0, 'rgba(22,12,10,0)');
  shade.addColorStop(1, 'rgba(17,10,9,' + (0.82 - 0.29 * light) + ')');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
  c.restore();
}

export function nearLeaves(c: Brush, view: View, time: number, lookX: number) {
  c.save();
  c.beginPath();
  c.rect(view.x, view.y, view.w, view.h);
  c.clip();
  for (let i = 0; i < 10; i++) {
    const k = i * 7.91;
    const depth = 0.3 + (i % 5) * 0.18;
    const t = (time * (0.116 + depth * 0.087) + i * 0.59) % 1;
    const x =
      view.x + (view.w + 400) * ((i * 0.311 + t * 0.45) % 1) - 200 - 145 * depth * lookX + 35 * Math.sin(k + t * 8);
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
