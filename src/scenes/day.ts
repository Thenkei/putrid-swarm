import { rememberDaybreak } from './day-retry';
import { stoveOnPorch } from '../core/stove';
import { notebookButton } from './field-notebook';
// Daytime at the refuge: the lot seen from above, the build menu, the doors, and the two ways
// out of the day — the car, or waiting for night.

import dismantleIcon from '../assets/yard-dismantle.png';
import reinforceIcon from '../assets/yard-reinforce.png';
import repairIcon from '../assets/yard-repair.png';
import { epicObject } from './epic-day';
import { epicFlag, markEpic, MOON_NIGHT, packTrail, wreckSector } from '../core/epics';
import { hitsMopedWreck } from '../render/moped-wreck';
import { hitsKindling } from '../render/baker-kindling';
import { bakerMorning } from './baker-morning';
import { pinnedInvoice } from '../core/mechanic-invoice';
import { hitsInvoice } from '../render/pinned-invoice';
import { invoiceDetail } from './mechanic-invoice';
import { blowChiefWhistle, hedgeAnswers, whistleInGrass } from '../core/chief-whistle';
import { hitsWhistle } from '../render/fallen-whistle';
import { prepareWhistlePaintings, WhistleDawn } from './chief-whistle';
import { chiefReport } from '../core/chief-report';
import { chiefReportDetail } from './seal-rack';
import { BARRICADE, DEVICES, HOUSE_MAX_HP, HOUSE_REPAIR, facingsOf, isTrap, turned } from '../core/data/devices';
import { onDriveway, WAGON_CONTACT } from '../core/driveway';
import { BOSS } from '../core/data/enemies';
import { DAY_HOURS } from '../core/data/locations';
import { ORCHARD, hasLeftArm, outageFor } from '../core/orchard';
import { SHED, briefingFor, shedVisit, type Briefing } from '../core/shed';
import { allyFor, guestOf, lookoutFor } from '../core/radio';
import { canRigRattle, rattleForNight, RATTLE_COST, RATTLE_HOURS, rigRattle } from '../core/rattle';
import { LAST_NIGHT, planForNight, SIREN_SECTORS, sirenPackFor, type SirenSector } from '../core/data/waves';
import { canPlanSiren, scheduleSiren, SIREN_COST, sirenForNight } from '../core/siren';
import { drawSirenApproach } from '../render/siren-approach';
import { weekdayOf } from '../core/calendar';
import { bossOfNight, clockLabel, startNight } from '../core/game';
import { ENTRIES, GRID_H, GRID_W, HOUSE_CENTER, SPAWN_CELLS, idx, sectorOf } from '../core/map';
import { computeField, traceRoute } from '../core/pathing';
import { TH, TW, type Point } from '../render/projection';
import type { Cell, Cost, DeviceInstance, DeviceTypeId, Facing, GameState, Result, SectorId } from '../core/types';
import { DEVICE_TYPE_IDS, RESOURCE_IDS, SECTOR_IDS, ok } from '../core/types';
import {
  affordableCount,
  barricadeMaxHp,
  brokenDevices,
  build,
  canAfford,
  daylightRefund,
  deviceAt,
  dismantle,
  fenceCells,
  isFresh,
  lastFresh,
  missingFor,
  placementProblem,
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
  undoLastBuild,
  wasSilent,
} from '../core/yard';
import { STAGE_H, STAGE_W, type App, type Pointer, type Scene } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { S, decimalLabel, durationLabel, fmt, getLang, line } from '../engine/i18n';
import { say, sayAny, sayOnce } from '../engine/voice';
import { applyDaylight, cameraView, dayDeviceVisual, doorSill, drawWorld, houseLights, inView, pickDevice, pickDoor, pickProp, prepareWorld, project, unproject, yardItemVisible, type Ghost, type Particle, type Rot, type SceneryAction, type View, type WorldFrame } from '../render/world';
import { WELL_CLINK_AT } from '../render/well-water';
import { mailboxPaper } from '../render/mailbox-paper';
import { deviceArt } from '../render/defenses';
import { yardRouteChange, type YardRouteChange } from '../render/yard-route-change';
import { DISMANTLE_SECONDS, workDone, WORK_CONTACT, WORK_SECONDS, type DeviceWork, type DoorWork, type RepairWork } from '../render/yard-work';
import { FROG_LANDS_AT, FROG_SPLASH_AT, ROBIN_SETTLED_AT, SquirrelMotion } from '../render/homestead-life';
import { calmMotion } from '../render/lighting';
import { openingSmoke } from '../render/opening-smoke';
import { VISIBLE_DOORS } from '../render/house';
import { costLine, describeCost, inventoryBar } from './common';
import { shellsOf } from '../core/shells';
import { goMap, goNightfall, goTitle } from './flow';

const BUILD_CONTACT = 0.13;
const BUILD_SETTLED = 0.25;

function yardActionIcon(src: string): HTMLImageElement {
  const icon = el('img', { class: 'yard-action-icon' });
  icon.src = src;
  icon.alt = '';
  icon.draggable = false;
  return icon;
}

function doorActionButton(icon: string, label: string, title: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', { class: 'btn icon-btn', title, onClick }, [yardActionIcon(icon)]);
  button.setAttribute('aria-label', label);
  return button;
}

interface Construction {
  readonly at: Cell;
  readonly height: number;
  age: number;
}

/** Sample the path before building refreshes the HUD. A covered sample breaks the line. */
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

const RECT = { x: 292, y: 56, w: 976, h: 652 } as const;
/** Corner radius of the yard's frame; `.yard-frame` in the stylesheet has the same. */
const FRAME_RADIUS = 8;
const MIN_ZOOM = 0.62;
const MAX_ZOOM = 1.5;

/** The view can be centred anywhere on the lot but its outermost cells: past them there is only wood to look at. */
const PAN_INSET = 2;
const panLimit = (value: number, size: number): number => Math.min(size - PAN_INSET, Math.max(PAN_INSET, value));

/** How close a predicted route must pass for a device there to do anything. A barrier only holds what walks into it. */
const coverReach = (type: DeviceTypeId): number => (type === 'barrier' ? 0.5 : DEVICES[type].reach);

/** Where the infected are predicted to walk: sample routes to draw, and every cell stepped on per door. */
interface RouteOverlay {
  readonly routes: Cell[][];
  readonly change?: YardRouteChange;
  /** How many of the predicted routes step on each cell: the worn ground the overlay paints. */
  readonly traffic: Map<number, number>;
  /** Top-left cell of each 2×2 block crossed diagonally by a route. */
  readonly diagonals: Set<number>;
}

interface Forecast extends RouteOverlay {
  readonly byDoor: Readonly<Record<SectorId, RouteOverlay>>;
}

const emptyOverlay = (): RouteOverlay => ({ routes: [], traffic: new Map(), diagonals: new Set() });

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

export interface DayOptions {
  readonly reveal?: boolean;
  readonly arrivedByCar?: boolean;
  readonly deliveredMoped?: boolean;
}

export class DayScene implements Scene {
  private rot: Rot = 0;
  private zoom = 0.69;
  private cx = GRID_W / 2;
  private cy = GRID_H / 2;
  private mode: Mode = { kind: 'idle' };
  /** Which way the piece in hand is turned. */
  private facing: Facing = 0;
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
  private repairPreview: { readonly devices: ReadonlyMap<number, DeviceInstance>; readonly bill: Cost; readonly elapsed: number; readonly left: number } | null = null;
  private readonly reinforceButtons = new Map<SectorId, HTMLButtonElement>();
  private showRoutes = true;
  private sirenPreview: SirenSector | null = null;
  private sirenPreviewAt = -Infinity;
  private sceneryAction: SceneryAction | null = null;
  private mopedAimAt = -Infinity;
  private previousMopedAim: SectorId | undefined;
  private hornAt = -Infinity;
  private frogStart = -Infinity;
  private time = 0;
  private readonly squirrelMotion = new SquirrelMotion();
  private reveal: number;
  private readonly particles: Particle[] = [];
  private readonly construction = new Map<number, Construction>();
  private dismantling: { readonly device: DeviceInstance; readonly lift: number; age: number }[] = [];
  private readonly deviceWork = new Map<number, DeviceWork>();
  private readonly doorWork = new Map<SectorId, DoorWork>();
  private houseWork: RepairWork | undefined;
  private repairSounds: { readonly sound: Sfx; readonly at: number }[] = [];
  private drag: {
    x: number;
    y: number;
    moved: boolean;
    pan: boolean;
    button: number;
    /** Keep the focused repair forecast through the canvas press that blurs its button. */
    repairs: ReadonlyMap<number, DeviceInstance> | undefined;
    mail: boolean;
    painted: boolean;
    stopped: boolean;
    /** A lone post keeps its chosen facing until another post joins it. */
    firstFence: number | null;
    /** Hugo wonders once per stroke how the wagon will get out, not at every post of a fence. */
    drivewayRemarked: boolean;
    strokeCell: Cell | null;
  } | null = null;

  private root!: HTMLElement;
  private info!: HTMLElement;
  private buildWheel: HTMLElement | null = null;
  private deliverySlip: HTMLElement | null = null;
  private mailboxButton: HTMLButtonElement | null = null;
  private houseRooms: HTMLButtonElement[] = [];
  private closeGuide: (() => void) | null = null;
  private bakerVisit: ReturnType<typeof bakerMorning> | null = null;
  private invoice: ReturnType<typeof invoiceDetail> | null = null;
  private whistle: WhistleDawn | null = null;
  private sealReport: ReturnType<typeof chiefReportDetail> | null = null;
  private cancelNight: (() => void) | null = null;
  private refundTag!: HTMLElement;
  private readonly buildIcons = new Map<DeviceTypeId, HTMLImageElement>();
  private routeCache: { devices: readonly DeviceInstance[]; base?: Forecast; preview?: { key: string; forecast: Forecast } } | null = null;
  private ghostCache: { key: string; ghost: Ghost | null; problem: YardError | null } | null = null;

