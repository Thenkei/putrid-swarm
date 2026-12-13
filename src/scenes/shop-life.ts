import type { LocationId } from '../core/types';
import type { Pointer } from '../engine/app';
import { audio } from '../engine/audio';
import { drawAnimal, drawSmallProp } from '../render/life-art';
import { clamp01, smoothstep } from '../render/noise';
import { contactShadow } from '../render/prop-paint';
import { platePoint } from './common';

// The clear aisle between the counter and the baskets, above the crate of records.
const mouseNest = { x: .269, y: .739 };
const crumb = { x: .455, y: .663 };
const oilTray = { x: .547, y: .783 };
// Land on the low box at the front of the cart, clear of the tape on the tall parcel.
const letterParcel = { x: .303, y: .462 };
const KEY_RING_SECONDS = 4.5;
const LETTER_START = 1.1;
const LETTER_FALL = 2.35;

/** Time in the room stops during close-up searches and conversations. */
export class ShopLife {
  private time = 0;
  private readonly keySwings = [0];
  private mouseTime = 0;
  private escape: { at: number; from: number } | null = null;
  private nearbyWork: { at: number; strength: number } | null = null;

  constructor(private readonly room: LocationId) {}

  private mouseDistance(): number {
    if (this.escape) return this.escape.from * (1 - smoothstep(0, .74, this.mouseTime - this.escape.at));
    const t = this.mouseTime % 15;
    return smoothstep(.7, 2.5, t) - smoothstep(8, 9.35, t);
  }

  private shooMouse(): void {
    const from = this.mouseDistance();
    if (!this.escape && from > .13) this.escape = { at: this.mouseTime, from };
  }

  disturbed(at: { x: number; y: number }): void {
    if (this.room === 'hardware' && this.keySwings.at(-1) !== this.time) this.keySwings.push(this.time);
    if (this.room === 'grocery') this.shooMouse();
    if (this.room === 'garage' || this.room === 'post') {
      const garage = this.room === 'garage';
      const prop = garage ? oilTray : letterParcel;
      const anchor = platePoint(garage ? 'plate_loc_garage' : 'plate_loc_post', prop.x, prop.y);
      const strength = 1 - smoothstep(45, garage ? 640 : 490, Math.hypot(anchor.x - at.x, anchor.y - at.y));
      if (strength > 0) this.nearbyWork = { at: this.time, strength };
    }
  }

  update(dt: number, pointer: Pointer, still: boolean): void {
    const before = this.time;
    this.time += dt;
    if (this.room === 'hardware') {
      const strike = (this.keySwings.at(-1) ?? -Infinity) + .26;
      if (!still && before < strike && this.time >= strike) audio.play('shop_keys', .58);
      while (this.keySwings.length && this.time - this.keySwings[0]! > KEY_RING_SECONDS) this.keySwings.shift();
    }
    if (this.room !== 'grocery' || still) return;
    this.mouseTime += dt;
    if (this.escape && this.mouseTime - this.escape.at > 4.5) {
      this.escape = null;
      this.mouseTime = 0;
    }
    if (!pointer.overCanvas || this.escape) return;
    const d = this.mouseDistance();
    const p = platePoint('plate_loc_grocery', mouseNest.x + (crumb.x - mouseNest.x) * d, mouseNest.y + (crumb.y - mouseNest.y) * d);
    if (Math.hypot(pointer.x - p.x, pointer.y - p.y) < 75) this.shooMouse();
  }

  draw(ctx: CanvasRenderingContext2D, still: boolean): void {
    ctx.save();
    if (this.room === 'garage') this.oil(ctx, still);
    if (this.room === 'hardware' || this.room === 'police') this.keys(ctx, still);
    if (this.room === 'grocery') this.mouse(ctx, still);
    if (this.room === 'post') this.letter(ctx, still);
    ctx.restore();
  }

