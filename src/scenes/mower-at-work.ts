import { audio } from '../engine/audio';

/** Seconds between two turns of his engine, and between two of his steps. */
const ENGINE_EVERY = 1.4;
const STEP_EVERY = 0.45;
/** He comes closer as he walks up. */
const STEPS = [0.4, 0.62] as const;

/** The Mower at work behind his own shed: his engine runs until a box rattles inside, then he walks up. */
export class MowerAtWork {
  private since = 0;
  private running = true;
  private steps = 0;

  constructor() {
    audio.play('mower', 0.32);
  }

  /** The clatter builds through each turn, even with sounds muted. */
  get rev(): number {
    return this.since / ENGINE_EVERY;
  }

  /** He heard that. */
  startle(): void {
    if (!this.running) return;
    this.stop(0.08);
    this.since = 0;
    this.steps = STEPS.length;
  }

  update(dt: number): void {
    this.since += dt;
    if (this.running && this.since >= ENGINE_EVERY) {
      audio.play('mower', 0.32);
      this.since = 0;
    } else if (this.steps > 0 && this.since >= STEP_EVERY) {
      audio.play('step_gravel', STEPS[STEPS.length - this.steps]!);
      this.steps--;
      this.since = 0;
    }
  }

  stop(fade: number): void {
    if (this.running) audio.fadeOut('mower', fade);
    this.running = false;
  }
}
