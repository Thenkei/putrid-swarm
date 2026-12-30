// A short beat in the old break between the refuge and the village, and back with the boot full.

import type { Approach } from '../core/journey';
import { RoadDrive } from './road-drive';
import { DepartureAudio } from './departure-audio';
import { departureBrush, landingLeaves } from '../render/departure-ground';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { scuffedBy, wagonPlan, type WagonPlan, type DrivewayImpact } from '../core/driveway';
import { DAY_HOURS } from '../core/data/locations';
import { MIGRATION_NIGHT } from '../core/data/waves';
import type { GameState } from '../core/types';
import type { ReturnReport } from '../core/return-report';
import { returnLoad } from './return-load';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite, warmArt } from '../engine/assets';
import { audio } from '../engine/audio';
import { dayKey } from '../engine/bindings';
import { el, keepTab } from '../engine/dom';
import { S, line } from '../engine/i18n';
import { drivewayReport } from './driveway';
import { hush, say } from '../engine/voice';
import { BOARDING_VIEW, carDepartureShot, departingCar, departureView, drawCanopyCut, wagonDust } from '../render/car-departure';
import { approachView, heroApproachShot, sampleApproach, type ApproachShot } from '../render/hero-approach';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { drawDrivingCabin } from '../render/travel-cabin';
import { smoothstep } from '../render/noise';
import { CAT_LANDS_AT, CAT_SETTLES_AT, catWakeTime, sampleYardCat } from '../render/yard-cat';
import { drivewayDevices } from '../render/driveway-devices';
import { groundArt, travelArt, yardArt } from '../render/art-sets';
import { prepareRoad } from '../render/country-road';
import { countryArt, countryOf } from '../render/road-country';
import { riverReady } from '../render/river';
import { prepareYard } from '../render/prepare';
import { applyDaylight, dayDeviceVisual, drawWorld, houseLights, prepareWorld, type View } from '../render/world';
import { yardAround } from '../render/yard-picture';
import { drawPlate, heroArt, oneArmed, tripLine } from './common';
import { BRAKING_SECONDS, leavingValley, roadMotion } from '../core/journey';
import { houseInMirror } from '../render/escape-film';

// On an uneventful repeat outing, join the same shot mid-turn.
const REPEAT_EXIT_SECONDS = 2.2;
const ROAD_FADE_IN = 0.3;
/** The road noise comes up slowly, under the engine that was just started. */
const ROAD_AUDIO_FADE_IN = 2.2;
/** Pulling in: the road goes dark as the wagon stops, and the yard comes out of the same dark. */
const ARRIVAL_DIP = { out: .2, in: .24 } as const;
/** From the last step to the boot, open and half emptied: time has passed, so one picture melts into the other. */
const BOOT_AFTER_LATCH = .18;
const BOOT_DISSOLVE = .26;
/** Someone waits at the verge, and the road stays in the picture: what is written over it is gone by the time the wagon stops (seconds). */
const WORDS_LEAVE = .35;
const OUTBOUND_PLATES = ['plate_drive_road', 'plate_drive_cabin'] as const;
const STAGE = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };

function paintFade(ctx: CanvasRenderingContext2D, opacity: number): void {
  if (opacity <= 0) return;
  ctx.fillStyle = `rgba(0, 0, 0, ${opacity})`;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

/** A greeting can cover the room on arrival. Let it finish before using its message bar. */
function skippedDeparture(app: App, report: string): void {
  const notify = () => { if (!app.ui.inert && !app.noted) app.toast(report); };
  const room = app.ui.querySelector<HTMLElement>('.place-hud[inert]');
  if (!room) return notify();
  const greeting = new MutationObserver(() => {
    if (room.inert) return;
    greeting.disconnect();
    if (room.isConnected) notify();
  });
  greeting.observe(room, { attributeFilter: ['inert'] });
}

const STILL_VIEW: View = { ...STAGE, rot: 0, zoom: 1.65, cx: 13.5, cy: 13.2 };
const STILL_BOARD = .98;
const STILL_SEATED = 1.61;
const STILL_ROAD = 2.10;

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
  /** Only the last stretch has an unload decision. */
  readonly load?: { report: ReturnReport; resume: boolean; review: () => void };
  readonly next: (seamless?: boolean) => void;
}

