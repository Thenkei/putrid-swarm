// What moves of the baker of the shed, drawn from painted pieces (tools/baker-face.py). Himself, he is put together at
// every frame, in pixels of his lucid painting: his head on a neck that stretches, his jaw on his recording, a brown eye
// that looks about and a blind one that never does. In any other painting of him only his jaw is laid over it, for his
// mumbling, his last words and the snarls of the beast, and an eye where both had been painted alike; as his padlock and
// the water he is given are over theirs. At rest the pieces are those paintings again.

import { HeardClock } from '../engine/heard-clock';
import { blink, breath, lidsDown, sway } from './alive';
import LAYOUT from './baker-face.json';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import { hash2, smoothstep } from './noise';
import { MOUTHS, SHUT, Speech, nearestMouth } from './talking';

export const FACE_SPRITE = 'shed_baker_face';
/** How loud the beast is when he snarls, 25 times a second. */
export const SNARL: readonly number[] = LAYOUT.snarl;
const PIECES = LAYOUT.pieces as unknown as Pieces;

/** The lucid painting: its size, and the line he swells about when he breathes. */
const PAINTING = { w: 471, h: 560, middle: 235.5 };
/** What his head is carried on. Above `top` the neck goes with the head, below `foot` with the chest. */
const NECK = { at: [226, 152] as Pivot, top: 130, foot: 180, row: 13 };
/** The row of his chin. */
const CHIN = 142;
/** His trunk: whole down to `top`, then drawn in rows, each less lifted by his breath, down to the hands on his knees. */
const TRUNK = { top: 250, foot: 430, row: 15 };

// ───────────────────────────── What he does while he speaks ─────────────────────────────

/** At Hugo, down at his own hands, at what Hugo holds out, aside at what he remembers, off to the village, up at his padlock. */
export type Look = 'At' | 'Down' | 'Held' | 'Aside' | 'Away' | 'Up';
/** How far his head goes with his eye: across, down, and over to one side (degrees). */
const TURNS: Readonly<Record<Look, readonly [across: number, down: number, tilt: number]>> = {
  At: [0, 0, 0], Down: [-.1, 1, .5], Held: [.55, .75, .4], Aside: [-.95, .25, -1.1], Away: [1, -.1, .9], Up: [.6, -.7, .5],
};

type Track<T> = readonly (readonly [from: number, what: T])[];
/** In seconds of a recording. */
export interface Acting {
  readonly looks: Track<Look>;
  /** His brows: 1 he pleads, -1 he is ashamed. */
  readonly brows?: Track<number>;
  /** His head: 1 bowed, less than 0 raised. */
  readonly bow?: Track<number>;
  /** When he shakes his head. */
  readonly no?: readonly number[];
  /** When his eye shuts, and until when. */
  readonly shut?: Track<number>;
}

