import { lightPool } from './epic-night-light';
import { calmMotion } from './lighting';
import { hash2, smoothstep } from './noise';
import { sprite } from '../engine/assets';

// The parents' run, painted as eight keys and the eight frames between them (tools/pack-run.py): sixteen cels,
// eight to a row, the lowest paw on the ground line of each. A sheet pixel is .6 of the units the older cels are
// drawn in, and `centre` is where the crouched cel has its trunk, which the run's trunk is laid on.
// `stride` is how far the body goes in one cycle while a paw is planted, measured in the bake: the cels follow
// the ground covered at that rate, so a planted paw stays where it came down.
export const WOLF_RUN = { frames: 16, columns: 8, width: 320, height: 224, ground: 220, scale: .6, stride: 428, centre: -5.4 } as const;

/** The cel of the run after `travelled` units of ground, in the wolf's own size. */
export function wolfRunCel(travelled: number): number {
  const phase = ((travelled / WOLF_RUN.stride) % 1 + 1) % 1;
  return Math.min(WOLF_RUN.frames - 1, Math.floor(phase * WOLF_RUN.frames));
}

/** Whether a moving wolf is drawn on its run: the painted cels are there and motion is not reduced. */
export function wolfRuns(): boolean {
  return !calmMotion() && sprite('epic_wolf_run') !== undefined;
}

// Outlines stay in the cache between frames, including when the operator switches cameras.
let body: Path2D, head: Path2D;
/** A grown wolf, feet at (x, y). `travelled`, the ground it has covered in units of its own size, puts a moving
 * wolf on its run; without it, without the run's cels or with motion reduced, it stands in `pose`. */
export function wolf(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, facing: number, time: number, pose = 0, travelled?: number) {
  const run = travelled !== undefined && !calmMotion() ? sprite('epic_wolf_run')?.img : undefined;
  if (run && travelled !== undefined) {
    const { columns, width, height, ground, scale: unit, centre } = WOLF_RUN;
    const cel = wolfRunCel(travelled);
    ctx.save(); ctx.translate(x, y); ctx.scale(scale * facing, scale);
    ctx.drawImage(run, cel % columns * width, Math.floor(cel / columns) * height, width, height,
      centre - width * unit / 2, -ground * unit, width * unit, height * unit);
    ctx.restore();
    return;
  }
  const sheet = sprite('epic_pack_art')?.img;
  if (sheet) {
    // The feet line up at y=491 in each painted cel. A small breath stays anchored there.
    const breath = 1 + Math.sin(time * 1.8) * .009;
    ctx.save(); ctx.translate(x, y); ctx.scale(scale * facing, scale * breath);
    ctx.drawImage(sheet, pose * 384, 0, 384, 505, -58, -147.3, 115.2, 151.5);
    ctx.restore();
    return;
  }
  body ??= new Path2D('M-22 -91 Q-13 -117 4 -113 L16 -96 27 -69 37 -39 32 -29 23 -41 12 -65 9 -42 24 -18 21 -4 32 0 10 0 7 -15 -6 -29 -20 -12 -22 -2 -42 0 -37 -8 -32 -11 -34 -24 -20 -49 -26 -66 -42 -47 -50 -28 -56 -25 -53 -49 -37 -81 Z');
  head ??= new Path2D('M-15 10 -20 -15 -16 -30 -7 -20 1 -35 9 -19 17 -12 31 -7 26 2 12 7 0 15 Z');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * facing, scale);
  const fur = ctx.createLinearGradient(-28, -105, 30, -18);
  fur.addColorStop(0, '#71807b'); fur.addColorStop(.3, '#3e4b4b'); fur.addColorStop(.65, '#252c2c'); fur.addColorStop(1, '#181e20');
  ctx.fillStyle = fur;
  ctx.strokeStyle = '#252d30';
  ctx.lineWidth = 1.6;
  ctx.fill(body); ctx.stroke(body);
  ctx.save(); ctx.clip(body);
  for (let i = 0; i < 96; i++) {
    const fx = -49 + hash2(i, 2, 18) * 85, fy = -111 + hash2(i, 3, 5) * 107;
    ctx.strokeStyle = i % 3 ? '#9eaba642' : '#0c171a80';
    ctx.beginPath(); ctx.moveTo(fx,fy);ctx.quadraticCurveTo(fx+2,fy+3,fx-2,fy+6);ctx.stroke();
  }
  ctx.restore();
  ctx.translate(-2, -107);
  ctx.rotate(.1 + .16 * Math.sin(time * 1.8));
  ctx.fill(head); ctx.stroke(head);
  ctx.fillStyle = '#98a398'; ctx.beginPath(); ctx.moveTo(-8,-16); ctx.lineTo(7,-17); ctx.lineTo(20,-9); ctx.lineTo(8,-6); ctx.fill();
  ctx.fillStyle = '#e7dc9b'; ctx.fillRect(10, -12, 3, 2); ctx.fillStyle = '#0e1618'; ctx.fillRect(26,-8,5,3);
  ctx.restore();
}

// The cub's bound, painted as six keys and filled in between (tools/gait-inbetween.py): sixteen cels, eight to a
// row, its lowest paw on the ground line of each. A cel is half the size of the pack sheet's paintings.
const CUB_RUN = { frames: 16, columns: 8, width: 192, height: 152, ground: 148, scale: .56, boundsPerSecond: 3 };

