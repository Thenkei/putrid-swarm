import moves from './neighbour-moves.json';
import { NEIGHBOUR_CELS } from './neighbour-cels';

/**
 * What the man across the street does on the garden feed, cel by cel. Every cel of neighbour-moves.webp is baked by
 * tools/garden-moves.py on the registration of neighbour-cels.json (his body on the anchor column, his boots on the
 * feet row), so drawing one is only choosing it.
 *
 * His body is always drawn on the simulation's point: the player aims him past them by it, and they find him by it.
 * Moving, the cel is chosen from the ground he has covered: the run's cels are even phases of one stride, each with its
 * legs sheared at bake time so that the boot he stands on goes back across the cel exactly as far as his body goes on,
 * which holds a planted boot on the path to within half a cel's travel. Holding still, he goes from pose to pose
 * through painted in-betweens, one every `STEP` seconds, always by way of his half crouch (`hub`).
 */

export type Hold = 'hub' | 'listen' | 'kneel' | 'lookL' | 'saluteL' | 'lookR' | 'saluteR';
type Node = keyof typeof moves.poses;

/** What the scene asks of him this frame. */
export interface Want {
  time: number;
  /** The simulation's point under him, in feed pixels. */
  x: number;
  /** Which way he covers ground: running right, bolting left, giving ground crouched, or not at all. */
  moving: 'run' | 'bolt' | 'back' | null;
  /** The pose he should hold when he is not covering ground. */
  hold: Hold;
  lifting: boolean;
  /** He answers the lamp with a raised hand: held still, the salute; on the move, the run with his arm up. */
  saluting?: boolean | undefined;
}

export interface Drawn {
  /** Index of the cel in the atlas, COLUMNS to a row. */
  cel: number;
  /** Feed column of his anchor: the simulation's point. */
  x: number;
  flip: boolean;
  /** Painted from the top of the cel down to its highest paint, in cel pixels. */
  top: number;
  crouched: boolean;
  /** Arm up: the cel of neighbour-lift.webp he is drawn on instead (the run cel with his arm raised)... */
  lifted?: number | undefined;
  /** ...and its palm, cel pixels ahead of his anchor and above his feet. */
  palm?: readonly [number, number] | undefined;
}

/** Seconds a painted in-between stays on screen when he changes pose. */
export const STEP = .055;
/** Seconds each in-between of getting up into the run, and of the turn on the spot, stays on screen: one frame. */
const QUICK = .03;
const S = NEIGHBOUR_CELS.scale;
/** A jump of the simulation this large (a new garden, a refuge) is a new start, not a move. */
const SNAP = 60;
/** Less than this of the point's travel in a frame is standing still. */
const STILL = .05;

// The chains of poses, each from the half crouch: a pose is reached by going down to the crouch they share and up.
const PARENT: Record<Node, Node | null> = {
  hub: null, listen1: 'hub', listen: 'listen1', kneel1: 'hub', kneel: 'kneel1',
  lookL1: 'hub', lookL: 'lookL1', saluteL1: 'lookL', saluteL: 'saluteL1',
  lookR: 'hub', saluteR1: 'lookR', saluteR: 'saluteR1',
};

function chain(node: Node): Node[] {
  const out: Node[] = [];
  for (let at: Node | null = node; at; at = PARENT[at]) out.unshift(at);
  return out;
}

/** The next pose on the way from `from` to `to`. */
export function towards(from: Node, to: Node): Node {
  if (from === to) return to;
  const target = chain(to);
  const at = target.indexOf(from);
  return at >= 0 ? target[at + 1]! : PARENT[from]!;
}

const run = moves.run;
const slots = run.cels.length;
const palms = moves.lift.palms as unknown as readonly (readonly [number, number])[] | null;
/** Rows the lifting cels have above the run's, for his raised arm. */
export const LIFT_HEADROOM = moves.lift.headroom;
/** Feed pixels his body covers over one whole stride. */
export const STRIDE_PX = (run.step[0]! + run.step[1]!) * S;
/** Phase at which the second leg comes down: the run is not split in even halves when the painter's legs were not. */
const halfway = run.step[0]! / (run.step[0]! + run.step[1]!);
const backPx = moves.back.step * S;
const backCels = moves.back.cels.length;

