import { journey, roadMotion, type Approach, type Journey } from '../core/journey';
import type { GameState } from '../core/types';
import { calmMotion } from '../render/lighting';
import { countryRoad } from '../render/country-road';
import { DAY_HOURS } from '../core/data/locations';
import { RoadRadio } from './road-radio';
import './road-drive.css';

// The painted wagon, wheels and verge share the distance travelled, even when braking.
export class RoadDrive {
  private readonly radio: RoadRadio;
  private readonly plan: Journey;
  private elapsed = 0;
  private extraDistance = 0;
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
    if (this.radio.extended) this.extraDistance += dt*roadMotion(left,!!this.plan.approach).speed;
    this.radio.update(dt, left);
  }

  render(ctx: CanvasRenderingContext2D) {
    if (this.stopped) return false;
    const {seconds, approach} = this.plan;
    const still = calmMotion();
    const motion = roadMotion(seconds-this.elapsed,!!approach);
    const distance = roadMotion(seconds,!!approach).remaining - motion.remaining + this.extraDistance;
    return countryRoad(ctx, this.state.seed + this.state.day*17, still ? 0 : distance,
      still ? 0 : motion.speed, still ? 0 : motion.remaining, this.outbound || this.state.escape ? -1 : 1,
      approach, still ? 0 : this.elapsed, 1-this.state.hoursLeft/DAY_HOURS);
  }
}
