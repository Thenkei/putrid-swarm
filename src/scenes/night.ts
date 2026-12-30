import { wagonCondition } from '../core/wagon-condition';
import { charges } from '../core/watch';
import { hedgeView, watchPoint } from '../render/watch';
import { HOUSE_CENTER } from '../core/map';
import { moonPhase, paintMoon } from '../render/sky';
import { warmWatchRoom } from '../render/refuge';
import { refugeWear } from '../core/refuge';
import { stoveOnPorch } from '../core/stove';
import { lotPatrol, lotView, moonView, porchAttack } from '../render/moon-yard';
// The night: a desk, four cameras, and traps fired by hand.
// The simulation runs on its own clock; this scene only chooses which part of it to look at.

import { porchLights, type PorchBurst } from '../render/porch-flame';
import { CrossbowPick } from './crossbow-pick';
import './night-desk.css';
import { TrapPages, trapPage, TRAPS_PER_PAGE } from './trap-pages';
import { drawPlantedBolts } from '../render/crossbow-sight';
import { drawMopedMarks, drawMopedTarget, mopedBlastLight, mopedDoorOpen } from '../render/moped';
import { project, type Point } from '../render/projection';
import { EpicNight } from './epic-night';
import { NightBeat, type BeatFeed } from './beat';
import { CHIEF_ENTRANCE, chiefEntranceShot } from '../render/chief-entrance';
import { figureHeight } from '../render/infected';
import { NEIGHBOR_ENTRANCES, neighborEntranceAt, neighborEntranceView } from '../render/neighbor-entrance';
import { BannerQueue, BreathLines, BREACH_LINE_GRACE, DoorAlerts, voiceOrder, WarningGate, type Banner } from './night-pacing';
import { arrivalShowsNow, beatSeen, beatSteps, crossbowBeatDue, detectorBeatDue, withBeatSeen, type BeatId } from '../core/beats';
import { CassetteRecorder, defenseTapeView } from '../render/cassette';
import { TAPE } from '../core/cassette';
import { doorPressure } from '../core/door-pressure';
import { LastSteps } from '../core/last-steps';
import { cameraPriority, otherCameraSignal, trapSignal, type CameraPriority, type TrapSignal } from '../core/camera-priority';
import { BARRICADE, COMBAT, DEVICES, HOUSE_MAX_HP, isAuto } from '../core/data/devices';
import { BOSS } from '../core/data/enemies';
import { BOSS_NIGHT } from '../core/data/locations';
import { LAST_NIGHT, MIGRATION_NIGHT, sirenPackFor, type SirenSector } from '../core/data/waves';
import { SIREN_MAYOR_FLAG, sirenForNight } from '../core/siren';
import { drawSirenApproach } from '../render/siren-approach';
import type { LetterTransfer } from '../render/registered-paper';
import { DetectorScan, hasDetector, settleScan, trapDistance } from '../core/dead-channel';
import { DetectorPanel, distanceLabel } from './detector';
import { dawnLinesOn, endingsOf } from '../core/finale';
import { concludeNight, nightClockLabel, nightTimestamp } from '../core/game';
import { recordMopedAtDoor } from '../core/mechanic-invoice';
import { deskReturnRemark, shellsOf } from '../core/shells';
import { nightRecorded } from '../core/tape';
import { afterEbbLine, ebbLine, isEbbLine } from '../core/ebb-lines';
import { recognisesHerd, withHerdRecognised } from '../core/crossing';
import { ShellCounter } from './shells-desk';
import { MOON_NIGHT, MOPED_BLAST_RADIUS, wreckSector } from '../core/epics';
import { ENTRIES, HOUSE, idx, LANES, sectorOf, type Prop } from '../core/map';
import { LAST_WATCH } from '../core/last-watch';
import { CorridorNotice, IntruderNotice } from './intruders-desk';
import { NIGHT_STEP as STEP, NightSim, hoistAge, type DeskPress, type DeviceRuntime, type Enemy, type SimEvent, type TriggerError } from '../core/night';
import { deskFor, outageFor } from '../core/orchard';
import { latchLeftUp, shedDoorBangs, shedDoorSign } from '../core/shed';
import { allyFor } from '../core/radio';
import { createRng } from '../core/rng';
import type { DeviceTypeId, GameState, NeighborId, SectorId } from '../core/types';
import { SECTOR_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Pointer, type Scene } from '../engine/app';
import { assetUrl, warmArt } from '../engine/assets';
import { audio, type Sfx } from '../engine/audio';
import { NightTreads, yardSound } from './yard-audio';
import { addTrapLights, trapCue, trapTargets, trapVisuals, TRIGGER_SOUND } from './trap-camera';
import { recentTrap, trapMessage, visibleEffect } from './trap-result';
import { choiceRow, el } from '../engine/dom';
import { S, decimalLabel, fmt, line } from '../engine/i18n';
import { rememberEndings } from '../engine/progress';
import { hush, LINES, linesFor, pickLine, say, sayAny, sayOnce, type Moment, type VoiceId } from '../engine/voice';
import { BarnMoth, prepareCurtainShadow } from '../render/house-reactions';
import { GateHedge, GATE_HEDGE } from '../render/gate-hedge';
import { MonitorMemory, displaced } from '../core/afterimage';
import { drawAfterimage } from '../render/afterimage';
import { NightWildlife } from './night-wildlife';
import { CamperDoorFeed } from './camper-door';
import { BrushPassage } from '../render/brush';
import { RATTLE, rattlePageClear, ringCaption, wireForNight } from '../core/rattle';
import { rattlePoint } from '../render/rattle';
import { DefenseMotion, deviceArt } from '../render/defenses';
import { DOOR_OUTWARD, THRESHOLDS, doorStance, houseDamageStage } from '../render/house';
import { HOUSE_BREAK_SECONDS, type HouseBreak } from '../render/house-debris';
import { calmMotion, drawNoSignal, drawRetune, drawSignalKnock, SIGNAL_BREAKUP_SECONDS } from '../render/lighting';
import { smoothstep } from '../render/noise';
import { SUNRISE_SECONDS, SWALLOW_CALL_AT, sunlight } from '../render/sunrise';
import { CameraKnock } from '../render/camera-knock';
import { crossingPose, setOut, shotDown, throughTheDoor, type Crossing } from '../render/door-crossing';
import { Footing } from '../render/footing';
import { LogReactions } from '../render/log-sweep';
import { Treeline } from '../render/treeline';
import { nightArt, yardArt } from '../render/art-sets';
import { prepareYard } from '../render/prepare';
import { applyCctv, applyDaylight, applyNight, cameraView, drawWorld, FALL_SECONDS, houseLights, indoorShotLights, inView, pickDevice, prepareWorld, type DeviceVisual, type Fallen, type Light, type Particle, type Rot, type View, type WorldFrame } from '../render/world';
import { alertLabel, trapKeyLabels } from '../engine/keys';
import { cameraKeys, cameraLabel, cameraRow, nightLabel, nightSlot, trapKeys } from '../engine/bindings';
import { defenseSummary, drawControlRoom, oneArmed } from './common';
import { goDay, goEnd, goFinale, goMorning, goNight, goTitle } from './flow';
import { HandGauge, handCoached, withHandCoached } from './hand';
import { placeIcon } from './location-hud';
import { PauseMenu } from './pause';
import { discover } from './scene-evidence';

const MAIN = { x: 12, y: 54, w: 884, h: 497 } as const;
const MINI = { x: 906, w: 362, h: 159, ys: [54, 223, 392] } as const;
// Keep the full VHS frame behind each thumbnail. The desk shows a shallower centre crop.
const MINI_FEED_H = MINI.w * TAPE.height / TAPE.width;
const MAIN_ZOOM = 1.22;
const STAMPS_PER_SECOND = 7;
/** Rotate the refresh across three thumbnails, about twelve exposures per second each. */
const MINI_EXPOSURES_PER_SECOND = 36;
const cameraSignalTime = (sector: SectorId, time: number): number => time + SECTOR_IDS.indexOf(sector) * 1.7;
/** How far above his feet the frozen picture centres on a neighbour, in monitor units. */
const FIGURE_LIFT = 46;
const MAX_STEPS_PER_FRAME = 5;
const END_HOLD_SECONDS = 3;
/** The recorded shed door bangs twice, the second time 0.6 s in: the latch drops a beat after that. */
const LATCH_AFTER_DOOR = 0.95;
const DOOR_CONTACT_SECONDS = 0.65;
const DOOR_METER_SETTLE_SECONDS = 0.36;
const doorColor = (ratio: number) => ratio > .5 ? '#a3cf5c' : ratio > .2 ? '#f2a531' : '#dc4330';
const holdTime = (seconds: number) => seconds < 1 ? '<\u202f1\u202fs' : '≈\u202f' + Math.round(seconds) + '\u202fs';
const TRAP_KEY_STROKE_SECONDS = 0.22;
/** How long the night's last line (dawn, or lost) waits for a line still running to end before it cuts it. */
const LAST_LINE_WAIT = 0.6;
const COACH_KEY = 'putrid-swarm.coach';

const powerPercent = (energy: number): number => energy * 100 / COMBAT.nightEnergy;

/** What each neighbour still mutters. What Hugo says on seeing him is in his arrival (core/beats.ts). */
const BOSS_BARK: Readonly<Partial<Record<NeighborId, VoiceId>>> = { mechanic: 'bark_mechanic', mail: 'bark_mail', chief: 'bark_chief' };
/** The least time between two of these asides, kept for a breath or said at once. */
const ASIDE_GAP = { praise: 14, vo_trap_broken: 30, hand: 45 } as const;
/** Hugo knows the herd of the road in his yard (core/crossing.ts recognisesHerd). */
const HERD_YARD_LINE: VoiceId = 'vo_herd_yard';
/** The wire's two lines said once (core/rattle.ts), as they wait among the asides kept for a breath; and how long its words stay up (night seconds). */
const RATTLE_ELSEWHERE = 'rattle:elsewhere';
const RATTLE_TORN = 'rattle:torn';
const RATTLE_CAPTION_SECONDS = 3.2;
const RATTLE_LINE_SECONDS = 5;

/** First-night guidance: the simulation holds still until the player has done the thing once. */
type Coach = { readonly kind: 'fire'; readonly deviceId: number } | { readonly kind: 'switch'; readonly sector: SectorId };
type CoachStep = Coach['kind'];

export interface DuskView {
  readonly yard: WorldFrame;
  readonly rot: Rot;
}

function restartSummary(state: GameState) {
  return el('div', { class: 'restart-state' }, defenseSummary(state).map(text => el('span', { text })));
}

export class NightfallScene implements Scene {
  private time = 0;

  constructor(private readonly app: App, private readonly dusk?: DuskView) {}

  async prepare(): Promise<void> {
    await Promise.all([warmWatchRoom(), this.dusk && !calmMotion() && prepareYard(yardArt(), [this.view()])]);
  }

  private view(): View {
    return { x: 0, y: 0, w: STAGE_W, h: STAGE_H, cx: HOUSE_CENTER.x, cy: HOUSE_CENTER.y, zoom: 1.24, rot: this.dusk?.rot ?? 0 };
  }

  enter(): void {
    audio.setAmbience('night');
    audio.setMusic('night');
    if (this.dusk && !calmMotion()) prepareWorld(this.view());
    const s = S().night;
    const state = this.app.state;
    if (!state) throw new Error('Nightfall needs a running game');
    // The night's own art is decoded while its title is read. The shadow first: the atlas it is cut from then makes room.
    void prepareCurtainShadow(oneArmed(state)).then(() => warmArt(nightArt(state.day)));
    const label = fmt(s.night, { n: state.day });
    const begin = el('button', { class: 'btn btn-primary', text: s.begin, onClick: () => this.begin() });
    if (!this.dusk) {
      // Continue and explicit retries both start before wave one. Keep the saved
      // night untouched until the player acts, even when they inspect the yard.
      const review = el('button', { class: 'btn', text: line('Revoir la cour', 'Review yard'), onClick: () => {
        this.app.state = { ...state, phase: 'day', hoursLeft: 0 };
        goDay(this.app);
      } });
      this.app.ui.append(el('div', { class: 'center-col nightfall night-restart' }, [
        el('h1', { text: label + ' · ' + nightClockLabel(0) }),
        el('p', { text: line('Vous reprenez juste avant la première vague.', 'You’re back just before the first wave.') }),
        restartSummary(state),
        choiceRow(begin, review),
      ]));
      begin.focus();
      return;
    }
    const voice = pickLine('nightfall', oneArmed(state));
    say(voice, { subtitle: false });
    this.app.ui.append(
      el('div', { class: 'center-col nightfall' }, [
        el('h1', { text: `${s.nightfall} · ${label}` }),
        el('p', { text: S().voice[voice] }),
        el('div', { class: 'row' }, [begin]),
      ]),
    );
  }

