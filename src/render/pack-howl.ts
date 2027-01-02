import { place, type Piece } from './cutout';
import { lightPool } from './epic-night-light';
import { calmMotion } from './lighting';
import { clamp01, hash2, smoothstep } from './noise';
import type { Shot, Spot } from './moon-hollow';
import { CUB_MOVES } from './moon-pack';
import { sprite } from '../engine/assets';

import LAYOUT from './pack-howl.json';

// The cub is saved and the father howls at the moon, over his family. tools/pack-howl.py bends the three painted figures
// into it and leaves what does not move to their own paintings: each cel lies over the rest of the figure.
type Cel = keyof typeof LAYOUT;
const CELS = LAYOUT as unknown as Readonly<Record<Cel, Piece>>;
/** What is shown from when on, in seconds of the rescue. `null` gives the figure back to its own painting. */
type Exposure = readonly (readonly [from: number, cel: Cel | null])[];

export const MOON_HOWL = {
  /** The recording starts as his muzzle begins to rise: it takes a third of a second to swell. */
  voice: 3.75,
  /** His mouth is open from here to there: widest 1.9 to 2.6 seconds into the recording, where it is loudest. */
  opens: 3.94, shuts: 6.73,
  /** The camera goes up to the moon with him, then hardly moves. */
  climbs: 3.7, arrives: 5,
  /** The pictures that tell it when movement is reduced: the family together, then his head thrown back. */
  gathered: 3.95, held: 5.75,
  /** The last of his voice has gone and the mother has lowered her nose to the cub: the close-up takes it up from there. */
  over: 7.35,
} as const;

type Howler = 'father' | 'mother' | 'cub';
// They settle one after the other: the cub turns to its mother, he lowers his head in two movements, and she comes last.
const EXPOSURES: Readonly<Record<Howler, Exposure>> = {
  father: [
    [3.4, 'spent'], [3.47, 'breath'],
    [3.75, 'rise1'], [3.83, 'rise2'], [3.89, 'rise3'], [3.94, 'rise4'], [3.99, 'rise5'], [4.06, 'howl1'],
    [4.24, 'howl2'], [4.36, 'howl1'], [4.46, 'howl2'], [4.6, 'howl1'], [4.69, 'howl2'], [4.81, 'howl1'], [4.9, 'howl2'], [5.03, 'howl1'],
    [5.12, 'howl2'], [5.24, 'howl1'], [5.33, 'howl2'],
    [5.44, 'howl4'], [5.56, 'howl3'], [5.65, 'howl4'], [5.73, 'howl3'], [5.83, 'howl4'], [5.91, 'howl3'], [6.02, 'howl4'], [6.1, 'howl3'], [6.21, 'howl4'],
    [6.33, 'howl2'], [6.41, 'howl1'], [6.48, 'rise5'], [6.55, 'rise4'],
    [6.73, 'rise3'], [6.81, 'rise2'], [6.87, 'rise1'], [6.93, 'spent'], [7.05, null],
  ],
  mother: [
    [4.18, 'raise1'], [4.26, 'raise2'], [4.35, 'raise3'], [5.12, 'blink'], [5.23, 'raise4'],
    [6.98, 'raise3'], [7.05, 'raise2'], [7.12, 'raise1'], [7.19, null],
  ],
  cub: [
    [4.46, 'look1'], [4.54, 'look2'],
    [5.56, 'look1'], [5.64, 'try1'], [5.73, 'try2'], [5.89, 'try3'], [5.97, 'try2'], [6.12, 'try3'], [6.2, 'try2'], [6.36, 'try1'], [6.46, 'look2'],
    [6.84, 'look1'], [6.93, null],
  ],
};
/** The one cel of each when movement is reduced. */
const HELD: Readonly<Record<Howler, Cel>> = { father: 'howl3', mother: 'raise4', cub: 'look2' };
/** The cub that came to its mother with its back to him hops round to him, and back to her once it has howled too: seconds
 * of the rescue, then of a hop. Its cels are those of its own sheet. */
const HOPS = { to: 4.12, back: 6.6 } as const, HOP = { leaves: .06, turns: .13, lands: .2, stands: .28 } as const;
/** When it tries to howl too. */
const TRY = { from: 5.64, to: 6.46 } as const;

/** What is shown of `who` at a moment of the rescue, once the sheet is there; undefined when it stands as it was painted. */
export function howlCel(who: Howler, moment: number): Cel | undefined {
  if (moment >= MOON_HOWL.over || !sprite('epic_wolf_howl')) return undefined;
  if (calmMotion()) return moment >= MOON_HOWL.held ? HELD[who] : undefined;
  let shown: Cel | null = null;
  for (const [from, cel] of EXPOSURES[who]) if (moment >= from) shown = cel;
  return shown ?? undefined;
}

