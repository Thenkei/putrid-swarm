// The baker of the shed, painted moving: which painted sequence takes him from one pose to another, and which
// frame of it shows at a given moment. The cels and their places come from tools/shed-baker.py
// (src/render/shed-baker.json); the scene (src/scenes/shed.ts) decides when and draws.
//
// Every frame is either one of his eight older paintings (`pose`, drawn from its own sprite as it always was) or a
// cel of the atlas, laid in the "seat frame": stage units with the point under him at 0,0, at the scale where a
// sitting pose is SEATED units tall. Each frame also says where the end of his chain is in that frame.

import { swung } from './alive';
import { hash2, smoothstep } from './noise';
import LAYOUT from './shed-baker.json';

export type Pose = 'feral' | 'drift' | 'lucid' | 'lunge' | 'drink' | 'knead' | 'slump' | 'stand';

export interface BakerFrame {
  /** Where the shackle is, from the point under him, in seat-frame units. */
  readonly shackle: readonly number[];
  /** An older painting… */
  readonly pose?: string;
  /** …or a cel of the atlas. */
  readonly cel?: number;
  /** Drawn between two painted keys. */
  readonly mid?: boolean;
}

export interface BakerSequence {
  readonly frames: readonly BakerFrame[];
  /** The frame a cycle starts again from; none for a movement that ends. */
  readonly cycle?: number;
  /** False when no chain is on him (walking away, his shadow). */
  readonly chain?: boolean;
  /** From this frame on, the shackle lies on the floor where `shackle` says, a prop of its own. */
  readonly dropped?: number;
}

/** x, y, width and height in the atlas; the offset of its top-left corner from the point under him; pixels per unit. */
export type CelRect = readonly [number, number, number, number, number, number, number];

export const SEATED = 400;

export const BAKER = LAYOUT as unknown as {
  readonly sprite: string;
  /** Standing, he is this many times as tall as sitting. */
  readonly standing: number;
  readonly cels: readonly CelRect[];
  readonly props: { readonly shackle?: number };
  readonly sequences: Readonly<Record<string, BakerSequence>>;
};

export const sequence = (name: string): BakerSequence | undefined => BAKER.sequences[name];

/** The painted changes of pose: each plays forward from the first to the second, and backward the other way. */
export const TWEENS: readonly (readonly [Pose, Pose, string])[] = [
  ['feral', 'drift', 'feral_drift'],
  ['drift', 'lucid', 'drift_lucid'],
  ['lucid', 'drink', 'lucid_drink'],
  ['drift', 'drink', 'drift_drink'],
  ['knead', 'lucid', 'knead_lucid'],
  ['knead', 'drift', 'knead_drift'],
  ['lucid', 'slump', 'lucid_slump'],
  ['slump', 'drink', 'slump_drink'],
];

export interface Step {
  readonly sequence: string;
  readonly reverse: boolean;
  readonly from: Pose;
  readonly to: Pose;
}

/** The fewest painted changes from one pose to another, or null when no painting leads there. */
export function pathBetween(from: Pose, to: Pose): Step[] | null {
  if (from === to) return [];
  const edges = TWEENS.filter(([, , name]) => sequence(name)).flatMap(([a, b, name]): Step[] => [
    { sequence: name, reverse: false, from: a, to: b },
    { sequence: name, reverse: true, from: b, to: a },
  ]);
  const came = new Map<Pose, Step | null>([[from, null]]);
  const queue: Pose[] = [from];
  while (queue.length) {
    const at = queue.shift()!;
    for (const edge of edges) {
      if (edge.from !== at || came.has(edge.to)) continue;
      came.set(edge.to, edge);
      if (edge.to === to) {
        const path: Step[] = [];
        for (let step: Step | null | undefined = edge; step; step = came.get(step.from)) path.unshift(step);
        return path;
      }
      queue.push(edge.to);
    }
  }
  return null;
}

/** The frame a share `u` (0..1) of the way through a movement, played backward when `reverse`. */
export function frameAt(frames: readonly BakerFrame[], u: number, reverse = false): BakerFrame {
  const last = frames.length - 1;
  const index = Math.round(Math.min(1, Math.max(0, u)) * last);
  return frames[reverse ? last - index : index]!;
}

/**
 * Getting up, a share `u` (0..1) of the way: which frame shows, and how much lower than it was painted he still is in it.
 * Where no in-between leads to a painted key, he starts low and pushes himself up into it.
 */
