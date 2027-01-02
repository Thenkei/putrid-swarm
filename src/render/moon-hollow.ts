import { CORNERED_SECONDS, HOLLOW_OPENINGS, HOLLOW_SECONDS, hollowGaze, PAIL_STRIKES } from '../core/moon-pack';
import { clamp01, smoothstep } from '../core/math';
import { blink, breath, sway } from './alive';
import { lightPool } from './epic-night-light';
import { sprite } from '../engine/assets';
import { CRAWL_DOWN, CRAWL_SLOTS, crawlMount } from './infected-moves';
import { calmMotion } from './lighting';
import { moonlit, type SheetCel } from './moonlight';
import gait from './mob-gaits.json';
import { cub, CUB_MOVES, cubCrouchCel, cubRisingCel, heldStride, wolf, WOLF_LEAP, WOLF_SETTLE, wolfMoves, type WolfStride } from './moon-pack';
import { drawBreath, heave, REUNION_SHEET, type CubLife } from './moon-reunion';
import { hash2 } from './noise';

// The clearing of the hollow oak, in the 900 × 420 units of its painting. Everything here is a
// function of the clocks it is handed, so a paused stand-off stands still.
export type HollowRoute = 'noise' | 'track';
export interface Spot { readonly x: number; readonly y: number }
/** The point of the painting at the centre of the frame, and how close the camera is. */
export interface Shot extends Spot { readonly zoom: number }
/** The villagers of the stand-off, by the painted sheets each is drawn from: the man in the cap, the cyclist, the butcher. */
export type Villager = 'shambler' | 'runner' | 'brute';
export interface Body extends Spot {
  readonly who: Villager;
  readonly height: number;
  /** How far it has come round, from the oak (0, its back shown) to the trunk Hugo is behind (1, its face). */
  readonly round: number;
  /** Whether a turn it is in the middle of takes it back to the oak. */
  readonly away: boolean;
  /** Ground covered, in its own heights, which picks the stride; null stands planted. */
  readonly stride: number | null;
  readonly eyes: number;
}

export const FRAME = { w: 900, h: 420 } as const;
/** Between the roots, at the mouth of the arch. */
export const DEN: Spot = { x: 690, y: 262 };
/** Where Hugo's fingers are when he calls, and where the cub comes to. */
export const HAND: Spot = { x: 322, y: 372 };
/** The rim of the painted pail. */
export const PAIL: Spot = { x: 186, y: 300 };
export const WIDE: Shot = { x: 450, y: 210, zoom: 1 };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Spot, b: Spot, t: number): Spot => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
export const blend = (a: Shot, b: Shot, t: number): Shot => ({ ...between(a, b, t), zoom: mix(a.zoom, b.zoom, t) });

/** A hand-held tremor that dies with its strength: the same at the same instant. */
export function tremor(time: number, strength: number): Spot {
  return { x: strength * (.68 * Math.sin(time * 38) + .28 * Math.sin(time * 57)), y: strength * .57 * Math.sin(time * 47 + .5) };
}

/** The point the camera can really centre on: the painting always covers the frame. */
function centre(shot: Shot, zoom: number, reachX = 0, reachY = 0): Spot {
  const halfW = FRAME.w / 2 / zoom, halfH = FRAME.h / 2 / zoom;
  return { x: Math.min(FRAME.w - halfW - reachX, Math.max(halfW + reachX, shot.x)), y: Math.min(FRAME.h - halfH - reachY, Math.max(halfH + reachY, shot.y)) };
}

/** Draws through the camera, shaken or not. */
export function framed(ctx: CanvasRenderingContext2D, shot: Shot, shake: Spot, draw: () => void) {
  const zoom = Math.max(shot.zoom, 1 + 2 * Math.max(Math.abs(shake.x) / FRAME.w, Math.abs(shake.y) / FRAME.h));
  const at = centre(shot, zoom, Math.abs(shake.x) / zoom, Math.abs(shake.y) / zoom);
  ctx.save();
  ctx.translate(FRAME.w / 2 + shake.x, FRAME.h / 2 + shake.y); ctx.scale(zoom, zoom); ctx.translate(-at.x, -at.y);
  draw();
  ctx.restore();
}

/** Where a point of the painting falls in the frame of a camera at rest. */
export function onScreen(shot: Shot, spot: Spot): Spot {
  const zoom = Math.max(1, shot.zoom), at = centre(shot, zoom);
  return { x: FRAME.w / 2 + (spot.x - at.x) * zoom, y: FRAME.h / 2 + (spot.y - at.y) * zoom };
}

export function plate(ctx: CanvasRenderingContext2D, image: HTMLImageElement) {
  ctx.fillStyle = '#10171c'; ctx.fillRect(0, 0, FRAME.w, FRAME.h);
  if (image.naturalWidth) ctx.drawImage(image, 0, 0, FRAME.w, FRAME.h);
}

const OPEN_SECONDS = HOLLOW_OPENINGS.reduce((sum, [start, end]) => sum + end - start, 0);
const opened = (time: number) => HOLLOW_OPENINGS.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, time) - start), 0);

