import { clamp01, smoothstep } from '../core/math';
import { sprite } from '../engine/assets';
import { blend, felledCel, FRAME, glints, moveStride, ownGround, parent, plate, pup, risingCel, runningCel, straggler, thrownCel, WIDE, type Body, type Cel, type Shot, type Spot } from './moon-hollow';
import { wolfBreath, wolfLeapCel } from './moon-pack';
import { attending, bearing, cubListens, howlBreath, howlCel, howlingParent, howlShot, listeningCub, moonlight, MOON_HOWL } from './pack-howl';
import { drawEmbrace, REUNION_SHEET } from './moon-reunion';

/** The close-up comes in the silence after the howl, and the rest follows from there. */
const CLOSE = MOON_HOWL.over;

// The parents take the three stragglers apart, the family meets, the father howls, and they go. One clock runs it all:
// two blows each hold the picture for an instant, then the wide shot, a close one, and the wide shot again.
export const RESCUE = {
  /** Eyes open in the dark before anything moves. */
  leap: .6, hit: .95, stop: .14,
  burst: 1.2, second: 1.62,
  gather: 2.5, close: CLOSE, wide: CLOSE + 3.2, look: CLOSE + 4.45, gone: CLOSE + 5.9,
} as const;
/** Hold the family together for the notebook photograph before anyone turns for the oak. */
export const REUNION_AT = CLOSE + 1.2;

export interface RescueStart {
  readonly bodies: readonly Body[];
  readonly cub: Spot & { scale: number };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const along = (a: Spot, b: Spot, t: number): Spot => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
const apart = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.y - a.y);
const hop = (p: number) => Math.sin(Math.PI * clamp01(p));
const SECOND_STOP = RESCUE.stop * .65;
export const PACK_GONE_AT = RESCUE.gone + RESCUE.stop + SECOND_STOP;

/** The moment of the staging shown after `elapsed` seconds: each blow holds its frame. */
export function rescueMoment(elapsed: number, still = false): number {
  // Seven held pictures tell it when movement is reduced.
  if (still) return elapsed < .7 ? .5 : elapsed < 1.5 ? RESCUE.hit + .06 : elapsed < 2.6 ? RESCUE.second + .08
    : elapsed < 3.6 ? MOON_HOWL.gathered : elapsed < RESCUE.close ? MOON_HOWL.held : elapsed < RESCUE.wide ? REUNION_AT : elapsed < RESCUE.gone ? RESCUE.look + .4 : RESCUE.gone;
  const first = elapsed < RESCUE.hit ? elapsed : Math.max(RESCUE.hit, elapsed - RESCUE.stop);
  return first < RESCUE.second ? first : Math.max(RESCUE.second, first - SECOND_STOP);
}

/** Who is struck first (nearest the trunk Hugo is behind), who second (nearest the roots), who runs. */
function roles(bodies: readonly Body[]) {
  const order = bodies.map((_, i) => i).sort((a, b) => bodies[a]!.x - bodies[b]!.x);
  return { first: order[0]!, runs: order[1]!, second: order[2]! };
}

/** Where each blow lands, for whatever the scene throws up at that instant. */
export function rescueBlows(start: RescueStart): { first: Spot; second: Spot } {
  const cast = roles(start.bodies);
  const a = start.bodies[cast.first]!, b = start.bodies[cast.second]!;
  return { first: { x: a.x - 6, y: a.y - a.height * .45 }, second: { x: b.x + 4, y: b.y - b.height * .45 } };
}

/** Where the three of them stand once it is over. The cub comes to whoever came out of the arch. */
function meeting(start: RescueStart) {
  const fromLeft = start.cub.x < 540;
  return fromLeft
    ? { cub: { x: 548, y: 330 }, mother: { x: 606, y: 322 }, father: { x: 462, y: 328 }, cubFace: 1, motherFace: -1 }
    : { cub: { x: 566, y: 324 }, mother: { x: 508, y: 328 }, father: { x: 428, y: 332 }, cubFace: -1, motherFace: 1 };
}

