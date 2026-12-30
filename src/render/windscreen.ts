import { sprite } from '../engine/assets';
import { drawPlate } from '../scenes/common';
import { smoothstep } from './noise';

export const WINDSCREEN_ART = ['plate_drive_cabin', 'finale_hands_a', 'finale_hands_b', 'finale_hands_c'] as const;

// Reflected in the windshield, then right up against it. The scene and its recap share the last frame.
export function drawWindscreen(ctx: CanvasRenderingContext2D, progress: number): void {
  drawPlate(ctx, 'plate_drive_cabin');
  ctx.save();
  ctx.fillStyle = 'rgba(49, 12, 4, .38)';
  ctx.fillRect(0, 0, 1280, 720);
  const hands = [
    ['b', 280, 156, -.44], ['a', 965, 60, .46], ['c', 667, 173, -.13],
    ['a', 115, 222, .41], ['b', 1140, 180, -.37],
  ] as const;
  hands.forEach(([key, x, y, angle], i) => {
    const hand = sprite('finale_hands_' + key);
    if (!hand) return;
    const t = smoothstep(i * .15, i * .15 + .35, progress);
    ctx.save();
    ctx.translate(x, y + 700 * (1 - t));
    ctx.rotate(angle);
    ctx.drawImage(hand.img, -hand.w * .65, 0, hand.w * 1.3, hand.h * 1.3);
    ctx.restore();
  });
  ctx.restore();
}
