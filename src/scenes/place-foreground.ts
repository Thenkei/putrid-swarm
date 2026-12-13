import type { LocationId } from '../core/types';
import { sprite } from '../engine/assets';
import { paintProp } from '../render/prop-paint';

type Brush = CanvasRenderingContext2D;

// Slope follows the boards of the particular drawer, door or wall the paper is pinned to.
export function pinnedPaper(id: LocationId, slope: number, lightFromLeft: boolean) {
  return paintProp(76, 80, c => {
    const receipt = id === 'grocery';
    const direction = lightFromLeft ? 1 : -1;
    c.transform(receipt ? .69 : .91, slope, .035, receipt ? 1.14 : .93, 0, 0);
    const sheet = new Path2D('M-21 -23 L-10 -22 L-8 -23 L20 -23 L19 -8 L21 -7 L20 15 L12 23 L-20 22 L-19 9 L-21 7Z');
    c.save();
    c.shadowBlur = 4;
    c.shadowColor = '#260d04c9';
    c.shadowOffsetX = direction * 3;
    c.shadowOffsetY = 5;
    const paper = c.createLinearGradient(-22 * direction, -20, 19 * direction, 18);
    paper.addColorStop(0, '#f4d89d');
    paper.addColorStop(.54, '#d7b179');
    paper.addColorStop(.57, '#eacc97');
    paper.addColorStop(1, '#b48a58');
    c.fillStyle = paper;
    c.fill(sheet);
    c.restore();
    c.strokeStyle = '#512d1d';
    c.lineWidth = .95;
    c.stroke(sheet);
    c.fillStyle = '#ffdda1';
    c.fill(new Path2D('M12 22 L11 14 L20 15Z'));
    c.strokeStyle = '#985031';
    c.lineWidth = 1.8;
    c.stroke(new Path2D('M-15 -13 L-4 -13 M-2 -13 L6 -13'));
    c.strokeStyle = '#51321ec9';
    c.lineWidth = 1.15;
    for (let i = 0; i < 5; i++) {
      const row = -7 + i * 4.7;
      c.beginPath();
      c.moveTo(-14, row);
      c.bezierCurveTo(-11, row - 2, -10, row + 2, -5 + i % 3, row);
      c.moveTo(-2 + i % 3, row);
      c.lineTo([12, 8, 15, 11, 4][i]!, row - .65);
      c.stroke();
    }
    c.fillStyle = '#4d2216';
    c.beginPath();
    c.arc(0, -19, 3.1, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#b04321';
    c.fillRect(-2, -21, 4, 3);
    c.fillStyle = '#ffcd89';
    c.fillRect(-direction, -21, 1.5, 1);
  });
}

function workLight(c: Brush) {
  c.lineJoin = 'round';
  c.strokeStyle = '#31221b';
  c.lineWidth = 3;
  c.stroke(new Path2D('M0 -63 L0 -33'));
  const shade = c.createLinearGradient(-32, 0, 32, 0);
  ['#50352a', '#b57c3e', '#e4ae61', '#73432b', '#382a24'].forEach((v, i) => shade.addColorStop(i / 4, v));
  const shell = new Path2D('M-9 -34 L9 -34 L12 -22 Q24 -19 32 -7 L33 -4 L-33 -4 L-32 -7 Q-24 -19 -12 -22Z M-18 25 L18 25 L15 30 L-15 30Z');
  c.fillStyle = shade;
  c.lineWidth = 1.65;
  c.fill(shell);
  c.stroke(shell);
  const glass = new Path2D('M-18 -4 Q-23 11 -16 25 L16 25 Q23 11 18 -4Z');
  const bulb = c.createRadialGradient(0, 9, 3, 0, 9, 22);
  bulb.addColorStop(0, '#fffad3');
  bulb.addColorStop(.65, '#ffd578');
  bulb.addColorStop(1, '#a35526');
  c.fillStyle = bulb;
  c.fill(glass);
  c.stroke(glass);
  c.stroke(new Path2D('M-7 -4 Q-10 14 -6 25 M7 -4 Q10 14 6 25 M-19 9 Q0 13 19 9 M-30 -8 L30 -8 M-11 -23 L11 -23'));
  c.strokeStyle = '#ffce80';
  c.lineWidth = .85;
  c.stroke(new Path2D('M-27 -9 L8 -9 M-14 27 L6 27 M-9 -25 L-3 -25'));
}

let lamp: ReturnType<typeof paintProp> | undefined;

export function drawForeground(c: Brush, id: LocationId, t: number, dusk: number) {
  c.save();
  if (id === 'shed') {
    const art = sprite('shed_fg_rope');
    if (art) c.drawImage(art.img, -10, -59, 115, (art.h * 115) / art.w);
  } else if (id === 'garage') {
    lamp ??= paintProp(76, 132, workLight);
    c.translate(669, 0);
    c.rotate(Math.sin(t * 1.4) * .012);
    lamp(c, 0, 110);
    const glow = c.createRadialGradient(0, 117, 6, 0, 117, 111);
    glow.addColorStop(0, '#ffdc87ad');
    glow.addColorStop(.34, '#ffb4384b');
    glow.addColorStop(1, '#ff922100');
    c.globalCompositeOperation = 'screen';
    c.globalAlpha = .62 + dusk * .28;
    c.fillStyle = glow;
    c.fillRect(-111, 6, 222, 222);
  }
  c.restore();
}