/** Column, relative to the body, of the boot he stands on at a phase of the run, in cel pixels. */
export function plantedAt(phase: number) {
  return phase < halfway ? run.contacts[0]! - phase * (run.step[0]! + run.step[1]!) : run.contacts[1]! - (phase - halfway) * (run.step[0]! + run.step[1]!);
}

/** The even run cel nearest a phase. */
export function runSlot(phase: number) {
  return Math.round(phase * slots) % slots;
}

const frac = (v: number) => v - Math.floor(v);

type State =
  | { kind: 'hold'; node: Node; since: number }
  | { kind: 'rise'; since: number; origin: number }
  | { kind: 'run'; origin: number; dir: 1 | -1 }
  | { kind: 'stop'; frames: number[]; since: number }
  | { kind: 'spin'; frames: number[]; since: number; then: 'bolt' | 'stop' }
  | { kind: 'back'; origin: number; finishing: { since: number; from: number } | null };

export interface Motion {
  state: State;
  /** The simulation's point the last frame, to follow how far it went. */
  last: number;
  /** Where his boots came down while he ran, in feed pixels, the newest last. */
  prints: { x: number; time: number }[];
  /** The run's phase the last frame, to know when a boot comes down. */
  phase: number;
}

export function startMotion(x: number, hold: Hold = 'hub'): Motion {
  return { state: { kind: 'hold', node: hold, since: -Infinity }, last: x, prints: [], phase: 0 };
}

const pose = (node: Node) => moves.poses[node];

function drawn(cel: number, x: number, flip: boolean, crouched: boolean): Drawn {
  return { cel, x, flip, top: moves.tops[cel]!, crouched };
}

/** The run's cel for the ground covered since `origin`, drawn on his point. */
function runCel(motion: Motion, state: Extract<State, { kind: 'run' }>, want: Want): Drawn {
  const phase = frac((want.x - state.origin) * state.dir / STRIDE_PX);
  // A boot comes down at each contact: where the cycle passes 0 or its halfway mark.
  const was = motion.phase;
  if (was > phase + .5 || (was < halfway && phase >= halfway)) {
    motion.prints.push({ x: want.x + state.dir * plantedAt(phase) * S, time: want.time });
    if (motion.prints.length > 8) motion.prints.shift();
  }
  motion.phase = phase;
  const i = runSlot(phase);
  const shown = drawn(run.cels[i]!, want.x, state.dir < 0, false);
  // Under the washing, or answering the lamp on his way, his arm is up and his legs go on as they were.
  return (want.lifting || want.saluting) && palms && state.dir > 0 ? { ...shown, lifted: i, palm: palms[i] } : shown;
}

/** The shuffle step's cel for the ground given since `origin`, drawn on his point. */
function backCel(origin: number, x: number) {
  const i = Math.round(frac((origin - x) / backPx) * backCels) % backCels;
  return drawn(moves.back.cels[i]!, x, false, true);
}

/** Starting to cover ground from wherever he stands still. */
function setOff(motion: Motion, going: 'run' | 'bolt' | 'back', want: Want) {
  const { time, x } = want;
  if (going === 'run') {
    // He sets off on the even cel whose planted boot is where the half crouch's front boot was.
    motion.phase = run.start / slots;
    motion.state = { kind: 'rise', since: time, origin: x - motion.phase * STRIDE_PX };
  } else if (going === 'bolt') {
    motion.state = { kind: 'spin', frames: moves.spin, since: time, then: 'bolt' };
  } else {
    // Half a cel into the shuffle, so the first frame already shows a boot going back.
    motion.state = { kind: 'back', origin: x + .5 / backCels * backPx, finishing: null };
  }
}

/**
 * One frame of him. `motion` is changed in place: the scene keeps one per garden and passes it back every frame.
 */