export const LINES: Readonly<Record<string, Acting>> = {
  // « La boulangère. Elle a fermé le fournil ? Faut pas qu'elle reste seule. »
  vo_baker_flash: { looks: [[0, 'At'], [1.02, 'Away'], [1.95, 'At'], [3.22, 'Down']], brows: [[0, .8], [2.4, 1]], bow: [[0, -.3], [3.1, .5]], no: [2.5] },
  // « Arrêtez… La boulangère… Lui dites pas que j'ai crié. »
  vo_baker_flash_hurt: { looks: [[0, 'Aside'], [1.3, 'Away'], [2.58, 'At'], [3.3, 'Down']], brows: [[0, -.7], [1.3, .9], [3.2, -.5]], bow: [[0, .6], [1.25, 0], [3.25, .7]], no: [.02, 2.7], shut: [[.05, .62]] },
  // « Vous avez maigri, vous. Vous preniez une tradition, avant. »
  vo_baker_lucid_1: { looks: [[0, 'At'], [.3, 'Down'], [.86, 'At'], [1.66, 'Aside'], [2.72, 'At']], brows: [[0, .2], [.9, .8], [1.7, .3], [2.8, .9]], bow: [[0, 0], [2.85, -.35]] },
  // « Il est quelle heure ? J'ai pas lancé la fournée. »
  vo_baker_lucid_2: { looks: [[0, 'Away'], [.42, 'At'], [1.16, 'Down'], [1.94, 'At']], brows: [[0, .7], [1.1, 1]], bow: [[0, -.4], [1.1, .3]] },
  // « Excusez-moi. Pour tout ça. »
  vo_baker_lucid_3: { looks: [[0, 'At'], [.42, 'Down'], [1.34, 'Up'], [1.84, 'Down']], brows: [[0, -.3], [.3, -1]], bow: [[0, .3], [.4, 1], [1.3, .2], [1.84, .9]] },
  // « Ça sent le levain, ici. Ah non. C'est moi. »
  vo_baker_lucid_4: { looks: [[0, 'Up'], [1.1, 'Away'], [1.8, 'At'], [3.34, 'Down']], brows: [[0, .6], [2.6, 1], [3.3, -.4]], bow: [[0, -.9], [1.9, 0], [3.34, .7]], no: [2.72] },
  // « Finissez-moi. Avant qu'il revienne. »
  vo_baker_hurt: { looks: [[0, 'At'], [1.9, 'Aside'], [2.3, 'At']], brows: [[0, .6], [1.4, 1]], bow: [[0, .6], [1.3, -.2]], shut: [[.04, .98]] },
  // « Ma camionnette. Au bout du chemin, dans le fossé. Les fagots du four sont dedans. Et la batterie est neuve. »
  vo_baker_stash: { looks: [[0, 'At'], [.84, 'Away'], [1.7, 'At'], [2.46, 'Aside'], [3.36, 'At']], brows: [[0, .3], [2.4, .1], [3.9, 1]], bow: [[0, 0], [1.72, .3], [2.4, 0], [3.9, -.3]] },
  // « Ce soir, c'est la tournée. Elle passe toujours par votre portail en dernier. Les autres la suivent. »
  vo_baker_tonight: { looks: [[0, 'At'], [1.3, 'Away'], [2.06, 'At'], [2.94, 'Down'], [3.32, 'At']], brows: [[0, .2], [1.3, .7], [3.3, 1]], bow: [[0, .1], [2.9, .5], [3.3, .15]] },
  // « Le Chef ? Il comptait jusqu'à onze devant ma vitrine. Puis il sifflait. Il déteste qu'on l'éclaire. »
  vo_baker_chief: { looks: [[0, 'At'], [1.2, 'Aside'], [2.34, 'Away'], [3.3, 'Aside'], [4.34, 'At']], brows: [[0, .9], [1.1, .1], [4.4, -.4]], bow: [[0, -.3], [1.1, .1], [4.4, .35]] },
  // « Le premier… il est venu avant l'ouverture. Il voulait pas de pain. Il voulait… »
  vo_baker_first_1: { looks: [[0, 'At'], [.96, 'Aside'], [2.5, 'Away'], [3.5, 'At'], [5.3, 'Away'], [5.98, 'Down']], brows: [[0, .2], [1, .5], [4, .8], [5.3, 1]], bow: [[0, 0], [3.5, -.1], [5.9, .8]], no: [4.1] },
  // « Il avait la clé. La clé de la… »
  vo_baker_first_2: { looks: [[0, 'At'], [.3, 'Up'], [1.02, 'At'], [1.66, 'Up']], brows: [[0, .4], [1.1, 1]] },
  // « Je l'ai reconnu. C'était… »
  vo_baker_first_3: { looks: [[0, 'At'], [.08, 'Down'], [.5, 'At'], [1.3, 'Aside'], [1.9, 'At']], brows: [[0, .3], [1.9, 1]], bow: [[0, .5], [.5, 0], [1.9, .25]], shut: [[1.2, 1.56]] },
  // « Oh. Ça, je connais. »
  vo_baker_kneaded: { looks: [[0, 'Down'], [1.34, 'At']], brows: [[0, 1]], bow: [[0, .5], [1.3, 0]] },
};

/** What a track says at `at` seconds. */
function told<T>(track: Track<T> | undefined, at: number, before: T): T {
  let now = before;
  for (const [from, what] of track ?? []) if (at >= from) now = what;
  return now;
}

