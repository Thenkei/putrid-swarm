// What moves in a picture that does not: mist, falling leaves, dust in the light, breath, embers, and
// the small things thrown about by whatever just happened. Everything here is drawn in stage units,
// on top of a painted plate, and is purely decorative: no rule ever reads it.

import { STAGE_H, STAGE_W } from '../engine/app';
import { calmMotion } from '../render/lighting';
import { seeded, valueNoise } from '../render/noise';

export interface AtmosphereOptions {
  /** Drifting bands of mist. */
  readonly mist?: number;
  /** Leaves coming down. */
  readonly leaves?: number;
  /** Painted leaves for a picture the daylight ones have no place in: a leaf a row, a cel for each step of its roll
   * (tools/night-leaves.py). */
  readonly leafSheet?: HTMLImageElement;
  /** Dust or pollen hanging in the light. */
  readonly motes?: number;
  /** Sparks rising from a fire. */
  readonly embers?: number;
}

interface Drifter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  spin: number;
  hue: number;
}

/** A short-lived thing thrown into the air: a drop, a spark, a clod, a puff. */
interface Bit {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  age: number;
  readonly life: number;
  readonly size: number;
  readonly color: string;
  readonly gravity: number;
  /** Puffs grow and fade; the rest keep their size and fall. */
  readonly soft: boolean;
}

const LEAF_COLORS = ['#d98a2b', '#c9561f', '#e0b23a', '#a8662a', '#8f3b1c'] as const;
const LEAF_SHEET = { cels: 24, w: 40, h: 26 } as const;
const STEP = 1 / 60;
const hazeStamps = new Map<string, HTMLCanvasElement>();

/** Overlapping wisps give thin mist and colored smoke soft silhouettes at any size. */
function hazeStamp(color: string): HTMLCanvasElement {
  const cached = hazeStamps.get(color);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (const [x, y, radius] of [[62, 70, 52], [82, 50, 37], [38, 51, 35]] as const) {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(.48, color);
      gradient.addColorStop(1, 'transparent');
      ctx.globalAlpha = .65;
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }
  hazeStamps.set(color, canvas);
  return canvas;
}

export class Atmosphere {
  private readonly random = seeded(19373);
  private readonly mist: Drifter[] = [];
  private readonly leaves: Drifter[] = [];
  private readonly leafSheet: HTMLImageElement | undefined;
  private readonly motes: Drifter[] = [];
  private readonly embers: Drifter[] = [];
  private readonly bits: Bit[] = [];
  private time = 0;
  private remaining = 0;
  /** Extra wind for a moment: a clap, a saw stroke, a door. */
  private gusting = 0;

  constructor(options: AtmosphereOptions = {}) {
    const rand = (lo: number, hi: number) => this.between(lo, hi);
    this.leafSheet = options.leafSheet;
    for (let i = 0; i < (options.mist ?? 0); i++) this.mist.push({ x: rand(-200, STAGE_W), y: rand(STAGE_H * 0.3, STAGE_H * 0.78), vx: rand(6, 20), vy: 0, size: rand(360, 720), phase: rand(0, 6), spin: 0, hue: rand(0.09, 0.17) });
    for (let i = 0; i < (options.leaves ?? 0); i++) this.leaves.push(this.newLeaf(rand(-STAGE_H, STAGE_H)));
    for (let i = 0; i < (options.motes ?? 0); i++) this.motes.push({ x: rand(0, STAGE_W), y: rand(0, STAGE_H), vx: rand(-6, 6), vy: rand(-10, -2), size: rand(1, 2.6), phase: rand(0, 6), spin: rand(0.6, 1.8), hue: 0 });
    for (let i = 0; i < (options.embers ?? 0); i++) this.embers.push(this.newEmber(rand(0, STAGE_H)));
  }

  private between(lo: number, hi: number): number {
    return lo + this.random() * (hi - lo);
  }

  private newLeaf(y: number): Drifter {
    // Near leaves are bigger and faster: that is all the depth a falling leaf needs.
    const near = this.random();
    return { x: this.between(-100, STAGE_W + 100), y, vx: this.between(8, 34) * (0.6 + near), vy: this.between(26, 54) * (0.6 + near), size: 5 + near * 11, phase: this.between(0, 6), spin: this.between(-2.4, 2.4), hue: Math.floor(this.between(0, LEAF_COLORS.length)) };
  }

  private newEmber(y: number): Drifter {
    return { x: this.between(0, STAGE_W), y, vx: this.between(-14, 26), vy: this.between(-70, -24), size: this.between(1.2, 3), phase: this.between(0, 6), spin: this.between(2, 6), hue: 0 };
  }

