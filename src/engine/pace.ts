// Keeps the frame rate even on a machine the art is too heavy for. A steady picture with a little less in it plays
// better than a full one that stutters: when too many frames come late, one thing is given up at a time, and given
// back if that did not help (a browser held to thirty frames a second by a battery saver is not a slow machine).
// Another program can also hold the screen up for a few seconds. That is waited out, and what was given up is tried
// again once the picture has been steady for a while, or a passing burst would leave the game blurred for good.

/** A frame later than this was missed, on a 60 Hz screen and faster ones alike. */
const LATE_MS = 25;
/** Longer than any frame, on the slowest machine: the window was hidden. */
const ABSENT_MS = 1000;
/** How long frames are judged together. Not a number of frames: the slower the machine, the longer it would wait for help. */
const WINDOW_MS = 2000;
/** What a new scene, or a change of quality, is given to settle before it is judged. */
const SETTLE_MS = 750;
/** One late frame in ten shows. */
const TOLERATED = .1;
/** Windows in a row that must be late: a burst from outside is over sooner. */
const PERSISTENT = 3;
/** Steady windows before something is given back. Doubled each time that turns out to be too much. */
const PATIENCE = 6;
/** What a step must cut the late frames to, or the average frame, to be worth keeping. */
const WORTH = { late: .75, gap: .9 } as const;
/** Milliseconds of script beyond which the processor is what is late, and not the graphics card. */
const BUSY_MS = 9;

export interface Quality {
  /** Share of the full rate at which the pictures beside the main one are refreshed. */
  readonly side: number;
  /** Share of the canvas's full pixel density. */
  readonly density: number;
}

const SIDE = [1, .5] as const;
const DENSITY = [1, .8, .65] as const;
const FULL: Quality = { side: 1, density: 1 };

type Step = { readonly before: Quality; readonly late: number; readonly gap: number; readonly knob: keyof Quality };

const lower = (steps: readonly number[], value: number): number | undefined => steps.find(step => step < value);
const higher = (steps: readonly number[], value: number): number => [...steps].reverse().find(step => step > value) ?? 1;
const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1]!;

export class Pace {
  quality: Quality = FULL;
  /** Kinds of scene already known to be too heavy: they start where they were left. */
  private readonly known = new Map<unknown, Quality>();
  private kind: unknown;
  private settle = SETTLE_MS;
  private late = 0;
  private elapsed = 0;
  private work: number[] = [];
  private trial: Step | null = null;
  private useless = new Set<keyof Quality>();
  private lateWindows = 0;
  private steadyWindows = 0;
  private patience = PATIENCE;
  /** The quality before something was given back, until a window has shown that the machine holds it. */
  private returning: Quality | null = null;

  /** A scene of this kind takes the screen. */
  enter(kind: unknown): void {
    if (this.kind) this.known.set(this.kind, this.quality);
    this.kind = kind;
    this.quality = this.known.get(kind) ?? FULL;
    this.trial = null;
    this.useless = new Set();
    this.lateWindows = this.steadyWindows = 0;
    this.patience = PATIENCE;
    this.returning = null;
    this.restart();
  }

  /** One displayed frame: the time since the one before it, and the time its script took. */
  frame(gapMs: number, workMs: number): void {
    if (gapMs > ABSENT_MS) return;
    if (this.settle > 0) {
      this.settle -= gapMs;
      return;
    }
    if (gapMs > LATE_MS) this.late++;
    this.elapsed += gapMs;
    const frames = this.work.push(workMs);
    if (this.elapsed < WINDOW_MS) return;
    this.judge(this.late / frames, this.elapsed / frames, median(this.work));
    this.restart();
  }

  private restart(): void {
    this.settle = SETTLE_MS;
    this.late = this.elapsed = 0;
    this.work = [];
  }

  private judge(late: number, gap: number, work: number): void {
    const { trial, returning } = this;
    this.trial = this.returning = null;
    if (trial && late > trial.late * WORTH.late && gap > trial.gap * WORTH.gap) {
      this.quality = trial.before;
      this.useless.add(trial.knob);
      // The machine is as late as it was: the other thing is tried at once.
      this.giveUp(trial.late, trial.gap, work);
      return;
    }
    if (late <= TOLERATED) {
      this.lateWindows = 0;
      if (++this.steadyWindows >= this.patience) this.giveBack();
      return;
    }
    this.steadyWindows = 0;
    if (returning) {
      this.quality = returning;
      this.patience *= 2;
      return;
    }
    // What a first step has begun is carried on at once: this machine is already known to be late.
    if (!trial && ++this.lateWindows < PERSISTENT) return;
    this.lateWindows = 0;
    this.giveUp(late, gap, work);
  }

  private giveUp(late: number, gap: number, work: number): void {
    const side = this.useless.has('side') ? undefined : lower(SIDE, this.quality.side);
    const density = this.useless.has('density') ? undefined : lower(DENSITY, this.quality.density);
    const knob = side !== undefined && (work > BUSY_MS || density === undefined) ? 'side' : density !== undefined ? 'density' : undefined;
    if (!knob) return;
    this.trial = { before: this.quality, late, gap, knob };
    this.quality = { ...this.quality, [knob]: knob === 'side' ? side : density };
  }

  /** The sharpness first: it is what shows most. */
  private giveBack(): void {
    this.steadyWindows = 0;
    const { side, density } = this.quality;
    const knob = density < 1 ? 'density' : side < 1 ? 'side' : undefined;
    if (!knob) return;
    this.returning = this.quality;
    this.quality = { ...this.quality, [knob]: knob === 'density' ? higher(DENSITY, density) : higher(SIDE, side) };
  }
}