export function stepMotion(motion: Motion, want: Want): Drawn {
  const { time, x } = want;
  const moved = x - motion.last;
  motion.last = x;
  if (Math.abs(moved) > SNAP) motion.state = { kind: 'hold', node: 'hub', since: time };
  const going = want.moving ?? (moved > STILL ? 'run' : moved < -STILL ? 'back' : null);
  const state = motion.state;

  switch (state.kind) {
    case 'hold':
    case 'stop': {
      if (going) { setOff(motion, going, want); break; }
      if (state.kind === 'stop') {
        if (time - state.since >= STEP * state.frames.length) motion.state = { kind: 'hold', node: 'hub', since: time };
        break;
      }
      if (state.node !== want.hold && time - state.since >= STEP) {
        state.node = towards(state.node, want.hold);
        state.since = time;
      }
      break;
    }
    case 'rise': {
      if (going !== 'run') { motion.state = { kind: 'hold', node: 'hub', since: time }; break; }
      if (time - state.since >= QUICK) motion.state = { kind: 'run', origin: state.origin, dir: 1 };
      break;
    }
    case 'run': {
      if (going === (state.dir > 0 ? 'run' : 'bolt')) break;
      if (state.dir > 0 && going === 'bolt') { motion.state = { kind: 'spin', frames: moves.spin, since: time, then: 'bolt' }; break; }
      if (going === 'back') { setOff(motion, 'back', want); break; }
      const i = runSlot(motion.phase);
      if (state.dir < 0) {
        // Back in his shelter he turns round to face the way he will go again, then settles.
        motion.state = { kind: 'spin', frames: [...moves.spin].reverse(), since: time, then: 'stop' };
        break;
      }
      // Stopped where his point stopped: from the cel he is on, down into the half crouch.
      motion.state = { kind: 'stop', frames: [moves.stop.sinks[i]!], since: time };
      break;
    }
    case 'spin': {
      if (time - state.since < QUICK * state.frames.length) break;
      if (state.then === 'bolt') {
        // Running the other way, from the stride's second contact: the spin ends on its mirror.
        motion.phase = halfway;
        motion.state = { kind: 'run', origin: x + halfway * STRIDE_PX, dir: -1 };
      } else {
        motion.state = { kind: 'stop', frames: [moves.stop.sinks[0]!], since: time };
      }
      break;
    }
    case 'back': {
      if (going === 'back') { state.finishing = null; break; }
      if (going) { setOff(motion, going, want); break; }
      // Stopped: the shuffle he was in is finished on the spot, a painted cel at a time, before he settles.
      const now = Math.round(frac((state.origin - x) / backPx) * backCels) % backCels;
      state.finishing ??= { since: time, from: now };
      const i = state.finishing.from + Math.floor((time - state.finishing.since) / STEP);
      if (state.finishing.from === 0 || i >= backCels) motion.state = { kind: 'hold', node: 'hub', since: time };
      else return drawn(moves.back.cels[i]!, x, false, true);
      break;
    }
  }
  return show(motion, want);
}

/** The cel for the state as it stands now, always on his point. */
function show(motion: Motion, want: Want): Drawn {
  const state = motion.state;
  const { x, time } = want;
  switch (state.kind) {
    case 'hold': return drawn(pose(state.node), x, false, true);
    case 'rise': return drawn(moves.rise, x, false, true);
    case 'run': return runCel(motion, state, want);
    case 'stop': {
      const k = Math.min(state.frames.length - 1, Math.floor((time - state.since) / STEP));
      return drawn(state.frames[k]!, x, false, true);
    }
    case 'spin': {
      const k = Math.min(state.frames.length - 1, Math.floor((time - state.since) / QUICK));
      return drawn(state.frames[k]!, x, false, false);
    }
    case 'back': return backCel(state.origin, x);
  }
}

/** The cels he goes through a gate on: his face to the camera a moment, then over the sill on the two narrow ones of his run. */
const GOING_IN = [moves.spin[0]!, run.cels[8]!, run.cels[20]!] as const;

/** On his way in, `through` from 0 to 1. The gate's perspective moves him: his point stays the simulation's. */
export function goingIn(x: number, through: number): Drawn {
  return drawn(GOING_IN[Math.min(GOING_IN.length - 1, Math.floor(through * GOING_IN.length))]!, x, false, false);
}

/** Reduced motion: the pose for what he does, at his point, with no stride and no in-between. */
export function stillFrame(want: Want): Drawn {
  if (want.moving === 'run' || want.moving === 'bolt') return drawn(run.cels[0]!, want.x, want.moving === 'bolt', false);
  return drawn(pose(want.hold), want.x, false, true);
}

export const MOVES = moves;