/** -1 to 1: a head shaken twice, less the second time. */
const shaken = (since: number): number => (since <= 0 || since > .9 ? 0 : Math.sin(Math.PI * 2 * since / .45) * (1 - since / .9));

/** 0 open to 1 shut, for the lid of his brown eye at `at` seconds of a line: a moment he shuts it, or a blink as he looks elsewhere. */
function lidOn(acting: Acting, at: number): number {
  let down = 0;
  for (const [from, until] of acting.shut ?? []) down = Math.max(down, smoothstep(from - .14, from, at) * (1 - smoothstep(until, until + .2, at)));
  acting.looks.forEach(([from], i) => { if (i % 2) down = Math.max(down, lidsDown(at - from - .04)); });
  return down;
}

/** Where he looks when nobody speaks: at Hugo, mostly. Now and then at what Hugo has in his hand, at his own, or at nothing. */
function idleLook(time: number, holds: boolean): Look {
  const slot = 2.9, nth = Math.floor(time / slot), into = time - nth * slot;
  const from = .2 + hash2(nth, 5, 83) * .9, what = hash2(nth, 7, 83);
  if (into < from || into > from + .8 + hash2(nth, 9, 83) * .9) return 'At';
  if (holds && what < .4) return 'Held';
  return what < .2 ? 'Down' : what < .36 ? 'Aside' : what < .46 ? 'Away' : 'At';
}

// ───────────────────────────── How he goes from one thing to the next ─────────────────────────────

/** A value that goes where it is sent the way a body does: it sets off gently, and slows down before it is there. */
class Eased {
  private speed = 0;
  constructor(public value = 0) {}

  /** `quick`: it is most of the way there in about 3 / `quick` seconds. */
  to(target: number, dt: number, quick: number): number {
    const away = this.value - target, rush = (this.speed + quick * away) * dt, left = Math.exp(-quick * dt);
    this.value = target + (away + rush) * left;
    this.speed = (this.speed - quick * rush) * left;
    return this.value;
  }
}

/** What is round him at this frame. */
export interface Around {
  /** He is shown as himself, sitting: not in the middle of a movement that is painted whole. */
  readonly himself: boolean;
  /** `audio.voiceTime` of what he is saying: null when it is not heard. */
  readonly heard: number | null;
  /** Somebody else is speaking. */
  readonly spokenTo: boolean;
  /** What Hugo holds in front of him, `key` while it is in the padlock. */
  readonly held: string | null;
}

/** He sees a thing held out to him this long after it is, and looks at it until then. */
const NOTICES = [.22, 1.5] as const;
const shapes = (letters: readonly string[]): typeof MOUTHS => Object.fromEntries(letters.map(letter => [letter, MOUTHS[letter]!]));
const MOUTH_SHAPES = shapes(Object.keys(PIECES).filter(name => name.startsWith('mouth-')).map(name => name.slice(6)));
/** The mouth he has for a letter. Asked first by its name: pressed lips are no further open than shut ones, and would never be the nearest. */
const mouthFor = (letter: string): string => (MOUTH_SHAPES[letter] ? letter : nearestMouth(letter, MOUTH_SHAPES));
/** What can be seen of his lips once he is up, his face bowed. Shut, he is as he was painted. */
const BOWED_SHAPES = shapes(['a', 'h', 'j', 'r']);
/** Away with himself, his mouth hangs open about as far as this: see `MOUTHS`. */
const HANGS = .55;
/** What he has said stays on his face this long, in seconds: a man does not get over it with his last word. */
const LINGERS = 1.1;

/** The face of a man who has come back to himself for a minute. */
export class BakerFace {
  private readonly speech = new Speech();
  /** Where he is in his line. `Speech` keeps its own to itself: this one is stepped with it. */
  private clock = new HeardClock();
  private time = 0;
  private back = 0;
  private air = 0;
  private offered = { what: null as string | null, since: 9 };
  /** What he says, or said last, and how long ago. */
  private said = { line: '', ago: 0 };
  private look: Look = 'At';
  private lid = 0;
  private shake = 0;
  private readonly here = new Eased();
  private readonly across = new Eased();
  private readonly down = new Eased();
  private readonly tilt = new Eased();
  private readonly nods = new Eased();
  private readonly brows = new Eased();
  private readonly lips = new Eased();
  private readonly droop = new Eased();
  private readonly chin = new Eased();
  private readonly hair = new Eased();
  private readonly mumbled = new Eased();

