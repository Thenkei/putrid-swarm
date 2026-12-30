import ampUrl from '../assets/band-amp.webp';
import drumsUrl from '../assets/band-drums.webp';
import saluteUrl from '../assets/band-salute.webp';
import { calmMotion } from './lighting';

function picture(url: string) {
  const img = new Image();
  img.src = url;
  return img;
}

export function prepareBand(duet: boolean) {
  const amp = picture(ampUrl);
  const drums = duet ? picture(drumsUrl) : null;
  const salute = duet ? picture(saluteUrl) : null;
  return {
    /** The close-up of the sticker. Left at `time`, it gives way from what was seen of it: `gone` counts the seconds since. */
    amp(ctx: CanvasRenderingContext2D, time: number, gone = 0) {
      if (!amp.naturalWidth || time < .6 || time >= 3.55) return;
      const shown = Math.min(1, (time - .6) * 4, (3.55 - time) * 3) - gone * 3;
      if (shown <= 0) return;
      ctx.save();
      ctx.globalAlpha *= shown;
      ctx.translate(-122, -173);
      ctx.scale(1.84, 1.84);
      ctx.drawImage(amp, 0, 0, 762, 506);
      // The name lives on the worn sticker, in the coordinates of the painting.
      ctx.translate(484, 311);
      ctx.rotate(.045);
      ctx.transform(1, 0, -.09, 1, 0, 0);
      ctx.textAlign = 'center';
      ctx.font = '900 62px Impact, "Arial Black", sans-serif';
      ctx.fillStyle = '#edce92';
      ctx.fillText('PUTRID', 0, -3, 212);
      ctx.fillText('SWARM', 0, 50, 212);
      ctx.fillStyle = '#34231799';
      for (let i = 1; i < 53; i++) ctx.fillRect((i * 43) % 192 - 99, (i * 29) % 104 - 51, 1 + i % 7, .8);
      ctx.restore();
    },
    window(ctx: CanvasRenderingContext2D, time: number) {
      const shot = time < 6.1 ? drums : salute;
      if (!shot?.naturalWidth || time < 3.1 || time >= 9.7) return;
      ctx.save();
      ctx.globalAlpha *= Math.min(1, (time - 3.1) * 4, (9.7 - time) * 2);
      ctx.translate(785, 280);
      ctx.rotate(-.035);
      ctx.shadowColor = '#1c0c04';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#3a2518';
      ctx.fillRect(-6, -6, 446, 300);
      ctx.shadowBlur = 0;
      ctx.drawImage(shot, 0, 0, 434, 288);
      ctx.strokeStyle = '#ffd890';
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, 434, 288);
      ctx.restore();
    },
  };
}

// Feather each beam once. The rhythm game only rotates four small, cached sprites per frame.
const beams = new Map<string, HTMLCanvasElement>();
function beam(color: string) {
  const cached = beams.get(color);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 280;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createLinearGradient(0, 0, 0, canvas.height);
  fade.addColorStop(0, color + '34');
  fade.addColorStop(.47, color + '16');
  fade.addColorStop(1, color + '00');
  ctx.fillStyle = fade;
  for (let i = 0; i < 10; i++) {
    const radius = 30 + 7 * i;
    ctx.beginPath();
    ctx.moveTo(92, 0);
    ctx.lineTo(108, 0);
    ctx.lineTo(100 + radius, canvas.height);
    ctx.lineTo(100 - radius, canvas.height);
    ctx.fill();
  }
  const halo = ctx.createRadialGradient(100, 19, 0, 100, 19, 36);
  halo.addColorStop(0, '#fffde4');
  halo.addColorStop(.24, color);
  halo.addColorStop(1, color + '00');
  ctx.fillStyle = halo;
  ctx.fillRect(64, 0, 72, 55);
  beams.set(color, canvas);
  return canvas;
}

export function drawRig(ctx: CanvasRenderingContext2D, time: number) {
  if (time < 9.73) return;
  const still = calmMotion();
  ctx.save();
  ctx.globalAlpha *= Math.min(1, (time - 9.73) / 1.2);
  ctx.strokeStyle = '#361e17';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(304, 156);
  ctx.lineTo(978, 156);
  ctx.stroke();
  ['#ffd05b', '#fc5845', '#71b0ff', '#85e688'].forEach((color, i) => {
    ctx.save();
    ctx.translate(368 + 182 * i, 166);
    ctx.rotate(.6 * Math.sin((still ? 0 : time * .92) + 2.4 * i));
    ctx.fillStyle = '#211813';
    ctx.fillRect(-20, -14, 40, 23);
    ctx.beginPath();
    ctx.ellipse(0, 7, 17, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(beam(color), -200, 6, 400, 560);
    ctx.restore();
  });
  ctx.restore();
}
