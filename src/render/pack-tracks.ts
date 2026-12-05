import { CLOTHESLINE } from '../core/map';
import type { PackTrail } from '../core/epics';
import { groundMatrix, type View } from './projection';

// Local ground units. Both views use the same footprint arrangements.
const sheets = new Map<PackTrail, HTMLCanvasElement>();
const width = 206, height = 191, left = -104, top = -48;

/** `wet` is a print fresh enough to catch the moon. */
export function groundPaw(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number, wet = false) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(size, size);
  const pad = new Path2D();
  pad.moveTo(-3.6, -1.7);
  pad.bezierCurveTo(-4.8, -6, -2, -5.6, -.7, -4.8);
  pad.bezierCurveTo(2.8, -6.7, 5.6, -4.5, 3.3, -1.6);
  pad.quadraticCurveTo(0, 3.6, -3.6, -1.7);
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * 2.55, dy = i === 1 || i === 2 ? 4.4 : 1.9;
    pad.moveTo(dx + 1.02, dy);
    pad.ellipse(dx, dy, 1.02, 1.85, (1.5 - i) * .22, 0, Math.PI * 2);
  }
  if (wet) {
    ctx.translate(.5, .9);
    ctx.fillStyle = '#0d1214c4'; ctx.fill(pad);
    ctx.translate(-.5, -.9);
    ctx.fillStyle = '#efe9d2'; ctx.fill(pad);
    ctx.restore();
    return;
  }
  ctx.translate(-.45, 1);
  ctx.fillStyle = '#d5b684af'; ctx.fill(pad);
  ctx.translate(.45, -1);
  ctx.fillStyle = '#342b24'; ctx.fill(pad);
  ctx.fillStyle = '#17191c';
  ctx.beginPath(); ctx.ellipse(.2, -2.8, 2.8, 1.25, .12, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function trailSheet(trail: PackTrail): HTMLCanvasElement {
  const cached = sheets.get(trail);
  if (cached) return cached;
  const sheet = document.createElement('canvas');
  sheet.width = width * 2; sheet.height = height * 2;
  const ctx = sheet.getContext('2d')!;
  ctx.scale(2, 2); ctx.translate(-left, -top);
  if (trail === 'woodland') {
    for (let row = 0; row < 3; row++) {
      const small = row === 1;
      for (let i = 0; i < (small ? 11 : 8); i++) {
        const y = i * (small ? 10 : 16) + row * 2;
        const x = (row - 1) * (14 + Math.max(0, 12 - y) * .22) + Math.sin(i * .71 + row) * 3;
        const side = i % 2 ? 1 : -1;
        groundPaw(ctx, x + side * (small ? 1.7 : 3), y, small ? .54 : .91 + row * .05, side * .15);
      }
    }
  } else {
    // Left to itself, the cub is only followed by the two adults pacing the edge.
    for (let i = 0; i < 10; i++) {
      const x = -88 + i * 18, side = i % 2 ? 1 : -1;
      groundPaw(ctx, x, 17 + Math.sin(i * .47) * 4 + side * 2.3, .87, -1.45 + side * .16);
      groundPaw(ctx, x + 5, 32 + Math.cos(i * .61) * 3 + side * 2.6, .93, 1.62 + side * .12);
    }
  }
  sheets.set(trail, sheet);
  return sheet;
}

export function paintedPackTrail(ctx: CanvasRenderingContext2D, trail: PackTrail) {
  ctx.save();
  ctx.transform(.94, .06, -.88, .72, 159, 323);
  ctx.drawImage(trailSheet(trail), left, top, width, height);
  ctx.restore();
}

export function yardPackTrail(ctx: CanvasRenderingContext2D, view: View, trail: PackTrail) {
  ctx.save(); ctx.transform(...groundMatrix(view));
  ctx.translate(CLOTHESLINE.x + .3, CLOTHESLINE.y + .9); ctx.rotate(Math.PI/2);
  ctx.scale(1 / 34, 1 / 34);
  ctx.drawImage(trailSheet(trail), left, top, width, height);
  ctx.restore();
}