  /** He begins a line. `seconds` is what `say` returned: 0 when the line was dropped. */
  says(line: string, seconds: number): void {
    this.speech.begin(line, seconds);
    this.clock = new HeardClock();
  }

  /** He is cut off in the middle of a word. */
  cut(): void {
    this.speech.end();
    this.said = { line: '', ago: 0 };
  }

  /** 0 to 1: how much of what is drawn is himself, and how much the painting he goes back to before he moves. */
  get himself(): number { return this.here.value; }
  get saying(): string | null { return this.speech.saying; }
  /** The mouth he has, of those painted for him. */
  get mouth(): string { return mouthFor(this.speech.mouth); }
  /** Away with himself, his mouth hangs open: how far a word draws it shut, 0 to 1. Between two of them it falls again. */
  get mumble(): number { return this.mumbled.value; }
  /** What the eye he sees with is doing: where it looks, and how far its lid is down. */
  get eye(): { readonly look: Look; readonly lid: number } { return { look: this.look, lid: this.lid }; }

  step(dt: number, { himself, heard, spokenTo, held }: Around): void {
    this.time += dt;
    this.speech.step(dt, heard);
    this.clock.step(dt, heard);
    // He goes back to his painting before the next one is on the screen: two frames, sometimes.
    this.here.to(himself ? 1 : 0, dt, himself ? 7 : 150);
    this.back = himself ? this.back + dt : 0;
    // He has just come back: he is short of breath.
    this.air += dt / (2.7 + 2 * smoothstep(1, 14, this.back));
    this.offered = held === this.offered.what ? { what: held, since: this.offered.since + dt } : { what: held, since: 0 };

    const { saying } = this.speech, at = this.clock.time;
    this.said = saying === null ? { line: this.said.line, ago: this.said.ago + dt } : { line: saying, ago: 0 };
    const acting = this.said.ago < LINGERS ? LINES[this.said.line] : undefined;
    this.look = acting ? told(acting.looks, at, 'At') : this.idles(held, spokenTo);
    // Speaking, he blinks as he looks elsewhere. Silent, as he comes back from it, and then at no fixed beat.
    this.lid = acting ? lidOn(acting, at) : Math.max(blink(this.time, 29, 3.7), lidsDown(this.said.ago - LINGERS - .04));

    const [across, down, tilt] = TURNS[this.look];
    this.shake = (acting?.no ?? []).reduce((sum, from) => sum + shaken(at - from), 0);
    this.across.to(across, dt, 9);
    this.down.to(down * .8 + told(acting?.bow, at, 0), dt, 9);
    this.tilt.to(tilt, dt, 7);
    // His head is heavy: it comes back up from the last syllable he leans on after his line is over.
    this.nods.to(this.speech.lean, dt, saying === null ? 10 : 30);
    this.brows.to(told(acting?.brows, at, held === 'key' ? .9 : 0) + this.speech.lean * .7, dt, acting ? 20 : 4);
    const [open, wide] = MOUTHS[this.mouth]!;
    this.lips.to(this.mouth === 'b' ? -.5 : open, dt, 34);
    this.mumbled.to(this.mouth === SHUT ? 0 : 1 - Math.min(1, open / HANGS), dt, 34);
    // It is painted with its ends up, like a smile. They come down when he speaks: more on a round sound, less on a wide one, most when he is ashamed.
    // They go up again so slowly that he is not seen to smile at what he has just said.
    this.droop.to((saying === null ? 0 : 5.5) - wide * 2 + Math.max(0, -this.brows.value) * 2, dt, saying === null ? .8 : 16);
    // His chin is heavy: it gets there after his lips, and is late to stop.
    this.chin.to(this.lips.value, dt, 15);
    this.hair.to(this.across.value + this.shake * .5, dt, 11);
  }