// Leader first. On the tracks the last one lags, looking back; by the pail the whole file halts when the leader listens.
const PATHS = {
  track: { from: [{ x: 338, y: 288 }, { x: 268, y: 281 }, { x: 196, y: 293 }], to: [{ x: 648, y: 275 }, { x: 604, y: 270 }, { x: 446, y: 287 }] },
  noise: { from: [{ x: 420, y: 288 }, { x: 352, y: 281 }, { x: 284, y: 293 }], to: [{ x: 648, y: 275 }, { x: 604, y: 270 }, { x: 560, y: 285 }] },
} as const;
/** The butcher leads: his is the ear to watch from the pail. The man in the cap comes last and looks back on the tracks. */
const CAST = ['brute', 'runner', 'shambler'] as const;
const HEIGHTS = [86, 82, 92] as const;
// Coming to the pail, for Hugo or back to the roots, they keep their order from right to left: nobody walks through
// anybody. Out of the hollow the cyclist, on all fours, comes lowest and nearest.
const LURED = [{ x: 486, y: 330, height: 138 }, { x: 388, y: 340, height: 150 }, { x: 276, y: 362, height: 178 }] as const;
const ON_HUGO = [{ x: 500, y: 378, height: 190 }, { x: 240, y: 416, height: 236 }, { x: 372, y: 396, height: 214 }] as const;
const ON_DEN = [{ x: 728, y: 266, height: 84 }, { x: 698, y: 275, height: 90 }, { x: 664, y: 268, height: 86 }] as const;
/** How far they walk into the clearing while it comes in sight. */
const ENTRY = 170;
const apart = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.y - a.y);

/** The three stragglers of the stand-off: `time` is their clock, `lured` how far the pail has drawn them off, `entered`
 * the seconds since the clearing came in sight, over which they walk into it. */
export function stragglers(route: HollowRoute, time: number, lured: number, entered = Infinity): Body[] {
  const clock = Math.min(time, HOLLOW_SECONDS), gaze = hollowGaze(clock);
  const noisy = route === 'noise', path = PATHS[route], drawn = smoothstep(0, 1, lured);
  // A stand-off started before they are all there finds them in place half a second later.
  const arrived = Math.max(smoothstep(.2, 2.5, entered), clamp01(clock / .5));
  // Each blow heard brings them a third of the way, facing the pail for as long as they are coming.
  const third = lured * PAIL_STRIKES % 1, coming = clamp01(third / .8) * clamp01((.98 - third) / .06);
  // On the tracks the watcher's back is the opening; by the pail the leader turning an ear is.
  const opening = hollowGaze(clock + .001) > gaze;
  const away = !noisy ? opening : coming > gaze ? third > .9 : !opening;
  return CAST.map((who, i) => {
    const watcher = i === (noisy ? 0 : 2), height = HEIGHTS[i]!, lure = LURED[i]!;
    const share = noisy ? (clock - opened(clock)) / (HOLLOW_SECONDS - OPEN_SECONDS)
      : watcher ? opened(clock) / OPEN_SECONDS : clock / HOLLOW_SECONDS;
    const from = path.from[i]!, walked = between(from, path.to[i]!, share), spot = between(walked, lure, drawn);
    // Once there, the one who watches the tracks looks back before anything else happens.
    const towards = !watcher ? 0 : noisy ? gaze : Math.min(1 - gaze, Math.max(clamp01((entered - 2.35) / .4), clock / .35));
    // The leader is the only one who listens until something has been heard, then they all do.
    const round = noisy ? Math.max(watcher ? gaze : gaze * Math.min(1, drawn * 5), coming) : towards;
    const halted = noisy ? gaze > .5 && coming <= 0 : watcher && gaze < .5;
    const grown = mix(height, lure.height, drawn);
    const paces = round > .5 ? apart(walked, lure) * drawn : ENTRY * arrived + apart(from, walked) * (1 - drawn);
    return {
      who, x: spot.x - ENTRY * (1 - arrived), y: spot.y, height: grown, round, away,
      stride: arrived >= 1 && (time <= 0 || time >= HOLLOW_SECONDS || halted) ? null : paces / grown + i * .3,
      eyes: Math.max(drawn, clamp01(towards * 2 - 1)),
    };
  });
}

/** Cornered: they leave the hollow and come for the man behind the trunk, slowly, then all at once. */
export function closing(from: readonly Body[], seconds: number): Body[] {
  return from.map((body, i) => {
    const near = clamp01((seconds - .5 - .1 * i) / (CORNERED_SECONDS - .5 - .1 * i)) ** 1.7;
    const round = Math.max(body.round, clamp01((seconds - .14 * i) / .34));
    return { ...towardsSpot(body, ON_HUGO[i]!, near), round, away: false, eyes: clamp01(round * 2 - 1) };
  });
}

/** His path barred, they fall back on the roots. */
export function fallingBack(from: readonly Body[], seconds: number): Body[] {
  return from.map((body, i) => {
    const round = Math.min(body.round, 1 - clamp01((seconds - .3 - .1 * i) / .3));
    return { ...towardsSpot(body, ON_DEN[i]!, smoothstep(.45 + .08 * i, 1.75 + .1 * i, seconds)), round, away: true, eyes: round };
  });
}

/** A body `share` of the way to another place and height, its stride counted in its own size all along. */
function towardsSpot(body: Body, to: Spot & { readonly height: number }, share: number): Body {
  return {
    ...body, ...between(body, to, share), height: mix(body.height, to.height, share),
    stride: share > 0 && share < 1 ? ownGround(apart(body, to), body.height, to.height, share) : null,
  };
}