/** Whether he can be seen howling: the breath and the light that go with it wait for that. */
const howling = (moment: number): boolean =>
  moment >= (calmMotion() ? MOON_HOWL.held : MOON_HOWL.opens) && moment < MOON_HOWL.over && sprite('epic_wolf_howl') !== undefined;

/** How strong the voice is, 0 to 1: the recording bursts out, holds back, and is at its loudest in its last third. */
const voice = (moment: number): number => {
  const s = moment - MOON_HOWL.voice;
  return (.72 * smoothstep(0, .3, s) - .27 * smoothstep(.3, .65, s) + .55 * smoothstep(1.2, 1.95, s)) * (1 - smoothstep(2.45, 3.1, s));
};

/** How one of the parents holds the whole of itself, from the feet up, and how far his hands are out from his sides, in
 * pixels for each one below the elbow. */
interface Bearing { readonly tall: number; readonly lean: number; readonly open?: number }

/** The father comes to his post bent low and straightens, leans over his breath, is thrown back by the howl, and further
 * back the louder it gets. His hands go out from his sides after his head, and further as long as it lasts. */
export function bearing(moment: number): Bearing & { readonly open: number } {
  if (calmMotion()) {
    const back = Number(moment >= MOON_HOWL.held);
    return { tall: 1, lean: -.035 * back, open: .17 * back };
  }
  const drawn = smoothstep(3.42, 3.72, moment) * (1 - smoothstep(3.76, 3.96, moment));
  const thrown = smoothstep(3.8, 4.12, moment) * (1 - smoothstep(6.38, 6.96, moment)), loud = voice(moment);
  const out = smoothstep(3.86, 4.28, moment) * (1 - smoothstep(6.5, 7.04, moment));
  return {
    tall: .9 + .1 * Math.sqrt(smoothstep(3.36, 3.56, moment)) + .012 * drawn + .014 * thrown * loud,
    lean: .02 * drawn - (.022 + .022 * loud) * thrown,
    open: (.07 + .03 * smoothstep(4.2, 6.2, moment) + .1 * voice(moment - .1)) * out,
  };
}

/** The mother draws herself up to listen, and sways with his voice, a moment after him. */
export function attending(moment: number): Bearing {
  const up = calmMotion() ? 0 : smoothstep(4.12, 4.6, moment) * (1 - smoothstep(6.88, 7.18, moment));
  return { tall: 1 + .012 * up, lean: -(.01 + .022 * voice(moment - .2)) * up };
}

type Outline = readonly (readonly [x: number, y: number])[];
/** What swings from the elbows of a figure, below the line they are on: the forearm behind its body, and the one before it. */
interface Forearms { readonly elbows: number; readonly behind: Outline; readonly before: Outline }
/** A painted figure under a cel of its own: where it is in its sheet, the units of the scene to one of its pixels, its
 * feet, the parts of it that stay as they are and, when it opens its arms, the forearms that leave them. */
interface Figure {
  readonly sheet: string;
  readonly corner: number;
  readonly unit: number;
  readonly feet: readonly [x: number, y: number];
  readonly kept: readonly (readonly [x: number, y: number, w: number, h: number])[];
  readonly forearms?: Forearms;
}
// Each cel runs a few pixels over the parts kept, so that no edge shows between them however the figure is scaled.
const FATHER_BODY: Figure = {
  sheet: 'epic_pack_art', corner: 0, unit: .3, feet: [58 / .3, 491], kept: [[0, 222, 384, 283]],
  // Where a hand touches the cloth, its outline follows the middle of the painted ink: a line is left to both.
  forearms: {
    elbows: 222,
    behind: [[290, 222], [220, 222], [218.6, 231], [220.6, 249], [225, 262], [231, 284], [230.6, 308], [232.4, 328], [236, 352], [290, 352]],
    before: [[60, 222], [127, 222], [127, 264], [131.5, 278], [134.6, 290], [134.6, 299], [132, 306], [128, 311], [124.5, 315], [123, 322], [118.5, 330], [104, 329], [90, 322], [60, 316]],
  },
};
const MOTHER_BODY: Figure = { sheet: 'epic_pack_art', corner: 384, unit: .3, feet: [58 / .3, 491], kept: [[0, 0, 150, 505], [150, 236, 234, 269]] };
const CUB_BODY: Figure = { sheet: CUB_MOVES.sheet, corner: 0, unit: CUB_MOVES.scale, feet: [CUB_MOVES.width / 2, CUB_MOVES.ground], kept: [[0, 0, 94, 152], [94, 114, 98, 38]] };

