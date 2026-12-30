// One of them gets to him before the key turns: a hand on his shoulder, then the others. He is facing his own lock when
// it happens, so that is where it is seen. Nobody finds him at his desk afterwards: the night goes past that scene.

import { clamp01, smoothstep } from '../core/math';
import { fallenDeskArm } from '../core/pictures';
import { sprite, warmArt } from '../engine/assets';
import { audio } from '../engine/audio';
import { el, magnified } from '../engine/dom';
import { calmMotion } from '../render/lighting';
import { drawArm } from './atmosphere';

/** The picture of the lock the arms are drawn over, in its own units. */
const W = 1280, H = 540;
/** Over one shoulder, over the other, then past his side: where the fingers close, how the arm leans, when it comes. */
const HANDS = [
  { key: 'finale_hands_b', tip: { x: 872, y: 128 }, lean: -.6, at: .1 },
  { key: 'finale_hands_a', tip: { x: 392, y: 150 }, lean: .56, at: .7 },
  { key: 'finale_hands_c', tip: { x: 640, y: 236 }, lean: .05, at: 1 },
] as const;
const REACH_SECONDS = .3;
/** The words are read, then the night closes over the lock. */
const DARK = { from: 1.35, to: 2.1 } as const;

/** Called while the key is still being tried, so that the arms are decoded by the time they are needed. */
export const prepareHands = (night: number): Promise<void> => warmArt(HANDS.map(hand => fallenDeskArm(hand.key, night)));

/** Lays the arms over the lock. The frame to draw: true once it is dark. */
export function caughtAtLock(field: HTMLElement, night: number): (dt: number) => boolean {
  const still = calmMotion();
  const canvas = el('canvas', { class: 'lock-hands' });
  // As sharp as the stage itself, which is drawn at no more than two pixels for one.
  const dense = Math.min(2, Math.max(1, field.clientWidth * magnified(field) * (window.devicePixelRatio || 1) / W));
  canvas.width = Math.round(W * dense);
  canvas.height = Math.round(H * dense);
  canvas.setAttribute('aria-hidden', 'true');
  (field.querySelector('.stove-return') ?? field).append(canvas);
  const ctx = canvas.getContext('2d');
  audio.play('scuffle', .8);
  audio.play('snarl', .7);
  let t = 0, cried = false;
  return dt => {
    t += dt;
    if (!cried && t >= HANDS[2].at) {
      cried = true;
      audio.play('groan', .7);
      audio.play('pain', .8);
    }
    if (ctx) {
      ctx.setTransform(dense, 0, 0, dense, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = `rgba(90, 8, 4, ${.5 * smoothstep(HANDS[0].at, DARK.to, t)})`;
      ctx.fillRect(0, 0, W, H);
      for (const { key, tip, lean, at } of HANDS) {
        const since = t - at;
        if (since < 0) continue;
        // In fast, then closer, as the arms that reach him at his desk (finale.ts).
        const reach = still ? 1 : 1 - (1 - clamp01(since / REACH_SECONDS)) ** 3;
        const closing = still ? 0 : clamp01(since / 2);
        const tremor = still ? 0 : Math.sin(t * 31 + at * 9) * 3;
        drawArm(ctx, sprite(fallenDeskArm(key, night)), { x: tip.x + (W / 2 - tip.x) * closing * .5 + tremor, y: tip.y + 40 * closing },
          { height: 640 + 300 * closing, lean, reach, travel: 700 });
      }
      ctx.fillStyle = `rgba(4, 2, 2, ${smoothstep(DARK.from, DARK.to, t)})`;
      ctx.fillRect(0, 0, W, H);
    }
    return t >= DARK.to;
  };
}