  constructor(
    private readonly app: App,
    private readonly options: DayOptions = {},
  ) {
    this.reveal = options.reveal ? 2.8 : 0;
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('DayScene needs a running game');
    return this.app.state;
  }

  private get view(): View {
    return { rot: this.rot, zoom: this.zoom, cx: this.cx, cy: this.cy, ...RECT };
  }

  enter(): void {
    audio.setAmbience('day');
    audio.setMusic('day');
    if (this.app.state) rememberDaybreak(this.app.state);
    // Painted while the screen is still dark from the scene change, not during the first frame.
    prepareWorld({ ...this.view, rot: this.rot === 0 ? 1 : 0 }, this.view);
    this.root = el('div');
    this.app.ui.append(this.root);
    this.refresh();
    void audio.prepareSample('vo_car_placement');
    if (whistleInGrass(this.state)) {
      prepareWhistlePaintings();
      void audio.prepareSample('chief_dawn_whistle');
    }
    if (this.options.deliveredMoped) this.app.toast(S().encounter.arrival.mopedDelivered, 'good');
  }

  exit(): void {
    this.whistle?.pause();
    delete this.app.canvas.dataset.yardCursor;
  }

  onBlur(): void { this.closeBuildWheel(); this.whistle?.pause(); }

  private openWhistle(): void {
    if (this.whistle || !whistleInGrass(this.state)) return;
    this.drag = null;
    this.root.inert = true;
    this.whistle = new WhistleDawn(() => {
      const next = blowChiefWhistle(this.state);
      if (next === this.state) return false;
      this.app.state = next;
      this.app.save();
      return true;
    }, () => {
      this.whistle?.pause();
      this.whistle?.root.remove();
      this.whistle = null;
      this.root.inert = false;
      this.refresh();
      (this.root.querySelector<HTMLButtonElement>('.whistle-find') ?? this.root.querySelector<HTMLButtonElement>('.topbar button'))?.focus({ preventScroll: true });
    }, hedgeAnswers(this.state));
    this.app.ui.append(this.whistle.root);
    this.whistle.focus();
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

  private refresh(): void {
    const s = S();
    const state = this.state;
    const yard = state.yard;
    this.repairPreview = null;

    const daylight = el('span', { class: 'meter' }, [el('i', { style: { width: `${(state.hoursLeft / DAY_HOURS) * 100}%` } })]);
    const houseMeter = el('span', { class: `meter house ${yard.houseHp <= 35 ? 'low' : ''}` }, [el('i', { style: { width: `${(yard.houseHp / HOUSE_MAX_HP) * 100}%` } })]);
    const topbar = el('div', { class: 'topbar' }, [
      el('span', { class: 'label-strong', text: fmt(s.day.day, { n: state.day, weekday: s.weekday[weekdayOf(state.day)] }) }),
      el('span', { class: 'sep' }),
      el('span', { text: clockLabel(state.hoursLeft) }),
      daylight,
      el('span', { class: 'muted', text: fmt(s.day.hoursLeft, { duration: durationLabel(state.hoursLeft) }) }),
      hasLeftArm(state) ? null : el('span', { class: 'chip-arm', text: s.day.oneArm, title: fmt(s.day.oneArmNote, { duration: durationLabel(ORCHARD.dressingHours) }) }),
      state.shed === 'freed' ? el('span', { class: 'chip-arm chip-shed good', text: s.day.shedFreed, title: fmt(s.day.shedFreedNote, { n: SHED.delivery.wood ?? 0 }) }) : null,
      state.shed === 'chained' ? el('span', { class: 'chip-arm chip-shed', text: s.day.shedChained, title: fmt(s.day.shedChainedNote, { duration: durationLabel(SHED.upkeepHours) }) }) : null,
      inventoryBar(state.inventory, shellsOf(state)),
      el('span', { class: 'sep' }),
      el('span', { text: s.day.house }),
      houseMeter,
      el('button', { class: 'btn icon-btn', text: '☰', title: s.end.menu, onClick: () => goTitle(this.app) }),
    ]);

    // Build menu.
    const cards = DEVICE_TYPE_IDS.map((type, i) => {
      const def = DEVICES[type];
      const selected = this.mode.kind === 'build' && this.mode.type === type;
      const img = el('img');
      this.buildIcons.set(type, img);
      const count = affordableCount(state.inventory, type, state.hoursLeft);
      const affordable = count > 0;
      const tag = def.mode === 'auto' ? s.day.tagAuto : def.mode === 'manual' ? s.day.tagManual : s.day.tagPassive;
      const button = el(
        'button',
        {
          class: `dev-card ${selected ? 'sel' : ''} ${affordable ? '' : 'poor'}`,
          title: `${i + 1}`,
          onClick: () => this.setMode(selected ? { kind: 'idle' } : { kind: 'build', type }),
          onEnter: () => this.showDeviceInfo(type),
          onLeave: () => this.updateInfo(),
        },
        [
          el('span', { class: 'device-thumb' }, [
            img,
            el('small', { class: 'stock-count', text: `×${count}`, title: fmt(s.day.affordable, { n: count }) }),
          ]),
          el('span', { class: 'name' }, [
            el('kbd', { text: String(i + 1) }),
            s.device[type].name,
            el('time', { text: durationLabel(def.buildHours) }),
          ]),
          el('span', { class: 'meta' }, [costLine(def.cost, state.inventory), el('span', { class: `tag tag-${def.mode}`, text: tag })]),
        ],
      );
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-keyshortcuts', String(i + 1));
      button.addEventListener('focus', () => this.showDeviceInfo(type));
      button.addEventListener('blur', () => this.updateInfo());
      return button;
    });
    this.refreshBuildArt();
    const fresh = lastFresh(state);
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
    if (repairs.ok) {
      const brokenIds = new Set(broken.map(d => d.id));
      const devices = new Map(after.yard.devices.filter(d => brokenIds.has(d.id) && !d.broken).map(d => [d.id, d]));
      const preview = { devices, bill, elapsed, left: repairs.value.left };
      for (const event of ['mouseenter', 'mouseleave', 'focus', 'blur']) {
        repairAllButton.addEventListener(event, () => {
          this.repairPreview = repairAllButton.matches(':hover, :focus') ? preview : null;
          this.updateInfo();
        });
      }
    }
    const guideButton = el('button', { class: 'guide-toggle', text: s.day.guide, onClick: () => this.openGuide(guideButton) });
    guideButton.setAttribute('aria-haspopup', 'dialog');
    const panel = el('div', { class: 'panel build-panel' }, [
      el('div', { class: 'build-heading' }, [el('h3', { text: s.day.build }), guideButton]),
      ...cards,
      el('h3', { text: s.day.tools }),
      el('div', { class: 'tool-row' }, [
        el('button', {
          class: `btn ${this.mode.kind === 'dismantle' ? 'sel' : ''}`,
          onClick: () => this.setMode({ kind: this.mode.kind === 'dismantle' ? 'idle' : 'dismantle' }),
        }, [yardActionIcon(dismantleIcon), s.day.dismantle]),
        repairAllButton,
      ]),
      el('div', { class: 'tool-row' }, [el('button', {
        class: 'btn',
        text: s.day.undo,
        disabled: !fresh,
        title: fresh ? fmt(s.day.undoTitle, { name: s.device[fresh.type].name }) : s.day.undoNone,
        onClick: () => this.undo(),
      })]),
    ]);

    // Doors and house. Each door also says how many working traps stand on the way to it.
    const expected = this.expectedSectors();
    const { byDoor } = this.forecast();
    this.reinforceButtons.clear();
    const doorRows = SECTOR_IDS.map((sector) => {
      const cover = yard.devices.filter((d) => !d.broken && isTrap(d.type) && this.covers(d.type, d.x, d.y, byDoor[sector])).length;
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
      const row = el('div', { class: 'row', data: { door: sector } }, [
        el('span', {}, [
          el('button', { class: 'door-location', text: s.sector[sector], title: fmt(s.day.showDoor, { sector: s.sector[sector] }), onClick: () => this.showDoor(sector) }),
          el('span', { class: `cover ${exposed ? 'bad' : cover === 0 ? 'none' : ''}`, text: `${cover}`, title: cover > 0 ? fmt(s.day.covered, { n: cover }) : s.day.uncovered }),
        ]),
        el('span', { class: `meter house ${ratio <= 0.35 ? 'low' : ''}`, title: `${barricade.hp} / ${max}` }, [
          el('i', { style: { width: `${ratio * 100}%` } }),
          repair.ok ? el('span', { class: 'repair-gain', style: { left: `${ratio * 100}%`, width: `${((nextHp - barricade.hp) / max) * 100}%` } }) : null,
        ]),
        button,
      ]);
      row.addEventListener('mouseenter', () => this.inspectDoor(sector));
      row.addEventListener('mouseleave', () => this.inspectDoor(null));
      row.addEventListener('focusin', () => this.inspectDoor(sector));
      row.addEventListener('focusout', () => this.inspectDoor(null));
      return row;
    });
    const houseRow = el('div', { class: 'row' }, [
      el('span', {}, [s.day.house]),
      el('span', { class: `meter house ${yard.houseHp <= 35 ? 'low' : ''}`, title: `${yard.houseHp} / ${HOUSE_MAX_HP}` }, [el('i', { style: { width: `${(yard.houseHp / HOUSE_MAX_HP) * 100}%` } })]),
      yard.houseHp < HOUSE_MAX_HP
        ? doorActionButton(
            repairIcon,
            `${s.day.repair} · ${s.day.house}`,
            `${fmt(s.day.houseRepair, { hp: HOUSE_REPAIR.amount })} · ${describeCost(HOUSE_REPAIR.cost)} · ${durationLabel(HOUSE_REPAIR.hours)}`,
            () => this.apply(repairHouse(this.state), s.day.repaired, 'build'),
          )
        : el('span'),
    ]);
    const doors = el('div', { class: 'panel door-chips' }, [...doorRows, houseRow]);

    const boss = bossOfNight(state.day);
    const tonight = el('div', { class: 'panel tonight' }, [
      el('b', { text: `${s.day.tonight} · ${fmt(s.night.night, { n: state.day })}` }),
      el('div', { text: fmt(s.day.tonightFrom, { sectors: expected.map((sector) => s.sector[sector]).join(', ') }) }),
      el('div', { class: 'muted', text: boss ? fmt(s.day.tonightBoss, { name: s.neighbor[boss].name }) : s.day.tonightUnknown }),
      this.rattlePanel(),
      this.sirenPanel(),
      this.briefing(briefingFor(state)),
      this.radioBriefing(),
    ]);

    const viewTools = el('div', { class: 'view-tools' }, [
      el('button', { class: 'btn icon-btn', text: s.day.flip, onClick: () => this.flip() }),
      el('button', { class: `btn icon-btn ${this.showRoutes ? 'sel' : ''}`, text: s.day.routes, onClick: () => this.toggleRoutes() }),
    ]);

    const outOfTime = state.hoursLeft < 0.25;
    const actions = el('div', { class: 'day-actions' }, [
      tonight,
      el('button', { class: `btn ${outOfTime ? '' : 'btn-primary'}`, disabled: state.hoursLeft < 0.5, onClick: () => goMap(this.app) }, [s.day.takeCar]),
      el('button', { class: `btn ${outOfTime ? 'btn-primary' : ''}`, onClick: event => this.askNight(event.currentTarget as HTMLElement) }, [s.day.waitNight]),
    ]);

    this.info = el('div', { class: 'panel info-card' });
    // The window onto the yard, seated in the desk like the panels around it.
    const frame = el('div', { class: 'yard-frame', style: { left: `${RECT.x}px`, top: `${RECT.y}px`, width: `${RECT.w}px`, height: `${RECT.h}px` } });
    this.refundTag = el('div', { class: 'yard-refund' });
    frame.append(this.refundTag);
    // The clock runs from 07:00 to 19:00. The slip turns up after noon.
    if (state.day === BOSS.mail.deliveryNight - 1 && state.hoursLeft <= 7) {
      if (!this.deliverySlip) {
        this.deliverySlip = el('section', { class: 'delivery-slip postal-paper' }, [
          el('strong', { text: s.registeredLetter.slip }),
          el('p', { text: s.registeredLetter.notice }),
          el('button', { class: 'btn', text: s.registeredLetter.putAway, onClick: () => {
            if (this.deliverySlip) this.deliverySlip.hidden = true;
            this.positionMailboxButton();
            this.mailboxButton?.focus({ preventScroll: true });
          } }),
        ]);
        this.deliverySlip.hidden = true;
      }
      panel.append(this.deliverySlip);
      this.mailboxButton = el('button', {
        class: 'mailbox-read', title: s.registeredLetter.readSlip, onClick: () => this.readDeliverySlip(),
      });
      this.mailboxButton.setAttribute('aria-label', s.registeredLetter.readSlip);
      frame.append(this.mailboxButton);
      this.positionMailboxButton();
    } else {
      this.deliverySlip = null;
      this.mailboxButton = null;
    }

    let curiosity = epicObject(this.app, () => this.refresh(), (sector, previous) => {
      this.mopedAimAt = this.time;
      this.previousMopedAim = previous;
      this.zoom = Math.max(.94, this.zoom);
      this.showDoor(sector);
    });
    // Every morning after the shed, not only the first: the picture is what says he is still there.
    const visit = shedVisit(state);
    if (visit) this.bakerVisit ??= bakerMorning(visit === 'bundle');
    else this.bakerVisit = null;
    if (this.bakerVisit) {
      curiosity ??= el('div', { class: 'refuge-curiosities' });
      curiosity.prepend(this.bakerVisit.detail);
    }
    const invoice = pinnedInvoice(state);
    if (invoice) {
      this.invoice ??= invoiceDetail(invoice, () => {
        this.zoom = Math.max(1.08, this.zoom);
        this.showDoor(invoice.sector, false);
      });
      curiosity ??= el('div', { class: 'refuge-curiosities' });
      curiosity.prepend(this.invoice.detail);
    }
    const whistle = whistleInGrass(state);
    if (whistle) {
      const sector = sectorOf(Math.floor(whistle.x), Math.floor(whistle.y));
      const label = line('Sifflet dans l’herbe', 'Whistle on the ground') + ' · ' + s.sector[sector];
      curiosity ??= el('div', { class: 'refuge-curiosities' });
      curiosity.prepend(el('button', { class: 'whistle-find', text: label, onClick: () => this.openWhistle() }));
    }
    // The Chief's report lies where he fell, beside the whistle, or at the gate: read through the day after his night.
    const report = chiefReport(state);
    if (report) {
      this.sealReport ??= chiefReportDetail(report, () => {
        this.zoom = Math.max(1.08, this.zoom);
        this.showDoor(report.sector, false);
      });
      curiosity ??= el('div', { class: 'refuge-curiosities' });
      curiosity.append(this.sealReport.detail);
    } else this.sealReport = null;
    // A room of the house is entered by its plaque on the house itself, not from the list of curiosities.
    this.houseRooms = Array.from(curiosity?.querySelectorAll<HTMLButtonElement>('.house-room') ?? []);
    frame.append(...this.houseRooms);
    if (curiosity?.childElementCount) frame.append(curiosity);
    this.positionHouseRooms();
    const side = el('div', { class: 'day-side' }, [doors, notebookButton(this.app, undefined, undefined, 'shelf')]);
    this.closeBuildWheel();
    this.root.replaceChildren(frame, topbar, panel, viewTools, side, actions, this.info);
    this.panelDoor = SECTOR_IDS.find((_, index) => doorRows[index]?.matches(':hover')) ?? null;
    this.updateHover(this.app.pointer, true);
  }

  private rattlePanel(): HTMLElement | null {
    const s = S();
    const armed = rattleForNight(this.state);
    if (armed) {
      return el('button', {
        class: 'door-location rattle-rigged',
        text: fmt(s.rattle.armed, { sector: s.sector[armed] }),
        onClick: () => this.showDoor(armed),
      });
    }
    const outage = outageFor(this.state);
    if (!outage) return null;
    const icon = el('img');
    icon.alt = '';
    const url = assetUrl('rattle_tins');
    if (url) icon.src = url;
    return el('details', { class: 'rattle-plan' }, [
      el('summary', {}, [url ? icon : null, fmt(s.rattle.forecast, { sector: s.sector[outage.sector] })]),
      el('p', { text: s.rattle.pick }),
      el('div', { class: 'rattle-price' }, [
        costLine(RATTLE_COST, this.state.inventory), ` · ${durationLabel(RATTLE_HOURS)}`,
      ]),
      el('div', { class: 'rattle-controls' }, [
        el('button', {
          class: 'btn',
          text: s.rattle.arm,
          disabled: !canRigRattle(this.state),
          onClick: () => {
            const next = rigRattle(this.state, outage.sector);
            if (!next) return;
            this.apply(ok(next), '', null);
            audio.play('tin', 0.45);
            this.showDoor(outage.sector);
            this.root.querySelector<HTMLButtonElement>('.rattle-rigged')?.focus();
          },
        }),
      ]),
    ]);
  }

  private sirenPanel(): HTMLElement | null {
    const state = this.state;
    const armed = sirenForNight(state);
    const pack = sirenPackFor(state.day);
    if (!pack || (!armed && !canPlanSiren(state))) return null;
    const { siren: s, sector } = S();
    const selected = armed ?? this.sirenPreview;
    const detail = selected ? fmt(s.moved, { wave: pack.wave, n: pack.pack.count, from: sector[pack.pack.sector], to: sector[selected] }) : s.pick;
    const afford = state.inventory.battery >= SIREN_COST.battery;
    const controls = armed
      ? [el('button', { class: 'btn', text: s.inspect, onClick: () => this.previewSiren(armed) })]
      : SIREN_SECTORS.map(id => {
          const button = el('button', { class: `btn ${selected === id ? 'sel' : ''}`, data: { sirenRoute: id }, text: sector[id], onClick: () => this.previewSiren(id) });
          button.setAttribute('aria-pressed', String(selected === id));
          return button;
        });
    return el('section', { class: 'siren-forecast', data: { armed: String(Boolean(armed)) } }, [
      el('strong', { text: s.title }),
      el('span', { class: 'siren-route', text: detail }),
      el('div', { class: 'siren-controls' }, controls),
      armed ? el('span', { class: 'siren-armed', text: s.armed }) : el('button', {
        class: 'btn btn-primary',
        text: afford ? s.arm : s.empty,
        disabled: !selected || !afford,
        onClick: () => {
          if (!selected) return;
          const next = scheduleSiren(this.state, selected);
          if (next && this.apply(ok(next), s.armed, 'click')) this.sirenPreviewAt = this.time;
        },
      }),
    ]);
  }

  private previewSiren(sector: SirenSector): void {
    this.sirenPreview = sector;
    this.sirenPreviewAt = this.time;
    this.mode = { kind: 'idle' };
    this.showRoutes = true;
    this.showDoor(sector);
    this.refresh();
    this.root.querySelector<HTMLButtonElement>(`[data-siren-route="${sector}"]`)?.focus();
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
    if (guestOf(state)) lines.push(el('div', { text: fmt(s.day.briefGuest, { name }) }));
    const lookout = lookoutFor(state);
    if (lookout) {
      if (lookout.rows.length === 0) lines.push(el('div', { text: s.day.briefLookoutNone }));
      else {
        lines.push(el('div', { text: s.day.briefLookout }));
        for (const row of lookout.rows) {
          lines.push(
            el('div', { class: 'brief-row' }, [
              el('b', { text: fmt(s.day.briefSector, { sector: s.sector[row.sector], n: row.total }) }),
              el('span', { text: [...row.kinds.map((k) => `${s.enemy[k.type]} ×${k.count}`), ...(row.boss ? [fmt(s.day.briefBoss, { name: s.enemy[row.boss.type], w: row.boss.wave })] : [])].join(', ') }),
            ]),
          );
        }
        if (lookout.missed > 0) lines.push(el('div', { class: 'muted', text: fmt(s.day.briefLookoutMissed, { n: lookout.missed }) }));
      }
    }
    return lines.length > 0 ? el('div', { class: 'brief' }, lines) : null;
  }

  /** What the baker in the shed said about tonight, if he said anything that matters today. */
  private briefing(brief: Briefing | null): HTMLElement | null {
    if (!brief) return null;
    const s = S();
    if (brief.kind === 'chief') {
      const c = brief.chief;
      // His own words first, as he said them in the shed. The figures are the small print.
      return el('div', { class: 'brief' }, [
        el('div', { text: s.day.briefBaker + ' ' + s.voice.vo_baker_chief }),
        el('div', { class: 'brief-figures muted', text: fmt(s.day.briefChief, { every: decimalLabel(c.whistleEvery), haste: c.whistleHaste, secs: decimalLabel(c.whistleSeconds), radius: decimalLabel(c.auraRadius), aura: c.auraShield, self: c.selfShield }) }),
      ]);
    }
    return el('div', { class: 'brief' }, [
      el('div', { text: s.day.briefTonight }),
      ...brief.sectors.map((row) =>
        el('div', { class: 'brief-row' }, [
          el('b', { text: fmt(s.day.briefSector, { sector: s.sector[row.sector], n: row.total }) }),
          el('span', {
            text: [...row.kinds.map((k) => `${s.enemy[k.type]} ×${k.count}`), ...(row.boss ? [fmt(s.day.briefBoss, { name: s.enemy[row.boss.type], w: row.boss.wave })] : [])].join(', '),
          }),
        ]),
      ),
    ]);
  }

  private openGuide(opener: HTMLButtonElement): void {
    if (this.closeGuide) return;
    this.closeBuildWheel();
    this.drag = null;
    const s = S();
    const title = el('h2', { text: s.day.guideTitle });
    title.id = 'yard-guide-title';
    const sections = s.day.guideSections.map(section => el('section', {}, [
      el('h3', { text: section.title }),
      el('dl', {}, section.controls.flatMap(({ gesture, action }) => [
        el('dt', {}, [el('kbd', { text: gesture })]), el('dd', { text: action }),
      ])),
    ]));
    const close = (): void => {
      dialog.remove();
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
    this.app.ui.append(dialog);
    this.app.refreshPointer();
    resume.focus();
  }

  /** The plaques of the house's rooms stand over its roof, whichever side the yard is seen from. */
  private positionHouseRooms(): void {
    if (!this.houseRooms.length) return;
    const roof = project(this.view, HOUSE_CENTER.x, HOUSE_CENTER.y);
    this.houseRooms.forEach((room, index) => {
      room.style.left = `${roof.x - RECT.x}px`;
      room.style.top = `${roof.y - RECT.y - 66 * this.view.zoom - index * 50}px`;
    });
  }

  private positionMailboxButton(): void {
    if (!this.mailboxButton) return;
    this.mailboxButton.hidden = !this.deliverySlip?.hidden;
    const { x, y, width, height } = mailboxPaper(this.view);
    const style = this.mailboxButton.style;
    style.left = `${x - RECT.x}px`;
    style.top = `${y - RECT.y}px`;
    style.width = `${width}px`;
    style.height = `${height}px`;
  }

  private overDeliverySlip(pointer: Pointer): boolean {
    if (!this.deliverySlip?.hidden) return false;
    const paper = mailboxPaper(this.view);
    return pointer.x >= paper.x - 2 && pointer.x <= paper.x + paper.width + 2
      && pointer.y >= paper.y - 2 && pointer.y <= paper.y + paper.height + 2;
  }

  private readDeliverySlip(): void {
    if (!this.deliverySlip?.hidden) return;
    this.deliverySlip.hidden = false;
    this.positionMailboxButton();
    audio.play('letter_fold', .50);
    this.deliverySlip.querySelector('button')?.focus({ preventScroll: true });
  }

  private showDeviceInfo(type: DeviceTypeId): boolean {
    const s = S();
    const def = DEVICES[type];
    this.info.replaceChildren(
      el('b', { text: s.device[type].name }),
      s.device[type].desc,
      el('div', {}, [costLine(def.cost, this.state.inventory), el('span', { class: 'muted', text: `  ·  ${durationLabel(def.buildHours)}` })]),
    );
    const shortage = this.buildShortage(type);
    if (shortage) this.info.append(el('div', { class: 'bad', text: shortage }));
    return !shortage;
  }

  private buildShortage(type: DeviceTypeId): string {
    const def = DEVICES[type];
    const s = S();
    const missing = describeCost(missingFor(this.state.inventory, def.cost));
    const timeShort = def.buildHours - this.state.hoursLeft;
    return [
      missing && fmt(s.err.cannot_afford, { list: missing }),
      timeShort > 1e-9 && fmt(s.err.missingDaylight, { duration: durationLabel(timeShort) }),
    ].filter(Boolean).join(' · ');
  }

  private inspectDoor(sector: SectorId | null): void {
    this.panelDoor = sector;
    this.updateInfo();
  }

  private showDoor(sector: SectorId, audible = true): void {
    const view = cameraView(sector, RECT, this.zoom);
    this.drag = null;
    if (audible) audio.play('camera');
    if (this.rot !== view.rot) {
      this.rot = view.rot;
      this.refreshBuildArt();
    }
    this.cx = view.cx;
    this.cy = view.cy;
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

  private updateInfo(): void {
    const s = S();
    this.refundTag.hidden = true;
    this.previewHp = undefined;
    this.reinforcementPreview = null;
    if (this.repairPreview) {
      const { bill, elapsed, left } = this.repairPreview;
      this.info.replaceChildren(
        el('b', { text: s.day.repairPreview }),
        el('div', {}, [costLine(bill, this.state.inventory), ` · ${durationLabel(elapsed)}`]),
      );
      if (left > 0) this.info.append(el('div', { class: 'muted', text: fmt(s.day.repairPreviewLeft, { n: left }) }));
      return;
    }
    const sector = this.inspectedDoor;
    if (this.hoverMail) {
      this.info.replaceChildren(el('b', { text: s.registeredLetter.slip }), s.registeredLetter.readSlip);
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
    if (this.hoverWreck) {
      this.info.replaceChildren(el('b', { text: line('Épave de la mob', 'Moped wreck') }),
        epicFlag(this.state, 'wreckSeen') ? line('La roue ne tourne plus.', 'The wheel has stopped.')
          : line('Cliquer pour examiner', 'Click to examine'));
      return;
    }
    if (sector) {
      const door = this.state.yard.barricades[sector];
      const reinforcing = this.reinforceButtons.get(sector)?.matches(':hover, :focus');
      const work = reinforcing ? reinforceBarricade(this.state, sector) : repairBarricade(this.state, sector);
      const hp = work.ok ? work.value.yard.barricades[sector].hp : undefined;
      if (reinforcing) this.reinforcementPreview = work.ok ? sector : null;
      else this.previewHp = hp;
      this.info.replaceChildren(
        el('b', { text: fmt(s.day.door, { sector: s.sector[sector] }) }),
        hp === undefined ? `${door.hp} / ${barricadeMaxHp(door.level)}` : fmt(s.day.repairHp, { from: door.hp, to: hp }),
      );
      if (reinforcing) this.info.append(el('div', {}, [
        `${s.day.doorReinforce} · `, costLine(BARRICADE.reinforceCost, this.state.inventory),
        ` · ${durationLabel(BARRICADE.reinforceHours)}`,
      ]));
      else if (hp !== undefined) this.info.append(el('div', { text: this.doorRepairLabel(hp - door.hp) }));
      if (!work.ok && (reinforcing || door.hp < barricadeMaxHp(door.level))) this.info.append(el('div', { class: 'bad', text: yardErrorText(work.error) }));
      if (this.showRoutes && this.mode.kind !== 'build' && this.forecast().byDoor[sector].traffic.size === 0) {
        this.info.append(el('div', { class: 'muted', text: s.day.noDoorPaths }));
      }
      if (this.panelDoor && !VISIBLE_DOORS[this.rot].includes(sector)) {
        this.info.append(el('div', { class: 'muted', text: fmt(s.day.showDoorHint, { sector: s.sector[sector] }) }));
      }
      return;
    }
    if (this.mode.kind === 'build') {
      if (!this.showDeviceInfo(this.mode.type)) return;
      const { ghost, problem } = this.currentGhost();
      if (problem && this.hover) this.info.append(el('div', { style: { color: '#ff8a78', marginTop: '4px' }, text: yardErrorText(problem) }));
      else if (ghost && isTrap(ghost.type)) {
        // The most useful thing to know before paying: will anybody actually walk into it?
        const idle = this.ghostIdle();
        this.info.append(el('div', { style: { color: idle ? '#ffc24a' : '#c8f08a', marginTop: '4px' }, text: idle ? s.day.offRoute : s.day.onRoute }));
      } else if (DEVICES[this.mode.type].blocks) this.info.append(el('div', { class: 'muted', style: { marginTop: '4px' }, text: s.day.dragHint }));
      if (ghost?.ok && DEVICES[ghost.type].blocks) this.info.append(this.routePreviewNote(this.forecast().change));
      // On the barn track the wagon decides what becomes of the piece: said before it is paid for.
      const carHints = { break: s.day.drivewayBreak, push: s.day.drivewayHorn, rollOver: s.day.drivewaySpikes };
      const carHint = ghost && !problem && onDriveway(ghost.x, ghost.y) ? carHints[WAGON_CONTACT[ghost.type]] : undefined;
      this.info.append(el('div', { class: 'muted', style: { marginTop: '4px' }, text: carHint ?? s.day.turnHint }));
      return;
    }
    const device = this.hoverDevice;
    if (device) {
      const def = DEVICES[device.type];
      const format = new Intl.NumberFormat(getLang(), { maximumFractionDigits: 2 });
      const hp = device.hp > 0 && device.hp < .01 ? `< ${format.format(.01)}` : format.format(device.hp);
      const lines: (HTMLElement | string)[] = [el('b', { text: `${s.device[device.type].name}${device.broken ? ` · ${s.day.broken}` : ''}` })];
      lines.push(`${hp} / ${def.maxHp}`);
      const tally = tallyOf(this.state, device);
      if (tally && !device.broken) {
        // What the night made of it: the one honest review of where it stands.
        const text =
          tally.fired === 0
            ? s.day.tallySilent
            : device.type === 'barrier'
              ? fmt(s.day.tallyBarrier, { fired: tally.fired, hits: tally.hits })
              : fmt(tally.kills > 0 ? s.day.tallyKills : s.day.tally, { fired: tally.fired, hits: tally.hits, kills: tally.kills });
        lines.push(el('div', { class: tally.fired === 0 ? 'tally silent' : 'tally', text }));
      }
      if (device.broken || device.hp < def.maxHp) {
        lines.push(el('div', {}, [fmt(s.day.repairHp, { from: hp, to: def.maxHp }), ' · ', costLine(repairCostOf(device.type), this.state.inventory), ` · ${durationLabel(def.buildHours / 2)}`]));
      }
      if (this.mode.kind === 'idle' && this.quickRepair) lines.push(s.day.repairHint);
      const fresh = isFresh(device, this.state.day);
      const refund = refundOf(device, this.state.day);
      const timeBack = daylightRefund(device, this.state);
      const timeText = timeBack > 0 ? ` · +${durationLabel(timeBack)}` : '';
      lines.push(el('div', {}, [`${s.day.dismantle} → ${s.day.refund} `, costLine(refund), timeText]));
      if (this.mode.kind === 'dismantle') {
        const point = project(this.view, device.x + 0.5, device.y + 0.5);
        this.refundTag.replaceChildren(costLine(refund, undefined, '+'), timeText);
        this.refundTag.hidden = false;
        const left = point.x < RECT.x + RECT.w / 2;
        this.refundTag.style.left = `${point.x - RECT.x + (left ? 16 : -16)}px`;
        this.refundTag.style.top = `${Math.max(18, Math.min(RECT.h - 18, point.y - RECT.y - 10 * this.zoom))}px`;
        this.refundTag.style.transform = left ? 'translateY(-50%)' : 'translate(-100%, -50%)';
        if (this.showRoutes && def.blocks && !device.broken && this.forecast(device).traffic.has(idx(device.x, device.y))) {
          lines.push(el('div', { class: 'tally silent', text: s.day.dismantleGap }));
        }
        if (this.showRoutes && def.blocks && !device.broken) lines.push(this.routePreviewNote(this.forecast(device).change));
      }
      if (fresh) lines.push(el('div', { class: 'tally', text: s.day.freshNote }));
      lines.push(el('div', { class: 'muted', text: s.day.placedTurnHint }));
      this.info.replaceChildren(...lines);
      return;
    }
    const hint = this.mode.kind === 'dismantle' ? s.day.dismantleHint : s.day.selectHint;
    this.info.replaceChildren(el('span', { class: 'muted', text: hint }));
  }

  private openBuildWheel(pointer: Pointer): void {
    const s = S();
    const radius = 142;
    const cx = Math.max(RECT.x + radius, Math.min(RECT.x + RECT.w - radius, pointer.x));
    const cy = Math.max(RECT.y + radius, Math.min(RECT.y + RECT.h - radius, pointer.y));
    const layer = el('div', { class: 'build-wheel-layer' });
    const wheel = el('div', { class: 'build-wheel', style: {
      left: `${cx - radius}px`, top: `${cy - radius}px`, width: `${2 * radius}px`, height: `${2 * radius}px`,
    } });
    wheel.setAttribute('role', 'group');
    wheel.setAttribute('aria-label', s.day.build);
    const preview = el('div', { class: 'wheel-preview', style: {
      left: `${cx - radius}px`,
      ...(cy + radius + 100 <= RECT.y + RECT.h ? { top: `${cy + radius + 4}px` } : { bottom: `${STAGE_H - cy + radius + 4}px` }),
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
      const count = affordableCount(this.state.inventory, type, this.state.hoursLeft);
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
      const count = affordableCount(this.state.inventory, type, this.state.hoursLeft);
      const button = el('button', {
        class: `wheel-choice ${selected ? 'sel' : ''} ${count ? '' : 'poor'}`,
        style: { left: `${radius + 90 * Math.sin(angle)}px`, top: `${radius - 90 * Math.cos(angle)}px` },
        onClick: () => this.setMode({ kind: 'build', type }),
      }, [el('span', { class: 'wheel-piece' }, [
        this.buildIcons.get(type)?.cloneNode(true),
        el('span', {}, [el('kbd', { text: String(i + 1) }), s.device[type].name]),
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
    this.root.append(layer);
    wheel.querySelector<HTMLButtonElement>('.sel, .wheel-hand')?.focus({ preventScroll: true });
  }

  private closeBuildWheel(): void {
    if (!this.buildWheel) return;
    this.buildWheel.remove();
    this.buildWheel = null;
  }

  private setMode(mode: Mode): void {
    audio.play('click');
    this.drag = null;
    this.mode = mode;
    // A facing only palisades have does not carry over to a trap.
    if (mode.kind === 'build' && this.facing >= facingsOf(mode.type)) this.facing = 0;
    this.ghostCache = null;
    this.refresh();
  }

  private flip(): void {
    audio.play('camera');
    this.drag = null;
    this.rot = this.rot === 0 ? 1 : 0;
    this.ghostCache = null;
    this.refreshBuildArt();
    this.updateHover(this.app.pointer, true);
  }

  /** Turns the piece in hand, or the placed device under the pointer when nothing is being built. */
  private turn(direction: 1 | -1 = 1): void {
    if (this.mode.kind === 'build') {
      audio.play('click');
      this.facing = turned(this.mode.type, this.facing, direction);
      this.ghostCache = null;
      this.refreshBuildArt();
      this.updateInfo();
      return;
    }
    if (this.hoverDevice) this.apply(turnDevice(this.state, this.hoverDevice.id), '', 'click');
  }

  private toggleRoutes(): void {
    this.showRoutes = !this.showRoutes;
    this.refresh();
  }

  /** Takes back the last piece laid today, whole: materials and daylight. */
  private undo(): void {
    this.drag = null;
    const result = undoLastBuild(this.state);
    if (!result.ok) {
      audio.play('deny');
      this.app.toast(yardErrorText(result.error), 'error');
      return;
    }
    const { device } = result.value;
    if (this.hoverDevice?.id === device.id) this.hoverDevice = null;
    this.apply(ok(result.value.state), fmt(S().day.undone, { name: S().device[device.type].name }), 'click');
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
    this.apply(ok(result.value.state), left > 0 ? fmt(s.day.repairedSome, { n: repaired, left }) : fmt(s.day.repairedAll, { n: repaired }), 'build');
  }

  private askNight(opener: HTMLElement): void {
    if (this.cancelNight) return;
    const s = S();
    const proceed = (): void => {
      const result = startNight(this.state);
      if (!result.ok) return;
      this.app.state = result.value;
      this.app.save();
      goNightfall(this.app);
    };
    if (this.state.hoursLeft < 1) {
      proceed();
      return;
    }
    const stay = el('button', { class: 'btn', text: s.day.waitNo, onClick: () => this.cancelNight?.() });
    const leave = el('button', { class: 'btn btn-primary', text: s.day.waitYes, onClick: proceed });
    const prompt = el('p', { text: fmt(s.day.waitNightConfirm, { duration: durationLabel(this.state.hoursLeft) }) });
    prompt.id = 'wait-night-question';
    const modal = el('div', { class: 'modal' }, [
      el('div', { class: 'card', style: { width: '520px', padding: '20px 24px' } }, [
        prompt, el('div', { class: 'actions' }, [stay, leave]),
      ]),
    ]);
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', prompt.id);
    modal.addEventListener('keydown', event => {
      if (event.code !== 'Tab') return;
      event.preventDefault();
      (document.activeElement === stay ? leave : stay).focus();
    });
    const overlay = el('div', {}, [modal]);
    this.cancelNight = () => {
      overlay.remove();
      this.cancelNight = null;
      this.root.inert = false;
      opener.focus({ preventScroll: true });
      this.app.refreshPointer();
    };
    this.drag = null;
    this.root.inert = true;
    this.app.ui.append(overlay);
    this.app.refreshPointer();
    stay.focus();
  }

  /** Commits a state transition or explains why it was refused. */
  private apply(result: Result<GameState, YardError>, okMessage: string, sound: Sfx | null): boolean {
    if (!result.ok) {
      audio.play('deny');
      this.app.toast(yardErrorText(result.error), 'error');
      return false;
    }
    const before = this.state.yard;
    this.app.state = result.value;
    this.app.save();
    const repair = this.recordWork(before, result.value.yard);
    if (sound) {
      if (repair && !calmMotion()) this.repairSounds.push({ sound, at: this.time + WORK_CONTACT });
      else audio.play(sound);
    }
    if (okMessage) this.app.toast(okMessage, 'good');
    this.routeCache = null;
    this.ghostCache = null;
    this.refresh();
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
    if (!this.apply(result, message, reinforce ? 'bolt_seat' : 'build')) return;
    const sill = doorSill(this.view, sector);
    // Keep the site and its health bar out from under the right-hand controls.
    if (fromPanel && (!VISIBLE_DOORS[this.rot].includes(sector)
      || sill.x < 370 || sill.x > 982 || sill.y < 215 || sill.y > 595)) {
      this.showDoor(sector, false);
      const onFace = doorSill(this.view, sector);
      const foot = unproject(this.view, onFace.x, onFace.y);
      const centre = unproject(this.view, RECT.x + RECT.w * .53, RECT.y + RECT.h * .57);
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
    let repaired = false;
    if (after.houseHp > before.houseHp) {
      this.houseWork = { from: before.houseHp, age: 0 };
      repaired = true;
    }
    for (const sector of SECTOR_IDS) {
      const previous = before.barricades[sector];
      const next = after.barricades[sector];
      if (next.hp > previous.hp || next.level > previous.level) {
        this.doorWork.set(sector, { from: previous.hp, fromLevel: previous.level, age: 0 });
        repaired = true;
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
        } else if (next.hp > device.hp || (device.broken && !next.broken)) {
          this.deviceWork.set(device.id, { from: device.hp, wasBroken: device.broken, age: 0 });
          repaired = true;
        }
      }
    }
    return repaired;
  }

  private placeDevice(type: DeviceTypeId, at: Cell, facing = this.facing, alignFirst: number | null = null): number | null {
    const id = this.state.yard.nextDeviceId;
    let result = build(this.state, type, at.x, at.y, facing);
    if (result.ok && alignFirst !== null) result = turnDevice(result.value, alignFirst, facing);
    if (result.ok) this.facing = facing;
    if (!this.apply(result, '', null)) return null;
    if (onDriveway(at.x, at.y) && !this.drag?.drivewayRemarked) {
      const spoken = say('vo_car_placement');
      if (this.drag) this.drag.drivewayRemarked = spoken > 0;
    }
    this.dismantling = this.dismantling.filter(({ device }) => device.x !== at.x || device.y !== at.y);
    if (calmMotion()) audio.play('build');
    else {
      const height = type === 'log' || type === 'barrier' ? 43 : type === 'net' ? 21 : 32;
      this.construction.set(id, { at, height, age: 0 });
    }
    return id;
  }

  private advanceConstruction(dt: number): void {
    for (const [id, placement] of this.construction) {
      const before = placement.age;
      placement.age += dt;
      if (before < BUILD_CONTACT && placement.age >= BUILD_CONTACT && this.state.yard.devices.some(device => device.id === id)) {
        audio.play('build');
        if (!calmMotion()) this.particles.push({ kind: 'burst', x: placement.at.x + 0.5, y: placement.at.y + 0.5, age: 0, life: 0.44, radius: 0.8 });
      }
      if (placement.age >= BUILD_SETTLED) this.construction.delete(id);
    }
  }

  private placementLift(id: number): number {
    const placement = this.construction.get(id);
    if (!placement || calmMotion()) return 0;
    const { age, height } = placement;
    if (age < BUILD_CONTACT) return height * (1 - (age / BUILD_CONTACT) ** 2);
    const rebound = (age - BUILD_CONTACT) / (BUILD_SETTLED - BUILD_CONTACT);
    return 5 * 4 * rebound * (1 - rebound);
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
      const repaired = repairs?.get(d.id);
      const work = this.deviceWork.get(d.id);
      return {
        ...dayDeviceVisual(repaired ?? d, d.id === hoverId, marksSilent && wasSilent(state, d)),
        placementLift: this.placementLift(d.id), repairPreview: repaired !== undefined,
        ...(work && { repair: work }),
      };
    });
  }

  // ───────────────────────────── Derived view data ─────────────────────────────

  private currentGhost(): { ghost: Ghost | null; problem: YardError | null } {
    if (this.mode.kind !== 'build' || !this.hover) return { ghost: null, problem: null };
    const type = this.mode.type;
    const key = `${type}:${this.facing}:${this.hover.x}:${this.hover.y}:${this.state.yard.devices.length}:${this.state.hoursLeft}`;
    if (this.ghostCache?.key === key) return this.ghostCache;
    const def = DEVICES[type];
    let problem = placementProblem(this.state.yard, type, this.hover.x, this.hover.y);
    if (!problem && this.state.hoursLeft + 1e-9 < def.buildHours) problem = { code: 'no_time', needed: def.buildHours };
    if (!problem && !canAfford(this.state.inventory, def.cost)) problem = { code: 'cannot_afford', missing: missingFor(this.state.inventory, def.cost) };
    this.ghostCache = { key, ghost: { type, x: this.hover.x, y: this.hover.y, facing: this.facing, ok: problem === null }, problem };
    return this.ghostCache;
  }

  /**
   * Where the infected will walk with the yard as it stands or with a palisade previewed:
   * three sample routes per stretch of tree line for the dashed overlay, and every cell any of
   * them would step on, grouped by the door they end at.
   */
  private routePreviewNote(change: YardRouteChange | undefined): HTMLElement {
    if (!change) return el('div', { class: 'muted', text: line('Les trajets tracés restent identiques.', 'The marked routes stay the same.') });
    return el('div', { class: 'yard-route-legend' }, [
      change.removed.length ? el('span', { class: 'former', text: line('Ancien tracé', 'Previous route') }) : null,
      change.added.length ? el('span', { class: 'new', text: line('Nouveau tracé', 'New route') }) : null,
    ]);
  }

  private forecast(removing: DeviceInstance | null = null, currentOnly = false): Forecast {
    const devices = this.state.yard.devices;
    const ghost = currentOnly ? null : this.currentGhost().ghost;
    const preview = ghost && ghost.ok && DEVICES[ghost.type].blocks ? ghost : null;
    const key = preview ? `place:${idx(preview.x, preview.y)}` : removing ? `remove:${removing.id}` : '';
    if (this.routeCache?.devices !== devices) this.routeCache = { devices };
    const cache = this.routeCache;
    if (!key && cache.base) return cache.base;
    if (key && cache.preview?.key === key) return cache.preview.forecast;

    const fences = fenceCells(devices);
    if (preview) fences.add(idx(preview.x, preview.y));
    if (removing) fences.delete(idx(removing.x, removing.y));
    const fields = Object.fromEntries(SECTOR_IDS.map((sector) => [sector, computeField(ENTRIES[sector], { blocked: fences })])) as Record<SectorId, Float32Array>;
    const overlay = emptyOverlay();
    const byDoor = { portail: emptyOverlay(), grange: emptyOverlay(), arriere: emptyOverlay(), verger: emptyOverlay() };
    for (const sector of SECTOR_IDS) {
      const cells = SPAWN_CELLS[sector];
      const drawn = new Set([cells[1], cells[Math.floor(cells.length / 2)], cells[cells.length - 2]]);
      for (const cell of cells) {
        // Same choice the simulation makes: the home door unless another is clearly closer.
        let target = sector;
        let best = fields[sector][idx(cell.x, cell.y)] as number;
        for (const other of SECTOR_IDS) {
          const d = fields[other][idx(cell.x, cell.y)] as number;
          if (d * 1.35 < best) {
            best = d;
            target = other;
          }
        }
        if (!Number.isFinite(best)) continue;
        const route = traceRoute(fields[target], cell, fences);
        const approach = byDoor[target];
        let previous = cell;
        for (const step of route) {
          const cellIndex = idx(step.x, step.y);
          approach.traffic.set(cellIndex, (approach.traffic.get(cellIndex) ?? 0) + 1);
          overlay.traffic.set(cellIndex, (overlay.traffic.get(cellIndex) ?? 0) + 1);
          if (step.x !== previous.x && step.y !== previous.y) {
            const corner = idx(Math.min(step.x, previous.x), Math.min(step.y, previous.y));
            approach.diagonals.add(corner);
            overlay.diagonals.add(corner);
          }
          previous = step;
        }
        if (drawn.has(cell)) {
          approach.routes.push(route);
          overlay.routes.push(route);
        }
      }
    }
    if (!key) return cache.base = { ...overlay, byDoor };
    const before = this.forecast(null, true);
    const change = yardRouteChange(before.routes, overlay.routes);
    const forecast: Forecast = { ...overlay, byDoor, ...(change && { change }) };
    cache.preview = { key, forecast };
    return forecast;
  }

  /** True when a device of that type on that cell would have a predicted route within reach. */
  private covers(type: DeviceTypeId, x: number, y: number, overlay: RouteOverlay): boolean {
    const reach = coverReach(type);
    const near = (cell: number, offset: number) =>
      Math.hypot(cell % GRID_W + offset - x, Math.floor(cell / GRID_W) + offset - y) <= reach;
    for (const cell of overlay.traffic.keys()) if (near(cell, 0)) return true;
    // On a one-cell diagonal, the closest point to another tile centre can also be its midpoint.
    for (const corner of overlay.diagonals) if (near(corner, 0.5)) return true;
    return false;
  }

  /** The trap being placed is allowed, but nothing is predicted to come within its reach. */
  private ghostIdle(): boolean {
    const ghost = this.currentGhost().ghost;
    if (!ghost || !ghost.ok || !isTrap(ghost.type)) return false;
    return !this.covers(ghost.type, ghost.x, ghost.y, this.forecast());
  }

  /** The approaches tonight's infected come from: the tracks the protagonist found this morning. */
  private expectedSectors(): SectorId[] {
    const seen = new Set(planForNight(this.state.day, sirenForNight(this.state) ?? this.sirenPreview).waves.flatMap((wave) => wave.groups.map((group) => group.sector)));
    return SECTOR_IDS.filter((sector) => seen.has(sector));
  }

  // ───────────────────────────── Loop ─────────────────────────────

  update(dt: number): void {
    if (this.closeGuide) return;
    if (this.whistle) { this.whistle.update(dt); return; }
    const previousTime = this.time;
    this.time += dt;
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
    if (paintingWork && this.mode.kind !== 'build' && this.app.pointer.overCanvas && !this.drag?.moved) this.updateHover(this.app.pointer);
    if (this.repairSounds.length) {
      for (const cue of this.repairSounds) if (cue.at <= this.time || calmMotion()) audio.play(cue.sound);
      this.repairSounds = calmMotion() ? [] : this.repairSounds.filter(cue => cue.at > this.time);
    }
    for (const particle of this.particles) particle.age += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) if ((this.particles[i] as Particle).age >= (this.particles[i] as Particle).life) this.particles.splice(i, 1);
  }

  render(ctx: CanvasRenderingContext2D): void {
    const state = this.state;
    const removing = this.mode.kind === 'dismantle' && this.hoverDevice && !this.hoverDevice.broken && DEVICES[this.hoverDevice.type].blocks
      ? this.hoverDevice
      : null;
    const focus = this.mode.kind === 'build' || removing ? null : this.inspectedDoor ?? this.sirenPreview;
    const forecast = this.showRoutes || this.mode.kind === 'build' ? this.forecast(removing) : null;
    const overlay = focus ? forecast?.byDoor[focus] : forecast;
    const placing = this.currentGhost().ghost;
    const ghost = placing ? { ...placing, idle: this.ghostIdle() } : null;
    const hoverId = (this.mode.kind === 'idle' && this.quickRepair) || this.mode.kind === 'dismantle' ? this.hoverDevice?.id : undefined;
    const marksSilent = this.showRoutes && this.mode.kind !== 'build';
    const devices = this.deviceVisuals(hoverId, marksSilent);
    const def = this.mode.kind === 'build' ? DEVICES[this.mode.type] : null;
    // Out of build mode, the trap under the pointer shows how far it reaches.
    const reaching = !def && this.hoverDevice && isTrap(this.hoverDevice.type) && !this.hoverDevice.broken ? this.hoverDevice : null;
    const reachDef = reaching ? DEVICES[reaching.type] : def;
    const barrier = reachDef?.id === 'barrier';
    const rattle = rattleForNight(state);
    const frame: WorldFrame = {
      time: this.time,
      night: false,
      laundrySheet: state.day === MOON_NIGHT,
      mailboxSlip: this.deliverySlip?.hidden === true,
      treePointer: this.app.pointer.overCanvas && !this.buildWheel && inView(this.view, this.app.pointer.x, this.app.pointer.y) ? this.app.pointer : null,
      mopedWreck: wreckSector(state),
      porchStove: stoveOnPorch(state),
      bakerKindling: this.bakerVisit?.freed === true,
      pinnedInvoice: this.invoice?.sector,
      fallenWhistle: whistleInGrass(state),
      packTrail: packTrail(state),
      carPresent: true,
      ...(this.options.arrivedByCar && { exhaustAge: this.time }),
      sceneryAction: this.sceneryAction,
      ...(epicFlag(state, 'moped') && !epicFlag(state, 'spent') && { parkedMoped: {
        sector: SECTOR_IDS[epicFlag(state, 'lane') % SECTOR_IDS.length]!,
        previous: this.previousMopedAim, aimAge: this.time - this.mopedAimAt,
      } }),
      homesteadLife: { day: state.day, hornAge: this.time - this.hornAt, wellAge: this.time - this.frogStart, squirrelMotion: this.squirrelMotion },
      ...(rattle && { rattle: { sector: rattle, struckAt: null } }),
      devices,
      ...(this.dismantling.length > 0 && {
        dismantling: this.dismantling.map(({ device, lift, age }) => ({
          device: { ...dayDeviceVisual(device), placementLift: lift }, progress: age / DISMANTLE_SECONDS,
        })),
      }),
      ...(this.doorWork.size && { doorWork: this.doorWork }),
      ...(this.houseWork && { houseWork: this.houseWork }),
      barricades: state.yard.barricades,
      houseHpRatio: this.shownHouseHealth,
      decals: state.yard.decals,
      enemies: [],
      particles: this.particles,
      ghost,
      // While placing something the routes are the whole point, so they show regardless of the toggle.
      ...(overlay && { routes: overlay.routes, traffic: overlay.traffic }),
      ...(overlay?.change && { routeChange: overlay.change }),
      hoverCell: reaching ? { x: reaching.x, y: reaching.y } : this.hover,
      hoverRadius: !barrier && reachDef && reachDef.mode !== 'passive' ? Math.max(reachDef.radius, reachDef.reach) : 0,
      ...(barrier && (ghost?.ok === true || (this.mode.kind === 'idle' && reaching !== null)) && { hoverBarrier: ghost?.facing ?? reaching?.facing ?? 0 }),
      showBuildable: this.mode.kind === 'build',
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
    ctx.roundRect(RECT.x, RECT.y, RECT.w, RECT.h, FRAME_RADIUS);
    ctx.clip();
    drawWorld(ctx, this.view, frame);
    this.positionMailboxButton();
    this.positionHouseRooms();
    // The hour it is: the light warms as the daylight runs out, and the lamps come on before dark.
    applyDaylight(ctx, this.view, 1 - state.hoursLeft / DAY_HOURS, houseLights(this.rot, frame.barricades, frame.houseHpRatio), this.time);
    if (this.showRoutes && this.mode.kind === 'idle' && this.sirenPreview) {
      drawSirenApproach(ctx, this.view, this.sirenPreview, this.time - this.sirenPreviewAt);
    }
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
  }

  // ───────────────────────────── Input ─────────────────────────────

  private get quickRepair(): boolean {
    if (this.hoverDevice) return this.hoverDevice.broken || this.hoverDevice.hp < DEVICES[this.hoverDevice.type].maxHp;
    if (!this.hoverDoor) return false;
    const door = this.state.yard.barricades[this.hoverDoor];
    return door.hp < barricadeMaxHp(door.level);
  }

  private updateHover(pointer: Pointer, refreshInfo = false, inspected?: SectorId): void {
    const view = this.view;
    const before = `${this.hover?.x},${this.hover?.y},${this.hoverDevice?.id},${this.inspectedDoor},${this.hoverMail},${this.hoverWreck},${this.hoverKindling},${this.hoverInvoice},${this.hoverWhistle}`;
    const inside = pointer.overCanvas && inView(view, pointer.x, pointer.y);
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
    if (inspected) this.panelDoor = inspected;
    else if (inside) this.panelDoor = null;
    if (!inside) {
      this.hover = null;
      this.hoverDevice = null;
      this.hoverDoor = null;
    } else {
      const g = unproject(view, pointer.x, pointer.y);
      const cell = { x: Math.floor(g.gx), y: Math.floor(g.gy) };
      this.hover = cell.x >= 0 && cell.y >= 0 && cell.x < GRID_W && cell.y < GRID_H ? cell : null;
      if (this.mode.kind === 'build' || this.hoverWreck || this.hoverKindling || this.hoverInvoice || this.hoverWhistle) {
        this.hoverDevice = null;
        this.hoverDoor = null;
      } else {
        const picked = pickDevice(view, visuals, pointer.x, pointer.y, false, health, { time: this.time });
        this.hoverDevice = picked ? (this.state.yard.devices.find((d) => d.id === picked.id) ?? null) : null;
        this.hoverDoor = this.hoverDevice ? null : pickDoor(view, pointer.x, pointer.y, health, this.time);
      }
    }
    let cursor = '';
    if (inside) {
      if (this.hoverMail) cursor = 'inspect';
      else if (this.mode.kind === 'dismantle') cursor = this.mode.kind;
      else if (this.mode.kind === 'idle' && this.quickRepair) cursor = 'repair';
      else if (this.hoverWhistle || this.hoverInvoice || this.hoverKindling || (this.hoverWreck && !epicFlag(this.state, 'wreckSeen'))) cursor = 'inspect';
    }
    if (this.app.canvas.dataset.yardCursor !== cursor) this.app.canvas.dataset.yardCursor = cursor;
    const after = `${this.hover?.x},${this.hover?.y},${this.hoverDevice?.id},${this.inspectedDoor},${this.hoverMail},${this.hoverWreck},${this.hoverKindling},${this.hoverInvoice},${this.hoverWhistle}`;
    if (refreshInfo || before !== after) this.updateInfo();
  }

  onPointerDown(pointer: Pointer, event: PointerEvent): void {
    if (!inView(this.view, pointer.x, pointer.y)) return;
    const mail = event.button === 0 && this.overDeliverySlip(pointer);
    // The touch tap opens the paper on release. Suppress the compatibility mouse press that can take its focus away.
    if (mail && event.pointerType === 'touch') event.preventDefault();
    this.drag = {
      mail,
      x: pointer.x,
      y: pointer.y,
      moved: false,
      pan: mail || event.button !== 0 || this.mode.kind === 'idle',
      button: event.button,
      repairs: event.button === 0 ? this.repairPreview?.devices : undefined,
      painted: false,
      stopped: false,
      firstFence: null,
      drivewayRemarked: false,
      strokeCell: null,
    };
    // Palisades are drawn, not clicked one by one: the first goes down at once, the rest follow the pointer.
    if (!this.drag.pan && this.paintsLine()) {
      this.updateHover(pointer);
      this.drag.strokeCell = this.hover;
      if (this.hover) this.paint(this.hover, true);
    }
  }

  private paintsLine(): boolean {
    return this.mode.kind === 'build' && DEVICES[this.mode.type].blocks;
  }

  private continueFenceStroke(pointer: Pointer): void {
    const drag = this.drag;
    this.updateHover(pointer);
    if (!drag || drag.stopped) return;
    const before = drag.strokeCell;
    const view = this.view;
    const start = { x: drag.x, y: drag.y };
    const from = unproject(view, start.x, start.y);
    const to = unproject(view, pointer.x, pointer.y);
    drag.x = pointer.x;
    drag.y = pointer.y;
    let target = this.hover;
    if (!target) {
      drag.strokeCell = null;
      drag.firstFence = null;
      return;
    }
    if (!before) {
      drag.strokeCell = target;
      this.paint(target);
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
        drag.firstFence = null;
        startsLine = true;
        continue;
      }
      this.paint(cell, false, startsLine ? undefined : facing);
      startsLine = false;
      if (drag.stopped) break;
    }
  }

  /**
   * Builds the selected palisade on the hovered cell while the button is held. While dragging,
   * cells that cannot take one (built on, scenery) are passed over; running out of planks or of
   * daylight, or sealing a route, ends the line with the reason. The first cell is a plain click
   * and always answers.
   */
  private paint(at: Cell, first = false, facing?: Facing): void {
    const drag = this.drag;
    if (!drag || drag.stopped || this.mode.kind !== 'build') return;
    drag.painted = true;
    const { x, y } = at;
    if (!first) {
      const problem = placementProblem(this.state.yard, this.mode.type, x, y);
      if (problem?.code === 'occupied' || problem?.code === 'not_buildable') return;
    }
    const id = this.placeDevice(this.mode.type, at, facing, drag.firstFence);
    if (id !== null) drag.firstFence = facing === undefined ? id : null;
    else if (!first) drag.stopped = true;
  }

  onPointerMove(pointer: Pointer): void {
    if (this.closeGuide) return;
    const drag = this.drag;
    if (drag && pointer.down) {
      const dx = pointer.x - drag.x;
      const dy = pointer.y - drag.y;
      if (Math.hypot(dx, dy) > 6) drag.moved = true;
      if (drag.moved && drag.pan) {
        // Use the current camera for both samples, including any zoom since the last move.
        const view = this.view;
        const before = unproject(view, drag.x, drag.y);
        const now = unproject(view, pointer.x, pointer.y);
        this.cx = panLimit(this.cx + before.gx - now.gx, GRID_W);
        this.cy = panLimit(this.cy + before.gy - now.gy, GRID_H);
        drag.x = pointer.x;
        drag.y = pointer.y;
        this.updateHover(pointer);
        this.app.canvas.dataset.yardCursor = 'pan';
        this.refundTag.hidden = true;
        return;
      }
      if (!drag.pan && this.paintsLine()) {
        this.continueFenceStroke(pointer);
        return;
      }
    }
    this.updateHover(pointer);
  }

  onPointerUp(pointer: Pointer): void {
    const drag = this.drag;
    if (!drag) return;
    if (!drag.pan && this.paintsLine() && pointer.overCanvas) this.continueFenceStroke(pointer);
    this.updateHover(pointer, drag.moved && drag.pan);
    this.drag = null;
    if (!pointer.overCanvas || !inView(this.view, pointer.x, pointer.y)) return;
    if ((drag.moved && drag.pan) || drag.painted) return;
    if (drag.mail) {
      if (this.overDeliverySlip(pointer)) this.readDeliverySlip();
    } else if (drag.button === 2) this.openBuildWheel(pointer);
    else if (drag.button === 0) this.click();
  }

  onPointerCancel(): void {
    this.drag = null;
    this.updateHover(this.app.pointer, true);
  }

  private click(): void {
    const s = S();
    const state = this.state;
    if (this.mode.kind === 'build') {
      if (!this.hover) return;
      const type = this.mode.type;
      this.placeDevice(type, this.hover);
      return;
    }
    if (this.mode.kind === 'idle' && this.quickRepair) {
      if (this.hoverDevice) this.apply(repairDevice(state, this.hoverDevice.id), s.day.repaired, 'build');
      else if (this.hoverDoor) this.workOnDoor(this.hoverDoor, false);
      return;
    }
    if (this.mode.kind === 'dismantle') {
      if (this.hoverDevice) {
        const at = this.hoverDevice;
        this.hoverDevice = null;
        this.apply(dismantle(state, at.id), s.day.dismantled, 'click');
      }
      return;
    }
    if (this.hoverWhistle) { this.openWhistle(); return; }
    if (this.hoverInvoice && this.invoice) {
      this.invoice.detail.open = true;
      this.invoice.detail.querySelector('summary')?.focus();
      return;
    }
    if (this.hoverKindling && this.bakerVisit) {
      this.bakerVisit.detail.open = true;
      this.bakerVisit.detail.querySelector('summary')?.focus();
      return;
    }
    if (this.hoverWreck) {
      if (!epicFlag(state, 'wreckSeen')) {
        this.app.state = markEpic(state, 'wreckSeen');
        this.app.save();
        say('vo_moped_alibi', { interrupt: true });
        this.updateHover(this.app.pointer, true);
      }
      return;
    }
    if (!this.hoverDevice && !this.hoverDoor) this.poke();
  }

  /** Inspect the mailbox or play with the scenery without spending daylight. */
  private poke(): void {
    const health = this.shownHouseHealth;
    if (this.deliverySlip && pickProp(this.view, ['mailbox'], this.app.pointer.x, this.app.pointer.y, health)) {
      this.readDeliverySlip();
      return;
    }
    const prop = pickProp(this.view, ['car', 'well'], this.app.pointer.x, this.app.pointer.y, health);
    if (this.sceneryAction || (prop !== 'car' && prop !== 'well')) return;
    this.sceneryAction = { kind: prop, startedAt: this.time };
    if (prop === 'car' && this.time - this.hornAt > ROBIN_SETTLED_AT) this.hornAt = this.time;
    if (prop === 'well' && this.time - this.frogStart > FROG_LANDS_AT) this.frogStart = this.time;
    audio.play(prop === 'car' ? 'horn' : 'washer');
  }

  onWheel(deltaY: number, pointer: Pointer): void {
    if (!inView(this.view, pointer.x, pointer.y)) return;
    if (this.mode.kind === 'build' && !this.drag?.painted && !this.drag?.pan) {
      if (deltaY !== 0) this.turn(deltaY > 0 ? 1 : -1);
      return;
    }
    const before = unproject(this.view, pointer.x, pointer.y);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * Math.exp(-deltaY * 0.0015)));
    const after = unproject(this.view, pointer.x, pointer.y);
    this.cx = panLimit(this.cx + before.gx - after.gx, GRID_W);
    this.cy = panLimit(this.cy + before.gy - after.gy, GRID_H);
    this.updateHover(pointer, true);
    // At the pan limits a zoom can put a different tile under the pointer.
    if (this.drag && !(this.drag.pan && this.drag.moved)
      && (this.hover?.x !== Math.floor(before.gx) || this.hover?.y !== Math.floor(before.gy))) this.drag = null;
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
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
    if (this.buildWheel) {
      if (code === 'Escape') this.closeBuildWheel();
      if (!code.startsWith('Digit')) return;
    }
    if (code === 'KeyR') this.flip();
    else if (code === 'KeyF') this.turn();
    else if (code === 'KeyT') this.toggleRoutes();
    else if (code === 'Backspace') this.undo();
    else if (code === 'Escape') {
      if (this.mode.kind !== 'idle') this.setMode({ kind: 'idle' });
    } else if (code.startsWith('Digit')) {
      const type = DEVICE_TYPE_IDS[Number(code.slice(5)) - 1];
      if (type) this.setMode({ kind: 'build', type });
    }
  }
}

export { deviceAt };
