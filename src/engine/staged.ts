// Pictures painted once are too long to paint inside a frame that is being watched. They are written as generators
// that yield between two strokes: spread over the frames ahead of their first use, or finished on the spot by a scene
// that could not wait.

export type Steps<T = void> = Generator<void, T>;

/** One such picture. Whoever asks for it while it is half painted finishes it instead of starting another. */
export class Staged<T> {
  private steps: Steps<T> | undefined;
  private result: { readonly value: T } | undefined;

  constructor(private readonly begin: () => Steps<T>) {}

  /** Paints one more step. True once there is nothing left to paint. */
  step(): boolean {
    if (this.result) return true;
    const steps = this.steps ??= this.begin();
    // Cleared first: a step that throws leaves a spent generator behind, and the next caller has to start over.
    this.steps = undefined;
    const { done, value } = steps.next();
    if (done) this.result = { value };
    else this.steps = steps;
    return !!done;
  }

  /** For another generator: waits for this one step by step. */
  *wait(): Steps<T> {
    while (!this.step()) yield;
    return this.finish();
  }

  finish(): T {
    while (!this.step());
    return this.result!.value;
  }
}

export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** Behind a black screen nothing moves: the work may take most of a frame. */
export const DARK_BUDGET_MS = 12;
/** Beside a scene that is being played, it takes what a frame has to spare. */
export const LIVE_BUDGET_MS = 4;

/** Runs the steps for a few milliseconds of each displayed frame. */
export function overFrames(steps: Steps<unknown>, budgetMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = (): void => {
      try {
        const until = performance.now() + budgetMs;
        do {
          if (steps.next().done) return resolve();
        } while (performance.now() < until);
        requestAnimationFrame(frame);
      } catch (error) {
        reject(error);
      }
    };
    requestAnimationFrame(frame);
  });
}
