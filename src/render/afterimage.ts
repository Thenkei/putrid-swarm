import { smoothstep } from '../core/math';
import { sprite } from '../engine/assets';
import type { Afterimage } from '../core/afterimage';
import { calmMotion } from './lighting';
import { hash2 } from './noise';
import type { View } from './projection';

let glass: HTMLCanvasElement | undefined;

/** Keep the Baker's good eye and the flour on his shoulders. The rest falls away in the glass. */
function reflection() {
  if (glass) return glass;
  const baker = sprite('shed_baker_lucid');
  if (!baker) return;
  const sheet = document.createElement('canvas');
  sheet.width = 462;
  sheet.height = 325;
  const c = sheet.getContext('2d');
  if (!c) return;
  c.filter = 'grayscale(1) contrast(1.45) brightness(.69)';
  c.drawImage(baker.img, 0, 0, 462, 560);
  c.filter = 'none';
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = 'rgba(25,51,46,.37)';
  c.fillRect(0, 0, 462, 325);
  const falloff = c.createRadialGradient(204, 74, 14, 215, 83, 200);
  falloff.addColorStop(0, '#0f161300');
  falloff.addColorStop(.58, '#040907ae');
  falloff.addColorStop(1, '#030906');
  c.fillStyle = falloff;
  c.fillRect(0, 0, 462, 325);
  c.globalCompositeOperation = 'destination-in';
  const fade = c.createLinearGradient(0, 88, 0, 311);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(1, '#fff0');
  c.fillStyle = fade;
  c.fillRect(0, 0, 462, 325);
  glass = sheet;
  return sheet;
}

function fog(c: CanvasRenderingContext2D, age: number, still: boolean) {
  const pulse = still ? .72 : .47 + .24 * (1 - Math.cos(age * 3.8));
  c.save();
  c.translate(600, 240);
  c.scale(1.28, 1);
  c.globalAlpha *= pulse;
  const haze = c.createRadialGradient(0, 0, 7, 0, 0, 185);
  haze.addColorStop(0, 'rgba(205,229,212,.52)');
  haze.addColorStop(.6, 'rgba(164,196,192,.35)');
  haze.addColorStop(1, 'rgba(149,173,167,0)');
  c.fillStyle = haze;
  c.fillRect(-190, -190, 380, 380);
  for (let i = 0; i < 80; i++) {
    const r = hash2(i, 1, 3) * 2.7 + .4;
    const x = hash2(i, 2, 1) * 235 - 120;
    const y = hash2(i, 3, 5) * 190 - 88 + (still ? 0 : r * age * 1.4);
    c.beginPath();
    c.ellipse(x, y, r, r * 1.3, 0, 0, 2 * Math.PI);
    c.fillStyle = '#172d293d';
    c.fill();
    c.fillStyle = '#ecfff6aa';
    c.fillRect(x - r * .6, y - r, r, r * .55);
  }
  c.restore();
  if (!still) {
    c.fillStyle = 'rgba(3,10,9,' + .95 * (1 - smoothstep(.025, .24, Math.abs(age - 2.47))) + ')';
    c.fillRect(0, 0, 900, 506);
  }
}

/** Painted before scan lines, clipped to one receiver. No UI, warning colours or hit targets. */
export function drawAfterimage(c: CanvasRenderingContext2D, view: View, image: Afterimage | undefined) {
  if (!image) return;
  const { age, kind, length } = image;
  const still = calmMotion();
  c.save();
  c.translate(view.x, view.y);
  c.scale(view.w / 900, view.h / 506);
  c.beginPath();
  c.rect(0, 0, 900, 506);
  c.clip();
  const begin = kind === 'visitor' ? .92 : 0;
  c.globalAlpha *= smoothstep(begin, begin + .65, age) * (1 - smoothstep(length - .55, length, age));
  if (kind === 'breath') fog(c, age, still);
  else {
    const portrait = reflection();
    if (portrait) {
      const double = kind === 'double';
      c.globalAlpha *= double ? .81 : .64;
      c.drawImage(portrait, double ? 278 : 466, double ? 63 : 155, double ? 800 : 550, double ? 563 : 387);
    }
  }
  c.restore();
}
