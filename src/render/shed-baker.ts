// The baker of the shed, painted moving: which painted sequence takes him from one pose to another, and which
// frame of it shows at a given moment. The cels and their places come from tools/shed-baker.py
// (src/render/shed-baker.json); the scene (src/scenes/shed.ts) decides when and draws.
//
// Every frame is either one of his eight older paintings (`pose`, drawn from its own sprite as it always was) or a
// cel of the atlas, laid in the "seat frame": stage units with the point under him at 0,0, at the scale where a
// sitting pose is SEATED units tall. Each frame also says where the end of his chain is in that frame.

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

/** What he does while he stays in a pose: a painted loop, and how long each of its frames shows. */
export const LOOPS: Partial<Readonly<Record<Pose, { readonly sequence: string; readonly frameSeconds: number }>>> = {
  drift: { sequence: 'drift_loop', frameSeconds: 0.2 },
  // A sip every 1.5 s: the gulps are timed on its swallow (the frame of its second painted key).
  drink: { sequence: 'drink_loop', frameSeconds: 1.5 / 8 },
};

/** The frame index of a cycle `seconds` into it. */
export function cycleIndex(seq: BakerSequence, seconds: number, frameSeconds: number): number {
  const start = seq.cycle ?? 0;
  const length = seq.frames.length - start;
  const n = Math.floor(Math.max(0, seconds) / frameSeconds);
  return start + (((n % length) + length) % length);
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