/** The family passes behind the right-hand lip of the painted arch. */
function behindOak(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(765, 0); ctx.lineTo(755, 159);
  ctx.quadraticCurveTo(790, 211, 744, 249); ctx.lineTo(775, 290);
  ctx.lineTo(900, 325); ctx.lineTo(900, 420); ctx.lineTo(0, 420); ctx.closePath();
  ctx.clip();
}

/** The left edge of the picture the rescue ends on, in the painting: the fallen lie whole on this side of it. */
const LAST_LEFT = 300;

/** The camera of the wide shots: it throws itself at each blow, breathes out, goes up to the moon with the howl, and
 * at the end leans towards the arch. */
export function rescueShot(start: RescueStart, moment: number, from: Shot): Shot {
  const blows = rescueBlows(start), met = meeting(start);
  const onFirst: Shot = { x: blows.first.x + 20, y: blows.first.y - 6, zoom: 1.42 };
  const onSecond: Shot = { x: blows.second.x - 10, y: blows.second.y - 8, zoom: 1.34 };
  const breath: Shot = { x: 470, y: 232, zoom: 1.04 };
  const onFamily: Shot = { x: met.cub.x, y: met.cub.y - 52, zoom: 1.3 };
  if (moment >= RESCUE.wide) {
    return blend({ x: 600, y: 226, zoom: 1.12 }, { x: 716, y: 222, zoom: 1.5 }, smoothstep(RESCUE.wide + .3, RESCUE.look + .5, moment));
  }
  let shot = blend(from, { ...WIDE, zoom: 1.06 }, smoothstep(0, RESCUE.leap, moment));
  shot = blend(shot, onFirst, smoothstep(RESCUE.leap, RESCUE.hit, moment) ** 2);
  shot = blend(shot, onSecond, smoothstep(RESCUE.burst - .1, RESCUE.second, moment));
  shot = blend(shot, breath, smoothstep(RESCUE.second + .12, RESCUE.gather, moment));
  return howlShot(blend(shot, onFamily, smoothstep(RESCUE.gather + .2, RESCUE.gather + 1.5, moment)), moment);
}

/** A straggler of the rescue: where it is, the cel of its fall or its flight once it is in one, how far off the ground
 * it is, and how near the eye, for the order they are drawn in. */
interface Scattered { readonly body: Body; readonly cel: Cel | undefined; readonly lift: number; readonly y: number }

/** The three stragglers as the parents take them apart, down to the two who stay on the ground. */
export function takenApart(start: RescueStart, t: number): Scattered[] {
  const cast = roles(start.bodies);
  // Something rustles behind the trunk: all three look round, the one by the roots too late.
  const heard = clamp01((t - RESCUE.leap + .3) / .25);
  const lookingRound = (body: Body, round: number): Body =>
    ({ ...body, round: Math.max(body.round, round), away: false, stride: null, eyes: Math.max(body.eyes, clamp01(round * 2 - 1)) });

  // The one struck first is thrown on his back, nearer to the eye, and stays where he lands.
  const first = lookingRound(start.bodies[cast.first]!, heard);
  const flung = clamp01((t - RESCUE.hit) / .55), thrown = 1 - (1 - flung) ** 2, settling = clamp01((t - RESCUE.hit - .55) / .3);
  const tossed = { ...first, x: mix(first.x, Math.max(first.x + 80, LAST_LEFT + .52 * first.height), thrown), y: first.y + 20 * thrown };

  // The one nearest the roots is bowled over by whatever comes out of the arch, and pitches forward behind him.
  const second = lookingRound(start.bodies[cast.second]!, smoothstep(RESCUE.hit, RESCUE.hit + .22, t));
  const down = 1 - (1 - clamp01((t - RESCUE.second) / .5)) ** 2;
  const bowled = { ...second, x: mix(second.x, Math.max(second.x - 130, LAST_LEFT + .6 * second.height), down), y: second.y - 4 * down };

  // The last one gets up as his mates go down, and makes for the wood he came from, behind the trunk.
  const runner = lookingRound(start.bodies[cast.runs]!, heard), wood = { x: -60, y: 284, height: 86 };
  const breaks = RESCUE.second + .08, since = Math.max(0, t - breaks), fled = clamp01(since * since / (since + .25) / 1.9);
  const fleeing = { ...runner, ...along(runner, wood, fled), height: mix(runner.height, wood.height, fled) };

  const all: Scattered[] = [{
    body: tossed, lift: 44 * hop(flung), y: tossed.y - (flung > 0 ? 4 : 0),
    cel: t < RESCUE.hit ? undefined
      : thrownCel(flung < .1 ? 1 : flung < .3 ? 2 : flung < .75 ? 3 : flung < 1 ? 4 : settling < .4 ? 5 : settling < .8 ? 6 : 7),
  }, {
    body: bowled, lift: 0, y: bowled.y - (down > 0 ? 4 : 0),
    cel: t < RESCUE.second ? undefined : felledCel(Math.floor((t - RESCUE.second) / .84 * 14)),
  }];
  if (fled < 1) all.push({
    body: fleeing, lift: 0, y: fleeing.y,
    cel: t < RESCUE.hit + .12 ? undefined : t < breaks ? risingCel(Math.min(3, Math.floor((t - RESCUE.hit - .12) / .09)))
      : since < .12 ? risingCel(4 + Math.floor(since / .06)) : runningCel(ownGround(apart(runner, wood), runner.height, wood.height, fled)),
  });
  return all;
}

