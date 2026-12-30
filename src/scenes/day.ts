import { smoothstep } from '../render/noise';
import { YARD_OVERVIEW, yardFringe } from '../render/yard-depth';
import { deskButton } from './band-memories';
import { duskChoices, expectedSectors } from '../core/dusk';
import { callCamper, camperAtGate, pendingIncident, yardMoment } from '../core/day-rhythm';
import { confirmConvoy } from './day-choices';
import { inspectSign, signInYard, type YardSign } from '../core/day-signs';
import { signWords } from './day-signs';
import { SIGN_AT, signSeen, type GroundSign } from '../render/yard-visits';
import { AT_GATE, BY_WAGON, GateVisitor } from '../render/gate-visitor';
import { openDusk } from './dusk';
import { drawYardPicture, yardSetting } from '../render/yard-picture';
import { watchPoint } from '../render/watch';
import type { TraceMark } from '../core/night-tracks';
import { approachReport, trailCaption, trailTarget } from './approach-report';
import { watchButton } from './watch';
import { yardCamera } from './yard-camera';
import { drillButton, DrillPanel } from './yard-drill';
import type { MapDraft } from './map';
import { ClearDriveway } from './clear-driveway';
import { repairPlan, repairSites, type RepairKey, type RepairSite } from '../core/repairs';
import { repairView } from '../render/repairs';
import { openRepairs, repairName } from './repairs';
import { unlockedRepairs } from '../core/return-report';
import { deviceCoverage, deviceRecord, openDeviceSurvey } from './device-survey';
import { aimCell, AIM_HOLD_MS, drawAim } from '../render/yard-aim';
import { YardLoupe } from './yard-loupe';
import { incidentTitle, weekButton } from './week';
import { grillVisit, migrationClue } from './migration';
import { MIGRATION_NIGHT } from '../core/data/waves';
import { rememberDaybreak } from './day-retry';
import { notebookButton } from './field-notebook';
// Daytime at the refuge: the lot seen from above, the build menu, the doors, and the two ways
// out of the day — the car, or waiting for night.

import dismantleIcon from '../assets/yard-dismantle.png';
import reinforceIcon from '../assets/yard-reinforce.png';
import repairIcon from '../assets/yard-repair.png';
import { refugeThings } from './epic-day';
import { epicFlag, markEpic, wreckSector } from '../core/epics';
import { mopedResult } from './moped-result';
import { hitsMopedWreck } from '../render/moped-wreck';
import { hitsKindling, KINDLING_AT } from '../render/baker-kindling';
import { bakerMorning } from './baker-morning';
import { pinnedInvoice } from '../core/mechanic-invoice';
import { hitsInvoice, invoiceNail } from '../render/pinned-invoice';
import { invoiceDetail } from './mechanic-invoice';
import { blowChiefWhistle, chiefFall, hedgeAnswers, whistleInGrass } from '../core/chief-whistle';
import { hoovesTonight } from '../core/crossing';
import { hitsWhistle } from '../render/fallen-whistle';
import { prepareWhistlePaintings, WhistleDawn } from './chief-whistle';
import { chiefReport } from '../core/chief-report';
import { chiefReportDetail } from './seal-rack';
import { BARRICADE, DEVICES, HOUSE_MAX_HP, HOUSE_REPAIR, facingsOf, isTrap, turned } from '../core/data/devices';
import { wagonPlan, type WagonPlan } from '../core/driveway';
import { coverAfterDeparture } from '../core/clear-driveway';
import { drivewayNote, exitLabel, impactCount, impactNames, lostTrapWarning } from './driveway';
import { drawDrivewayImpacts } from '../render/car-departure';
import { BOSS } from '../core/data/enemies';
import { DAY_HOURS, LOCATIONS } from '../core/data/locations';
import { ORCHARD, failingCamera, failingCameraKnown, hasLeftArm, noteFailingCamera } from '../core/orchard';
import { hasDetector } from '../core/dead-channel';
import { SHED, SHED_RESERVE, briefingFor, shedInYard, shedVisit, type Briefing } from '../core/shed';
import { allyFor, guestOf, lookoutFor } from '../core/radio';
import { pokeTins, RATTLE, RATTLE_COST, RATTLE_HOURS, tinsBack, tinsCall, tinsOnStake, wireForNight, wireOffered } from '../core/rattle';
import { hitsTinStake, rattlePoint, tinStakeRect } from '../render/rattle';
import { LAST_NIGHT, sirenPackFor } from '../core/data/waves';
import { sirenForNight } from '../core/siren';
import { soundNoonTest } from './siren-box';
import { drawSirenApproach } from '../render/siren-approach';
import { availableDaylight, weekdayOf } from '../core/calendar';
import { bossOfNight, clockLabel, isUnlocked, roundTripHours, startNight } from '../core/game';
import { GRID_H, GRID_W, HOUSE_CENTER, PARKED_CAR, idx, inGrid, isBuildable, sectorOf, type Prop } from '../core/map';
import { approachFrom, coversRoute, routeCoverage, yardForecast, type Trail, type YardForecast } from '../core/yard-forecast';
import { TH, TW, type Point } from '../render/projection';
import type { Cell, Cost, DeviceInstance, DeviceTypeId, Facing, GameState, Result, SectorId } from '../core/types';
import { DEVICE_TYPE_IDS, RESOURCE_IDS, SECTOR_IDS, ok } from '../core/types';
import {
  affordableCount,
  barricadeMaxHp,
  brokenDevices,
  build,
  daylightRefund,
  deviceAt,
  dismantle,
  isFresh,
  missingFor,
  refundOf,
  reinforceBarricade,
  repairAll,
  repairBarricade,
  repairCostOf,
  repairDevice,
  repairHouse,
  tallyOf,
  type YardError,
  turnDevice,
  wasSilent,
} from '../core/yard';
import { STAGE_H, STAGE_W, type App, type Pinch, type Pointer, type Scene } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio, type Sfx } from '../engine/audio';
import { bringBack, el, putAway } from '../engine/dom';
import { dayInput, dayKey, buildKeys, buildLabel, buildRow } from '../engine/bindings';
import { S, decimalLabel, daylightLabel, durationLabel, fmt, healthLabel, line } from '../engine/i18n';
import { ledByKeys, onPointed, pointedAt, reached } from '../engine/pointing';
import { hush, readingSeconds, say, sayAny, sayOnce } from '../engine/voice';
import { unasked } from '../engine/unasked';
import { depthOf } from '../render/projection';
import { dayArt } from '../render/art-sets';
import { prepareYard } from '../render/prepare';
import { applyDaylight, barricadeDepth, cameraView, dayDeviceVisual, doorSill, drawWorld, hitsHouse, houseLights, inView, pickDevice, pickDoor, pickProp, prepareWorld, project, unproject, yardItemVisible, type Ghost, type Particle, type Rot, type SceneryAction, type View, type WorldFrame } from '../render/world';
import { WELL_CLINK_AT } from '../render/well-water';
import { mailboxPaper, parcelPoint, warmParcel } from '../render/mailbox-paper';
import { mailboxPapers, slipDried, type MailboxPaper } from '../core/mailbox';
import { canSignSlip, SIGN_SLIP_HOURS, signSlip, slipBackRead, slipSigned, turnSlip } from '../core/registered-letter';
import { carriesWifeNote } from '../core/shed';
import { discover, noteWhenOpened } from './scene-evidence';
import { pickUp } from './held-thing';
import { openWireScene, type WireYard } from './wire-scene';
import { atDoor, atHedge, layThings, lyingPaper, lyingThing, onGround, onHouse, spokenThere, type Lying } from './yard-things';
import { breadBagNote, fitPaper, putPaperDown, quoted, slipPaper } from './hand-paper';
import { leaveScene } from './lived-scene';
import { houseRoomNear, layHouseRooms } from './house-room';
import { deviceArt } from '../render/defenses';
import { GLIDE_SECONDS, SideChange, ViewGlide } from '../render/view-glide';
import { yardRouteChange, type YardRouteChange } from '../render/yard-route-change';
import { BUILD_CONTACT, BUILD_SEAT, BUILD_SETTLED, DISMANTLE_SECONDS, workDone, WORK_CONTACT, WORK_SECONDS, type DeviceWork, type DoorWork, type RepairWork } from '../render/yard-work';
import { FROG_LANDS_AT, FROG_SPLASH_AT, ROBIN_SETTLED_AT, SquirrelMotion } from '../render/homestead-life';
import { calmMotion } from '../render/lighting';
import { openingSmoke } from '../render/opening-smoke';
import { VISIBLE_DOORS } from '../render/house';
import { focusYardThing, renderYardDesk } from './yard-desk';
import { desktopClock, desktopHome, desktopPrice, desktopView, desktopYard, positionYardQuote, type Corner } from './yard-desktop';
import { FencePlan } from '../core/fence-plan';
import { YardHistory, type Work, type Direction } from '../core/yard-history';
import { workControls, workLabel } from './yard-history';
import { daylightMeter, costLine, describeCost, inventoryBar, periodChip, showStockChanges } from './common';
import { shellsOf } from '../core/shells';
import { goChapter, goEscape, goMap, goNightfall, goTitle } from './flow';
import { canLeave } from '../core/escape';


function yardActionIcon(src: string): HTMLImageElement {
  const icon = el('img', { class: 'yard-action-icon' });
  icon.src = src;
  icon.alt = '';
  icon.draggable = false;
  return icon;
}

function doorActionButton(icon: string, label: string, title: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', { class: 'btn icon-btn', title, onClick }, [yardActionIcon(icon), el('span', { class: 'door-price', text: title })]);
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-description', title);
  return button;
}

interface Construction {
  readonly at: Cell;
  readonly height: number;
  readonly type: DeviceTypeId;
  age: number;
}

function gridCell({ gx, gy }: { gx: number; gy: number }): Cell | null {
  const x = Math.floor(gx), y = Math.floor(gy);
  return inGrid(x, y) ? { x, y } : null;
}

function buildBill(start: GameState, end: GameState) {
  return {
    count: end.yard.devices.length - start.yard.devices.length,
    cost: Object.fromEntries(RESOURCE_IDS.map(id => [id, start.inventory[id] - end.inventory[id]])),
    hours: start.hoursLeft - end.hoursLeft,
  };
}

/** A covered sample breaks the line. */
function fenceStroke(from: Cell, to: Cell, start: Point, end: Point, canvas: HTMLCanvasElement): (Cell | null)[] {
  const dx = to.x - from.x, dy = to.y - from.y;
  const count = Math.max(Math.abs(dx), Math.abs(dy));
  const rect = count > 1 ? canvas.getBoundingClientRect() : null;
  const cells: (Cell | null)[] = [];
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    // The endpoint already passed the pointer hit test. A fast swipe may skip a panel in between.
    if (rect && i < count) {
      const x = rect.left + (start.x + (end.x - start.x) * t) * rect.width / STAGE_W;
      const y = rect.top + (start.y + (end.y - start.y) * t) * rect.height / STAGE_H;
      if (document.elementFromPoint(x, y) !== canvas) {
        cells.push(null);
        continue;
      }
    }
    cells.push({ x: Math.round(from.x + dx * t), y: Math.round(from.y + dy * t) });
  }
  return cells;
}

/** Choose the closest of the four fence axes in grid space, independently of camera rotation. */
function fenceFacing(dx: number, dy: number): Facing {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.min(ax, ay) > Math.max(ax, ay) * Math.tan(Math.PI / 8)) return dx * dy > 0 ? 3 : 2;
  return ax > ay ? 0 : 1;
}

type Mode = { readonly kind: 'idle' } | { readonly kind: 'build'; readonly type: DeviceTypeId } | { readonly kind: 'dismantle' };

// Keep one continuous painting under the drawers. Opening one never pans the house.
const RECT = { x: 12, y: 56, w: STAGE_W - 24, h: 652 } as const;
const FULL_YARD = { x: 0, y: 0, w: STAGE_W, h: STAGE_H } as const;
const DESKTOP_OVERVIEW = .78;
/** Corner radius of the yard's frame; `.yard-frame` in the stylesheet has the same. */
const FRAME_RADIUS = 8;
/**
 * The part of the yard's window where something lying in it can be pressed, relative to the window: clear of the
 * view's buttons, the doors and the Tonight card on the right, and of the note at the bottom left.
 */
const SIDEBAR_X = STAGE_W - 20 - 280;
const BUILD_EDGE = 292;
const YARD_CLEAR = { left: BUILD_EDGE - RECT.x + 4, top: 8, right: SIDEBAR_X - RECT.x - 4, bottom: 580 } as const;
/** Half a thing lying in the yard, and how far from it its light begins to answer the pointer, in pixels of the stage. */
const THING_HALF = 17, THING_REACH = 110;
/** Whether what points can come near without pressing: a mouse can, a finger cannot. */
const HOVERS = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(hover: hover)') : null;
const MIN_ZOOM = 0.62;
const MAX_ZOOM = 1.5;

/** The view can be centred anywhere on the lot but its outermost cells: past them there is only wood to look at. */
const PAN_INSET = 2;
const panLimit = (value: number, size: number): number => Math.min(size - PAN_INSET, Math.max(PAN_INSET, value));

export function yardErrorText(error: YardError): string {
  const s = S();
  switch (error.code) {
    case 'cannot_afford':
      return fmt(s.err.cannot_afford, { list: describeCost(error.missing) });
    case 'no_time':
      return fmt(s.err.no_time, { duration: durationLabel(error.needed) });
    case 'not_buildable':
      return s.err.not_buildable;
    case 'occupied':
      return s.err.occupied;
    case 'seals_routes':
      return fmt(s.err.seals_routes, { sectors: error.sectors.map((id) => s.sector[id]).join(', ') });
    case 'nothing_to_repair':
      return s.err.nothing_to_repair;
    case 'nothing_to_undo':
      return s.err.nothing_to_undo;
    case 'already_reinforced':
      return s.err.already_reinforced;
    case 'not_broken':
      return s.err.not_broken;
    default:
      return s.err.generic;
  }
}

type YardTrace = TraceMark & { readonly previousAttempt?: boolean };

export interface DayOptions {
  /** An inspection still open when the player starts the day. Not part of the save. */
  readonly footprints?: YardTrace;
  readonly morningDevice?: number;
  readonly morningView?: Pick<View, 'rot' | 'zoom' | 'cx' | 'cy'>;
  readonly inspectDriveway?: MapDraft;
  readonly surveyOnArrival?: boolean;
  readonly dawnRepairs?: readonly RepairKey[];
  readonly reveal?: boolean;
  readonly beforeUnload?: GameState;
  readonly fromOrchard?: boolean;
  readonly deliveredMoped?: boolean;
}

export class DayScene implements Scene {
  private rot: Rot = 0;
  private desktop = desktopYard?.matches ?? false;
  private get rect() { return this.desktop ? FULL_YARD : RECT; }
  private zoom = this.desktop ? DESKTOP_OVERVIEW : YARD_OVERVIEW;

  private readonly changeDesk = () => {
    this.endPress();
    this.desktop = desktopYard?.matches ?? false;
    this.still = null;
    this.workOpen = this.doorsOpen = this.tonightOpen = false;
    this.routesOverride = undefined;
    this.clearTrail();
    this.refresh();
  };
  private cx = GRID_W / 2;
  private cy = GRID_H / 2;
  private mode: Mode = { kind: 'idle' };
  /** Which way the piece in hand is turned. */
  private facing: Facing = 0;
  private wheelTravel = 0;
  private lastWheel = 0;
  private hover: Cell | null = null;
  private hoverDevice: DeviceInstance | null = null;
  private hoverDoor: SectorId | null = null;
  private hoverWreck = false;
  private hoverKindling = false;
  private hoverInvoice = false;
  private hoverMail = false;
  private hoverWhistle = false;
  private panelDoor: SectorId | null = null;
  private previewHp: number | undefined;
  private reinforcementPreview: SectorId | null = null;
  private repairPreview: { readonly after: GameState; readonly devices: ReadonlyMap<number, DeviceInstance>; readonly bill: Cost; readonly elapsed: number; readonly left: number } | null = null;
  /** The one on screen: those before it can still send their last events. */
  private repairAllButton: HTMLButtonElement | null = null;
  private aimingRepair = false;
  private repairReady = false;
  private readonly reinforceButtons = new Map<SectorId, HTMLButtonElement>();
  private workOpen = false;
  private doorsOpen = false;
  private tonightOpen = false;
  private routesOverride: boolean | undefined;
  private get showRoutes(): boolean { return !this.desktop && (!!this.trail || (this.routesOverride ?? this.mode.kind !== 'idle')); }
  private departure!: WagonPlan;
  private departureCover!: YardForecast['cover'];
  private nextDeparture!: WagonPlan;
  private impactPreview: WagonPlan['impacts'] = [];
  private inspectDriveway = false;
  private clearance: ClearDriveway | null = null;
  private inspection: ReturnType<typeof openDeviceSurvey> | null = null;
  private survey: ReturnType<typeof openRepairs> | null = null;
  private carHover = false;
  private footprints: YardTrace | null = null;
  private trail: Trail | null = null;
  private trailAt = -Infinity;
  private trailPath: ReturnType<typeof approachFrom> | null = null;
  private trailPreview: ReturnType<typeof approachFrom> | null = null;
  private sceneryAction: SceneryAction | null = null;
  private mopedAimAt = -Infinity;
  private previousMopedAim: SectorId | undefined;
  private hornAt = -Infinity;
  private frogStart = -Infinity;
  private time = 0;
  private sign: YardSign | undefined;
  private signAt = -Infinity;
  /** The same on the grass, as much as it is seen. */
  private signSeen: GroundSign | null = null;
  /** Whoever stands at the gate, or is on the way to it or back. */
  private visitor: GateVisitor | null = null;
  /** Gérard beside the wagon, the same way. */
  private mechanic: GateVisitor | null = null;
  /** What they are saying there, and for how many seconds more. */
  private spoken: { readonly node: HTMLElement; left: number } | null = null;
  private readonly heardHere = new Set<string>();
  private daylightProgress = 0;
  private readonly squirrelMotion = new SquirrelMotion();
  private reveal: number;
  private readonly particles: Particle[] = [];
  private readonly workHistory = new YardHistory();
  private readonly construction = new Map<number, Construction>();
  /** One pair of boots, even when a whole row or a repair list goes through. */
  private workingAt: RepairKey | undefined;
  private dismantling: { readonly device: DeviceInstance; readonly lift: number; age: number }[] = [];
  private readonly deviceWork = new Map<number, DeviceWork>();
  private readonly doorWork = new Map<SectorId, DoorWork>();
  private houseWork: RepairWork | undefined;
  private repairSounds: { readonly sound: Sfx; readonly at: number }[] = [];
  private placed: { note: ReturnType<typeof drivewayNote>; yard: GameState['yard']; at: Cell; row: readonly Cell[]; count: number; cost: Cost; hours: number } | null = null;
  /** Side of the pointer kept by the quote along a row of palisades. */
  private quoteAt: Corner | null = null;
  private drag: {
    started: number;
    shift: boolean;
    touch: boolean;
    deviceId: number | undefined;
    door: SectorId | null;
    loupe?: YardLoupe;
    x: number;
    y: number;
    moved: boolean;
    pan: boolean;
    slop: number;
    button: number;
    /** Keep the focused repair forecast through the canvas press that blurs its button. */
    repairs: ReadonlyMap<number, DeviceInstance> | undefined;
    mail: boolean;
    plan?: FencePlan;
    strokeCell: Cell | null;
  } | null = null;

  private root!: HTMLElement;
  private info!: HTMLElement;
  private buildWheel: HTMLElement | null = null;
  private deliverySlip: HTMLDialogElement | null = null;
  /** Which face of the slip lies up while it is open, and what is written with its back: the gesture just made, Hugo's thought at a first reading. */
  private slipFace: { side: 'front' | 'back'; signed: boolean; thought: boolean } = { side: 'front', signed: false, thought: false };
  /** The baker's wife's note, lying at the mailbox for as long as it waits in it (day 4, unread at dawn). */
  private wifeNote: HTMLDetailsElement | null = null;
  private mailboxButton: HTMLButtonElement | null = null;
  private houseRooms: HTMLButtonElement[] = [];
  /** The room of the house the pointer is on, by the painting of the house itself. */
  private hoverHouse: HTMLButtonElement | null = null;
  /** The room whose button on the roof has the pointer or the focus. */
  private overRoom: HTMLButtonElement | null = null;
  /** What lies in the yard and has the pointer or the focus: its name, what is said of it, how it is taken. */
  /** The painted things of the yard that answer the pointer this frame (render/world.ts `thingGlow`). */
  private thingGlow: Readonly<Record<string, number>> = {};
  private overThing: { readonly node: HTMLElement; readonly name: string; readonly said: string; readonly how: string } | null = null;
  private closeGuide: (() => void) | null = null;
  private drill: DrillPanel | null = null;
  private readonly practiceReveal = new Set<Prop>();
  private bakerVisit: ReturnType<typeof bakerMorning> | null = null;
  private invoice: ReturnType<typeof invoiceDetail> | null = null;
  private whistle: WhistleDawn | null = null;
  private sealReport: ReturnType<typeof chiefReportDetail> | null = null;
  /** What lies in the yard, each at its place (scenes/yard-things.ts): laid out again at every frame, as the view moves. */
  private things: Lying[] = [];
  private thingsLayer: HTMLElement | null = null;
  /** The failing camera's screen on the Tonight card, while there is one. */
  private cameraScreen: HTMLDetailsElement | null = null;
  private cameraPreview: ReturnType<typeof yardCamera> | null = null;
  /** What has been looked at since this morning: its pin stays hollow when the yard is drawn again. */
  private readonly lookedAt = new Set<string>();
  /** The yard has changed under a sheet held up to the screen: it is drawn again once the sheet is put back. */
  private redrawWaits = false;
  /** The tins by the wagon (core/rattle.ts): the control laid over them, when a hand last set them going, when they next stir by themselves. */
  private tinsButton: HTMLButtonElement | null = null;
  private hoverTins = false;
  private hoverCar = false;
  private tinsStruckAt: number | null = null;
  private nextTinsCall: number = RATTLE.callEvery / 4;
  private cancelNight: (() => void) | null = null;
  private refundTag!: HTMLElement;
  private previousStock: GameState | undefined;
  private readonly delivery?: { stock: GameState['inventory']; site: RepairSite };
  private inspectedCard: DeviceTypeId | null = null;
  private previewCost!: () => void;
  private readonly buildIcons = new Map<DeviceTypeId, HTMLImageElement>();
  private committed!: YardForecast;
  private preview!: YardForecast;
  private change: YardRouteChange | undefined;
  private readonly counters = new Map<SectorId, HTMLElement>();
  private infoAbove = false;
  private ghostCache: { key: string; state: GameState; ghost: Ghost; problem: YardError | null; after: GameState | null } | null = null;
  /** The picture, on its way to where the yard has just been asked for (render/view-glide.ts). */
  private glide: ViewGlide | null = null;
  private sideChange: SideChange | null = null;
  /** Where the yard was last drawn from; null until it has been. */
  private drawnFrom: View | null = null;
  /** The yard under a window that hides it: its last picture, there while the window comes and goes and not drawn again. */
  private still: HTMLCanvasElement | null = null;

  constructor(
    private readonly app: App,
    private readonly options: DayOptions = {},
  ) {
    this.previousStock = options.beforeUnload;
    if (options.beforeUnload && app.state) {
      const site = unlockedRepairs(options.beforeUnload, app.state)[0];
      if (site) this.delivery = { stock: app.state.inventory, site };
    }
    this.reveal = options.reveal ? 2.8 : 0;
    if (options.inspectDriveway) {
      this.inspectDriveway = true;
      // Centre the manoeuvre in the gap between the two side panels.
      this.zoom = 1.28;
      this.cx = 19;
      this.cy = 10.6;
    } else if (options.morningView) {
      // Keep the inspected spot between the build menu and the doors, on the same side of the house.
      const { rot, zoom, cx, cy } = options.morningView;
      this.footprints = options.footprints ?? null;
      this.rot = rot;
      this.zoom = zoom;
      this.moveView(project(this.view, cx, cy), { x: (BUILD_EDGE + SIDEBAR_X) / 2, y: this.rect.y + this.rect.h / 2 }, 1);
    }
  }

