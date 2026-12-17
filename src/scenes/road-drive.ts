import { journey, roadMotion, type Approach, type Journey } from '../core/journey';
import type { GameState } from '../core/types';
import { sprite } from '../engine/assets';
import { calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';
import { drawDrivingCabin } from '../render/travel-cabin';
import { wheelGrip, roadsideFigure } from '../render/road-paint';
import { drawPlate, oneArmed } from './common';
import { RoadRadio } from './road-radio';
import './road-drive.css';

// The same illustrated wagon leaves the yard and takes the road. Only the
// landscape moves through the windscreen. The radio owns the travel clock.
export class RoadDrive {
  private readonly radio: RoadRadio;
  private readonly plan: Journey;
  private elapsed = 0;
  private tap = 0;
  private stopped = false;

  constructor(
    private readonly state: GameState,
    private readonly outbound: boolean,
    approach: Approach | undefined,
    private readonly summary: HTMLElement,
    skip: () => void,
  ) {
    this.plan = journey(state, outbound, approach);
    this.radio = new RoadRadio(state, this.plan, summary);
    summary.classList.add('on-road');
    summary.querySelector<HTMLElement>('.center-col')!.onclick = skip;
  }

  get driving() { return !this.stopped; }
  get memory() { return this.radio.memory; }
  key(code: string) { this.radio.key(code); }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.radio.stop();
    this.summary.classList.remove('on-road');
  }

  update(dt: number) {
    if (this.stopped) return;
    if (!this.radio.extended) this.elapsed += dt;
    const left = this.plan.seconds - this.elapsed;
    if (left <= 0) return this.stop();
    this.tap = this.radio.update(dt, left);
  }

  render(ctx: CanvasRenderingContext2D) {
    if (this.stopped) return false;
    const {seconds, approach} = this.plan;
    const still = calmMotion();
    const t = this.elapsed;
    const left = seconds-t;
    const intro = this.outbound && !still && !this.radio.extended && seconds > 5 ? 1.5 : 0;
    const cabin = sprite('plate_drive_cabin');
    if (!cabin) return false;
    const motion = roadMotion(left, !!approach);
    const progress = 1 - motion.remaining / roadMotion(seconds-intro, !!approach).remaining;
    drawDrivingCabin(ctx, cabin, still ? 0 : progress, approach && left < 3.8
      ? () => roadsideFigure(ctx, approach, still ? 0 : motion.remaining, still ? 0 : t) : undefined);
    wheelGrip(ctx, still ? 0 : .045*Math.sin(progress*Math.PI), oneArmed(this.state), still ? 0 : this.tap);
    if (t < intro) {
      drawPlate(ctx,'plate_drive_road',{zoom:1 + t*.025, alpha:1-smoothstep(intro-.42,intro,t)});
    }
    return true;
  }
}