  /** Where he looks when he has nothing to say: at what is held out to him, at whoever speaks, or here and there. */
  private idles(held: string | null, spokenTo: boolean): Look {
    const { since } = this.offered;
    // The key, in his own padlock: he does not take his eye off it.
    if (held === 'key' && since > NOTICES[0]) return 'Up';
    if (held !== null && since > NOTICES[0] && since < NOTICES[1]) return 'Held';
    return spokenTo ? 'At' : idleLook(this.time, held !== null);
  }

  /**
   * Draws him `tall` high, his foot at `x`, `y`, as the scene draws his painting: whether it could. `body` is that
   * painting, `art` the sheet of his pieces.
   */
  draw(ctx: CanvasRenderingContext2D, body: Sheet, art: Sheet, x: number, y: number, tall: number): void {
    const here = this.here.value, scale = tall / PAINTING.h;
    const air = breath(this.air, 1) * here;
    const t = this.time, nods = this.nods.value;
    const across = (this.across.value + sway(t, .11, 3) * .16) * here, shake = this.shake * here;
    const down = (this.down.value + sway(t, .083, 5) * .14 + nods * 1.2) * here;
    const head: Carriage = {
      x: across * 3 + shake * 2.2,
      y: down * 2.7,
      turn: (this.tilt.value + sway(t, .067, 8) * .5 + nods * .4 + shake * .5) * here * DEGREE,
    };
    // His features go a little further than his skull: that is what makes it a turn.
    const fx = across * 1.1 + shake * 1.1, fy = down * .9;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-PAINTING.w / 2, -PAINTING.h);
    drawTrunk(ctx, body, air);

    ctx.translate(0, -LIFT * air);
    place(ctx, art, PIECES.nape);
    ctx.save();
    carried(ctx, head);
    place(ctx, art, PIECES.head);
    const swing = ((this.hair.value - this.across.value) * 1.5 - shake * 1.2 + sway(t, .19, 2) * .25) * here * DEGREE;
    for (const [side, root] of HAIR) hinged(ctx, art, PIECES[side], root, swing * 1.25);
    ctx.restore();
    drawJaw(ctx, art, PIECES['mouth-' + this.mouth], head, (this.chin.value - this.lips.value) * 3.2 * here);
    drawFeatures(ctx, art, head, { fx, fy, lips: this.lips.value * here, droop: this.droop.value * here, brows: this.brows.value * here, look: here > .5 ? this.look : 'At', lid: this.lid * here });
    ctx.translate(0, LIFT * air);
    drawShoulders(ctx, art, air);
    ctx.restore();
  }
}

const pictures = (of: string): number => Object.keys(PIECES).filter(name => name.startsWith(of)).length;
/** How many pictures there are of his hanging jaw on its way up, and of the beast's on its way down. */
const MUMBLES = pictures('mumble-drift-'), SNARLS = pictures('snarl-feral-');

/** His jaw in the paintings that are drawn whole. */
export interface Jaw {
  /** The letter he is at, in the last line he says, his face bowed. */
  readonly mouth: string;
  /** How far he draws his hanging mouth shut, 0 to 1. */
  readonly mumble: number;
  /** How far the jaw of the beast drops, 0 to 1. */
  readonly snarl: number;
}

/**
 * Lays his jaw over a painting of him: `on` is that painting, or a cel of src/render/shed-baker.json, drawn with its top
 * left corner at `x`, `y`, `scale` times as large as it was painted. Each has the jaw of what he does in it, if he does
 * anything with it there. Three cels were painted with two eyes alike: they are given the one he should have.
 */
export function drawFaceOver(ctx: CanvasRenderingContext2D, art: Sheet, on: string | number, { mouth, mumble, snarl }: Jaw, x: number, y: number, scale: number): void {
  for (const name of [`mended-${on}`, `bowed-${on}-${nearestMouth(mouth, BOWED_SHAPES)}`, `mumble-${on}-${Math.round(mumble * MUMBLES)}`, `snarl-${on}-${Math.round(snarl * SNARLS)}`]) {
    const piece = PIECES[name];
    if (!piece) continue;
    const [sx, sy, w, h, left, top] = piece;
    ctx.drawImage(art.img, sx, sy, w, h, x + left * scale, y + top * scale, w * scale, h * scale);
  }
}