  async prepare(): Promise<void> {
    await Promise.all([prepareYard(dayArt(), this.bothSides), warmParcel()]);
  }

  /** The house can be turned at any time: its far side is painted with the near one. */
  private get bothSides(): [View, View] {
    return [{ ...this.view, rot: this.rot === 0 ? 1 : 0 }, this.view];
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('DayScene needs a running game');
    return this.app.state;
  }

  /** Where the yard is asked for. The pointer and the rules go by it, even while the picture is still on its way there. */
  private get view(): View {
    return { rot: this.rot, zoom: this.zoom, cx: this.cx, cy: this.cy, ...this.rect };
  }

  /** Where the yard is seen from at this instant: what is laid over the picture goes by it. */
  private get seen(): View {
    const view = this.glide?.at(this.view) ?? this.view;
    return this.sideChange?.at(view) ?? view;
  }

  /** To call when something else than a hand on the yard has just moved the view: its picture travels there. */
  private travel(seconds?: number): void {
    const from = this.drawnFrom;
    if (!from || calmMotion()) return;
    if (from.rot === this.rot) {
      this.glide = new ViewGlide(from, seconds);
      return;
    }
    const before = this.app.picture(this.rect);
    this.glide = null;
    this.sideChange = before && new SideChange(before, this.rot);
    // What is laid over the yard, names and lights, comes in with the side it belongs to.
    for (const node of [...this.things.map(thing => thing.node), ...this.houseRooms]) {
      node.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: .55 }], { duration: GLIDE_SECONDS.round * 1000 });
    }
  }

  // Pointer events handle panning, pinching and fence strokes. On mobile,
  // letting the browser fling the canvas can swallow the next toolbar tap.
  private stopFling(event: TouchEvent) {
    if (event.cancelable) event.preventDefault();
  }

  enter(): void {
    desktopYard?.addEventListener('change', this.changeDesk);
    this.app.canvas.addEventListener('touchmove', this.stopFling, { passive: false });
    this.daylightProgress = 1 - this.state.hoursLeft / DAY_HOURS;
    audio.setAmbience(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    audio.setMusic(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    if (this.app.state) {
      rememberDaybreak(this.app.state);
      // A campaign started before rewind has no morning yet. Keep the first yard we see.
      if (this.state.hoursLeft > 0 && !this.app.history(this.state).some(p => p.moment === 'morning' && p.state.day === this.state.day)) this.app.save();
    }
    // Whatever `prepare` had no time for, while the screen is still dark.
    prepareWorld(...this.bothSides);
    this.root = el('div');
    this.app.ui.append(this.root);
    // A sheet held up to the screen was put back (scenes/held-thing.ts): the yard catches up with what changed under
    // it, and her note, once read, is out of the box. `close` does not bubble: it is caught on its way down.
    this.root.addEventListener('close', event => {
      const key = (event.target as HTMLElement).closest<HTMLElement>('[data-lying]')?.dataset.lying;
      if (!key || !(this.redrawWaits || key === 'wifeNote')) return;
      queueMicrotask(() => {
        this.refresh();
        const back = key !== 'camera' ? this.markOf(key)
          : this.desktop && !this.doorsOpen ? this.markOf('tins') ?? this.root.querySelector<HTMLButtonElement>('.yard-home')
          : this.cameraScreen?.querySelector('summary');
        (back ?? this.mailboxButton ?? this.root.querySelector<HTMLButtonElement>('.topbar button'))?.focus({ preventScroll: true });
      });
    }, true);
    // Record the untouched morning above, even when starting work from the report.
    if (!this.options.dawnRepairs || !this.finishRepairs(this.options.dawnRepairs)) this.refresh();
    const { surveyOnArrival, morningDevice } = this.options;
    if (surveyOnArrival) this.reviewRepairs();
    else if (morningDevice !== undefined && this.state.yard.devices.some(d => d.id === morningDevice))
      this.openInspection(morningDevice);
    void audio.prepareSample('vo_car_placement');
    // The idea the tins give is one touch away once the orchard screen was seen to jump (core/rattle.ts).
    if (tinsCall(this.state)) void audio.prepareSample('vo_rattle_idea');
    if (whistleInGrass(this.state)) {
      prepareWhistlePaintings();
      void audio.prepareSample('chief_dawn_whistle');
    }
    if (this.options.deliveredMoped) {
      this.app.toast(S().encounter.arrival.mopedDelivered, 'good');
      // When the moped is in the small-screen list, bring it into reach on
      // delivery only. Leave its direction and the player's focus alone.
      const moped = this.markOf('moped');
      const list = moped?.closest<HTMLElement>('.yard-scroll');
      if (moped && list?.clientHeight) {
        moped.classList.add('just-delivered');
        list.scrollTop += moped.getBoundingClientRect().top - list.getBoundingClientRect().top - 5;
      }
    }
  }

  exit(): void {
    desktopYard?.removeEventListener('change', this.changeDesk);
    this.endPress();
    this.app.canvas.removeEventListener('touchmove', this.stopFling);
    hush();
    this.whistle?.pause();
    this.cancelNight?.();
    this.inspection?.dispose();
    this.survey?.dispose();
    this.clearance?.dispose();
    this.clearance = null;
    this.drill?.dispose();
    this.drill = null;
    delete this.app.canvas.dataset.yardCursor;
  }

  onBlur(): void { this.closeBuildWheel(); this.whistle?.pause(); this.drill?.pause(); this.clearance?.pause(); }

  private openInspection(id?: number, remove = false): void {
    if (this.inspection || !this.state.yard.devices.length) return;
    this.endPress();
    this.closeBuildWheel();
    const fromPanel = document.activeElement?.classList.contains('device-inspect-open');
    this.inspection = openDeviceSurvey(this.state, id, yardErrorText, {
      decided: ({ work, state }) => {
        // The yard lives again from the press on, under the sheet.
        this.inspection = null;
        this.hoverDevice = null;
        this.placed = null;
        this.mode = { kind: 'idle' };
        this.inspectDriveway = false;
        const text = work.kind === 'move' ? line('Défense déplacée', 'Defense moved')
          : work.kind === 'dismantle' ? S().day.dismantled : work.kind === 'repair' ? S().day.repaired : '';
        this.apply(ok(state), text, work.kind === 'move' || work.kind === 'repair' ? 'build' : 'click', work);
      },
      gone: () => {
        this.inspection = null;
        this.app.refreshPointer();
        if (!this.app.pointer.overCanvas) this.updateHover(this.app.pointer, true);
        if (fromPanel) this.root.querySelector<HTMLButtonElement>('.device-inspect-open')?.focus({ preventScroll: true });
      },
    }, remove, this.desktop);
  }

  private reviewRepairs(initial?: RepairKey): void {
    const sites = repairSites(this.state.yard);
    if (this.survey || !sites.length) return;
    this.endPress();
    this.survey = openRepairs(this.state, sites, false, initial ?? this.arrivalRepair()?.key, {
      decided: steps => {
        this.survey = null;
        this.finishRepairs(steps);
      },
      gone: () => {
        this.survey = null;
        this.app.refreshPointer();
      },
    });
  }

  private arrivalRepair() {
    if (this.state.hoursLeft === this.options.beforeUnload?.hoursLeft && this.delivery?.stock === this.state.inventory)
      return this.delivery.site;
  }

  private openWhistle(): void {
    if (this.whistle || !whistleInGrass(this.state)) return;
    this.endPress();
    this.root.inert = true;
    this.whistle = new WhistleDawn(() => {
      const next = blowChiefWhistle(this.state);
      if (next === this.state) return false;
      this.app.state = next;
      this.app.save();
      return true;
    }, () => {
      const dawn = this.whistle;
      if (!dawn) return;
      dawn.pause();
      this.whistle = null;
      this.root.inert = false;
      this.refresh();
      // The yard is already as the whistle left it while the picture gives way to it.
      leaveScene(dawn.root, () => {
        dawn.root.remove();
        (this.markOf('whistle') ?? this.root.querySelector<HTMLButtonElement>('.topbar button'))?.focus({ preventScroll: true });
      });
    }, hedgeAnswers(this.state));
    this.whistle.open(this.app.ui);
  }

  // ───────────────────────────── HUD ─────────────────────────────

  private refreshBuildArt(): void {
    for (const [type, img] of this.buildIcons) {
      const selected = this.mode.kind === 'build' && this.mode.type === type;
      const art = deviceArt(type, selected ? this.facing : 0, type === 'fence' ? 'resting' : 'armed', this.rot);
      const url = assetUrl(art.key);
      if (url) {
        if (img.getAttribute('src') !== url) img.src = url;
      } else img.removeAttribute('src');
      img.style.transform = art.flip ? 'scaleX(-1)' : '';
    }
  }

  /** What is pressed to pick up, or go to, the thing lying in the yard under that name. */
  private markOf(key: string): HTMLElement | null {
    return this.root.querySelector<HTMLElement>(`[data-lying="${key}"] .yard-mark, [data-lying="${key}"] > summary`);
  }

  /**
   * La Factrice says beside the mailbox what she came for, and then goes. It is kept from the press on: whatever is done
   * meanwhile, her words are among the reports of the House panel for the rest of the day.
   */
  private hearCarrier(face: string | undefined): void {
    const s = S();
    this.app.state = { ...this.state, flags: { ...this.state.flags, 'monday.carrier': 1 } };
    this.app.save();
    if (this.desktop) {
      const said = s.day.crowdWarning;
      const node = spokenThere(s.neighbor.mail.name, said, face, () => this.seeOff());
      // Her words open under the press that called for them: the second one of a double click does not send her away.
      unasked(node);
      this.spoken = { node, left: readingSeconds(said) + .6 };
    } else this.tonightOpen = true;
    this.refresh();
    (this.desktop ? this.markOf('carrier') : this.root.querySelector<HTMLElement>('.tonight-toggle'))?.focus({ preventScroll: true });
  }

  /** She has been heard. Nothing waits for her to be gone. */
  private seeOff(): void {
    const spoken = this.spoken;
    if (!spoken) return;
    this.spoken = null;
    this.things = this.things.filter(thing => thing.node !== spoken.node);
    this.visitor?.leave();
    const focused = spoken.node.contains(document.activeElement);
    putAway(spoken.node);
    if (focused) this.root.querySelector<HTMLButtonElement>('.yard-home, .tonight-toggle')?.focus({ preventScroll: true });
  }

  private atGate(): boolean {
    const visitor = callCamper(this.state);
    if (visitor === this.state) return false;
    this.app.state = visitor;
    this.app.save();
    return true;
  }

  private refresh(frameTrail = false, beforeWork?: GameState): void {
    // A sheet held up to the screen is not taken out of Hugo's hands: the yard is drawn again once it is put back.
    if (this.root.querySelector('.held-sheet[open]')) {
      this.redrawWaits = true;
      return;
    }
    this.redrawWaits = false;
    if (this.previousStock && this.previousStock.hoursLeft > this.state.hoursLeft) this.atGate();
    // Day 4, the first picture after noon: the Wednesday test, a sound and a line, nothing on screen.
    soundNoonTest(this.app);
    const s = S();
    const state = this.state;
    const yard = state.yard;
    this.repairPreview = null;
    this.aimingRepair = false;
    this.trailPath = this.trail ? approachFrom(yard, this.trail) : null;
    if (frameTrail && this.trail && this.trailPath) {
      const door = this.trailPath.doors[0] ?? this.trail.sector;
      this.rot = cameraView(door, this.rect, 1).rot;
      this.frameRoutes(this.trailPath.routes);
      this.travel();
    }

    const stock = inventoryBar(state.inventory, shellsOf(state));
    // Work approved on the morning report is paid before the first HUD exists.
    const previous = this.previousStock ?? beforeWork;
    if (previous) showStockChanges(stock, previous.inventory, shellsOf(previous));
    const daylight = daylightMeter(state.hoursLeft, previous?.hoursLeft);
    this.previousStock = state;
    const houseMeter = el('span', { title: `${yard.houseHp} / ${HOUSE_MAX_HP}`, class: `meter house ${yard.houseHp <= 35 ? 'low' : ''}` }, [el('i', { style: { width: `${(yard.houseHp / HOUSE_MAX_HP) * 100}%` } })]);
    const day = fmt(s.day.day, { n: state.day, weekday: s.weekday[weekdayOf(state.day)] });
    const clock = this.desktop
      ? [desktopClock(day, clockLabel(state.hoursLeft), daylightLabel(state.hoursLeft), daylight)]
      : [
          el('span', { class: 'label-strong', text: day }),
          el('span', { class: 'sep' }),
          el('span', { text: clockLabel(state.hoursLeft) }),
          periodChip(state.hoursLeft),
          daylight,
          el('span', { class: 'muted', text: daylightLabel(state.hoursLeft) }),
        ];
    const sites = repairSites(yard);
    const home = this.desktop ? desktopHome(houseMeter, yard.houseHp, sites.length > 0 || !!pendingIncident(state),
      this.doorsOpen, () => this.setManagement(!this.doorsOpen)) : null;
    const topbar = el('div', { class: 'topbar' }, [
      ...clock,
      hasLeftArm(state) ? null : el('span', { class: 'chip-arm', text: s.day.oneArm, title: fmt(s.day.oneArmNote, { duration: durationLabel(ORCHARD.dressingHours) }) }),
      state.shed === 'freed' ? el('span', { class: 'chip-arm chip-shed good', text: s.day.shedFreed, title: fmt(s.day.shedFreedNote, { n: SHED.delivery.wood ?? 0 }) }) : null,
      state.shed === 'chained' ? el('span', { class: 'chip-arm chip-shed', text: s.day.shedChained, title: fmt(s.day.shedChainedNote, { duration: durationLabel(SHED.upkeepHours) }) }) : null,
      stock,
      el('span', { class: 'sep' }),
      !home && el('span', { class: 'house-label', text: s.day.house }),
      home ?? houseMeter,
      el('button', { class: 'btn icon-btn', text: '☰', title: s.end.menu, onClick: () => goTitle(this.app) }),
    ]);

    // The control that led here can leave a stationary pointer over a different button.
    // Wait for a real move before replacing the inspected spot with a cost preview.
    const restoreHover = HOVERS?.matches === true && (!this.options.morningView || this.root.hasChildNodes());
    this.previewCost = () => {
      cards.forEach((card, i) => card.classList.toggle('inspected', DEVICE_TYPE_IDS[i] === this.inspectedCard));
      const type = this.inspectedCard ?? (this.mode.kind === 'build' && !this.placed ? this.mode.type : null);
      const plan = !this.inspectedCard && this.drag?.plan;
      const cost = plan && plan.posts.length ? buildBill(plan.start, plan.after).cost : type && DEVICES[type].cost;
      for (const chip of stock.querySelectorAll<HTMLElement>('[data-resource]')) {
        if (chip.dataset.resource === 'shells') continue;
        const id = chip.dataset.resource as keyof typeof state.inventory;
        const needed = cost?.[id] ?? 0;
        chip.classList.toggle('required', needed > 0);
        chip.classList.toggle('short', needed > state.inventory[id]);
        if (this.desktop && needed) chip.dataset.spend = '−' + needed;
        else delete chip.dataset.spend;
      }
    };
    const inspect = (type: DeviceTypeId | null) => {
      this.inspectedCard = type;
      this.updateInfo();
    };
    const cards = DEVICE_TYPE_IDS.map((type, i) => {
      const def = DEVICES[type];
      const selected = this.mode.kind === 'build' && this.mode.type === type;
      const img = el('img');
      this.buildIcons.set(type, img);
      const count = affordableCount(state.inventory, type, availableDaylight(state));
      const affordable = count > 0;
      const show = () => {
        if (this.inspectedCard !== type) inspect(type);
      };
      const restore = () => {
        if (this.inspectedCard === type) inspect(null);
      };
      const tag = def.mode === 'auto' ? s.day.tagAuto : def.mode === 'manual' ? s.day.tagManual : s.day.tagPassive;
      const button = el(
        'button',
        {
          class: `dev-card ${selected ? 'sel' : ''} ${affordable ? '' : 'poor'}`,
          title: buildLabel(i),
          onClick: () => this.setMode(selected ? { kind: 'idle' } : { kind: 'build', type }),
        },
        [
          el('span', { class: 'device-thumb' }, [
            img,
            el('small', { class: 'stock-count', text: `×${count}`, title: fmt(s.day.affordable, { n: count }) }),
          ]),
          el('span', { class: 'name' }, [
            el('kbd', { text: buildLabel(i) }),
            s.device[type].name,
            el('time', { text: durationLabel(def.buildHours) }),
          ]),
          el('span', { class: 'meta' }, [costLine(def.cost, state.inventory), el('span', { class: `tag tag-${def.mode}`, text: tag })]),
        ],
      );
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-keyshortcuts', buildLabel(i));
      if (this.desktop) {
        button.removeAttribute('title');
        button.setAttribute('aria-label', [s.device[type].name, tag, durationLabel(def.buildHours),
          describeCost(def.cost), fmt(s.day.affordable, { n: count })].join(' · '));
      }
      button.addEventListener('pointermove', event => { if (event.pointerType !== 'touch') show(); });
      button.addEventListener('pointerleave', restore);
      button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(); });
      button.addEventListener('blur', restore);
      return button;
    });
    this.refreshBuildArt();
    const broken = brokenDevices(yard);
    const wrecks = broken.length;
    const repairs = repairAll(state);
    const count = repairs.ok ? repairs.value.repaired : 0;
    const after = repairs.ok ? repairs.value.state : state;
    const bill = Object.fromEntries(RESOURCE_IDS.map((id) => [id, state.inventory[id] - after.inventory[id]]));
    const elapsed = state.hoursLeft - after.hoursLeft;
    const repairAllButton = el('button', {
      class: `btn ${count > 0 ? 'btn-alert' : ''}`,
      text: wrecks === 0 ? s.day.repairAllNone : fmt(count === wrecks ? s.day.repairAll : s.day.repairPart, { n: count, total: wrecks }),
      disabled: count === 0,
      title: repairs.ok ? `${describeCost(bill)} · ${durationLabel(elapsed)}` : wrecks ? yardErrorText(repairs.error) : s.day.repairAllNoneTitle,
      onClick: () => this.repairEverything(),
    });
    this.repairAllButton = repairAllButton;
    if (repairs.ok) {
      const brokenIds = new Set(broken.map(d => d.id));
      const devices = new Map(after.yard.devices.filter(d => brokenIds.has(d.id) && !d.broken).map(d => [d.id, d]));
      const preview = { after, devices, bill, elapsed, left: repairs.value.left };
      for (const event of ['mouseenter', 'mouseleave', 'focus', 'blur']) {
        repairAllButton.addEventListener(event, () => {
          // Pressed, it is replaced, and loses the focus as it goes, still under the pointer: its price is no longer to be told.
          if (this.repairAllButton !== repairAllButton) return;
          const active = repairAllButton.matches(':focus-visible') || (HOVERS?.matches && repairAllButton.matches(':hover'));
          this.repairPreview = active ? preview : null;
          this.aimingRepair = false;
          this.updateInfo();
        });
      }
    }
    const guideButton = el('button', { class: 'guide-toggle', text: s.day.guide, onClick: () => this.openGuide(guideButton) });
    guideButton.setAttribute('aria-haspopup', 'dialog');
    const workToggle = el('button', {
      class: 'yard-fold work-toggle', text: line('Travaux', 'Build'),
      onClick: () => {
        this.workOpen = !this.workOpen;
        if (this.workOpen) this.atGate();
        if (!this.workOpen && this.mode.kind !== 'idle') this.setMode({ kind: 'idle' });
        else this.refresh();
        this.root.querySelector<HTMLButtonElement>('.work-toggle')?.focus({ preventScroll: true });
      },
    });
    workToggle.setAttribute('aria-expanded', String(this.workOpen || !this.desktop));
    const reviews = el('div', { class: 'device-reviews' }, [
      !this.desktop && state.yard.devices.length > 0 && el('button', {
        class: 'device-inspect-open', text: line('Examiner', 'Inspect') + ' · ' + state.yard.devices.length,
        onClick: () => this.openInspection(),
      }),
      sites.length ? el('button', {
        class: 'repairs-open', text: line('Tour des dégâts', 'Damage survey') + ' · ' + sites.length,
        onClick: () => this.reviewRepairs(),
      }) : !state.yard.devices.length && el('h3', { text: s.day.tools }),
    ]);
    const tools = el('div', { class: 'tool-row' }, [
      el('button', {
        class: `btn ${this.mode.kind === 'dismantle' ? 'sel' : ''}`,
        onClick: () => this.setMode({ kind: this.mode.kind === 'dismantle' ? 'idle' : 'dismantle' }),
      }, [yardActionIcon(dismantleIcon), s.day.dismantle]),
      repairAllButton,
    ]);
    const panel = el('div', { class: 'panel build-panel' }, [
      !this.desktop && el('div', { class: 'build-heading' }, [workToggle, guideButton]),
      ...(this.desktop ? [el('div', { class: 'yard-hotbar' }, cards)] : cards),
      !this.desktop && reviews, !this.desktop && tools,
      workControls(state, this.workHistory, direction => this.reviseWork(direction)),
      el('div', { class: 'band-shelf' }, [deskButton(this.app), notebookButton(this.app, undefined, undefined, place => goMap(this.app, place))]),
    ]);

    // Doors and house. Each door also says how many working traps stand on the way to it.
    const expected = expectedSectors(this.state);
    this.departure = this.nextDeparture = wagonPlan(state);
    this.committed = this.preview = yardForecast(yard.devices, this.preview);
    this.departureCover = this.departure.impacts.length
      ? coverAfterDeparture(state, this.departure, this.committed) : this.committed.cover;
    this.counters.clear();
    this.reinforceButtons.clear();
    const doorRows = SECTOR_IDS.map((sector) => {
      const cover = this.committed.cover[sector];
      const exposed = cover === 0 && expected.includes(sector);
      const barricade = yard.barricades[sector];
      const max = barricadeMaxHp(barricade.level);
      const ratio = barricade.hp / max;
      const damaged = barricade.hp < max;
      const repair = repairBarricade(state, sector);
      const nextHp = repair.ok ? repair.value.yard.barricades[sector].hp : barricade.hp;
      const button = damaged
        ? doorActionButton(
            repairIcon,
            `${s.day.repair} · ${s.sector[sector]}`,
            repair.ok ? this.doorRepairLabel(nextHp - barricade.hp) : yardErrorText(repair.error),
            () => this.workOnDoor(sector, false, true),
          )
        : barricade.level === 0
          ? this.reinforceButton(sector)
          : el('span');
      const counter = el('span', { class: `cover ${exposed ? 'bad' : cover === 0 ? 'none' : ''}`, text: `${cover}`, title: cover > 0 ? fmt(s.day.covered, { n: cover }) : s.day.uncovered });
      this.counters.set(sector, counter);
      const row = el('div', { class: damaged ? 'row damaged' : 'row', data: { door: sector } }, [
        el('span', {}, [
          el('button', { class: 'door-location', title: fmt(s.day.showDoor, { sector: s.sector[sector] }), onClick: () => this.showDoor(sector) }, [
            s.sector[sector], el('small', { class: 'door-health', text: `${barricade.hp} / ${max}` }),
          ]),
          counter,
        ]),
        el('span', { class: `meter house ${ratio <= 0.35 ? 'low' : ''}`, title: `${barricade.hp} / ${max}` }, [
          el('i', { style: { width: `${ratio * 100}%` } }),
          repair.ok ? el('span', { class: 'repair-gain', style: { left: `${ratio * 100}%`, width: `${((nextHp - barricade.hp) / max) * 100}%` } }) : null,
        ]),
        button,
      ]);
      row.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch' && this.panelDoor !== sector) this.inspectDoor(sector);
      });
      row.addEventListener('pointerleave', () => this.inspectDoor(null));
      row.addEventListener('focusin', () => this.inspectDoor(sector));
      row.addEventListener('focusout', () => this.inspectDoor(null));
      return row;
    });
    // The top bar always shows house health. Give it a row here only when there is work to do.
    const houseRow = yard.houseHp < HOUSE_MAX_HP ? el('div', { class: 'row house-repair' }, [
      el('span', {}, [s.day.house, el('small', { class: 'door-health', text: `${yard.houseHp} / ${HOUSE_MAX_HP}` })]),
      el('span', { class: `meter house ${yard.houseHp <= 35 ? 'low' : ''}`, title: `${yard.houseHp} / ${HOUSE_MAX_HP}` }, [el('i', { style: { width: `${(yard.houseHp / HOUSE_MAX_HP) * 100}%` } })]),
      doorActionButton(
        repairIcon,
        `${s.day.repair} · ${s.day.house}`,
        `${fmt(s.day.houseRepair, { hp: Math.min(HOUSE_REPAIR.amount, HOUSE_MAX_HP - yard.houseHp) })} · ${describeCost(HOUSE_REPAIR.cost)} · ${durationLabel(HOUSE_REPAIR.hours)}`,
        () => {
          const repair = repairHouse(this.state);
          const message = repair.ok ? s.day.repaired + ' · ' + fmt(s.day.repairHp, { from: yard.houseHp, to: repair.value.yard.houseHp }) : '';
          this.apply(repair, message, 'build', { kind: 'repair', target: 'house' });
        },
      ),
    ]) : null;

    const flip = el('button', { onClick: () => this.flip() }, [s.day.flip, el('span', { text: ' (' + dayKey('flip') + ')' })]);
    const routes = el('button', { onClick: () => this.toggleRoutes() });
    this.routeLabel(routes);
    const recenter = el('button', {
      class: 'yard-recenter', title: s.day.recenter, onClick: () => this.recenter(),
      html: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/><circle cx="12" cy="12" r="3"/></svg>',
    });
    recenter.setAttribute('aria-label', s.day.recenter);
    recenter.setAttribute('aria-keyshortcuts', 'Home 0');
    const rotate = this.mode.kind === 'build'
      ? el('button', { class: 'yard-turn', text: '↻', title: fmt(s.day.turnPiece, { rotate: dayKey('rotate') }), onClick: () => this.turn() }) : null;
    rotate?.setAttribute('aria-label', rotate.title);
    const help = el('button', { class: 'yard-help', text: '?', onClick: () => this.openGuide(help) });
    help.setAttribute('aria-label', s.day.guide);
    help.setAttribute('aria-haspopup', 'dialog');
    const viewTools = this.desktop ? desktopView(flip, recenter, rotate)
      : el('div', { class: 'view-tools' }, [flip, recenter, routes, rotate, help]);
    const doorToggle = el('button', {
      class: 'yard-fold door-toggle', text: line('Portes et vue', 'Doors and view'),
      onClick: () => {
        this.doorsOpen = !this.doorsOpen;
        if (this.doorsOpen && this.atGate()) {
          this.refresh();
          this.root.querySelector<HTMLButtonElement>('.door-toggle')?.focus({ preventScroll: true });
          return;
        }
        doorToggle.setAttribute('aria-expanded', String(this.doorsOpen));
      },
    });
    doorToggle.setAttribute('aria-expanded', String(this.doorsOpen));
    const doors = el('div', { class: 'panel door-chips' }, [!this.desktop && doorToggle, !this.desktop && viewTools, ...doorRows, houseRow]);

    const boss = bossOfNight(state.day);
    // Whoever watched the herd go by can tell its hooves among the evening's tracks: none yet, or the doors the jumpers come to.
    const hooves = hoovesTonight(state);
    // Everyone gets the warning before spending daylight, even if they never visit the post office.
    const clue = migrationClue(state.day);
    const carrier = state.day === 2 ? assetUrl('por_mail_alive') : undefined;
    const showTonight = (open: boolean) => {
      this.tonightOpen = open;
      tonightToggle.setAttribute('aria-expanded', String(open));
    };
    const tonightToggle = el('button', { class: 'yard-fold tonight-toggle', text: s.day.tonight + (pendingIncident(state) ? ' ✦' : ''),
      onClick: () => showTonight(!this.tonightOpen) });
    showTonight(this.tonightOpen);
    const tonight = el('div', { class: this.desktop ? 'yard-reports' : 'panel tonight' }, [
      !this.desktop && el('b', {}, [tonightToggle, drillButton(this.openDrill)]),
      state.day === 2 ? el('div', { class: 'crowd-warning' }, [
        carrier ? el('i', { style: { backgroundImage: `url("${carrier}")` } }) : null,
        el('strong', { text: s.neighbor.mail.name }), ' ', s.day.crowdWarning,
      ]) : clue ? el('div', { class: 'crowd-warning', text: clue }) : null,
      !this.desktop && el('div', { text: fmt(s.day.tonightFrom, { sectors: expected.length === SECTOR_IDS.length
        ? line('les quatre côtés', 'all four sides') : expected.map((sector) => s.sector[sector]).join(', ') }) }),
      hooves ? el('div', { class: 'tonight-hooves', text: hooves.length ? fmt(s.day.tonightHooves, { sectors: hooves.map((sector) => s.sector[sector]).join(', ') }) : s.day.tonightNoHooves }) : null,
      boss ? el('div', { class: 'muted', text: fmt(s.day.tonightBoss, { name: s.neighbor[boss].name }) }) : null,
      this.rattlePanel(),
      this.sirenPanel(),
      this.briefing(briefingFor(state)),
      this.radioBriefing(),
    ]);

    const outOfTime = !Object.values(LOCATIONS).some(place =>
      isUnlocked(place, state.day) && state.hoursLeft + 1e-9 >= roundTripHours(place));
    const watch = watchButton(this.app, () => this.refresh(), () => this.yardStill(watchPoint));
    const week = weekButton(this.app, () => this.refresh());
    const takeCar = el('button', {
      class: `btn take-car ${outOfTime ? '' : 'btn-primary'}`, disabled: outOfTime, onClick: () => goMap(this.app, this.options.inspectDriveway),
    }, [s.day.takeCar]);
    if (this.departure.impacts.length && !outOfTime) {
      takeCar.setAttribute('aria-description', [impactCount(this.departure.impacts),
        lostTrapWarning(this.committed.cover, this.departureCover)].filter(Boolean).join(' · '));
      const badge = el('span', { class: 'driveway-count', text: String(this.departure.impacts.length) });
      badge.setAttribute('aria-hidden', 'true');
      takeCar.append(badge);
    }
    let moved = restoreHover;
    const reviewing = () => !outOfTime && (takeCar.matches(':focus-visible') || (moved && takeCar.matches(':hover')));
    for (const event of ['mouseenter', 'pointermove', 'mouseleave', 'focus', 'blur']) {
      takeCar.addEventListener(event, () => {
        if (event === 'pointermove') moved = true;
        const active = reviewing();
        if (active === this.carHover) return;
        this.carHover = active;
        this.updateInfo();
      });
    }
    const awaitingShed = shedInYard(state);
    const visitShed = () => goChapter(this.app, 'shed');
    const shedHint = line('Entrer au plus tard à ', 'Enter by ') + clockLabel(SHED_RESERVE);
    const prep = (watch || week) && el('div', { class: 'day-prep' }, [watch, week]);
    takeCar.setAttribute('aria-keyshortcuts', dayKey('map'));
    // Drawn again under every press, the House panel comes down only when it was not there, and goes back up by itself.
    const stood = this.desktop ? this.root.querySelector<HTMLElement>('#yard-management:not([hidden])') : null;
    if (this.desktop) {
      doors.id = 'yard-management';
      doors.hidden = !this.doorsOpen;
      doors.classList.toggle('comes-down', this.doorsOpen && !stood);
      const close = el('button', { text: '×', title: line('Fermer', 'Close'), onClick: () => this.setManagement(false) });
      close.setAttribute('aria-label', close.title);
      doors.prepend(el('div', { class: 'yard-management-head' }, [s.day.house, close]));
      doors.append(reviews, tools, el('div', { class: 'yard-extras' }, [guideButton, drillButton(this.openDrill)]));
      if (prep) doors.append(prep);
      doors.append(tonight);
    }
    const actions = el('div', { class: 'day-actions' }, [
      !this.desktop && tonight, !this.desktop && prep,
      awaitingShed ? el('div', { class: 'shed-deadline' }, [
        el('span', { text: shedHint }),
        el('button', { class: 'btn btn-primary', text: line('Voir la remise', 'Visit the shed'), onClick: visitShed }),
      ]) : takeCar,
      canLeave(state) && el('button', { class: 'btn escape-start', onClick: () => goEscape(this.app) },
        [line('Convoi · jusqu’à 10 h', 'Convoy · leave by 10 am')]),
      !awaitingShed && el('button', { class: `btn ${outOfTime ? 'btn-primary' : ''}`, onClick: event => this.askNight(event.currentTarget as HTMLElement) }, [s.day.waitNight]),
    ]);

    this.info = el('div', { class: 'panel info-card' });
    // The window onto the yard, seated in the desk like the panels around it.
    const frame = el('div', { class: 'yard-frame', style: {
      left: `var(--yard-x, ${this.rect.x}px)`, top: `var(--yard-y, ${this.rect.y}px)`,
      width: `calc(${this.rect.w} * var(--yard-unit, 1px))`, height: `calc(${this.rect.h} * var(--yard-unit, 1px))`,
    } });
    this.refundTag = el('div', { class: 'yard-refund' });
    frame.append(this.refundTag);
    // The mailbox holds a list (core/mailbox.ts): on day 4, her note from dawn and the slip from noon.
    // Each paper has its own place on screen and leaves by its own rule, so one arriving never takes the other's.
    const post = mailboxPapers(state);
    if (post.includes('slip')) {
      if (!this.deliverySlip) {
        // The slip is held in the hand (scenes/hand-paper.ts): the paper itself over the yard, its story at the foot.
        const slip = this.deliverySlip = el('dialog', { class: 'delivery-slip paper-scene' });
        slip.hidden = true;
        slip.setAttribute('aria-label', s.registeredLetter.slip);
        this.slipFace = { side: 'front', signed: false, thought: false };
        // Put back by its way out, by Escape or by a press beside it: the box shows it again. The event comes a
        // moment after the closing: a slip taken out again in between is held, and stays in the hand.
        slip.addEventListener('close', () => { if (!slip.open) this.putSlipAway(); });
        slip.addEventListener('cancel', event => { event.preventDefault(); this.putSlipAway(); });
        slip.addEventListener('click', event => { if (!(event.target as Element).closest('.hand-paper, button')) this.putSlipAway(); });
        slip.addEventListener('keydown', event => event.stopPropagation());
      }
      this.fillSlip();
      panel.append(this.deliverySlip);
      // The desk is built again under an open slip (signing it spends daylight): it is held up again over the new one.
      if (!this.deliverySlip.hidden) queueMicrotask(() => this.holdSlip());
    } else this.deliverySlip = null;
    // Reading her note takes it out of the box; it is in the notebook from then on.
    if (post.includes('breadNote')) {
      // Her note is the bag she wrote it on (scenes/hand-paper.ts), held as a paper.
      this.wifeNote ??= lyingPaper(noteWhenOpened(this.app, el('details', { class: 'wife-note', data: { held: 'paper' } }, [
        el('summary', { text: s.bakery.mailbox }), ...breadBagNote(s.bakery.note),
      ]), 'wifeNote'));
    } else this.wifeNote = null;
    if (this.deliverySlip || this.wifeNote) {
      this.mailboxButton = el('button', {
        class: 'mailbox-read', title: s.registeredLetter.readSlip, onClick: () => this.openMailbox(),
      });
      this.mailboxButton.setAttribute('aria-label', s.registeredLetter.readSlip);
      frame.append(this.mailboxButton);
      this.positionMailboxButton();
    } else this.mailboxButton = null;
    // The tins on their stake by the wagon: the pointer finds them in the picture, the keyboard on this control,
    // until the idea has come: from then on they are one of the things of the yard, under their name.
    const wire = wireForNight(state);
    const moment = yardMoment(state);
    const sign = signInYard(state);
    if (sign && !this.sign && previous?.where === 'home' && !sign.read && !this.heardHere.has('sign')) {
      this.heardHere.add('sign');
      this.signAt = this.time;
      audio.play(signWords(sign.sign)[3], .28);
    }
    this.sign = sign;
    if (!this.root.hasChildNodes()) this.signSeen = signSeen(null, sign, Infinity);
    if (tinsOnStake(state) && !wireOffered(state) && moment !== 'tins') {
      this.tinsButton = el('button', { class: 'tins-poke', title: s.rattle.title, onClick: () => this.pokeTins() });
      this.tinsButton.setAttribute('aria-label', s.rattle.title);
      frame.append(this.tinsButton);
      this.positionTinsButton();
    } else this.tinsButton = null;

    const refuge = refugeThings(this.app, () => this.refresh(), (sector, previous) => {
      this.mopedAimAt = this.time;
      this.previousMopedAim = previous;
      this.zoom = Math.max(.94, this.zoom);
      this.showDoor(sector);
      // Turned, it is still in hand: the next lane is one press away, and the bottom line says where it points now.
      if (previous) this.markOf('moped')?.focus({ preventScroll: true });
    });
    const things: Lying[] = [];
    // The name of whoever comes on foot goes with them along the road.
    const besideVisitor: Lying['at'] = view => {
      const { x, y } = this.visitor?.pose() ?? AT_GATE;
      return onGround(x, y, 8)(view);
    };
    const besideMechanic: Lying['at'] = view => {
      const { x, y } = this.mechanic?.pose() ?? BY_WAGON;
      return onGround(x, y, 8)(view);
    };
    const ready = this.arrivalRepair();
    if (ready) {
      const trap = state.yard.devices.find(d => d.id === ready.key);
      const at = trap ? onGround(trap.x + .5, trap.y + .5, 16)
        : ready.sector ? atDoor(ready.sector) : onHouse(0, -85);
      const node = lyingThing(line('Réparer · ', 'Repair · ') + repairName(ready), () => this.reviewRepairs(ready.key));
      node.dataset.said = [describeCost(ready.cost), durationLabel(ready.hours),
        fmt(s.day.buildEnd, { time: clockLabel(state.hoursLeft - ready.hours) })].join(' · ');
      if (!moment) node.classList.add('yard-moment');
      things.push({ key: 'delivery', node, at });
    }
    const incident = pendingIncident(state);
    if (sign && !sign.read) {
      const [name,, note] = signWords(sign.sign);
      const node = lyingThing(name, () => {
        this.app.state = inspectSign(this.state);
        this.app.save();
        this.followTrail({ sector: sign.sector, type: 'shambler' });
        this.app.toast(note);
      });
      node.dataset.said = (sign.away ? line('Pendant mon absence. ', 'While I was out. ') : '') + note;
      node.dataset.how = (this.desktop ? line('Voir la porte', 'View door') : line('Suivre la piste', 'Follow the trail')) + ' · ' + s.sector[sign.sector];
      node.dataset.sign = sign.sign.id;
      node.querySelector('button')!.removeAttribute('aria-haspopup');
      // In the last half-hour leave the label to a task Hugo can still finish.
      if (!moment && !ready && state.hoursLeft > .5) node.classList.add('yard-moment');
      const { x, y } = SIGN_AT[sign.sector];
      things.push({ key: 'sign', node, at: onGround(x, y) });
    }
    if (awaitingShed) {
      const node = lyingThing(line('Ça cogne dans la remise', 'Knocking in the shed'), visitShed);
      node.dataset.said = shedHint;
      node.dataset.how = line('Ouvrir la remise', 'Open the shed');
      node.querySelector('button')!.removeAttribute('aria-haspopup');
      things.push({ key: 'shed', node, at: atHedge(SHED.doorSign.sector, 2, -1.6) });
    }
    if (camperAtGate(state)) {
      const node = lyingThing(line('Le Campeur', 'The Camper'), () => grillVisit(this.app, () => {
        this.refresh();
        this.root.querySelector<HTMLButtonElement>('.take-car, .shed-deadline button')?.focus({ preventScroll: true });
      }));
      node.dataset.how = line('Écouter le Campeur', 'Listen to the Camper');
      node.dataset.said = line('Il fait signe depuis le portail.', 'He waves from the gate.');
      things.push({ key: 'camper', node, at: besideVisitor });
    }
    if (moment === 'convoy') {
      const node = lyingThing(line('Convoi · jusqu’à 10 h', 'Convoy · leave by 10 am'), () => goEscape(this.app));
      node.querySelector('button')!.removeAttribute('aria-haspopup');
      things.push({ key: moment, node, at: onGround(PARKED_CAR.x + 2, PARKED_CAR.y + 3) });
    } else if (moment === 'slip') {
      const label = post.length > 1 ? line('Deux courriers', 'Two letters') : s.registeredLetter.slip;
      things.push({ key: moment, node: lyingThing(label, () => this.openMailbox()), at: parcelPoint });
    } else if (moment === 'lamp' || moment === 'tape' || moment === 'stove') {
      const room = refuge.rooms.find(r => r.dataset.room === moment);
      const label = {
        lamp: line('Fenêtre du bureau', 'Study window'), tape: line('Cassette coincée', 'Jammed tape'),
        stove: line('Gazinière', 'Stove'),
      }[moment];
      if (room) things.push({ key: moment, node: lyingThing(label, () => room.click()), at: onHouse(0, -166) });
    }
    if (week && incident) {
      const parcel = incident === 'parcel';
      const label = incident === 'visitor' && moment !== 'visitor' ? line('Une caisse au volet', 'A crate by the shutter')
        : parcel ? line('Un colis grésille', 'A humming parcel')
        : incident === 'tow' ? line('Gérard en panne', 'Gérard broke down') : incidentTitle(incident);
      const at = {
        visitor: onHouse(-85, -36), parcel: parcelPoint, tow: besideMechanic,
        fuse: atHedge('grange', 4, -1), toll: atHedge('portail', 4, 1),
        tracks: atHedge('verger', 4, 1), rail: onHouse(66, -86), flood: atHedge('arriere', 4, -1),
      }[incident];
      const node = lyingThing(label, () => week.click());
      if (parcel) {
        const hum = () => {
          if (this.lookedAt.has('parcel')) return;
          audio.play('radio_static', .35);
          this.lookedAt.add('parcel');
        };
        node.addEventListener('pointerenter', hum);
        node.addEventListener('focusin', hum);
      }
      things.push({ key: incident, at, node });
    }
    if (moment === 'carrier') {
      const node = lyingThing(s.neighbor.mail.name, () => this.hearCarrier(carrier));
      const mark = node.querySelector('button')!;
      mark.removeAttribute('aria-haspopup');
      if (carrier) mark.prepend(el('i', { style: { backgroundImage: `url("${carrier}")` } }));
      node.dataset.how = line('Écouter la Factrice', 'Listen to the Mail Carrier');
      things.push({ key: 'carrier', node, at: besideVisitor });
    } else if (this.spoken) things.push({ key: 'carrier', node: this.spoken.node, at: besideVisitor });
    if (moment === 'camera' && this.cameraScreen) {
      const screen = this.cameraScreen;
      things.push({ key: 'orchardFeed', at: onHouse(0, -166),
        node: lyingThing(line('L’image saute', 'Flickering feed'), () => {
          // A modal cannot render inside a hidden ancestor. Reveal the host only while the feed is up.
          if (doors.hidden) {
            doors.hidden = false;
            screen.querySelector('dialog')!.addEventListener('close', () => { doors.hidden = !this.doorsOpen; }, { once: true });
          }
          screen.open = true;
        }) });
    }
    // Every morning after the shed, not only the first: the picture is what says he is still there.
    const visit = shedVisit(state);
    if (visit) this.bakerVisit ??= bakerMorning(state);
    else this.bakerVisit = null;
    // His bundle lies at the gate; the bowl is for the shed, out by the barn's hedge.
    if (this.bakerVisit) {
      things.push({ key: 'baker', node: this.bakerVisit.thing, at: this.bakerVisit.freed ? onGround(KINDLING_AT.x, KINDLING_AT.y, 12) : atHedge(SHED.doorSign.sector, 1.6, -1.6) });
    }
    const invoice = pinnedInvoice(state);
    if (invoice) {
      this.invoice ??= invoiceDetail(invoice, () => {
        this.zoom = Math.max(1.08, this.zoom);
        this.showDoor(invoice.sector, false);
      });
      lyingPaper(this.invoice.detail);
      const breached = state.yard.barricades[invoice.sector].hp <= 0;
      // Nailed to its door; seen from the other side of the house, it is behind the roof.
      things.push({ key: 'invoice', node: this.invoice.detail, at: view => VISIBLE_DOORS[view.rot].includes(invoice.sector) ? invoiceNail(view, invoice.sector, breached) : atDoor(invoice.sector)(view) });
    } else this.invoice = null;
    const whistle = whistleInGrass(state);
    if (whistle) {
      const sector = sectorOf(Math.floor(whistle.x), Math.floor(whistle.y));
      const label = line('Sifflet dans l’herbe', 'Whistle on the ground') + ' · ' + s.sector[sector];
      things.push({ key: 'whistle', node: lyingThing(label, () => this.openWhistle()), at: onGround(whistle.x, whistle.y, 6) });
    }
    // The Chief's report lies where he fell, beside the whistle, or at the gate: read through the day after his night.
    const report = chiefReport(state);
    if (report) {
      this.sealReport ??= chiefReportDetail(report, () => {
        this.zoom = Math.max(1.08, this.zoom);
        this.showDoor(report.sector, false);
      });
      lyingPaper(this.sealReport.detail);
      const fell = chiefFall(state.lastNight);
      things.push({ key: 'report', node: this.sealReport.detail, at: fell ? onGround(fell.x + .9, fell.y + .5, 6) : atHedge(report.sector, 2.4) });
    } else this.sealReport = null;
    if (this.wifeNote) {
      things.push({ key: 'wifeNote', node: this.wifeNote, at: view => {
        const paper = mailboxPaper(view);
        return { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 };
      } });
    }
    // The wire is pressed where it is strung; before that, once the idea has come, the tins on their stake.
    if (wire) {
      const at = rattlePoint(wire.sector);
      things.push({ key: 'wire', node: lyingThing(fmt(s.rattle.armed, { sector: s.sector[wire.sector] }), () => this.openWire()), at: onGround(at.x, at.y, 14) });
    } else if (wireOffered(state) || moment === 'tins') {
      things.push({ key: 'tins', node: lyingThing(s.rattle.title, () => this.pokeTins()), at: view => {
        const stake = tinStakeRect(view);
        return { x: stake.x + stake.width / 2, y: stake.y + stake.height / 2 };
      } });
    }
    things.push(...refuge.things);
    // What was looked at this morning keeps its hollow pin when the yard is drawn again.
    for (const { key, node } of things) {
      node.dataset.lying = key;
      if (key !== 'delivery' && key !== 'sign') node.classList.toggle('yard-moment', key === (moment === 'camera' ? 'orchardFeed' : moment));
      if (key === 'tins' && moment === 'tins') {
        node.dataset.said = [describeCost(RATTLE_COST), durationLabel(RATTLE_HOURS),
          fmt(s.day.buildEnd, { time: clockLabel(state.hoursLeft - RATTLE_HOURS) })].join(' · ');
      }
      if (this.lookedAt.has(key)) node.classList.add('held-read');
      if (node.dataset.watched) continue;
      node.dataset.watched = 'true';
      const looked = (): void => { this.lookedAt.add(key); };
      node.addEventListener('click', looked);
      node.addEventListener('toggle', looked);
      // Nothing is written on the picture: pointed at or under the focus, the thing is named on the yard's bottom line.
      const mark = node.querySelector<HTMLElement>('.yard-mark');
      const over = (on: boolean) => {
        if (on) {
          const tag = mark?.querySelector('.yard-tag');
          const said = tag?.querySelector('small:not([hidden])')?.textContent ?? '';
          const name = (tag?.querySelector('strong')?.textContent ?? tag?.textContent ?? '').trim();
          // A thing may say more of itself than its tag does, and what a press on it does (`data-said`, `data-how`).
          this.overThing = { node, name: said && name.endsWith(said) ? name.slice(0, -said.length).trim() : name, said: node.dataset.said ?? said,
            how: node.dataset.how ?? (node instanceof HTMLDetailsElement ? line('Cliquer pour lire', 'Click to read') : line('Cliquer pour examiner', 'Click to examine')) };
        } else if (this.overThing?.node === node) this.overThing = null;
        this.updateInfo();
      };
      // The yard may glide under a mouse that rests (the moped turned, shown its lane): that points at nothing, and what
      // has just been pressed is still the thing in hand.
      const slid = (event: PointerEvent) => this.app.restsAt(event) && !!this.overThing?.node.contains(document.activeElement);
      if (mark) onPointed(mark, event => { if (!(event instanceof PointerEvent && slid(event))) over(event.type === 'focus' || pointedAt(mark)); });
    }
    // They are there when the yard is first seen, or come up from the road. Heard, they go back to it.
    const waiting = !this.root.hasChildNodes();
    const caller = things.find(thing => thing.key === 'carrier' || thing.key === 'camper');
    if (caller) {
      const who = caller.key === 'carrier' ? 'mail' : 'camper';
      // One who was on the way back to the road stays when what sent them away is undone.
      if (this.visitor?.who === who) this.visitor.stay();
      else this.visitor = new GateVisitor(who, waiting);
    } else this.visitor?.leave();
    if (!things.some(thing => thing.key === 'tow')) this.mechanic?.leave();
    else if (this.mechanic) this.mechanic.stay();
    else this.mechanic = new GateVisitor('mechanic', waiting);
    this.things = things;
    this.overThing = null;
    const lying = this.thingsLayer = el('div', { class: 'yard-things' }, things.map(thing => thing.node));
    // On a phone held upright the desk is too small for a finger: the camera's screen has a second mark, among the
    // things set out under the desk, that picks up the same screen.
    const screen = this.cameraScreen;
    if (!this.desktop && screen) {
      const twin = lyingThing(screen.querySelector('summary')?.textContent ?? '', () => { screen.open = true; });
      twin.classList.add('yard-thing-desk');
      twin.classList.toggle('held-read', failingCameraKnown(state));
      lying.prepend(twin);
    }
    // A room of the house is entered by pressing the house itself (scenes/house-room.ts): its pane is lit on the
    // painting and its button stands on the roof for the keyboard. On small screens, the House shortcut
    // brings the rooms and the things lying in the yard into reach together.
    this.houseRooms = refuge.rooms;
    this.hoverHouse = this.overRoom = null;
    for (const room of this.houseRooms) {
      onPointed(room, () => {
        if (pointedAt(room)) this.overRoom = room;
        else if (this.overRoom === room) this.overRoom = null;
        this.updateInfo();
      });
    }
    lying.prepend(...this.houseRooms);
    this.closeBuildWheel();
    const sidebar = el('div', { class: 'yard-sidebar', style: { left: `${SIDEBAR_X}px` } }, [doors, actions]);
    lying.append(this.info);
    if (this.desktop) {
      this.root.replaceChildren(frame, el('div', { class: 'yard-desk yard-desktop' }, [
        topbar, lying, panel, viewTools, sidebar,
      ]));
      if (stood && !this.doorsOpen) {
        stood.removeAttribute('id');
        sidebar.append(stood);
        putAway(stood);
      }
    } else renderYardDesk(this.root, frame, topbar, panel, lying, sidebar, this.mode.kind === 'idle'
      ? null : () => this.setMode({ kind: 'idle' }));
    this.carHover = reviewing();
    this.inspectedCard = restoreHover ? DEVICE_TYPE_IDS[cards.findIndex(card => card.matches(':hover'))] ?? null : null;
    this.positionHouseRooms();
    this.layThings();
    this.panelDoor = restoreHover ? SECTOR_IDS.find((_, index) => doorRows[index]?.matches(':hover')) ?? null : null;
    this.updateHover(this.app.pointer, true);
  }

  /**
   * The camera that will go dark tonight, as the day shows it: its screen, among the lines of the Tonight card. Picked
   * up (scenes/held-thing.ts) it says what happened before dawn, what Hugo sees on that screen, and where the village
   * takes such a thing (or, with the Chief's detector already on the desk, what it is for). Picking it up is Hugo
   * looking at the screen: the day keeps it (core/orchard.ts noteFailingCamera) and the notebook writes it down.
   * Nothing here offers the tins: that idea is his, by the wagon (core/rattle.ts pokeTins).
   */
  private rattlePanel(): HTMLElement | null {
    const s = S();
    const wire = this.wireForecast();
    const failing = failingCamera(this.state);
    this.cameraScreen = null;
    if (!failing) {
      this.cameraPreview = null;
      return wire;
    }
    // A fence stroke rebuilds these controls for every post. Keep the small
    // exposure until Hugo checks the channel again.
    const feed = this.cameraPreview ??= yardCamera(failing, (ctx, view) => this.paintYard(ctx, view));
    const screen = this.cameraScreen = pickUp(el('details', { class: 'rattle-plan', data: { lying: 'camera' } }, [
      el('summary', {}, [feed.screen, el('span', { text: fmt(s.rattle.forecast, { sector: s.sector[failing] }) })]),
      feed.monitor,
      el('p', { class: 'camera-sign', text: s.rattle.flicker }),
      el('p', { class: 'camera-sign', text: s.rattle.screen }),
      el('p', { class: 'camera-sign', text: hasDetector(this.state) ? s.rattle.held : s.rattle.shop }),
    ]));
    screen.classList.toggle('held-read', failingCameraKnown(this.state));
    screen.addEventListener('toggle', () => {
      const seen = screen.open ? noteFailingCamera(this.state) : this.state;
      if (seen === this.state) return;
      this.app.state = seen;
      this.app.save();
      this.redrawWaits = true;
      // Seen, it goes in the notebook; from now on the tins by the wagon stir (core/rattle.ts tinsCall).
      discover(this.app, 'cameraFlicker');
      this.nextTinsCall = this.time + RATTLE.callEvery / 4;
      void audio.prepareSample('vo_rattle_idea');
    });
    return wire ? el('div', { class: 'rattle-pair' }, [screen, wire]) : screen;
  }

  /** The wire strung for tonight, as the Tonight card forecasts it: one line, which goes to the hedge it is on. */
  private wireForecast(): HTMLElement | null {
    const wire = wireForNight(this.state);
    if (!wire) return null;
    const s = S();
    return el('section', { class: 'wire-panel', data: { wire: wire.sector, height: wire.height } }, [
      el('button', { class: 'door-location rattle-rigged', text: fmt(s.rattle.armed, { sector: s.sector[wire.sector] }), onClick: () => this.openWire() }),
    ]);
  }

  /**
   * A hand on the tins by the wagon: they ring, for nothing. On the day the orchard screen was seen to jump, the
   * first touch is where the idea comes from, once a run: Hugo says it as « The tins » opens on the yard
   * (scenes/wire-scene.ts). For as long as the wire is offered, the same hand goes back to it.
   */
  private pokeTins(): void {
    if (!tinsOnStake(this.state)) return;
    this.tinsStruckAt = this.time;
    audio.play('tin', 0.7);
    const poked = pokeTins(this.state);
    // With the idea, a hand on them is a look at them.
    if (poked.idea || wireOffered(this.state)) this.lookedAt.add('tins');
    if (poked.idea) {
      this.app.state = poked.state;
      this.app.save();
      this.refresh();
    }
    if (wireOffered(this.state)) this.openWire(poked.idea);
  }

  /** « The tins », on a still of the whole yard: where the wire goes and how high is chosen on the hedges themselves. */
  private openWire(idea = false): void {
    this.endPress();
    this.closeBuildWheel();
    if (this.mode.kind !== 'idle') this.setMode({ kind: 'idle' });
    openWireScene(this.app, {
      still: () => this.yardStill(),
      commit: next => {
        // He has just strung it himself: nothing about it is news.
        this.lookedAt.add('wire');
        this.apply(ok(next), '', null);
      },
      left: at => {
        if (at) this.showDoor(at, false);
        focusYardThing(this.markOf('wire') ?? this.markOf('tins') ?? this.root.querySelector<HTMLButtonElement>('.topbar button'));
      },
    }, idea);
  }

  /**
   * The whole yard between its four hedges, as it stands at this hour, with nothing of the desk on it: what is
   * built, the wagon, the wire if it is strung. Painted once for whoever shows it as a picture.
   */
  private yardPicture() {
    const width = 1280, height = 660;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const view: View = { rot: this.rot, zoom: .86, cx: GRID_W / 2, cy: GRID_H / 2, x: 0, y: 0, w: width, h: height };
    const ctx = canvas.getContext('2d');
    if (ctx) this.paintYard(ctx, view);
    return { canvas, view };
  }

  private yardStill(hedgePoint = rattlePoint): ReturnType<WireYard['still']> {
    const { canvas, view } = this.yardPicture();
    const { width, height } = canvas;
    const at = (sector: SectorId) => {
      const point = hedgePoint(sector);
      const percent = (x: number, y: number) => { const p = project(view, x, y); return [p.x / width * 100, p.y / height * 100] as const; };
      const [x, y] = percent(point.x, point.y);
      // The stretch of ground the wire would cross: the width of the approach, a stride deep, as it lies in the picture.
      const { inward } = point, across = { x: -inward.y, y: inward.x };
      const corner = (wide: number, deep: number) => percent(point.x + across.x * wide + inward.x * deep, point.y + across.y * wide + inward.y * deep);
      return { x, y, shape: [corner(-1.7, -.8), corner(1.7, -.8), corner(1.7, .8), corner(-1.7, .8)] };
    };
    return {
      url: canvas.toDataURL('image/jpeg', .9), ratio: width / height,
      hedges: { portail: at('portail'), grange: at('grange'), arriere: at('arriere'), verger: at('verger') },
    };
  }

  private paintYard(ctx: CanvasRenderingContext2D, view: View) {
    drawYardPicture(ctx, view, this.state, this.standing());
  }

  private standing() {
    return {
      ...yardSetting(this.state, this.previousMopedAim, this.time - this.mopedAimAt),
      time: this.time,
      daylightProgress: this.daylightProgress,
      bakerKindling: this.bakerVisit?.freed === true,
      pinnedInvoice: this.invoice?.sector,
      homesteadLife: { day: this.state.day, hornAge: this.time - this.hornAt, wellAge: this.time - this.frogStart, squirrelMotion: this.squirrelMotion },
      houseHpRatio: this.shownHouseHealth,
      houseGlow: this.houseRoomOver ? 1 : 0,
      thingGlow: this.thingGlow,
      ...(this.signSeen && { daySign: { ...this.signSeen, since: calmMotion() ? undefined : this.signAt } }),
    } satisfies Partial<WorldFrame>;
  }

  /** What lies in the yard follows it as it turns and slides, clear of the desk's panels around its window. */
  private layThings(): void {
    if (!this.things.length) {
      this.thingGlow = {};
      return;
    }
    // While something is being placed or taken down, the ground is for that: the names step aside and the pins let the pointer through.
    this.thingsLayer?.classList.toggle('yard-things-aside', this.mode.kind !== 'idle');
    // Whoever waits in the yard and what the day left there are pressed on their painting, as large as it is seen (day-choices.css).
    this.thingsLayer?.style.setProperty('--near', this.seen.zoom.toFixed(2));
    layThings(this.things, this.seen, this.rect, this.desktop
      ? { left: 28, right: STAGE_W - 110, top: 96, bottom: 550 } : YARD_CLEAR);
    // Nothing marks them: each gives off a light that grows as the pointer comes near (yard-things.css), full on the
    // thing itself. A finger leaves no pointer behind to come near with.
    const pointer = this.app.pointer;
    const warm = this.mode.kind === 'idle' && HOVERS?.matches === true && !ledByKeys();
    const glow: Record<string, number> = {};
    for (const { key, node } of this.things) {
      // Gérard stands against the wagon: when it is the wagon that is pointed at, he keeps out of it.
      const near = warm && !(key === 'tow' && this.hoverCar);
      const away = near ? Math.hypot(pointer.x - this.rect.x - parseFloat(node.style.left), pointer.y - this.rect.y - parseFloat(node.style.top)) - THING_HALF : Infinity;
      const heat = away <= 0 || (warm && node.matches(':hover')) ? 1 : (.9 * Math.max(0, 1 - away / THING_REACH) || 0);
      const said = heat.toFixed(2);
      if (node.style.getPropertyValue('--heat') !== said) node.style.setProperty('--heat', said);
      // A thing that is painted in the yard lights up in its own shape, on the canvas; only one with nothing painted
      // under it (a print in the grass, a paper at a hedge) keeps a soft light at its place.
      const painted = this.paintedThing(key);
      node.toggleAttribute('data-painted', painted !== null);
      if (painted) glow[painted] = Math.max(glow[painted] ?? 0, this.mode.kind !== 'idle' ? 0 : reached(node) ? 1 : heat);
      if (painted === 'visitor' || painted === 'mechanic') node.style.opacity = String(this[painted]?.pose().presence ?? 1);
    }
    this.thingGlow = glow;
  }

  /** What is painted in the yard under a thing lying there, by the name the canvas knows it by; null when nothing is. */
  private paintedThing(key: string): string | null {
    switch (key) {
      case 'wifeNote': return 'mailbox';
      case 'parcel': return 'parcel';
      case 'whistle': return 'whistle';
      case 'wire': return 'rattle';
      case 'tins': return 'tinStake';
      case 'baker': return this.bakerVisit?.freed === true ? 'kindling' : null;
      case 'invoice': return this.invoice && VISIBLE_DOORS[this.view.rot].includes(this.invoice.sector) ? 'invoice' : null;
      case 'sign': return 'sign';
      case 'carrier': case 'camper': return this.spoken ? null : 'visitor';
      case 'tow': return 'mechanic';
      default: return null;
    }
  }

  private positionTinsButton(): void {
    if (!this.tinsButton) return;
    const { x, y, width, height } = tinStakeRect(this.seen);
    const style = this.tinsButton.style;
    style.left = `${100 * (x - this.rect.x) / this.rect.w}%`;
    style.top = `${100 * (y - this.rect.y) / this.rect.h}%`;
    style.width = `${100 * width / this.rect.w}%`;
    style.height = `${100 * height / this.rect.h}%`;
  }

  /**
   * The siren's call, once its battery is in (the box itself is among the yard's things, scenes/refuge-room.ts): one
   * line that names the side, and the button that shows where its walkers will come round.
   */
  private sirenPanel(): HTMLElement | null {
    const armed = sirenForNight(this.state);
    if (!armed || !sirenPackFor(this.state.day)) return null;
    const { siren: s, sector } = S();
    return el('button', { class: 'siren-forecast', data: { armed: 'true', sirenRoute: armed },
      onClick: () => this.followTrail({ sector: armed, type: 'shambler' }) }, [
      el('strong', { text: fmt(s.tonight, { sector: sector[armed] }) }),
      el('span', { text: this.desktop ? line('Voir la porte', 'View door') : s.inspect }),
    ]);
  }

  private followTrail(trail: Trail, build?: DeviceTypeId): void {
    this.footprints = null;
    if (this.desktop) {
      this.setMode(build ? { kind: 'build', type: build } : { kind: 'idle' });
      const target = trail.approach === 'file' ? approachFrom(this.state.yard, trail).doors[0] : undefined;
      this.showDoor(target ?? trail.sector);
      return;
    }
    this.trail = trail;
    this.trailAt = this.time;
    this.inspectDriveway = false;
    this.mode = build ? { kind: 'build', type: build } : { kind: 'idle' };
    if (build) this.workOpen = this.doorsOpen = true;
    if (build && this.facing >= facingsOf(build)) this.facing = 0;
    this.placed = null;
    this.endPress();
    this.doorsOpen = true;
    this.ghostCache = null;
    audio.play('camera');
    this.refresh(true);
    this.root.querySelector<HTMLButtonElement>('.view-tools [data-trail]')?.focus({ preventScroll: true });
  }

  /** Fit the trail between the desk and the sidebar. On small screens the desk is outside the picture. */
  private frameRoutes(routes: readonly Cell[][]): void {
    if (!routes.length) return;
    const view = { ...this.view, zoom: 1 };
    const points = routes.flat().map(cell => project(view, cell.x + .5, cell.y + .5));
    // Keep the roof as a landmark, including on the tight crop along a single hedge.
    const house = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
    points.push({ x: house.x - 100, y: house.y - 200 }, { x: house.x + 100, y: house.y });
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const mobile = window.matchMedia('(max-width: 1024px)').matches;
    const w = mobile ? this.rect.w : YARD_CLEAR.right - YARD_CLEAR.left, h = mobile ? this.rect.h : YARD_CLEAR.bottom;
    this.zoom = Math.max(MIN_ZOOM, Math.min(1.05, (w - 96) / (right - left), (h - 120) / (bottom - top)));
    const centre = unproject(view, (left + right) / 2 + (mobile ? 0 : (this.rect.w - YARD_CLEAR.right - YARD_CLEAR.left) / (2 * this.zoom)),
      (top + bottom) / 2 + (this.rect.h - h) / (2 * this.zoom));
    this.cx = panLimit(centre.gx, GRID_W);
    this.cy = panLimit(centre.gy, GRID_H);
  }

  /** What the morning on the radio left for tonight: someone at a door, someone in the shed, where they will come from. */
  private radioBriefing(): HTMLElement | null {
    const s = S();
    const state = this.state;
    if (state.day !== LAST_NIGHT || !state.radio.call) return null;
    const name = s.radio.caller[state.radio.call.caller].split(',')[0] ?? '';
    const lines: HTMLElement[] = [];
    const ally = allyFor(state);
    if (ally) lines.push(el('div', { text: fmt(s.day.briefAlly, { name, sector: s.sector[ally.sector] }) }));
    if (guestOf(state)) lines.push(el('div', { text: fmt(state.shed === 'chained' ? s.day.briefShared : s.day.briefGuest, { name }) }));
    const lookout = lookoutFor(state);
    if (lookout) {
      if (lookout.rows.length === 0) lines.push(el('div', { text: s.day.briefLookoutNone }));
      else lines.push(approachReport('radio', lookout.rows, lookout.missed, state, () => this.yardPicture(),
        trail => this.followTrail(trail), this.trail, this.desktop));
    }
    return lines.length > 0 ? el('div', { class: 'radio-briefing' }, lines) : null;
  }

  /** What the baker in the shed said about tonight, if he said anything that matters today. */
  private briefing(brief: Briefing | null): HTMLElement | null {
    if (!brief) return null;
    const s = S();
    if (brief.kind === 'chief') {
      const c = brief.chief;
      // His own words first, as he said them in the shed. The figures are the small print.
      return pickUp(el('details', { class: 'evening-report held-read', data: { lying: 'baker' } }, [
        el('summary', { text: line('Le boulanger et le chef', 'The baker and the chief') }),
        el('div', { text: s.day.briefBaker + ' ' + s.voice.vo_baker_chief }),
        el('div', { class: 'brief-figures', text: fmt(s.day.briefChief, { every: decimalLabel(c.whistleEvery), haste: c.whistleHaste, secs: decimalLabel(c.whistleSeconds), radius: decimalLabel(c.auraRadius), aura: c.auraShield, self: c.selfShield }) }),
      ]));
    }
    return approachReport('baker', brief.sectors, 0, this.state, () => this.yardPicture(),
      trail => this.followTrail(trail), this.trail, this.desktop);
  }

  private readonly openDrill = (opener: HTMLButtonElement) => {
    if (this.drill) return;
    this.closeBuildWheel();
    this.endPress();
    const sector = this.trail?.sector ?? this.footprints?.track.sector ?? expectedSectors(this.state)[0] ?? 'portail';
    this.drill = new DrillPanel(this.state, sector, {
      decided: trail => {
        this.drill = null;
        this.followTrail(trail);
        this.root.querySelector<HTMLButtonElement>('.yard-jumps button')?.click();
      },
      gone: () => {
        // Still there: nothing was asked of it.
        if (this.drill) opener.focus({ preventScroll: true });
        this.drill = null;
        this.app.refreshPointer();
      },
    }, this.desktop);
  };

  private openGuide(opener: HTMLButtonElement): void {
    if (this.closeGuide) return;
    this.closeBuildWheel();
    this.endPress();
    const s = S();
    const title = el('h2', { text: s.day.guideTitle });
    title.id = 'yard-guide-title';
    const guide = this.desktop ? s.day : s.day.touch;
    const keys = { flip: dayKey('flip'), notebook: dayKey('notebook'), map: dayKey('map'), rotate: dayKey('rotate'), build: buildRow() };
    const sections = guide.guideSections.map(section => el('section', {}, [
      el('h3', { text: section.title }),
      el('dl', {}, section.controls.flatMap(({ gesture, action }) => [
        el('dt', {}, [el('kbd', { text: fmt(gesture, keys) })]), el('dd', { text: fmt(action, keys) }),
      ])),
    ]));
    // A touch screen has no hover preview. Bring the selected piece into the guide,
    // with its current orientation and the same price and capacity as the build menu.
    if (this.mode.kind === 'build') {
      const { type } = this.mode;
      const { name, desc } = s.device[type];
      const { cost, buildHours } = DEVICES[type];
      const { inventory } = this.state;
      const art = this.buildIcons.get(type)?.cloneNode();
      const shortage = this.buildShortage(type);
      sections.unshift(el('section', { class: 'yard-guide-piece' }, [
        art, el('h3', { text: name }), el('div', { text: desc }),
        el('div', { class: 'plan-price' }, [
          costLine(cost, inventory), durationLabel(buildHours),
          el('span', { class: shortage ? 'bad' : 'plan-covered',
            text: shortage || fmt(s.day.buildCapacity, { n: affordableCount(inventory, type, availableDaylight(this.state)) }) }),
        ]),
      ]));
    }
    const close = (): void => {
      putAway(dialog);
      this.closeGuide = null;
      this.root.inert = false;
      opener.focus({ preventScroll: true });
      this.app.refreshPointer();
    };
    const resume = el('button', { class: 'btn btn-primary', text: s.day.guideResume, onClick: close });
    const dialog = el('div', { class: 'modal yard-guide-overlay' }, [
      el('div', { class: 'yard-guide-sheet' }, [
        el('header', {}, [title, el('span', { text: s.night.paused })]),
        el('div', { class: 'yard-guide-sections' }, sections),
        el('footer', {}, [resume]),
      ]),
    ]);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', title.id);
    this.closeGuide = close;
    this.root.inert = true;
    bringBack(this.app.ui, dialog);
    this.app.refreshPointer();
    resume.focus();
  }

  /** The room of the house that is shown as pointed at: by its painting, or by its button on the roof. */
  private get houseRoomOver(): HTMLButtonElement | null {
    return this.mode.kind === 'idle' && !this.buildWheel ? this.overRoom ?? this.hoverHouse : null;
  }

  /** Each room of the house has its pane lit and its button on the roof, whichever side the yard is seen from. */
  private positionHouseRooms(): void {
    if (this.houseRooms.length) layHouseRooms(this.houseRooms, this.seen, this.rect, this.houseRoomOver, this.mode.kind !== 'idle');
  }

  private positionMailboxButton(): void {
    if (!this.mailboxButton) return;
    this.mailboxButton.hidden = this.mailShowing().length === 0;
    const { x, y, width, height } = mailboxPaper(this.seen);
    const style = this.mailboxButton.style;
    style.left = `${100 * (x - this.rect.x) / this.rect.w}%`;
    style.top = `${100 * (y - this.rect.y) / this.rect.h}%`;
    style.width = `${100 * width / this.rect.w}%`;
    style.height = `${100 * height / this.rect.h}%`;
  }

  /** The papers still sticking out of the box: her note until it is read, the slip while it is not unfolded. */
  private mailShowing(): MailboxPaper[] {
    const showing: MailboxPaper[] = [];
    if (this.wifeNote && !this.wifeNote.open && !carriesWifeNote(this.state)) showing.push('breadNote');
    if (this.deliverySlip?.hidden) showing.push('slip');
    return showing;
  }

  private overDeliverySlip(pointer: Pointer): boolean {
    if (this.mailShowing().length === 0) return false;
    const paper = mailboxPaper(this.view);
    return pointer.x >= paper.x - 2 && pointer.x <= paper.x + paper.width + 2
      && pointer.y >= paper.y - 2 && pointer.y <= paper.y + paper.height + 2;
  }

  /**
   * The slip as it is held, written again whenever the day moves under it. Its front: the Post's heading, what the
   * postwoman wrote, and the box at its foot, which can be signed (the wrong turn, once). Its back: the small print,
   * which is the criterion of night 5. A press on the paper turns it over. What Hugo makes of each face is told at the
   * foot of the screen, not written on the paper; under it, the lines of the same two gestures, and what signing costs.
   */
  private fillSlip(): void {
    const slip = this.deliverySlip;
    if (!slip) return;
    const s = S().registeredLetter;
    const state = this.state;
    const { side, signed, thought } = this.slipFace;
    const turned = slip.dataset.side !== undefined && slip.dataset.side !== side;
    const putAway = el('button', { class: 'lived-leave', text: s.putAway, onClick: () => this.putSlipAway() });
    putAway.setAttribute('aria-label', s.putAway);
    const turn = el('button', { class: 'slip-turn', onClick: () => this.turnDeliverySlip(side === 'back' ? 'front' : 'back') });
    turn.setAttribute('aria-label', s.turn);
    const front = quoted(s.notice), back = quoted(s.back);
    const told = (text: string | null | false, kind = '') => text ? el('p', { class: kind, text }) : null;
    // The keys have these gestures on the paper itself: the lines are for the pointer, and for whoever wonders what to press.
    const act = (gesture: HTMLButtonElement, name: string, text: string) => {
      const line = el('button', { text, disabled: gesture.disabled, data: { act: name }, onClick: () => gesture.click() });
      line.tabIndex = -1;
      return line;
    };
    const acts = (...lines: (HTMLElement | null)[]) => {
      const row = el('div', { class: 'paper-acts' }, lines);
      row.setAttribute('aria-hidden', 'true');
      return row;
    };
    let paper: HTMLElement;
    let story: (HTMLElement | null)[];
    if (side === 'back') {
      paper = slipPaper(true, [turn, el('p', { class: 'slip-small-print', text: back.written })]);
      story = [told(signed && s.signDone), told(back.told), told(thought && s.thought, 'paper-said'), acts(act(turn, 'turn', s.turn))];
    } else {
      const cost = fmt(s.sign, { duration: durationLabel(SIGN_SLIP_HOURS) });
      const sign = slipSigned(state) ? null : el('button', { class: 'slip-sign', disabled: !canSignSlip(state), onClick: () => this.signDeliverySlip() });
      sign?.setAttribute('aria-label', cost);
      paper = slipPaper(false, [
        turn,
        el('strong', { class: 'slip-title', text: s.slip }),
        // Whom it is for, still legible; whom it is from, where the painting has the ink run.
        el('div', { class: 'slip-names' }, [
          el('span', {}, [s.recipient, el('b', { text: 'M. Hugo' })]),
          el('span', { text: s.sender }),
        ]),
        el('p', { class: 'slip-written', text: front.written }),
        el('div', { class: 'slip-box' }, [el('span', { text: s.signature }), sign ?? el('span', { class: 'slip-signature', text: 'Hugo' })]),
      ]);
      story = [told(slipDried(state) && s.dried), told(front.told), told(slipSigned(state) && s.signTried),
        acts(act(turn, 'turn', s.turn), sign && act(sign, 'sign', cost))];
    }
    if (turned) paper.classList.add('paper-turns');
    slip.dataset.side = side;
    slip.replaceChildren(putAway, el('div', { class: 'paper-stage' }, [paper]), el('div', { class: 'paper-foot' }, story));
    this.fitSlip();
  }

  private readonly refitSlip = (): void => this.fitSlip();

  /** The slip is drawn as large as the screen has room for. */
  private fitSlip(): void {
    const stage = this.deliverySlip?.querySelector<HTMLElement>('.paper-stage');
    const paper = stage?.querySelector<HTMLElement>('.hand-paper');
    if (stage && paper && this.deliverySlip?.open) fitPaper(stage, paper);
  }

  /** Put the slip back in the box, whoever asks (its way out, Escape, a press beside it): it shows there again once it has left the hand. */
  private putSlipAway(): void {
    const slip = this.deliverySlip;
    if (!slip || slip.hidden) return;
    if (slip.open) return putPaperDown(slip, () => this.putSlipAway());
    slip.hidden = true;
    window.removeEventListener('resize', this.refitSlip);
    this.slipFace = { side: 'front', signed: false, thought: false };
    this.fillSlip();
    if (slipBackRead(this.state) && this.markOf('slip')) this.refresh();
    this.positionMailboxButton();
    this.mailboxButton?.focus({ preventScroll: true });
  }

  /** Hold the slip up over the yard. Under her note, when both come out of the box at once. */
  private holdSlip(): void {
    const slip = this.deliverySlip;
    if (!slip || !slip.isConnected) return;
    slip.hidden = false;
    // Moved with the desk built again, it is no longer held: it is held again.
    slip.removeAttribute('open');
    slip.showModal();
    window.addEventListener('resize', this.refitSlip);
    this.fitSlip();
  }

  /** Reading either face takes no daylight. The back is kept in the notebook from its first reading, with what Hugo thinks of it. */
  private turnDeliverySlip(side: 'front' | 'back'): void {
    const first = side === 'back' && !slipBackRead(this.state);
    if (first) {
      this.app.state = turnSlip(this.state);
      this.app.save();
    }
    this.slipFace = { side, signed: false, thought: first };
    audio.play('letter_fold', .38);
    this.fillSlip();
    this.deliverySlip?.querySelector<HTMLButtonElement>('.slip-turn')?.focus({ preventScroll: true });
  }

  /** The wrong turn: a quarter of an hour, and the slip turns itself over to say why. */
  private signDeliverySlip(): void {
    const before = this.state;
    const next = signSlip(before);
    if (next === before) return;
    this.app.state = next;
    this.app.save();
    this.slipFace = { side: 'back', signed: true, thought: !slipBackRead(before) };
    audio.play('letter_fold', .5);
    this.refresh();
    this.deliverySlip?.querySelector<HTMLButtonElement>('.slip-turn')?.focus({ preventScroll: true });
  }

  /** One gesture takes out everything the box holds: each paper opens in its own place. */
  private openMailbox(): void {
    const showing = this.mailShowing();
    if (showing.length === 0) return;
    // The slip first, so that her note is held over it: put back, the slip is under it.
    const slip = showing.includes('slip') ? this.deliverySlip : null;
    const note = showing.includes('breadNote') ? this.wifeNote : null;
    if (slip) this.holdSlip();
    if (note) {
      note.open = true;
      // Under her note the slip is only a paper: its way out and its story wait until it is the one held.
      if (slip) {
        slip.dataset.under = '';
        const put = (): void => { if (note.open) return; delete slip.dataset.under; note.removeEventListener('toggle', put); };
        note.addEventListener('toggle', put);
      }
    }
    this.positionMailboxButton();
    audio.play('letter_fold', .50);
    // Her note is held up to the screen and takes the focus with it; the slip alone gets it otherwise.
    if (!showing.includes('breadNote')) this.deliverySlip?.querySelector<HTMLButtonElement>('.slip-turn')?.focus({ preventScroll: true });
  }

  private showDeviceInfo(type: DeviceTypeId): void {
    const s = S();
    const def = DEVICES[type];
    const shortage = this.buildShortage(type);
    if (this.desktop) {
      this.info.replaceChildren(desktopPrice(type, s.device[type].name, costLine(def.cost, this.state.inventory),
        durationLabel(def.buildHours), shortage ? undefined : clockLabel(this.state.hoursLeft - def.buildHours)));
    } else this.info.replaceChildren(
      el('b', { text: s.device[type].name }),
      s.device[type].desc,
      el('div', {}, [costLine(def.cost, this.state.inventory), el('span', { class: 'muted', text: `  ·  ${durationLabel(def.buildHours)}` })]),
    );
    if (shortage) this.info.append(el('div', { class: 'bad', text: shortage }));
  }

  private buildShortage(type: DeviceTypeId): string {
    const def = DEVICES[type];
    const s = S();
    const missing = describeCost(missingFor(this.state.inventory, def.cost));
    const timeShort = def.buildHours - availableDaylight(this.state);
    return [
      missing && fmt(s.err.cannot_afford, { list: missing }),
      timeShort > 1e-9 && fmt(s.err.missingDaylight, { duration: durationLabel(timeShort) }),
    ].filter(Boolean).join(' · ');
  }

  private setManagement(open: boolean): void {
    this.doorsOpen = open;
    if (open && this.atGate()) this.refresh();
    const panel = this.root.querySelector<HTMLElement>('#yard-management')!;
    const home = this.root.querySelector<HTMLButtonElement>('.yard-home')!;
    const returnFocus = panel.contains(document.activeElement);
    panel.classList.toggle('comes-down', open);
    panel.hidden = !open;
    home.setAttribute('aria-expanded', String(open));
    if (open && home.matches(':focus-visible')) panel.querySelector('button')?.focus({ preventScroll: true });
    if (!open) {
      this.inspectDoor(null);
      if (returnFocus) home.focus({ preventScroll: true });
    }
  }

  private inspectDoor(sector: SectorId | null): void {
    this.panelDoor = sector;
    this.updateInfo();
  }

  private showDoor(sector: SectorId, audible = true): void {
    if (audible) this.clearTrail();
    const view = cameraView(sector, this.rect, this.zoom);
    this.endPress();
    if (audible) audio.play('camera');
    if (this.rot !== view.rot) {
      this.rot = view.rot;
      this.refreshBuildArt();
    }
    this.cx = view.cx;
    this.cy = view.cy;
    this.travel();
    this.ghostCache = null;
    this.updateHover(this.app.pointer, true, sector);
  }

  private doorRepairLabel(gain: number): string {
    const s = S().day;
    return `${fmt(s.doorRepair, { hp: gain })} · ${durationLabel(BARRICADE.repairHours)}`;
  }

  private reinforceButton(sector: SectorId): HTMLButtonElement {
    const { day: s, sector: sectorNames } = S();
    const button = doorActionButton(
      reinforceIcon,
      `${s.doorReinforce} · ${sectorNames[sector]}`,
      `${s.doorReinforce} · ${describeCost(BARRICADE.reinforceCost)} · ${durationLabel(BARRICADE.reinforceHours)}`,
      () => this.workOnDoor(sector, true, true),
    );
    this.reinforceButtons.set(sector, button);
    for (const event of ['mouseenter', 'mouseleave', 'focus', 'blur']) {
      button.addEventListener(event, () => this.updateInfo());
    }
    return button;
  }

  private get inspectedDoor(): SectorId | null {
    return this.panelDoor ?? (this.mode.kind === 'idle' ? this.hoverDoor : null);
  }

  private drivewayMark(pointer: Pointer) {
    if (!this.inspectDriveway || !this.departure.impacts.length) return;
    const reach = 18 * STAGE_W / this.app.canvas.getBoundingClientRect().width;
    let closest = reach;
    let id: number | undefined;
    for (const { before } of this.departure.impacts) {
      const point = project(this.view, before.x + .5, before.y + .5);
      const distance = Math.hypot(point.x - pointer.x, point.y - pointer.y);
      if (distance < closest) {
        closest = distance;
        id = before.id;
      }
    }
    return id ?? this.departure.impacts.find(hit => hit.before.id === this.hoverDevice?.id)?.before.id;
  }

  private openDriveway(deviceId?: number): void {
    if (this.clearance || !this.departure.impacts.length) return;
    this.endPress();
    this.clearance = new ClearDriveway(this.state, this.options.inspectDriveway, deviceId, {
      decided: choice => {
        this.clearance = null;
        this.hoverDevice = null;
        this.placed = null;
        this.apply(ok(choice.state), choice.target ? line('Défense déplacée', 'Defense moved') : S().day.dismantled, choice.target ? 'build' : 'click',
          { kind: choice.target ? 'move' : 'dismantle', type: choice.type });
      },
      gone: () => {
        this.clearance = null;
        this.app.refreshPointer();
        this.info.querySelector<HTMLButtonElement>('.driveway-work')?.focus({ preventScroll: true });
      },
    });
  }

  private appendCoverageWarning(): void {
    if (this.desktop) return;
    const lost = SECTOR_IDS.filter(sector => this.committed.cover[sector] > 0 && !this.preview.cover[sector]);
    if (!lost.length) return;
    const s = S();
    const warning = !this.batchRepair && this.mode.kind === 'dismantle' && this.hoverDevice && isTrap(this.hoverDevice.type)
      ? s.day.noTrapLeft : s.day.losesCover;
    this.info.append(el('div', {
      class: 'plan-warning plan-detour',
      text: [warning, ...lost.map(sector => s.sector[sector])].join(' · '),
    }));
  }

  /** Focus previews the batch. A hammer over one site shows the price of the mouse click
   * and leaves the batch bound to the focused button. */
  private get batchRepair() {
    return this.aimingRepair ? null : this.repairPreview;
  }

  private workPrice(work: string, bill: Cost, hours: number, after: GameState | null): HTMLElement {
    return el('div', { class: 'plan-price' }, [
      work, costLine(bill, this.state.inventory), el('time', { text: durationLabel(hours) }),
      after && el('span', { class: 'plan-end', text: fmt(S().day.buildEnd, { time: clockLabel(after.hoursLeft) }) }),
    ]);
  }

  private repairHint(): HTMLElement {
    if (!this.workOpen) return el('div', { class: 'muted', text: line(
      'Clic pour examiner · Maj + clic pour réparer', 'Click to inspect · Shift + click to repair') });
    const s = S().day;
    const hint = el('div', { class: 'repair-hint' }, [
      el('span', { text: s.repairHint }),
      el('span', { text: s.releaseRepair }),
    ]);
    if (this.repairPreview) {
      const { bill, elapsed, devices } = this.repairPreview;
      hint.append(el('div', { class: 'muted plan-price keyboard-repair' }, [
        line('Entrée', 'Enter') + ' · ' + fmt(s.repairAll, { n: devices.size }), costLine(bill), durationLabel(elapsed),
      ]));
    }
    return hint;
  }

  private appendDrivewayNote(note = drivewayNote(this.departure, this.nextDeparture)) {
    this.impactPreview = note?.changes ?? [];
    // The magnifier keeps this warning next to the release instruction.
    if (note?.danger && this.drag?.loupe && this.mode.kind === 'build') return;
    if (note) this.info.append(el('div', { class: note.danger ? 'plan-warning' : 'muted', text: note.text }));
  }

  private get reviewingDriveway() {
    return this.carHover || this.hoverCar || (this.inspectDriveway && !this.inspectedCard && !this.repairPreview);
  }

  private updateInfo(): void {
    this.previewCost();
    this.fillInfo();
    if (this.desktop) this.positionQuote(this.app.pointer);
  }

  private positionQuote(pointer: Pointer) {
    const plan = this.drag?.plan;
    const row = plan ? [...plan.posts, ...plan.gaps] : this.placed?.row ?? [];
    this.quoteAt = positionYardQuote(this.info, pointer,
      !!(this.inspectedCard || this.panelDoor || this.overThing || this.overRoom || this.carHover || this.inspectDriveway), {
        row: row.map(at => project(this.view, at.x + .5, at.y + .5)), held: this.quoteAt,
        panel: this.root.querySelector<HTMLElement>('#yard-management:not([hidden])'),
        label: this.overThing?.node.querySelector<HTMLElement>('.yard-mark') ?? null,
      });
  }

  private fillInfo(): void {
    const s = S();
    const controls = HOVERS?.matches === false ? s.day.touch : s.day;
    const quote = this.previewWork();
    this.repairReady = !!quote?.ok;
    this.impactPreview = [];
    this.info.classList.remove('yard-plan', 'yard-inspection', 'moped-aim');
    this.refundTag.hidden = true;
    this.previewHp = undefined;
    this.reinforcementPreview = null;
    if (this.drag?.loupe && this.mode.kind !== 'build') {
      // The close view already names the piece and shows its condition. Keep
      // the entire quote above it, without a scroll under the held finger.
      const d = this.hoverDevice;
      this.info.classList.add('yard-plan');
      if (!d) this.info.replaceChildren(line('Glissez doucement pour viser une case.', 'Slide slowly to aim at a tile.'));
      else if (this.mode.kind === 'dismantle') {
        const back = daylightRefund(d, this.state);
        this.info.replaceChildren(el('div', { class: 'plan-price' }, [
          s.day.refund, costLine(refundOf(d, this.state.day), undefined, '+'), back ? '+' + durationLabel(back) : null,
        ]), this.routePreviewNote(this.change));
      } else if (this.quickRepair) {
        const repair = repairDevice(this.state, d.id);
        this.info.replaceChildren(el('div', { class: 'plan-price' }, [
          line('Réparation', 'Repair'), costLine(repairCostOf(d.type), this.state.inventory), durationLabel(DEVICES[d.type].buildHours / 2),
        ]), repair.ok ? fmt(s.day.buildEnd, { time: clockLabel(repair.value.hoursLeft) }) : yardErrorText(repair.error));
      } else {
        const tally = tallyOf(this.state, d);
        this.info.replaceChildren(tally ? deviceRecord(d, tally) : s.device[d.type].desc);
      }
      this.appendDrivewayNote();
      return;
    }
    if (this.reviewingDriveway) {
      const { impacts } = this.departure;
      this.info.classList.add('yard-plan');
      this.info.replaceChildren(
        el('b', { text: line('Allée', 'Driveway') + ' · ' + exitLabel(this.departure) }),
        el('div', { class: impacts.length ? 'plan-warning' : 'plan-covered',
          text: [impactNames(impacts), lostTrapWarning(this.committed.cover, this.departureCover)]
            .filter(Boolean).join(' · ') || line('Passage libre', 'Driveway clear') }),
      );
      if (this.hoverCar && !this.inspectDriveway) {
        const late = this.root.querySelector<HTMLButtonElement>('.take-car')?.disabled;
        this.info.append(el('div', { class: 'muted', text: (shedInYard(this.state) ? line('La remise attend', 'Check the shed first')
          : late ? line('Trop tard pour sortir', 'Too late to leave') : s.day.takeCar)
          + line(' · Maj + clic pour klaxonner', ' · Shift + click to honk') }));
      }
      if (this.inspectDriveway) {
        const more = impacts.length > 0;
        const button = el('button', { class: 'driveway-work',
          text: more ? line('Dégager', 'Clear path') : line('Carte', 'Map'),
          onClick: () => more ? this.openDriveway() : goMap(this.app, this.options.inspectDriveway) });
        if (more) button.setAttribute('aria-haspopup', 'dialog');
        this.info.append(button);
      }
      return;
    }
    if (this.inspectedCard) {
      this.showDeviceInfo(this.inspectedCard);
      return;
    }
    if (this.batchRepair) {
      const { bill, elapsed, left, after } = this.batchRepair;
      this.info.classList.add('yard-plan');
      this.info.replaceChildren(
        el('b', { text: s.day.repairPreview }),
        this.workPrice(S().day.repair, bill, elapsed, after),
      );
      this.appendCoverageWarning();
      if (left > 0) this.info.append(el('div', { class: 'muted', text: fmt(s.day.repairPreviewLeft, { n: left }) }));
      this.appendDrivewayNote();
      return;
    }
    const sector = this.inspectedDoor;
    // The house pointed at, or one of its rooms under the focus: its name, what waits in there, and how it is entered.
    const room = this.houseRoomOver;
    if (room) {
      const [name, hint] = ['strong', 'small:not([hidden])'].map(part => room.querySelector(part)?.textContent ?? '');
      this.info.replaceChildren(el('b', { text: name ?? '' }), hint ?? '', el('div', { class: 'muted', text: line('Cliquer sur la maison pour entrer', 'Click the house to step in') }));
      return;
    }
    // Something lying in the yard, pointed at or under the focus: nothing is written on the picture, it is named here.
    if (this.overThing) {
      if (this.overThing.node.dataset.lying === 'moped') this.info.classList.add('moped-aim');
      this.info.replaceChildren(el('b', { text: this.overThing.name }), this.overThing.said, el('div', { class: 'muted', text: this.overThing.how }));
      return;
    }
    if (this.hoverMail) {
      this.info.replaceChildren(el('b', { text: this.mailShowing().includes('breadNote') ? s.bakery.mailbox : s.registeredLetter.slip }), s.registeredLetter.readSlip);
      return;
    }
    if (this.hoverWhistle) {
      this.info.replaceChildren(el('b', { text: line('Le sifflet du Chef', 'The Chief’s whistle') }), line('Cliquer pour examiner', 'Click to examine'));
      return;
    }
    if (this.hoverInvoice && this.invoice) {
      this.info.replaceChildren(el('b', { text: this.invoice.label }), line('Cliquer pour lire', 'Click to read'));
      return;
    }
    if (this.hoverKindling && this.bakerVisit) {
      this.info.replaceChildren(el('b', { text: this.bakerVisit.label }), line('Cliquer pour examiner', 'Click to examine'));
      return;
    }
    if (this.hoverTins) {
      this.info.replaceChildren(el('b', { text: s.rattle.title }), tinsBack(this.state) ? s.rattle.back : s.rattle.stake);
      return;
    }
    if (this.hoverWreck) {
      const pass = this.state.lastNight?.moped;
      this.info.replaceChildren(el('b', { text: line('Épave de la mob', 'Moped wreck') }),
        epicFlag(this.state, 'wreckSeen') ? (pass ? mopedResult(pass) : line('La roue ne tourne plus.', 'The wheel has stopped.'))
          : line('Cliquer pour examiner', 'Click to examine'));
      return;
    }
    if (sector) {
      const door = this.state.yard.barricades[sector];
      const reinforcing = this.reinforceButtons.get(sector)?.matches(':hover, :focus');
      const work = reinforcing ? reinforceBarricade(this.state, sector) : repairBarricade(this.state, sector);
      this.repairReady = !reinforcing && work.ok;
      const hp = work.ok ? work.value.yard.barricades[sector].hp : undefined;
      if (reinforcing) this.reinforcementPreview = work.ok ? sector : null;
      else this.previewHp = hp;
      this.info.replaceChildren(
        el('b', { text: fmt(s.day.door, { sector: s.sector[sector] }) }),
        hp === undefined ? `${door.hp} / ${barricadeMaxHp(door.level)}` : fmt(s.day.repairHp, { from: door.hp, to: hp }),
      );
      if (reinforcing) {
        this.info.classList.add('yard-plan');
        this.info.append(this.workPrice(s.day.doorReinforce, BARRICADE.reinforceCost, BARRICADE.reinforceHours, work.ok ? work.value : null));
      } else if (door.hp < barricadeMaxHp(door.level)) {
        this.info.classList.add('yard-plan');
        this.info.append(this.workPrice(s.day.repair, { wood: 1 }, BARRICADE.repairHours, work.ok ? work.value : null));
        if (this.hoverDoor === sector && this.mode.kind === 'idle' && (work.ok || !this.workOpen)) this.info.append(this.repairHint());
      } else if (this.hoverDoor === sector && this.mode.kind === 'idle' && door.level === 0) {
        this.info.append(el('div', { class: 'muted', text: line('Voir le renfort', 'Inspect reinforcement') }));
      }
      if (!work.ok && (reinforcing || door.hp < barricadeMaxHp(door.level))) this.info.append(el('div', { class: 'bad', text: yardErrorText(work.error) }));
      if (this.showRoutes && this.mode.kind !== 'build' && this.committed.byDoor[sector].traffic.size === 0) {
        this.info.append(el('div', { class: 'muted', text: s.day.noDoorPaths }));
      }
      if (this.panelDoor && !VISIBLE_DOORS[this.rot].includes(sector)) {
        this.info.append(el('div', { class: 'muted', text: fmt(s.day.showDoorHint, { sector: s.sector[sector] }) }));
      }
      return;
    }
    if (this.mode.kind === 'build') {
      const type = this.mode.type, def = DEVICES[type];
      this.info.classList.add('yard-plan');
      if (this.placed) {
        const { count, hours, cost } = this.placed;
        const text = count > 1 ? fmt(s.day.fenceRow, { n: count }) : fmt(s.day.placed, { name: s.device[type].name });
        this.info.replaceChildren(el('div', { class: 'plan-price plan-done' }, [
          el('b', { text }), costLine(cost), el('time', { text: durationLabel(hours) }),
        ]));
        this.appendDrivewayNote(this.placed.note);
        return;
      }
      const { ghost, problem, after } = this.currentGhost();
      const draft = this.drag?.plan;
      const plan = draft?.posts.length ? draft : null;
      const bill = plan && buildBill(plan.start, plan.after);
      const finish = plan?.after ?? (problem ? null : after);
      const name = bill && bill.count > 1 ? fmt(s.day.fencePlan, { n: bill.count }) : s.device[type].name;
      const cost = costLine(bill?.cost ?? def.cost, this.state.inventory);
      const time = durationLabel(bill?.hours ?? def.buildHours);
      this.info.replaceChildren(this.desktop
        ? desktopPrice(type, name, cost, time, finish ? clockLabel(finish.hoursLeft) : undefined)
        : el('div', { class: 'plan-price' }, [
            el('b', { text: name }), cost, el('time', { text: time }),
            finish && el('span', { class: 'plan-end', text: fmt(s.day.buildEnd, { time: clockLabel(finish.hoursLeft) }) }),
          ]));
      if (plan) {
        if (!this.hover) {
          this.info.append(el('div', { class: 'plan-cancel plan-warning', text: s.day.fenceOutside }));
          return;
        }
        this.info.append(el('div', { class: 'plan-confirm', text: s.day.fenceConfirm }));
        const gaps = plan.gaps.length;
        if (gaps) {
          const label = gaps === 1 ? s.day.fenceGap : fmt(s.day.fenceGaps, { n: gaps });
          const text = plan.problem ? label + ' · ' + yardErrorText(plan.problem) : label;
          this.info.append(el('div', { class: plan.stopped ? 'bad' : 'plan-warning', text }));
        }
      } else {
        const warning = this.buildShortage(type) || (problem && yardErrorText(problem));
        if (warning) {
          this.info.append(el('div', { class: 'bad', text: warning }));
          return;
        }
        if (!ghost) {
          if (this.desktop) return;
          this.info.append(el('div', { class: 'muted', text: def.blocks ? controls.dragHint : fmt(controls.turnHint, { rotate: dayKey('rotate') }) }));
          return;
        }
      }
      if (this.desktop) {
        this.appendDrivewayNote(drivewayNote(this.departure, this.nextDeparture, plan?.posts.at(-1) ?? ghost ?? undefined));
        return;
      }
      if (isTrap(type) && ghost) {
        if (this.trail && this.trailPreview) {
          const coverage = routeCoverage(ghost, this.trailPreview);
          const track = trailTarget(this.trail, this.trailPreview);
          const label = coverage === 'covered' ? line('À portée', 'In range')
            : coverage === 'blocked' ? line('Accès bloqué', 'Path blocked') : line('Hors de portée', 'Out of range');
          this.info.append(el('div', {
            class: coverage === 'covered' ? 'plan-covered' : 'plan-warning',
            text: track + ' · ' + label,
          }));
        } else {
          const coverage = deviceCoverage(ghost, this.committed);
          this.info.append(el('div', {
            class: coverage.covered ? 'plan-covered' : 'plan-warning',
            text: coverage.text,
          }));
        }
      } else if (this.showRoutes && (!bill || this.change)) this.info.append(this.routePreviewNote(this.change));
      else if (!bill) this.info.append(el('div', { class: 'muted', text: controls.dragHint }));
      if (def.blocks) this.appendCoverageWarning();
      this.appendDrivewayNote(drivewayNote(this.departure, this.nextDeparture, plan?.posts.at(-1) ?? ghost ?? undefined));
      return;
    }
    const device = this.hoverDevice;
    if (device) {
      this.info.classList.add('yard-inspection');
      const def = DEVICES[device.type];
      const hp = healthLabel(device.hp);
      const repairing = this.mode.kind === 'idle' && this.quickRepair;
      const lines: HTMLElement[] = [
        el('div', { class: 'plan-price' }, [
          el('b', { text: s.device[device.type].name }),
          device.broken && el('span', { class: 'bad', text: s.day.broken }),
          el('span', { class: 'device-hp', text: repairing && quote?.ok
            ? fmt(s.day.repairHp, { from: hp, to: def.maxHp }) : `${hp} / ${def.maxHp}` }),
        ]),
      ];
      if (repairing && quote) {
        this.info.classList.add('yard-plan');
        lines.push(this.workPrice(S().day.repair, repairCostOf(device.type), def.buildHours / 2, quote.ok ? quote.value : null));
        lines.push(quote.ok ? this.repairHint() : el('div', { class: 'bad', text: yardErrorText(quote.error) }));
        if (quote.ok && device.broken && def.blocks && this.showRoutes) lines.push(this.routePreviewNote(this.change));
      }
      const tally = tallyOf(this.state, device);
      if (tally) lines.push(el('div', { class: tally.fired === 0 ? 'tally silent' : 'tally', text: deviceRecord(device, tally) }));
      const fresh = isFresh(device, this.state.day);
      const refund = refundOf(device, this.state.day);
      const timeBack = daylightRefund(device, this.state);
      const timeText = timeBack > 0 ? ` · +${durationLabel(timeBack)}` : '';
      if (!repairing && !this.desktop) lines.push(el('div', {}, [`${s.day.dismantle} → ${s.day.refund} `, costLine(refund), timeText]));
      if (this.mode.kind === 'dismantle') {
        const point = project(this.view, device.x + 0.5, device.y + 0.5);
        this.refundTag.replaceChildren(costLine(refund, undefined, '+'), timeText);
        this.refundTag.hidden = false;
        const left = point.x < this.rect.x + this.rect.w / 2;
        this.refundTag.style.left = `${100 * (point.x - this.rect.x + (left ? 16 : -16)) / this.rect.w}%`;
        this.refundTag.style.top = `${100 * Math.max(18, Math.min(this.rect.h - 18, point.y - this.rect.y - 10 * this.zoom)) / this.rect.h}%`;
        this.refundTag.style.transform = left ? 'translateY(-50%)' : 'translate(-100%, -50%)';
        if (this.showRoutes && def.blocks && !device.broken && this.preview.traffic.has(idx(device.x, device.y))) {
          lines.push(el('div', { class: 'tally silent', text: s.day.dismantleGap }));
        }
        if (this.showRoutes && def.blocks && !device.broken) lines.push(this.routePreviewNote(this.change));
      }
      if (fresh && !this.desktop) lines.push(el('div', { class: 'tally', text: s.day.freshNote }));
      if (!repairing && HOVERS?.matches && this.mode.kind === 'idle') lines.push(el('div', { class: 'muted', text: fmt(s.day.placedTurnHint, { rotate: dayKey('rotate') }) }));
      this.info.replaceChildren(...lines);
      this.appendCoverageWarning();
      this.appendDrivewayNote();
      return;
    }
    if (this.footprints && this.mode.kind === 'idle') {
      const { type, sector } = this.footprints.track;
      this.info.replaceChildren(el('b', { text: s.enemy[type] + ' · ' + s.sector[sector] }),
        el('div', { text: this.footprints.previousAttempt
          ? line('En blanc, les pas de l’essai précédent.', 'White tracks show your previous attempt.')
          : line('En blanc, les pas de la nuit passée.', 'White tracks show last night’s steps.') }));
      return;
    }
    if (this.trail && this.trailPreview && this.mode.kind === 'idle') {
      const label = this.trail.approach === 'file' ? line('Essai à blanc', 'Practice run') : line('Depuis la haie', 'From the hedge');
      this.info.replaceChildren(el('b', { text: label + ' · ' + s.sector[this.trail.sector] }),
        el('div', { text: trailCaption(this.trail, this.trailPreview) }));
      if (this.trail.approach === 'file') this.info.append(drillButton(this.openDrill, true));
      return;
    }
    if (this.desktop && this.mode.kind === 'idle') {
      this.info.replaceChildren();
      return;
    }
    const hint = this.mode.kind === 'dismantle' ? controls.dismantleHint : controls.selectHint;
    const tip = el('span', { class: this.mode.kind === 'idle' ? 'muted yard-tip' : 'muted', text: hint });
    if (this.state.day === 1 && this.mode.kind === 'idle') tip.append(drillButton(this.openDrill, true));
    this.info.replaceChildren(tip);
  }

  private openBuildWheel(pointer: Pointer): void {
    const s = S();
    const radius = 142, gap = 8, bar = this.desktop && this.app.noted ? 122 : 57;
    // Whole on the screen, below the bar (the stocks that pay for a piece are read while it is chosen) and below a note.
    const cx = Math.max(this.rect.x + gap + radius, Math.min(this.rect.x + this.rect.w - gap - radius, pointer.x));
    const cy = Math.max(this.rect.y + bar + gap + radius, Math.min(this.rect.y + this.rect.h - gap - radius, pointer.y));
    const layer = el('div', { class: 'build-wheel-layer' });
    if (this.desktop) {
      layer.classList.add('from-pointer');
      // It comes up where what Hugo says is written.
      layer.classList.toggle('at-head', cy - radius < 200);
      layer.style.setProperty('--from-x', `${pointer.x}px`);
      layer.style.setProperty('--from-y', `${pointer.y}px`);
      // As far as the corners of the price below the dial.
      layer.style.setProperty('--reach', `${Math.ceil(Math.hypot(pointer.x - cx, pointer.y - cy)) + 260}px`);
    }
    const wheel = el('div', { class: 'build-wheel', style: {
      left: `${cx - radius}px`, top: `${cy - radius}px`, width: `${2 * radius}px`, height: `${2 * radius}px`,
    } });
    wheel.setAttribute('role', 'group');
    wheel.setAttribute('aria-label', s.day.build);
    const preview = el('div', { class: 'wheel-preview', style: {
      left: `${cx - radius}px`,
      ...(cy + radius + 100 <= this.rect.y + this.rect.h ? { top: `${cy + radius + 4}px` } : { bottom: `${STAGE_H - cy + radius + 4}px` }),
    } });
    preview.id = 'yard-wheel-preview';
    preview.hidden = true;
    const inspect = (button: HTMLButtonElement, type?: DeviceTypeId): void => {
      wheel.querySelector('.inspected')?.classList.remove('inspected');
      button.classList.add('inspected');
      preview.hidden = !type;
      if (!type) return;
      const def = DEVICES[type];
      const shortage = this.buildShortage(type);
      const count = affordableCount(this.state.inventory, type, availableDaylight(this.state));
      preview.replaceChildren(
        el('div', { class: 'wheel-price' }, [
          el('strong', { text: s.device[type].name }), costLine(def.cost, this.state.inventory),
          el('time', { text: durationLabel(def.buildHours) }),
        ]),
        el('div', { class: shortage ? 'bad' : '', text: shortage || fmt(s.day.buildCapacity, { n: count }) }),
      );
    };
    for (const [i, type] of DEVICE_TYPE_IDS.entries()) {
      const bearing = i * 360 / DEVICE_TYPE_IDS.length;
      const angle = bearing * Math.PI / 180;
      const selected = this.mode.kind === 'build' && this.mode.type === type;
      const count = affordableCount(this.state.inventory, type, availableDaylight(this.state));
      const button = el('button', {
        class: `wheel-choice ${selected ? 'sel' : ''} ${count ? '' : 'poor'}`,
        style: { left: `${radius + 90 * Math.sin(angle)}px`, top: `${radius - 90 * Math.cos(angle)}px` },
        onClick: () => this.setMode({ kind: 'build', type }),
      }, [el('span', { class: 'wheel-piece' }, [
        this.buildIcons.get(type)?.cloneNode(true),
        el('span', {}, [el('kbd', { text: buildLabel(i) }), s.device[type].name]),
      ])]);
      button.style.setProperty('--bearing', `${bearing}deg`);
      button.setAttribute('aria-label', s.device[type].name);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-describedby', preview.id);
      button.addEventListener('mouseenter', () => inspect(button, type));
      button.addEventListener('focus', () => inspect(button, type));
      wheel.append(button);
    }
    const hand = el('button', { class: 'wheel-hand', text: s.day.freeHand, onClick: () => this.setMode({ kind: 'idle' }) });
    hand.addEventListener('mouseenter', () => inspect(hand));
    hand.addEventListener('focus', () => inspect(hand));
    wheel.append(hand);
    wheel.addEventListener('keydown', event => {
      const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Tab'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const buttons = Array.from(wheel.querySelectorAll('button'));
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey);
      buttons[(current + (back ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    });
    layer.append(wheel, preview);
    layer.addEventListener('click', event => {
      if (!(event.target instanceof Element && event.target.closest('button'))) this.closeBuildWheel();
    });
    // Windows delivers the opening click's contextmenu after pointerup, over the new wheel.
    let closeOnContextMenu = false;
    layer.addEventListener('pointerdown', event => {
      closeOnContextMenu = event.button === 2;
    });
    layer.addEventListener('contextmenu', event => {
      event.preventDefault();
      if (closeOnContextMenu) this.closeBuildWheel();
    });
    this.buildWheel = layer;
    // Beside the yard, not in it: a choice rebuilds the yard at once, while the wheel is still going.
    bringBack(this.app.ui, layer);
    wheel.querySelector<HTMLButtonElement>('.sel, .wheel-hand')?.focus({ preventScroll: true });
  }

  private closeBuildWheel(): void {
    if (!this.buildWheel) return;
    putAway(this.buildWheel);
    this.buildWheel = null;
  }

  private setMode(mode: Mode): void {
    this.wheelTravel = 0;
    audio.play('click');
    this.endPress();
    this.inspectDriveway = false;
    this.mode = mode;
    if (this.desktop) {
      this.doorsOpen = false;
      if (mode.kind !== 'idle') this.atGate();
    } else if (mode.kind !== 'idle') this.workOpen = this.doorsOpen = true;
    this.placed = null;
    // A facing only palisades have does not carry over to a trap.
    if (mode.kind === 'build' && this.facing >= facingsOf(mode.type)) this.facing = 0;
    this.ghostCache = null;
    this.refresh();
  }

  private flip(): void {
    audio.play('camera');
    this.stopStroke();
    this.rot = this.rot === 0 ? 1 : 0;
    if (this.trailPath) this.frameRoutes(this.trailPath.routes);
    this.travel();
    this.ghostCache = null;
    this.refreshBuildArt();
    this.updateHover(this.app.pointer, true);
  }

  /** Turns the piece in hand, or the placed device under the pointer when nothing is being built. */
  private turn(direction: 1 | -1 = 1): void {
    this.wheelTravel = 0;
    if (this.mode.kind === 'build') {
      const facing = turned(this.mode.type, this.facing, direction);
      if (this.drag?.plan && !this.drag.plan.turnSingle(facing)) return;
      audio.play('click');
      this.facing = facing;
      this.ghostCache = null;
      this.refreshBuildArt();
      this.updateInfo();
      return;
    }
    this.endPress();
    if (this.hoverDevice) this.apply(turnDevice(this.state, this.hoverDevice.id), '', 'click', { kind: 'turn', type: this.hoverDevice.type });
  }

  private routeLabel(button = this.root.querySelector<HTMLButtonElement>('.view-tools [aria-pressed]')): void {
    if (!button) return;
    const s = S();
    button.setAttribute('aria-pressed', String(this.showRoutes));
    if (this.footprints) {
      button.dataset.footprints = this.footprints.track.type;
      button.textContent = this.footprints.previousAttempt ? line('Essai ×', 'Retry ×') : line('Hier ×', 'Tracks ×');
      button.title = line('Effacer les empreintes', 'Hide tracks') + ' (T)';
      button.setAttribute('aria-label', button.title);
    } else if (this.trail) {
      button.dataset.trail = this.trail.sector;
      button.dataset.kind = this.trail.type;
      button.textContent = s.sector[this.trail.sector] + ' ×';
      button.title = s.enemy[this.trail.type] + ' · ' + line('Voir tous les trajets', 'Show all routes') + ' (T)';
      button.setAttribute('aria-label', button.title);
    } else {
      delete button.dataset.footprints;
      delete button.dataset.trail;
      delete button.dataset.kind;
      button.removeAttribute('title');
      button.removeAttribute('aria-label');
      button.replaceChildren(s.day.routes, el('span', { text: ' (T)' }));
    }
  }

  private clearTrail(): void {
    if (!this.trail && !this.footprints) return;
    this.footprints = null;
    this.trail = this.trailPath = this.trailPreview = null;
    this.practiceReveal.clear();
    this.routeLabel();
  }

  private toggleRoutes(): void {
    this.inspectDriveway = false;
    if (this.trail || this.footprints) this.clearTrail();
    else {
      this.routesOverride = !this.showRoutes;
      this.routeLabel();
    }
    this.updateInfo();
  }

  private reviseWork(direction: Direction, confirmed = false): void {
    if (this.drag?.plan || (this.drag?.button === 0 && !this.drag.moved)) return this.onPointerCancel();
    this.endPress();
    const preview = this.workHistory.peek(this.state, direction);
    if (preview && !confirmed && !confirmConvoy(this.state, preview.state.hoursLeft, () => this.reviseWork(direction, true))) return;
    const next = this.workHistory.take(this.state, direction);
    if (!next) {
      audio.play('deny');
      this.app.toast(direction === 'undo' ? S().err.nothing_to_undo : S().day.redoNone, 'error');
      return;
    }
    const active = this.root.querySelector('.undo-build button:focus-visible');
    // Settle any interrupted work before painting the reversal. A restored
    // device must never be shown lifting away, or a cancelled hammer strike heard.
    this.placed = null;
    this.hoverDevice = null;
    this.construction.clear();
    this.workingAt = undefined;
    this.dismantling = [];
    this.deviceWork.clear();
    this.doorWork.clear();
    this.houseWork = undefined;
    this.repairSounds = [];
    const redo = direction === 'redo';
    const kind = next.entry.work.kind;
    const sound = redo && kind === 'upgrade' ? 'bolt_seat' : redo && kind === 'repair' ? 'build' : 'click';
    this.apply(ok(next.state), workLabel(next, redo ? 'redone' : 'undone'), sound, undefined, true);
    if (active) {
      const match = this.root.querySelector<HTMLButtonElement>(`[data-work="${direction}"]:enabled`);
      (match ?? this.root.querySelector<HTMLButtonElement>('.undo-build button:enabled'))?.focus({ preventScroll: true });
    }
  }

  private finishRepairs(steps: readonly RepairKey[]): boolean {
    const result = repairPlan(this.state, steps);
    if (!result.ok) return this.apply(result, '', null);
    const last = steps.at(-1);
    if (last === undefined) return false;
    const target = repairView(this.state, last);
    this.mode = { kind: 'idle' };
    this.placed = null;
    this.hoverDevice = null;
    this.rot = target.rot;
    this.zoom = target.zoom;
    this.moveView(project(this.view, target.cx, target.cy), { x: (BUILD_EDGE + SIDEBAR_X) / 2, y: this.rect.y + this.rect.h / 2 }, 1);
    this.travel();
    // As on the survey, what is counted is what was mended, however many goes it took.
    const mended = new Set(steps).size;
    const message = fmt(line('{n} {n:réparation|réparations}', '{n} {n:repair|repairs}'), { n: mended });
    const targetKey = mended > 1 ? mended : typeof last === 'number' ? this.state.yard.devices.find(d => d.id === last)!.type : last;
    const applied = this.apply(result, message + ' · ' + clockLabel(result.value.hoursLeft), 'build', { kind: 'repair', target: targetKey });
    if (applied) this.workingAt = last; // Follow the same job as the camera.
    return applied;
  }

  /** Repairs every broken device the stock and the daylight allow, and says what is left. */
  private repairEverything(): void {
    const s = S();
    const result = repairAll(this.state);
    if (!result.ok) {
      audio.play('deny');
      this.app.toast(yardErrorText(result.error), 'error');
      return;
    }
    const { repaired, left } = result.value;
    this.apply(ok(result.value.state), left > 0 ? fmt(s.day.repairedSome, { n: repaired, left }) : fmt(s.day.repairedAll, { n: repaired }), 'build',
      { kind: 'repair', target: repaired });
  }

  private askNight(opener: HTMLElement): void {
    if (this.cancelNight) return;
    const proceed = (): void => {
      const result = startNight(this.state);
      if (!result.ok) return;
      const yard: WorldFrame = { ...this.standing(), devices: this.state.yard.devices.map(d => dayDeviceVisual(d)), particles: [] };
      this.app.state = result.value;
      this.app.save();
      goNightfall(this.app, { yard, rot: this.rot });
    };
    const work = duskChoices(this.state);
    if (!work) return proceed();
    this.endPress();
    this.cancelNight = openDusk(this.state, work, () => this.yardPicture(), choice => {
      this.cancelNight = null;
      if (choice === 'wait') return proceed();
      const back = opener.isConnected ? opener : this.root.querySelector<HTMLButtonElement>('.day-actions > button:last-child');
      back?.focus({ preventScroll: true });
      this.app.refreshPointer();
      switch (choice) {
        case 'stay': return;
        case 'repair': return this.reviewRepairs(work.repair?.site.key);
        case 'tins': return tinsCall(this.state) ? this.pokeTins() : this.openWire();
        case 'siren': return this.markOf('sirenBox')?.click();
        case 'lamp':
        case 'tape':
        case 'kitchen': return this.houseRooms.find(room => room.dataset.room === (choice === 'kitchen' ? 'stove' : choice))?.click();
        case 'incident':
        case 'watch': return this.root.querySelector<HTMLButtonElement>(`.week-button[data-${choice}]`)?.click();
        default:
          this.followTrail(choice.trail, choice.build);
          this.root.querySelector<HTMLButtonElement>('.yard-jumps button')?.click();
      }
    }, this.desktop);
    this.app.refreshPointer();
  }

  /** Commits a state transition or explains why it was refused. */
  private apply(result: Result<GameState, YardError>, okMessage: string, sound: Sfx | null, work?: Work, confirmed = false): boolean {
    if (!result.ok) {
      audio.play('deny');
      const reserved = result.error.code === 'no_time' && shedInYard(this.state);
      this.app.toast(reserved ? line('Gardez du temps pour la remise · ', 'Leave time for the shed · ') +
        durationLabel(SHED_RESERVE) : yardErrorText(result.error), 'error');
      return false;
    }
    if (!confirmed && !confirmConvoy(this.state, result.value.hoursLeft,
      () => this.apply(result, okMessage, sound, work, true))) return false;
    const before = this.state;
    if (work) this.workHistory.record(this.state, result.value, work);
    this.app.state = result.value;
    this.app.save();
    const repair = this.recordWork(before.yard, result.value.yard);
    if (sound) {
      if (repair && !calmMotion()) this.repairSounds.push({ sound, at: this.time + WORK_CONTACT });
      else audio.play(sound);
    }
    if (okMessage) this.app.toast(okMessage, 'good');
    else if (work) this.app.clearToast();
    this.ghostCache = null;
    this.refresh(false, before);
    return true;
  }

  private workOnDoor(sector: SectorId, reinforce: boolean, fromPanel = false): void {
    const active = this.root.querySelector(`[data-door="${sector}"] .icon-btn:focus-visible`);
    const s = S().day;
    const hp = this.state.yard.barricades[sector].hp;
    const result = reinforce ? reinforceBarricade(this.state, sector) : repairBarricade(this.state, sector);
    const message = result.ok ? `${reinforce ? s.upgraded : s.repaired} · ${fmt(s.repairHp, {
      from: hp, to: result.value.yard.barricades[sector].hp,
    })}` : '';
    if (!this.apply(result, message, reinforce ? 'bolt_seat' : 'build',
      { kind: reinforce ? 'upgrade' : 'repair', target: sector })) return;
    const sill = doorSill(this.view, sector);
    // Keep the site and its health bar out from under the right-hand controls.
    if (fromPanel && (!VISIBLE_DOORS[this.rot].includes(sector)
      || sill.x < 370 || sill.x > 982 || sill.y < 215 || sill.y > 595)) {
      this.showDoor(sector, false);
      const onFace = doorSill(this.view, sector);
      const foot = unproject(this.view, onFace.x, onFace.y);
      const centre = unproject(this.view, this.rect.x + this.rect.w * .53, this.rect.y + this.rect.h * .57);
      this.cx = panLimit(this.cx + foot.gx - centre.gx, GRID_W);
      this.cy = panLimit(this.cy + foot.gy - centre.gy, GRID_H);
      this.updateHover(this.app.pointer, true, sector);
    }
    if (active) {
      const row = this.root.querySelector(`[data-door="${sector}"]`);
      (row?.querySelector<HTMLButtonElement>('.icon-btn') ?? row?.querySelector<HTMLButtonElement>('.door-location'))?.focus({ preventScroll: true });
    }
  }

  /** Visual work follows the successful transaction, including each paid repair in a partial batch. */
  private recordWork(before: GameState['yard'], after: GameState['yard']): boolean {
    if (before === after) return false;
    let repaired: RepairKey | undefined;
    if (after.houseHp > before.houseHp) {
      this.houseWork = { from: before.houseHp, age: 0 };
      repaired = 'house';
    }
    for (const sector of SECTOR_IDS) {
      const previous = before.barricades[sector];
      const next = after.barricades[sector];
      if (next.hp > previous.hp || next.level > previous.level) {
        this.doorWork.set(sector, { from: previous.hp, fromLevel: previous.level, age: 0 });
        repaired = sector;
      }
    }
    if (before.devices !== after.devices) {
      const current = new Map(after.devices.map(device => [device.id, device]));
      for (const device of before.devices) {
        const next = current.get(device.id);
        if (!next) {
          this.dismantling.push({ device, lift: this.placementLift(device.id), age: 0 });
          this.construction.delete(device.id);
          this.deviceWork.delete(device.id);
        } else if (next.x !== device.x || next.y !== device.y) {
          this.construction.delete(device.id);
          this.deviceWork.delete(device.id);
        } else if (next.hp > device.hp || (device.broken && !next.broken)) {
          this.deviceWork.set(device.id, { from: device.hp, wasBroken: device.broken, age: 0 });
          repaired = device.id;
        }
      }
    }
    if (repaired !== undefined) this.workingAt = repaired;
    return repaired !== undefined;
  }

  private placeDevices(result: Result<GameState, YardError>, confirmed = false): void {
    if (!result.ok) {
      this.apply(result, '', null);
      return;
    }
    const start = this.state, end = result.value;
    if (!confirmed && !confirmConvoy(start, end.hoursLeft, () => this.placeDevices(result, true))) return;
    const added = end.yard.devices.slice(start.yard.devices.length);
    const last = added.at(-1)!;
    const { type, id } = last;
    // A small tremor can put the resting cursor across a tile boundary from the paid post.
    const { x, y } = this.app.pointer;
    const at = gridCell(unproject(this.view, x, y)) ?? last;
    this.facing = last.facing;
    this.placed = {
      note: drivewayNote(wagonPlan(start), wagonPlan(end), last),
      yard: end.yard, at, row: added, ...buildBill(start, end),
    };
    this.apply(result, '', null, { kind: 'build', type }, true);
    if (this.placed?.note?.danger) say('vo_car_placement');
    this.dismantling = this.dismantling.filter(({ device }) => !added.some(d => d.x === device.x && d.y === device.y));
    // One hammer strike at the end of the row, even when the mouse skipped several tiles.
    if (calmMotion()) audio.play('build');
    else {
      const height = type === 'log' ? 7 : type === 'horn' ? 3 : 12;
      this.construction.set(id, { at: last, height, type, age: 0 });
      this.workingAt = id;
    }
  }

  private advanceConstruction(dt: number): void {
    for (const [id, placement] of this.construction) {
      const before = placement.age;
      placement.age += dt * (hasLeftArm(this.state) ? 1 : .79);
      if (before < BUILD_CONTACT && placement.age >= BUILD_CONTACT && this.state.yard.devices.some(device => device.id === id)) {
        audio.play('build');
        if (!calmMotion()) this.particles.push({ kind: 'burst', x: placement.at.x + 0.5, y: placement.at.y + 0.5, age: 0, life: 0.44, radius: 0.8 });
      }
      if (before < BUILD_SEAT && placement.age >= BUILD_SEAT && !calmMotion()) {
        const sound = { fence: 'build', spikes: 'build', barrier: 'washer', net: 'hand',
          log: 'chain', horn: 'tin', floodlight: 'washer' } as const;
        audio.play(sound[placement.type], .43, placement.type === 'fence' ? 1.24 : .93);
      }
      if (placement.age >= BUILD_SETTLED) this.construction.delete(id);
    }
  }

  private placementLift(id: number): number {
    const placement = this.construction.get(id);
    if (!placement || calmMotion()) return 0;
    const { age, height } = placement;
    if (age < BUILD_CONTACT) return height * (1 - (age / BUILD_CONTACT) ** 2);
    const rebound = Math.min(1, (age - BUILD_CONTACT) / .12);
    return 2 * 4 * rebound * (1 - rebound);
  }

  private get shownHouseHealth(): number {
    const work = this.houseWork;
    return (work && !workDone(work.age, calmMotion()) ? work.from : this.state.yard.houseHp) / HOUSE_MAX_HP;
  }

  /** Painting and picking share the current placement and the repair forecast. */
  private deviceVisuals(hoverId?: number, marksSilent = false) {
    const state = this.state;
    const repairs = this.repairPreview?.devices ?? (this.drag?.moved ? undefined : this.drag?.repairs);
    return state.yard.devices.map(d => {
      const job = this.construction.get(d.id);
      const repaired = this.batchRepair || this.hoverDevice?.id === d.id ? repairs?.get(d.id) : undefined;
      const work = this.deviceWork.get(d.id);
      return {
        ...dayDeviceVisual(repaired ?? d, d.id === hoverId, marksSilent && wasSilent(state, d)),
        ...(job && !calmMotion() && { assemblyAge: job.age }),
        placementLift: this.placementLift(d.id), repairPreview: repaired !== undefined,
        ...(work && { repair: work }),
      };
    });
  }

  // ───────────────────────────── Derived view data ─────────────────────────────

  private currentGhost() {
    if (this.placed || this.mode.kind !== 'build' || !this.hover) return { ghost: null, problem: null, after: null };
    const type = this.mode.type;
    const { x, y } = this.hover;
    const plan = this.drag?.plan;
    if (plan) {
      const post = plan.posts.find(p => p.x === x && p.y === y);
      // Leave the cross where the line failed as the pointer moves on.
      const ghost = post || (plan.problem && !plan.stopped) ? { type, x, y, facing: post?.facing ?? plan.facing, ok: !!post } : null;
      return { ghost, problem: plan.problem, after: plan.after };
    }
    const key = `${type}:${this.facing}:${x}:${y}`;
    if (this.ghostCache?.state === this.state && this.ghostCache.key === key) return this.ghostCache;
    // Run the same pure action as a click. Only a real click will commit this state.
    const result = build(this.state, type, x, y, this.facing);
    const ghost = { type, x, y, facing: this.facing, ok: result.ok };
    return this.ghostCache = { key, state: this.state, ghost,
      problem: result.ok ? null : result.error, after: result.ok ? result.value : null };
  }

  private routePreviewNote(change: YardRouteChange | undefined): HTMLElement {
    if (!change) return el('div', { class: 'muted', text: line('Trajets inchangés', 'Routes unchanged') });
    return el('div', { class: 'yard-route-legend' }, [
      change.removed.length ? el('span', { class: 'former', text: line('Ancien tracé', 'Previous route') }) : null,
      change.added.length ? el('span', { class: 'new', text: line('Nouveau tracé', 'New route') }) : null,
    ]);
  }

  /** Forecasts use the result of the action under the pointer. The original counts remain on the doors. */
  private previewWork() {
    let quote: Result<GameState, YardError> | null = null;
    let after: GameState | null = null;
    if (this.batchRepair) after = this.batchRepair.after;
    else if (this.mode.kind === 'build') after = this.drag?.plan?.after ?? this.currentGhost().after;
    else if (this.hoverDevice && (this.mode.kind === 'dismantle' || this.quickRepair)) {
      const action = this.mode.kind === 'dismantle' ? dismantle : repairDevice;
      quote = action(this.state, this.hoverDevice.id);
      if (quote.ok) after = quote.value;
    }

    this.nextDeparture = after ? wagonPlan(after) : this.departure;
    this.preview = after ? yardForecast(after.yard.devices, this.committed) : this.committed;
    this.trailPreview = this.trail && after ? approachFrom(after.yard, this.trail) : this.trailPath;
    const from = this.trailPath ?? this.committed, to = this.trailPreview ?? this.preview;
    this.change = !this.desktop && from.routes !== to.routes ? yardRouteChange(from.routes, to.routes) : undefined;
    const cover = this.reviewingDriveway ? this.departureCover : this.preview.cover;
    for (const [sector, counter] of this.counters) {
      const from = this.committed.cover[sector], to = cover[sector];
      if (from === to) {
        delete counter.dataset.next;
        delete counter.dataset.trend;
        counter.removeAttribute('aria-label');
      } else {
        counter.dataset.next = String(to);
        counter.dataset.trend = to > from ? 'gain' : 'loss';
        counter.setAttribute('aria-label', fmt(S().day.coverPreview, { from, to }));
      }
    }
    return quote;
  }

  // ───────────────────────────── Loop ─────────────────────────────

  update(dt: number): void {
    // A window laid over the yard stops its clock, never the picture halfway.
    if (this.glide && !this.glide.advance(dt)) this.glide = null;
    if (this.sideChange && !this.sideChange.advance(dt)) this.sideChange = null;
    if (this.drill) { this.drill.update(dt); return; }
    if (this.clearance) { this.clearance.update(dt); return; }
    if (this.closeGuide || this.cancelNight || this.survey || this.inspection) return;
    if (this.whistle) { this.whistle.update(dt); return; }
    const target = 1 - this.state.hoursLeft / DAY_HOURS;
    this.daylightProgress += (target - this.daylightProgress) * (calmMotion() ? 1 : 1 - Math.exp(-6 * dt));
    const previousTime = this.time;
    this.time += dt;
    // She waits for whoever turns to something else before she has done.
    if (this.spoken && this.mode.kind === 'idle' && !document.querySelector('dialog[open]') && (this.spoken.left -= dt) <= 0) this.seeOff();
    for (const walker of [this.visitor, this.mechanic]) {
      const step = walker?.advance(dt, this.mode.kind !== 'idle');
      if (step) audio.play('step_gravel', .2 * step);
    }
    if (this.visitor?.gone) this.visitor = null;
    if (this.mechanic?.gone) this.mechanic = null;
    this.signSeen = signSeen(this.signSeen, this.sign, dt);
    const moment = this.things.find(t => t.node.classList.contains('yard-moment'));
    if (this.time > .6 && this.mode.kind === 'idle' && moment && !this.heardHere.has(moment.key) &&
      !this.drag && !this.app.ui.inert && !document.querySelector('dialog[open]')) {
      this.heardHere.add(moment.key);
      if (moment.key === 'shed') audio.play('shed_door', .45);
      if (moment.key === 'visitor') audio.play('vhs_knock', .48);
      if (moment.key === 'camper') audio.play('step_gravel', .32);
    }
    if (this.options.fromOrchard) {
      if (previousTime < .6 && this.time >= .6) audio.play('dawn_swallows', .35);
      if (previousTime < 2.8 && this.time >= 2.8) audio.play('hedge_twig', .65);
    }
    this.bakerVisit?.update(dt);
    if (previousTime < this.frogStart + FROG_SPLASH_AT && this.time >= this.frogStart + FROG_SPLASH_AT) audio.play('well_plop', .65);
    const action = this.sceneryAction;
    if (action) {
      const age = this.time - action.startedAt;
      const previous = previousTime - action.startedAt;
      if (action.kind === 'well' && previous < WELL_CLINK_AT && age >= WELL_CLINK_AT) audio.play('tin');
      const voiceAt = action.kind === 'car' ? 1.7 : 1.5;
      if (previous < voiceAt && age >= voiceAt) sayAny(action.kind === 'car' ? 'honk' : 'well');
      if (age >= Math.max(1.6, voiceAt)) this.sceneryAction = null;
    }
    // The tins stir by themselves once the orchard screen was seen to jump, until a hand is put on them: a faint clink
    // now and then, never over Hugo's voice.
    if (tinsCall(this.state) && this.time >= this.nextTinsCall) {
      this.nextTinsCall = this.time + RATTLE.callEvery;
      if (!audio.speaking) {
        this.tinsStruckAt = this.time - 0.35;
        audio.play('tin', 0.16);
      }
    }
    if (this.reveal > 0) {
      this.reveal = Math.max(0, this.reveal - dt);
      if (this.reveal === 0) {
        sayOnce('day1', 'vo_day1');
      }
    }
    const paintingWork = this.construction.size || this.deviceWork.size || this.houseWork;
    if (this.construction.size) this.advanceConstruction(dt);
    if (this.dismantling.length > 0) {
      for (const removal of this.dismantling) removal.age += dt;
      this.dismantling = this.dismantling.filter(removal => removal.age < DISMANTLE_SECONDS);
    }
    for (const [id, work] of this.deviceWork) {
      work.age += dt;
      if (work.age >= WORK_SECONDS) this.deviceWork.delete(id);
    }
    for (const [sector, work] of this.doorWork) {
      work.age += dt;
      if (work.age >= WORK_SECONDS) this.doorWork.delete(sector);
    }
    if (this.houseWork) {
      this.houseWork.age += dt;
      if (this.houseWork.age >= WORK_SECONDS) this.houseWork = undefined;
    }
    if (!this.construction.size && !this.deviceWork.size && !this.doorWork.size && !this.houseWork) this.workingAt = undefined;
    if (paintingWork && this.mode.kind !== 'build' && this.app.pointer.overCanvas && !this.drag) this.updateHover(this.app.pointer);
    if (this.drag?.touch && !this.drag.loupe && !this.drag.moved && !this.drag.plan &&
        performance.now() - this.drag.started >= AIM_HOLD_MS) this.beginAim();
    if (this.repairSounds.length) {
      for (const cue of this.repairSounds) if (cue.at <= this.time || calmMotion()) audio.play(cue.sound);
      this.repairSounds = calmMotion() ? [] : this.repairSounds.filter(cue => cue.at > this.time);
    }
    for (const particle of this.particles) particle.age += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) if ((this.particles[i] as Particle).age >= (this.particles[i] as Particle).life) this.particles.splice(i, 1);
  }

  render(ctx: CanvasRenderingContext2D): void {
    const hidden = !!(this.drill || this.clearance || this.survey || this.inspection);
    if (hidden && this.still) {
      ctx.drawImage(this.still, 0, 0, STAGE_W, STAGE_H);
      return;
    }
    const state = this.state;
    const view = this.seen;
    this.drawnFrom = this.glide?.at(this.view) ?? this.view;
    this.cameraPreview?.expose(this.time, this.cameraScreen?.open === true);
    const focus = this.trail || this.mode.kind === 'build' || this.change ? null : this.inspectedDoor;
    const driveway = this.carHover || this.hoverCar || this.inspectDriveway;
    const overlay = this.showRoutes && !driveway ? (focus ? this.preview.byDoor[focus] : this.trailPreview ?? this.preview) : null;
    const plan = this.drag?.plan;
    const placing = this.currentGhost().ghost;
    const ghost = placing ? { ...placing, idle: !this.desktop && placing.ok && isTrap(placing.type) && !coversRoute(placing, this.trailPreview ?? this.committed) } : null;
    const hoverId = (this.mode.kind === 'idle' && this.quickRepair) || this.mode.kind === 'dismantle' ? this.hoverDevice?.id : undefined;
    const marksSilent = !!overlay && this.mode.kind !== 'build';
    const devices = this.deviceVisuals(hoverId, marksSilent);
    const def = this.mode.kind === 'build' ? DEVICES[this.mode.type] : null;
    // Out of build mode, the trap under the pointer shows how far it reaches.
    const reaching = !def && this.hoverDevice && isTrap(this.hoverDevice.type) && !this.hoverDevice.broken ? this.hoverDevice : null;
    const reachDef = reaching ? DEVICES[reaching.type] : def;
    const barrier = reachDef?.id === 'barrier';
    const wire = wireForNight(state);
    const frame: WorldFrame = {
      ...this.standing(),
      mailboxPapers: this.mailShowing(),
      parcel: this.things.some(thing => thing.key === 'parcel'),
      ...(this.visitor && { gateVisitor: this.visitor }),
      ...(this.mechanic && { mechanic: this.mechanic }),
      workTarget: this.workTarget(ghost),
      ...(this.options.beforeUnload && { exhaustAge: this.time }),
      sceneryAction: this.sceneryAction,
      ...(wire ? { rattle: { sector: wire.sector, struckAt: null, height: wire.height } } : { tinStake: { struckAt: this.tinsStruckAt, calling: tinsCall(state) } }),
      devices,
      ...(this.dismantling.length > 0 && {
        dismantling: this.dismantling.map(({ device, lift, age }) => ({
          device: { ...dayDeviceVisual(device), placementLift: lift }, progress: age / DISMANTLE_SECONDS,
        })),
      }),
      ...(this.doorWork.size && { doorWork: this.doorWork }),
      ...(this.houseWork && { houseWork: this.houseWork }),
      ...(this.workingAt !== undefined && !calmMotion() && { worker: { key: this.workingAt, oneArm: !hasLeftArm(state) } }),
      particles: this.particles,
      ghost,
      ...(plan?.posts.length && { fencePlan: plan.posts, fenceGaps: plan.gaps }),
      ...(driveway && { drivewayPreview: this.departure.route }),
      ...(overlay && { routes: overlay.routes, traffic: overlay.traffic, markedTrail: !!this.trail }),
      ...(this.trail?.approach === 'file' && overlay?.routes[0] && { drivewayTargets: overlay.routes[0] }),
      ...(this.footprints && { footprints: this.footprints }),
      ...(overlay && this.change && { routeChange: this.change }),
      hoverCell: reaching ?? (plan?.stopped && !ghost ? null : this.hover),
      hoverRadius: !barrier && reachDef && reachDef.mode !== 'passive' ? Math.max(reachDef.radius, reachDef.reach) : 0,
      ...(barrier && (ghost?.ok === true || (this.mode.kind === 'idle' && reaching !== null)) && { hoverBarrier: ghost?.facing ?? reaching?.facing ?? 0 }),
      showBuildable: this.mode.kind === 'build',
      placementGrid: this.desktop,
      doorHighlight: this.inspectedDoor,
      doorRepairHp: this.previewHp ?? null,
      doorReinforcement: this.reinforcementPreview,
      dismantleTarget: this.mode.kind === 'dismantle' ? hoverId ?? null : null,
    };

    ctx.fillStyle = '#120e09';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    // The picture has the corners of its frame.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h, this.desktop ? 0 : FRAME_RADIUS);
    ctx.clip();
    drawWorld(ctx, view, frame, frame.drivewayTargets ? this.practiceReveal : undefined);
    this.positionMailboxButton();
    this.positionTinsButton();
    this.positionHouseRooms();
    this.layThings();
    // The hour it is: the light warms as the daylight runs out, and the lamps come on before dark.
    applyDaylight(ctx, view, this.daylightProgress, houseLights(this.rot, frame.barricades, frame.houseHpRatio), this.time);
    yardFringe(ctx, view, calmMotion() ? 0 : this.time);
    if (driveway || this.impactPreview.length) {
      drawDrivewayImpacts(ctx, view, driveway ? this.departure.impacts : this.impactPreview);
    } else if (overlay && this.mode.kind === 'idle' && this.trail) {
      drawSirenApproach(ctx, view, this.trail.sector, this.time - this.trailAt, overlay.routes);
    }
    const lens = this.drag?.loupe;
    if (lens && this.hover) drawAim(ctx, view, this.hover, lens.color, lens.pixelsPerUnit);
    this.sideChange?.draw(ctx, this.rect);
    ctx.restore();

    if (this.reveal > 0) {
      // The smoke of the opening clears onto the fortified house.
      const t = this.reveal / 2.8;
      ctx.fillStyle = `rgba(207, 199, 184, ${t * t})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      const smoke = calmMotion() ? undefined : openingSmoke();
      if (smoke) {
        for (let i = 0; i < 9; i++) {
          const size = 520 + i * 40;
          ctx.globalAlpha = t * .24;
          ctx.drawImage(smoke, ((i * 173) % STAGE_W) - 200 - (1 - t) * 260 * (i % 2 ? 1 : -1), ((i * 97) % STAGE_H) - 220, size, size);
        }
        ctx.globalAlpha = 1;
      }
    }
    this.still = hidden && !this.glide && !this.sideChange ? this.app.picture({ x: 0, y: 0, w: STAGE_W, h: STAGE_H }) : null;
  }

  // ───────────────────────────── Input ─────────────────────────────

  private workTarget(ghost: Ghost | null) {
    const { x, y, overCanvas } = this.app.pointer;
    if (!overCanvas || this.buildWheel || (this.drag?.moved && this.drag.pan) || !inView(this.view, x, y)) return null;
    if (ghost && isBuildable(ghost.x, ghost.y)) {
      const cursor = this.drag?.loupe ? project(this.view, ghost.x + .5, ghost.y + .5) : { x, y };
      return { ...cursor, depth: depthOf(this.rot, ghost.x + .5, ghost.y + .5) + .31 };
    }
    if (this.drag?.loupe || this.mode.kind !== 'idle' || !this.quickRepair) return null;
    const d = this.hoverDevice;
    return { x, y, depth: d ? depthOf(this.rot, d.x + .5, d.y + .5) + .3 : barricadeDepth(this.rot) };
  }

  private get quickRepair(): boolean {
    if (this.hoverDevice) return this.hoverDevice.broken || this.hoverDevice.hp < DEVICES[this.hoverDevice.type].maxHp;
    if (!this.hoverDoor) return false;
    const door = this.state.yard.barricades[this.hoverDoor];
    return door.hp < barricadeMaxHp(door.level);
  }

  private updateHover(pointer: Pointer, refreshInfo = false, inspected?: SectorId): void {
    const view = this.view;
    const before = `${this.hover?.x},${this.hover?.y},${this.hoverDevice?.id},${this.inspectedDoor},${this.hoverMail},${this.hoverWreck},${this.hoverKindling},${this.hoverInvoice},${this.hoverWhistle},${this.hoverTins},${this.houseRoomOver?.dataset.room}`;
    const inside = pointer.overCanvas && inView(view, pointer.x, pointer.y);
    // Keep the entire work site clear. Separate thresholds avoid a jump on every
    // small movement along the edge of the note, including during a fence stroke.
    if (this.inspectDriveway) this.infoAbove = false;
    else if (inside && (pointer.y > 510 || pointer.y < 310)) this.infoAbove = pointer.y > 510;
    this.info.classList.toggle('info-above', this.infoAbove);
    const wreck = wreckSector(this.state);
    const whistle = whistleInGrass(this.state);
    this.hoverMail = !inspected && inside && this.overDeliverySlip(pointer);
    const visuals = inside && this.mode.kind !== 'build' ? this.deviceVisuals() : [];
    const health = this.shownHouseHealth;
    const visible = (depth: number) => yardItemVisible(view, pointer.x, pointer.y, depth, health, this.time, visuals);
    this.hoverWhistle = !inspected && inside && this.mode.kind === 'idle' && !!whistle && hitsWhistle(view, whistle, pointer.x, pointer.y, visible);
    this.hoverWreck = !inspected && inside && this.mode.kind === 'idle' && !!wreck && hitsMopedWreck(view, wreck, pointer.x, pointer.y, visible);
    this.hoverKindling = !inspected && inside && this.mode.kind === 'idle' && this.bakerVisit?.freed === true && hitsKindling(view, pointer.x, pointer.y, visible);
    this.hoverInvoice = !inspected && inside && this.mode.kind === 'idle' && !!this.invoice
      && hitsInvoice(view, this.invoice.sector, this.state.yard.barricades[this.invoice.sector].hp <= 0, pointer.x, pointer.y, this.time, visible);
    this.hoverTins = !inspected && inside && this.mode.kind === 'idle' && tinsOnStake(this.state) && hitsTinStake(view, pointer.x, pointer.y, visible);
    if (inspected) this.panelDoor = inspected;
    else if (inside) this.panelDoor = null;
    if (!inside) {
      this.hover = null;
      this.hoverDevice = null;
      this.hoverDoor = null;
    } else {
      const cell = this.hover = gridCell(unproject(view, pointer.x, pointer.y));
      if (this.mode.kind === 'build' || this.hoverWreck || this.hoverKindling || this.hoverInvoice || this.hoverWhistle || this.hoverTins) {
        this.hoverDevice = null;
        this.hoverDoor = null;
      } else {
        const idle = this.mode.kind === 'idle';
        const door = (painted: boolean) => pickDoor(view, pointer.x, pointer.y, health, this.time, sector => {
          const door = this.state.yard.barricades[sector];
          return idle && door.hp < barricadeMaxHp(door.level);
        }, painted);
        const picked = pickDevice(view, visuals, pointer.x, pointer.y, false, health, {
          time: this.time, repairs: idle,
          ...(this.trail?.approach === 'file' && !this.reviewingDriveway && { revealedProps: this.practiceReveal }),
        }, () => idle && (!!door(true) || (!this.quickRepair && !!pickProp(view, ['car', 'well', ...(this.mailShowing().length ? ['mailbox' as const] : [])], pointer.x, pointer.y, health, true))));
        this.hoverDevice = picked ? (this.state.yard.devices.find((d) => d.id === picked.id) ?? null) : null;
        // The ground before a door is only its own where no trap stands on it.
        this.hoverDoor = this.hoverDevice ? null : door(!!cell && !!deviceAt(this.state.yard, cell.x, cell.y));
      }
    }
    // Keep the receipt on the finished cell until the player aims somewhere else.
    if (this.placed && (this.placed.yard !== this.state.yard || this.mode.kind !== 'build'
      || (inside && (this.hover?.x !== this.placed.at.x || this.hover?.y !== this.placed.at.y)))) this.placed = null;
    // The house itself is stepped into, where nothing else on it is pointed at: a door keeps its own work.
    const onSomething = this.hoverMail || this.hoverWhistle || this.hoverWreck || this.hoverKindling || this.hoverInvoice || this.hoverTins || !!this.hoverDevice || !!this.hoverDoor;
    this.hoverHouse = !inspected && inside && this.mode.kind === 'idle' && !this.quickRepair && !onSomething && this.houseRooms.length > 0
      && hitsHouse(view, pointer.x, pointer.y, health, visible) ? houseRoomNear(this.houseRooms, view, pointer.x, pointer.y) : null;
    const wasCar = this.hoverCar;
    this.hoverCar = !inspected && inside && this.mode.kind === 'idle' && !this.hoverHouse && !onSomething
      && pickProp(view, ['car'], pointer.x, pointer.y, health) === 'car';
    let cursor = '';
    if (inside) {
      if (this.hoverCar) cursor = this.root.querySelector('.take-car:disabled') ? 'unavailable' : 'interact';
      else if (this.hoverMail || this.drivewayMark(pointer) !== undefined) cursor = 'interact';
      else if (this.mode.kind === 'dismantle') cursor = this.mode.kind;
      else if (this.mode.kind === 'build') {
        const ghost = this.currentGhost().ghost;
        if (ghost) cursor = ghost.ok ? 'build' : 'unavailable';
      } else if (this.quickRepair) cursor = this.workOpen ? 'repair' : 'repairable';
      else if (this.hoverDevice || (this.hoverDoor && this.reinforceButtons.has(this.hoverDoor))) cursor = 'inspect';
      else if (this.hoverHouse || this.hoverWhistle || this.hoverInvoice || this.hoverKindling || this.hoverTins || (this.hoverWreck && !epicFlag(this.state, 'wreckSeen'))) cursor = 'interact';
      else if (!onSomething && pickProp(view, this.mailShowing().length ? ['mailbox', 'well'] : ['well'], pointer.x, pointer.y, health)) cursor = 'interact';
    }
    const after = `${this.hover?.x},${this.hover?.y},${this.hoverDevice?.id},${this.inspectedDoor},${this.hoverMail},${this.hoverWreck},${this.hoverKindling},${this.hoverInvoice},${this.hoverWhistle},${this.hoverTins},${this.houseRoomOver?.dataset.room}`;
    const aiming = !!this.repairPreview && cursor === 'repair';
    const changed = aiming !== this.aimingRepair;
    this.aimingRepair = aiming;
    if (refreshInfo || changed || wasCar !== this.hoverCar || before !== after) this.updateInfo();
    else if (this.desktop && this.info.childNodes.length) this.positionQuote(pointer);
    // Use the existing quote: no second repair simulation while moving the mouse.
    // The closed toolbox still allows inspection even when no repair is affordable.
    if (!this.repairReady) {
      if (cursor === 'repairable') cursor = 'inspect';
      if (cursor === 'repair') cursor = 'unavailable';
    }
    if (this.app.canvas.dataset.yardCursor !== cursor) this.app.canvas.dataset.yardCursor = cursor;
  }

  onPointerDown(pointer: Pointer, event: PointerEvent): void {
    if (!inView(this.view, pointer.x, pointer.y)) return;
    if (this.desktop && this.doorsOpen) this.setManagement(false);
    this.wheelTravel = 0;
    // A finger cannot hover to move the note aside. A tap on its visible surface
    // reveals the ground, without spending materials or repairing through it.
    if (event.pointerType === 'touch') {
      const r = this.info.getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) {
        this.infoAbove = !this.infoAbove;
        this.info.classList.toggle('info-above', this.infoAbove);
        return;
      }
    }
    const mail = event.button === 0 && this.overDeliverySlip(pointer);
    // The touch tap opens the paper on release. Suppress the compatibility mouse press that can take its focus away.
    if (mail && event.pointerType === 'touch') event.preventDefault();
    const receipt = !!this.placed;
    this.placed = null;
    // Touch has no preceding hover. Record what the finger actually landed on.
    this.updateHover(pointer, receipt);
    this.drag = {
      started: performance.now(),
      shift: event.shiftKey,
      touch: event.pointerType === 'touch',
      deviceId: this.hoverDevice?.id,
      door: this.hoverDoor,
      mail,
      x: pointer.x,
      y: pointer.y,
      moved: false,
      // A swipe to see beyond the trees must not scrap whatever lies
      // beneath the finger when it lifts. A stationary tap still works.
      pan: mail || event.button !== 0 || this.mode.kind !== 'build',
      slop: event.pointerType === 'touch' ? 5 * STAGE_W / this.app.canvas.getBoundingClientRect().width : 6,
      button: event.button,
      repairs: event.button === 0 ? this.repairPreview?.devices : undefined,
      strokeCell: null,
    };
    if (event.button === 0 && this.mode.kind === 'idle' && this.quickRepair && (this.workOpen || event.shiftKey) && !mail) {
      this.info.classList.add('holding-repair');
      this.app.clearToast();
    }
    // A first finger might start a pinch. Wait for a stroke or a tap before spending wood.
    if (!this.drag.pan && this.paintsLine()) {
      this.app.clearToast();
      this.drag.strokeCell = this.hover;
      if (this.hover && event.pointerType !== 'touch') {
        this.drag.plan = new FencePlan(this.state, this.facing);
        this.drag.plan.paint(this.hover);
        this.updateInfo();
      }
    }
  }

  /** A change of viewpoint ends the line without buying it under a held button. */
  private stopStroke(): void {
    if (!this.drag?.plan) return this.endPress();
    this.drag.plan.stopped = true;
    this.drag.moved = true;
  }

  private endPress(): void {
    if (!this.drag) return;
    this.drag.loupe?.dispose();
    this.info.classList.remove('holding-repair');
    this.drag = null;
  }

  /** A long, still touch can aim by cell. A swipe that already started
   * moving the yard or drawing a fence never turns into a precision gesture. */
  private beginAim(): void {
    const drag = this.drag;
    const origin = this.hoverDevice ?? this.hover;
    if (!drag || !origin || drag.mail || this.inspectDriveway || this.hoverDoor || this.hoverHouse ||
        this.hoverWreck || this.hoverInvoice || this.hoverWhistle || this.hoverKindling || this.hoverTins) return;
    const desk = this.root.querySelector<HTMLElement>('.yard-desk')!;
    // A previous placement error could otherwise contradict the new preview.
    this.app.clearToast();
    drag.loupe = new YardLoupe(desk, origin, this.app.canvas.getBoundingClientRect().width / STAGE_W);
    this.aim(this.app.pointer, true);
  }

  private aim(pointer: Pointer, opening = false): void {
    const drag = this.drag;
    if (!drag?.loupe) return;
    const { loupe } = drag;
    const { x, y } = aimCell(this.view, loupe.origin, drag, pointer, loupe.pixelsPerUnit);
    const inside = pointer.overCanvas && inView(this.view, pointer.x, pointer.y) && inGrid(x, y);
    const before = this.hover;
    this.hover = inside ? { x, y } : null;
    const found = inside && this.mode.kind !== 'build' ? deviceAt(this.state.yard, x, y) ?? null : null;
    if (opening || before?.x !== this.hover?.x || before?.y !== this.hover?.y || found !== this.hoverDevice) {
      this.hoverDevice = found;
      this.updateInfo();
    }
    const { ghost, problem } = this.currentGhost();
    const warning = ghost?.ok ? drivewayNote(this.departure, this.nextDeparture, ghost) : null;
    loupe.show(this.state, this.rot, this.hover, found, ghost, this.mode.kind === 'dismantle',
      problem ? yardErrorText(problem) : warning?.danger ? warning.text : null);
  }

  private paintsLine(): boolean {
    return this.mode.kind === 'build' && this.mode.type === 'fence';
  }

  private continueFenceStroke(pointer: Pointer): void {
    const drag = this.drag;
    if (!drag || drag.plan?.stopped) return;
    const before = drag.strokeCell;
    if (before && !drag.plan) {
      drag.plan = new FencePlan(this.state, this.facing);
      drag.plan.paint(before);
    }
    const view = this.view;
    const start = { x: drag.x, y: drag.y };
    const from = unproject(view, start.x, start.y);
    const to = unproject(view, pointer.x, pointer.y);
    drag.x = pointer.x;
    drag.y = pointer.y;
    let target = gridCell(to);
    if (!target || !pointer.overCanvas || !inView(view, pointer.x, pointer.y)) {
      drag.strokeCell = null;
      drag.plan?.breakLine();
      return;
    }
    const plan = drag.plan ??= new FencePlan(this.state, this.facing);
    if (!before) {
      drag.strokeCell = target;
      plan.paint(target);
      return;
    }
    const dx = to.gx - from.gx, dy = to.gy - from.gy;
    if (dx === 0 && dy === 0) return;
    const facing = fenceFacing(dx, dy);
    // At a shared vertex, rounding a pointer coordinate can briefly enter a third tile.
    // Finish the approach and wait for the pointer to cross before charging for another post.
    const vertexX = Math.round(to.gx), vertexY = Math.round(to.gy);
    const tolerance = (1 / TW + 1 / TH) / view.zoom;
    if (facing >= 2 && Math.abs(to.gx - vertexX) <= tolerance && Math.abs(to.gy - vertexY) <= tolerance) {
      target = { x: dx > 0 ? vertexX - 1 : vertexX, y: dy > 0 ? vertexY - 1 : vertexY };
    }
    drag.strokeCell = target;
    let startsLine = false;
    for (const cell of fenceStroke(before, target, start, pointer, this.app.canvas)) {
      if (!cell) {
        plan.breakLine();
        startsLine = true;
        continue;
      }
      plan.paint(cell, startsLine ? undefined : facing);
      startsLine = false;
      if (plan.stopped) break;
    }
  }

  onPointerMove(pointer: Pointer): void {
    if (this.closeGuide || this.drill || this.clearance || this.survey || this.inspection) return;
    const drag = this.drag;
    if (drag && pointer.down) {
      if (drag.loupe) return this.aim(pointer);
      const dx = pointer.x - drag.x;
      const dy = pointer.y - drag.y;
      if (Math.hypot(dx, dy) > drag.slop) drag.moved = true;
      if (!drag.moved) return;
      if (drag.pan) {
        this.info.classList.remove('holding-repair');
        this.moveView(drag, pointer, 1);
        drag.x = pointer.x;
        drag.y = pointer.y;
        this.updateHover(pointer);
        this.app.canvas.dataset.yardCursor = 'pan';
        this.refundTag.hidden = true;
        return;
      }
      if (this.paintsLine()) {
        const before = drag.plan?.after;
        this.continueFenceStroke(pointer);
        this.updateHover(pointer, before !== drag.plan?.after);
        return;
      }
    }
    this.updateHover(pointer);
  }

  onPointerUp(pointer: Pointer): void {
    const drag = this.drag;
    if (!drag) return;
    if (drag.loupe) {
      // Only commit the tile already shown in the loupe. The last sample
      // can leave the yard to cancel, but cannot buy an unseen placement.
      this.endPress();
      if (!pointer.overCanvas || !inView(this.view, pointer.x, pointer.y) || !this.hover) {
        this.updateHover({ ...pointer, overCanvas: false }, true);
      } else if (this.mode.kind === 'build') this.click(drag.shift);
      else if (this.hoverDevice) this.openInspection(this.hoverDevice.id, this.mode.kind === 'dismantle');
      else this.updateHover({ ...pointer, overCanvas: false }, true);
      return;
    }
    // A small tremor must not shift a repair, a removal or a tap to build.
    // Count coalesced swipes even if the browser delivered no movement event.
    const tap = !drag.moved && Math.hypot(pointer.x - drag.x, pointer.y - drag.y) <= drag.slop;
    const at = tap ? { ...pointer, x: drag.x, y: drag.y } : pointer;
    if (!drag.pan && this.paintsLine()) {
      if (!pointer.overCanvas || !inView(this.view, pointer.x, pointer.y) ||
          !gridCell(unproject(this.view, pointer.x, pointer.y))) return this.onPointerCancel();
      this.continueFenceStroke(at);
      this.endPress();
      const plan = drag.plan;
      if (!plan) return this.updateHover(pointer, true);
      const next = plan.finish(this.state);
      if (next) this.placeDevices(ok(next));
      else this.updateHover(pointer, true);
      if (plan.problem && (!next || plan.stopped)) {
        audio.play('deny');
        this.app.toast(yardErrorText(plan.problem), 'error');
      }
      return;
    }
    this.updateHover(at, drag.moved && drag.pan);
    this.endPress();
    if (!pointer.overCanvas || !inView(this.view, pointer.x, pointer.y)) return;
    if (drag.pan && !tap) return;
    // An animation or a changing preview can alter the painted hit at the
    // very same point. Never charge for something different on release.
    if (drag.pan && drag.button === 0 && (drag.deviceId !== this.hoverDevice?.id || drag.door !== this.hoverDoor)) return;
    if (this.inspectDriveway) {
      const mark = drag.button === 0 ? this.drivewayMark(at) : undefined;
      if (mark !== undefined) return this.openDriveway(mark);
      this.inspectDriveway = false;
      this.updateInfo();
    }
    if (drag.mail) {
      if (this.overDeliverySlip(at)) this.openMailbox();
    } else if (drag.button === 2) this.openBuildWheel(pointer);
    else if (drag.button === 0) {
      if (this.mode.kind === 'idle' && this.hoverDevice && !this.quickRepair) {
        this.openInspection(this.hoverDevice.id);
      } else this.click(drag.shift);
    }
  }

  onPointerCancel(): void {
    this.endPress();
    this.updateHover(this.app.pointer, true);
  }

  private click(shift: boolean): void {
    const s = S();
    const state = this.state;
    if (this.mode.kind === 'build') {
      if (!this.hover) return;
      const type = this.mode.type;
      this.placeDevices(build(state, type, this.hover.x, this.hover.y, this.facing));
      return;
    }
    if (this.mode.kind === 'idle' && this.quickRepair) {
      if (!this.workOpen && !shift) {
        if (this.hoverDevice) this.openInspection(this.hoverDevice.id);
        else if (this.hoverDoor) this.reviewRepairs(this.hoverDoor);
        return;
      }
      if (this.hoverDevice) {
        const d = this.hoverDevice;
        const message = s.device[d.type].name + ' · ' + fmt(s.day.repairHp, { from: healthLabel(d.hp), to: DEVICES[d.type].maxHp });
        this.apply(repairDevice(state, d.id), message, 'build', { kind: 'repair', target: d.type });
      } else if (this.hoverDoor) this.workOnDoor(this.hoverDoor, false);
      return;
    }
    if (this.mode.kind === 'dismantle') {
      if (this.hoverDevice) {
        const at = this.hoverDevice;
        this.hoverDevice = null;
        this.apply(dismantle(state, at.id), s.day.dismantled, 'click', { kind: 'dismantle', type: at.type });
      }
      return;
    }
    if (this.hoverDoor && this.reinforceButtons.has(this.hoverDoor)) {
      if (this.desktop) this.setManagement(true);
      else this.doorsOpen = true;
      this.root.querySelector('.door-toggle')?.setAttribute('aria-expanded', 'true');
      this.reinforceButtons.get(this.hoverDoor)?.focus({ preventScroll: true });
      this.updateInfo();
      return;
    }
    if (this.hoverWhistle) { this.openWhistle(); return; }
    if (this.hoverInvoice && this.invoice) {
      this.invoice.detail.open = true;
      return;
    }
    if (this.hoverKindling && this.bakerVisit) {
      this.bakerVisit.open();
      return;
    }
    if (this.hoverTins) { this.pokeTins(); return; }
    if (this.hoverWreck) {
      if (!epicFlag(state, 'wreckSeen')) {
        this.app.state = markEpic(state, 'wreckSeen');
        this.app.save();
        say('vo_moped_alibi', { interrupt: true });
        this.updateHover(this.app.pointer, true);
      }
      if (state.lastNight?.moped) this.app.toast(mopedResult(state.lastNight.moped));
      return;
    }
    if (this.hoverHouse) { this.hoverHouse.click(); return; }
    if (this.hoverCar && !shift) {
      if (shedInYard(this.state)) {
        this.markOf('shed')?.focus({ preventScroll: true });
        return this.app.toast(line('Regarder dans la remise avant de partir.', 'Check the shed before leaving.'));
      }
      this.root.querySelector<HTMLButtonElement>('.take-car')?.click();
      return;
    }
    if (!this.hoverDevice && !this.hoverDoor) this.poke();
  }

  /** Inspect the mailbox or play with the scenery without spending daylight. */
  private poke(): void {
    const health = this.shownHouseHealth;
    if (this.mailShowing().length > 0 && pickProp(this.view, ['mailbox'], this.app.pointer.x, this.app.pointer.y, health)) {
      this.openMailbox();
      return;
    }
    const prop = pickProp(this.view, ['car', 'well'], this.app.pointer.x, this.app.pointer.y, health);
    if (this.sceneryAction || (prop !== 'car' && prop !== 'well')) return;
    this.sceneryAction = { kind: prop, startedAt: this.time };
    if (prop === 'car' && this.time - this.hornAt > ROBIN_SETTLED_AT) this.hornAt = this.time;
    if (prop === 'well' && this.time - this.frogStart > FROG_LANDS_AT) this.frogStart = this.time;
    audio.play(prop === 'car' ? 'horn' : 'washer');
  }

  private recenter(): void {
    this.clearTrail();
    this.inspectDriveway = false;
    this.endPress();
    this.zoom = this.desktop ? DESKTOP_OVERVIEW : YARD_OVERVIEW;
    this.cx = GRID_W / 2;
    this.cy = GRID_H / 2;
    this.travel();
    this.panelDoor = null;
    this.updateHover(this.app.pointer, true);
  }

  /** Keep the same point on the ground under the cursor or the midpoint of two fingers. */
  private moveView(from: Point, to: Point, factor: number, initial = this.view) {
    const before = unproject(initial, from.x, from.y);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, initial.zoom * factor));
    const after = unproject({ ...initial, zoom: this.zoom }, to.x, to.y);
    this.cx = panLimit(initial.cx + before.gx - after.gx, GRID_W);
    this.cy = panLimit(initial.cy + before.gy - after.gy, GRID_H);
    return before;
  }

  startPinch(from: Pinch): (to: Pinch) => void {
    // The browser reports each finger separately. Measuring from the start prevents a
    // transient change in span at either zoom limit from turning a pan into a zoom.
    const initial = this.view;
    return to => {
      if (this.closeGuide || this.cancelNight || this.whistle || this.buildWheel || this.rot !== initial.rot) return;
      if (from.span < 8 || to.span < 8) return;
      this.moveView(from, to, to.span / from.span, initial);
    };
  }

  onWheel(deltaY: number, pointer: Pointer): void {
    if (deltaY === 0 || this.drag?.loupe || !inView(this.view, pointer.x, pointer.y)) return;
    if (this.mode.kind === 'build' && !this.drag?.plan && !this.drag?.pan) {
      // A high-resolution wheel can deliver a single turn in many small events.
      const now = performance.now();
      if (now - this.lastWheel > 180 || this.wheelTravel * deltaY < 0) this.wheelTravel = 0;
      this.lastWheel = now;
      this.wheelTravel += deltaY;
      if (Math.abs(this.wheelTravel) >= 40) this.turn(deltaY > 0 ? 1 : -1);
      return;
    }
    this.zoomAtPointer(pointer, Math.exp(-deltaY * .0015));
  }

  private zoomAtPointer(pointer: Pointer, factor: number): void {
    this.wheelTravel = 0;
    const inside = pointer.overCanvas && inView(this.view, pointer.x, pointer.y);
    const anchor = inside ? pointer : { x: this.rect.x + this.rect.w / 2, y: this.rect.y + this.rect.h / 2 };
    const before = this.moveView(anchor, anchor, factor);
    // A notch of a wheel, or a key. The small steps of a trackpad are already the movement of a hand.
    if (Math.abs(Math.log(factor)) > .05) this.travel(GLIDE_SECONDS.wheel);
    this.updateHover(pointer, true);
    // Keep drawing through either kind of zoom. If the camera hits a limit
    // and slips off the tile, never bridge the jump with extra paid posts.
    if (this.drag && !(this.drag.pan && this.drag.moved)
      && (!inside || this.hover?.x !== Math.floor(before.gx) || this.hover?.y !== Math.floor(before.gy))) this.stopStroke();
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (this.clearance || this.survey || this.inspection) return;
    if (this.drag && code === 'Escape') return this.onPointerCancel();
    if (this.drag?.loupe) return;
    if (this.drill) return this.drill.onKeyDown(event);
    if (this.closeGuide) {
      if (code === 'Escape') this.closeGuide();
      if (code === 'Tab') {
        event.preventDefault();
        this.app.ui.querySelector<HTMLButtonElement>('.yard-guide-overlay button')?.focus();
      }
      return;
    }
    if (this.cancelNight) {
      if (code === 'Escape') this.cancelNight();
      return;
    }
    if (this.whistle) return;
    const key = event.key.toLowerCase();
    const input = dayInput(event);
    const buildIndex = buildKeys.findIndex(action => dayKey(action) === input);
    if (this.buildWheel) {
      if (code === 'Escape') this.closeBuildWheel();
      if (buildIndex < 0) return;
    }
    const shortcut = (event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y');
    if (code === 'Backspace' || shortcut) {
      if (event.defaultPrevented || document.querySelector('dialog[open]') ||
          (event.target instanceof Element && event.target.closest('input,textarea,[contenteditable]'))) return;
      event.preventDefault();
      this.reviseWork(shortcut && (key === 'y' || event.shiftKey) ? 'redo' : 'undo');
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (!this.buildWheel) {
      if (input === dayKey('map') && !event.repeat && !document.querySelector('dialog[open]')) {
        this.root.querySelector<HTMLButtonElement>('.take-car')?.click();
        return;
      }
      if (!this.desktop && code === 'KeyI' && !event.repeat && !document.querySelector('dialog[open]') &&
          !(event.target instanceof Element && event.target.closest('input,textarea,[contenteditable]'))) {
        this.openInspection(this.hoverDevice?.id);
        return;
      }
      if (code === 'Home' || input === '0') {
        event.preventDefault();
        this.recenter();
        return;
      }
      // On French AZERTY, minus selects slot 6 unless a held fence stroke needs to zoom.
      const zoomIn = key === '+' || code === 'Equal' || code === 'NumpadAdd';
      if ((buildIndex < 0 || this.drag?.plan) && (zoomIn || key === '-' || code === 'Minus' || code === 'NumpadSubtract')) {
        event.preventDefault();
        if (this.drag && !this.drag.plan && !(this.drag.pan && this.drag.moved)) this.endPress();
        this.zoomAtPointer(this.app.pointer, zoomIn ? 1.2 : 1 / 1.2);
        return;
      }
    }
    if (input === dayKey('flip')) this.flip();
    else if (input === dayKey('rotate')) this.turn();
    else if (!this.desktop && code === 'KeyT') this.toggleRoutes();
    else if (code === 'Escape') {
      if (this.desktop && this.doorsOpen) this.setManagement(false);
      else if (this.inspectDriveway || (this.mode.kind === 'idle' && (this.trail || this.footprints))) this.recenter();
      else if (this.mode.kind !== 'idle') this.setMode({ kind: 'idle' });
      else if (this.workOpen || this.doorsOpen || this.tonightOpen) {
        this.workOpen = this.doorsOpen = this.tonightOpen = false;
        this.refresh();
      }
    } else if (buildIndex >= 0) {
      const type = DEVICE_TYPE_IDS[buildIndex];
      if (type) this.setMode({ kind: 'build', type });
    }
  }
}

export { deviceAt };
