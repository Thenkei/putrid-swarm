import { journey, roadMotion, type Approach, type Journey } from '../core/journey';
import type { Cost, GameState } from '../core/types';
import type { RoadView, getRoad } from '../render/road/drive';
import { calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';
import { oneArmed } from './common';
import { RoadRadio } from './road-radio';
import './road-drive.css';

// The journey runs on the same clock over the painted cabin and the 3D road.
// Neither a missed frame nor a lost WebGL context can skip a meeting.
export class RoadDrive {
  private draw: ReturnType<typeof getRoad>;
  private readonly radio: RoadRadio;
  private readonly plan: Journey;
  private readonly view: RoadView;
  private elapsed = 0;
  private frameTime = 0;
  private speed = 9.6;
  private stopped = false;

  constructor(
    state: GameState,
    outings: number,
    daylight: number,
    outbound: boolean,
    cargo: Cost | undefined,
    approach: Approach | undefined,
    private readonly summary: HTMLElement,
    skip: () => void,
  ) {
    this.plan = journey(state, outbound, approach);
    this.view = {
      ...(cargo && { loot: cargo }),
      cabin: true,
      leaving: outbound,
      oneArm: oneArmed(state),
      day: state.day,
      dusk: smoothstep(0.43, 0.99, 1 - daylight),
      steer: 0,
      tap: 0,
      start: state.escape ? (state.escape.length * 71) % 512
        : this.plan.chapter === 'fading' ? 120 : this.plan.chapter ? 1 : (outings * 83 + (outbound ? 1 : 36)) % 512,
    };
    this.radio = new RoadRadio(state, this.plan, summary);
    summary.classList.add('on-road');
    summary.querySelector<HTMLElement>('.center-col')!.onclick = skip;
    if (!calmMotion())
      void import('../render/road/drive')
        .then(({ getRoad }) => {
          if (!this.stopped && !calmMotion()) this.draw = getRoad();
        })
        .catch((error) => this.fallback(error));
  }

  get driving() {
    return !this.stopped;
  }
  get memory() {
    return this.radio.memory;
  }
  key(code: string) {
    this.radio.key(code);
  }

  stop() {
    this.stopped = true;
    this.draw = undefined;
    this.radio.stop();
    this.summary.classList.remove('on-road');
  }

  private fallback(error?: unknown) {
    if (error) console.warn('[road] Using the illustrated journey', error);
    this.draw = undefined;
  }

  update(dt: number) {
    if (this.stopped) return;
    if (!this.radio.extended) this.elapsed += dt;
    const { seconds, approach, chapter } = this.plan;
    const left = seconds - this.elapsed;
    if (left <= 0) return this.stop();
    this.frameTime += dt;
    this.view.tap = this.radio.update(dt, left);
    const motion = roadMotion(left, !!approach);
    this.speed = motion.speed;
    // The opening crane move follows the car out of the yard. Cut to the
    // windscreen for the driver, approaching faces and the last quiet drive.
    this.view.cabin =
      !this.view.leaving || this.elapsed >= (chapter ? 1.32 : 0.87) || chapter === 'quiet' || this.radio.extended;
    this.view.steer = approach && left < 3 ? -0.22 * (1 - smoothstep(0.7, 3, left)) : 0;
    if (approach && !this.radio.extended && left < 3.8) {
      this.view.stop = { kind: approach, distance: motion.remaining };
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    if (!this.draw || this.stopped || calmMotion()) return false;
    try {
      const dt = this.frameTime;
      this.frameTime = 0;
      if (this.draw(ctx, this.view, dt, this.speed)) return true;
      this.fallback();
    } catch (error) {
      this.fallback(error);
    }
    return false;
  }
}
