// The heifer of la Vachette walking the course on her painted cels (tools/vachette-cow.py).
//
// The course moves a marker along the track; she follows it on foot. Her walk is turned by the ground she
// covers: from one cel to the next she moves by the step her planted hooves need to hold still (`steps` in
// vachette-cow.json), so the cel shown depends on how far she has walked, never on the time. When the marker
// stops she walks on to the nearest cel she can halt from and puts her lifted hoof down (`halts`); when it moves
// on she lifts it again and sets off. She never walks backwards: when the marker comes back behind her (a new
// gate starts a little behind where the last one closed) she stands until it reaches her.
//
// Positions are percentages of the arena's width, as the marker's are.
import LAYOUT from './vachette-cow.json';

/** The share of the arena's width one cel spans (`.vachette-cow` in styles.css). */
export const COW_WIDTH = 23;
/** Percent of the arena per pixel of a cel. */
const PER_PX = COW_WIDTH / LAYOUT.cel.w;
/** Where each walk cel starts along the stride, in pixels of a cel, and the stride. */
const STARTS = LAYOUT.steps.reduce<number[]>((at, step, i) => [...at, (at[i] ?? 0) + step], [0]);
const STRIDE = STARTS.pop()!;
/** Her fastest walk, in percent of the arena per second: a little above the course's fastest gate (16.7). */
export const COW_TOP_SPEED = 18;
/** How hard she closes on the marker or on where she will halt, per second. */
const CLOSING = 5;
/** The slowest she walks before she halts, so she arrives. */
const CREEP = 4;
/** How long she holds the cel halfway through putting her hoof down, or lifting it. */
export const COW_HALF_STEP = 0.11;

export type CowCel = { cel: number; x: number };
type State =
  | { kind: 'standing'; halt: number }
  | { kind: 'halting'; halt: number; left: number }
  | { kind: 'setting-off'; halt: number; left: number }
  | { kind: 'walking' };


/** The walk cel at a distance walked, and the distance at which it started. */
function walkCel(walked: number): { cel: number; start: number } {
  // Counted in whole strides, so a cel starts at the same place on every frame it is shown.
  const cycle = Math.floor((walked + 1e-6) / STRIDE);
  const within = walked - cycle * STRIDE;
  let cel = 0;
  while (cel + 1 < STARTS.length && STARTS[cel + 1]! <= within + 1e-6) cel++;
  return { cel, start: cycle * STRIDE + STARTS[cel]! };
}

export class CowWalk {
  /** Ground covered since she stood at `origin`, in pixels of a cel. */
  private walked = 0;
  private state: State = { kind: 'standing', halt: 0 };

  /** She stands at `origin`, on the first halt, until the marker moves. */
  constructor(private readonly origin: number) {}

  /** Where she is, without the quantisation of the cels. */
  get at(): number {
    return this.origin + this.walked * PER_PX;
  }

  get moving(): boolean {
    return this.state.kind !== 'standing';
  }

  /**
   * Moves her by `dt` seconds toward the marker at `target`, which moves at `speed` percent per second
   * (0 when it holds still). A call with `dt` 0 shows a change of the marker at once: a set-off starts on the cel
   * where the hoof lifts.
   */
  update(dt: number, target: number, speed: number): void {
    let time = dt;
    // A frame can pass through several states (a halt ending and a set-off starting): at most a few.
    for (let guard = 0; guard < 4; guard++) {
      const state = this.state;
      if (state.kind === 'standing') {
        if (!this.wantsToGo(target, speed)) return;
        this.state = { kind: 'setting-off', halt: state.halt, left: COW_HALF_STEP };
        continue;
      }
      if (state.kind === 'halting' || state.kind === 'setting-off') {
        // Changing her mind halfway: the same cel, played the other way.
        const going = this.wantsToGo(target, speed);
        if (state.kind === 'halting' && going) {
          this.state = { kind: 'setting-off', halt: state.halt, left: COW_HALF_STEP - state.left };
          continue;
        }
        if (time <= 0) return;
        const spent = Math.min(time, state.left);
        state.left -= spent;
        time -= spent;
        if (state.left > 0) return;
        this.state = state.kind === 'halting' ? { kind: 'standing', halt: state.halt } : { kind: 'walking' };
        continue;
      }
      if (time <= 0) return;
      const stop = this.stopFor(target, speed);
      const here = this.at;
      let pace: number;
      if (stop === null) pace = Math.max(CREEP, Math.min(COW_TOP_SPEED, speed + CLOSING * (target - here)));
      else pace = Math.max(CREEP, Math.min(COW_TOP_SPEED, CLOSING * (stop - this.walked) * PER_PX));
      const next = this.walked + (pace * time) / PER_PX;
      if (stop !== null && next >= stop - 1e-6) {
        time = Math.max(0, time - ((stop - this.walked) * PER_PX) / pace);
        this.walked = stop;
        this.state = { kind: 'halting', halt: LAYOUT.halts.findIndex(halt => halt.from === walkCel(stop).cel), left: COW_HALF_STEP };
        continue;
      }
      this.walked = next;
      return;
    }
  }