export class TravelScene implements Scene {
  private time = 0;
  private done = false;
  private shot: ReturnType<typeof carDepartureShot> = null;
  private disembark: ReturnType<typeof carDepartureShot> = null;
  private approach: ApproachShot | null = null;
  private catWake: number | null = null;
  private contacts?: DepartureAudio;
  private passage?: ReturnType<typeof departureBrush>;
  private yardStart = 0;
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
  private readonly report: string;
  private readonly plan: WagonPlan | null;
  private readonly firstBreak: DrivewayImpact | undefined;
  /** The yard on either side of the drive, with whoever waits there. */
  private readonly yard: ReturnType<typeof yardAround> | null;
  private readonly bootKey = dayKey('boot');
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
    this.report = drivewayReport(hits);
    this.firstBreak = hits.find(hit => hit.after.broken);
    const yard = departure ?? (options.load && app.state ? { ...app.state, where: 'home' as const } : null);
    this.yard = yard && yardAround(yard, options.approach, this.plan?.route);
  }

  async prepare(): Promise<void> {
    const { departure, load } = this.options;
    // The road is drawn whatever comes before it; at the end of the one home, so is the boot.
    const boot = load ? [heroArt(this.plate, oneArmed(this.app.state))] : [];
    const country = countryOf(this.app.state);
    const art = warmArt([...groundArt(), ...countryArt(country), ...travelArt(), ...boot]);
    const road = Promise.all([art, country.ground.river && riverReady()]).then(() => { prepareRoad(country); });
    if (!departure && (!load || load.resume || calmMotion())) return road;
    const approach = departure ? this.approachOf(departure) : null;
    const views = approach && !calmMotion() ? [approachView(approach, 0, BOARDING_VIEW)] : [];
    await Promise.all([road, prepareYard([...yardArt(), ...travelArt(approach)], [...views, calmMotion() ? STILL_VIEW : BOARDING_VIEW])]);
  }

  private approachOf(departure: GameState): ApproachShot | null {
    return heroApproachShot(calmMotion() ? 0 : this.plan?.outings ?? 0, oneArmed(departure),
      departure.yard.houseHp / HOUSE_MAX_HP, departure.yard.devices);
  }

  enter(): void {
    audio.setMusic('none');
    const { title, sub, arrival, departure, load: cargo } = this.options;
    if (cargo && !cargo.resume && !calmMotion()) {
      this.disembark = carDepartureShot(oneArmed(this.app.state));
      if (this.disembark) prepareWorld(BOARDING_VIEW);
    }
    if (departure) {
      if (this.plan?.warning) void audio.prepareSample(this.plan.warning);
      if (this.firstBreak) void audio.prepareSample('vo_car_crush');
      // Every confirmed outing already increments a persisted visit count.
      const outings = this.plan?.outings ?? 0;
      const variants = [...OUTBOUND_PLATES, this.options.plate];
      const plate = variants[outings % variants.length];
      if (plate && sprite(plate)) this.plate = plate;
      const armless = oneArmed(departure);
      const eventful = !outings || (armless && !departure.flags['fm:thought:arm']) || !!this.plan?.warning || this.impacts.size > 0;
      this.stills = calmMotion();
      if (eventful || !this.stills) this.shot = carDepartureShot(armless, this.plan?.route, !!this.plan?.warning);
      // Check the yard before the wagon leaves. A climb is worth showing
      // even on a repeat outing with a completely clear driving route.
      const approach = this.shot ? this.approachOf(departure) : null;
      const full = eventful || !!approach?.climbs.length;
      if (this.shot && full) {
        this.approach = approach;
        if (this.approach && sprite('yard_cat')) this.catWake = catWakeTime(this.approach);
        if (this.stills && !this.approach) this.shot = null;
      }
      if (this.shot && !full) {
        // The door is shut and the engine is already running. Enter both
        // sound and picture at the same point without replaying the starter.
        this.roadStart = REPEAT_EXIT_SECONDS;
        this.boardingStart = this.roadStart - this.shot.duration;
        prepareWorld(departureView(this.shot, -this.boardingStart));
        this.startEngine(-this.boardingStart - this.shot.ignitionAt);
        audio.play('wagon_gravel', .7, 1.08);
        audio.setAmbience('car', .45);
      } else if (this.shot) {
        this.boardingStart = this.stills ? STILL_BOARD : this.approach?.duration ?? 0;
        this.roadStart = this.stills ? STILL_ROAD : this.boardingStart + this.shot.duration;
        if (this.stills) prepareWorld(STILL_VIEW);
        else if (this.approach) prepareWorld(approachView(this.approach, 0, BOARDING_VIEW), BOARDING_VIEW);
        else prepareWorld(BOARDING_VIEW);
      } else {
        audio.play('car_latch');
        this.startEngine();
      }
      if (full && !this.approach) this.departureLine(departure);
      if (this.firstBreak && !this.shot) this.reactToBreak();
      if (this.shot && !this.stills) {
        this.yardStart = this.app.time;
        this.passage = departureBrush(this.approach, this.shot.route, this.boardingStart + this.shot.rollAt, this.yardStart);
        this.contacts = new DepartureAudio(this.shot, this.approach, this.boardingStart, this.impacts, departure.yard, this.catWake);
      }
    }
    if (cargo?.resume) {
      this.engineStopped = true;
      this.parkedAmbience();
    } else if (!this.shot) audio.setAmbience('car', ROAD_AUDIO_FADE_IN);
    const s = S();
    const load = cargo ? returnLoad(cargo.report, () => this.finish(true)) : null;
    const summary = el('div', { class: 'center-col hit' }, [
      el('header', {}, [
        el('h1', { text: title }),
        sub ? el('p', { class: 'travel-time', text: sub }) : null,
        arrival ? el('p', { class: 'travel-arrival', text: arrival }) : null,
        this.report ? el('p', { class: 'driveway-report', text: this.report }) : null,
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
      this.drive = new RoadDrive(state, !!departure, this.options.approach, this.summary, this.arrivalSeconds,
        cargo?.resume, cargo ? this.bootKey : undefined);
    }
    this.proceed = el('button', { class: 'btn skip travel-skip', text: s.map.skipTravel, onClick: () => this.finish() });
    if (load) {
      this.readLoad = el('button', { class: 'btn travel-inspect', text: line('Coffre', 'Boot'), onClick: () => this.inspectLoad() });
      this.readLoad.prepend(el('kbd', { text: this.bootKey }));
      this.readLoad.setAttribute('aria-keyshortcuts', this.bootKey);
      this.readLoad.title = line('Lire le bilan du retour', 'Read the return report') + ' (' + this.bootKey + ')';
      load.addEventListener('wheel', () => this.inspectLoad(), { passive: true });
      load.addEventListener('touchstart', () => this.inspectLoad(), { passive: true });
    }
    const hud = el('div', { class: 'travel-hud' }, [
      this.summary, el('div', { class: 'travel-controls' }, [this.readLoad ?? null, this.proceed]),
    ]);
    hud.addEventListener('keydown', event => { if (this.held) keepTab(hud, event); });
    this.app.ui.append(hud);
    if (cargo?.resume) this.inspectLoad();
  }

  private get arrivalSeconds(): number {
    return this.options.load?.report.displaced ? 2.4 : this.options.approach ? 0 : 1.25;
  }

  // Reading is free. Only the normal completion callback unloads the car.
  private showLoad(): void {
    if (!this.readLoad) return;
    this.readLoad.replaceChildren(el('kbd', { text: this.bootKey }), line('Lire le bilan', 'Read report'));
    if (!this.options.load?.resume) this.saveDrive('return');
    this.proceed.textContent = line('Décharger', 'Unload');
    this.proceed.classList.add('btn-primary');
  }

  private inspectLoad(): void {
    if (this.done || this.held || !this.readLoad) return;
    this.held = true;
    if (this.recapAt === null) {
      // The road leaves over the lay-by. A drive taken up again is already there when the black lifts.
      if (this.time > 0) this.app.dissolve();
      this.drive?.pullOver();
      this.recapAt = this.time;
      this.showLoad();
    }
    this.readLoad.hidden = true;
    this.stopEngine();
    this.summary.classList.add('reading');
    this.proceed.focus({preventScroll: true});
  }

  private parkedAmbience(): void {
    audio.setAmbience(this.app.state?.day === MIGRATION_NIGHT ? 'none' : 'day');
  }

  private startEngine(offset = 0): void {
    audio.play('engine_depart', 1, 1, offset);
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
    if (this.readLoad) this.parkedAmbience();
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

  private finish(survey = false): void {
    if (this.done) return;
    this.done = true;
    if (this.options.departure) {
      // The boarding line uses the shared voice channel, unlike the radio.
      hush();
      if (this.contacts) this.contacts.stop();
      else {
        audio.fadeOut('moped_door', .12);
        audio.fadeOut('car_latch', 0.18);
      }
      if (!this.approach) audio.fadeOut('wagon_gravel', .06);
    }
    // A roadside conversation starts on the same painted stop, even if the
    // player skipped during boarding. Never capture the fade or a moving pose.
    let stop: HTMLCanvasElement | undefined;
    if (this.drive && this.spokenTo) {
      const frame = document.createElement('canvas');
      frame.width = STAGE_W;
      frame.height = STAGE_H;
      if (this.paintRoad(frame.getContext('2d')!, 'stop')) stop = frame;
      // Skipped, the road goes to black with what is written over it, like any other.
      if (stop && this.recapAt !== null) {
        this.lastView = stop;
        this.summary.style.visibility = 'hidden';
      }
    }
    this.drive?.stop();
    this.saveDrive(stop ? 'outbound' : undefined);
    this.stopEngine();
    if (survey && this.options.load?.report.repairs) this.options.load.review();
    else this.options.next(!!this.lastView);
  }

  /** Save a stop and the dial together. Reading never delivers cargo or advances the day. */
  private saveDrive(stop?: 'outbound' | 'return'): void {
    const state = this.app.state;
    const drive = this.drive;
    // The escape is a replayable branch. Do not write its discoveries into Saturday.
    if (!state || !drive || state.phase !== 'day') return;
    const flags = drive.memory;
    const outbound = stop === 'outbound' && state.outbound && { ...state.outbound, parked: drive.parked };
    const outing = stop === 'return' && state.where === 'road' && !state.encounter && state.outing &&
      { ...state.outing, returnStop: drive.parked };
    if (!outbound && !outing && (!flags || !Object.keys(flags).some(key => flags[key] !== state.flags[key]))) return;
    this.app.state = { ...state, ...(outbound && { outbound }), ...(outing && { outing }), flags: { ...state.flags, ...flags } };
    this.app.save();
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
    this.contacts?.advance(previous, this.time);
    if (approach) {
      const doorIntact = approach.start !== 'window' && (this.options.departure?.yard.barricades[approach.start].hp ?? 0) > 0;
      if (this.stills && doorIntact && approach.cues.some(cue => cue.sound === 'moped_door' && crossed(cue.at))) audio.play('moped_door', .6);
      if (this.options.departure && crossed(boardingStart)) this.departureLine(this.options.departure);
    }
    if (shot) {
      if (this.stills && crossed(STILL_SEATED)) audio.play('car_latch');
      if (crossed(this.stills ? STILL_SEATED + .12 : boardingStart + shot.ignitionAt)) this.startEngine();
      if (crossed(this.stills ? STILL_ROAD : boardingStart + shot.forwardAt)) audio.setAmbience('car', 1);
      if (!this.stills && this.firstBreak && crossed(boardingStart + shot.rollAt + this.firstBreak.at)) this.reactToBreak();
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
      this.drive.update(Math.min(dt, this.time - roadStart));
      const left = this.drive.secondsToStop - (this.recapAt === null ? 0 : this.time - this.recapAt);
      if (this.spokenTo && left < WORDS_LEAVE) {
        for (const written of [this.summary, this.proceed]) written.style.opacity = String(Math.max(0, left / WORDS_LEAVE));
      }
      if (left < BRAKING_SECONDS && left + dt > 0) {
        audio.roadNoise(roadMotion(left, true).speed / roadMotion(BRAKING_SECONDS, true).speed);
      }
      if (this.drive.driving) {
        if (this.readLoad) this.saveDrive();
        return;
      }
      if (wasDriving) {
        this.recapAt = this.time;
        this.showLoad();
        if (document.hidden || !document.hasFocus()) this.inspectLoad();
      }
    }
    // Let the tyres finish braking independently of how long the report stays up.
    const parkedAt = this.parkedAt;
    if (this.readLoad && this.time >= parkedAt) this.stopEngine();
    if (this.held) return;
    if (this.disembark && !calmMotion()) {
      if (crossed(parkedAt + .16)) audio.play('car_latch', .64);
      if (crossed(parkedAt + this.disembark.latchAt * .66)) audio.play('step_gravel', .46);
      if (this.plate === 'plate_trunk' && crossed(parkedAt + this.disembark.latchAt + BOOT_AFTER_LATCH)) audio.play('boot_open', .8);
    }
    const duration = parkedAt + (this.readLoad ? Math.max(2.25, (this.disembark?.latchAt ?? 0) + 1.15) : 0);
    if (this.time >= Math.max(duration, this.reactionEnds)) this.finish();
  }

  /** Whether this drive stops for someone at the side of the road. */
  private get spokenTo(): boolean {
    return this.options.approach === 'mail' || this.options.approach === 'camper';
  }

  private get parkedAt() {
    return (this.recapAt ?? this.roadStart) + (this.drive?.secondsToStop ?? this.arrivalSeconds);
  }

  // Only a visual cut. The boot is still on the road in the save until finish().
  private paintArrival(ctx: CanvasRenderingContext2D, state: GameState) {
    const around = this.yard;
    if (!this.options.load || !around || this.recapAt === null) return false;
    const age = this.time - this.parkedAt;
    if (!this.held && age < 0) return false;
    const shot = this.disembark;
    const dusk = 1 - state.hoursLeft / DAY_HOURS;
    // The open boot illustration shows a pile of goods, the dusk one a
    // battery. For an empty boot or the moped, read at the saved stop.
    const showBoot = this.plate === 'plate_trunk';
    if (!showBoot && (this.held || !shot)) return this.paintRoad(ctx, 'stop');
    const boot = !this.held && shot ? smoothstep(0, BOOT_DISSOLVE, age - shot.latchAt - BOOT_AFTER_LATCH) : 1;
    if (!this.held && shot && (!showBoot || boot < 1)) {
      const time = this.app.time;
      drawWorld(ctx, BOARDING_VIEW, {
        ...around, film: true, time, daylightProgress: dusk, exhaustAge: age,
        departingCar: departingCar(shot, Math.max(0, shot.latchAt + .1 - age), dusk, undefined, undefined, around.wagon.load),
        devices: state.yard.devices.map(d => dayDeviceVisual(d)), particles: [],
      });
      applyDaylight(ctx, BOARDING_VIEW, dusk, houseLights(BOARDING_VIEW.rot, around.barricades, around.houseHpRatio), time);
      paintFade(ctx, 1 - smoothstep(0, ARRIVAL_DIP.in, age));
    }
    if (showBoot && boot > 0) {
      drawPlate(ctx, this.plate, { oneArmed: oneArmed(state), alpha: boot });
      ctx.save();
      ctx.globalAlpha = boot;
      if (DAYLIGHT_PLATES.has(this.plate)) applyDayGrade(ctx, STAGE, dusk);
      ctx.restore();
    }
    return true;
  }

  private paintRoad(ctx: CanvasRenderingContext2D, arrivalAge: number | 'stop'): boolean {
    if (!this.drive) return false;
    const dusk = this.drive.daylight(this.options.departure?.hoursLeft, arrivalAge);
    if (!this.drive.render(ctx, arrivalAge, dusk)) return false;
    const state = this.app.state;
    if (state && leavingValley(state)) houseInMirror(ctx, this.time - this.roadStart, calmMotion());
    // Let the last yard light follow the wagon out from under the canopy.
    const blend = !this.shot || this.stills || arrivalAge === 'stop' ? 1 : smoothstep(.16, 1.4, this.time - this.roadStart);
    if (this.shot && blend < 1) {
      ctx.save();
      ctx.globalAlpha *= 1 - blend;
      applyDaylight(ctx, departureView(this.shot, this.shot.duration), dusk, [], this.app.time);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha *= blend;
    applyDayGrade(ctx, STAGE, dusk);
    ctx.restore();
    return true;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { departure } = this.options;
    const { shot, approach, yard: around } = this;
    if (departure && around && shot && this.time < this.roadStart) {
      const boardingTime = this.stills
        ? (this.time < STILL_SEATED ? shot.board.keys[4]! : shot.latchAt)
        : this.time - this.boardingStart;
      const onFoot = approach && this.time < this.boardingStart ? approach : null;
      const heroTime = this.stills && onFoot ? (this.time < .2 ? 0 : onFoot.intro * .85) : this.time;
      const hero = onFoot && sampleApproach(onFoot, heroTime);
      const view = this.stills ? STILL_VIEW : onFoot
        ? approachView(onFoot, heroTime, BOARDING_VIEW)
        : departureView(shot, boardingTime);
      const { yard } = departure;
      const { wagon, daylightProgress: dusk } = around;
      const catTime = this.stills ? (onFoot ? -1 : CAT_SETTLES_AT) : this.time - (this.catWake ?? 0);
      const cat = this.catWake === null ? undefined : sampleYardCat(catTime);
      const particles = this.stills ? [] : wagonDust(shot.route, boardingTime - shot.rollAt);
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
      const devices = drivewayDevices(yard, this.impacts, this.stills ? -1 : boardingTime - shot.rollAt, particles);
      let scratches = wagon.scratches;
      for (const hit of this.impacts.values()) {
        if (boardingTime >= shot.rollAt + hit.at) scratches = scuffedBy(scratches, hit);
      }
      drawWorld(ctx, view, {
        ...around,
        film: true,
        wagon: { ...wagon, scratches },
        time: this.stills ? this.app.time : this.yardStart + this.time,
        ...(this.passage && { brushPassage: this.passage }),
        ...(!this.stills && approach?.climbs.length && { disturbedLeaves: landingLeaves(approach, this.time) }),
        exhaustAge: this.stills ? -1 : boardingTime - shot.ignitionAt,
        secondsSinceCarRoll: this.stills ? -1 : boardingTime - shot.rollAt,
        departureRoute: shot.route,
        homesteadLife: { day: departure.day, hornAge: this.stills || boardingTime < shot.ignitionAt ? -1 : boardingTime - shot.ignitionAt },
        ...(cat && { yardCat: cat }),
        ...(hero ? { approachingHero: hero } : { departingCar: departingCar(shot, boardingTime, dusk,
          approach?.plan.legs.at(-1)?.way, this.impacts, wagon.load) }),
        ...(hero && hero.shot.start !== 'window' && hero.opening > 0 && { houseDoor: { sector: hero.shot.start, open: hero.opening } }),
        devices,
        particles,
      });
      applyDaylight(ctx, view, dusk, houseLights(view.rot, around.barricades, around.houseHpRatio), this.app.time);
      if (!this.stills) drawCanopyCut(ctx, this.time - this.roadStart);
      return;
    }
    if (this.lastView && this.done) {
      // Hold the view at the stop during the fade into the encounter.
      ctx.drawImage(this.lastView, 0, 0, STAGE_W, STAGE_H);
      return;
    }
    const state = this.app.state;
    const departing = state && leavingValley(state);
    if (state && this.paintArrival(ctx, state)) return;
    if (this.paintRoad(ctx, this.recapAt === null ? 0 : this.time - this.recapAt)) {
      if (shot && !this.stills) drawCanopyCut(ctx, this.time - this.roadStart);
      if (this.disembark && this.recapAt !== null && !this.held) paintFade(ctx, smoothstep(-ARRIVAL_DIP.out, 0, this.time - this.parkedAt));
      return;
    }
    const roadTime = this.time - (this.recapAt ?? this.roadStart);
    const reduced = calmMotion();
    const plate = this.drive?.driving ? 'plate_drive_cabin' : this.plate;
    const cabin = plate === 'plate_drive_cabin' && sprite(plate);
    if (cabin && !reduced) drawDrivingCabin(ctx, cabin, Math.min(1, roadTime / 3.6));
    else drawPlate(ctx, plate, { zoom: 1 + (reduced ? 0 : roadTime * .012), oneArmed: oneArmed(state) });
    if (departing && this.drive?.driving) houseInMirror(ctx, this.time - this.roadStart, reduced);
    if (state && DAYLIGHT_PLATES.has(plate)) applyDayGrade(ctx, STAGE, 1 - state.hoursLeft / DAY_HOURS);
    if (shot && this.recapAt === null) paintFade(ctx, 1 - smoothstep(0, ROAD_FADE_IN, roadTime));
  }

  onPointerDown(): void {
    if (!this.held) this.finish();
  }

  onBlur(): void {
    if (this.recapAt !== null) this.inspectLoad();
    else if (!this.done && this.readLoad) this.saveDrive();
  }

  exit(): void {
    this.contacts?.stop();
    this.drive?.stop();
    // A skip can cut straight from boarding to the village. App.swap clears
    // toasts after exit, so let the destination enter and take priority first.
    if (this.done && this.report && this.time < this.roadStart + 2) {
      queueMicrotask(() => skippedDeparture(this.app, this.report));
    }
  }
  onKeyDown(code: string, event?: KeyboardEvent): void {
    if (event?.ctrlKey || event?.metaKey || event?.altKey) return;
    if (code === 'KeyT' && this.held && this.options.load?.report.repairs) return this.finish(true);
    if (event && event.target instanceof HTMLButtonElement && (code === 'Enter' || code === 'Space')) return;
    if (code.startsWith('Arrow')) event?.preventDefault();
    const key = event?.key.length === 1 ? event.key.toUpperCase() : code.replace(/^Key/, '');
    if (this.readLoad && key === this.bootKey) return this.inspectLoad();
    this.drive?.key(key);
    if (code === 'Space' || code === 'Enter' || code === 'Escape') this.finish();
  }
}