export function rising(frames: readonly BakerFrame[], u: number): { readonly index: number; readonly bent: number } {
  const at = Math.min(1, Math.max(0, u)) * (frames.length - 1), index = Math.round(at);
  const led = index === 0 || frames[index]!.mid || frames[index - 1]!.mid;
  return { index, bent: led ? 0 : .05 * (1 - smoothstep(-.5, 0, at - index)) };
}

/** What he does while he stays in a pose: a painted loop, and how long each of its frames shows. */
export const LOOPS: Partial<Readonly<Record<Pose, { readonly sequence: string; readonly frameSeconds: number }>>> = {
  drift: { sequence: 'drift_loop', frameSeconds: 0.2 },
  // A sip every 1.5 s: the gulps are timed on its swallow (the frame of its second painted key).
  drink: { sequence: 'drink_loop', frameSeconds: 1.5 / 8 },
};

/** How far his lips are in the bowl, 0 to 1, `seconds` into the loop of his drinking: he sips, then his head goes up to swallow. */
export function sipping(seconds: number): number {
  const t = seconds % 1.5;
  return smoothstep(.15, .35, t) * (1 - smoothstep(.8, .98, t));
}

/** The frame index of a cycle `seconds` into it. */
export function cycleIndex(seq: BakerSequence, seconds: number, frameSeconds: number): number {
  const start = seq.cycle ?? 0;
  const length = seq.frames.length - start;
  const n = Math.floor(Math.max(0, seconds) / frameSeconds);
  return start + (((n % length) + length) % length);
}

/** `seconds` into a cycle, `by` seconds nearer to the frame it starts on, the shorter way round. It stops there. */
export function homeward(seq: BakerSequence, seconds: number, frameSeconds: number, by: number): number {
  const round = (seq.frames.length - (seq.cycle ?? 0)) * frameSeconds, into = seconds % round;
  if (into * 2 <= round + frameSeconds) return Math.max(0, into - by);
  return into + by < round ? into + by : 0;
}

// ───────────────────────────── The beast on his chain ─────────────────────────────

/** Chained, he puts his hand down as he does at the end of a recoil. The cels of his lunge are kept for a lunge. */
const [PLANTED, REACHING] = sequence('recoil')!.frames.slice(-3) as [BakerFrame, BakerFrame];

/** In seconds of the sound of his chain: its three recordings clank at about these two moments, and he heaves then. */
const HEAVES = [.54, .88] as const;
/** What shows of him from when, in a hard pull: his hand goes to the floor and holds it. In any other it never gets there. */
const HARD: readonly (readonly [from: number, frame: BakerFrame | null])[] = [[.42, REACHING], [.52, PLANTED], [1.14, REACHING], [1.26, null]];
const SOFT: typeof HARD = [[.48, REACHING], [1.02, null]];
/** In seconds: nothing of it is left. A number like another, for what is reckoned from it. */
const LONG_AGO = 1000;
/** Disturbed, he is back in his crouch in this long. */
const LETS_GO = .18;
/** One pull in three is a hard one, at no fixed place among them: the first is. */
const isHard = (nth: number): boolean => Math.floor(hash2(Math.floor(nth / 3), 3, 41) * 3) === nth % 3;

/** The beast: he is the one who pulls on the chain that is heard, and his jaw opens as loud as he is heard to snarl. */
export class Beast {
  private since = LONG_AGO;
  /** When he let go of the chain, if he was disturbed. */
  private until = Infinity;
  private hard = false;
  private pulled = 0;
  private snarled = LONG_AGO;
  private gape = 0;

  /** `loud`: how loud his snarl is, 25 times a second. */
  constructor(private readonly loud: readonly number[]) {}

  /** His chain is heard. */
  pulls(): void {
    this.hard = isHard(this.pulled++);
    this.since = 0;
    this.until = Infinity;
  }

  /** He is heard. */
  snarls(): void { this.snarled = 0; }

  /** `free`: he crouches there, in no other movement, and Hugo is out of his reach. */
  step(dt: number, free: boolean): void {
    this.since += dt;
    this.snarled += dt;
    if (!free) this.until = Math.min(this.until, this.since);
    const loud = free ? this.loud[Math.floor(this.snarled * 25)] ?? 0 : 0;
    this.gape += (loud - this.gape) * (1 - Math.exp(-dt * 26));
  }

