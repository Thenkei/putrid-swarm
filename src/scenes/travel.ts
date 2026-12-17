// A short beat in the old break between the refuge and the village, and back with the boot full.

import { refugeWear } from '../core/refuge';
import type { Approach } from '../core/journey';
import { RoadDrive } from './road-drive';
import { stoveOnPorch } from '../core/stove';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { MOON_NIGHT, packTrail, wreckSector } from '../core/epics';
import { wagonPlan, type WagonPlan, type DrivewayImpact } from '../core/driveway';
import type { DepartureRoute } from '../core/car-path';
import { DAY_HOURS } from '../core/data/locations';
import { MIGRATION_NIGHT } from '../core/data/waves';
import type { Cost, GameState } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { assetUrl, sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, line } from '../engine/i18n';
import { impactCount } from './driveway';
import { hush, say } from '../engine/voice';
import { BOARDING_VIEW, carDepartureShot, carManeuver, departingCar, departureView } from '../render/car-departure';
import { approachView, heroApproachShot, sampleApproach, type ApproachShot } from '../render/hero-approach';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { drawDrivingCabin } from '../render/travel-cabin';
import { smoothstep } from '../render/noise';
import { CAT_BONNET_AT, CAT_LANDS_AT, CAT_SETTLES_AT, catWakeTime, sampleYardCat } from '../render/yard-cat';
import { applyDaylight, dayDeviceVisual, drawWorld, houseLights, prepareWorld, type Particle, type View } from '../render/world';
import { costLine, drawPlate, oneArmed, shellChip, tripLine } from './common';
import { leavingValley } from '../core/journey';
import { houseInMirror } from '../render/escape-film';

// The wagon is already passing behind the tree line. Keep the cut short
// enough to carry its motion into the painted road and cabin.
const CANOPY_CUT_SECONDS = 0.15;
const ROAD_FADE_IN = 0.3;
/** The road noise comes up slowly, under the engine that was just started. */
const ROAD_AUDIO_FADE_IN = 2.2;
const OUTBOUND_PLATES = ['plate_drive_road', 'plate_drive_cabin'] as const;
const STAGE = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };

function paintFade(ctx: CanvasRenderingContext2D, opacity: number): void {
  if (opacity <= 0) return;
  ctx.fillStyle = `rgba(0, 0, 0, ${opacity})`;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

const STILL_VIEW: View = { ...STAGE, rot: 0, zoom: 1.65, cx: 13.5, cy: 13.2 };
const STILL_BOARD = .98;
const STILL_SEATED = 1.61;
const STILL_ROAD = 2.10;
const GRAVEL_PUFFS = [0.45, 0.7, 0.96, 1.26, 1.62, 2] as const;
const GRAVEL_DUST_LIFE = 0.5;

function gravelDust(elapsed: number, forward: number, route: DepartureRoute): Particle[] {
  const dust: Particle[] = [];
  for (const delay of GRAVEL_PUFFS) {
    const age = elapsed - forward - delay;
    if (age <= 0 || age >= GRAVEL_DUST_LIFE) continue;
    const { position, yaw } = carManeuver(forward + delay, route);
    dust.push({
      kind: 'dust',
      x: position.x + Math.sin(yaw) * 0.95,
      y: position.y - Math.cos(yaw) * 0.95,
      age,
      life: GRAVEL_DUST_LIFE,
      radius: 0.62,
    });
  }
  return dust;
}

// These paintings are lit for daytime. The dusk return and roadblock plates have their own light.
const DAYLIGHT_PLATES = new Set(['plate_village', 'plate_town', 'plate_trunk', ...OUTBOUND_PLATES]);

export interface TravelOptions {
  readonly plate: string;
  readonly approach?: Approach;
  readonly title: string;
  readonly sub: string;
  /** Arrival clock for an outbound drive that already has a committed destination. */
  readonly arrival?: string;
  /** Refuge state before the drive uses any daylight. */
  readonly departure?: GameState;
  /** App clock when the return starter follows the door slam at the location. */
  readonly ignitionAt?: number;
  /** What is in the boot, when driving home. */
  readonly loot?: Cost;
  /** Shotgun shells in the boot with it. */
  readonly shells?: number;
  readonly mopedDisplaced?: Cost;
  /** What the outing handed over or had taken on the way. */
  readonly lost?: Cost;
  /** A last line under the load: what it still allows before dark. */
  readonly note?: string;
  readonly next: (windscreen?: HTMLCanvasElement, seamless?: boolean) => void;
}

export class TravelScene implements Scene {
  private time = 0;
  private done = false;
  private shot: ReturnType<typeof carDepartureShot> = null;
  private approach: ApproachShot | null = null;
  private catWake: number | null = null;
  private stills = false;
  private boardingStart = 0;
  private roadStart = 0;
  private drive?: RoadDrive;
  private lastView?: HTMLCanvasElement;
  private recapAt: number | null = null;
  private summary!: HTMLElement;
  private proceed!: HTMLButtonElement;
  private readLoad?: HTMLButtonElement;
  private held = false;
  private engineStarted = false;
  private engineStopped = false;
  private plate: string;
  private readonly impacts: Map<number, DrivewayImpact>;
  private readonly plan: WagonPlan | null;
  private readonly firstBreak: DrivewayImpact | undefined;
  private reactionEnds = 0;
  private crushPending = false;

  constructor(
    private readonly app: App,
    private readonly options: TravelOptions,
  ) {
    this.plate = options.plate;
    const departure = options.departure;
    this.plan = departure ? wagonPlan(departure) : null;
    const hits = this.plan?.impacts ?? [];
    this.impacts = new Map(hits.map(hit => [hit.before.id, hit]));
    this.firstBreak = hits.find(hit => hit.after.broken);
  }

  enter(): void {
    audio.setMusic('none');
    const { title, sub, arrival, loot, shells, lost, mopedDisplaced, note, departure } = this.options;
    if (departure) {
      if (this.plan?.warning) void audio.prepareSample(this.plan.warning);
      if (this.firstBreak) void audio.prepareSample('vo_car_crush');
      // Every confirmed outing already increments a persisted visit count.
      const outings = this.plan?.outings ?? 0;
      const variants = [...OUTBOUND_PLATES, this.options.plate];
      const plate = variants[outings % variants.length];
      if (plate && sprite(plate)) this.plate = plate;
      const armless = oneArmed(departure);
      // Keep Hugo's first walk to the car and any consequential manoeuvre.
      // On a clear repeat trip, cut straight from the latch to the moving wagon.
      const showYard = !outings || (armless && !departure.flags['fm:thought:arm']) || !!this.plan?.warning || this.impacts.size > 0;
      if (showYard) this.shot = carDepartureShot(armless, this.plan?.route, !!this.plan?.warning);
      if (this.shot) {
        this.stills = calmMotion();
        this.approach = heroApproachShot(this.stills ? 0 : outings, armless, departure.yard.houseHp / HOUSE_MAX_HP);
        if (this.approach && sprite('yard_cat')) this.catWake = catWakeTime(this.approach);
        if (this.stills && !this.approach) this.shot = null;
      }
      if (this.shot) {
        this.boardingStart = this.stills ? STILL_BOARD : this.approach?.duration ?? 0;
        this.roadStart = this.stills ? STILL_ROAD : this.boardingStart + this.shot.duration;
        if (this.stills) prepareWorld(STILL_VIEW);
        else if (this.approach) prepareWorld(approachView(this.approach, 0, BOARDING_VIEW), BOARDING_VIEW);
        else prepareWorld(BOARDING_VIEW);
      } else {
        audio.play('car_latch');
        this.startEngine();
      }
      if (showYard && !this.approach) this.departureLine(departure);
      if (this.firstBreak && !this.shot) this.reactToBreak();
    }
    if (!this.shot) audio.setAmbience('car', ROAD_AUDIO_FADE_IN);
    const some = (cost: Cost | undefined): cost is Cost => cost !== undefined && Object.values(cost).some((n) => (n ?? 0) > 0);
    const s = S();
    const bikeArt = mopedDisplaced && assetUrl('epic_moped_art');
    const bike = bikeArt ? el('img') : null;
    if (bike && bikeArt) {
      bike.src = bikeArt;
      bike.alt = '';
    }
    const load = loot ? el('section', { class: 'travel-load' }, [
      mopedDisplaced ? el('p', { class: 'moped-delivery' }, [
        bike,
        s.encounter.arrival.mopedOnBoard,
      ]) : null,
      some(loot) || shells ? el('p', { class: 'travel-cargo' }, [`${s.loc.trunk} : `, costLine(loot, undefined, '+'), shells ? shellChip(`+${shells}`) : null]) : !mopedDisplaced ? el('p', { text: s.encounter.arrival.empty }) : null,
      some(mopedDisplaced) ? el('p', { class: 'lost' }, [s.encounter.arrival.mopedLeft + ' · ', costLine(mopedDisplaced, undefined, '−')]) : null,
      some(lost) ? el('p', { class: 'lost' }, [`${s.encounter.arrival.lost} : `, costLine(lost, undefined, '−')]) : null,
      note ? el('p', { class: 'muted', text: note }) : null,
    ]) : null;
    const summary = el('div', { class: 'center-col hit' }, [
      el('header', {}, [
        el('h1', { text: title }),
        sub ? el('p', { class: 'travel-time', text: sub }) : null,
        arrival ? el('p', { class: 'travel-arrival', text: arrival }) : null,
        this.impacts.size ? el('p', { class: 'driveway-report', text: line('Allée', 'Driveway') + ' · ' + impactCount([...this.impacts.values()]) }) : null,
      ]),
      load,
    ]);
    summary.addEventListener('click', event => {
      if (event.target instanceof Node && load?.contains(event.target)) this.inspectLoad();
      else if (!this.held) this.finish();
    });
    this.summary = el('div', { class: 'travel-summary' }, [summary]);
    this.summary.hidden = this.shot !== null;

    const state = this.app.state ?? departure;
    if (state) {
      this.drive = new RoadDrive(state, !!departure, this.options.approach, this.summary, this.arrivalSeconds);
    }
    this.proceed = el('button', { class: 'btn skip travel-skip', text: s.map.skipTravel, onClick: () => this.finish() });
    if (load) {
      this.readLoad = el('button', { class: 'btn travel-inspect', text: line('Coffre', 'Boot'), onClick: () => this.inspectLoad() });
      this.readLoad.setAttribute('aria-keyshortcuts', 'C');
      this.readLoad.title = line('Lire le bilan du retour', 'Read the return report') + ' (C)';
      load.addEventListener('wheel', () => this.inspectLoad(), { passive: true });
      load.addEventListener('touchstart', () => this.inspectLoad(), { passive: true });
    }
    this.app.ui.append(el('div', { class: 'travel-hud' }, [
      this.summary, el('div', { class: 'travel-controls' }, [this.readLoad ?? null, this.proceed]),
    ]));
  }

  private get arrivalSeconds(): number {
    return this.options.mopedDisplaced ? 2.4 : this.options.approach ? 0 : 1.25;
  }

  // Reading is free. Only the normal completion callback unloads the car.
  private showLoad(): void {
    if (!this.readLoad) return;
    this.readLoad.textContent = line('Lire le bilan', 'Read report');
    this.proceed.textContent = line('Décharger', 'Unload');
    this.proceed.classList.add('btn-primary');
  }

  private inspectLoad(): void {
    if (this.done || this.held || !this.readLoad) return;
    this.held = true;
    if (this.recapAt === null) {
      this.drive?.pullOver();
      this.recapAt = this.time;
      this.showLoad();
    }
    this.readLoad.hidden = true;
    this.summary.classList.add('reading');
    this.proceed.focus({preventScroll: true});
  }

  private startEngine(): void {
    audio.play('engine_depart');
    this.engineStarted = true;
  }

  private stopEngine(): void {
    if (this.engineStopped) return;
    this.engineStopped = true;
    // A skipped ignition has no engine to wind down. Other road scenes may already be driving.
    if (this.engineStarted || (!this.options.departure && this.options.ignitionAt === undefined)) {
      audio.fadeOut(this.options.departure ? 'engine_depart' : 'engine', 0.5);
      audio.play('engine_stop');
    }
    if (this.readLoad) audio.setAmbience(this.app.state?.day === MIGRATION_NIGHT ? 'none' : 'day');
  }

  private departureLine(departure: GameState): void {
    if (this.plan?.warning) this.reactionEnds = this.time + say(this.plan.warning, { interrupt: true });
    else if (!this.firstBreak) tripLine('car', departure);
  }

  private reactToBreak(): void {
    if (this.time < this.reactionEnds) {
      this.crushPending = true;
      return;
    }
    this.crushPending = false;
    this.reactionEnds = this.time + say('vo_car_crush', { interrupt: true });
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    if (this.options.departure) {
      // The boarding line uses the shared voice channel, unlike the radio.
      hush();
      audio.fadeOut('yard_cat', .08);
      audio.fadeOut('moped_door', .12);
      audio.fadeOut('car_latch', 0.18);
    }
    // A roadside conversation starts on the same painted stop, even if the
    // player skipped during boarding. Never capture the fade or a moving pose.
    let stop: HTMLCanvasElement | undefined;
    if (this.drive && (this.options.approach === 'mail' || this.options.approach === 'camper')) {
      const frame = document.createElement('canvas');
      frame.width = STAGE_W;
      frame.height = STAGE_H;
      if (this.paintRoad(frame.getContext('2d')!, 'stop')) stop = frame;
      if (stop && this.recapAt !== null) this.lastView = stop;
      this.summary.style.visibility = 'hidden';
    }
    this.drive?.stop();
    const flags = this.drive?.memory;
    const state = this.app.state;
    // The escape is a replayable branch. Do not write its radio discoveries into Saturday at home.
    if (state && state.phase !== 'escape' && flags && Object.keys(flags).some(key => flags[key] !== state.flags[key])) {
      this.app.state = { ...state, flags: { ...state.flags, ...flags } };
      this.app.save();
    }
    this.stopEngine();
    this.options.next(stop, !!this.lastView);
  }

  update(dt: number): void {
    if (this.done) return;
    const previous = this.time;
    this.time += dt;
    if (this.crushPending && this.time >= this.reactionEnds) this.reactToBreak();
    if (!this.engineStopped && !this.engineStarted && this.options.ignitionAt !== undefined && this.app.time >= this.options.ignitionAt) {
      audio.play('engine');
      this.engineStarted = true;
    }
    const shot = this.shot;
    const approach = this.approach;
    const { boardingStart, roadStart } = this;
    const crossed = (at: number): boolean => previous < at && this.time >= at;
    if (approach) {
      const doorIntact = approach.start !== 'window' && (this.options.departure?.yard.barricades[approach.start].hp ?? 0) > 0;
      for (const cue of approach.cues) {
        const audible = cue.sound === 'moped_door' ? doorIntact : !this.stills;
        if (audible && crossed(cue.at)) audio.play(cue.sound, .6, cue.sound === 'step_gravel' ? 1 + .06 * Math.sin(cue.at * 11) : 1);
      }
      if (!this.stills && this.catWake !== null) {
        if (crossed(this.catWake + .07)) audio.play('yard_cat', .85);
        if (crossed(this.catWake + CAT_BONNET_AT)) audio.play('cat_bonnet', .65);
        if (crossed(this.catWake + CAT_LANDS_AT)) audio.play('step_gravel', .30, 1.32);
      }
      if (this.options.departure && crossed(boardingStart)) this.departureLine(this.options.departure);
    }
    if (shot) {
      if (crossed(this.stills ? STILL_SEATED : boardingStart + shot.latchAt)) audio.play('car_latch');
      if (crossed(this.stills ? STILL_SEATED + .12 : boardingStart + shot.ignitionAt)) this.startEngine();
      if (crossed(this.stills ? STILL_ROAD : boardingStart + shot.forwardAt)) audio.setAmbience('car', 1);
      if (!this.stills) {
        if (crossed(roadStart - .25)) audio.play('hedge_leaves', .32, .78);
        for (const hit of this.impacts.values()) {
          if (crossed(boardingStart + shot.rollAt + hit.at)) {
            if (hit.after.broken) audio.play('broken', .8);
            else audio.play('horn', .42);
            if (hit === this.firstBreak) this.reactToBreak();
          }
        }
      }
      if (crossed(roadStart)) {
        this.summary.hidden = false;
        if (this.stills && this.firstBreak) this.reactToBreak();
      }
      if (this.time >= roadStart && previous < roadStart + ROAD_FADE_IN) {
        this.summary.style.opacity = String(smoothstep(0, ROAD_FADE_IN, this.time - roadStart));
      }
    }
    if (this.drive && this.time >= roadStart) {
      const wasDriving = this.drive.driving;
      this.drive.update(dt);
      if (this.drive.driving) return;
      if (wasDriving) {
        this.recapAt = this.time;
        this.showLoad();
      }
    }
    // Let the tyres finish braking independently of how long the report stays up.
    const parkedAt = (this.recapAt ?? roadStart) + (this.drive?.secondsToStop ?? this.arrivalSeconds);
    if (this.readLoad && this.time >= parkedAt) this.stopEngine();
    if (this.held) return;
    const duration = parkedAt + (this.readLoad ? 2.25 : 0);
    if (this.time >= Math.max(duration, this.reactionEnds)) this.finish();
  }

  private paintRoad(ctx: CanvasRenderingContext2D, arrivalAge: number | 'stop'): boolean {
    if (!this.drive?.render(ctx, arrivalAge)) return false;
    const state = this.app.state;
    if (state && leavingValley(state)) houseInMirror(ctx, calmMotion() ? 1 : this.time - this.roadStart);
    if (state) applyDayGrade(ctx, STAGE, 1 - state.hoursLeft / DAY_HOURS);
    return true;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { departure } = this.options;
    const shot = this.shot;
    const approach = this.approach;
    if (departure && shot && this.time < this.roadStart) {
      const boardingTime = this.stills
        ? (this.time < STILL_SEATED ? shot.poseEnds[1]! : shot.latchAt)
        : this.time - this.boardingStart;
      const onFoot = approach && this.time < this.boardingStart ? approach : null;
      const heroTime = this.stills && onFoot ? (this.time < .2 ? 0 : onFoot.intro * .85) : this.time;
      const hero = onFoot && sampleApproach(onFoot, heroTime);
      const view = this.stills ? STILL_VIEW : onFoot
        ? approachView(onFoot, heroTime, BOARDING_VIEW)
        : departureView(shot.route, boardingTime - shot.rollAt);
      const { yard } = departure;
      const houseHpRatio = yard.houseHp / HOUSE_MAX_HP;
      const dusk = 1 - departure.hoursLeft / DAY_HOURS;
      const catTime = this.stills ? (onFoot ? -1 : CAT_SETTLES_AT) : this.time - (this.catWake ?? 0);
      const cat = this.catWake === null ? undefined : sampleYardCat(catTime);
      const particles = gravelDust(boardingTime - shot.rollAt, shot.forwardAt - shot.rollAt, shot.route);
      if (!this.stills && approach) {
        for (const cue of approach.cues) {
          const age = this.time - cue.at;
          if (cue.position && cue.sound === 'step_gravel' && age >= 0 && age < .24) {
            particles.push({ kind: 'dust', ...cue.position, age, life: .24, radius: .25 });
          }
        }
        const age = catTime - CAT_LANDS_AT;
        if (cat && age >= 0 && age < .23) {
          const landing = sampleYardCat(CAT_LANDS_AT);
          particles.push({ kind: 'dust', x: landing.x, y: landing.y, age, life: .23, radius: .22 });
        }
      }
      const devices = yard.devices.map(device => {
        const hit = this.impacts.get(device.id);
        if (!hit || this.stills) return dayDeviceVisual(device);
        const age = boardingTime - shot.rollAt - hit.at;
        if (age < 0) return dayDeviceVisual(device);
        // Planks and beams go down along their length; a mast or a lamp throws its grit up from the foot.
        const timber = device.type === 'fence' || device.type === 'barrier' || device.type === 'log';
        if (age < .4) particles.push(hit.after.broken
          ? { kind: 'burst', x: device.x + .5, y: device.y + .5, age, life: .4, facing: device.facing, ...(timber && { rig: 'barrier' as const }) }
          : { kind: 'dust', x: device.x + .5, y: device.y + .5, age, life: .4, radius: .62 });
        const visual = dayDeviceVisual(hit.after);
        if (!hit.after.broken && age < .32) {
          const t = 1 - (1 - age / .32) ** 2;
          return { ...visual, x: device.x + (visual.x - device.x) * t, y: device.y + (visual.y - device.y) * t,
            placementLift: 9 * Math.sin(Math.PI * t) };
        }
        return visual;
      });
      drawWorld(ctx, view, {
        time: this.app.time,
        night: false,
        daylightProgress: dusk,
        wear: refugeWear(departure),
        mopedWreck: this.app.state ? wreckSector(this.app.state) : undefined,
        porchStove: this.app.state ? stoveOnPorch(this.app.state) : false,
        laundrySheet: this.app.state?.day === MOON_NIGHT,
        packTrail: this.app.state ? packTrail(this.app.state) : undefined,
        houseHpRatio,
        carPresent: true,
        exhaustAge: this.stills ? -1 : boardingTime - shot.ignitionAt,
        secondsSinceCarRoll: this.stills ? -1 : boardingTime - shot.rollAt,
        departureRoute: shot.route,
        homesteadLife: { day: departure.day, hornAge: this.stills || boardingTime < shot.ignitionAt ? -1 : boardingTime - shot.ignitionAt },
        ...(cat && { yardCat: cat }),
        ...(hero ? { approachingHero: hero } : { departingCar: departingCar(shot, boardingTime, dusk, this.approach && sampleApproach(this.approach, this.approach.duration).stride?.way) }),
        ...(hero && hero.shot.start !== 'window' && hero.opening > 0 && { houseDoor: { sector: hero.shot.start, open: hero.opening } }),
        devices,
        barricades: yard.barricades,
        decals: yard.decals,
        enemies: [],
        particles,
      });
      applyDaylight(ctx, view, dusk, houseLights(view.rot, yard.barricades, houseHpRatio), this.app.time);
      paintFade(ctx, smoothstep(this.roadStart - CANOPY_CUT_SECONDS, this.roadStart, this.time));
      return;
    }
    if (this.lastView && this.done) {
      // Hold the view at the stop during the fade into the encounter.
      ctx.drawImage(this.lastView, 0, 0, STAGE_W, STAGE_H);
      return;
    }
    const state = this.app.state;
    const departing = state && leavingValley(state);
    if (this.paintRoad(ctx, this.recapAt === null ? 0 : this.time - this.recapAt)) {
      if (shot) paintFade(ctx, 1 - smoothstep(0, CANOPY_CUT_SECONDS, this.time - this.roadStart));
      return;
    }
    const roadTime = this.time - (this.recapAt ?? this.roadStart);
    const reduced = calmMotion();
    const plate = this.drive?.driving ? 'plate_drive_cabin' : this.plate;
    const cabin = plate === 'plate_drive_cabin' && sprite(plate);
    if (cabin && !reduced) drawDrivingCabin(ctx, cabin, Math.min(1, roadTime / 3.6));
    else drawPlate(ctx, plate, { zoom: 1 + (reduced ? 0 : roadTime * .012), oneArmed: oneArmed(state) });
    if (departing && this.drive?.driving) houseInMirror(ctx, reduced ? 1 : roadTime);
    if (state && DAYLIGHT_PLATES.has(plate)) applyDayGrade(ctx, STAGE, 1 - state.hoursLeft / DAY_HOURS);
    if (shot && this.recapAt === null) paintFade(ctx, 1 - smoothstep(0, ROAD_FADE_IN, roadTime));
  }

  onPointerDown(): void {
    if (!this.held) this.finish();
  }

  exit(): void { this.drive?.stop(); }
  onKeyDown(code: string, event?: KeyboardEvent): void {
    if (event && event.target instanceof HTMLButtonElement && (code === 'Enter' || code === 'Space')) return;
    if (code.startsWith('Arrow')) event?.preventDefault();
    if (code === 'KeyC') this.inspectLoad();
    this.drive?.key(code);
    if (code === 'Space' || code === 'Enter' || code === 'Escape') this.finish();
  }
}
