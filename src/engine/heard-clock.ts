/** A picture this late on its sound, in seconds, has missed frames: it skips them. */
const LATE = .04;
/** It only goes back to its sound from further ahead than this: seen twice is worse than seen early. */
const EARLY = .12;
/** Between the two it slides, and nobody sees it: the share of the gap closed in a second. */
const SLIDE = 5;

/**
 * The clock of a picture that goes with a recording: lips, captions, cuts. It runs by itself and is drawn to what is
 * heard for as long as the recording moves on. Sound off, blocked by the browser or held by a card that stands still,
 * the picture plays all the same.
 */
export class HeardClock {
  private heard: number | null = null;

  constructor(private seconds = 0) {}

  get time(): number { return this.seconds; }

  /** One frame of `dt` seconds. `heard` is where the recording is on this same clock, null when none can be heard. */
  step(dt: number, heard: number | null): number {
    const moves = heard !== null && this.heard !== null && heard > this.heard;
    this.heard = heard;
    this.seconds += dt;
    if (moves) {
      const gap = heard - this.seconds;
      this.seconds += gap > LATE || gap < -EARLY ? gap : gap * Math.min(1, dt * SLIDE);
    }
    return this.seconds;
  }
}
