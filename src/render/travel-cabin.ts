import type { Sprite } from '../engine/assets';
import { soften } from './soften';

const WIDTH = 1280;
const HEIGHT = 720;
const HORIZON = { x: 562, y: 306 };
const cabinFrames = new WeakMap<Sprite, HTMLCanvasElement>();

function cabinFrame(art: Sprite): HTMLCanvasElement | undefined {
  const cached = cabinFrames.get(art);
  if (cached) return cached;
  const frame = document.createElement('canvas');
  frame.width = WIDTH;
  frame.height = HEIGHT;
  const ctx = frame.getContext('2d');
  if (!ctx) return undefined;
  ctx.drawImage(art.img, 0, 0, WIDTH, HEIGHT);

  // Keep the pillars, wipers and mirror fixed while the world through the glass moves.
  const glass = new Path2D();
  glass.moveTo(117, 52);
  glass.quadraticCurveTo(180, 34, 346, 35);
  glass.lineTo(1179, 44);
  glass.quadraticCurveTo(1258, 48, 1252, 120);
  glass.lineTo(1168, 463);
  glass.quadraticCurveTo(1139, 488, 1073, 479);
  glass.quadraticCurveTo(650, 492, 149, 504);
  glass.quadraticCurveTo(125, 504, 114, 461);
  glass.quadraticCurveTo(62, 237, 80, 105);
  glass.quadraticCurveTo(88, 65, 117, 52);
  glass.closePath();
  glass.roundRect(592, 32, 326, 115, 24);
  // The glass is cut out along a soft edge, so the road growing behind it never shows a second outline of the frame.
  const opening = document.createElement('canvas');
  opening.width = WIDTH;
  opening.height = HEIGHT;
  const cut = opening.getContext('2d');
  if (!cut) return undefined;
  cut.fill(glass, 'evenodd');
  soften(opening, 6);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(opening, 0, 0);
  cabinFrames.set(art, frame);
  return frame;
}

/** Push toward the bend through the glass. The older wagon drifts gently into the turn. */
export function drawDrivingCabin(ctx: CanvasRenderingContext2D, art: Sprite, progress: number, throughGlass?: () => void): void {
  const frame = cabinFrame(art);
  if (!frame) {
    ctx.drawImage(art.img, 0, 0, WIDTH, HEIGHT);
    return;
  }
  const approach = Math.min(1, Math.max(0, progress));
  const expansion = .072 * approach;
  const bend = 6 * approach * approach;
  ctx.drawImage(art.img, -HORIZON.x * expansion + bend, -HORIZON.y * expansion, WIDTH * (1 + expansion), HEIGHT * (1 + expansion));
  throughGlass?.();
  ctx.drawImage(frame, 0, 0);
}
