import { wagonCondition } from '../core/wagon-condition';
import { BRAKING_SECONDS, journey, roadMotion, type Approach, type Journey } from '../core/journey';
import { convoyLeg, dayProgress, type ConvoyLeg } from '../core/escape';
import type { GameState } from '../core/types';
import { applyMorning, calmMotion } from '../render/lighting';
import { CELLS_PER_METRE, countryRoad, ROAD_VIEW } from '../render/country-road';
import { countryOf, type Country } from '../render/road-country';
import { smoothstep } from '../render/noise';
import { DAY_HOURS } from '../core/data/locations';
import { oneArmed } from './common';
import { RoadRadio } from './road-radio';
import './road-drive.css';

// The painted wagon, wheels and verge share the distance travelled, even when braking.
export class RoadDrive {
  private readonly radio?: RoadRadio;
  private readonly plan: Journey;
  /** The stretch of the last day's convoy this is, with its own road and its own hour. */
  private readonly leg: ConvoyLeg | undefined;
  private readonly country: Country;
  private elapsed = 0;
  private duration: number;
  private extraDistance = 0;
  private stopped = false;

  constructor(
    private readonly state: GameState,
    private readonly outbound: boolean,
    approach: Approach | undefined,
    private readonly summary: HTMLElement,
    arrivalSeconds: number,
    resumeLoad = false,
    bootKey?: string,
  ) {
    this.plan = journey(state, outbound, approach);
    this.leg = convoyLeg(state);
    this.country = countryOf(state);
    this.duration = this.plan.seconds + arrivalSeconds;
    if (resumeLoad) {
      // Return directly to the parked frame, with no second ignition or radio broadcast.
      const stop = state.outing?.returnStop;
      this.duration = this.elapsed = stop?.seconds ?? this.duration;
      if (stop) this.extraDistance = stop.metres - roadMotion(this.duration, true).remaining;
      this.stopped = true;
      return;
    }
    this.radio = new RoadRadio(state, this.plan, summary, bootKey);
    summary.classList.add('on-road');
  }

  get driving() { return !this.stopped; }
  get secondsToStop() { return this.duration - this.elapsed; }
  get memory() { return this.radio?.memory; }
  get parked() {
    return calmMotion() ? { metres: 0, seconds: 0 }
      : { metres: roadMotion(this.duration, true).remaining + this.extraDistance, seconds: this.duration };
  }
  key(key: string) { if (!this.summary.hidden) this.radio?.key(key); }

  stop(arrived = false) {
    if (this.stopped) return;
    this.stopped = true;
    // A skip during boarding or on the road must not flash the arrival receipt: what is written over the road stays as it
    // is, and goes to black with it.
    this.radio?.stop(!arrived);
    if (arrived) this.summary.classList.remove('on-road');
  }

  /** Open the boot report here. Trim only the remaining cruise, so the
   * picture and the wheels keep their exact position and current speed. */
  pullOver() {
    this.duration = Math.min(this.duration, this.elapsed + BRAKING_SECONDS);
    this.stop(true);
  }

  update(dt: number) {
    if (this.stopped || !this.radio) return;
    if (!this.radio.extended) this.elapsed += dt;
    const left = this.plan.seconds - this.elapsed;
    if (left <= 0) {
      this.elapsed = this.plan.seconds;
      return this.stop(true);
    }
    if (this.radio.extended) this.extraDistance += dt * roadMotion(this.secondsToStop, true).speed;
    this.radio.update(dt, left);
  }

  /** Outbound travel has already charged the fare in hours. Let the light
   * travel with the car, reaching the committed clock at the arrival. */
  daylight(departureHours: number | undefined, arrivalAge: number | 'stop') {
    // The convoy's clock is in its log: the hours of the refuge stand still while it is on the road.
    if (this.leg) return dayProgress(this.leg.minutes);
    const end = this.state.hoursLeft;
    if (departureHours === undefined || arrivalAge === 'stop' || calmMotion()) return 1 - end / DAY_HOURS;
    const progress = smoothstep(0, this.plan.seconds, this.elapsed + arrivalAge);
    return 1 - (departureHours + (end - departureHours) * progress) / DAY_HOURS;
  }

  render(ctx: CanvasRenderingContext2D, arrivalAge: number | 'stop', dusk = 1 - this.state.hoursLeft / DAY_HOURS) {
    const {approach} = this.plan;
    const still = calmMotion();
    // Keep rolling under the arrival text. The car, tyres and verge all stop at
    // the same point, even when the radio has extended the trip.
    const duration = this.duration;
    const time = arrivalAge === 'stop' ? duration : Math.min(duration, this.elapsed + arrivalAge);
    const motion = roadMotion(duration - time, true);
    const distance = roadMotion(duration, true).remaining - motion.remaining + this.extraDistance;
    const condition = wagonCondition(this.state, time);
    const painted = countryRoad(ctx, this.state.seed + this.state.day*17 + (this.leg?.number ?? 0)*101, still ? 0 : distance,
      still ? 0 : motion.speed, still ? 0 : motion.remaining, this.outbound || !!this.state.escape,
      approach, still ? 0 : time, dusk, oneArmed(this.state),
      this.outbound && !this.state.escape ? { ...condition, load: 0 } : condition,
      { left: still ? 0 : duration - time }, this.country);
    if (painted && this.leg) applyMorning(ctx, ROAD_VIEW, dusk, still ? 0 : distance * CELLS_PER_METRE, time);
    return painted;
  }
}