/** How a figure stands: which way it faces, how tall it holds itself and how far it leans, its feet where they are. */
interface Stance extends Bearing { readonly face: number }

const EVERYWHERE: Outline = [[-100, 0], [500, 0], [500, 600], [-100, 600]];
/** Draws what stays of a figure with its forearms away from it: each leans out from the elbow, and the rest is drawn
 * round the places they left. */
function openArms(ctx: CanvasRenderingContext2D, drawKept: () => void, { elbows, behind, before }: Forearms, open: number) {
  const inside = (out: number, ...outlines: readonly Outline[]) => {
    ctx.save();
    ctx.transform(1, 0, out, 1, -out * elbows, 0);
    ctx.beginPath();
    for (const outline of outlines) { outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
    ctx.clip('evenodd');
    drawKept();
    ctx.restore();
  };
  inside(.85 * open, behind);
  inside(0, EVERYWHERE, behind, before);
  inside(-open, before);
}

function stand(ctx: CanvasRenderingContext2D, { sheet, corner, unit, feet, kept, forearms }: Figure, at: Spot, scale: number, { face, tall, lean, open }: Stance, cel: Cel | number) {
  const painting = sprite(sheet), art = sprite('epic_wolf_howl');
  if (!painting || !art) return;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale * face * unit, scale * tall * unit);
  ctx.transform(1, 0, -lean, 1, 0, 0);
  ctx.translate(-feet[0], -feet[1]);
  if (typeof cel === 'number') {
    const { columns, width, height } = CUB_MOVES;
    ctx.drawImage(painting.img, cel % columns * width, Math.floor(cel / columns) * height, width, height, 0, 0, width, height);
  } else {
    const drawKept = () => { for (const [x, y, w, h] of kept) ctx.drawImage(painting.img, corner + x, y, w, h, x, y, w, h); };
    if (forearms && open) openArms(ctx, drawKept, forearms, open);
    else drawKept();
    place(ctx, art, CELS[cel]);
  }
  ctx.restore();
}

/** One of the two parents in a cel of the howl, standing where and as `parent` of the hollow would have it. */
export function howlingParent(ctx: CanvasRenderingContext2D, who: 'father' | 'mother', cel: Cel, at: Spot, scale: number, stance: Stance) {
  lightPool(ctx, at.x, at.y, 30 * scale, 5 * scale, '#0c1112a0');
  stand(ctx, who === 'father' ? FATHER_BODY : MOTHER_BODY, at, scale, stance, cel);
}

/** What the cub does while he howls: one of the cels of this sheet or, by its number, of its own, and how far off the
 * ground its hop has it. */
export interface Listening extends Stance { readonly cel: Cel | number; readonly lift: number }

function hopping(seconds: number, face: number): Listening {
  const cel = seconds >= HOP.stands ? 0 : seconds >= HOP.leaves && seconds < HOP.lands ? 10 : 1;
  const lift = 7 * Math.sin(Math.PI * clamp01((seconds - HOP.leaves) / (HOP.lands - HOP.leaves)));
  return { cel, face: seconds < HOP.turns ? face : -face, tall: 1, lean: 0, lift };
}

/** The cub at a moment of the rescue: `away` has its back to him when he starts. Undefined when it is not listening. */
export function cubListens(moment: number, away: boolean): Listening | undefined {
  const cel = howlCel('cub', moment), hops = away && !calmMotion() && moment < MOON_HOWL.over && sprite('epic_wolf_howl');
  if (hops && moment >= HOPS.back) return hopping(moment - HOPS.back, -1);
  // It stretches as far as it can when it tries to howl too.
  if (cel) return { cel, face: -1, tall: calmMotion() ? 1 : 1 + .04 * smoothstep(TRY.from, TRY.from + .14, moment) * (1 - smoothstep(TRY.to - .14, TRY.to, moment)), lean: 0, lift: 0 };
  return hops && moment >= HOPS.to ? hopping(moment - HOPS.to, 1) : undefined;
}

/** The cub, standing where and as `pup` of the hollow would have it. */
export function listeningCub(ctx: CanvasRenderingContext2D, listening: Listening, at: Spot, scale: number) {
  const { cel, lift } = listening;
  lightPool(ctx, at.x, at.y + scale, (32 - lift) * scale, 6 * scale, '#11161cbb');
  stand(ctx, CUB_BODY, { x: at.x, y: at.y - lift * scale }, scale, listening, cel);
}

