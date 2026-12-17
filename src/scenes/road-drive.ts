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
    private readonly arrivalSeconds: number,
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
    // A skip during boarding or on the road must not flash the arrival receipt.
    if (this.elapsed < this.plan.seconds) this.summary.hidden = true;
    else this.summary.classList.remove('on-road');
  }

  update(dt: number) {
    if (this.stopped) return;
    if (!this.radio.extended) this.elapsed += dt;
    const left = this.plan.seconds - this.elapsed;
    if (left <= 0) {
      this.elapsed = this.plan.seconds;
      return this.stop();
    }
    if (this.radio.extended) this.extraDistance += dt * roadMotion(left + this.arrivalSeconds, true).speed;
    this.radio.update(dt, left);
  }

  render(ctx: CanvasRenderingContext2D, arrivalAge: number) {
    const {seconds, approach} = this.plan;
    const still = calmMotion();
    // Keep rolling under the arrival text. The car, tyres and verge all stop at
    // the same point, even when the radio has extended the trip.
    const duration = seconds + this.arrivalSeconds;
    const motion = roadMotion(duration - this.elapsed - arrivalAge, true);
    const distance = roadMotion(duration, true).remaining - motion.remaining + this.extraDistance;
    return countryRoad(ctx, this.state.seed + this.state.day*17, still ? 0 : distance,
      still ? 0 : motion.speed, still ? 0 : motion.remaining, this.outbound || this.state.escape ? -1 : 1,
      approach, still ? 0 : this.elapsed + arrivalAge, 1-this.state.hoursLeft/DAY_HOURS);
  }
}
