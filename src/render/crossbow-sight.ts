// What the cameras show of the crossbow: the marks of the selector over whoever a bolt can take, the bolt crossing
// the feed, its impact, and the bolts left standing in a neighbour.

import { NEIGHBOUR_BOLTS, type Enemy } from '../core/night';
import { figureHeight } from './infected';
import { project, type View } from './projection';

export interface Point {
  readonly x: number;
  readonly y: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A ring of the sight. Dark-shadowed so it reads on lamp-lit grass and on black alike. */
export function drawReticle(ctx: CanvasRenderingContext2D, point: Point, radius: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** A bolt standing in a body or in the ground: a dark shaft and two pale fletchings, leaning back toward the house. */
function drawPlantedBolt(ctx: CanvasRenderingContext2D, at: Point, scale: number): void {
  const length = 22 * scale;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(-0.5);
  ctx.strokeStyle = '#2a2016';
  ctx.lineWidth = Math.max(1.5, 2.4 * scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, length);
  ctx.stroke();
  ctx.fillStyle = '#d9cfb4';
  ctx.beginPath();
  ctx.moveTo(0, length - 7 * scale);
  ctx.lineTo(-4 * scale, length + 1 * scale);
  ctx.lineTo(0, length - 1 * scale);
  ctx.lineTo(4 * scale, length + 1 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Where the `n`-th bolt (0 or 1) stands in a figure whose feet are at `foot`, `height` tall; `unit` scales the side offset. */
function plantedBoltAt(foot: Point, height: number, n: number, unit = 1): Point {
  return { x: foot.x + (3 - n * 7) * unit, y: foot.y - height * (0.58 - n * 0.12) };
}

/** Figures are small on a camera: the bolts in them are drawn a little larger to be seen at all. */
const FEED_BOLT_SCALE = 1.3;

/**
 * The bolts standing in whoever carries them on a camera feed, over the picture so the night's grade does not
 * swallow a dark shaft. `drawn` is what the feed has just painted, where it painted it.
 */
export function drawPlantedBolts(ctx: CanvasRenderingContext2D, view: View, drawn: readonly Enemy[]): void {
  const carrying = drawn.filter((e) => e.alive && (e.bolt?.hits ?? 0) > 0);
  if (carrying.length === 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  for (const e of carrying) {
    const foot = project(view, e.x, e.y);
    const h = figureHeight(e.type) * view.zoom;
    for (let n = 0; n < Math.min(NEIGHBOUR_BOLTS, e.bolt?.hits ?? 0); n++) {
      const at = plantedBoltAt(foot, h, n, view.zoom);
      const scale = view.zoom * FEED_BOLT_SCALE;
      // A pale edge round the shaft: a dark bolt in a dark coat is lost on a camera at night.
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.rotate(-0.5);
      ctx.strokeStyle = 'rgba(236,224,196,0.85)';
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.5, 2.4 * scale) + 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 22 * scale);
      ctx.stroke();
      ctx.restore();
      drawPlantedBolt(ctx, at, scale);
    }
  }
  ctx.restore();
}

/** The CCTV retains a short trace after the simulation has registered contact. */
const FEED_BOLT_SECONDS = 0.23;
export const FEED_IMPACT_SECONDS = 0.7;

/** The bolt crossing a camera's picture from the opening to whoever it is for, `age` seconds after it left. */
export function drawFeedBolt(ctx: CanvasRenderingContext2D, from: Point, to: Point, age: number): void {
  if (age < 0 || age >= FEED_BOLT_SECONDS) return;
  const t = age / FEED_BOLT_SECONDS;
  const trail = 1 - (1 - t) ** 2;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 4;
  ctx.lineWidth = lerp(3, 1, t);
  const wake = ctx.createLinearGradient(lerp(from.x, to.x, trail), lerp(from.y, to.y, trail), to.x, to.y);
  wake.addColorStop(0, 'rgba(255,215,145,.05)');
  wake.addColorStop(.72, '#dfc7a6');
  wake.addColorStop(1, '#ffefc0');
  ctx.strokeStyle = wake;
  ctx.globalAlpha = (1 - t) ** 1.4;
  ctx.beginPath();
  ctx.moveTo(lerp(from.x, to.x, trail), lerp(from.y, to.y, trail));
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.restore();
}

/** Where the bolt went in: a ring that opens and fades, so the hit reads on a camera from across the yard. */
export function drawImpact(ctx: CanvasRenderingContext2D, at: Point, age: number, scale: number, still = false, staysUp = false): void {
  if (age < 0 || age >= FEED_IMPACT_SECONDS) return;
  const t = still ? 0.4 : 1 - (1 - age / FEED_IMPACT_SECONDS) ** 2;
  const color = staysUp ? '#edba72' : '#f1ead3';
  ctx.save();
  ctx.globalAlpha = still ? .9 : 1 - age / FEED_IMPACT_SECONDS;
  const radius = (7 + t * 9) * scale;
  drawReticle(ctx, at, radius, color);
  const spread = radius + 3 * scale;
  ctx.lineWidth = Math.max(1.3, scale * 1.55);
  ctx.strokeStyle = color;
  ctx.beginPath();
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    ctx.moveTo(at.x + x * radius * .55, at.y + y * radius * .55);
    ctx.lineTo(at.x + x * spread * .8, at.y + y * spread * .8);
  }
  ctx.stroke();
  ctx.restore();
}

/** The full sight over the one chosen on a camera, bright while choosing and amber once Hugo has gone for him. */
export function drawPickMark(ctx: CanvasRenderingContext2D, at: Point, radius: number, state: 'chosen' | 'locked'): void {
  const color = state === 'chosen' ? '#ffdb85' : '#e0a24f';
  const r = radius + 3;
  ctx.save();
  // A dark ring under the sight, so it stands out of a huddle of figures as well as off the grass.
  ctx.strokeStyle = 'rgba(8,7,6,0.75)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  drawReticle(ctx, at, r, color);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    ctx.moveTo(at.x + dx * (r + 3), at.y + dy * (r + 3));
    ctx.lineTo(at.x + dx * (r + 11), at.y + dy * (r + 11));
  }
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(at.x - 1.5, at.y - 1.5, 3, 3);
  ctx.restore();
}

/** Width of a tick above a head, and the least room between two ticks in a row. */
export const TICK_WIDTH = 10;
const TICK_GAP = 15;

/** Match the drawn row of pointers before falling back to body geometry. */
export function pickTickAt(point: Point, ticks: ReadonlyMap<number, Point>): number | null {
  for (const [id, at] of ticks) {
    if (Math.abs(point.x - at.x) < TICK_GAP / 2 && point.y >= at.y - 12 && point.y <= at.y + 3) return id;
  }
  return null;
}

/**
 * Where the ticks above the heads go: over each head, except where heads crowd together, there the ticks of that
 * huddle stand in a row centred over it, in `order` (the order ← → walk), so each one can be told and counted.
 */
export function spreadTicks(heads: readonly { readonly id: number; readonly x: number; readonly y: number }[], order: readonly number[]): Map<number, Point> {
  const rank = (id: number): number => {
    const at = order.indexOf(id);
    return at < 0 ? order.length + id : at;
  };
  const sorted = [...heads].sort((a, b) => a.x - b.x || rank(a.id) - rank(b.id));
  const huddles: (typeof heads[number])[][] = [];
  for (const head of sorted) {
    const last = huddles[huddles.length - 1];
    const lastHead = last?.[last.length - 1];
    if (last && lastHead && head.x - lastHead.x < TICK_GAP) last.push(head);
    else huddles.push([head]);
  }
  const placed = new Map<number, Point>();
  for (const huddle of huddles) {
    const inOrder = [...huddle].sort((a, b) => rank(a.id) - rank(b.id));
    const centre = huddle.reduce((sum, h) => sum + h.x, 0) / huddle.length;
    const top = Math.min(...huddle.map((h) => h.y));
    inOrder.forEach((head, i) => placed.set(head.id, { x: centre + (i - (inOrder.length - 1) / 2) * TICK_GAP, y: top }));
  }
  return placed;
}

/** A tick above somebody else who can be picked: small and pale, a point down to the head; filled for the one chosen. */
export function drawPickTick(ctx: CanvasRenderingContext2D, at: Point, chosen: boolean): void {
  const w = TICK_WIDTH / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(at.x - w, at.y - 9);
  ctx.lineTo(at.x + w, at.y - 9);
  ctx.lineTo(at.x, at.y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(8,7,6,0.8)';
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = chosen ? '#ffdb85' : '#eaf6ed';
  ctx.fillStyle = chosen ? '#ffdb85' : 'rgba(234,246,237,0.25)';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