/** Two points of light where a face is turned to the camera, or those of the `sides` it shows. */
export function glints(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, open: number, colour: string, sides: readonly number[] = [-1, 1]) {
  if (open <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, open);
  lightPool(ctx, x, y, gap * 3.4, gap * 2.1, colour + '55');
  ctx.fillStyle = colour;
  for (const side of sides) {
    ctx.beginPath(); ctx.ellipse(x + side * gap, y, gap * .42, gap * .3 * Math.min(1, open * 1.6), 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Paintings made by day, brought into the light of this wood: Hugo's arm and the grass he watches from are on the near
// side of the trunk, in its shade, and the grass goes down into the dark. The stragglers stand under the moon (moonlit).
const LIGHTS = {
  arm: { filter: 'saturate(.45) brightness(.56)', veil: '#2440593d', foot: '#1a2c3d5c' },
  grass: { filter: 'saturate(.55) brightness(.86) contrast(1.12)', veil: '#1b3a5450', foot: '#060c12a6' },
} as const;
const graded = new Map<string, HTMLCanvasElement>();
function gradedSheet(key: string, light: keyof typeof LIGHTS): HTMLCanvasElement | undefined {
  const atlas = sprite(key);
  if (!atlas) return undefined;
  const { filter, veil, foot } = LIGHTS[light];
  let out = graded.get(key + light);
  if (!out) {
    out = document.createElement('canvas');
    out.width = atlas.img.width; out.height = atlas.img.height;
    const ink = out.getContext('2d');
    if (!ink) return undefined;
    ink.filter = filter;
    ink.drawImage(atlas.img, 0, 0);
    ink.filter = 'none';
    ink.globalCompositeOperation = 'source-atop';
    const shade = ink.createLinearGradient(0, 0, 0, out.height);
    shade.addColorStop(.35, veil); shade.addColorStop(.95, foot);
    ink.fillStyle = shade;
    ink.fillRect(0, 0, out.width, out.height);
    graded.set(key + light, out);
  }
  return out;
}

/** His open hand, as this wood lights it. */
export function moonlitHand(): { img: HTMLCanvasElement; w: number; h: number } | undefined {
  const art = sprite('desk_hand_open'), img = gradedSheet('desk_hand_open', 'arm');
  return art && img && { img, w: art.w, h: art.h };
}

/** One painted cel of a straggler. `feet` is the row of its cell that stands on the ground, `mount` how far the drawing
 * is moved from there, `lies` the middle and the half-length of what is on the ground, both in standing heights. */
export interface Cel extends SheetCel {
  readonly feet: number;
  readonly mirrored?: boolean;
  readonly mount?: readonly [number, number];
  readonly lies?: readonly [number, number];
}
const standing = (w: number) => (sheet: string, index: number, mirrored = false): Cel =>
  ({ sheet, index, w, h: gait.cellHeight, feet: gait.cellHeight - gait.groundInset, mirrored });
const walkCel = standing(gait.cellWidth), blowCel = standing(gait.strikeCellWidth);
/** On all fours the cyclist's hands and knees, not his lowest ink, stand on the ground point (as in the yard). */
const crawlCel = (index: number): Cel =>
  ({ ...blowCel('mob_crawl_runner', index), mount: crawlMount('runner', index < CRAWL_SLOTS) ?? [0, 0], lies: [-.06, .6] });
/** The falls of the yard (src/render/mob-falls.json), whose last cels lie on the row the feet stood on. */
const fallCel = (sheet: string, index: number, lies: readonly [number, number] | null): Cel =>
  ({ sheet, index, w: 224, h: 144, feet: 141, ...(lies && { lies, ground: 141 }) });
/** The two who stay down, painted finer for the close picture the rescue ends on (tools/moon-fallen.py). */
const restingCel = (index: number, lies: readonly [number, number]): Cel =>
  ({ sheet: 'epic_fallen', index, w: 400, h: 200, feet: 190, ground: 190, fine: 2.5, lies });
/** Where the cyclist's feet are once he has sprung up: where his hands were. */
const SPRUNG = [-.3, .11] as const;
const gaitCel = (ground: number, stride: number) => Math.floor(ground / stride % 1 * gait.frames);

/** The man in the cap thrown on his back (tools/pack-run.py `thrown`): struck, lifted, level in the air, down, still. */
export const thrownCel = (cel: number): Cel => cel > 6 ? restingCel(1, [-.05, .46]) : fallCel('epic_thrown_shambler', cel, cel > 4 ? [-.05, .46] : null);
/** The butcher pitching forward, on his own fall of the yard (its front row), then lying as its last key has him. */
export const felledCel = (cel: number): Cel => cel > 11 ? restingCel(0, [-.04, .6]) : fallCel('mob_fall_brute', cel, cel > 7 ? [-.04, .58] : null);
/** The cyclist up off all fours: 0 to 3 raising himself on the spot, then on his feet where his hands were. */
export const risingCel = (cel: number): Cel => cel < 4 ? crawlCel(24 + cel) : { ...blowCel('mob_crawl_runner', 24 + Math.min(5, cel)), mount: SPRUNG };
/** And away at the run he has in the yard, `ground` heights from where he sprang up. */
export const runningCel = (ground: number): Cel => ({ ...walkCel('mob_gait_runner', gaitCel(ground, 1.08)), mount: SPRUNG });

// What each is painted on: its walk (and the ground one stride covers, in heights), its halt on both feet, and its
// turns, seen from behind on the way to the oak and from the front on the way to Hugo. They come round with the head
// and the chest first, the hips and the feet after: the man in the cap on the turns of the Chief's file and of the
// gate, the butcher over his shoulder (tools/butcher-glance.py) then stepping round on the spot, the cyclist rearing up
// off his hands to look and dropping again.
const PAINTED: Readonly<Record<Villager, {
  readonly stride: number;
  readonly walk: (front: boolean, cel: number) => Cel;
  readonly halt: (front: boolean) => Cel;
  readonly toHugo: readonly Cel[];
  readonly toOak: readonly Cel[];
}>> = {
  shambler: {
    stride: .78, walk: (front, cel) => walkCel('mob_gait_shambler', front ? cel : gait.frames + cel), halt: front => blowCel('mob_strike_shambler', front ? 15 : 31),
    toHugo: [walkCel('mob_file_shambler', 21), walkCel('mob_file_shambler', 22), walkCel('chief_turn_atlas', 1, true), walkCel('chief_turn_atlas', 0)],
    toOak: [walkCel('chief_turn_atlas', 0), walkCel('chief_turn_atlas', 1), walkCel('mob_file_shambler', 22), walkCel('mob_file_shambler', 21)],
  },
  brute: {
    stride: .62, walk: (front, cel) => walkCel('mob_gait_brute', front ? cel : gait.frames + cel), halt: front => blowCel('mob_strike_brute', front ? 15 : 31),
    toHugo: [walkCel('mob_glance_brute', 0), walkCel('mob_gait_brute', 12, true), walkCel('mob_gait_brute', 4)],
    toOak: [walkCel('mob_gait_brute', 4, true), walkCel('mob_gait_brute', 12, true), walkCel('mob_glance_brute', 0)],
  },
  runner: {
    stride: .65, walk: (front, cel) => crawlCel((front ? 0 : CRAWL_SLOTS) + CRAWL_DOWN + cel), halt: front => crawlCel(front ? 24 : 36),
    toHugo: [crawlCel(36), crawlCel(59), crawlCel(27), crawlCel(24)],
    toOak: [crawlCel(24), crawlCel(27), crawlCel(59), crawlCel(36)],
  },
};

/** The cel a straggler is on. With movement reduced it faces one way or the other, and no turn is played between. */
export function stragglerCel(body: Pick<Body, 'who' | 'round' | 'away' | 'stride'>, calm: boolean): Cel {
  const { stride, walk, halt, toHugo, toOak } = PAINTED[body.who], front = body.round > .5;
  if (!calm && body.round > 0 && body.round < 1) {
    const cels = body.away ? toOak : toHugo;
    return cels[Math.floor((body.away ? 1 - body.round : body.round) * cels.length)]!;
  }
  return body.stride === null ? halt(front) : walk(front, gaitCel(body.stride, stride));
}

// All three halt at once, and the rescue goes through its falls and its flight within a second. Those cels are painted over
// before they are wanted, one with each picture from the first of the clearing, under the painting of the wood: nobody
// sees them there, and the graphics card has them all the same.
const AHEAD: readonly Cel[] = [
  ...Object.values(PAINTED).flatMap(({ halt, toHugo, toOak }) => [halt(false), halt(true), ...toHugo, ...toOak]),
  ...Array.from({ length: 7 }, (_, i) => thrownCel(i + 1)), ...Array.from({ length: 13 }, (_, i) => felledCel(i)),
  ...Array.from({ length: 6 }, (_, i) => risingCel(i)), ...Array.from({ length: gait.frames }, (_, i) => runningCel(1.08 * (i + .5) / gait.frames)),
];
let painted = 0;
function paintAhead(ctx: CanvasRenderingContext2D) {
  if (painted === AHEAD.length) return;
  const art = moonlit(AHEAD[painted++]!);
  if (art) ctx.drawImage(art.img, FRAME.w / 2, FRAME.h / 2);
}

// Where the eyes are painted on the cels that look at Hugo: the point between them, from the middle of the cel and up
// from the ground, and half the gap, in the pixels of the sheets.
const EYE_GAP: Readonly<Record<Villager, number>> = { shambler: 3.4, brute: 3, runner: 2.6 };
const EYES: Readonly<Record<string, Readonly<Record<number, readonly [number, number]>>>> = {
  mob_gait_shambler: [[-19, 95], [-20, 89], [-20, 88], [-17, 96], [-17, 97], [-17, 96], [-18, 94], [-18, 93],
    [-20, 96], [-21, 92], [-23, 88], [-22, 90], [-20.5, 94], [-19, 98], [-19, 95.5], [-19, 93.5]],
  mob_strike_shambler: { 15: [-13.5, 94] },
  chief_turn_atlas: [[-17, 97], [8, 99]],
  mob_gait_brute: [[-19.5, 101], [-20, 98], [-20, 99], [-19.5, 100], [-18.5, 102], [-18.5, 100.5], [-18, 98], [-17, 101.5],
    [-17.5, 102], [-20.5, 99], [-21, 99], [-20, 100], [-19, 101], [-18.5, 100], [-18, 99], [-18, 99]],
  mob_strike_brute: { 15: [-22, 98] },
  mob_crawl_runner: { 7: [-35, 44], 8: [-46, 35.5], 9: [-57, 36], 10: [-55, 38.5], 11: [-53, 43], 12: [-54, 38.5], 13: [-55, 36.5], 14: [-53.5, 40],
    15: [-51.5, 44], 16: [-56, 39.5], 17: [-61, 36], 18: [-57, 39], 19: [-53, 42], 20: [-55, 38], 21: [-57, 35.5], 22: [-45.5, 39],
    24: [-55, 51.5], 25: [-58.5, 54], 26: [-72, 79], 27: [-75, 84] },
};

/** What stands between the eye and the far side of the clearing, along its painted edge: the trunk Hugo is behind, the
 * root that runs from it, and the pail on the root. */
const TRUNK = [[90, 0], [88, 60], [84, 100], [79, 130], [78, 150], [79, 170], [81, 200], [88, 220], [98, 245], [106, 255], [115, 263],
  [125, 270], [145, 279], [155, 283], [162, 288], [183, 288], [193, 291], [200, 299], [204, 312], [206, 420]] as const;
/** Whoever has his feet higher in the picture than the foot of the pail passes behind all of it. */
const PAIL_FOOT = 330;

/** A straggler, its feet on its spot. The rescue gives the cel of a fall or of a flight, and how far off the ground it is. */
export function straggler(ctx: CanvasRenderingContext2D, body: Body, given?: Cel, lift = 0) {
  const cel = given ?? stragglerCel(body, calmMotion()), art = moonlit(cel);
  const { height } = body, scale = height / gait.inkHeight / (cel.fine ?? 1), side = cel.mirrored ? -1 : 1;
  const [middle, reach] = cel.lies ?? [0, .25], [across, down] = cel.mount ?? [0, 0];
  ctx.save();
  if (body.x < 300 && body.y < PAIL_FOOT) {
    ctx.beginPath(); outline(ctx, [...TRUNK, [FRAME.w, FRAME.h], [FRAME.w, 0]]); ctx.clip();
  }
  lightPool(ctx, body.x + middle * height, body.y + 1, height * reach, height * (cel.ground ? .1 : .055), '#0d1011b0');
  if (art) {
    ctx.translate(body.x + across * height, body.y + down * height - lift); ctx.scale(side * scale, scale);
    if (cel.fine) ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(art.img, art.left - cel.w / 2, art.top - cel.feet);
    const eyes = EYES[cel.sheet]?.[cel.index];
    if (eyes) glints(ctx, eyes[0], -eyes[1], EYE_GAP[body.who], body.eyes, '#cfe0c6');
  }
  ctx.restore();
}

// The crouch the scenes ask for comes in steps (standing, half down, flat): the cub goes there at its own pace.
// One cub is drawn at a time; a clock that jumps (another scene, a replay) starts it where it is asked to be.
let crouching = { time: -1, shown: 0 };
function crouchShown(time: number, target: number): number {
  const dt = time - crouching.time;
  if (crouching.time < 0 || dt < 0 || dt > .5) crouching = { time, shown: target };
  else if (dt > 0) crouching = { time, shown: target + (crouching.shown - target) * Math.exp(-6 * dt) };
  return crouching.shown;
}

/** What the cub does of itself: it breathes quick and small, blinks, and its ear comes up a little after the rest of it.
 * It stopped before those it loves `greets` seconds ago: it lifts its head to them and its tail beats twice. */
function cubLife(time: number, crouch: number, greets?: number): CubLife {
  const chest = breath(time + .25 * sway(time, .17, 8), 1.8), lid = blink(time, 6, 3.4);
  const ear = 14 * smoothstep(.4, .46, crouch) + 2.5 * sway(time, .37, 3);
  if (greets === undefined) return { chest, lid, ear, head: 0, tail: 0 };
  const beats = smoothstep(.04, .14, greets) * (1 - smoothstep(.64, .78, greets));
  return { chest, lid, ear: ear + 8 * smoothstep(.3, .5, greets), head: 8 * smoothstep(.04, .26, greets), tail: beats * (5 + 13 * Math.sin((greets - .08) / .32 * Math.PI * 2)) };
}

/** The cub, feet at the given point: flattened when it hides, shivering when they are close, greeting when they are family. */
export function pup(ctx: CanvasRenderingContext2D, at: Spot, scale: number, face: number, time: number, moving: boolean, crouch = 0, shiver = 0, greets?: number) {
  if (!calmMotion() && sprite(CUB_MOVES.sheet)) {
    // Painted: the crouch eases down and up through its drawings, the shiver is the bristling one, and a cub that
    // sets off from low gets up on its own drawings before its run takes over.
    const shown = crouchShown(time, moving ? 0 : crouch);
    const pose = moving ? (shown > .08 ? cubRisingCel(shown) : undefined) : cubCrouchCel(shown, shiver > .5, time);
    ctx.save();
    ctx.translate(at.x, at.y); ctx.scale(scale, scale); ctx.translate(0, -338);
    cub(ctx, 0, face, time, moving, 0, pose, moving ? undefined : cubLife(time, shown, greets));
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(at.x + shiver * 1.3 * Math.sin(time * 43), at.y);
  ctx.scale(scale, scale * (1 - .26 * crouch)); ctx.translate(0, -338);
  cub(ctx, 0, face, time, moving);
  ctx.restore();
}

/** Where the cub is on its way from the roots to Hugo's hand, and how large it has grown in the frame. */
export function cubCrossing(gained: number): Spot & { scale: number } {
  const way = smoothstep(0, 1, gained);
  return { ...between(DEN, HAND, way), scale: mix(.72, 1.34, way) };
}

/** The ground a body has covered, in units of its own size, `share` of the way along a straight line of `distance`
 * units of the painting over which it is drawn from scale `from` to scale `to`: it shrinks as it goes off. */
export function ownGround(distance: number, from: number, to: number, share: number): number {
  return Math.abs(to - from) < 1e-6 ? distance * share / from : distance / (to - from) * Math.log((from + (to - from) * share) / from);
}

/** Where a parent is in its stride `seconds` into a move that eases from 0 to 1 over `span` seconds along a straight
 * line of `distance` units of the painting, its scale going from `from` to `to`; `ends` are the older poses it
 * leaves at the start and settles into at the end (see heldStride). */
export function moveStride(distance: number, from: number, to: number, span: number, seconds: number,
  ends: { readonly from?: number; readonly to?: number } = {}): WolfStride {
  return heldStride(s => ownGround(distance, from, to, smoothstep(0, span, s)), span, seconds, ends);
}

/** A parent: feet at the point, squashed on landing, lifted in a bound. The shadow stays on the ground.
 * A `stride` (see moveStride) puts a parent that is crossing the ground on its prowl or its run, whose paws carry it:
 * the hops and the landing squash that stand in for steps on the older cels are then left out. */
export function parent(ctx: CanvasRenderingContext2D, at: Spot, scale: number, face: number, pose: number, time: number, lift = 0, squash = 0, tilt = 0, stride?: WolfStride, leap?: number) {
  if (stride && wolfMoves(stride.gait)) lift = squash = 0;
  // A painted leap carries its own lean and landing: only the arc stays.
  if (leap !== undefined && !calmMotion() && sprite(WOLF_LEAP.sheet)) squash = tilt = 0;
  lightPool(ctx, at.x, at.y, Math.max(8, 30 - lift * .22) * scale, 5 * scale, '#0c1112a0');
  ctx.save();
  ctx.translate(at.x, at.y - lift);
  ctx.rotate(tilt * face);
  ctx.scale(1 + .12 * squash, 1 - .24 * squash);
  wolf(ctx, 0, 0, scale, face, time, pose, stride, leap);
  ctx.restore();
}

/** Darkness closing from the edges of the frame. */
export function vignette(ctx: CanvasRenderingContext2D, strength: number, colour = '4, 8, 12') {
  if (strength <= 0) return;
  const shade = ctx.createRadialGradient(FRAME.w / 2, FRAME.h / 2, FRAME.h * .28, FRAME.w / 2, FRAME.h / 2, FRAME.w * .62);
  shade.addColorStop(0, `rgba(${colour}, 0)`);
  shade.addColorStop(1, `rgba(${colour}, ${Math.min(.92, strength)})`);
  ctx.fillStyle = shade; ctx.fillRect(0, 0, FRAME.w, FRAME.h);
}

export function wash(ctx: CanvasRenderingContext2D, colour: string, alpha: number) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = colour; ctx.fillRect(0, 0, FRAME.w, FRAME.h); ctx.restore();
}

// The long grass and the nettles between the eye and the clearing, from the far ones to the near: where each is rooted,
// how tall it stands, and which way it arches (the two tufts were painted for the orchard's corners, `grass_a` to the
// right). They stop short of the pail, and go on past the frame on the side the camera leaves.
const TUFTS = [
  { key: 'orchard_fg_grass_a', x: 150, height: 112, face: 1 },
  { key: 'orchard_fg_grass_a', x: 806, height: 142, face: -1 },
  { key: 'orchard_fg_grass_b', x: 72, height: 158, face: -1 },
  { key: 'orchard_fg_grass_a', x: 1040, height: 212, face: -1 },
  { key: 'orchard_fg_grass_b', x: 906, height: 206, face: 1 },
  { key: 'orchard_fg_grass_a', x: -4, height: 226, face: 1 },
] as const;
export const TUFT_ROOT = 474;

/** They slide further than the painting when the camera moves, but never up past the foot they are cut at. Lowered
 * (`rise` 0), the longest of them is out of the frame. */
export function grassSlide(shot: Shot, rise: number): Spot {
  const y = (WIDE.y - shot.y) * 1.5 * shot.zoom + (shot.zoom - 1) * 96;
  return { x: (WIDE.x - shot.x) * 1.9 * shot.zoom, y: Math.max(FRAME.h - TUFT_ROOT, y) + (1 - rise) * 240 };
}

/** Each bends from its root in its own time. */
export function nearGrass(ctx: CanvasRenderingContext2D, shot: Shot, time: number, rise = 1) {
  const slide = grassSlide(shot, rise);
  ctx.save();
  ctx.translate(slide.x, slide.y);
  for (const [i, { key, x, height, face }] of TUFTS.entries()) {
    const art = gradedSheet(key, 'grass');
    if (!art) continue;
    const width = height * art.width / art.height;
    const bend = Math.sin(time * (.7 + hash2(i, 4, 61) * .6) + i * 2.1) * 6 / height;
    ctx.save();
    ctx.translate(x, TUFT_ROOT);
    ctx.transform(face, 0, -bend, 1, 0, 0);
    ctx.drawImage(art, -width / 2, -height, width, height);
    ctx.restore();
  }
  ctx.restore();
}

/** The stand-off and the moment it turns: the painting, whatever watches from the arch, the cub, the three stragglers. */
export interface StandoffFrame {
  readonly route: HollowRoute;
  readonly bodies: readonly Body[];
  readonly cub: Spot & { scale: number };
  readonly cubFace: number;
  readonly cubMoving: boolean;
  readonly crouch: number;
  readonly shiver: number;
  /** Seconds of the scene, for breath and blinks. */
  readonly clock: number;
  /** How open the eyes in the dark of the arch are. */
  readonly watched: number;
}

export function drawStandoff(ctx: CanvasRenderingContext2D, image: HTMLImageElement, frame: StandoffFrame) {
  paintAhead(ctx);
  plate(ctx, image);
  const blink = frame.clock % 3.7 < .13 ? .1 : 1;
  glints(ctx, 716, 199, 4.6, frame.watched * blink, '#e8b65a');
  const cast = [
    ...frame.bodies.map(body => ({ y: body.y, draw: () => straggler(ctx, body) })),
    { y: frame.cub.y, draw: () => pup(ctx, frame.cub, frame.cub.scale, frame.cubFace, frame.clock, frame.cubMoving, frame.crouch, frame.shiver) },
  ].sort((a, b) => a.y - b.y);
  for (const figure of cast) figure.draw();
}

/** The night the hollow is given up: three backs over the roots, then the dark, then who was watching. */
export function drawGivenUp(ctx: CanvasRenderingContext2D, image: HTMLImageElement, bodies: readonly Body[], seconds: number, clock: number) {
  plate(ctx, image);
  const hidden = smoothstep(1.35, 1.8, seconds);
  if (hidden < 1) pup(ctx, { x: DEN.x + 12 * smoothstep(.3, 1.2, seconds), y: DEN.y - 3 }, .72, -1, clock, false, 1, 1);
  for (const body of [...bodies].sort((a, b) => a.y - b.y)) straggler(ctx, body);
}

/** Two pairs of eyes in a black wood, coming closer with each howl. */
export function drawWatchers(ctx: CanvasRenderingContext2D, seconds: number) {
  for (const [x, y, at, grow] of [[262, 176, .25, 1], [648, 150, .95, 1.25]] as const) {
    const open = smoothstep(at, at + .35, seconds);
    const near = 1 + .9 * smoothstep(at + .5, at + 2.4, seconds);
    glints(ctx, x, y + 26 * (near - 1), 9 * grow * near, open, '#f0b04a');
  }
}

// The car parked in the yard of the house painting, from the roof rack to the bumper, as a silhouette in FRAME
// units, and its windows: a parent that passes behind it is drawn first and the car's piece of the painting over it,
// the windows only half over, so that it shows through the glass.
const CAR = [[0, 214], [72, 214], [78, 236], [104, 241], [108, 256], [150, 294], [200, 303], [236, 321], [247, 330],
  [247, 362], [238, 372], [200, 380], [190, 420], [0, 420]] as const;
const GLASS = [[0, 259], [102, 257], [143, 294], [0, 302]] as const;
function outline(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]) {
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
}

/** A drawing a parent takes at the door: how it is asked for, and where its eye and its nose are in it, from its feet and in its own size. */
interface Stance { readonly pose: number; readonly settles?: number; readonly leap?: number; readonly eye: Spot; readonly nose: Spot }
const STANCES = {
  hangs: { pose: 1, eye: { x: 30, y: -91 }, nose: { x: 36, y: -80 } },
  lifts: { pose: 1, settles: .8, eye: { x: 36.6, y: -86 }, nose: { x: 48, y: -79 } },
  juts: { pose: 1, settles: .5, eye: { x: 41.6, y: -88.4 }, nose: { x: 54, y: -84 } },
  snarls: { pose: 2, eye: { x: 37.6, y: -101.4 }, nose: { x: 51, y: -97 } },
  gathers: { pose: 2, settles: .5, eye: { x: 51, y: -71.4 }, nose: { x: 66, y: -67.5 } },
  springs: { pose: 2, leap: 1, eye: { x: 49, y: -89.5 }, nose: { x: 62.6, y: -86.4 } },
  strikes: { pose: 2, leap: 2, eye: { x: 50, y: -85.3 }, nose: { x: 63, y: -82 } },
  lands: { pose: 2, leap: 6, eye: { x: 48, y: -71.2 }, nose: { x: 62.6, y: -67.6 } },
} as const satisfies Readonly<Record<string, Stance>>;

/** A parent at the door: the way it comes, in 2.5 seconds from `start`, what it does there and from what second on, when it
 * lets a breath go and, for the one that throws itself at the wood, when it is there. The growl is heard at 3.1 and the door
 * takes the blow at 3.9. They stand face to face: if both struck they would seem to fight, so the other lets its head sink.
 * The picture is left at 4.7 and goes dark as it is, a breath before each. */
interface Mourner {
  readonly from: Spot; readonly to: Spot; readonly start: number; readonly face: 1 | -1; readonly scale: number; readonly behindCar?: boolean;
  readonly does: readonly (readonly [at: number, stance: keyof typeof STANCES])[];
  readonly breathes: readonly number[];
  readonly strikes?: number;
}
const MOURNERS: readonly Mourner[] = [
  // The first comes along the far side of the car, on the gravel between it and the house, to the foot of the steps.
  { from: { x: -70, y: 292 }, to: { x: 150, y: 300 }, start: .2, face: 1, scale: 1.02, behindCar: true, breathes: [2.84, 4.2], strikes: 3.9,
    does: [[2.7, 'hangs'], [3.06, 'lifts'], [3.14, 'juts'], [3.22, 'snarls'], [3.74, 'gathers'], [3.84, 'springs'], [3.9, 'strikes'], [4.05, 'lands'], [4.2, 'snarls']] },
  { from: { x: 640, y: 344 }, to: { x: 318, y: 302 }, start: .7, face: -1, scale: .96, breathes: [3.42, 4.52],
    does: [[3.2, 'snarls'], [4.1, 'juts'], [4.2, 'lifts'], [4.3, 'hangs']] },
];
/** The second a picture of it held still shows: both are there, and neither has moved yet. */
const AT_REST = 3.4;

/** What a parent is drawn in at a second, once it is there. Without its own sheet a drawing is the older one it stands for, and that one has its eye elsewhere. */
function stanceOf({ does }: Mourner, t: number, still: boolean): Stance {
  let name: keyof typeof STANCES = still ? 'hangs' : does[0]![1];
  if (!still) for (const [at, next] of does) if (t >= at) name = next;
  const stance: Stance = STANCES[name];
  const own = stance.leap !== undefined ? sprite(WOLF_LEAP.sheet) : stance.settles === undefined || sprite(WOLF_SETTLE.sheet);
  return own ? stance : stance.pose === 1 ? STANCES.hangs : STANCES.snarls;
}

/** Where a parent's feet are at a second, and how far off the ground: it draws back, goes up against the door and comes
 * down. It reaches no further than the door, for the other stands right behind it. */
function feetOf({ from, to, start, face, strikes = Infinity }: Mourner, t: number): Spot & { readonly lift: number } {
  const at = between(from, to, smoothstep(start, start + 2.5, t));
  if (t < strikes - .2) return { ...at, lift: 0 };
  const back = smoothstep(strikes - .2, strikes - .1, t) * (1 - smoothstep(strikes - .08, strikes, t));
  const thrown = smoothstep(strikes - .07, strikes, t) * (1 - smoothstep(strikes + .1, strikes + .3, t));
  return { x: at.x - face * 9 * back, y: at.y, lift: 12 * thrown };
}

/** How much taller a full chest makes it: a landing squash (see `parent`), the other way. */
const SWELLS = .1;
/** 0 breathed out to 1 breathed in, for a parent that stands there: thrown at the door, its drawing has all of it. */
const chestOf = (who: Mourner, t: number, still: boolean): number =>
  still || stanceOf(who, t, still).leap !== undefined ? 0 : heave(who.breathes, t);

/** Where the eye or the nose of a parent is at a second: a full chest lifts its face a little. */
function faceOf(who: Mourner, t: number, still: boolean, part: 'eye' | 'nose'): readonly [x: number, y: number] {
  const { x, y, lift } = feetOf(who, t), at = stanceOf(who, t, still)[part];
  return [x + who.face * at.x * who.scale, y - lift + at.y * who.scale * (1 + .24 * SWELLS * chestOf(who, t, still))];
}

const DARKENED = '#2a2f46', FLAME = '#f0b45a';
/** The lantern by the door and the ground it lights, in the house painting: its flame gone down by `low`, and with it nothing but its own light. */
function drawGutter(ctx: CanvasRenderingContext2D, low: number) {
  if (low <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = low;
  lightPool(ctx, 326, 214, 58, 66, DARKENED);
  lightPool(ctx, 356, 303, 124, 22, DARKENED);
  // However low it burns, the flame is the brightest thing there.
  ctx.globalCompositeOperation = 'lighter';
  lightPool(ctx, 323.5, 216.5, 7 - 3.5 * low, 9 - 4.5 * low, FLAME);
  ctx.restore();
}
/** The flame shrinks as they come near it, and the blow all but puts it out. */
const gutter = (t: number): number =>
  clamp01(smoothstep(2.4, 3.3, t) * (.5 + .34 * sway(t, 2.3, 4)) + .6 * smoothstep(3.9, 3.95, t) * (1 - smoothstep(4.05, 4.6, t)));

/** They have run here: their breaths come and go faster than those of the two held close. */
const PANTS = 1.5;

/** Before dawn at the house: two parents come to the door their cub will not come back through. */
export function drawAtTheDoor(ctx: CanvasRenderingContext2D, image: HTMLImageElement, seconds: number, clock: number, still: boolean) {
  const t = still ? AT_REST : seconds;
  plate(ctx, image);
  drawGutter(ctx, still ? .5 : gutter(t));
  for (const who of MOURNERS) drawMourner(ctx, image, who, t, clock, still);
  const air = sprite(REUNION_SHEET);
  if (!air) return;
  for (const who of MOURNERS) for (const at of still ? [t - .5] : who.breathes) {
    const { face } = who, nose = faceOf(who, at, still, 'nose'), age = (t - at) * PANTS;
    // Both were painted rising from a raised nose: here they leave a muzzle held level, and go ahead of it.
    drawBreath(ctx, air, 'cubBreath', nose, age, { size: .4, face, lean: 32 * face });
    drawBreath(ctx, air, 'herBreath', nose, age, { size: .32, face: -face, lean: -22 * face });
  }
}

function drawMourner(ctx: CanvasRenderingContext2D, image: HTMLImageElement, who: Mourner, t: number, clock: number, still: boolean) {
  const { from, to, start, face, scale, does } = who;
  const way = smoothstep(start, start + 2.5, t), { lift, ...at } = feetOf(who, t);
  const stance = stanceOf(who, t, still);
  if (way < 1) {
    const hop = Math.abs(Math.sin(way * 3 * Math.PI));
    const running = way > 0 ? moveStride(Math.hypot(to.x - from.x, to.y - from.y), scale, scale, 2.5, t - start, { to: STANCES[does[0]![1]].pose }) : undefined;
    parent(ctx, at, scale, face, hop > .45 ? 2 : 1, clock, 16 * hop * scale, .5 * (1 - hop), 0, running);
  } else {
    const settle = stance.settles === undefined ? undefined : { gait: 'walk', phase: 0, settle: { pose: stance.pose, share: stance.settles } } as const;
    parent(ctx, at, scale, face, stance.pose, 0, lift, -SWELLS * chestOf(who, t, still), 0, settle, stance.leap);
  }
  if (who.behindCar && image.naturalWidth) {
    ctx.save();
    ctx.beginPath(); outline(ctx, CAR); outline(ctx, GLASS); ctx.clip('evenodd');
    ctx.drawImage(image, 0, 0, FRAME.w, FRAME.h);
    ctx.restore();
    ctx.save();
    ctx.beginPath(); outline(ctx, GLASS); ctx.clip();
    ctx.globalAlpha = .6; ctx.drawImage(image, 0, 0, FRAME.w, FRAME.h);
    ctx.restore();
  }
  if (way < 1) return;
  // Seen from the side, a face shows one eye.
  const [x, y] = faceOf(who, t, still, 'eye');
  glints(ctx, x, y, 3.4 * scale, still ? 1 : smoothstep(start + 2.5, start + 2.75, t), '#f0b04a', [0]);
}