/** The moon of the painted clearing. */
const MOON: Spot = { x: 523.5, y: 27 };
// Where the breath leaves each of them, in pixels of his cel: the father between his jaws, the cub at its lips.
const LIPS = { father: [210, 11], cub: [148.7, 55] } as const;
const spotOf = ([x, y]: readonly [number, number], { unit, feet }: Figure, at: Spot, scale: number, { face, tall, lean }: Stance): Spot =>
  ({ x: at.x + (x - feet[0] - lean * (y - feet[1])) * unit * scale * face, y: at.y + (y - feet[1]) * unit * scale * tall });

/** One breath in the cold: thrown out of the mouth, stopped short by the air, then carried up and away, spreading and
 * thinning out. */
function wisp(ctx: CanvasRenderingContext2D, lips: Spot, face: number, age: number, life: number, size: number, strength: number, seed: number) {
  const art = sprite('epic_wolf_howl');
  if (!art || age <= 0 || age >= life) return;
  const t = age / life, thrown = 1 - Math.exp(-3.4 * age), aside = hash2(seed, 2, 61) - .5;
  const [sx, sy, w, h] = CELS[seed % 2 ? 'wisp1' : 'wisp2'];
  const wide = size * (.16 + 1.05 * t ** .7), tall = wide * h / w;
  ctx.save();
  ctx.globalAlpha = strength * smoothstep(0, .06, t) * (1 - t) ** 1.4;
  ctx.translate(lips.x + face * size * (.5 + .35 * aside) * thrown + size * (.14 + .3 * aside) * age * age, lips.y - size * (.95 - .5 * Math.abs(aside)) * thrown - size * .85 * age);
  ctx.rotate((hash2(seed, 4, 61) - .5) * 2.6 + .7 * aside * age);
  ctx.drawImage(art.img, sx, sy, w, h, -wide / 2, -tall / 2, wide, tall);
  ctx.restore();
}

/** The father's breath goes up white in the moonlight for as long as his voice lasts, and the cub's little ones after it. */
export function howlBreath(ctx: CanvasRenderingContext2D, father: Spot, fatherScale: number, cub: Spot, cubScale: number, moment: number) {
  if (!howling(moment)) return;
  const still = calmMotion();
  for (let i = 0; i * .095 < MOON_HOWL.shuts - MOON_HOWL.opens; i++) {
    const born = MOON_HOWL.opens + .05 + i * .095 + .04 * hash2(i, 1, 61), loud = voice(born);
    const lips = spotOf(LIPS.father, FATHER_BODY, father, fatherScale, { face: 1, ...bearing(still ? moment : born) });
    wisp(ctx, lips, 1, moment - born, 1.3 + .5 * loud + .4 * hash2(i, 5, 61), 20 + 12 * loud, .16 + .4 * loud, i);
  }
  if (still) return;
  const its = spotOf(LIPS.cub, CUB_BODY, cub, cubScale, { face: -1, tall: 1.04, lean: 0 });
  for (let i = 0; i < 5; i++) wisp(ctx, its, -1, moment - TRY.from - .12 - i * .13, .9, 10, .62, 30 + i);
}

/** The painted moon answers him: its light swells in the clouds round it with the strength of his voice. */
export function moonlight(ctx: CanvasRenderingContext2D, moment: number) {
  if (!howling(moment)) return;
  const loud = calmMotion() ? 1 : voice(moment - .1), { x, y } = MOON, reach = 150;
  const light = ctx.createRadialGradient(x, y, 0, x, y, reach);
  for (const [at, strength] of [[0, .1], [.09, .13], [.13, .24], [.3, .14], [.55, .05], [1, 0]] as const) light.addColorStop(at, `rgba(150, 186, 236, ${strength * loud})`);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = light;
  ctx.fillRect(x - reach, 0, 2 * reach, y + reach);
  ctx.restore();
}

/** The camera goes up from the family until the whole moon hangs over the three of them, and then hardly moves. */
export function howlShot(shot: Shot, moment: number): Shot {
  const up = calmMotion() ? Number(moment >= MOON_HOWL.held) : smoothstep(MOON_HOWL.climbs, MOON_HOWL.arrives, moment);
  const since = calmMotion() ? 0 : Math.max(0, moment - MOON_HOWL.arrives), drift = since * since / (1 + since);
  const moon: Shot = { x: 512 + 3 * drift, y: 172, zoom: 1.27 + .009 * drift };
  return { x: shot.x + (moon.x - shot.x) * up, y: shot.y + (moon.y - shot.y) * up, zoom: shot.zoom + (moon.zoom - shot.zoom) * up };
}
