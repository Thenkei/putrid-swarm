import { HOUSE_CENTER, PROPS } from '../core/map';
import { calmMotion } from './lighting';
import { clamp01, hash2, smoothstep } from './noise';
import { TH, TW, type Rot } from './projection';
import { DEPTH_SORTED_TREES } from './scenery';
import { groundTerrainAt } from './terrainfield';
import { windAt } from './wind';

const COLORS = ['#d98a2b', '#c9561f', '#e0b23a', '#a8662a', '#8f3b1c'] as const;

export interface YardLeaf {
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly size: number;
  readonly angle: number;
  readonly turning: number;
  readonly alpha: number;
  readonly colour: number;
}

const crownHeight = { apple: 111, oak: 135, bush: 39 } as const;
const yardCrowns = PROPS.flatMap(prop => prop.kind === 'apple' || prop.kind === 'oak' || prop.kind === 'bush'
  ? [{ x: prop.x + prop.w / 2, y: prop.y + prop.h / 2, height: crownHeight[prop.kind] }] : []);
const edgeCrowns = DEPTH_SORTED_TREES.filter(tree => !tree.key.includes('fir') && tree.row === 0)
  .map(tree => ({ x: tree.gx, y: tree.gy, height: tree.h * .73 }));

const sources = Array.from({ length: 30 }, (_, index) => {
  const crown = index < 18 ? yardCrowns[index % yardCrowns.length]!
    : edgeCrowns[Math.floor((index - 18 + .5) * edgeCrowns.length / 12)]!;
  const dx = HOUSE_CENTER.x - crown.x, dy = HOUSE_CENTER.y - crown.y;
  const distance = Math.hypot(dx, dy);
  const period = 8.3 + hash2(index, 1, 23) * 4.2;
  return { ...crown, period, start: hash2(index, 2, 23) * period, inwardX: dx / distance, inwardY: dy / distance };
});

/** A loose leaf skips on hard ground and stays close to the impact on grass or litter. */
export function settleLeaf(leaf: YardLeaf, age: number, alongX: number, alongY: number, linger: number): YardLeaf {
  const terrain = groundTerrainAt(leaf.x, leaf.y);
  const hard = terrain === 'gravel' || terrain === 'path';
  const phase = clamp01(age / (hard ? .34 : .20));
  const slide = (1 - (1 - phase) ** 2) * (hard ? 1 : .4);
  const hop = 4 * phase * (1 - phase) * (hard ? 4.1 : 1.65);
  return { ...leaf, x: leaf.x + alongX * slide, y: leaf.y + alongY * slide, height: hop,
    angle: leaf.angle + slide * .44, turning: leaf.turning + (.94 - leaf.turning) * phase,
    alpha: leaf.alpha * (1 - smoothstep(.62 * linger, linger, age)) };
}

/** Accumulate the push of the gust since release, in wind-seconds. A dying
 * gust slows a leaf without pulling it back towards the branch. Integrating
 * between fixed samples keeps the path independent of frame rate and seeks. */
export function leafDrift(released: number, age: number, x: number, y: number, trait: number): number {
  let drift = 0, from = windAt(released, x, y, trait, 0);
  for (let second = 0; second < age; second++) {
    const to = windAt(released + second + 1, x, y, trait, 0);
    const dt = Math.min(1, age - second);
    drift += dt * (from + .5 * dt * (to - from));
    from = to;
  }
  return drift;
}

/** One yard clock and the same gust that bends the branches, sampled along each fall. */
export function* fallingLeaves(time: number): Generator<YardLeaf> {
  if (calmMotion()) return;
  for (const [i, source] of sources.entries()) {
    const cycle = Math.floor((time + source.start) / source.period);
    const released = cycle * source.period - source.start;
    const age = time - released;
    const trait = hash2(i, cycle, 25);
    const fall = (1.3 + source.height * .020) * (.8 + .44 * trait);
    const linger = 2.8 + trait * .95;
    if (age >= fall + linger) continue;

    const t = Math.min(age, fall), progress = t / fall;
    const drift = leafDrift(released, t, source.x, source.y, trait);
    const bank = t * (2.8 + trait) + i;
    const flutter = Math.sin(bank) * .32 * Math.sin(progress * Math.PI);
    const gust = t * .16 + .58 * drift + flutter;
    const spread = hash2(i, cycle, 63) - .5;
    const alongX = .65 * gust + source.inwardX * (.38 + t * .34) - source.inwardY * spread;
    const alongY = -.60 * gust + source.inwardY * (.38 + t * .34) + source.inwardX * spread;
    const leaf: YardLeaf = {
      x: source.x + alongX, y: source.y + alongY,
      height: Math.max(0, source.height * (1 - progress ** 1.34) + Math.sin(t * 3.9 + i) * 6 * progress * (1 - progress)),
      size: 2.6 + hash2(i, 3, 25) * 1.85, angle: i + t * (1.1 + 1.7 * trait) + .45 * Math.cos(bank),
      turning: .22 + .78 * Math.abs(Math.sin(bank)),
      alpha: .88 * smoothstep(0, .34, age), colour: i,
    };
    yield age < fall ? leaf : settleLeaf(leaf, age - fall, alongX / fall * .38, alongY / fall * .38, linger);
  }
}

export function paintLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, leaf: YardLeaf, zoom: number, rot: Rot): void {
  const size = leaf.size * zoom;
  ctx.save();
  ctx.globalAlpha *= leaf.alpha;
  ctx.translate(x, y);
  ctx.scale(1, TH / TW + (1 - TH / TW) * smoothstep(0, 12, leaf.height));
  ctx.rotate(leaf.angle + rot * Math.PI);
  ctx.scale(1, leaf.turning);
  ctx.fillStyle = COLORS[leaf.colour % COLORS.length]!;
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(-size * .40, -size * .76, size * .29, -size * .34);
  ctx.lineTo(size, -.08 * size);
  ctx.quadraticCurveTo(size * .28, size * .76, -size, 0);
  ctx.fill();
  ctx.strokeStyle = '#61392385';
  ctx.lineWidth = Math.max(.54, size * .16);
  ctx.beginPath();
  ctx.moveTo(-size * 1.21, size * .12);
  ctx.lineTo(size * .51, -size * .04);
  ctx.stroke();
  ctx.restore();
}