/** The wide shots of the rescue, in the units of the painting. */
export function drawRescue(ctx: CanvasRenderingContext2D, image: HTMLImageElement, start: RescueStart, moment: number, clock: number) {
  plate(ctx, image);
  moonlight(ctx, moment);
  const t = moment, cast = roles(start.bodies), met = meeting(start);
  const leaving = t >= RESCUE.wide, d = t - RESCUE.wide;
  const figures: { y: number; draw: () => void }[] = [];

  for (const { body, cel, lift, y } of takenApart(start, t)) figures.push({ y, draw: () => straggler(ctx, body, cel, lift) });
  const first = start.bodies[cast.first]!, second = start.bodies[cast.second]!;

  // The father comes from the left in one bound, sees the last one off, then stands guard.
  const landing = { x: first.x - 36, y: first.y + 5 }, lair = { x: -90, y: first.y + 22 };
  if (t >= RESCUE.leap) {
    const leap = clamp01((t - RESCUE.leap) / (RESCUE.hit - RESCUE.leap));
    const chase = smoothstep(RESCUE.second + .1, RESCUE.second + .55, t);
    const guard = smoothstep(RESCUE.gather - .2, RESCUE.gather + .9, t);
    const out = leaving ? smoothstep(0, 1.5, d) : 0;
    const stood = { x: landing.x + 20 - 64 * chase, y: landing.y };
    const at = along(along(along(lair, landing, leap), stood, smoothstep(RESCUE.hit, RESCUE.hit + .3, t)), met.father, guard);
    const exit = { x: 842, y: 226 }, gone = along(at, exit, out);
    // Crossing to his post and leaving, the ground he covers picks his gait and its cel.
    // He leaves his crouch for the prowl, settles upright at his post, and leaves it the same way.
    const running = out > 0 ? moveStride(apart(met.father, exit), 1.06, .56, 1.5, d, { from: 0 })
      : guard > 0 && guard < 1 ? moveStride(apart(stood, met.father), 1.06, 1.06, 1.1, t - (RESCUE.gather - .2), { from: 2, to: 0 }) : undefined;
    const lift = 78 * hop(leap) * (leap < 1 ? 1 : 0) + 26 * hop(chase) * (chase < 1 ? 1 : 0) + 9 * Math.abs(Math.sin(guard * Math.PI * 3)) * (guard < 1 ? 1 : 0)
      + 12 * Math.abs(Math.sin(out * Math.PI * 4)) * (out > 0 && out < 1 ? 1 : 0);
    const squash = leap >= 1 ? 1 - smoothstep(RESCUE.hit, RESCUE.hit + .34, t) : 0;
    const face = out > 0 || guard >= 1 ? 1 : guard > 0 ? (met.father.x > stood.x ? 1 : -1) : chase > 0 ? -1 : 1;
    const pose = out > 0 ? (Math.sin(out * 7 * Math.PI) > .2 ? 2 : 1) : guard >= 1 ? 0 : leap < 1 || t < RESCUE.second + .7 ? 2 : 1;
    const tilt = leap < 1 ? -.34 + .42 * leap : 0;
    // The bound from the lair and the short one after the runner are painted leaps, each ending on the crouch.
    const chaseEnd = RESCUE.second + .55;
    const bound = running ? undefined : leap < 1 ? wolfLeapCel(leap) : chase > 0 && chase < 1 ? wolfLeapCel(chase)
      : t < RESCUE.hit + .34 ? wolfLeapCel(1, (t - RESCUE.hit) / .34) : chase >= 1 ? wolfLeapCel(1, (t - chaseEnd) / .13) : undefined;
    const howling = howlCel('father', t);
    const { tall, lean, open } = bearing(t);
    if (howling) figures.push({ y: gone.y + .5, draw: () => howlingParent(ctx, 'father', howling, gone, 1.06, { face, tall: tall * wolfBreath(clock), lean, open }) });
    else if (out < 1) figures.push({ y: gone.y + .5, draw: () => parent(ctx, gone, 1.06 - .5 * out, face, pose, clock, lift, squash, tilt, running, bound) });
  }

  // The mother bursts out of the arch, then lowers her nose until the cub is there.
  const mouth = { x: 712, y: 248 }, strike = { x: second.x + 32, y: second.y + 4 };
  if (t >= RESCUE.burst) {
    const burst = clamp01((t - RESCUE.burst) / (RESCUE.second - RESCUE.burst));
    const settle = smoothstep(RESCUE.second + .35, RESCUE.gather + .5, t);
    const out = leaving ? smoothstep(.25, 1.8, d) : 0;
    const exit = { x: 836, y: 228 };
    const at = along(along(along(mouth, strike, burst), met.mother, settle), exit, out);
    const running = out > 0 ? moveStride(apart(met.mother, exit), .98, .5, 1.55, d - .25, { from: 1 })
      : settle > 0 && settle < 1 ? moveStride(apart(strike, met.mother), .98, .98, RESCUE.gather + .15 - RESCUE.second, t - (RESCUE.second + .35), { from: 2, to: 1 }) : undefined;
    const scale = mix(mix(.44, .98, burst), .5, out);
    const lift = 44 * hop(burst) * (burst < 1 ? 1 : 0) + 8 * Math.abs(Math.sin(settle * Math.PI * 3)) * (settle < 1 ? 1 : 0)
      + 10 * Math.abs(Math.sin(out * Math.PI * 4)) * (out > 0 && out < 1 ? 1 : 0);
    const squash = burst >= 1 ? 1 - smoothstep(RESCUE.second, RESCUE.second + .3, t) : 0;
    const face = out > 0 ? 1 : settle > .02 ? (settle < 1 ? (met.mother.x > strike.x ? 1 : -1) : met.motherFace) : -1;
    const pose = out > 0 ? (Math.sin(out * 6 * Math.PI) > .2 ? 2 : 1) : settle >= 1 ? 1 : 2;
    // Out of the arch in one painted leap, landing on the crouch.
    const bound = running ? undefined : burst < 1 ? wolfLeapCel(burst) : wolfLeapCel(1, (t - RESCUE.second) / .3);
    const raised = howlCel('mother', t);
    const { tall, lean } = attending(t);
    if (raised) figures.push({ y: at.y, draw: () => howlingParent(ctx, 'mother', raised, at, scale, { face, tall: tall * wolfBreath(clock), lean }) });
    else if (out < 1) figures.push({ y: at.y, draw: () => parent(ctx, at, scale, face, pose, clock, lift * scale, squash, 0, running, bound) });
  }

  // The cub keeps low while it lasts, runs to them, and looks back once from the mouth of the arch.
  const run = smoothstep(RESCUE.gather, RESCUE.gather + 1.05, t);
  const toArch = leaving ? smoothstep(.35, 1.25, d) : 0, slips = leaving ? smoothstep(2.05, 2.6, d) : 0;
  const looking = leaving && d >= 1.25 && d < 2.05;
  const sill = { x: 724, y: 257 };
  const cubAt = along(along(along(start.cub, met.cub, run), sill, toArch), { x: 830, y: 226 }, slips);
  const cubScale = mix(mix(mix(start.cub.scale, .86, run), .6, toArch), .44, slips);
  const cubMoving = (run > 0 && run < 1) || (toArch > 0 && toArch < 1) || (slips > 0 && slips < 1);
  const cubFace = looking ? -1 : leaving ? 1 : run > 0 && run < 1 ? (met.cub.x > start.cub.x ? 1 : -1) : run >= 1 ? met.cubFace : start.cub.x < 540 ? 1 : -1;
  const listening = cubListens(t, met.cubFace > 0);
  if (listening) figures.push({ y: cubAt.y + .2, draw: () => listeningCub(ctx, listening, cubAt, cubScale) });
  else if (slips < 1) figures.push({ y: cubAt.y + .2, draw: () => pup(ctx, cubAt, cubScale, cubFace, clock, cubMoving, run > 0 ? 0 : .8, run > 0 ? 0 : 1, looking ? d - 1.25 : undefined) });

  ctx.save();
  if (leaving) behindOak(ctx);
  for (const figure of figures.sort((a, b) => a.y - b.y)) figure.draw();
  ctx.restore();
  howlBreath(ctx, met.father, 1.06, cubAt, cubScale, t);

  // What waits in the dark is seen before it moves.
  const peer = smoothstep(.12, .45, t);
  if (t < RESCUE.leap + .1) glints(ctx, 131, 251, 5.2, peer * (1 - smoothstep(RESCUE.leap - .05, RESCUE.leap + .1, t)), '#e8b65a');
  if (t < RESCUE.burst + .1) glints(ctx, 716, 199, 4.6 + 2.2 * smoothstep(RESCUE.hit, RESCUE.burst, t), Math.max(.55, peer) * (1 - smoothstep(RESCUE.burst - .04, RESCUE.burst + .1, t)), '#e8b65a');
}