  /** The cel to show and where its centre line stands. */
  frame(): CowCel {
    const state = this.state;
    if (state.kind === 'walking') {
      const { cel, start } = walkCel(this.walked);
      return { cel, x: this.origin + start * PER_PX };
    }
    const [half, standing] = LAYOUT.halts[state.halt]!.cels as [number, number];
    return { cel: state.kind === 'standing' ? standing : half, x: this.at };
  }

  /** Whether the marker asks her to walk: it is running ahead of her, or it holds still past her next halt. */
  private wantsToGo(target: number, speed: number): boolean {
    if (speed > 0) return target > this.at;
    return this.haltNear(target) > this.walked + 1e-6;
  }

  /** Where she should halt, in ground walked, or null to keep up with a running marker. */
  private stopFor(target: number, speed: number): number | null {
    if (speed > 0 && target >= this.at) return null;
    return this.haltNear(target);
  }

  /** The halt nearest the marker that is not behind her. */
  private haltNear(target: number): number {
    const want = (target - this.origin) / PER_PX;
    let best = Infinity;
    const cycle = Math.floor(Math.max(want, this.walked) / STRIDE) - 1;
    for (let c = cycle; c <= cycle + 2; c++) {
      for (const halt of LAYOUT.halts) {
        const at = c * STRIDE + STARTS[halt.from]!;
        if (at < this.walked - 1e-6) continue;
        if (best === Infinity || Math.abs(at - want) < Math.abs(best - want)) best = at;
      }
    }
    return best;
  }
}

/** The gate has closed on nothing: she balks, turns round, and is back in the arena (seconds, percent of the arena). */
const BOLT = { balk: 0.13, skid: 1.4, gathers: 230, fastest: 150, strides: 3.2 } as const;

export interface CowBolt extends CowCel {
  /** Facing back the way she came, once she has turned. */
  readonly turned: boolean;
  /** How far each bound takes her off the ground, as a share of her height, and how she pitches in it (degrees). */
  readonly lift: number;
  readonly pitch: number;
}

/** Where she is `since` seconds after the miss that let her go at `from`. She gallops too fast for a hoof to be seen planted. */
export function cowBolts(from: number, since: number): CowBolt {
  if (since < BOLT.balk) {
    const back = Math.sin(since / BOLT.balk * Math.PI / 2);
    return { cel: LAYOUT.halts[0]!.cels[0]!, x: from + BOLT.skid * back, turned: false, lift: 0, pitch: -7 * back };
  }
  const t = since - BOLT.balk, gathered = BOLT.fastest / BOLT.gathers;
  const gone = t < gathered ? BOLT.gathers * t * t / 2 : BOLT.fastest * (t - gathered / 2);
  const stride = t * BOLT.strides, pace = Math.min(1, t / gathered);
  return {
    cel: Math.floor(stride * LAYOUT.walk) % LAYOUT.walk, x: from + BOLT.skid - gone, turned: true,
    lift: .07 * pace * Math.abs(Math.sin(stride * Math.PI)), pitch: 5 * pace * Math.sin(stride * 2 * Math.PI),
  };
}

/** The cel's place in the atlas, as a CSS background position (the cels laid out `columns` by `rows`). */
export function cowCelPosition(cel: number): string {
  const column = cel % LAYOUT.columns, row = Math.floor(cel / LAYOUT.columns);
  return `${(column * 100) / (LAYOUT.columns - 1)}% ${(row * 100) / (LAYOUT.rows - 1)}%`;
}

/** The atlas's size as a CSS background size. */
export const COW_ATLAS_SIZE = `${LAYOUT.columns * 100}% ${LAYOUT.rows * 100}%`;
/** The cel she stands on when nothing moves (reduced motion): standing after the first halt. */
export const COW_STILL = LAYOUT.halts[0]!.cels[1]!;