  private oil(ctx: CanvasRenderingContext2D, still: boolean): void {
    const lip = platePoint('plate_loc_garage', .547, .653);
    const pan = platePoint('plate_loc_garage', oilTray.x, oilTray.y);
    const t = still ? 0 : (this.time + .55) % 3.2;
    contactShadow(ctx, pan.x + 9, pan.y + 12, 45, 11, -.05, .49);
    contactShadow(ctx, pan.x, pan.y + 14, 33, 6, 0, .84);
    drawSmallProp(ctx, 1, pan.x - 36, pan.y - 15, 72, 36);
    const fall = clamp01((t - 1.45) / .48);
    if (fall < 1) {
      const grow = smoothstep(.1, 1.45, t);
      const y = lip.y + (pan.y - lip.y) * fall * fall;
      ctx.fillStyle = '#332c26';
      ctx.beginPath(); ctx.ellipse(lip.x, y, 1.7 * grow + .2, 1.3 + 3.5 * grow, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b39f79'; ctx.fillRect(lip.x - .7, y - 1, 1, 1.7);
    } else if (t < 2.61) {
      const ripple = (t - 1.93) / .68;
      ctx.strokeStyle = `rgba(193,165,126,${.84 * (1 - ripple)})`; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(pan.x, pan.y + 1, 1 + 18 * ripple, 1 + 4.5 * ripple, -.04, 0, Math.PI * 2); ctx.stroke();
    }
    if (!still && this.nearbyWork) {
      const age = this.time - this.nearbyWork.at;
      for (const delay of [0, .13]) {
        const ring = (age - delay) / .56;
        if (ring <= 0 || ring >= 1) continue;
        ctx.strokeStyle = `rgba(204,179,134,${.62 * this.nearbyWork.strength * (1 - ring)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(pan.x + 5, pan.y + 1, 5 + ring * 22, 1.2 + ring * 4.8, -.04, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  private keys(ctx: CanvasRenderingContext2D, still: boolean): void {
    // The drawer handle and the third peg above the shields are already on the plates.
    const duty = this.room === 'police';
    const hook = duty ? { x: 1187, y: 119 } : { x: 1002, y: 352 };
    const swing = duty || still ? 0 : this.keySwings.reduce((rotation, at) => {
      const age = this.time - at;
      return rotation + .47 * Math.exp(-1.05 * age) * Math.sin(6.4 * age);
    }, 0);
    ctx.translate(hook.x, hook.y);
    ctx.fillStyle = '#352d23'; ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(-.06 + Math.max(-.68, Math.min(.68, swing)));
    ctx.shadowColor = '#260d04b3';
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 3;
    ctx.shadowBlur = 2;
    drawSmallProp(ctx, 2, -17, -3, 34, 44);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#392519'; ctx.fillRect(-2, -4, 4, 5);
    ctx.fillStyle = '#dfb780'; ctx.fillRect(-1, -3, 2, 1);
  }

  private mouse(ctx: CanvasRenderingContext2D, still: boolean): void {
    const t = this.mouseTime % 15;
    const d = still ? 1 : this.mouseDistance();
    const at = platePoint('plate_loc_grocery', mouseNest.x + (crumb.x - mouseNest.x) * d, mouseNest.y + (crumb.y - mouseNest.y) * d);
    const meal = platePoint('plate_loc_grocery', crumb.x + .012, crumb.y - .004);
    const fedUntil = this.escape ? this.escape.at % 15 : t;
    const eaten = still ? 0 : Math.min(2, Math.floor(Math.max(0, fedUntil - 2.5) / 2));
    for (let i = eaten; i < 3; i++) {
      ctx.fillStyle = i === 1 ? '#edd099' : '#bc8b52';
      ctx.fillRect(meal.x + i * 2.8, meal.y - i % 2 * 2, 2.8, 2);
    }
    if (d < .004) return;
    ctx.globalAlpha *= smoothstep(0, .14, d);
    contactShadow(ctx, at.x - 2, at.y - 3, 22, 5, -.11, .68);
    const run = d < .985;
    const returning = this.escape !== null || t >= 8;
    const pose = run ? 1 + Math.floor(d * 18) % 2 : still || Math.sin(t * 4.2) > -.52 ? 3 : 0;
    drawAnimal(ctx, 3, pose, at.x, at.y - (run ? 1.7 * Math.sin(d * 56) ** 2 : 0), 74, !returning);
    if (run && returning && eaten > 0) {
      ctx.fillStyle = '#eed093'; ctx.fillRect(at.x - (pose === 1 ? 29 : 24), at.y - 14, 3.4, 2.5);
    }
  }

  private letter(ctx: CanvasRenderingContext2D, still: boolean): void {
    const ledge = platePoint('plate_loc_post', .218, .33);
    const parcel = platePoint('plate_loc_post', letterParcel.x, letterParcel.y);
    const t = still ? 1 : clamp01((this.time - LETTER_START) / LETTER_FALL);
    const drift = smoothstep(0, 1, t), wave = Math.sin(Math.PI * t);
    const x = ledge.x + (parcel.x - ledge.x) * drift + 22 * wave * Math.sin(8.7 * t);
    const y = ledge.y + (parcel.y - ledge.y) * t * t - 21 * wave;
    const reaction = !still && t === 1 ? this.nearbyWork : null;
    const age = reaction ? Math.max(0, this.time - Math.max(reaction.at, LETTER_START + LETTER_FALL)) : 0;
    const flutter = reaction && age < 1.45 ? reaction.strength * Math.exp(-2.8 * age) * Math.sin(14 * age) : 0;
    const lift = Math.abs(flutter);
    ctx.translate(Math.round(x), Math.round(y));
    ctx.shadowColor = `rgba(49,23,14,${.76 * (1 - wave) * (1 - lift * .6)})`;
    ctx.shadowOffsetX = -1;
    ctx.shadowOffsetY = 1.5 + lift * 8;
    ctx.shadowBlur = 1.5 + lift * 6;
    ctx.translate(0, -Math.round(lift * 9));
    ctx.rotate(.06 + .27 * Math.sin(10 * t) * wave + .22 * flutter);
    const turn = 1 - .72 * wave * (.5 + .5 * Math.cos(17 * t));
    ctx.scale(1, turn * (1 - .24 * lift));
    drawSmallProp(ctx, 3, -21, -9, 42, 18);
  }
}
