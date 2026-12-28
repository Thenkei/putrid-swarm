import { carManeuver, PARKED } from '../core/car-path';
import type { DrivewayImpact } from '../core/driveway';
import type { YardState } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import { BOARDING_VIEW, type carDepartureShot, departureView, GRAVEL } from '../render/car-departure';
import { approachView, type ApproachShot, sampleApproach } from '../render/hero-approach';
import type { Point } from '../render/projection';
import { ASTRIDE, GRIP, LET_GO, TOUCHDOWN } from '../render/rail-load';
import { CAT_BONNET_AT, CAT_LANDS_AT, sampleYardCat } from '../render/yard-cat';
import { yardSound } from './yard-audio';

type Shot = NonNullable<ReturnType<typeof carDepartureShot>>;
interface Contact {
  at: number;
  source: Point;
  sound: Sfx;
  level: number;
  rate: number;
}

/** The scene clock owns every contact. A dropped frame can cross several
 * cues, and the short repeat departure joins the same list mid-turn. */
export class DepartureAudio {
  private readonly cues: Contact[] = [];
  private next = 0;
  private readonly sounding = new Set<Sfx>();

  constructor(private readonly shot: Shot, private readonly approach: ApproachShot | null,
    private readonly boarding: number, impacts: ReadonlyMap<number, DrivewayImpact>, yard: YardState, catWake: number | null) {
    const add = (at: number, source: Point, sound: Sfx, level: number, rate = 1) => {
      if (at > 0) this.cues.push({ at, source, sound, level, rate });
    };
    if (approach) {
      for (const { at, position, sound } of approach.cues) {
        if (sound === 'moped_door' && (approach.start === 'window' || yard.barricades[approach.start].hp <= 0)) continue;
        const hero = sampleApproach(approach, at);
        const source = position ?? hero.position;
        const landing = hero.climb && Math.abs(hero.climb.progress - TOUCHDOWN) < .001;
        const level = sound === 'step_gravel' ? .32 : .6;
        const rate = sound === 'step_gravel' ? 1 + .06 * Math.sin(at * 11) : 1;
        add(at, source, sound, landing ? level * 1.32 : level, landing ? .89 : rate);
      }
      for (const { at, duration, fence } of approach.climbs) {
        const rail = { x: fence.x + .5, y: fence.y + .5 };
        // The hand and boot are already on the walk track. The wood takes
        // his weight and releases it on the very same beats as the drawing.
        add(at + (GRIP + ASTRIDE) / 2 * duration, rail, 'effort_breath', approach.oneArmed ? .82 : .54);
        add(at + ASTRIDE * duration, rail, 'rail_creak', .94, approach.oneArmed ? .81 : 1);
        add(at + LET_GO * duration, rail, 'rail_creak', .38, 1.44);
      }
      if (catWake !== null) {
        add(catWake + .07, sampleYardCat(.07), 'yard_cat', .85);
        add(catWake + CAT_BONNET_AT, sampleYardCat(CAT_BONNET_AT), 'cat_bonnet', .65);
        add(catWake + CAT_LANDS_AT, sampleYardCat(CAT_LANDS_AT), 'step_gravel', .30, 1.32);
      }
      const foot = approach.plan.legs.at(-1)!.to;
      const keys = shot.board.keys;
      add(boarding + keys[1]! + .22 * (keys[2]! - keys[1]!), foot, 'step_gravel', .24, .93);
      add(boarding + keys[2]!, foot, 'hand', .32, .88);
      add(boarding + keys[5]!, PARKED, 'wagon_spring', .72, approach.oneArmed ? .90 : 1);
    }
    add(boarding + shot.latchAt, PARKED, 'car_latch', 1);
    const start = boarding + shot.rollAt;
    const roll = (at: number) => carManeuver(at - start, shot.route).position;
    // Let each change of direction pick up gravel on the first marked tyre
    // contact. A short repeat joins the already running tyre bed in TravelScene.
    const marks = GRAVEL[shot.route];
    if (shot.reverseEnd && marks.length) {
      add(start + marks[0]!.at, marks[0]!, 'wagon_gravel', .6, shot.route === 'carefulReverse' ? .7 : .84);
      add(start + shot.reverseEnd, roll(start + shot.reverseEnd), 'wagon_spring', .31, 1.14);
    }
    const forward = marks.find(p => p.at >= shot.forwardAt - shot.rollAt);
    if (forward && boarding >= 0) add(start + forward.at, forward, 'wagon_gravel', .8, 1.08);
    const verge = boarding + shot.duration - .25;
    add(verge, roll(verge), 'hedge_leaves', .32, .78);
    for (const hit of impacts.values()) {
      const at = start + hit.at;
      const source = { x: hit.before.x + .5, y: hit.before.y + .5 };
      if (hit.after.broken) add(at, source, 'broken', .8);
      else add(at, source, 'horn', .42);
      add(at + .06, roll(at + .06), 'wagon_spring', hit.after.broken ? .84 : .37, hit.after.broken ? .84 : 1.14);
    }
    this.cues.sort((a, b) => a.at - b.at);
  }

  advance(previous: number, now: number): void {
    while (this.next < this.cues.length && this.cues[this.next]!.at <= now) {
      const { at, sound, source, level, rate } = this.cues[this.next++]!;
      if (at <= previous || (sound === 'effort_breath' && audio.speaking)) continue;
      const view = this.approach && at < this.boarding ? approachView(this.approach, at, BOARDING_VIEW)
        : departureView(this.shot, at - this.boarding);
      yardSound(view, source, sound, level, rate);
      this.sounding.add(sound);
    }
  }

  stop(): void {
    this.next = this.cues.length;
    for (const sound of this.sounding) audio.fadeOut(sound, .07);
    this.sounding.clear();
  }
}