/** Where his padlock hangs on the chain of the post, in pixels of that plate. */
const LOCK_HANGS: Pivot = [752, 205];

/** His padlock on the post, knocked aside by `turn`. */
export function drawKnockedLock(ctx: CanvasRenderingContext2D, art: Sheet, turn: number): void {
  place(ctx, art, PIECES.lockPlace);
  hinged(ctx, art, PIECES.lock, LOCK_HANGS, turn);
}

/**
 * The water in the bowl Hugo holds out, in pixels of `shed_hands_bowl.webp`, where it is painted full: the middle of its
 * surface, and its size beside the painted one. Full; then when the floor of the bowl shows; then the last of it, on the low side.
 */
const SURFACES = [{ x: 124, y: 54.7, size: 1 }, { x: 123, y: 65.4, size: .737 }, { x: 113, y: 69, size: .22 }] as const;
/** What is left in the bowl when its floor begins to show. */
const PUDDLE = .28;

/** The bowl with only so much water `left` in it, 0 to 1: over the painting of it full, and in its pixels. */
export function drawWater(ctx: CanvasRenderingContext2D, art: Sheet, left: number): void {
  const [full, low, last] = SURFACES;
  const [from, to, share] = left > PUDDLE ? [full, low, (1 - left) / (1 - PUDDLE)] as const : [low, last, 1 - left / PUDDLE] as const;
  const size = from.size + (to.size - from.size) * share;
  place(ctx, art, PIECES.bowlBare);
  ctx.save();
  ctx.globalAlpha *= Math.min(1, left / .07);
  ctx.translate(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share);
  ctx.scale(size, size);
  ctx.translate(-full.x, -full.y);
  place(ctx, art, PIECES.bowlWater);
  ctx.restore();
  place(ctx, art, PIECES.bowlRim);
}

/** His loose hair, and where it holds to his head. */
const HAIR: readonly (readonly [side: string, root: Pivot])[] = [['hairLeft', [178, 66]], ['hairRight', [268, 40]]];

/** How far his head is from where it was painted, in pixels, and turned. */
interface Carriage { readonly x: number; readonly y: number; readonly turn: number }

/** Moves the pen with his head. */
function carried(ctx: CanvasRenderingContext2D, { x, y, turn }: Carriage): void {
  ctx.translate(NECK.at[0] + x, NECK.at[1] + y);
  ctx.rotate(turn);
  ctx.translate(-NECK.at[0], -NECK.at[1]);
}

/** How much of the movement of his head a row of his neck takes: all of it at his jaw, none at his collar. */
const follows = (row: number): number => 1 - smoothstep(NECK.top, NECK.foot, row);

/**
 * Draws his jaw and his neck, `chin` pixels lower at the chin. The jaw is whole. The neck is drawn in rows that lean and
 * stretch, each from where the one above ends to where the next begins, as skin does.
 */
function drawJaw(ctx: CanvasRenderingContext2D, art: Sheet, jaw: Piece | undefined, head: Carriage, chin: number): void {
  if (!jaw) return;
  const [sx, sy, w, h, left, top] = jaw, middle = left + w / 2, [px, py] = NECK.at;
  /** Where the middle of a row has gone. */
  const gone = (row: number): Pivot => {
    const share = follows(row), turn = head.turn * share, x = middle - px;
    const y = row + chin * smoothstep(NECK.top, CHIN, row) * (1 - smoothstep(CHIN, NECK.foot, row)) - py;
    return [px + head.x * share + x * Math.cos(turn) - y * Math.sin(turn), py + head.y * share + x * Math.sin(turn) + y * Math.cos(turn)];
  };
  for (let row = top; row < top + h;) {
    const until = Math.min(top + h, row < NECK.top ? NECK.top : row + NECK.row), tall = until - row;
    const from = gone(row), to = gone(until), turn = head.turn * (follows(row) + follows(until)) / 2;
    ctx.save();
    ctx.transform(Math.cos(turn), Math.sin(turn), (to[0] - from[0]) / tall, (to[1] - from[1]) / tall, from[0], from[1]);
    // Each row goes a pixel under the next, or the light comes through between them.
    const deep = Math.min(tall + 1, top + h - row);
    ctx.drawImage(art.img, sx, sy + row - top, w, deep, -w / 2, 0, w, deep);
    ctx.restore();
    row = until;
  }
}

