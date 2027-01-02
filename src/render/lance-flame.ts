import { smoothstep } from './noise';
import { PORCH_AHEAD, PORCH_BURST_SECONDS, PORCH_RESIDUE_SECONDS, porchFlame, porchPose, type PorchBurst } from './porch-flame';

/** What the oven's dial gives at the end of the lance: wide open, on the first notch, and between 0 and 1, where there is no notch. */
export type LanceFire = 'crown' | 'pilot' | 'spit';

/** The burner wired to the end of the lance, on the paintings of the kitchen (1280x540): the middle of its rim, and half its width and depth. */
const RIM = { x: 824.5, y: 260, w: 20, h: 6.5 } as const;
/** The flame leaves the burner over its edge, between the lavender and the copper pan. */
const LIP = { x: 807, y: 256 } as const, AWAY = { x: 700, y: 184 } as const;
const PORTS = 14;

/** When each breath of gas leaves the lance, and how large it burns: it coughs twice, then it spits. */
const COUGHS: readonly (readonly [at: number, size: number])[] = [[0, .15], [.42, .2]];
const SPIT = { from: 1.1, to: 2.4, every: .15, size: .42 } as const;
const BREATHS: readonly (readonly [at: number, size: number])[] = [
  ...COUGHS,
  ...Array.from({ length: Math.round((SPIT.to - SPIT.from) / SPIT.every) }, (_, i) => [SPIT.from + i * SPIT.every, SPIT.size * (1 - .09 * Math.sin(i * 2.4))] as const),
];
/** The second the lance starts to spit. */
export const SPITS_AT = SPIT.from;

/** How long the gas is left on, and how long it takes to go out. */
const ON = { crown: 1.9, pilot: 2.3 } as const, GOES_OUT = .22;
/** Seconds until nothing is left of it, smoke included. */
export const LANCE_SECONDS: Readonly<Record<LanceFire, number>> = { crown: ON.crown + GOES_OUT, pilot: ON.pilot + GOES_OUT, spit: SPIT.to + PORCH_RESIDUE_SECONDS };

/** How high the gas burns: it takes with a start, settles, and goes down when the dial is turned off. */
function gas(fire: 'crown' | 'pilot', at: number): number {
  const taken = smoothstep(0, .09, at) * (1 + .55 * Math.exp(-at * 7));
  return taken * (1 - smoothstep(ON[fire], ON[fire] + GOES_OUT, at));
}

/** How much the fire lights the kitchen, 0 to 1. */
export function lanceLight(fire: LanceFire, at: number): number {
  if (at <= 0) return 0;
  if (fire !== 'spit') return gas(fire, at) * (.97 + .03 * Math.sin(at * 13));
  let light = 0;
  for (const [from, size] of BREATHS) {
    const age = at - from;
    if (age > 0) light = Math.max(light, smoothstep(0, .07, age) * (1 - smoothstep(.26, .62, age)) * Math.min(1, size / SPIT.size));
  }
  return light * (.93 + .07 * Math.sin(at * 31) * Math.sin(at * 11));
}

/** One tongue of gas: blue, paler at its heart, standing on (x, y). */
function tongue(ctx: CanvasRenderingContext2D, x: number, y: number, high: number, wide: number, lean: number, tip?: string): void {
  const shape = (size: number, rise: number): void => {
    const top = y - high * rise, w = wide * size;
    ctx.beginPath();
    ctx.moveTo(x - w * .7, y);
    ctx.bezierCurveTo(x - w * 1.25, y - high * rise * .4, x + lean - w * .3, y - high * rise * .66, x + lean, top);
    ctx.bezierCurveTo(x + lean + w * .3, y - high * rise * .66, x + w * 1.25, y - high * rise * .4, x + w * .7, y);
    ctx.closePath();
  };
  shape(1, 1);
  const body = ctx.createLinearGradient(0, y, 0, y - high);
  body.addColorStop(0, '#2f5fd0');
  body.addColorStop(.55, '#3f86ee');
  body.addColorStop(1, tip ?? '#6db4ffb0');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#1a2f7c9c';
  ctx.lineWidth = .7;
  ctx.stroke();
  shape(.5, .52);
  ctx.fillStyle = '#d4f3ffe0';
  ctx.fill();
}

function crown(ctx: CanvasRenderingContext2D, at: number): void {
  const high = gas('crown', at);
  if (high <= 0) return;
  // From the back of the rim to the front, so that the nearer tongues stand before the others.
  const ports = Array.from({ length: PORTS }, (_, i) => (i + .5) / PORTS * Math.PI * 2).sort((a, b) => Math.sin(a) - Math.sin(b));
  for (const angle of ports) {
    const near = (Math.sin(angle) + 1) / 2;
    const waver = Math.sin(at * 9 + angle * 5) * .05 + Math.sin(at * 23 + angle * 3) * .03;
    tongue(ctx, RIM.x + Math.cos(angle) * RIM.w, RIM.y + Math.sin(angle) * RIM.h, (12.5 + 3 * near) * high * (1 + waver), 2.7 + .5 * near, Math.cos(angle) * 1.6);
  }
}

function pilot(ctx: CanvasRenderingContext2D, at: number): void {
  const high = gas('pilot', at);
  if (high <= 0) return;
  const draught = Math.sin(at * 3.1) * 1.2 + Math.sin(at * 7.7) * .6;
  tongue(ctx, RIM.x - 7, RIM.y + RIM.h * .8, 11.5 * high * (1 + .07 * Math.sin(at * 11)), 2.5, draught, '#ffc765d8');
}

/** The flame at the end of the lance, `at` seconds after the match, in the pixels of the painting. */
export function drawLance(ctx: CanvasRenderingContext2D, fire: LanceFire, at: number): void {
  if (at <= 0 || at >= LANCE_SECONDS[fire]) return;
  ctx.save();
  if (fire === 'crown') {
    crown(ctx, at);
  } else if (fire === 'pilot') {
    pilot(ctx, at);
  } else {
    const bursts: PorchBurst[] = [];
    for (const [from, size] of BREATHS) {
      const age = at - from;
      if (age <= 0 || age >= PORCH_RESIDUE_SECONDS) continue;
      const wander = Math.sin(from * 9) * 5;
      bursts.push({ age, aim: PORCH_AHEAD, wind: -.5, contacts: [], pose: porchPose(LIP, { x: AWAY.x, y: AWAY.y + wander }, size) });
    }
    porchFlame(ctx, PORCH_AHEAD, bursts, PORCH_BURST_SECONDS, false);
  }
  ctx.restore();
}
