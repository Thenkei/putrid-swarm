import type { DaySign } from '../core/day-signs';
import { callerPainting } from './road-paint';
import type { Point, View } from './projection';

type Pen = CanvasRenderingContext2D;

function oval(c: Pen, color: string, x: number, y: number, w: number, h: number, angle = 0) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  c.fill();
}

/** The same coat and face Hugo can see from the road, here on foot at the gate. */
export function gateCaller(c: Pen, view: View, at: Point, mail: boolean, t: number) {
  c.save();
  c.translate(at.x, at.y + 8 * view.zoom);
  c.scale((view.rot ? -1 : 1) * view.zoom * .218, view.zoom * .218);
  oval(c, '#27190c65', 14, -3, 92, 23, -.09);
  c.translate(-106, -395);
  c.lineCap = 'round';
  for (const side of [-1, 1]) {
    const wave = side < 0 && t > 0 ? Math.max(0, Math.sin(t * .95)) ** 4 : 0;
    c.save();
    c.translate(108 + side * 33, 115);
    c.rotate(-side * (.28 + wave * (2.05 + .2 * Math.sin(t * 11))));
    for (const [width, ink] of [[36, '#281911'], [29, mail ? '#554e47' : '#9a4921']] as const) {
      c.strokeStyle = ink;
      c.lineWidth = width;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(3, 91); c.stroke();
    }
    oval(c, '#331d10', 3, 111, 14, 21);
    oval(c, '#cf9764', 2, 110, 11, 18);
    c.restore();
  }
  callerPainting(c, mail);
  c.restore();
}

/** Leave the prints on the ground, independent of the screen-space label. */
export function groundSign(c: Pen, view: View, at: Point, sign: DaySign, age: number) {
  c.save();
  c.translate(at.x, at.y + 7 * view.zoom);
  c.scale(view.zoom, view.zoom);
  if (sign.id === 'birds' && age >= 0 && age < 3) {
    // One flock lifts as the branches break. Only the feathers stay behind.
    c.fillStyle = '#271b17';
    for (let i = 0; i < 9; i++) {
      const t = age - i * .09;
      if (t <= 0) continue;
      const x = t * (70 + i * 7) - i * 9, y = -t * (108 + (i % 3) * 22);
      const wing = Math.sin(t * 16 + i) * 6;
      c.beginPath(); c.moveTo(x - 9, y + wing); c.quadraticCurveTo(x, y - 5, x + 9, y + wing);
      c.lineTo(x, y + 2); c.fill();
    }
  }
  if (sign.id === 'moon') {
    const gleam = c.createRadialGradient(0, 0, 4, 0, 0, 65);
    gleam.addColorStop(0, '#adc7e780'); gleam.addColorStop(1, '#8799b500');
    oval(c, '#91adda1f', 0, 0, 55, 24);
    c.fillStyle = gleam; c.fillRect(-65, -65, 130, 130);
  }
  c.scale(1, .53);
  c.rotate((view.rot ? Math.PI : 0) + (sign.sector === 'grange' || sign.sector === 'verger' ? .78 : -.78));
  c.fillStyle = '#362213a8';
  switch (sign.id) {
    case 'tyres':
      for (const y of [-20, -14, 14, 20]) {
        c.fillStyle = '#2c1a124f'; c.fillRect(-50, y, 100, 5);
        for (let x = -50; x < 50; x += 7) {
          c.fillStyle = '#361e17a1'; c.fillRect(x, y, 3, 4);
          c.fillStyle = '#e2a8618a'; c.fillRect(x, y + 4, 4, 1);
        }
      }
      break;
    case 'bridge':
      c.fillStyle = '#372116'; c.fillRect(-32, -4, 64, 5);
      c.fillStyle = '#d7a260'; c.fillRect(-32, -4, 62, 2);
      c.beginPath(); c.moveTo(-26, -5); c.lineTo(-7, -5); c.lineTo(19, -42); c.closePath();
      c.fillStyle = '#c04520'; c.fill(); c.strokeStyle = '#52220e'; c.stroke();
      c.fillStyle = '#ffd891'; c.fillRect(-17, -16, 11, 3);
      break;
    case 'mower':
      c.fillStyle = '#4d371a95'; c.fillRect(-46, -15, 92, 30);
      for (let i = 0; i < 38; i++) {
        oval(c, i % 2 ? '#a99945' : '#e5c769', 40 * Math.sin(i * 5), (i % 2 ? -1 : 1) * (12 + i % 11), 5, 1, i);
      }
      break;
    case 'birds':
      for (let i = 0; i < 7; i++) {
        const x = Math.sin(i * 4) * 33, y = Math.cos(i * 3) * 18;
        oval(c, '#412d20', x, y, 11, 3.8, i);
        oval(c, '#e8cea2', x, y - 2, 10, 2.7, i);
      }
      break;
    default:
      for (let i = 0; i < (sign.id === 'crowd' ? 23 : 5); i++) {
        const x = (i % 5) * 17 - 34 + Math.sin(i) * 6, y = (i % 2 ? 6 : -6) + Math.floor(i / 5) * 11 - (sign.id === 'crowd' ? 20 : 0);
        oval(c, '#ceaa69a6', x, y + 2, 7, 4, .11);
        oval(c, '#2f1e15bb', x, y, 7, 4, .11);
        if (sign.id === 'moon') for (let j = -1; j <= 1; j++) oval(c, '#281c18', x - 8, y + 3 * j, 2, 1.4);
      }
  }
  c.restore();
}