/** The pale tail tip and the bent rear hocks distinguish the pup from either adult. */
export function cub(ctx: CanvasRenderingContext2D, x: number, facing: number, time: number, running: boolean, lift = 0) {
  const stride = Math.sin(time * (running ? 13 : 5));
  const airborne=Math.min(1,lift/65);
  lightPool(ctx,x,339,32-16*airborne,6-2*airborne,'#11161cbb');
  const run = running && !calmMotion() && lift <= 32 ? sprite('epic_cub_run')?.img : undefined;
  if (run) {
    const { frames, columns, width, height, ground, scale, boundsPerSecond } = CUB_RUN;
    const phase = ((time * boundsPerSecond) % 1 + 1) % 1, cel = Math.floor(phase * frames);
    // The cels carry the reach and the gathering themselves: what is left to add is the small rise of each bound.
    const bound = (1 - airborne) * Math.sin(Math.PI * phase) ** 2;
    ctx.save(); ctx.translate(x, 338 - lift - 3.4 * bound);
    ctx.scale(facing, 1);
    ctx.drawImage(run, cel % columns * width, Math.floor(cel / columns) * height, width, height,
      -width * scale / 2, -ground * scale, width * scale, height * scale);
    ctx.restore();
    return;
  }
  const sheet = sprite('epic_pack_art')?.img;
  if (sheet) {
    const strideFrame = running ? (calmMotion() ? 1 : Math.floor(time * 9) % 3) : 2;
    // The first cel is the long bound, all four paws off the ground.
    const frame = lift>32 ? 0 : strideFrame;
    const breath = !running && !calmMotion() ? 1 + Math.sin(time * 3.2) * .015 : 1;
    // The middle stride lands ten source pixels lower than the other two.
    const footY = frame === 1 ? 200 : 190;
    const bound = running && !calmMotion() ? (1-airborne)*Math.abs(Math.sin(time * 9.4)) : 0;
    ctx.save(); ctx.translate(x, 338 - lift - 3.4 * bound);
    ctx.scale(facing * (1 + .025 * bound), breath * (1 - .035 * bound));
    ctx.rotate(-.026 * bound);
    ctx.drawImage(sheet, frame * 384, 534, 384, 222, -53, -footY * .28, 107.52, 62.16);
    ctx.restore();
    return;
  }
  ctx.save(); ctx.translate(x,338 - lift); ctx.scale(facing,1);
  const rise = running ? Math.abs(stride) * 2 : 0;
  ctx.translate(0,-rise);
  ctx.lineCap = 'round';ctx.lineJoin = 'round';
  for(let i=0;i<4;i++) {
    const rear=i<2, near=i%2===0, hip=rear?-16:13;
    const step=(near===rear?stride:-stride)*(running?8:3);
    ctx.strokeStyle=near?'#545c59':'#303b3a';ctx.lineWidth=near?5:4;
    ctx.beginPath();ctx.moveTo(hip,-21);
    ctx.lineTo(hip+(rear?-5:3)+step/2,-10);
    ctx.lineTo(hip+step,-2+rise);ctx.lineTo(hip+step+3,-2+rise);ctx.stroke();
  }
  ctx.save();ctx.translate(-18,-23);ctx.rotate(.16*stride);
  ctx.fillStyle='#545e5d';ctx.fill(new Path2D('M3 -4 Q-8 -8 -17 -1 Q-28 4 -37 -2 Q-34 9 -26 11 Q-15 11 4 2 Z'));
  ctx.fillStyle='#d7d5c0';ctx.fill(new Path2D('M-26 2 Q-32 2 -37 -2 Q-34 8 -27 10 L-29 6 -24 7 Z'));ctx.restore();
  const coat=ctx.createLinearGradient(0,-48,0,-12);
  coat.addColorStop(0,'#a7aba0');coat.addColorStop(.43,'#737e79');coat.addColorStop(1,'#3e4847');ctx.fillStyle=coat;
  ctx.fill(new Path2D('M-23 -17 Q-30 -35 -12 -37 Q6 -36 11 -40 L14 -46 21 -46 26 -41 25 -28 Q22 -11 0 -11 Q-16 -10 -23 -17 Z'));
  ctx.save();ctx.translate(18,-37);ctx.rotate(.07*Math.sin(time*3));
  ctx.fillStyle='#818a7f';ctx.fill(new Path2D('M-12 -3 L-10 -18 -4 -14 3 -24 8 -14 13 -11 18 -5 27 -3 23 2 12 5 7 12 -4 10 Z'));
  ctx.fillStyle='#d2d1b9';ctx.fill(new Path2D('M4 -4 L14 -4 19 -1 25 -2 21 3 11 6 5 11 5 5 -2 7 Z'));
  ctx.fillStyle='#152326';ctx.fillRect(10,-8,3,2);ctx.fillRect(24,-4,3,3);
  ctx.restore();ctx.restore();
}

/** On the last watch the already rescued cub crosses the near side of this same gate. */
export function homewardPack(ctx: CanvasRenderingContext2D, seconds: number, still: boolean) {
  const approach = still ? Number(seconds >= 1.45) : smoothstep(.28, 2.6, seconds);
  const adultX = 166, feet = 368;
  lightPool(ctx, adultX - 22, feet - 6, 104, 23, '#d4bc824e');
  lightPool(ctx, adultX, feet, 69, 10, '#081214b0');
  wolf(ctx, adultX, feet, 1.52, 1, still ? 0 : seconds, approach > .78 ? 1 : 0);
  const pupX = 338 - 92 * approach;
  const running = !still && approach > 0 && approach < .99;
  ctx.save();
  ctx.translate(pupX, feet + 10 - 4 * approach);
  ctx.scale(.87, .87); ctx.translate(0, -338);
  cub(ctx, 0, -1, still ? 0 : seconds, running);
  ctx.restore();
}