/** How much of the droop each half of his moustache takes: the right one is painted curled up, and has further to come down. */
const DROOPS = { left: .5, right: 1.7 };

interface Features { readonly fx: number; readonly fy: number; readonly lips: number; readonly droop: number; readonly brows: number; readonly look: Look; readonly lid: number }

/** What lies on his face: his nose and his cheeks, the moustache over his mouth, the eye he sees with, his brows. */
function drawFeatures(ctx: CanvasRenderingContext2D, art: Sheet, head: Carriage, { fx, fy, lips, droop, brows, look, lid }: Features): void {
  ctx.save();
  carried(ctx, head);
  ctx.translate(fx, fy);
  place(ctx, art, PIECES.face);
  hinged(ctx, art, PIECES.moustacheLeft, [233, 100], -droop * DROOPS.left * DEGREE, 0, -lips * 1.1);
  hinged(ctx, art, PIECES.moustacheRight, [236, 99], droop * DROOPS.right * DEGREE, 0, -lips * 1.1);
  const lidded = lid > .86 ? 'shut' : `${look}-${lid > .5 ? 'half' : lid > .2 || brows < -.55 ? 'low' : 'open'}`;
  place(ctx, art, PIECES['eye-' + lidded]);
  // His brows hold by their outer ends. Pleading, the inner ones go up; ashamed, the whole of them comes down.
  const up = Math.max(0, brows), low = Math.max(0, -brows);
  hinged(ctx, art, PIECES.browLeft, [186, 74], (-up * 3.2 + low * 1) * DEGREE, 0, -up * .5 + low * 1.3);
  hinged(ctx, art, PIECES.browRight, [263, 54], (up * 3 - low * 1) * DEGREE, 0, -up * .5 + low * 1.3);
  ctx.restore();
}

/** Pixels his shoulders rise when he breathes in, and how much wider he is then. */
const LIFT = 4, SWELL = .011;
const lifted = (row: number): number => LIFT * (1 - smoothstep(TRUNK.top, TRUNK.foot, row));
const swollen = (row: number): number => 1 + SWELL * smoothstep(170, 310, row) * (1 - smoothstep(310, TRUNK.foot, row));

/** His body from the belly down, with `air` (0 to 1) in it: rows of his painting, drawn up and out. His legs do not move. */
function drawTrunk(ctx: CanvasRenderingContext2D, body: Sheet, air: number): void {
  const { w, h, middle } = PAINTING;
  ctx.drawImage(body.img, 0, TRUNK.foot, w, h - TRUNK.foot, 0, TRUNK.foot, w, h - TRUNK.foot);
  for (let row = TRUNK.foot - TRUNK.row; row >= TRUNK.top; row -= TRUNK.row) {
    const top = row - lifted(row) * air, foot = row + TRUNK.row - lifted(row + TRUNK.row) * air;
    const wide = 1 + (swollen(row + TRUNK.row / 2) - 1) * air, tall = (foot - top) / TRUNK.row;
    ctx.drawImage(body.img, 0, row, w, TRUNK.row + 1, middle - middle * wide, top, w * wide, (TRUNK.row + 1) * tall);
  }
}

/** His shoulders, over his neck. */
function drawShoulders(ctx: CanvasRenderingContext2D, art: Sheet, air: number): void {
  const piece = PIECES.shoulders;
  if (!piece) return;
  const [sx, sy, w, h, left, top] = piece, wide = 1 + (swollen(TRUNK.top) - 1) * air;
  ctx.drawImage(art.img, sx, sy, w, h, PAINTING.middle + (left - PAINTING.middle) * wide, top - LIFT * air, w * wide, h);
}