  update(dt: number): void {
    this.time += dt;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const state = this.app.state;
    if (!state) return;
    // The night can be started immediately, even during the last light over the player's yard.
    const transition = this.dusk && !calmMotion();
    const cut = 2.45;
    if (this.dusk && transition && this.time < cut) {
      const { yard } = this.dusk;
      const view = this.view();
      const from = yard.daylightProgress ?? 0;
      const daylightProgress = from + (1 - from) * smoothstep(.12, 2.1, this.time);
      const time = yard.time + this.time;
      drawWorld(ctx, view, { ...yard, time, daylightProgress });
      applyDaylight(ctx, view, daylightProgress, houseLights(view.rot, yard.barricades, yard.houseHpRatio), time);
    } else {
      drawControlRoom(ctx, state, calmMotion() ? 1.02 : Math.min(1.09, 1.02 + this.time * .004), this.time);
    }
    if (transition && Math.abs(this.time - cut) < .24) {
      ctx.fillStyle = `rgba(10,9,16,${1 - smoothstep(0, .24, Math.abs(this.time - cut))})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!this.dusk && code === 'Escape') {
      event.preventDefault();
      goTitle(this.app);
      return;
    }
    // A focused button owns Enter and Space, especially when reviewing the yard.
    if (event.target instanceof HTMLButtonElement) return;
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      event.preventDefault();
      this.begin();
    }
  }

  private begin(): void {
    // A restart after a launch changes what Gérard finds at the door.
    if (!this.dusk && this.app.state) this.app.state = recordMopedAtDoor(this.app.state);
    goNight(this.app);
  }
}

interface TrapButton {
  readonly root: HTMLElement;
  readonly keycap: HTMLElement;
  readonly status: HTMLElement;
  readonly fill: HTMLElement;
  lastClass: string;
  lastStatus: string;
}

export class NightScene implements Scene {
  private readonly sim: NightSim;
  private epic!: EpicNight;
  private migrationAt: number | null = null;
  /** Out to a door or a window with the crossbow, when Hugo has one and a bolt for it, at a target picked on the camera. */
  private crossbow!: CrossbowPick;
  private readonly recorder = new CassetteRecorder();
  private readonly siren: SirenSector | null;
  private sirenAt = -Infinity;
  /** The siren's call has sounded: its page, waiting to be read at the monitor, and the side its walkers were coming by. */
  private sirenCall: SectorId | null = null;
  private registeredLetter?: LetterTransfer;
  private readonly brushPassage = new BrushPassage();
  private readonly treeline = new Treeline();
  private readonly defenseMotion = new DefenseMotion();
  private readonly revealedProps = new Set<Prop>();
  private camperDoor: CamperDoorFeed | null = null;
  private camperTurnedAt = Infinity;
  private rearEntryAt = -Infinity;
  private cam: SectorId = 'portail';
  private accumulator = 0;
  private time = 0;
  private paused = false;
  /** A moment the night stops for (a neighbour walking in, the crossbow explained), read at the player's pace. */
  private beat: NightBeat | null = null;
  /** Neighbours who came in while Hugo could not see the monitor: shown when he is back at it. */
  private readonly arrivals: NeighborId[] = [];
  /** What the night did in the same instant as an arrival, played when the night goes on. */
  private readonly afterBeat: SimEvent[] = [];
  private debug = false;
  /** Development only (F4): run the simulation several times faster to reach a phase transition. */
  private speed = 1;
  private ending: { survived: boolean; t: number; readonly crowd: LastSteps } | null = null;
  private flash = 0;
  private retuneAt = -Infinity;
  private signalKnockAt = -Infinity;
  private lostPicture: HTMLCanvasElement | undefined;
  /**
   * A camera went dark with the Chief's detector on the desk: the page about it, waiting to be read at the monitor,
   * and that camera's last picture, taken at monitor size on the tick it stopped sending.
   */
  private deadChannel: { readonly sector: SectorId; readonly still: HTMLCanvasElement | undefined } | null = null;
  private lostSimAt = -Infinity;
  private readonly particles: Particle[] = [];
  private readonly fallen: Fallen[] = [];
  /** On their way in through a door that no longer holds: the night already counts them inside. */
  private readonly crossings: Crossing[] = [];
  private readonly logReactions = new LogReactions();
  private readonly footing = new Footing();
  private readonly knock = new CameraKnock();
  private readonly impactFeedback: SimEvent[] = [];
  private readonly houseBreaks: HouseBreak[] = [];
  private hoverDevice: number | null = null;
  private focusedBarrier: DeviceRuntime | null = null;

  private readonly minis = new Map<SectorId, HTMLCanvasElement>();
  private miniWaits = false;
  private nextMini = 0;
  private readonly miniAt = new Map<SectorId, number>();
  private readonly doorAlerts = new DoorAlerts();
  private readonly warnings = new WarningGate();
  private readonly bannerQueue = new BannerQueue();
  /** Asides of an assault kept for the next breath. */
  private readonly breathLines = new BreathLines();
  private readonly shellCounter = new ShellCounter();
  /** Tonight Hugo has said that the shells are running low; and he has said something about the last few turning back. */
  private shellsLowSaid = false;
  private ebbSaid = false;
  /** Until when (scene seconds) the last kept aside is being heard or read: with the sound off nothing is spoken, but its subtitle is up. */
  private asideUntil = 0;
  /** An ebb started since the last wave came: its line waits for the breath. */
  private ebbPending = false;
  private bannerNode: HTMLElement | null = null;
  /** The lines asked for by the batch of events being read; only one of them is started (night-pacing.ts). */
  private voiceAsks: { readonly interrupt: boolean; readonly run: () => number }[] | null = null;
  /** « La porte a lâché ! » waits this long (sim time) for the house defence that usually follows within a step. */
  private breachLineAt: number | null = null;
  private houseEffortPending = false;
  private houseVictoryUntil = -Infinity;
  /** What he says as he comes back up is his joy at it, not the count of his shells. */
  private rejoicing = false;
  /** Scene time by which the night's last line is said; null once said, or when there is none. */
  private lastLineBy: number | null = null;
  private lastInsideBanner = -10;

  private root!: HTMLElement;
  private waveEl!: HTMLElement;
  private waveCell!: HTMLElement;
  /** The wave last marked on the top bar: a breath and a stirred breath change the words, not the wave. */
  private markedWave = 0;
  private energyEl!: HTMLElement;
  private energyFill!: HTMLElement;
  private energyTrace!: HTMLElement;
  private energyPreview!: HTMLElement;
  private energyShown: number | null = null;
  private tracePeak = 0;
  private trace: Animation | null = null;
  private clockEl!: HTMLElement;
  private pipsEl!: HTMLElement;
  private camLabel!: HTMLElement;
  private camClock!: HTMLElement;
  private camFrame!: HTMLElement;
  private rattleCaption: HTMLElement | null = null;
  /** What the wire last had to say at the foot of the monitor, and until when (night seconds). */
  private rattleLine: { readonly text: string; readonly until: number } | null = null;
  /** The tins just rang and their page has not been read in this run: it waits for the desk, for as long as the ring is news. */
  private rattlePage: { readonly id: 'rattle' | 'rattle.low'; readonly sector: SectorId; readonly at: number } | null = null;
  /** While a picture of the wire in the grass is taken for its page: the fall is over on it. */
  private rattleSettled = false;
  private readonly hoistCaption = el('span', { class: 'hoist-caption' });
  private chainPlaying = false;
  private readonly detector: DetectorPanel | null;
  private scanRun: DetectorScan | null = null;
  private get scanEnds() { return this.scanRun?.endsAt ?? 0; }
  private lastSignalClock: string | null = null;
  private stamp = '';
  private stampReading = -1;
  private trapBar!: HTMLElement;
  private readonly corridorNotice = new CorridorNotice();
  private readonly gear = el('div', { class: 'desk-gear' });
  private readonly intruderNotice = new IntruderNotice();
  private doorContact!: HTMLElement;
  private doorContactState!: HTMLElement;
  private readonly doorStrength = el('span', { class: 'door-strength' });
  private alertButton!: HTMLButtonElement;
  private alertLabel!: HTMLElement;
  private readonly alertTrap = el('span', { class: 'alert-trap' });
  private alertTarget: { sector: SectorId; signal: TrapSignal | null } | null = null;
  private fireAwaited: ReadonlySet<number> = new Set();
  private banners!: HTMLElement;
  private pauseMenu!: PauseMenu;
  private pauseOverlay!: HTMLElement;
  private readonly impactLabel = el('span', { class: 'trap-outcome' });
  private readonly miniEls = new Map<SectorId, { root: HTMLElement; count: HTMLElement; cue: HTMLElement; result: HTMLElement; door: HTMLElement; doorMeter: HTMLElement; warn: HTMLElement }>();
  private readonly trapButtons = new Map<number, TrapButton>();
  private readonly trapStrokes = new Map<number, { readonly at: number; readonly accepted: boolean }>();
  private trapSignature = '';
  private readonly pages = new TrapPages(page => {
    if (this.held || this.coach || this.deskLeft || this.ending || this.epic.active) return;
    this.pages.select(this.sim.trapCamera, page);
    this.syncHud();
  });
  private autoTrapList!: HTMLElement;
  private autoTrapSignature = '';

  private coach: Coach | null = null;
  /** The one hand on the trap bar, on a one-armed night. */
  private hand: HandGauge | null = null;
  private readonly coachPending = new Set<CoachStep>();
  private readonly coachLogs: { sector: SectorId; id: number; slot: number }[] = [];
  private coachEl!: HTMLElement;
  private coachText!: HTMLElement;
  private coachButton!: HTMLButtonElement;
  private coachKey!: HTMLElement;
  private coachNoteUntil = 0;
  private bossAlive: NeighborId | null = null;
  private readonly barnMoth = new BarnMoth(5);
  private readonly hedge = new GateHedge();
  private readonly monitor: MonitorMemory;
  private readonly wildlife: NightWildlife;
  private nextGroan = 5;
  private readonly treads = new NightTreads();
  private nextBark = 9;
  /** Night 4: the shed door on the barn camera, once, and how far the night had got on the last frame. */
  private readonly shedDoor: ReturnType<typeof shedDoorSign>;
  private nightProgress = 0;
  /** When the latch drops, once the door has banged back. */
  private latchDropsAt: number | null = null;
  private mayorBark = 0;
  /** Last time each occasional line was spoken, so the protagonist does not repeat himself. */
  private readonly lastSaid = new Map<VoiceId | Moment, number>();

  constructor(private readonly app: App) {
    const state = this.state;
    this.monitor = new MonitorMemory(state.day);
    this.wildlife = new NightWildlife(createRng(state.seed ^ Math.imul(state.day, 0x9e3779b9)).next);
    this.siren = sirenForNight(state);
    const outage = outageFor(state);
    this.detector = outage && hasDetector(state) ? new DetectorPanel(() => this.scan()) : null;
    this.shedDoor = shedDoorSign(state);
    this.sim = new NightSim(state.day, state.yard, state.seed, outage, deskFor(state), allyFor(state), this.siren, wireForNight(state), shellsOf(state), state);
    this.defenseMotion.update(this.sim);
    if (this.sim.night === 1 && !coachSeen()) {
      // Only offer the fire lesson for a log still on the desk after the day's building.
      for (const sector of SECTOR_IDS) {
        this.sim.manualDevicesIn(sector).forEach((device, slot) => {
          if (device.type === 'log' && device.state !== 'broken') this.coachLogs.push({ sector, id: device.id, slot });
        });
      }
      if (this.coachLogs.length) this.coachPending.add('fire');
      this.coachPending.add('switch');
    }
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('NightScene needs a running game');
    return this.app.state;
  }

  async prepare(): Promise<void> {
    await prepareCurtainShadow(oneArmed(this.state));
    await prepareYard(nightArt(this.sim.night), this.feeds);
  }

  /** Both sides of the house are on the monitors at once. */
  private get feeds(): View[] {
    return SECTOR_IDS.map(sector => this.viewFor(sector, MAIN, MAIN_ZOOM));
  }

  enter(): void {
    audio.setAmbience('night');
    audio.setMusic('night');
    for (const clip of [...LINES.houseDefense, ...LINES.houseVictory, 'vo_house_effort', 'house_shotgun']) void audio.prepareSample(clip);
    for (const cue of ['owl_call', 'hedge_leaves', 'hedge_twig']) void audio.prepareSample(cue);
    // Whatever `prepare` had no time for, while the screen is still dark.
    prepareWorld(...this.feeds);
    const s = S();
    this.waveEl = el('span', { class: 'label-strong' });
    this.waveCell = el('span', { class: 'cell wave-cell' }, [this.waveEl]);
    this.energyEl = el('span');
    this.energyFill = el('i');
    this.energyTrace = el('i', { class: 'power-trace' });
    this.energyPreview = el('i', { class: 'power-preview' });
    const powerMeter = el('span', { class: 'meter night-power' }, [this.energyFill, this.energyTrace, this.energyPreview]);
    powerMeter.setAttribute('aria-hidden', 'true');
    this.clockEl = el('span');
    const moon = el('canvas');
    moon.width = moon.height = 80;
    moon.className = 'desk-moon';
    moon.style.borderRadius = '50%';
    const phase = moonPhase(this.sim.night);
    const label = this.sim.night === MOON_NIGHT ? line('Pleine lune', 'Full moon') :
      phase.waning ? line('Lune décroissante', 'Waning moon') : line('Lune croissante', 'Waxing moon');
    moon.title = label;
    moon.setAttribute('role','img');
    moon.setAttribute('aria-label', label);
    paintMoon(moon.getContext('2d')!, 40, 40, 27, this.sim.night);
    this.pipsEl = el('span', { class: 'pips' });
    const pauseButton = el('button', { class: 'btn icon-btn', text: 'II', title: s.night.paused, onClick: () => this.togglePause() });
    pauseButton.setAttribute('aria-label', s.night.paused);
    pauseButton.setAttribute('aria-keyshortcuts', 'Escape P');
    const topbar = el('div', { class: 'topbar night-top' }, [
      el('span', { class: 'cell label-strong', text: fmt(s.night.night, { n: this.sim.night }) }),
      el('span', { class: 'sep' }),
      this.waveCell,
      el('span', { class: 'sep' }),
      el('span', { class: 'cell energy-cell' }, [this.energyEl, powerMeter]),
      el('span', { class: 'sep' }),
      el('span', { class: 'cell time-cell' }, [moon, this.clockEl]),
      el('span', { class: 'sep' }),
      el('span', { class: 'cell house-cell' }, [placeIcon('home'), this.pipsEl]),
      this.shellCounter.root,
      pauseButton,
    ]);

    this.camLabel = el('span');
    this.camClock = el('div', { class: 'cam-clock' });
    this.camFrame = el('div', { class: 'cam-frame', style: { left: `${MAIN.x - 3}px`, top: `${MAIN.y - 3}px`, width: `${MAIN.w + 6}px`, height: `${MAIN.h + 6}px` } }, [
      el('div', { class: 'cam-label' }, [el('span', { class: 'rec' }), this.camLabel]),
      this.camClock,
      this.detector?.root,
    ]);
    this.impactLabel.setAttribute('role', 'status');
    this.camFrame.append(this.impactLabel);
    this.camFrame.tabIndex = -1;
    if (this.sim.heldDoor === 'arriere') {
      this.camperDoor = new CamperDoorFeed();
      void audio.prepareSample('camper_inside_knock');
    }
    if (this.sim.night === 3) void audio.prepareSample('camper_breath');
    if (this.sim.night === 5) void audio.prepareSample('camper_inside_knock');
    if (this.sim.night === BOSS_NIGHT.mechanic) void audio.prepareSample('mechanic_chain');
    if (this.sim.night === MOON_NIGHT) void audio.prepareSample('vo_moon_threshold');
    if (this.sim.night === BOSS_NIGHT.chief) {
      void audio.prepareSample('chief_watch');
      void audio.prepareSample('chief_dawn_whistle');
    }
    if (this.sim.rattleSector) {
      this.rattleCaption = el('span', { class: 'rattle-caption' });
      this.rattleCaption.setAttribute('role', 'status');
      this.camFrame.append(this.rattleCaption);
    }

    const minis: HTMLElement[] = [];
    // Keep the live thumbnails at camera-feed resolution. The selected monitor, controls and
    // text render at display density; supersampling three small video buffers competes with it.
    const miniPixelRatio = Math.min(1.25, this.app.pixelRatio);
    for (const sector of SECTOR_IDS) {
      const key = cameraLabel(SECTOR_IDS.indexOf(sector));
      const count = el('span', { class: 'count' });
      const cue = el('span', { class: 'cue-tag', text: s.night.now });
      const result = el('span', { class: 'trap-outcome' });
      const door = el('i');
      const doorMeter = el('span', { class: 'door-bar' }, [door]);
      const warn = el('span', { class: 'warn', text: '⚠' });
      const root = el(
        'button',
        { class: 'mini', style: { left: `${MINI.x - 3}px`, width: `${MINI.w + 6}px`, height: `${MINI.h + 6}px` },
          // The thumbnails change places at once: the second press of a double click would open the one that came under the hand.
          onClick: event => { if (event.detail < 2) this.switchCam(sector); } },
        [
          el('span', { class: 'name' }, [el('kbd', { text: key }), ' ', s.sector[sector]]),
          warn,
          cue,
          result,
          count,
          doorMeter,
        ],
      );
      root.setAttribute('aria-keyshortcuts', key);
      this.miniEls.set(sector, { root, count, cue, result, door, doorMeter, warn });
      minis.push(root);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(MINI.w * miniPixelRatio);
      canvas.height = Math.ceil(MINI_FEED_H * canvas.width / MINI.w);
      // In portrait the button itself shows the same live buffer that the
      // desktop paints beside the main feed. The tape has its own clock.
      canvas.className = 'mini-feed';
      canvas.setAttribute('aria-hidden', 'true');
      root.prepend(canvas);
      this.minis.set(sector, canvas);
    }

    this.alertLabel = el('span');
    this.alertButton = el('button', { class: 'night-alert', onClick: () => this.jumpToAlert() }, [
      el('kbd', { class: 'alert-shortcut', text: alertLabel() }), ' ', this.alertLabel, this.alertTrap,
    ]);
    this.doorContactState = el('span', { class: 'door-contact-state' });
    const contactLamp = el('i', { class: 'door-contact-lamp' });
    contactLamp.setAttribute('aria-hidden', 'true');
    this.doorContact = el('div', { class: 'door-contact' }, [
      this.doorStrength, contactLamp, this.doorContactState,
    ]);
    this.trapBar = el('div', { class: 'trap-bar' });
    this.banners = el('div', { class: 'banner' });
    const pauseOverlay = this.pauseOverlay = el('div');
    // Back to the picture, not to the pause button: the space bar would open the pause again.
    this.pauseMenu = new PauseMenu(this.app, pauseOverlay, this.camFrame);
    this.coachText = el('span', { class: 'coach-text' });
    this.coachText.setAttribute('role', 'status');
    this.coachKey = el('kbd');
    this.coachKey.setAttribute('aria-hidden', 'true');
    this.coachButton = el('button', { class: 'coach-action', onClick: () => this.doCoachAction() });
    this.coachEl = el('div', { class: 'coach' }, [this.coachText, this.coachButton, this.coachKey]);
    this.root = el('div', { class: 'night-desk' }, [topbar, this.camFrame, ...minis, this.trapBar, this.corridorNotice.root, this.intruderNotice.root, this.banners, this.coachEl, this.gear]);
    pauseOverlay.className = 'desk-pause';
    this.app.ui.append(this.root, pauseOverlay);
    const patrol=lotPatrol();
    if (this.sim.night === MIGRATION_NIGHT) void audio.prepareSample('vo_fifth_horde');
    this.epic = new EpicNight(this.app, this.sim, this.root, (canvas, sector, bursts) => this.paintSide(canvas, sector, bursts),
      sector => this.switchCam(sector), () => this.togglePause(), (canvas, sector, paint, lot) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const view = lot ? lot.view ?? lotView : moonView(sector, paint ? undefined : this.sim.moonCub);
      const frame = this.frame(sector, false);
      // The desk simulation is held while the scene's patrol walks this sector.
      // Keep the yard, damage and neighbouring sectors in the camera.
      const neighbours = frame.enemies.filter(e => sectorOf(Math.floor(e.x), Math.floor(e.y)) !== sector);
      let visible;
      if(lot){
        const hero=lot.hero;
        const blocked=new Set(frame.devices.filter(d=>d.type==='fence'&&d.state!=='broken').map(d=>idx(d.x,d.y)));
        const walkers=patrol(lot,frame.enemies,blocked);
        const cubAge=lot.attack && frame.moonAge!=null?frame.moonAge+lot.attack.age:null;
        visible=drawWorld(ctx,view,{...frame,time:frame.time+(lot.attack?.age??0),moonLot:lot,
          ...(cubAge!==null && {moonAge:cubAge,moonCub:this.sim.sampleMoonCub(cubAge)}),
          enemies:lot.attack?porchAttack(lot.attack,walkers):walkers,
          ...(hero && hero.shot.start!=='window' && {approachingHero:hero, houseDoor:{sector:hero.shot.start,open:hero.opening}})});
      } else drawWorld(ctx, view, paint ? { ...frame, enemies: neighbours, moonAction: { sector, paint } } : frame);
      applyNight(ctx, view, this.lights(view.rot), frame.time, sunlight(frame.sunriseAge), this.sim.night, this.sim.progress());
      if(!lot) applyCctv(ctx, view, frame.time, .85);
      return visible;
    }, (canvas, sector) => {
      // Where a door's sill is in the doorstep's view of its side, and the ground one step out of it.
      const view = this.viewFor(sector, { x: 0, y: 0, w: canvas.width, h: canvas.height }, 1.1);
      const sill = THRESHOLDS[sector], [dx, dy] = DOOR_OUTWARD[sector];
      return { ...project(view, sill.gx, sill.gy), out: project(view, sill.gx + dx, sill.gy + dy), zoom: view.zoom };
    });
    const deskHeld = () => this.epic.active || this.sim.awayFromDesk || !!this.coach;
    this.crossbow = new CrossbowPick(this.app, this.sim, this.root, () => this.cam, () => deskHeld() || this.root.inert);
    this.gear.append(...this.root.querySelectorAll<HTMLElement>(':scope > :is(.epic-launch, .porch-call)'));
    if (this.sim.handView()) this.hand = new HandGauge(() => this.undoPress());
    this.layoutMinis();
    for (const sector of SECTOR_IDS) this.renderMini(sector);
    this.syncHud();
    for (const [boss, night] of Object.entries(BOSS_NIGHT)) {
      if (night !== this.sim.night) continue;
      const neighbor = boss as NeighborId;
      for (const step of beatSteps(this.state, `arrival:${neighbor}`)) if (step.voice) void audio.prepareSample(step.voice);
      for (const cue of NEIGHBOR_ENTRANCES[neighbor].cues) void audio.prepareSample(cue.sound);
      if (neighbor === 'chief') void audio.prepareSample('chief_watch');
    }
    if (this.siren) for (const step of beatSteps(this.state, 'siren')) if (step.voice) void audio.prepareSample(step.voice);
    // The crossbow is explained before anything comes, and the night's own notes follow it.
    if (!crossbowBeatDue(this.state) || !this.playBeat('crossbow', undefined, () => this.openingNotes())) this.openingNotes();
  }

  /** What the desk says as the night opens: the first night's lesson, the one hand, whoever holds a door. */
  private openingNotes(): void {
    const s = S();
    if (this.sim.night === 1) {
      if (this.coachPending.size) this.coachNote(this.coachLogs.length ? s.night.coachIntro : s.night.coachCameras, 9);
      sayOnce('night1', 'vo_night1', { subtitle: false });
    }
    if (this.hand && !handCoached(this.state)) {
      this.coachNote(fmt(s.night.hand.coachIntro, { s: decimalLabel(deskFor(this.state)?.crossSeconds ?? 0) }), 10);
      say('vo_one_hand', { subtitle: false });
    }
    // Someone from the radio came to hold a door.
    const ally = allyFor(this.state);
    if (ally && this.state.radio.call) {
      const line = this.sim.barricades[ally.sector].hp > 0 ? s.night.ally : s.night.allyAtSill;
      this.coachNote(fmt(line, { name: this.allyName(), sector: s.sector[ally.sector] }), 9);
    }
  }

  exit(): void {
    this.beat?.dispose();
    this.beat = null;
    this.hushMonitor();
    this.crossbow.dispose();
    this.hushChain();
    this.quietWildlife();
    this.trace?.cancel();
    this.recorder.dispose();
    this.epic.dispose();
    // Leaving with the relay's panel still open (the pause menu's « abandon ») lets its hum go, faded.
    audio.hum('relay_hum', 0);
    hush();
  }

  /** One side of the yard as seen from the house, unfiltered by the camera: the doorstep's view. Returns where each infected on that side stands. */
  private paintSide(canvas: HTMLCanvasElement, sector: SectorId, bursts?: readonly PorchBurst[]): { id: number; x: number; y: number }[] | undefined {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const view = this.viewFor(sector, { x: 0, y: 0, w: canvas.width, h: canvas.height }, 1.1);
    const actors = drawWorld(ctx, view, this.frame(sector, false));
    const lights = this.lights(view.rot);
    for (const burst of bursts ?? []) lights.push(...porchLights(view, burst));
    applyNight(ctx, view, lights, this.sim.time, 0, this.sim.night, this.sim.progress());
    const targets = new Set(this.sim.enemies.filter(e => e.alive && sectorOf(Math.floor(e.x), Math.floor(e.y)) === sector).map(e => e.id));
    return actors.filter(e => targets.has(e.id))
      .map(e => ({ id: e.id, ...project(view, e.x, e.y) }));
  }

  /** Who came from the radio, as the night names him. */
  private allyName(): string {
    const call = this.state.radio.call;
    return call ? (S().radio.caller[call.caller].split(',')[0] ?? '') : '';
  }

  // ───────────────────────────── First-night coaching ─────────────────────────────

  private coachNote(text: string, seconds: number): void {
    if (this.coach) return;
    this.coachText.textContent = text;
    this.coachEl.className = 'coach on';
    this.coachNoteUntil = this.time + seconds;
  }

  private doCoachAction(): void {
    const coach = this.coach;
    if (coach?.kind === 'fire') this.fire(coach.deviceId);
    if (coach?.kind === 'switch') this.switchCam(coach.sector);
  }

  private showCoach(text: string, action: string, key: string): void {
    this.coachText.textContent = text;
    this.coachButton.textContent = action;
    this.coachKey.textContent = key;
    this.coachEl.className = 'coach on hold';
  }

  /** Something else was pressed while a lesson holds the night still. The lesson answers, or the game would seem to have stopped. */
  private insist(trap: number | undefined): void {
    audio.play('deny', .5);
    if (trap !== undefined) this.markTrapKey(trap, false);
    const lit = { filter: ['brightness(1.45)', 'none'] };
    this.coachEl.animate(calmMotion() ? lit : { ...lit, scale: [1, 1.05, 1] }, { duration: 280, easing: 'ease-out' });
  }

  /** Holds the night still on the first occasion of each lesson, until the player acts. */
  private maybeCoach(): void {
    if (this.deskLeft || this.coach || this.coachPending.size === 0 || this.ending) return;
    // A held night cannot run a pending movement between the two rows of the desk.
    const hand = this.sim.handView();
    if (hand && (hand.queue.length || hand.ready < 1)) return;
    const s = S();
    // The automatic stakes can clear the first wave. If the lesson has already taken
    // us to the barn when the log finally has a target, guide the way back and hold
    // the same instant through both presses. Never fire a trap by changing cameras.
    const ready = this.coachPending.has('fire')
      ? this.coachLogs.filter(log => !this.isDark(log.sector) && this.sim.opportunity(log.id).now)
      : [];
    const log = ready.find(log => log.sector === this.cam);
    if (log) {
      this.pages.select(log.sector, trapPage(log.slot));
      this.coach = { kind: 'fire', deviceId: log.id };
      this.showCoach(s.night.coachFire, s.night.coachFireAction, trapKeyLabels()[log.slot % TRAPS_PER_PAGE] ?? '');
      say('vo_fire', { subtitle: false, interrupt: true });
      return;
    }
    // Nor hold the night on another camera while a trap of this one is calling: it is what the last lesson said to press.
    const calling = this.camTraps().some(trap => this.sim.opportunity(trap.id).now);
    const sector = ready[0]?.sector ?? (this.coachPending.has('switch') && !calling && this.sim.threat(this.cam).atDoor === 0
      ? this.otherSectors().find(other => !this.isDark(other) && this.sim.threat(other).count > 0)
      : undefined);
    if (sector) {
      this.coach = { kind: 'switch', sector };
      this.showCoach(fmt(ready.length ? s.night.coachLogCamera : s.night.coachSwitch, { sector: s.sector[sector] }),
        s.night.coachSwitchAction, `${cameraLabel(SECTOR_IDS.indexOf(sector))} · ${alertLabel()}`);
      say('vo_switch', { subtitle: false, interrupt: true });
    }
  }

  private endCoach(step: CoachStep): void {
    if (this.coach?.kind !== step) return;
    const returnFocus = document.activeElement === this.coachButton;
    this.coach = null;
    this.coachPending.delete(step);
    if (returnFocus) this.camFrame.focus({ preventScroll: true });
    if (this.coachPending.size > 0) {
      this.coachEl.className = 'coach';
      return;
    }
    this.coachNote(S().night.coachDone, 6);
    try {
      localStorage.setItem(COACH_KEY, '1');
    } catch {
      // Non-fatal: the lesson will simply be offered again.
    }
  }

  /** Says a line, or one of a moment's lines, unless it was heard less than `gap` seconds ago. */
  private remark(id: VoiceId | Moment, gap: number, interrupt = false): number {
    if (this.sim.awayFromDesk || this.time < this.houseVictoryUntil) return 0;
    if (this.time - (this.lastSaid.get(id) ?? -1e9) < gap) return 0;
    const seconds = id in LINES ? sayAny(id as Moment, { interrupt }) : say(id as VoiceId, { interrupt });
    if (seconds > 0) this.lastSaid.set(id, this.time);
    return seconds;
  }

  /** The yard is busy and a breath is still to come tonight: what is not urgent can wait for it. */
  private get assaultWithBreathAhead(): boolean {
    return this.sim.calm() === null && this.sim.waveIndex < this.sim.waveCount;
  }

  /**
   * A line that is not urgent: kept for the next breath while an assault is on, said at once otherwise (at dusk, in a
   * breath, in the last wave). `staleAfter` drops it unsaid if the breath is too long in coming; Infinity keeps it.
   */
  private aside(id: VoiceId | Moment, gap: number, staleAfter: number): number {
    if (!this.assaultWithBreathAhead) return this.remark(id, gap);
    if (this.time - (this.lastSaid.get(id) ?? -1e9) >= gap) this.breathLines.hold(id, this.sim.time, staleAfter);
    return 0;
  }

  /** One kept aside at a time, in a breath, when nothing else is being said. */
  private sayHeldLine(): void {
    const held = this.breathLines.next(this.sim.time, this.sim.calm() !== null && !this.sim.awayFromDesk, audio.speaking || this.time < this.asideUntil);
    // A neighbour's patter goes with him.
    if (!held || (held.id.startsWith('bark_') && !this.bossAlive)) return;
    // What the wire has to say once is written, not spoken: it takes its turn among the asides all the same.
    if (held.id === RATTLE_ELSEWHERE || held.id === RATTLE_TORN) {
      this.asideUntil = this.time + this.writeRattleLine(held.id);
      return;
    }
    const said = this.remark(held.id as VoiceId | Moment, (ASIDE_GAP as Readonly<Record<string, number>>)[held.id] ?? 0);
    // One at a time with the sound off too: the next aside would take this one's subtitle off the screen unread.
    if (said > 0) this.asideUntil = this.time + said;
    // Kept with the run: the next ebb of the game says the next thing Hugo has worked out.
    if (said > 0 && isEbbLine(held.id)) {
      this.ebbSaid = true;
      this.app.state = { ...this.state, flags: afterEbbLine(this.state.flags, held.id) };
    }
    // Said once a run, and kept with it: a night played again does not say it twice. Not said yet, it waits on.
    if (held.id === HERD_YARD_LINE) {
      if (said > 0) this.app.state = withHerdRecognised(this.state);
      else this.breathLines.hold(held.id, this.sim.time, Infinity, true);
    }
  }

  // ───────────────────────────── Moments the night stops for ─────────────────────────────

  /** The whole night waits: the pause menu, or a moment read over the desk. Nothing is stepped, timed, heard or pressed. */
  private get held(): boolean {
    return this.paused || this.beat !== null;
  }

  /** Holds the night on a moment until its last page is turned. False when there is nothing to show tonight. */
  private playBeat(id: BeatId, feed: BeatFeed | undefined, then: () => void, camera?: string, vars?: Readonly<Record<string, string>>): boolean {
    const steps = beatSteps(this.state, id);
    if (steps.length === 0 || this.beat || this.ending) return false;
    // Kept with the run, so a lost night played again from its evening shows it short (EndScene carries it over).
    this.app.state = withBeatSeen(this.state, id);
    this.fadeWildlife();
    this.hushChain();
    this.root.inert = true;
    this.root.classList.add('night-held');
    this.root.classList.toggle('night-frozen', feed !== undefined);
    this.beat = new NightBeat(this.app.ui, {
      steps,
      ...(feed && { feed }),
      ...(camera && { camera }),
      ...(vars && { vars }),
      control: name => (name === 'crossbow' ? this.root.querySelector<HTMLElement>('.epic-crossbow') : name === 'detector' ? this.detector?.button ?? null : null),
      onDone: () => this.endBeat(then),
    });
    this.root.classList.toggle('shot-monitor', this.beat.hasShot);
    return true;
  }

  private endBeat(then: () => void): void {
    const beat = this.beat;
    if (!beat) return;
    this.beat = null;
    this.root.inert = false;
    this.root.classList.remove('night-held', 'night-frozen', 'shot-monitor');
    if (beat.hasFeed) this.retuneAt = this.time;
    beat.dispose();
    then();
    this.app.refreshPointer();
    this.syncHud();
  }

  /**
   * A neighbour's arrival is seen on the monitor: it waits while Hugo is away from it (in the house, out with the
   * crossbow, inside a sequence of the night, held by the first night's lesson), and he walks on meanwhile.
   */
  private nextArrival(): boolean {
    if (this.beat || this.arrivals.length === 0) return false;
    if (!arrivalShowsNow({ away: this.deskLeft, insert: this.epic.active, coaching: this.coach !== null, over: this.ending !== null || this.sim.outcome !== 'ongoing' })) return false;
    const boss = this.arrivals.shift() as NeighborId;
    const enemy = this.sim.enemies.find(e => e.alive && e.def.boss === boss);
    if (!enemy) return this.nextArrival();
    const s = S();
    const sector = sectorOf(Math.floor(enemy.x), Math.floor(enemy.y));
    const camera = fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(sector) + 1).padStart(2, '0'), name: s.sector[sector] });
    // The desk holds on his camera while his first entrance is read.
    audio.hushWoods();
    audio.play('camera');
    setText(this.camLabel, camera);
    this.camFrame.classList.toggle('no-link', this.isDark(sector));
    const shot = boss === 'chief' && sector === 'portail' && !this.isDark(sector) && chiefEntranceShot();
    const caption = [s.enemy[boss], camera] as const;
    const first = !beatSeen(this.state, `arrival:${boss}`);
    const arriving = enemy.action === 'walk' || (enemy.action === 'idle' && enemy.boss?.phase === 'arrive');
    const canStage = first && !this.isDark(sector) && arriving && enemy.travel < 2.4 && enemy.nettedFor <= 0 && enemy.stunnedFor <= 0;
    const preview = !shot && canStage ? this.arrivalFeed(boss, sector, enemy, caption) : undefined;
    if (!shot && !preview) audio.play('boss');
    const feed: BeatFeed = shot ? { drawShot: shot, hintAt: CHIEF_ENTRANCE.signal + .65, cues: [
      { at: CHIEF_ENTRANCE.watch, sound: 'chief_watch', volume: .76 },
      { at: CHIEF_ENTRANCE.signal, sound: 'chief_dawn_whistle', volume: .62 },
    ] } : preview ?? this.stillOf(sector, enemy, caption);
    // The bar under the frozen monitor is that camera's, dimmed: what the desk will have under him when it goes on.
    this.showTrapsOf(sector);
    const shown = this.playBeat(`arrival:${boss}`, feed, () => this.arrivalOver(boss, sector, true), camera);
    if (!shown) this.arrivalOver(boss, sector, false);
    return shown;
  }

  /**
   * The night goes on from the instant it stopped: the deck plays again, his music, and he walks. The card
   * named him and his camera, so his banner only comes when there was no card.
   */
  private arrivalOver(boss: NeighborId, sector: SectorId, carded: boolean): void {
    const s = S();
    audio.play('vhs_play');
    audio.setMusic('boss');
    if (!carded) this.banner(fmt(s.night.bossArrives, { name: s.enemy[boss], sector: s.sector[sector] }), 'bad', true);
    // With two hands the desk stays on him, as a click on his thumbnail would; the one hand, or a target being chosen, is the player's.
    if (!this.sim.handView() && !this.crossbow.choosing && this.cam !== sector) this.press({ kind: 'look', sector });
    const same = this.afterBeat.splice(0);
    if (same.length > 0) this.consume(same);
  }

  /** The main monitor's picture of `sector` as it stands, painted off screen to be held, and where he is on it. */
  private stillOf(sector: SectorId, at: { x: number; y: number }, caption: readonly [string, string]): BeatFeed {
    const { still, view } = this.monitorStill(sector, false);
    const feet = project(view, at.x, at.y);
    return { still, focus: { x: feet.x, y: feet.y - FIGURE_LIFT }, caption };
  }

  /**
   * One picture of `sector` at the main monitor's size, painted off screen. `live` paints what the camera itself sees
   * even when the desk no longer receives it: taken on the tick a camera stops sending, that is its last picture.
   */
  private monitorStill(sector: SectorId, live: boolean): { still: HTMLCanvasElement; view: View } {
    const ratio = this.app.pixelRatio;
    const still = document.createElement('canvas');
    still.width = Math.round(MAIN.w * ratio);
    still.height = Math.round(MAIN.h * ratio);
    const view = this.viewFor(sector, { x: 0, y: 0, w: MAIN.w, h: MAIN.h }, MAIN_ZOOM);
    const ctx = still.getContext('2d');
    if (ctx) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (live) this.drawLiveCamera(ctx, sector, view, this.frame(sector, false));
      else this.drawCameraFeed(ctx, sector, view);
    }
    return { still, view };
  }

  /**
   * The page on the dead camera (core/beats.ts DETECTOR_BEAT) is read at the monitor, so like a neighbour's arrival it
   * waits while Hugo is away from it, and the night goes on meanwhile. It is held over that camera's last picture,
   * pushed in on the door the detector listens at, with the scan control already in the frame for the page to light.
   */
  private nextDeadChannel(): boolean {
    const pending = this.deadChannel;
    if (!pending || this.beat) return false;
    if (!arrivalShowsNow({ away: this.deskLeft, insert: this.epic.active, coaching: this.coach !== null, over: this.ending !== null || this.sim.outcome !== 'ongoing' })) return false;
    this.deadChannel = null;
    const s = S();
    const { sector, still } = pending;
    const camera = fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(sector) + 1).padStart(2, '0'), name: s.sector[sector] });
    setText(this.camLabel, camera);
    this.camFrame.classList.add('no-link');
    this.showTrapsOf(sector);
    this.syncDetector(sector);
    const door = project(this.viewFor(sector, { x: 0, y: 0, w: MAIN.w, h: MAIN.h }, MAIN_ZOOM), ENTRIES[sector].x + 0.5, ENTRIES[sector].y + 0.5);
    const feed: BeatFeed | undefined = still && { still, focus: { x: door.x, y: door.y }, caption: [s.night.detector.title, camera] };
    const shown = this.playBeat('detector', feed, () => this.deadChannelOver(sector), camera);
    if (!shown) this.announceCameraLost(sector);
    return shown;
  }

  /** The night goes on from the instant it stopped, on the dark camera: the scan control the page lit is in its frame. */
  private deadChannelOver(sector: SectorId): void {
    audio.play('vhs_play');
    if (!this.sim.handView() && !this.crossbow.choosing && this.cam !== sector) this.press({ kind: 'look', sector });
    const same = this.afterBeat.splice(0);
    if (same.length > 0) this.consume(same);
  }

  /**
   * Hugo presses the red button as the wave of the walkers it turns begins: three cycles, of which the first is the
   * test. The pack comes round whatever the desk is doing; the page about it (core/beats.ts SIREN_BEAT) waits for him.
   * With the Mayor in the yard as it sounds, and not in the middle of a speech (the page would say she lowered a
   * megaphone the camera shows raised), the run remembers it for the line the page has about her.
   */
  private soundSirenCall(from: SectorId): void {
    this.sirenCall = from;
    audio.play('siren_test');
    for (const later of [1500, 3000]) this.app.playSceneCue('siren_test', later);
    const mayor = this.sim.enemies.some(e => e.alive && e.type === 'mayor' && e.boss?.phase !== 'speech') ? 1 : 0;
    this.app.state = { ...this.state, flags: { ...this.state.flags, [SIREN_MAYOR_FLAG]: mayor } };
  }

  /**
   * The page on the call is read at the monitor, so like a neighbour's arrival it waits while Hugo is away from it. It
   * is held over the camera of the side the walkers were coming by, pushed in on the tree line they leave.
   */
  private nextSirenCall(): boolean {
    const from = this.sirenCall;
    if (!from || this.beat) return false;
    if (!arrivalShowsNow({ away: this.deskLeft, insert: this.epic.active, coaching: this.coach !== null, over: this.ending !== null || this.sim.outcome !== 'ongoing' })) return false;
    this.sirenCall = null;
    const s = S();
    const camera = fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(from) + 1).padStart(2, '0'), name: s.sector[from] });
    const far = LANES[from][1] ?? ENTRIES[from];
    const feed = this.isDark(from) ? undefined : this.stillOf(from, { x: far.x + 0.5, y: far.y + 0.5 }, [s.siren.title, camera]);
    if (feed) {
      audio.play('camera');
      setText(this.camLabel, camera);
      this.camFrame.classList.remove('no-link');
      this.showTrapsOf(from);
    }
    const shown = this.playBeat('siren', feed, () => this.sirenCallOver(true), camera);
    if (!shown) this.sirenCallOver(false);
    return shown;
  }

  /** The night goes on from the instant it stopped, on the camera of the side they now come round by, with its marks and the banner that names it. */
  private sirenCallOver(carded: boolean): void {
    const side = this.siren;
    if (!side) return;
    const s = S();
    this.sirenAt = this.sim.time;
    this.banner(fmt(s.siren.firing, { sector: s.theSector[side] }), '', true);
    if (!carded) return;
    audio.play('vhs_play');
    if (!this.sim.handView() && !this.crossbow.choosing && this.cam !== side) this.press({ kind: 'look', sector: side });
    const same = this.afterBeat.splice(0);
    if (same.length > 0) this.consume(same);
  }

  /**
   * The tins rang (core/rattle.ts). A walker's crossing is a caption at the foot of the monitor, one of three; while that
   * hedge's camera is dark the count stands there in their place. The first ring of a run is a page instead; the
   * wire taken along is said once, kept for the breath like any aside.
   */
  private heardRattle(event: Extract<SimEvent, { type: 'rattle' }>): void {
    const sim = this.sim;
    const loud = event.kind !== 'ring' || event.count === 1;
    this.soundAt('tin', rattlePoint(event.sector), loud ? 0.85 : 0.55, event.kind === 'torn' ? 0.62 : 0.85, event.sector);
    if (event.kind === 'torn') {
      if (this.assaultWithBreathAhead) this.breathLines.hold(RATTLE_TORN, sim.time, Infinity);
      else this.writeRattleLine(RATTLE_TORN);
      return;
    }
    const id = event.kind === 'nobody' ? 'rattle.low' : 'rattle';
    if (!beatSeen(this.state, id)) this.rattlePage = { id, sector: event.sector, at: sim.time };
    if (sim.cameraLost === event.sector) return;
    const s = S();
    this.rattleLine = { text: fmt(s.rattle.heard[ringCaption(event.count)]!, { sector: s.sector[event.sector] }), until: sim.time + RATTLE_CAPTION_SECONDS };
  }

  /** One of the wire's two lines said once, at the foot of the monitor. Returns how long it stays. */
  private writeRattleLine(id: typeof RATTLE_ELSEWHERE | typeof RATTLE_TORN): number {
    const s = S();
    const sector = this.sim.rattleSector;
    if (!sector) return 0;
    const text = id === RATTLE_TORN ? s.rattle.torn : fmt(s.rattle.elsewhere, { sector: s.sector[sector] });
    this.rattleLine = { text, until: this.sim.time + RATTLE_LINE_SECONDS };
    return RATTLE_LINE_SECONDS;
  }

  /**
   * The page on the wire (core/beats.ts RATTLE_BEAT, RATTLE_LOW_BEAT) is read at the monitor, so like a neighbour's
   * arrival it waits while Hugo is away from it; but a ring is news for a moment only, and past that the page waits
   * for the next one. It is held over the camera of that hedge while it has its picture, pushed in on the wire. It
   * never opens next to another page: a neighbour, the siren and the dark camera go first (core/rattle.ts rattlePageClear).
   */
  private nextRattlePage(): boolean {
    const pending = this.rattlePage;
    if (!pending || this.beat) return false;
    if (this.sim.time - pending.at > RATTLE.pageFresh || beatSeen(this.state, pending.id)) {
      this.rattlePage = null;
      return false;
    }
    if (this.arrivals.length > 0 || this.deadChannel || this.sirenCall) return false;
    if (!arrivalShowsNow({ away: this.deskLeft, insert: this.epic.active, coaching: this.coach !== null, over: this.ending !== null || this.sim.outcome !== 'ongoing' })) return false;
    // Asked of the night itself: a ring and the camera's last instant can come in the same step, the ring first.
    if (!rattlePageClear({ sinceLost: this.sim.cameraLostFor, untilLost: this.sim.cameraLossIn, detectorPage: detectorBeatDue(this.state, !!this.detector) })) return false;
    this.rattlePage = null;
    const s = S();
    const { id, sector } = pending;
    const camera = fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(sector) + 1).padStart(2, '0'), name: s.sector[sector] });
    let feed: BeatFeed | undefined;
    if (!this.isDark(sector)) {
      // The wire strung too low is on the picture as the page describes it: in the grass.
      this.rattleSettled = id === 'rattle.low';
      feed = this.stillOf(sector, rattlePoint(sector), [s.rattle.title, camera]);
      this.rattleSettled = false;
      audio.play('camera');
      setText(this.camLabel, camera);
      this.camFrame.classList.remove('no-link');
      this.showTrapsOf(sector);
    }
    return this.playBeat(id, feed, () => this.rattlePageOver(sector, feed !== undefined), camera, { sector: s.sector[sector] });
  }

  /** The night goes on from the instant it stopped, on the camera of the hedge that rang when its picture was shown. */
  private rattlePageOver(sector: SectorId, shown: boolean): void {
    if (shown) {
      audio.play('vhs_play');
      if (!this.sim.handView() && !this.crossbow.choosing && this.cam !== sector) this.press({ kind: 'look', sector });
    }
    const same = this.afterBeat.splice(0);
    if (same.length > 0) this.consume(same);
  }

  /** A camera went dark with no page to say so: Hugo's line over the action, and the banner. */
  private announceCameraLost(sector: SectorId): void {
    const s = S();
    this.speak(true, () => this.remark('vo_cam_lost', 60, true));
    this.banner(fmt(s.night.cameraLost, { i: String(SECTOR_IDS.indexOf(sector) + 1).padStart(2, '0'), name: s.sector[sector] }), 'bad', true);
  }

  private arrivalFeed(boss: NeighborId, sector: SectorId, enemy: Enemy, caption: readonly [string, string]): BeatFeed | undefined {
    const ratio = this.app.pixelRatio;
    const picture = document.createElement('canvas');
    picture.width = Math.round(MAIN.w * ratio);
    picture.height = Math.round(MAIN.h * ratio);
    const camera = picture.getContext('2d');
    if (!camera) return undefined;
    const view = this.viewFor(sector, { x: 0, y: 0, w: MAIN.w, h: MAIN.h }, MAIN_ZOOM);
    const frame = this.frame(sector, false);
    const copy = { ...enemy };
    const height = figureHeight(enemy.type);
    const entrance = NEIGHBOR_ENTRANCES[boss];
    const end = entrance.approach + 2.55;
    let drawnAt = -1;
    let drawnCalm = false;
    return {
      caption, cues: entrance.cues,
      drawMonitor: (ctx, rect, elapsed, calm) => {
        let time = Math.min(Math.floor(elapsed * 24) / 24, end);
        if (calm) time = elapsed < entrance.cues[0]!.at ? 0 : end;
        if (time !== drawnAt || calm !== drawnCalm) {
          drawnAt = time;
          drawnCalm = calm;
          const moment = neighborEntranceAt(boss, copy, ENTRIES[sector], time, calm);
          const shot = neighborEntranceView(view, moment.actor, height, time, calm);
          camera.setTransform(ratio, 0, 0, ratio, 0, 0);
          this.drawCameraFeed(camera, sector, shot, { ...frame, entrance: moment.performance,
            enemies: frame.enemies.map(actor => actor.id === copy.id ? moment.actor : actor) });
        }
        ctx.drawImage(picture, rect.x, rect.y, rect.w, rect.h);
      },
    };
  }

  // ───────────────────────────── Cameras ─────────────────────────────

  /** Nobody at the desk: Hugo is defending the house, or out with the crossbow. */
  private get deskLeft(): boolean {
    return this.sim.awayFromDesk || (this.crossbow?.out ?? false);
  }

  /** A camera that stopped sending: its feed is snow, and nothing on it can be counted or cued. */
  private isDark(sector: SectorId): boolean {
    return this.sim.cameraLost === sector;
  }

  private get mainView(): View {
    const view = this.viewFor(this.cam, MAIN, MAIN_ZOOM);
    return this.crossbow?.frame(view) ?? view;
  }

  /** Only world sounds come through the camera. Speech and desk signals stay centred. */
  private soundAt(sound: Sfx, source: Point, level = 1, rate = 1,
    sector = sectorOf(Math.floor(source.x), Math.floor(source.y))): void {
    const lost = this.sim.awayFromDesk || this.isDark(this.cam) || this.isDark(sector);
    yardSound(this.mainView, source, sound, level, rate, lost ? 'lost' : this.cam === sector ? 'live' : 'remote');
  }

  private doorSound(sound: 'door' | 'breach', sector: SectorId): void {
    const { gx, gy } = THRESHOLDS[sector];
    this.soundAt(sound, { x: gx, y: gy }, 1, 1, sector);
  }

  private scan(): void {
    if (this.held || this.ending || this.deskLeft || !this.detector || !this.isDark(this.cam) || this.scanEnds > 0 || this.state.inventory.battery < 1) return;
    this.scanRun = new DetectorScan(this.cam, this.sim.time);
    this.scanRun.sample(this.sim.time, this.sim.enemies);
    audio.play('crt_on', 0.65);
    this.syncDetector(this.cam);
  }

  private syncDetector(channel: SectorId): void {
    const lost = this.sim.cameraLost;
    if (!this.detector || !lost) return;
    const main = channel === lost && !this.deskLeft && !this.ending;
    const thumb = this.deskLeft || this.ending ? null : this.miniEls.get(lost)!.root;
    const ready = main && this.sim.trapCamera === lost ? this.camTraps(lost).filter(d => d.state === 'armed' &&
      this.sim.energy >= DEVICES[d.type].energy && !this.fireAwaited.has(d.id)) : [];
    this.detector.sync(lost, main, thumb, this.sim.time, this.scanRun, this.state.inventory.battery > 0, ready);
  }

  /** The night spans 21:00 to 06:00 on the desk. */
  private deskClock(): string {
    return nightClockLabel(this.deskProgress);
  }

  private get deskProgress(): number {
    const night = this.sim.progress();
    return night + (1 - night) * sunlight(this.sunriseAge);
  }

  /** Three minutes go by in a second of the night: the stamp is read a few times a second, or nobody could read it. */
  private cameraTimestamp(clock: string): string {
    const reading = Math.floor((this.sim.time + (this.ending?.t ?? 0)) * STAMPS_PER_SECOND);
    if (reading !== this.stampReading || !this.stamp.startsWith(clock)) {
      this.stampReading = reading;
      this.stamp = nightTimestamp(this.deskProgress);
    }
    return this.stamp;
  }

  private syncClock(blind: boolean): void {
    const clock = this.deskClock();
    setText(this.clockEl, `${clock} → ${S().night.dawn}`);
    setText(this.camClock, blind ? this.lastSignalClock ?? '––:––:––' : this.cameraTimestamp(clock));
  }

  private otherSectors(): SectorId[] {
    return SECTOR_IDS.filter((sector) => sector !== this.cam);
  }

  private layoutMinis(): void {
    const others = this.otherSectors();
    for (const [sector, mini] of this.miniEls) {
      const slot = others.indexOf(sector);
      mini.root.style.display = slot < 0 ? 'none' : 'block';
      if (slot >= 0) {
        mini.root.style.top = `${(MINI.ys[slot] as number) - 3}px`;
        mini.root.style.setProperty('--mini-slot', String(slot));
      }
    }
  }

  /** A camera key or a thumbnail: through the desk, which may have to wait for the one hand. */
  private switchCam(sector: SectorId): void {
    this.press({ kind: 'look', sector });
  }

  /** The desk now shows `sector`: the simulation says when. */
  private showCam(sector: SectorId): void {
    if (sector === this.cam) return;
    audio.play('camera');
    const guided = this.coach?.kind === 'switch' && this.coach.sector === sector;
    // Its thumbnail was off screen while the main monitor followed this sector.
    this.renderMini(this.cam);
    this.cam = sector;
    this.signalKnockAt = -Infinity;
    this.revealedProps.clear();
    this.retuneAt = this.time;
    this.layoutMinis();
    if (guided) {
      this.endCoach('switch');
      this.maybeCoach();
    }
    this.syncHud();
  }

  /** Only following the alert selects a page. Number keys and thumbnails
   * always restore the last page the player used on that camera. */
  private jumpToAlert(): void {
    const target = this.alertTarget;
    if (!target || this.alertButton.disabled || this.held || this.ending || this.epic.active) return;
    if (target.sector !== this.sim.trapCamera) {
      if (!this.press({ kind: 'look', sector: target.sector })) return;
    }
    if (target.signal && !this.coach) {
      // The next key may be queued before Hugo's hand reaches the camera.
      this.pages.select(target.sector, trapPage(target.signal.slot));
      this.syncHud();
    }
  }

  private syncAlert(alert: CameraPriority | null, signal: TrapSignal | null, breakIn: number | null): void {
    const s = S();
    // The warning belongs to the failing door. The shortcut follows the actual control.
    this.alertTarget = alert && { sector: signal?.sector ?? alert.sector, signal };
    const here = this.alertTarget?.sector === this.sim.trapCamera;
    const changePage = !!signal && !this.trapButtons.has(signal.device.id);
    const urgent = !!alert && alert.reason !== 'movement';
    const label = !alert ? s.night.alert.quiet : breakIn === null
      ? fmt(s.night.alert[alert.reason], { sector: s.sector[alert.sector] })
      : fmt(s.night.doorContact.warning, { sector: s.sector[alert.sector], time: holdTime(breakIn) });
    this.alertButton.disabled = this.deskLeft || !!this.ending || this.coach?.kind === 'fire' || !alert
      || (here && !changePage);
    this.alertButton.classList.toggle('urgent', urgent);
    this.alertButton.classList.toggle('quiet', !alert);
    setText(this.alertLabel, here && changePage && !urgent ? `Page ${trapPage(signal.slot) + 1}` : label);
    // Never advertise a key until it maps to this trap. On a one-handed
    // desk, the next key already belongs to the last requested camera.
    const key = signal && here && !changePage ? trapKeyLabels()[signal.slot % TRAPS_PER_PAGE] : null;
    const remote = signal && signal.sector !== alert?.sector && !here;
    setText(this.alertTrap, !signal ? '' : remote
      ? `→ ${s.sector[signal.sector]} · ${s.device[signal.device.type].name}`
      : `${key ? key + ' · ' : ''}${s.device[signal.device.type].name} · ${trapTargets(signal.opportunity)}`);
    if (this.crossbow.choosing) {
      this.alertButton.removeAttribute('aria-keyshortcuts');
      this.crossbow.warn(urgent && alert.sector !== this.cam ? label : '');
    } else if (!this.alertButton.hasAttribute('aria-keyshortcuts')) this.alertButton.setAttribute('aria-keyshortcuts', nightLabel('alert'));
  }

  private viewFor(sector: SectorId, rect: { x: number; y: number; w: number; h: number }, zoom: number): View {
    const normal = cameraView(sector, rect, zoom);
    const view = this.sim.installedRig?.sector === sector ? hedgeView(normal,sector) : normal;
    const shift = displaced(this.monitor.on(sector), calmMotion());
    const framed = shift ? { ...view, cx: view.cx + shift * .68, cy: view.cy - shift * 1.15 } : view;
    return this.knock.frame(framed, sector, this.sim.time + (this.ending?.t ?? 0));
  }

  // ───────────────────────────── HUD sync ─────────────────────────────

  private camTraps(sector: SectorId = this.cam): DeviceRuntime[] {
    return this.pages.visible(sector, this.sim.manualDevicesIn(sector));
  }

  /** The trap bar of another camera than the desk's, as the monitor shows it while the night is held on it. */
  private showTrapsOf(sector: SectorId): void {
    this.trapBar.classList.remove('retuning');
    this.buildTrapBar(sector);
    this.pages.sync(this.sim, sector, this.sim.manualDevicesIn(sector), false, true);
    this.syncAutomaticTraps(sector);
    this.syncDoorContact(sector, calmMotion());
    this.syncTraps(this.isDark(sector), false, new Set());
    // The desk's own bar is built again on the next sync.
    this.trapSignature = '';
  }

  private buildTrapBar(sector: SectorId): void {
    const s = S();
    const labels = trapKeyLabels();
    const focused = document.activeElement;
    const focusedPage = focused instanceof HTMLButtonElement && this.pages.root.contains(focused);
    const focusedTrap = [...this.trapButtons].find(([, button]) => button.root === focused)?.[0];
    this.trapButtons.clear();
    const traps = this.camTraps(sector);
    const rot = this.viewFor(sector, MAIN, MAIN_ZOOM).rot;
    const children: HTMLElement[] = traps.map((device, index) => {
      const draw = powerPercent(DEVICES[device.type].energy);
      const art = deviceArt(device.type, device.facing, 'armed', rot);
      const url = assetUrl(art.key);
      const img = el('img');
      if (url) img.src = url;
      if (art.flip) img.style.transform = 'scaleX(-1)';
      const keycap = el('b', { text: labels[index] ?? '' });
      const status = el('span', { class: 'status' });
      const fill = el('span', { class: 'fill' });
      const root = el(
        'button',
        { class: 'trap', data:{ trap:String(device.id) }, onClick: () => this.fire(device.id) },
        [
          el('span', { class: 'key' }, [keycap, s.device[device.type].name]),
          img,
          status,
          draw > 0 ? el('span', { class: 'power-cost', text: fmt(s.night.powerCost, { p: draw }) }) : null,
          fill,
        ],
      );
      if (keycap.textContent) root.setAttribute('aria-keyshortcuts', keycap.textContent);
      this.trapButtons.set(device.id, { root, keycap, status, fill, lastClass: '', lastStatus: '' });
      return root;
    });
    if (traps.length === 0) children.push(el('div', { class: 'trap-empty', text: s.night.noTraps }));
    this.autoTrapList = el('div', { class: 'trap-auto' });
    this.autoTrapSignature = '';
    children.push(this.autoTrapList);
    if (this.hand) children.push(this.hand.root);
    const cameras = fmt(s.night.cameras, { keys: cameraRow() });
    children.push(el('div', { class: 'trap-hint' }, [el('span', { text: cameras }), this.pages.root, this.alertButton, this.doorContact]));
    this.trapBar.replaceChildren(...children);
    if (focusedTrap !== undefined) (this.trapButtons.get(focusedTrap)?.root ?? this.camFrame).focus({ preventScroll: true });
    else if (focusedPage) focused.focus({ preventScroll: true });
    else if (focused === this.alertButton) this.alertButton.focus({ preventScroll: true });
  }

  /** Update the automatic tally without replacing or defocusing the manual keys. */
  private syncAutomaticTraps(sector: SectorId): void {
    const counts = new Map<DeviceTypeId, number>();
    for (const d of this.sim.devices) {
      if (isAuto(d.type) && d.state !== 'broken' && sectorOf(d.x, d.y) === sector && !this.sim.takesOrder(d.id)) counts.set(d.type, (counts.get(d.type) ?? 0) + 1);
    }
    const s = S();
    const lines = [...counts].map(([type, n]) => `${s.device[type].name} ×${n}`);
    const rig = this.sim.installedRig;
    if (rig?.sector === sector) lines.push(`${s.night.rig[rig.kind]} · ${rig.left}/${charges}`);
    if (!lines.length) lines.push(s.night.autoNone);
    const signature = [s.night.autoTraps, ...lines].join('|');
    if (this.autoTrapSignature === signature) return;
    this.autoTrapSignature = signature;
    this.autoTrapList.replaceChildren(el('b', { text: s.night.autoTraps }), ...lines.map(text => el('span', { text })));
  }

  private syncDoorContact(sector: SectorId, still: boolean, breakIn: number | null = null): void {
    const age = this.sim.time + (this.ending?.t ?? 0) - (this.defenseMotion.at(sector)?.hitAt ?? -Infinity);
    const { hp, level } = this.sim.barricades[sector];
    const percent = Math.min(100, Math.ceil(hp * 100 / BARRICADE.maxHp[level]));
    const contact = hp <= 0 ? 'open' : age < DOOR_CONTACT_SECONDS ? 'hit' : 'closed';
    const words = S().night.doorContact;
    if (this.doorContact.dataset.contact !== contact) this.doorContact.dataset.contact = contact;
    this.doorContact.classList.toggle('giving-way', breakIn !== null);
    this.doorContact.style.setProperty('--strength', percent + '%');
    this.doorContact.style.setProperty('--door-color', doorColor(hp / BARRICADE.maxHp[level]));
    // The alert beside this gauge can be about a different camera.
    const door = words.label + ' ' + (SECTOR_IDS.indexOf(sector) + 1);
    setText(this.doorStrength, door + ' · ' + percent + '%');
    const title = door + ' · ' + S().sector[sector];
    if (this.doorContact.title !== title) this.doorContact.title = title;
    setText(this.doorContactState, breakIn === null ? words[contact] : holdTime(breakIn));
    const glow = still ? (age < DOOR_CONTACT_SECONDS ? .52 : 0) : 1 - smoothstep(0, .42, age);
    this.doorContact.style.setProperty('--door-glow', glow.toFixed(2));
  }

  private syncPower(energy: number): void {
    const previous = this.energyShown;
    if (previous === energy) return;
    this.energyShown = energy;
    const remaining = powerPercent(energy);
    this.energyFill.style.width = `${remaining}%`;
    if (previous === null || energy >= previous) return;

    // Keep adjacent draws visible when the player fires more than one trap in quick succession.
    const peak = this.trace?.playState === 'running' ? Math.max(previous, this.tracePeak) : previous;
    this.tracePeak = peak;
    this.trace?.cancel();
    this.energyTrace.style.left = `${remaining}%`;
    this.energyTrace.style.width = `${powerPercent(peak) - remaining}%`;
    this.trace = this.energyTrace.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 360, easing: 'ease-out' });
  }

  private hushChain(): void {
    if (this.chainPlaying) audio.fadeOut('mechanic_chain', 0.035);
    this.chainPlaying = false;
  }

  private syncHoist(): void {
    if (this.sim.night !== BOSS_NIGHT.mechanic) return;
    const enemy = this.sim.enemies.find(e => hoistAge(e) !== null);
    const age = enemy && hoistAge(enemy);
    if (!enemy?.boss || age == null || this.ending) {
      this.hushChain();
      this.hoistCaption.remove();
      return;
    }
    const pulling = age < BOSS.mechanic.chainSeconds;
    if (pulling && this.speed === 1 && !this.held) {
      if (!this.chainPlaying) audio.play('mechanic_chain', 1, 1, age);
      this.chainPlaying = true;
    } else this.hushChain();
    const sector = enemy.boss.sector;
    if (this.isDark(sector)) {
      this.hoistCaption.remove();
      return;
    }
    const feed = sector === this.cam ? this.camFrame : this.miniEls.get(sector)!.root;
    if (this.hoistCaption.parentElement !== feed) feed.append(this.hoistCaption);
    const phase = pulling ? 'pull' : 'set';
    if (this.hoistCaption.dataset.phase !== phase) {
      this.hoistCaption.dataset.phase = phase;
      setText(this.hoistCaption, pulling ? line('La chaîne cliquette.', 'The chain rattles.')
        : line('Chaîne tendue.', 'Chain taut.'));
    }
  }

  private syncHud(): void {
    const s = S();
    const sim = this.sim;
    const still = calmMotion();
    const cueGlow = still ? .65 : .57 + .21 * Math.cos(this.time * 2 * Math.PI);
    this.root.style.setProperty('--desk-cue-glow', cueGlow.toFixed(2));
    for (const [id, stroke] of this.trapStrokes) {
      if (this.time - stroke.at >= TRAP_KEY_STROKE_SECONDS) this.trapStrokes.delete(id);
    }

    this.syncWave();
    setText(this.energyEl, fmt(s.night.energy, { p: Math.round(sim.energy) }));
    this.syncPower(sim.energy);

    const blind = this.isDark(this.cam);
    this.syncClock(blind);
    this.epic.syncEquipment();
    this.syncHoist();
    this.camFrame.classList.toggle('no-link', blind);
    if (this.camperDoor) {
      const monitor = this.cam === 'arriere' ? this.camFrame : this.miniEls.get('arriere')!.root;
      const intact = sim.barricades.arriere.hp > 0;
      const hitAt = intact ? this.defenseMotion.at('arriere')?.hitAt ?? -Infinity : this.rearEntryAt;
      this.camperDoor.update(monitor, sim.time, sim.heldDoor === 'arriere', intact,
        sim.time - hitAt, sim.time - this.camperTurnedAt);
    }
    if (this.rattleCaption && sim.rattleSector) {
      // While the wired hedge has no picture the count stands in the captions' place: the wire counts what the thumbnail cannot.
      const blind = sim.rattleFate === 'held' && sim.cameraLost === sim.rattleSector;
      const said = this.rattleLine && sim.time < this.rattleLine.until ? this.rattleLine.text : null;
      setText(this.rattleCaption, said ?? (blind ? fmt(s.rattle.blind, { sector: s.sector[sim.rattleSector], n: sim.rattleRings - sim.rattleSeen }) : ''));
      this.rattleCaption.classList.toggle('counting', said === null && blind);
    }

    this.shellCounter.sync(sim.shells);
    const lit = Math.ceil((sim.houseHp / HOUSE_MAX_HP) * 5);
    const pipSignature = `${lit}`;
    if (this.pipsEl.dataset['v'] !== pipSignature) {
      this.pipsEl.dataset['v'] = pipSignature;
      this.pipsEl.className = `pips ${lit <= 2 ? 'low' : ''}`;
      this.pipsEl.replaceChildren(...Array.from({ length: 5 }, (_, i) => el('i', { class: i < lit ? 'on' : '' })));
    }

    setText(this.camLabel, fmt(s.night.cam, { i: String(SECTOR_IDS.indexOf(this.cam) + 1).padStart(2, '0'), name: s.sector[this.cam] }));

    const away = sim.awayFromDesk;
    const deskLeft = this.deskLeft;
    this.trapBar.inert = deskLeft;
    this.gear.inert = away;
    this.corridorNotice.sync(sim);
    // Whoever got in while he could not go down waits in the house: the desk says how many, and when he goes.
    this.intruderNotice.sync(away || this.ending ? 0 : sim.intrudersInside, sim.sortieIn);
    const handView = sim.handView();
    if (this.hand && handView) this.hand.sync(handView, sim);
    const controls = this.ending ? this.cam : sim.trapCamera;
    this.fireAwaited = sim.queuedTraps();
    const cameras = SECTOR_IDS.map(sector => {
      const barricade = sim.barricades[sector];
      const pressure = deskLeft || this.ending ? null : doorPressure(sim, sector);
      const signal = deskLeft ? null : trapSignal(sim, sector, this.fireAwaited, pressure);
      const doorMax = BARRICADE.maxHp[barricade.level];
      const doorRatio = Math.max(0, barricade.hp / doorMax);
      const wear = this.defenseMotion.at(sector);
      const age = sim.time - (wear?.hitAt ?? -Infinity);
      const trail = still || !wear ? doorRatio : doorRatio + Math.max(0, wear.beforeHitHp / doorMax - doorRatio)
        * (1 - smoothstep(0, DOOR_METER_SETTLE_SECONDS, age));
      return {
        sector,
        threat: sim.threat(sector),
        doorRatio,
        pressure,
        breakIn: pressure?.seconds ?? null,
        trail,
        dark: this.isDark(sector),
        cue: !!signal,
        signal,
      };
    });
    const devices = sim.manualDevicesIn(controls);
    const controlsBlind = this.isDark(controls);
    this.trapBar.classList.toggle('retuning', controls !== this.cam);
    const locked = deskLeft || !!this.ending || !!this.coach;
    const signature = `${controls}:${this.pages.current(controls, devices.length)}:${devices.map(d => d.id).join(',')}`;
    if (signature !== this.trapSignature) {
      this.trapSignature = signature;
      this.buildTrapBar(controls);
    }
    // First light: whoever is still in the yard is on his way out of it, and no camera asks for anything.
    const held = this.ending?.survived === true;
    const priority: CameraPriority | null = held ? null : this.coach?.kind === 'switch'
      ? { sector: this.coach.sector, reason: 'movement' }
      : cameraPriority(cameras, controls);
    const target = !priority || this.coach ? null : cameras.find(c => c.sector === priority.sector);
    if (target?.pressure && !target.signal) {
      const relief = otherCameraSignal(sim, target.sector, target.pressure, controls, this.fireAwaited);
      const other = relief && cameras.find(c => c.sector === relief.sector);
      if (other) {
        // The thumbnail, alert and next key should name the same opportunity.
        other.signal = relief;
        other.cue = true;
      }
      this.syncAlert(priority, relief, target.breakIn);
    } else {
      this.syncAlert(priority, target?.signal ?? null, target?.breakIn ?? null);
    }

    let doorNews = false;
    for (const { sector, threat, doorRatio: ratio, breakIn, trail, dark, cue, signal } of cameras) {
      const mini = this.miniEls.get(sector)!;
      mini.root.inert = deskLeft;
      const about = held ? 0 : threat.count;
      const danger = !held && (breakIn !== null || threat.atDoor > 0 || (!dark && (threat.boss !== null || (threat.breached && threat.count > 0))));
      mini.warn.classList.toggle('giving-way', breakIn !== null);
      setText(mini.warn, breakIn === null ? '⚠' : holdTime(breakIn));
      const coached = this.coach?.kind === 'switch' && this.coach.sector === sector;
      const cls = `mini ${danger ? 'danger' : !dark && about > 0 ? 'alert' : ''}${cue ? ' cue' : ''}${this.alertTarget?.sector === sector ? ' priority' : ''}${dark ? ' dark' : ''}${controls === sector && sector !== this.cam ? ' queued' : ''}${coached ? ' coaching-target' : ''}`;
      if (mini.root.className !== cls) mini.root.className = cls;
      setText(mini.cue, signal ? trapCue(signal.opportunity) : '');
      // Only confirm what this camera actually saw. A new shot takes
      // precedence over the previous result on a small thumbnail.
      const main = sector === this.cam;
      if (sector === controls) this.syncDoorContact(sector, still, breakIn);
      const result = dark || deskLeft || this.ending || (!main && cue) ? null : recentTrap(sim.devices, sim.time, sector);
      const label = main ? this.impactLabel : mini.result;
      const shot = result?.activation;
      setText(label, !result ? '' : main ? trapMessage(result, sim.time) : visibleEffect(result, sim.time));
      label.classList.toggle('miss', !!shot && (shot.refused || !(shot.contacts?.size ?? shot.hits)));
      setText(mini.count, dark || about === 0 ? '' : `${about}${threat.boss ? ` · ${s.enemy[threat.boss]}` : ''}`);
      mini.door.style.width = `${ratio * 100}%`;
      mini.door.style.background = doorColor(ratio);
      mini.doorMeter.style.setProperty('--door-loss', `${trail * 100}%`);
      // The number belongs to this feed. A failed camera must not reveal it.
      const strength = dark ? '' : s.night.doorContact.label + ' · ' + Math.ceil(ratio * 100) + '%';
      if (mini.root.dataset.strength !== strength) {
        mini.root.dataset.strength = strength;
        if (strength) mini.root.setAttribute('aria-description', strength);
        else mini.root.removeAttribute('aria-description');
      }

      // Someone just reached a door we are not watching, or the neighbour did: the thumbnail says the rest.
      if (this.doorAlerts.contact(sector, sim.time, threat.atDoor, threat.bossAtDoor, sector === this.cam)) doorNews = true;
    }
    // Two doors reached in the same instant are one sound.
    if (doorNews) audio.play('alert');

    this.pages.sync(sim, controls, devices, !controlsBlind && !locked, locked, this.fireAwaited);
    this.syncAutomaticTraps(controls);
    const previewCost = this.syncTraps(controlsBlind, !deskLeft && !this.ending, this.fireAwaited);
    this.syncDetector(this.cam);
    this.energyPreview.style.left = `${powerPercent(sim.energy - previewCost)}%`;
    this.energyPreview.style.width = `${powerPercent(previewCost)}%`;
  }

  /**
   * The wave number on the top bar, with a calm mark when a wave starts: the number is the news, no banner. In the
   * quiet at dusk and in a breath, the cell says so, and which wave is coming.
   */
  private syncWave(): void {
    const s = S().night;
    const calm = this.sim.calm();
    const n = this.sim.waveCount;
    const wave = calm ? fmt(calm.next === 1 ? s.waveComing : s.breath, { i: calm.next, n }) : fmt(s.wave, { i: Math.max(1, this.sim.waveIndex), n });
    this.waveCell.classList.toggle('calm', calm !== null);
    if (this.waveEl.textContent === wave) return;
    const first = this.waveEl.textContent === '';
    this.waveEl.textContent = wave;
    if (calm) {
      this.waveCell.dataset.next = (calm.next === 1 ? '' : line('Répit ', 'Lull ')) + '→ ' + fmt(s.wave, { i: calm.next, n });
      return;
    }
    if (!first && this.sim.waveIndex !== this.markedWave) this.markWave();
    this.markedWave = this.sim.waveIndex;
  }

  private markWave(): void {
    const lit = { backgroundColor: 'rgba(242, 165, 49, 0.32)', color: '#ffe2b0' };
    const out = { backgroundColor: 'rgba(242, 165, 49, 0)', color: '#fff3d6' };
    // Without motion the cell stays lit, then goes out at once.
    const frames = calmMotion() ? [lit, out] : [lit, { ...lit, offset: 0.25 }, out];
    this.waveCell.animate(frames, { duration: 2600, easing: calmMotion() ? 'steps(1, end)' : 'ease-out' });
  }

  /** The states written on the trap bar's buttons. Returns the power the trap under the pointer would draw. */
  private syncTraps(blind: boolean, canAim: boolean, fireAwaited: ReadonlySet<number>): number {
    const sim = this.sim;
    const s = S();
    // A moving mechanism can enter or leave a stationary pointer between two frames.
    this.hoverDevice = canAim ? this.manualDeviceAt(this.app.pointer)?.id ?? null : null;
    for (const [id, button] of this.trapButtons) {
      if (canAim && button.root.matches(':hover')) {
        this.hoverDevice = id;
        break;
      }
    }
    const hovered = this.hoverDevice !== null && this.trapButtons.has(this.hoverDevice);
    const focused = document.activeElement;
    this.focusedBarrier = null;
    let previewCost = 0;
    for (const [id, button] of this.trapButtons) {
      const device = sim.device(id);
      if (!device) continue;
      if (canAim && this.cam === sim.trapCamera && device.type === 'barrier' && button.root === focused) this.focusedBarrier = device;
      const def = DEVICES[device.type];
      let cls = 'trap';
      let status = '';
      let fill = 0;
      if (device.state === 'broken') {
        cls += ' broken';
        status = s.night.broken;
      } else if (device.state === 'active') {
        cls += ' active';
        status = (!blind && visibleEffect(device, sim.time)) || s.night.active;
        fill = def.activeSeconds > 0 ? device.timer / def.activeSeconds : 0;
      } else if (device.state === 'rearming') {
        status = fmt(s.night.seconds, { s: String(Math.ceil(device.timer)).padStart(2, '0') });
        fill = 1 - device.timer / def.rearmSeconds;
      } else if (sim.energy < def.energy) {
        cls += ' low-power';
        status = s.night.noEnergy;
      } else if (blind) {
        // The trap still answers; what is under it is anyone's guess.
        cls += this.detector ? ' ready blind-range' : ' ready';
        status = this.detector ? distanceLabel(trapDistance(sectorOf(device.x, device.y), device)) : s.night.blind;
      } else if (sim.reachesCarrier(id)) {
        // She waits for a signature and this blow would land on her: the key says so instead of calling for it.
        // It still fires if pressed: refusing the letter stays a gesture, and stops being the desk's advice.
        cls += ' ready carrier';
        status = s.night.touchesCarrier;
      } else if (isAuto(device.type)) {
        // An automatic trap only has a key while it is held back at her door.
        cls += ' ready';
        status = s.night.awaitsOrder;
      } else {
        const opportunity = sim.opportunity(id);
        cls += opportunity.now ? ' ready now' : ' ready';
        if (!opportunity.now && !opportunity.targets) cls += ' idle';
        status = opportunity.now ? trapCue(opportunity) : opportunity.targets > 0 ? `${s.night.ready} ×${opportunity.targets}` : s.night.ready;
      }
      if (fireAwaited.has(id)) {
        cls = 'trap queued';
        status = s.night.hand.coming;
      }
      if (this.coach?.kind === 'fire' && this.coach.deviceId === id) cls += ' coaching-target';
      if (this.hoverDevice === id) cls += ' focus';
      if (!blind && !fireAwaited.has(id) && this.alertTarget?.signal?.device.id === id
        && device.state === 'armed' && sim.energy >= def.energy) cls += ' suggested';
      if (canAim && (hovered ? this.hoverDevice === id : button.root === focused) && device.state === 'armed' && sim.energy >= def.energy) {
        previewCost = def.energy;
      }
      if (button.lastClass !== cls) {
        button.root.className = cls;
        button.lastClass = cls;
      }
      if (button.lastStatus !== status) {
        button.status.textContent = status;
        button.lastStatus = status;
      }
      button.fill.style.width = `${Math.max(0, Math.min(1, fill)) * 100}%`;
      const stroke = this.trapStrokes.get(id);
      if (stroke) {
        const age = this.time - stroke.at;
        const travel = (stroke.accepted ? 3 : 1) * (smoothstep(0, .035, age) - smoothstep(.075, .19, age));
        button.root.dataset.stroke = stroke.accepted ? 'accepted' : 'denied';
        button.keycap.style.setProperty('--key-stroke', `${Math.round(travel)}px`);
      } else if (button.root.dataset.stroke) {
        delete button.root.dataset.stroke;
        button.keycap.style.removeProperty('--key-stroke');
      }
    }
    return previewCost;
  }

  /**
   * A banner over the monitor, one at a time (night-pacing.ts): `urgent` for what the player can act on, which
   * goes before the news. `now` clears the queue for the last word of the night.
   */
  private banner(text: string, kind: Banner['kind'] = '', urgent = false, now = false): void {
    if (now) {
      this.bannerQueue.clear();
      this.bannerNode?.remove();
      this.bannerNode = null;
    }
    this.bannerQueue.push({ text, kind, urgent }, this.time);
    this.pumpBanners();
  }

  /** Puts up the next banner when its turn has come; the one before steps down quickly, and it comes in its place. */
  private pumpBanners(): void {
    if (this.bannerNode && !this.bannerNode.isConnected) {
      this.bannerNode = null;
      this.bannerQueue.gone();
    }
    const next = this.bannerQueue.next(this.time);
    if (!next) {
      // Its time is up even if its animation was held (a desk made inert): it does not linger.
      if (this.bannerNode && !this.bannerQueue.current) {
        this.bannerNode.remove();
        this.bannerNode = null;
      }
      return;
    }
    const leaving = this.bannerNode;
    if (leaving) {
      // Its own animation is swapped for a short fade, whose end removes it; the timer covers a paused desk.
      leaving.classList.add('leaving');
      window.setTimeout(() => leaving.remove(), 400);
    }
    const node = el('div', { class: next.kind, text: next.text });
    if (leaving) node.classList.add('following');
    this.banners.append(node);
    node.addEventListener('animationend', () => node.remove(), { once: true });
    this.bannerNode = node;
  }

  // ───────────────────────────── Input ─────────────────────────────

  private undoPress(): void {
    if (this.held || this.coach || this.deskLeft || this.ending || this.epic.active) return;
    if (this.sim.cancelLastPress()) {
      audio.play('click');
      this.syncHud();
    }
  }

  private fire(deviceId: number): void {
    this.press({ kind: 'fire', deviceId });
  }

  /** Everything the desk does goes through the simulation, which knows whether a hand is free for it. */
  private press(press: DeskPress): boolean {
    if (this.held || this.ending) return false;
    if (this.coach) {
      const trap = press.kind === 'fire' ? press.deviceId : press.kind === 'key' ? this.sim.manualDevicesIn(this.cam)[press.slot]?.id : undefined;
      const asked = this.coach.kind === 'fire' ? trap === this.coach.deviceId : press.kind === 'look' && press.sector === this.coach.sector;
      if (!asked) {
        this.insist(trap);
        return false;
      }
    }
    const result = this.sim.act(press);
    this.defenseMotion.update(this.sim);
    // Feedback is produced from the simulation's own events, so it cannot disagree with what happened.
    this.consume(this.sim.drainEvents());
    // Another key or click can arrive before the next animation frame.
    if (result === 'waiting') this.syncHud();
    else {
      const hand = this.sim.handView();
      if (hand) this.hand?.sync(hand, this.sim);
    }
    return result !== 'refused';
  }

  private deniedFeedback(deviceId: number, reason: TriggerError): void {
    audio.play('deny');
    this.markTrapKey(deviceId, false);
    const device = this.sim.device(deviceId);
    const text = S().night.denied[reason];
    if (reason === 'no_energy') this.speak(false, () => this.remark('vo_battery', 20));
    if (!device || !text) return;
    // One refusal note per trap at a time: hammering a key must not bury the feed in text.
    const x = device.x + 0.5;
    const y = device.y + 0.5;
    if (this.particles.some((p) => p.kind === 'text' && p.x === x && p.y === y && p.age < 0.6)) return;
    this.particles.push({ kind: 'text', x, y, age: 0, life: 0.9, text, color: '#ff9a88' });
  }

  private markTrapKey(deviceId: number, accepted: boolean): void {
    this.trapStrokes.set(deviceId, { at: this.time, accepted });
    const button = this.trapButtons.get(deviceId);
    if (!button) return;
    button.root.dataset.stroke = accepted ? 'accepted' : 'denied';
    button.keycap.style.removeProperty('--key-stroke');
  }

  private togglePause(auto = false): void {
    if (this.ending) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.hushMonitor();
      this.fadeWildlife();
      this.hushChain();
      this.beat?.quiet();
      // A page of the night that fills the screen is above the stage: show the menu inside it.
      (this.epic.screen ?? this.app.ui).append(this.pauseOverlay);
      const resume = () => this.togglePause();
      const leave = () => goTitle(this.app);
      const s = S().night;
      if (this.state.phase !== 'night' || this.app.replaying) {
        this.pauseMenu.open(resume, leave, auto);
      } else {
        this.pauseMenu.open(resume, () => this.pauseMenu.confirm(resume, leave, {
          title: line('Quitter le poste ?', 'Leave the desk?'),
          note: fmt(line('Si vous quittez, la nuit reprendra à {time}, avant la première vague.',
            'If you leave, the night will restart at {time}, before the first wave.'), { time: nightClockLabel(0) }),
          summary: restartSummary(this.state),
          resume: s.resume,
        }), auto, s.abandon);
      }
    } else {
      this.pauseMenu.close();
      this.app.refreshPointer();
      // Back to a moment still being read: the desk behind it stays as the moment left it.
      if (!this.beat) this.syncHud();
    }
  }

  onBlur(): void {
    if (!this.paused) this.togglePause(true);
  }

  onKeyLabels(): void {
    // The trap bar is rebuilt on the next sync; the yard reads the labels afresh every frame.
    this.trapSignature = '';
    if (this.coach?.kind === 'fire') {
      const id = this.coach.deviceId;
      this.coachKey.textContent = trapKeyLabels()[this.camTraps().findIndex(device => device.id === id)] ?? '';
    }
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    const undo = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'z';
    if (undo || code === 'Backspace') {
      if (this.hand && !this.held && !this.epic.active && !this.deskLeft && !this.ending) {
        event.preventDefault();
        this.undoPress();
      }
      return;
    }
    // Browser shortcuts and Alt+Tab must not fire a trap or change cameras.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // A moment being read takes the keys first; Escape and P pause the night over it, whatever was under way.
    if (this.beat && !this.paused) {
      if (this.beat.keyDown(code, event)) return;
      event.preventDefault();
      this.togglePause();
      return;
    }
    // Choosing a target on the camera: Escape gives the choice up rather than pausing the night.
    if (this.crossbow.choosing && !this.paused && !this.ending && !this.epic.active
      && this.crossbow.keyDown(code, event)) return;
    if (code === 'Escape' || code === 'KeyP') {
      event.preventDefault();
      this.togglePause();
      return;
    }
    if (this.epic.active) return;
    if (this.crossbow.out) {
      if (!this.paused) this.crossbow.keyDown(code, event);
      return;
    }
    if (code === 'F3') {
      this.debug = !this.debug;
      event.preventDefault();
      return;
    }
    if (code === 'F4' && import.meta.env.DEV) {
      this.speed = this.speed === 1 ? 8 : 1;
      event.preventDefault();
      return;
    }
    if (this.paused) return;
    if (this.sunriseAge !== undefined && (code === 'Enter' || code === 'Space')) {
      event.preventDefault();
      this.finish();
      return;
    }
    if (!this.ending && this.crossbow.keyDown(code, event)) return;
    if (code === 'KeyG' && this.detector && this.isDark(this.cam)) {
      event.preventDefault();
      this.scan();
      return;
    }
    const camIndex = nightSlot(cameraKeys, event);
    if (camIndex >= 0) {
      this.switchCam(SECTOR_IDS[camIndex] as SectorId);
      return;
    }
    if (code === 'Tab') {
      if (this.coach) return;
      event.preventDefault();
      const from = this.sim.trapCamera;
      this.switchCam(SECTOR_IDS[(SECTOR_IDS.indexOf(from) + (event.shiftKey ? SECTOR_IDS.length - 1 : 1)) % SECTOR_IDS.length] as SectorId);
      return;
    }
    if (nightSlot(['alert'], event) >= 0) {
      if (code === 'Space' && (event.target === this.coachButton || (this.coach?.kind === 'fire' && this.trapButtons.get(this.coach.deviceId)?.root === event.target))) return;
      event.preventDefault();
      this.jumpToAlert();
      return;
    }
    const sector = this.sim.trapCamera;
    if ((code === 'PageDown' || code === 'PageUp') && this.pages.keyDown(event, sector, this.sim.manualDevicesIn(sector).length)) return;
    const trapIndex = nightSlot(trapKeys, event);
    // A trap key stands for a trap of the camera on screen when the hand gets to it.
    if (trapIndex >= 0) {
      const devices = this.sim.manualDevicesIn(sector);
      const slot = this.pages.current(sector, devices.length) * TRAPS_PER_PAGE + trapIndex;
      if (slot < devices.length) this.press({ kind: 'key', slot });
    }
  }

  private deviceVisuals(sector: SectorId | null, showCues = true): DeviceVisual[] {
    // The old feed is still clickable while the keys belong to the incoming one.
    const keyed = sector === this.sim.trapCamera && !this.deskLeft && !this.ending ? this.camTraps(sector) : [];
    return trapVisuals(this.sim, keyed, showCues && sector !== null && !this.isDark(sector),
      sector === null ? null : this.hoverDevice, this.ending?.t, this.fireAwaited);
  }

  private manualDeviceAt(pointer: Pointer): DeviceVisual | null {
    if (!pointer.overCanvas || this.deskLeft || this.isDark(this.cam)) return null;
    const view = this.mainView;
    if (!inView(view, pointer.x, pointer.y)) return null;
    const picked = pickDevice(view, this.deviceVisuals(this.cam, false), pointer.x, pointer.y, true, this.sim.houseHp / HOUSE_MAX_HP,
      { time: this.sim.time, defenseMotion: this.defenseMotion, revealedProps: this.revealedProps });
    return picked && this.sim.takesOrder(picked.id) ? picked : null;
  }

  onPointerDown(pointer: Pointer, event: PointerEvent): void {
    if (event.button !== 0 || this.paused || this.ending) return;
    // A click on the monitor turns the moment's page.
    if (this.beat) {
      this.beat.advance();
      return;
    }
    // While a target is being chosen, or nobody is at the desk, a click on the feed is the crossbow's.
    if (this.crossbow.pointerDown(pointer, event.pointerType)) return;
    const picked = this.manualDeviceAt(pointer);
    if (picked) {
      this.fire(picked.id);
      return;
    }
    // Clicking a thumbnail painted on the canvas (the DOM tile above normally catches this).
    const others = this.otherSectors();
    others.forEach((sector, slot) => {
      const y = MINI.ys[slot] as number;
      if (pointer.x >= MINI.x && pointer.x <= MINI.x + MINI.w && pointer.y >= y && pointer.y <= y + MINI.h) this.switchCam(sector);
    });
  }

  // ───────────────────────────── Events → feedback ─────────────────────────────

  private insideKnockRinging(sector: SectorId): boolean {
    const age = this.sim.time - this.camperTurnedAt;
    return sector === 'arriere' && age >= 0 && age < .38;
  }

  /** A voice line asked for by an event: started when the whole batch has been read, if no later line would cut it. */
  private speak(interrupt: boolean, run: () => number): void {
    if (this.voiceAsks) this.voiceAsks.push({ interrupt, run });
    else run();
  }

  /**
   * One batch of events from the simulation. Of the lines it asks for, only the one that would be heard is started.
   * The breach line held back for its grace (BREACH_LINE_GRACE) goes first in the batch it falls due in.
   */
  private consume(events: readonly SimEvent[]): void {
    const outer = this.voiceAsks;
    const asks: { readonly interrupt: boolean; readonly run: () => number }[] = [];
    if (this.breachLineAt !== null && this.sim.time >= this.breachLineAt) {
      this.breachLineAt = null;
      asks.push({ interrupt: true, run: () => this.remark('vo_breach', 8, true) });
    }
    this.voiceAsks = asks;
    try {
      this.consumeEvents(events);
    } finally {
      this.voiceAsks = outer;
      for (const i of voiceOrder(asks)) if ((asks[i] as (typeof asks)[number]).run() > 0) break;
    }
  }

  private consumeEvents(events: readonly SimEvent[]): void {
    const s = S();
    const now = this.sim.time + (this.ending?.t ?? 0);
    for (const event of events) {
      if (event.showAt !== undefined && event.showAt > now) {
        this.impactFeedback.push(event);
        continue;
      }
      this.knock.feel(event, now);
      switch (event.type) {
        case 'wave': {
          this.ebbPending = false;
          if (this.sim.night === MIGRATION_NIGHT && event.index === event.total) {
            this.migrationAt = this.sim.time;
            audio.setMusic('none');
            audio.setAmbience('none');
            if (!this.sim.handView() && !this.crossbow.choosing && !this.deskLeft && this.cam !== 'portail') this.switchCam('portail');
          }
          // The last evening's first wave comes without a soundtrack. Keep every actionable cue.
          if (this.sim.night === LAST_NIGHT && event.index <= 2) {
            audio.setMusic(event.index === 1 ? 'none' : 'night');
            audio.setAmbience(event.index === 1 ? 'none' : 'night');
          }
          // The number is on the top bar, which marks the change (markWave); only the siren has more to say.
          const turned = this.siren ? sirenPackFor(this.sim.night) : null;
          if (turned?.wave === event.index) {
            this.soundSirenCall(turned.pack.sector);
            // The night stops on it; whatever else happened in that instant waits for the page to be turned.
            if (this.nextSirenCall()) {
              this.afterBeat.push(...events.slice(events.indexOf(event) + 1));
              return;
            }
          }
          break;
        }
        case 'boss_spawn':
          this.bossAlive = event.boss;
          this.nextBark = this.time + 8;
          this.arrivals.push(event.boss);
          // The night stops on him; whatever else happened in that instant waits for it to go on.
          if (this.nextArrival()) {
            this.afterBeat.push(...events.slice(events.indexOf(event) + 1));
            return;
          }
          break;
        case 'registered_letter':
          if (event.stage === 'knock') {
            audio.play('door');
            break;
          }
          if (event.stage === 'delivered' || event.stage === 'missed') {
            this.registeredLetter = { at: event.showAt ?? event.at, stage: event.stage, from: event.from };
            audio.play('letter_fold', .29);
          }
          this.banner(s.registeredLetter[event.stage], event.stage === 'missed' ? 'bad' : 'good', event.stage === 'waiting');
          break;
        case 'hedge': {
          const cue = event.cue;
          const text = {
            sprint: line('Sprint imminent', 'Runner winding up'),
            pack: line('Chiens en chasse', 'Dogs pairing up'),
            chimes: s.night.rig.chimes + line(' · chien arrêté', ' · dog stopped'),
            wire: s.night.rig.wire + line(' · coureur arrêté', ' · runner stopped'),
          }[cue];
          if ('left' in event) {
            this.soundAt(cue === 'wire' ? 'spring_snap' : 'hedge_chimes', watchPoint(event.sector), 1, .9 + .08 * event.left, event.sector);
            if (event.left !== charges - 1) break; // Let later catches speak through the sound and the tally.
          } else this.soundAt(cue === 'pack' ? 'snarl' : 'hedge_twig', watchPoint(event.sector), 1, 1, event.sector);
          this.banner(text + ' · ' + s.sector[event.sector], cue === 'pack' || cue === 'sprint' ? 'bad' : 'good');
          break;
        }
        case 'rattle':
          this.heardRattle(event);
          // The first ring of a run stops the night; whatever else happened in that instant waits for the page to be turned.
          if (this.nextRattlePage()) {
            // The page said it: no caption under it when the night goes on.
            this.rattleLine = null;
            this.afterBeat.push(...events.slice(events.indexOf(event) + 1));
            return;
          }
          break;
        case 'bolt_fell':
          this.crossbow.fell(event.boss);
          break;
        case 'boss_dead': {
          audio.setMusic('night');
          this.bossAlive = null;
          // Gone before Hugo was back at the monitor to see him come in.
          const unseen = this.arrivals.indexOf(event.boss);
          if (unseen >= 0) this.arrivals.splice(unseen, 1);
          this.banner(fmt(s.night.bossFalls, { name: s.enemy[event.boss] }), 'good');
          break;
        }
        case 'trigger': {
          const sound = TRIGGER_SOUND[event.device];
          // Automatic traps are part of the background; the ones fired by hand are louder.
          if (sound && event.device !== 'log') this.soundAt(sound, { x: event.x + .5, y: event.y + .5 }, event.auto ? .6 : 1);
          if (!event.auto) this.markTrapKey(event.deviceId, true);
          if (!event.auto && this.coach?.kind === 'fire' && this.coach.deviceId === event.deviceId) this.endCoach('fire');
          const cx = event.x + 0.5;
          const cy = event.y + 0.5;
          if (event.device === 'net' && !event.hits) this.particles.push({ kind: 'dust', x: cx, y: cy, age: 0, life: 0.33, radius: .72 });
          if (event.device === 'spikes' || event.device === 'barrier') {
            const device = this.sim.device(event.deviceId);
            const age = device?.state === 'active' ? DEVICES[event.device].activeSeconds - device.timer : 0;
            this.particles.push({ kind: 'burst', rig: event.device, x: cx, y: cy, age, life: event.device === 'spikes' ? .43 : .36,
              ...(device && { facing: device.facing }) });
          }
          break;
        }
        case 'moped_departure':
          this.wildlife.startle();
          audio.fadeOut('owl_call', .065);
          audio.play('epic_mob');
          break;
        case 'moped_blade_contact':
          audio.play('moped_blade_contact');
          break;
        case 'moped_blast':
          audio.fadeOut('epic_mob', 0.04);
          audio.play('epic_mob_blast');
          this.epic.finishMoped(event.kills);
          break;
        case 'log_release':
          this.logReactions.release(event.contactAt, event.sweeps, now);
          break;
        case 'log_contact': {
          const foot = event.target && doorStance(event.target);
          this.soundAt('log', foot ?? event);
          // React at impact only if Hugo could see it. No « Joli. » over the fallen letter.
          const log = this.sim.device(event.deviceId);
          const shot = log?.activation;
          if (log && shot && shot.kills >= 2 && !shot.refused && !this.isDark(sectorOf(log.x, log.y)) && !this.sim.awayFromDesk)
            this.speak(false, () => this.aside('praise', ASIDE_GAP.praise, 25));
          this.particles.push({ kind: 'dust', x: foot?.x ?? event.x, y: foot?.y ?? event.y,
            ...(foot?.threshold && { threshold: foot.threshold }), age: now - (event.showAt ?? now), life: 0.42, radius: 1.1 });
          break;
        }
        case 'trigger_denied':
          this.deniedFeedback(event.deviceId, event.reason);
          break;
        case 'device_ready':
          audio.play('ready');
          break;
        case 'device_broken':
          this.soundAt('broken', { x: event.x + .5, y: event.y + .5 });
          // Still true in the breath, and the trap bar says it meanwhile: it waits for one, however long.
          if (event.device !== 'fence') this.speak(false, () => this.aside('vo_trap_broken', ASIDE_GAP.vo_trap_broken, Infinity));
          this.particles.push({ kind: 'dust', x: event.x + 0.5, y: event.y + 0.5, age: 0, life: 0.7, radius: 1.4 });
          break;
        case 'enemy_hit': {
          const p = doorStance(event.pose);
          if (event.amount >= 30) {
            this.particles.push({ kind: 'text', x: p.x, y: p.y, ...(p.threshold && { threshold: p.threshold }), age: 0, life: 0.7, text: `−${event.amount}` });
          }
          // A bolt was heard going in at the opening; a club on wet meat would be the wrong object.
          if (!event.bolt) this.soundAt('hit', p);
          break;
        }
        case 'enemy_dead': {
          this.warnings.forget(event.id);
          const pose = doorStance(event.pose);
          this.soundAt('kill', pose);
          if (event.showAt === undefined) this.logReactions.cancel(event.id);
          this.fallen.push({ id: event.id, type: event.enemy, x: pose.x, y: pose.y, fx: pose.fx, fy: pose.fy, crawlDepth: pose.crawlDepth, age: now - (event.showAt ?? now),
            ...(event.pose.nettedFor !== undefined && { nettedFor: event.pose.nettedFor }),
            ...(pose.threshold && { threshold: pose.threshold }) });
          break;
        }
        case 'barricade_hit':
          if (event.sector === this.cam && event.damage >= 7 && this.time - this.signalKnockAt > .65) {
            this.signalKnockAt = this.time;
          }
          if (event.sector === 'grange') this.barnMoth.knock(this.sim.time);
          if (!this.insideKnockRinging(event.sector)) this.doorSound('door', event.sector);
          this.particles.push({ kind: 'dust', x: THRESHOLDS[event.sector].gx, y: THRESHOLDS[event.sector].gy, threshold: event.sector, age: 0, life: 0.4, radius: 0.8 });
          break;
        case 'breach':
          if (event.sector === 'grange') this.barnMoth.knock(this.sim.time);
          if (!this.insideKnockRinging(event.sector)) {
            this.doorSound('breach', event.sector);
            // Said a moment later, unless Hugo is already up with the shotgun (house_defense).
            this.breachLineAt = this.sim.time + BREACH_LINE_GRACE;
            this.banner(fmt(s.night.breach, { sector: s.sector[event.sector] }), 'bad', true);
          }
          this.flash = 0.5;
          break;
        case 'house_defense':
          this.houseEffortPending = true;
          this.coachNoteUntil = 0;
          this.coachEl.className = 'coach';
          // One line for the breach and the sortie it starts: his, which says what he is doing while the desk is empty.
          // The breach is already in its sound, the red flash and its banner.
          this.breachLineAt = null;
          this.speak(true, () => sayAny('houseDefense', { interrupt: true }));
          break;
        case 'house_shot': {
          this.recorder.shot(event.showAt ?? this.sim.time);
          audio.play('house_shotgun');
          const caught = this.crossings.findIndex(crossing => crossing.id === event.enemyId);
          const body = caught >= 0 && shotDown(this.crossings[caught]!, calmMotion());
          if (body) {
            this.crossings.splice(caught, 1);
            this.fallen.push(body);
          }
          break;
        }
        case 'crossed':
          this.warnings.forget(event.enemy.id);
          this.crossings.push(setOut(event.enemy, event.sector));
          break;
        case 'desk_return':
          this.app.refreshPointer();
          this.houseEffortPending = false;
          if (this.sim.houseHp > 0) this.speak(true, () => {
            // The count comes first when it says something: the last shell gone, or few left (once a night).
            const remark = deskReturnRemark(this.sim.shells, this.shellsLowSaid);
            if (remark === 'low') this.shellsLowSaid = true;
            this.rejoicing = remark !== 'last' && remark !== 'low';
            const seconds = sayAny(remark === 'last' ? 'shellsLast' : remark === 'low' ? 'shellsLow' : 'houseVictory', { interrupt: true });
            this.houseVictoryUntil = this.time + seconds;
            return seconds;
          });
          this.banner(fmt(s.night.deskBack, { n: event.spent }), 'good');
          break;
        case 'house_dry':
          audio.play('shotgun_dry');
          break;
        case 'ebb':
          this.ebbPending = true;
          break;
        case 'left':
          this.treeline.leave(event.enemy, calmMotion());
          break;
        case 'breath': {
          // The jumpers have just come over the fence for the first time: whoever met the herd on the road knows the
          // oak leaf. Ahead of the ebb's remark in the same breath, and still true if this breath is cut short.
          if (recognisesHerd(this.state, event.next - 1)) this.breathLines.hold(HERD_YARD_LINE, this.sim.time, Infinity, true);
          // Said in the breath that follows an ebb, never over an assault: the line waits for calm, and goes stale with it.
          if (!this.ebbPending) break;
          this.ebbPending = false;
          const line = ebbLine(this.state.flags, this.ebbSaid);
          if (line) this.breathLines.hold(line, this.sim.time, event.seconds + 1);
          break;
        }
        case 'entered':
          if (event.sector === 'arriere') this.rearEntryAt = this.sim.time;
          if (!this.insideKnockRinging(event.sector)) audio.play('inside');
          // « Ils sont dedans ! » says the door went too: the breach line held for its grace gives way to it.
          if (!this.sim.awayFromDesk) {
            // The next one is in already: he does not finish rejoicing over the last.
            const cut = this.rejoicing && this.time < this.houseVictoryUntil;
            if (cut) this.houseVictoryUntil = -Infinity;
            this.speak(cut, () => {
              const seconds = this.remark('vo_inside', 18, cut);
              if (seconds > 0) this.breachLineAt = null;
              else if (cut) hush();
              return seconds;
            });
          }
          this.flash = Math.max(this.flash, 0.3);
          if (!this.sim.awayFromDesk && this.time - this.lastInsideBanner > 4) {
            this.lastInsideBanner = this.time;
            this.banner(fmt(s.night.inside, { sector: s.theSector[event.sector] }), 'bad', true);
          }
          break;
        case 'telegraph':
          // A wind-up announced again before it could have ended is the same one (the full moon re-sends it each tick).
          if (!this.warnings.admit(event.enemyId, event.kind, this.sim.time, event.seconds)) break;
          if (event.kind === 'watch') {
            audio.play('chief_watch');
            break;
          }
          if (event.kind === 'hoist') break;
          audio.play(event.kind === 'mower' ? 'mower' : event.kind === 'speech' ? 'megaphone' : event.kind === 'whistle' ? 'whistle' : 'ram');
          if (event.kind === 'mower') this.banner(`${s.night.lane} · ${s.sector[event.sector]}`, 'bad', true);
          // The mayor is still campaigning; the megaphone carries.
          if (event.kind === 'speech') {
            const bark = this.mayorBark++ % 2 === 0 ? 'bark_mayor_1' : 'bark_mayor_2';
            this.speak(false, () => say(bark));
          }
          break;
        case 'interrupt': {
          audio.play('interrupt');
          const p = doorStance(event.pose);
          this.particles.push({ kind: 'text', x: p.x, y: p.y, ...(p.threshold && { threshold: p.threshold }), age: 0, life: 0.8, text: '✕', color: '#ffe58a' });
          break;
        }
        case 'reinforcements':
          audio.play('alert');
          this.banner(fmt(s.night.reinforcements, { sector: s.sector[event.sector] }), 'bad', true);
          break;
        case 'jump':
          this.particles.push({ kind: 'dust', x: event.x, y: event.y, age: 0, life: 0.4, radius: 0.7 });
          break;
        case 'camera_lost':
          audio.play('signal_lost');
          this.lostAt = this.time;
          this.lostSimAt = this.sim.time;
          this.lostPicture = this.captureLostPicture(event.sector);
          if (event.sector !== this.cam) this.renderMini(event.sector);
          this.lastSignalClock = this.cameraTimestamp(this.deskClock());
          // The tins are on another hedge: said once, in the breath, never over the assault or Hugo's line.
          if (this.sim.rattleSector && this.sim.rattleSector !== event.sector) this.breathLines.hold(RATTLE_ELSEWHERE, this.sim.time, Infinity);
          // With the Chief's detector on the desk the night stops on it, once a run: the page names the camera and
          // says Hugo's line, in place of the banner and of the line said over the action.
          if (detectorBeatDue(this.state, !!this.detector)) {
            this.deadChannel = { sector: event.sector, still: this.monitorStill(event.sector, true).still };
            this.syncHud();
            // Whatever else happened in that instant waits for the page to be turned.
            if (this.nextDeadChannel()) {
              this.afterBeat.push(...events.slice(events.indexOf(event) + 1));
              return;
            }
            break;
          }
          this.announceCameraLost(event.sector);
          this.syncHud();
          break;
        case 'ally_turned':
          this.camperTurnedAt = this.sim.time;
          audio.play('camper_inside_knock');
          this.banner(fmt(s.night.allyTurned, { name: this.allyName(), sector: s.sector[event.sector] }), 'bad', true);
          break;
        case 'outcome':
          this.breathLines.clear();
          this.crossbow.dispose();
          this.ending = { survived: event.survived, t: 0, crowd: new LastSteps(this.sim, !event.survived) };
          this.root.inert = true;
          // The desk takes no more presses, and unlike behind a pause what is on it goes on: its last word comes up.
          this.root.classList.add('night-over');
          this.hoverDevice = null;
          this.coach = null;
          this.coachEl.className = 'coach';
          audio.setMusic('none');
          if (this.sunriseAge !== undefined) {
            audio.setAmbience(this.sim.night + 1 === MIGRATION_NIGHT ? 'none' : 'day', SUNRISE_SECONDS);
            // A dead camera remains dead. Look through a working feed for the last shot of the watch.
            if (this.isDark(this.cam)) {
              const working = SECTOR_IDS.find(sector => !this.isDark(sector));
              if (working) this.showCam(working);
            }
            this.app.ui.append(el('button', { class: 'btn dawn-report',
              text: line('Voir le bilan de la nuit', 'View the night report'), onClick: () => this.finish() }));
          }
          audio.play(event.survived ? 'dawn' : 'lost');
          // His line waits a moment for one that is ending (update); after a victory line there is none.
          this.lastLineBy = this.time + LAST_LINE_WAIT;
          this.banner(event.survived ? s.night.dawn : s.end.lostTitle, event.survived ? 'good' : 'bad', true, true);
          break;
        case 'look':
          this.showCam(event.sector);
          break;
        case 'hand_wait':
          audio.play('hand');
          if (handCoached(this.state)) this.speak(false, () => this.aside('hand', ASIDE_GAP.hand, 8));
          else {
            this.coachNote(s.night.hand.coachWait, 7);
            // Kept with the run: the morning's save carries it, and a night played again explains it again.
            this.app.state = withHandCoached(this.state);
            // The note says it already: no aside on top of it for a while.
            this.lastSaid.set('hand', this.time);
          }
          break;
        case 'hand_full':
          audio.play('deny');
          this.hand?.refuse(this.sim.time);
          break;
        case 'spawn':
          break;
      }
    }
  }

  /** The night's last line, once the line still running has ended, or at the latest LAST_LINE_WAIT after the outcome. */
  private sayLastLine(): void {
    if (this.lastLineBy === null || !this.ending || (audio.speaking && this.time < this.lastLineBy)) return;
    this.lastLineBy = null;
    // Caught on his porch, he is no longer here to say it: the screens stay on, and nobody watches them.
    if (this.sim.caughtOnPorch) return;
    if (!this.ending.survived) say('vo_lost', { interrupt: true });
    // A victory line from the same instant stands for the dawn line, as it always did.
    else if (this.time >= this.houseVictoryUntil) this.sayDawn();
  }

  /** First light. At the seventh dawn the line that sends them home is left out: they do not go (core/finale.ts). */
  private sayDawn(): number {
    const arm = oneArmed(this.state);
    const usual = linesFor('dawn', arm);
    const lines = dawnLinesOn(this.sim.night, usual);
    if (lines.length === usual.length) return sayAny('dawn', { interrupt: true, oneArmed: arm });
    return say(lines[Math.floor(Math.random() * lines.length)] ?? 'vo_dawn', { interrupt: true });
  }

  // ───────────────────────────── Loop ─────────────────────────────

  private advanceEffects(dt: number): void {
    this.flash = Math.max(0, this.flash - dt);
    for (const hit of this.houseBreaks) hit.age += dt;
    while (this.houseBreaks[0] && this.houseBreaks[0].age >= HOUSE_BREAK_SECONDS) this.houseBreaks.shift();
    for (const fallen of this.fallen) fallen.age += dt;
    for (let i = this.fallen.length - 1; i >= 0; i--) if ((this.fallen[i] as Fallen).age >= FALL_SECONDS) this.fallen.splice(i, 1);
    for (const crossing of this.crossings) crossing.age += dt;
    for (let i = this.crossings.length - 1; i >= 0; i--) if (throughTheDoor(this.crossings[i]!, calmMotion())) this.crossings.splice(i, 1);
    for (const particle of this.particles) particle.age += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) if ((this.particles[i] as Particle).age >= (this.particles[i] as Particle).life) this.particles.splice(i, 1);
  }

  private advanceImpacts(): void {
    const now = this.sim.time + (this.ending?.t ?? 0);
    this.logReactions.advance(now);
    // Releases enter the queue in simulation order, including presses queued by the one hand.
    while (this.impactFeedback.length && this.impactFeedback[0]!.showAt! <= now) {
      this.consume([this.impactFeedback.shift()!]);
    }
  }

  update(dt: number): void {
    if (this.paused || this.finished) return;
    if (this.beat) {
      // The night is held on the moment: its own picture and hiss go on, nothing of the night does.
      this.beat.update(dt);
      return;
    }
    this.time += dt;
    if (this.lostPicture && this.time - this.lostAt >= SIGNAL_BREAKUP_SECONDS
      && this.sim.time + (this.ending?.t ?? 0) - this.lostSimAt >= SIGNAL_BREAKUP_SECONDS) this.lostPicture = undefined;
    this.pumpBanners();
    if (this.ending) {
      this.sayLastLine();
      this.quietWildlife(dt);
      const previous = this.ending.t;
      this.advanceEffects(dt);
      this.ending.t += dt;
      this.advanceImpacts();
      // The last blow of the night fades from the gauge of its door, as every other did: nobody strikes any more.
      this.syncDoorContact(this.cam, calmMotion());
      this.consume(this.ending.crowd.step(dt));
      this.brushPassage.update(this.sim.time + this.ending.t, this.sim.enemies);
      const dawn = this.sunriseAge;
      if (dawn !== undefined) this.syncClock(this.isDark(this.cam));
      if (dawn !== undefined && previous < SWALLOW_CALL_AT && dawn >= SWALLOW_CALL_AT) audio.play('dawn_swallows', .76);
      const hold = dawn === undefined ? END_HOLD_SECONDS : SUNRISE_SECONDS;
      if (this.ending.t >= hold && (!this.ending.survived || this.time >= this.houseVictoryUntil)) this.finish();
      return;
    }
    if (this.coachNoteUntil > 0 && this.time >= this.coachNoteUntil && !this.coach) {
      this.coachNoteUntil = 0;
      this.coachEl.className = 'coach';
    }
    if (this.coach) {
      this.quietWildlife(dt);
      // The lesson holds the night still; the desk stays live so the player can act.
      this.syncHud();
      return;
    }
    if (!this.crossbow.out && this.epic.update(dt)) { this.quietWildlife(dt); this.hushChain(); return; }
    if (this.nextArrival() || this.nextDeadChannel() || this.nextSirenCall() || this.nextRattlePage()) return;
    if (this.migrationAt !== null && this.sim.time - this.migrationAt >= 3.8) {
      this.migrationAt = null;
      audio.play('thud', .9, .55);
      audio.play('groan', .95, .76);
      if (!calmMotion()) this.app.canvas.animate(
        [0, -3, 4, -2, 2, -1, 0].map(y => ({ transform: 'translateY(' + y + 'px)' })), { duration: 480 });
      say('vo_fifth_horde', { interrupt: true });
      audio.setAmbience('night');
      audio.setMusic('night');
    }
    this.murmur();

    const previousTime = this.sim.time;
    const previousStage = houseDamageStage(this.sim.houseHp / HOUSE_MAX_HP);
    this.accumulator += dt * (this.epic.active ? 1 : this.speed);
    let steps = 0;
    const stepped: SimEvent[] = [];
    while (this.accumulator >= STEP && steps < MAX_STEPS_PER_FRAME * this.speed) {
      this.sim.step(STEP, this.epic.active || this.crossbow.out);
      // Measure every simulation step, even while a different camera is selected.
      this.scanRun?.sample(this.sim.time, this.sim.enemies);
      this.brushPassage.update(this.sim.time, this.sim.enemies);
      this.hedge.update(this.sim.time, STEP, this.sim.enemies);
      this.accumulator -= STEP;
      steps++;
      const fresh = this.sim.drainEvents();
      stepped.push(...fresh);
      // A neighbour came in on this step: the night stops on that instant, even several steps into a fast frame.
      if (fresh.some(e => e.type === 'boss_spawn')) {
        this.accumulator = 0;
        break;
      }
      // The receiver needs a field at the failure tick before the simulation steps on; the tins' page, the picture of whoever rang.
      if (fresh.some(e => e.type === 'camera_lost' || e.type === 'rattle')) break;
    }
    if (steps === MAX_STEPS_PER_FRAME * this.speed) this.accumulator = 0;
    this.advanceEffects(this.sim.time - previousTime);
    const stage = houseDamageStage(this.sim.houseHp / HOUSE_MAX_HP);
    if (stage > previousStage) this.houseBreaks.push({ from: previousStage, to: stage, age: 0 });
    this.defenseMotion.update(this.sim);
    this.advanceImpacts();
    this.consume(stepped);
    // A neighbour just came in: the night stopped on him within this frame.
    if (this.beat) return;
    this.crossbow.update(dt);
    const progress = this.sim.progress();
    if (this.shedDoor && shedDoorBangs(this.shedDoor, this.nightProgress, progress)) {
      audio.play('shed_door', 0.7);
      this.latchDropsAt = this.time + LATCH_AFTER_DOOR;
      this.banner(fmt(S().night.shedDoor, { sector: S().sector[this.shedDoor.sector] }));
      // Whoever unhooked the three bags that morning knows whose latch that is: the notebook says it, nothing covers the action.
      if (latchLeftUp(this.state)) discover(this.app, 'latchUp');
    }
    if (this.latchDropsAt !== null && this.time >= this.latchDropsAt) {
      this.latchDropsAt = null;
      audio.play('shed_latch', 0.7);
    }
    this.nightProgress = progress;
    // Let Hugo finish his threat, then grunt in the gap after a real shot.
    const shot = this.sim.lastHouseShot;
    if (this.barnMoth.step(this.sim.time) && (this.cam === 'grange' || this.cam === 'portail') && !this.isDark(this.cam)
      && !audio.speaking && !this.sim.awayFromDesk && !this.ending && !this.silentWave && !this.monitor.active && this.speed === 1) audio.play('moth_tick');
    if (this.houseEffortPending && shot && this.sim.deskReturnIn > 0.8
      && this.sim.time - shot.at >= 0.22 && !audio.speaking) {
      this.houseEffortPending = false;
      say('vo_house_effort');
    }
    this.maybeCoach();
    this.sayHeldLine();
    this.updateMonitor();
    this.updateWildlife(dt);
    this.syncHud();
  }

  private get silentWave(): boolean {
    return this.migrationAt !== null || (this.sim.night === LAST_NIGHT && this.sim.waveIndex === 1);
  }

  private hushMonitor(): void {
    if (this.sim.night === 3) audio.fadeOut('camper_breath', .06);
    if (this.sim.night === 5) audio.fadeOut('camper_inside_knock', .06);
  }

  private updateMonitor(): void {
    const clear = this.speed === 1 && !this.deskLeft && !this.epic.active && !this.ending
      && !this.sim.cameraLost && this.sim.waveIndex === 0 && !this.sim.enemies.length;
    const cue = this.monitor.update(this.sim.time, this.cam, clear);
    if (cue === 'end') this.hushMonitor();
    else if (cue && !audio.speaking) {
      if (cue === 'breath') audio.play('camper_breath', .71, .76);
      else audio.play('camper_inside_knock', .57, 1.17);
    }
  }

  private quietWildlife(dt = 0): void {
    this.treads.reset();
    if (this.wildlife.hush(dt)) this.fadeWildlife();
  }

  private fadeWildlife(): void {
    for (const cue of ['owl_call', 'hedge_leaves', 'hedge_twig'] as const) audio.fadeOut(cue, .09);
  }

  private updateWildlife(dt: number): void {
    const contact = this.hedge.takeSound();
    if (this.monitor.active || this.silentWave || this.epic.active || this.coach || this.ending || this.sim.awayFromDesk || this.speed !== 1) {
      this.quietWildlife(dt);
      return;
    }
    const owl = this.wildlife.owl;
    // NightSim has removed the dead and the intruders before this frame reaches us.
    const outside = this.sim.enemies.length;
    const cue = this.wildlife.step(dt, outside, this.sim.secondsToNextSpawn(), audio.speaking, this.hedge.disturbed(this.sim.time));
    if (owl?.calledAt != null && owl.flightAge !== null && owl.flightAge <= dt) audio.fadeOut('owl_call', .065);
    if (cue === 'owl_call') audio.play(cue, audio.speaking ? .29 : .56);
    const hedgeSound = contact ?? (cue === 'owl_call' ? undefined : cue);
    if (hedgeSound && !audio.speaking) {
      // The same crack can draw attention from another monitor, whatever disturbed the hedge.
      const level = hedgeSound === 'hedge_twig' ? .65 : .5;
      const pitch = contact === 'hedge_leaves' ? .87 : .96 + Math.random() * .08;
      this.soundAt(hedgeSound, GATE_HEDGE[2], level, pitch, 'portail');
    }
    if (audio.speaking || this.isDark(this.cam) || this.crossbow.out) this.treads.reset();
    else {
      const step = this.treads.sample(this.sim.enemies, this.cam);
      if (step) this.soundAt(step.sound, step.source, step.level, step.rate);
      const strain = this.treads.strain(this.sim, this.cam, this.mainView, this.defenseMotion);
      if (strain && !step && !hedgeSound) this.soundAt(strain.sound, strain.source, strain.level, strain.rate, this.cam);
    }
  }

  /** The lot is never silent while something is walking on it. */
  private murmur(): void {
    const count = this.sim.enemies.length;
    if (!this.silentWave && count > 0 && this.time >= this.nextGroan) {
      const nearest = this.sim.enemies.reduce((a, b) => {
        const distance = (e: Enemy) => (e.x - HOUSE_CENTER.x) ** 2 + (e.y - HOUSE_CENTER.y) ** 2;
        return distance(a) <= distance(b) ? a : b;
      });
      this.soundAt('groan', doorStance(nearest), .5 + Math.min(count, 12) / 24);
      this.nextGroan = this.time + 2.5 + Math.random() * 5;
    }
    const bark = this.bossAlive && this.sim.bossCalls(this.bossAlive) ? BOSS_BARK[this.bossAlive] : undefined;
    if (bark && this.time >= this.nextBark) {
      // Her call for a signature is what she wants done, now; the rest of their patter can wait for a breath.
      const asking = this.sim.enemies.some(e => e.alive && e.type === 'mail' && e.boss?.phase === 'signature');
      if (asking || !this.assaultWithBreathAhead) say(bark);
      else this.breathLines.hold(bark, this.sim.time, 20);
      this.nextBark = this.time + 13 + Math.random() * 6;
    }
  }

  private finished = false;
  /** When the camera went dark, for the moment its picture tears before the snow settles. */
  private lostAt = -10;

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    // A scan is paid for at dawn, and kept with the run for what the notebook says of that night (core/dead-channel.ts).
    const state = this.scanRun ? settleScan(this.state, this.scanRun) : this.state;
    const morning = concludeNight(this.crossbow.settle(state), this.sim);
    // One recorder for two tapes: while the rented film is stuck in it, the cameras are not recorded (core/tape.ts).
    const tape = morning.phase === 'morning' && nightRecorded(morning) && this.recorder.finish();
    this.app.state = tape ? { ...morning, morningTape: tape } : morning;
    this.app.save();
    if (this.app.state.phase === 'morning') goMorning(this.app, this.sunriseAge);
    // The last scene of a house that fell finds him at his desk: not whoever was taken at his front door.
    else if (this.sim.caughtOnPorch) goEnd(this.app, rememberEndings(endingsOf('desk', false)));
    // A house that fell, or the seventh dawn, is not shown the door straight away: it gets its last scene first.
    else goFinale(this.app);
  }

  private get sunriseAge(): number | undefined {
    if (this.ending?.survived && this.sim.night < LAST_NIGHT) return this.ending.t;
    return undefined;
  }

  private frame(sector: SectorId, main: boolean): WorldFrame {
    const hovered = main && this.hoverDevice !== null ? this.sim.device(this.hoverDevice) : undefined;
    const inspected = hovered ?? (main ? this.focusedBarrier : null);
    const showBarrier = inspected?.type === 'barrier' && inspected.state === 'armed' && !this.isDark(sector) && !this.held && !this.ending;
    const previewCell = showBarrier ? inspected : hovered;
    const time = this.sim.time + (this.ending?.t ?? 0);
    const ride = this.sim.mopedRide;
    const open = ride && ride.blastAt === null ? mopedDoorOpen(time - ride.start) : 0;
    const houseDoor = ride && open > 0 ? { sector: ride.sector, open } : this.crossbow?.opening;
    return {
      time,
      ...(ride && { mopedRide: ride }),
      mopedWreck: ride?.blastAt === null ? undefined : wreckSector(this.state),
      porchStove: stoveOnPorch(this.state),
      ...(houseDoor && { houseDoor }),
      night: true,
      nightProgress: this.sim.progress(),
      laundrySheet: this.sim.night === MOON_NIGHT,
      moonAge: this.sim.moonAge,
      moonCub: this.sim.moonCub,
      packRushes: this.sim.packRushes,
      camperAtRearDoor: this.sim.heldDoor === 'arriere',
      barnMoth: this.barnMoth,
      foxAge: this.wildlife.foxAge,
      gateHedge: this.hedge,
      ...(this.registeredLetter && { registeredLetter: this.registeredLetter }),
      ...(this.sim.awayFromDesk && { indoorPassage: { age: this.sim.sortieAge,
        remaining: this.sim.deskReturnIn, oneArm: oneArmed(this.state) } }),
      ...(this.wildlife.owl && { nightOwl: this.wildlife.owl }),
      ...(this.sunriseAge !== undefined && { sunriseAge: this.sunriseAge }),
      carPresent: true,
      wagon: wagonCondition(this.state),
      wear: refugeWear(this.state),
      houseHpRatio: this.sim.houseHp / HOUSE_MAX_HP,
      houseBreaks: this.houseBreaks,
      ...(this.sim.lastHouseShot && this.sim.awayFromDesk && { indoorShot: { sector: this.sim.lastHouseShot.sector, age: this.sim.time - this.sim.lastHouseShot.at } }),
      devices: this.deviceVisuals(main ? sector : null),
      barricades: this.sim.barricades,
      defenseMotion: this.defenseMotion,
      decals: this.impactFeedback.length ? this.sim.decals.filter(d => !this.impactFeedback.some(e => e.type === 'enemy_dead' && e.stain === d)) : this.sim.decals,
      enemies: this.footing.enemies(this.treeline.enemies(this.logReactions.enemies(this.sim.enemies, time), time, calmMotion()), time, door => this.sim.barricades[door].hp <= 0),
      brushPassage: this.brushPassage,
      rig: this.sim.installedRig,
      ...(this.sim.rattleSector
        ? { rattle: { sector: this.sim.rattleSector, struckAt: this.rattleSettled ? null : this.sim.rattleAt, height: this.sim.rattleHeight, fate: this.sim.rattleFate } }
        // Off a hedge, the tins are on their stake by the wagon, as every night.
        : { tinStake: { struckAt: null } }),
      fallen: this.footing.bodies(this.logReactions.bodies(this.fallen, time), time),
      crossings: this.footing.bodies(this.crossings.map(crossing => crossingPose(crossing, calmMotion())), time),
      particles: main ? this.particles : this.particles.filter((particle) => particle.kind !== 'text'),
      lanes: this.ending ? [] : this.sim.telegraphedLanes(),
      focusSector: sector,
      hoverCell: previewCell ? { x: previewCell.x, y: previewCell.y } : null,
      hoverRadius: hovered ? DEVICES[hovered.type].radius : 0,
      ...(showBarrier && { hoverBarrier: inspected.facing }),
    };
  }

  /** Everything that gives light on the lot, as seen from one side of the house. */
  private lights(rot: Rot): Light[] {
    const lantern = this.barnMoth.lantern(this.sim.time + (this.ending?.t ?? 0), calmMotion());
    const lights: Light[] = [
      // What spills out of the house on every side, then its windows and its lantern.
      { gx: (HOUSE.x0 + HOUSE.x1 + 1) / 2, gy: (HOUSE.y0 + HOUSE.y1 + 1) / 2, radius: 4.4, color: 'rgba(255,214,150,0.5)', lift: 40 },
      ...houseLights(rot, this.sim.barricades, this.sim.houseHp / HOUSE_MAX_HP, lantern),
    ];
    const shot = this.sim.lastHouseShot;
    if (shot && this.sim.awayFromDesk) {
      lights.push(...indoorShotLights(rot, shot.sector, this.sim.time - shot.at, calmMotion()));
    }
    const ride = this.sim.mopedRide;
    if (ride && ride.blastAt !== null) {
      const age = this.sim.time + (this.ending?.t ?? 0) - ride.blastAt;
      const intensity = mopedBlastLight(age, calmMotion());
      if (intensity > 0) lights.push({
        gx: ride.impact.x, gy: ride.impact.y, lift: 20, radius: MOPED_BLAST_RADIUS * 1.3,
        color: 'rgba(255,208,128,0.95)', intensity,
      });
    }
    // A lamp over each door: the doorsteps are where the night is decided.
    for (const sector of SECTOR_IDS) lights.push({ gx: THRESHOLDS[sector].gx, gy: THRESHOLDS[sector].gy, radius: 2.6, color: 'rgba(255,196,120,0.72)', lift: 10, flicker: 0.35 });
    // The neighbour's lamp from across the street, on the doorstep it watches until dawn.
    const lamp = this.sim.lampDoor;
    if (lamp) lights.push({ gx: ENTRIES[lamp].x + 0.5, gy: ENTRIES[lamp].y + 0.5, radius: LAST_WATCH.lamp.radius, color: 'rgba(255,238,176,0.9)', lift: 10 });
    addTrapLights(this.sim, lights);
    return lights;
  }

  private renderMini(sector: SectorId): void {
    const canvas = this.minis.get(sector);
    if (!canvas) return;
    const mctx = canvas.getContext('2d');
    if (!mctx) return;
    const ratio = canvas.width / MINI.w;
    this.miniAt.set(sector, this.time);
    mctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const rect = { x: 0, y: 0, w: MINI.w, h: MINI_FEED_H };
    this.drawCameraFeed(mctx, sector, this.viewFor(sector, rect, (MAIN_ZOOM * MINI.w) / MAIN.w));
  }

  /** Sample the camera at the instant of loss, independently of the monitor showing it. */
  private captureLostPicture(sector: SectorId): HTMLCanvasElement | undefined {
    if (calmMotion()) return undefined;
    const picture = document.createElement('canvas');
    picture.width = 448;
    picture.height = Math.round(picture.width * MAIN.h / MAIN.w);
    const ctx = picture.getContext('2d');
    if (!ctx) return undefined;
    const view = this.viewFor(sector, { x: 0, y: 0, w: picture.width, h: picture.height }, MAIN_ZOOM * picture.width / MAIN.w);
    this.drawLiveCamera(ctx, sector, view, this.frame(sector, false));
    return picture;
  }

  private drawCameraFeed(mctx: CanvasRenderingContext2D, sector: SectorId, view: View, preview?: WorldFrame): void {
    if (this.isDark(sector)) {
      drawNoSignal(mctx, view, cameraSignalTime(sector, this.time), S().night.noSignal, 17, this.time - this.lostAt, this.lostPicture);
      return;
    }
    const frame = preview ?? this.frame(sector, false);
    this.drawLiveCamera(mctx, sector, view, frame);
  }

  private drawLiveCamera(mctx: CanvasRenderingContext2D, sector: SectorId, view: View, frame: WorldFrame): void {
    const drawn = drawWorld(mctx, view, frame);
    applyNight(mctx, view, this.lights(view.rot), frame.time, sunlight(frame.sunriseAge), this.sim.night, this.sim.progress());
    drawAfterimage(mctx, view, this.monitor.on(sector));
    applyCctv(mctx, view, cameraSignalTime(sector, frame.time), 1);
    if (this.siren === sector) drawSirenApproach(mctx, view, sector, this.sim.time - this.sirenAt);
    drawPlantedBolts(mctx, view, drawn);
  }

  /**
   * Tape records the camera itself, on its own clock: the desk's retune and aim zoom are not on it. A thumbnail is the
   * same camera in the same frame, so the exposure of one that is on the desk is painted there and copied.
   */
  private recordTape(): boolean {
    if (this.held || this.sim.night >= LAST_NIGHT) return false;
    const highlight = this.sim.firstHouseDefense ?? this.sim.currentHighlight;
    const device = highlight && 'deviceId' in highlight ? this.sim.device(highlight.deviceId) : null;
    const sector = highlight && 'sector' in highlight ? highlight.sector : device ? sectorOf(device.x, device.y) : undefined;
    const time = this.sim.time;
    return this.recorder.record(time, highlight, sector, this.sim.awayFromDesk, (id, into, x, y) => {
      const mini = id !== this.cam && highlight?.kind !== 'defense' && !this.ending && !this.isDark(id) && this.minis.get(id);
      if (mini) {
        this.renderMini(id);
        into.drawImage(mini, 0, 0, mini.width, MINI_FEED_H * mini.width / MINI.w, x, y, TAPE.width, TAPE.height);
        return;
      }
      const rect = { x: 0, y: 0, w: TAPE.width, h: TAPE.height };
      const zoom = MAIN_ZOOM * TAPE.width / MAIN.w;
      const view = highlight?.kind === 'defense'
        ? defenseTapeView(id, time - highlight.started, zoom, calmMotion())
        : this.viewFor(id, rect, zoom);
      into.save();
      into.translate(x, y);
      into.beginPath();
      into.rect(0, 0, TAPE.width, TAPE.height);
      into.clip();
      if (this.isDark(id)) {
        drawNoSignal(into, view, cameraSignalTime(id, time), S().night.noSignal, 17, time - this.lostSimAt, this.lostPicture);
      } else {
        // Use the time written into this tape frame, including on the last tick before daylight.
        this.drawLiveCamera(into, id, view, { ...this.frame(id, false), time });
      }
      into.restore();
    });
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#0d0b09';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    // An opaque page owns the screen once it has come. When the yard is live behind it, the cameras
    // still record it for the morning replay; nobody sees the desk.
    if (this.epic.covers) {
      if (!this.epic.holdsDesk) this.recordTape();
      return;
    }
    if (this.beat?.hasShot) {
      this.beat.drawFeed(ctx, { x: 0, y: 0, w: STAGE_W, h: STAGE_H });
      return;
    }

    // Main feed: held on a neighbour's camera while his arrival is read, live otherwise.
    if (this.beat?.hasFeed) this.beat.drawFeed(ctx, MAIN);
    else if (this.isDark(this.cam)) {
      this.revealedProps.clear();
      drawNoSignal(ctx, MAIN, cameraSignalTime(this.cam, this.time), S().night.noSignal, 34,
        this.time - this.lostAt, this.lostPicture, this.time - this.retuneAt);
    } else {
      const view = this.mainView;
      const frame = this.frame(this.cam, true);
      const drawn = drawWorld(ctx, view, frame, this.revealedProps);
      applyNight(ctx, view, this.lights(view.rot), frame.time, sunlight(frame.sunriseAge), this.sim.night, this.sim.progress());
      drawAfterimage(ctx, view, this.monitor.on(this.cam));
      applyCctv(ctx, view, cameraSignalTime(this.cam, frame.time), 0.85);
      if (this.siren === this.cam) drawSirenApproach(ctx, view, this.cam, this.sim.time - this.sirenAt);
      drawPlantedBolts(ctx, view, drawn);
      this.crossbow.drawFeed(ctx, view, drawn, frame.houseHpRatio);
      if (this.epic.mopedSector === this.cam && !this.crossbow.choosing && !this.deskLeft && !this.ending) {
        drawMopedTarget(ctx, view, this.cam, this.epic.mopedGroup);
        drawMopedMarks(ctx, view, drawn, this.epic.mopedMarks, this.epic.mopedGroup);
      }
      drawSignalKnock(ctx, view, this.time - this.signalKnockAt);
      drawRetune(ctx, view, this.time - this.retuneAt);
    }

    if (this.flash > 0 && !this.beat?.hasFeed) {
      ctx.save();
      ctx.translate(MAIN.x + MAIN.w / 2, MAIN.y + MAIN.h / 2);
      ctx.scale(MAIN.w / 2, MAIN.h / 2);
      const edges = ctx.createRadialGradient(0, 0, 0.45, 0, 0, 1.38);
      edges.addColorStop(0, 'rgba(204,57,37,0)');
      edges.addColorStop(1, `rgba(220,58,40,${Math.min(0.64, this.flash * 1.5)})`);
      ctx.fillStyle = edges;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    if (this.ending && this.sunriseAge === undefined) {
      const t = Math.min(1, this.ending.t / END_HOLD_SECONDS);
      ctx.fillStyle = this.ending.survived ? `rgba(255, 190, 110, ${t * 0.5})` : `rgba(10, 0, 0, ${t * 0.8})`;
      ctx.fillRect(MAIN.x, MAIN.y, MAIN.w, MAIN.h);
    }

    // Stagger the small monitor exposures so high refresh displays do not speed their redraw cadence.
    const taped = this.recordTape();
    const others = this.otherSectors();
    const due = !this.held && this.time >= this.nextMini;
    const late = this.time - 1 / MINI_EXPOSURES_PER_SECOND;
    // A thumbnail gives way once to a camera of the tape: a frame draws one picture beside the main one.
    if (due && taped && !this.miniWaits && !others.some(sector => this.miniAt.get(sector) === this.time)) this.miniWaits = true;
    else if (due) {
      this.miniWaits = false;
      this.nextMini = Math.max(this.nextMini, late) + 1 / (MINI_EXPOSURES_PER_SECOND * this.app.sideRate);
      // The one seen longest ago, unless this frame has already painted one for the tape.
      const age = (sector: SectorId) => this.time - (this.miniAt.get(sector) ?? -Infinity);
      const refresh = [...others].sort((a, b) => age(b) - age(a))[0];
      if (refresh && !others.some(sector => age(sector) === 0)) this.renderMini(refresh);
    }
    others.forEach((sector, slot) => {
      const canvas = this.minis.get(sector);
      if (!canvas) return;
      const ratio = canvas.width / MINI.w;
      ctx.drawImage(canvas, 0, (MINI_FEED_H - MINI.h) * ratio / 2, canvas.width, MINI.h * ratio,
        MINI.x, MINI.ys[slot] as number, MINI.w, MINI.h);
    });

    if (this.debug) this.drawDebug(ctx);
  }

  /** Development view (F3): phase, wave, balances, per-sector counts, trap states. */
  private drawDebug(ctx: CanvasRenderingContext2D): void {
    const sim = this.sim;
    const lines = [
      `phase=night  night=${sim.night}  t=${sim.time.toFixed(1)}s  dawn@${Number.isFinite(sim.dawnAt) ? `${sim.dawnAt.toFixed(0)}s` : '?'}  outcome=${sim.outcome}`,
      `wave=${sim.waveIndex}/${sim.waveCount}  pending=${sim.remainingSpawns()}  next=${sim.secondsToNextSpawn()?.toFixed(1) ?? '-'}s`,
      `energy=${sim.energy.toFixed(0)}  house=${sim.houseHp.toFixed(0)}  cam=${this.cam}`,
      `inventory=${JSON.stringify(this.state.inventory)}`,
      ...SECTOR_IDS.map((sector) => {
        const threat = sim.threat(sector);
        return `${sector.padEnd(8)} enemies=${threat.count} atDoor=${threat.atDoor} door=${sim.barricades[sector].hp.toFixed(0)} boss=${threat.boss ?? '-'}`;
      }),
      `traps: ${sim.devices
        .filter((d) => d.state !== 'passive')
        .map((d) => `${d.type}#${d.id}:${d.state}${d.timer > 0 ? `(${d.timer.toFixed(1)})` : ''}`)
        .join(' ')}`,
    ];
    ctx.font = '12px Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(MAIN.x + 8, MAIN.y + 44, 720, lines.length * 15 + 10);
    ctx.fillStyle = '#9fe8c8';
    lines.forEach((line, i) => ctx.fillText(line.slice(0, 118), MAIN.x + 14, MAIN.y + 60 + i * 15));
  }
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function coachSeen(): boolean {
  try {
    return localStorage.getItem(COACH_KEY) === '1';
  } catch {
    return false;
  }
}
