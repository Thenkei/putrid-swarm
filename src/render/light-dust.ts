import { hash2, smoothstep } from './noise';

// Coordinates in the local painting. Light falls off across the shaft,
// so the grains drift into view and disappear again at its edge.
export function lightDust(ctx: CanvasRenderingContext2D, time: number, strength: number,
  top: number, drift: number, width: number, height: number, seed: number, source: 'door' | 'lamp' = 'door') {
  if (strength < .01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.transform(1, 0, drift / height, 1, top, 0);
  const opacity = ctx.globalAlpha * strength;
  if (source === 'door') {
    const beam = ctx.createLinearGradient(-width, 0, width, 0);
    beam.addColorStop(0, '#ffb75900');
    beam.addColorStop(.38, '#ffcc8345');
    beam.addColorStop(.5, '#ffe4a983');
    beam.addColorStop(.69, '#ffda9547');
    beam.addColorStop(1, '#ffc47700');
    ctx.fillStyle = beam;
    ctx.globalAlpha = opacity * .45;
    ctx.fillRect(-width, 0, 2 * width, height);
  }
  ctx.fillStyle = '#ffe4ad';
  const n = Math.min(42, Math.ceil(width * .86));
  for (let i = 0; i < n; i++) {
    const phase = hash2(i, 0, seed) * 6.28;
    const y = (hash2(i, 1, seed) + time * (.018 + .044 * hash2(i, 2, seed))) % 1;
    const across = hash2(i, 3, seed) * 2 - 1 + .21 * Math.sin(time * .92 + phase);
    const light = (1 - smoothstep(.08, .95, Math.abs(across))) * smoothstep(0, .1, y) * (1 - smoothstep(.88, 1, y));
    if (light < .025) continue;
    const r = (.0026 + .005 * hash2(i, 4, seed)) * Math.max(height, 128);
    ctx.globalAlpha = opacity * light * (.7 + .28 * Math.sin(phase + time * 3.2));
    ctx.beginPath();
    ctx.ellipse(across * width, height * y, r, r * .8, phase, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}