  /** A burst of wind: leaves come loose and everything in the air is pushed along. */
  gust(strength: number): void {
    if (calmMotion()) return;
    this.gusting = Math.max(this.gusting, strength);
    for (let i = 0; i < Math.round(strength * 4); i++) this.leaves.push(this.newLeaf(this.between(-60, 0)));
    if (this.leaves.length > 60) this.leaves.splice(0, this.leaves.length - 60);
  }

  /** A breath in cold air, or smoke: a soft puff that swells and goes. */
  puff(x: number, y: number, size = 60, color = 'rgba(236, 240, 244, 0.5)', vx = 0, vy = -26): void {
    this.bits.push({ x, y, vx: vx + this.between(-8, 8), vy, age: 0, life: this.between(1.1, 1.6), size, color, gravity: 0, soft: true });
  }

  /** Things thrown: `count` of them from a point, in a fan around `angle` (radians, 0 = right, -π/2 = up). */
  spray(x: number, y: number, count: number, color: string, options: { angle?: number; spread?: number; speed?: number; size?: number; gravity?: number; life?: number } = {}): void {
    const { angle = -Math.PI / 2, spread = 1.2, speed = 320, size = 3.5, gravity = 1300, life = 0.8 } = options;
    for (let i = 0; i < count; i++) {
      const a = angle + this.between(-spread, spread) / 2;
      const v = speed * this.between(0.4, 1);
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: life * this.between(0.6, 1), size: size * this.between(0.5, 1.2), color, gravity, soft: false });
    }
    if (this.bits.length > 400) this.bits.splice(0, this.bits.length - 400);
  }

  update(dt: number): void {
    this.remaining += dt;
    const still = calmMotion();
    while (this.remaining + 1e-8 >= STEP) {
      this.remaining -= STEP;
      if (!still) this.drift(STEP);
      for (let i = this.bits.length - 1; i >= 0; i--) {
        const bit = this.bits[i]!;
        bit.age += STEP;
        if (bit.age >= bit.life) this.bits.splice(i, 1);
      }
    }
  }

  private drift(dt: number): void {
    this.time += dt;
    this.gusting = Math.max(0, this.gusting - dt * 1.4);
    const wind = 0.7 + valueNoise(this.time * .5, 0, 124) * .75 + this.gusting * 4;
    for (const band of this.mist) {
      band.x += band.vx * wind * dt;
      if (band.x - band.size > STAGE_W) band.x = -band.size;
    }
    for (const leaf of this.leaves) {
      leaf.phase += dt * 2.2;
      leaf.x += (leaf.vx * wind + Math.sin(leaf.phase) * 17) * dt;
      leaf.y += leaf.vy * (1 + this.gusting) * dt;
      if (leaf.y > STAGE_H + 30 || leaf.x > STAGE_W + 140) Object.assign(leaf, this.newLeaf(this.between(-80, -20)));
    }
    for (const mote of this.motes) {
      mote.phase += dt * mote.spin;
      mote.x += (mote.vx + 5 * (wind - .7) + Math.sin(mote.phase) * 3) * dt;
      mote.y += mote.vy * dt;
      if (mote.y < -10) mote.y = STAGE_H + 10;
      if (mote.x > STAGE_W + 10) mote.x = -10;
      if (mote.x < -10) mote.x = STAGE_W + 10;
    }
    for (const ember of this.embers) {
      ember.phase += dt * ember.spin;
      ember.x += (ember.vx + 8 * (wind - .7) + Math.sin(ember.phase) * 8) * dt;
      ember.y += ember.vy * dt;
      if (ember.y < -10) Object.assign(ember, this.newEmber(STAGE_H + 10));
    }
  }

  /** Mist: behind anything that stands in front of the picture. `shift` slides it against a camera move. */
  drawBack(ctx: CanvasRenderingContext2D, shift = 0, alpha = 1): void {
    if (alpha <= 0 || !this.mist.length) return;
    ctx.save();
    const inherited = ctx.globalAlpha * alpha;
    const mist = hazeStamp('#e2e8ec');
    for (const band of this.mist) {
      ctx.globalAlpha = band.hue * inherited * (0.8 + Math.sin(this.time * 0.3 + band.phase) * 0.2);
      ctx.drawImage(mist, band.x - band.size + shift * 0.6, band.y - band.size * 0.16, band.size * 2, band.size * 0.32);
    }
    ctx.restore();
  }

  /** A painted leaf rolls about its own rib as it comes down. */
  private paintedLeaf(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, leaf: Drifter): void {
    if (!sheet.naturalWidth) return;
    const { cels, w, h } = LEAF_SHEET, rows = sheet.naturalHeight / h, width = leaf.size * 2.5, height = width * h / w;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(sheet, Math.floor(leaf.phase * 4.2) % cels * w, leaf.hue % rows * h, w, h, -width / 2, -height / 2, width, height);
  }

  /** Everything in the air between the eye and the picture. */
  drawFront(ctx: CanvasRenderingContext2D, shift = 0, alpha = 1): void {
    if (alpha <= 0) return;
    ctx.save();
    alpha *= ctx.globalAlpha;
    const still = calmMotion();
    for (const mote of this.motes) {
      ctx.globalAlpha = alpha * (0.25 + (Math.sin(mote.phase * 2) + 1) * 0.25);
      ctx.fillStyle = '#fff3d0';
      ctx.fillRect(mote.x + shift * 0.8, mote.y, mote.size, mote.size);
    }
    for (const ember of this.embers) {
      ctx.globalAlpha = alpha * (0.4 + (Math.sin(ember.phase * 3) + 1) * 0.3);
      ctx.fillStyle = '#ffb04a';
      ctx.fillRect(ember.x, ember.y, ember.size, ember.size);
    }
    if (!still) {
      for (const leaf of this.leaves) {
        ctx.save();
        ctx.globalAlpha = alpha * Math.min(1, 0.45 + leaf.size / 20);
        ctx.translate(leaf.x + shift * (0.6 + leaf.size / 14), leaf.y);
        ctx.rotate(leaf.phase * leaf.spin * 0.5);
        if (this.leafSheet) {
          this.paintedLeaf(ctx, this.leafSheet, leaf);
          ctx.restore();
          continue;
        }
        // Seen edge-on half the time, as a tumbling leaf is.
        ctx.scale(1, 0.35 + Math.abs(Math.sin(leaf.phase * 1.3)) * 0.65);
        ctx.fillStyle = LEAF_COLORS[leaf.hue] ?? LEAF_COLORS[0];
        ctx.beginPath();
        ctx.moveTo(-leaf.size, 0);
        ctx.lineTo(-leaf.size * .3, -leaf.size * .34);
        ctx.lineTo(leaf.size * .32, -leaf.size * .31);
        ctx.lineTo(leaf.size, 0);
        ctx.lineTo(leaf.size * .1, leaf.size * .44);
        ctx.lineTo(-leaf.size * .48, leaf.size * .21);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#301d2b45';
        ctx.fillRect(-leaf.size, 0, leaf.size * 1.45, Math.max(.8, leaf.size * .07));
        ctx.restore();
      }
    }
    for (const bit of this.bits) {
      const t = bit.age / bit.life;
      // In a held frame, show a small cluster around the source so the fragments remain legible.
      const travel = still ? (bit.soft ? 0 : .016) : bit.age;
      const x = bit.x + bit.vx * travel;
      const y = bit.y + bit.vy * travel + .5 * bit.gravity * travel * travel;
      if (bit.soft) {
        const size = bit.size * (still ? .8 : .45 + t * 1.35);
        ctx.globalAlpha = alpha * (1 - t) ** 2 * .64;
        ctx.drawImage(hazeStamp(bit.color), x - size, y - size * .72, size * 2, size * 1.44);
      } else if (still) {
        const size = Math.ceil(bit.size);
        ctx.globalAlpha = alpha * (1 - t * t) * .62;
        ctx.fillStyle = bit.color;
        ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      } else {
        ctx.globalAlpha = alpha * (1 - t * t);
        ctx.fillStyle = bit.color;
        ctx.beginPath();
        const stretch = Math.min(1.8, (1 - t) * Math.hypot(bit.vx, bit.vy) / 200);
        const angle = Math.atan2(bit.vy + bit.gravity * travel, bit.vx);
        ctx.ellipse(x, y, bit.size + stretch, bit.size * .73, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

/** How far back along its own length an arm is that reaches for nothing: out of the picture. */
export const ARM_TRAVEL = 760;

/**
 * A forearm reaching into the picture, seen by its owner or by whoever it is reaching for.
 * The sprite has its fingertips at the top and the sleeve running down: `tip` is where the fingers
 * are, `lean` turns the arm about them (0 = arm straight down, negative = arm coming from the right).
 */
export function drawArm(
  ctx: CanvasRenderingContext2D,
  art: { img: CanvasImageSource; w: number; h: number } | undefined,
  tip: { x: number; y: number },
  options: { height: number; lean?: number; reach?: number; mirror?: boolean; travel?: number; alpha?: number; contact?: { x: number; y: number } },
): void {
  if (!art) return;
  const { height, lean = 0, reach = 1, mirror = false, travel = ARM_TRAVEL, alpha = 1 } = options;
  if (reach <= 0 || alpha <= 0) return;
  const width = (art.w / art.h) * height;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(tip.x, tip.y);
  ctx.rotate(lean);
  // Pulled back along its own length when not reaching: it leaves the frame the way it came in.
  ctx.translate(0, (1 - reach) * travel);
  if (mirror) ctx.scale(-1, 1);
  ctx.drawImage(art.img, -width * (options.contact?.x ?? .5), -height * (options.contact?.y ?? .04), width, height);
  ctx.restore();
}