  /** What shows of him while he pulls. Null: he only crouches. */
  get frame(): BakerFrame | null {
    const at = Math.min(this.since, this.until);
    let now: BakerFrame | null = null;
    for (const [from, frame] of this.hard ? HARD : SOFT) if (at >= from) now = frame;
    if (this.since <= this.until) return now;
    return now && this.since - this.until < LETS_GO / 2 ? REACHING : null;
  }

  /** 0 to 1: how far his jaw has dropped. */
  get jaw(): number { return this.gape; }

  /** How hard he pulls now, 0 to 1: he throws himself on the chain twice, and holds it between. */
  private get effort(): number {
    const t = this.since, held = smoothstep(.44, .56, t) * (1 - smoothstep(1.06, 1.36, t));
    return held * (.55 + .45 * this.heaves(since => smoothstep(-.06, .02, since) * (1 - smoothstep(.06, .28, since)))) * (this.hard ? 1 : .45) * this.grip;
  }

  /** Something that both heaves set off, each from its own moment. Those he did not get to are left out. */
  private heaves(what: (since: number) => number): number {
    return HEAVES.reduce((sum, at) => sum + (at < this.until ? what(this.since - at) : 0), 0);
  }

  private get grip(): number { return 1 - smoothstep(0, LETS_GO, this.since - this.until); }

  /** How far he leans away from where he is chained: less than 0 as he gathers himself. */
  get lean(): number {
    return this.effort - .28 * smoothstep(.12, .34, this.since) * (1 - smoothstep(.4, .52, this.since)) * this.grip;
  }

  /** The chain from his ankle: how much of its slack he has taken, 0 to 1, and how much it shivers, -1 to 1. */
  get chain(): { readonly taut: number; readonly shiver: number } {
    const t = this.since;
    const stirs = smoothstep(.02, .42, t) * (1 - smoothstep(1, 1.3, t)) * this.grip;
    const rattles = Math.sin(t * 34) * smoothstep(0, .12, t) * (1 - smoothstep(.36, .52, t)) * this.grip * .18;
    return { taut: Math.max(stirs * .3, Math.min(1, this.effort * 1.1)), shiver: rattles + this.heaves(since => swung(since, 6.2, 6.5)) * (this.hard ? 1 : .55) };
  }

  /** The padlock on the post, -1 to 1: both heaves knock it, and it settles by itself. */
  get knock(): number {
    return this.since > 2.4 ? 0 : this.heaves(since => swung(since - .03, 2.7, 4.6)) * (this.hard ? 1 : .5);
  }
}

const [RISING, BOWED] = sequence('lunge')!.frames.slice(1) as [BakerFrame, BakerFrame];
/** In what order he shows as his head comes up, from his bowed back to his crouch (null). */
const HEAD_UP = [BOWED, RISING, REACHING, null] as const;
const HEAD_UP_SECONDS = .62;
const tallness = (frame: BakerFrame | null): number => (frame?.cel === undefined ? SEATED : -BAKER.cels[frame.cel]![5]);

/**
 * At the door he is bowed over his chain until Hugo speaks, and then his head comes up, `since` seconds ago. `tall`: how
 * much each picture is stretched, so that he rises without a stop from one to the next.
 */
export function headUp(since: number): { readonly frame: BakerFrame | null; readonly tall: number } {
  const now = tallness(BOWED) + (SEATED - tallness(BOWED)) * smoothstep(0, HEAD_UP_SECONDS, since);
  const frame = HEAD_UP.reduce((near, next) => (Math.abs(tallness(next) - now) < Math.abs(tallness(near) - now) ? next : near));
  return { frame, tall: now / tallness(frame) };
}

/** Exit choreography, in seconds of the ending: he gets up, stands, then walks past toward the door. */
export const EXIT = {
  rise: 1.4,
  riseSeconds: 1.2,
  walk: 3.6,
  /** The frames before the cycle (the standing figure, the first step), then each frame of the cycle. */
  setOffFrameSeconds: 0.1,
  walkFrameSeconds: 0.125,
  walkSeconds: 2,
  /** How far toward the eye he comes (0 none, 1 all the way), and how far across, in units at his first distance. */
  approach: 0.55,
  across: 300,
  /** His eyes, as a share of his standing height: the horizon of a viewer as tall as he is. */
  eyes: 0.93,
} as const;
