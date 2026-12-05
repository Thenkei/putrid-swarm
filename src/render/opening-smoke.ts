import { sprite } from '../engine/assets';
import { soften } from './soften';

let texture: HTMLCanvasElement | undefined;

/** Match the illustrated breath in the opening and the haze that clears onto the yard. */
export function openingSmoke(): HTMLCanvasElement | undefined {
  if (texture) return texture;
  const smoke = sprite('fx_smoke');
  if (!smoke) return;
  // Soften the sharp gameplay sprite once so it blends with the light in the illustrations.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(smoke.img, 14, 14, 116, 116);
  soften(canvas, 6);
  ctx.globalCompositeOperation = 'source-in';
  const light = ctx.createLinearGradient(10, 0, 130, 130);
  light.addColorStop(0, '#f2dfbe');
  light.addColorStop(1, '#bcae9c');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 144, 144);
  texture = canvas;
  return texture;
}
