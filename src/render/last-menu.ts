import plateUrl from '../assets/epic-kitchen-night-empty.webp';
import { line as L } from '../engine/i18n';
import { smoothstep } from './noise';

let kitchen: HTMLImageElement | undefined;

/** Loads the kitchen behind the menu, so that it is there from the first picture. */
export function prepareLastMenu(): Promise<void> {
  if (!kitchen) {
    kitchen = new Image();
    kitchen.src = plateUrl;
  }
  return kitchen.decode().catch(() => undefined);
}

/** A single scorched menu whirls down through the embers. A still frame for reduced motion. */
export function drawLastMenu(ctx: CanvasRenderingContext2D, seconds: number): void {
  if (!kitchen) void prepareLastMenu();
  ctx.save();
  ctx.fillStyle = '#231007';
  ctx.fillRect(0, 0, 1280, 720);
  if (kitchen?.naturalWidth) ctx.drawImage(kitchen, -210, 0, 1700, 720);
  const glow = ctx.createRadialGradient(640, 320, 30, 640, 320, 750);
  glow.addColorStop(0, '#ffb45466');
  glow.addColorStop(.52, '#bc391363');
  glow.addColorStop(1, '#1c0b09ed');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 720);
  const t = smoothstep(0, 1.8, seconds);
  ctx.translate(640 + (1 - t) * 94 * Math.sin(t * 7), 210 - 410 * (1 - t) ** 2);
  ctx.rotate(-.16 + (1 - t) * 2.4);
  ctx.shadowBlur = 28;
  ctx.shadowColor = '#1f0905';
  const paper = ctx.createLinearGradient(-84, -135, 80, 148);
  for (const [at, colour] of [[0, '#2a1005'], [.13, '#ae6125'], [.29, '#ffda8b'], [.78, '#edb168'], [.95, '#5a230f'], [1, '#27110a']] as const) paper.addColorStop(at, colour);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.moveTo(-145, -120);
  ctx.lineTo(145, -120);
  ctx.lineTo(145, 114);
  for (let x = 145; x >= -145; x -= 5) ctx.lineTo(x, 109 + Math.sin(x) * 4 - 20 * Math.sin(x * .031) ** 8);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4c2510';
  ctx.font = 'bold 24px Georgia';
  ctx.fillText(L('LE SNACK', 'SNACK BAR'), 0, -68);
  ctx.font = 'italic 21px Georgia';
  ctx.fillText(L('Après la huitième…', 'After the eighth…'), 0, -21);
  ctx.fillStyle = '#982617';
  ctx.font = 'bold italic 59px Georgia';
  ctx.fillText('STOP', 0, 45);
  ctx.rotate(-.04);
  ctx.fillRect(-94, 54, 194, 4);
  ctx.fillRect(-80, 64, 183, 3);
  ctx.restore();
  ctx.save();
  for (let i = 0; i < 80; i++) {
    const y = 735 - (i * 197 + seconds * (50 + i % 11 * 13)) % 780;
    ctx.fillStyle = i % 4 ? '#ff8b38bd' : '#ffda78';
    ctx.fillRect((i * 251) % 1280 + 13 * Math.sin(i + seconds * 2), y, 2 + i % 4, 3 + i % 6);
  }
  ctx.restore();
}