/** What is seen of the painting of the close shot, in its own 1440 pixels: as it opens, with the moon and the father on his
 * wall whole, as it ends on the two of them, and held when movement is reduced. The old gate and its chain stay out of
 * the frame: this is the clearing, seen from the ground. */
const OPENS = { x: 148, y: 6, w: 1100 }, ENDS = { x: 292, y: 137, w: 800 }, HELD = { x: 227.4, y: 92.6, w: 933.3 };
/** The camera waits for their noses to meet, and the notebook for its picture, before it goes in. */
const WAITS = .7;

/** The mother's nose comes down to the cub's, `since` seconds after the shot began; nobody moves when that is undefined. */
export function drawReunion(ctx: CanvasRenderingContext2D, painting: HTMLImageElement, since?: number) {
  ctx.fillStyle = '#0b1016'; ctx.fillRect(0, 0, FRAME.w, FRAME.h);
  if (!painting.naturalWidth) return;
  const push = since === undefined ? 0 : smoothstep(WAITS, RESCUE.wide - RESCUE.close, since);
  const from = since === undefined ? HELD : OPENS, to = since === undefined ? HELD : ENDS;
  const x = mix(from.x, to.x, push), y = mix(from.y, to.y, push), w = mix(from.w, to.w, push);
  ctx.drawImage(painting, x, y, w, w * FRAME.h / FRAME.w, 0, 0, FRAME.w, FRAME.h);
  const pieces = sprite(REUNION_SHEET);
  if (since === undefined || !pieces) return;
  ctx.save();
  ctx.scale(FRAME.w / w, FRAME.w / w);
  ctx.translate(-x, -y);
  drawEmbrace(ctx, painting, pieces, since);
  ctx.restore();
}
