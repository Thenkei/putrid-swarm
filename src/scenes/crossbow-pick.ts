// The crossbow at night, picked from the cameras: « Sortir tirer » puts the main feed into picking, the player
// chooses whom the bolt is for, and Hugo goes out to that side's opening for one bolt. While he is out the desk is
// his empty chair: the feed runs on, dimmed, and nothing on the desk answers until the bar or the shutter is back.

import { boltsLeft } from '../core/crossbow';
import { OPENINGS, SORTIE, sortieRefusal } from '../core/crossbow-night';
import { cyclePick, firstPick, pickable, pickAt, pickOrder, Trip, tripCockSoundAt, tripSeconds, type SightBody, type TripEvent } from '../core/crossbow-pick';
import { sectorOf } from '../core/map';
import type { Enemy, NightSim } from '../core/night';
import type { GameState, NeighborId, SectorId } from '../core/types';
import type { App, Pointer } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, getLang, S } from '../engine/i18n';
import { drawFeedBolt, drawImpact, drawPickMark, drawPickTick, pickTickAt, spreadTicks, type Point } from '../render/crossbow-sight';
import { barnWindowPoint, doorStance, type HouseDoor } from '../render/house';
import { figureHeight } from '../render/infected';
import { calmMotion } from '../render/lighting';
import { inView, project, unproject, type View } from '../render/projection';
import { cameraFigureVisible, doorSill } from '../render/world';
import { clamp01, smoothstep } from '../render/noise';
import { oneArmed } from './common';
import type { CrossbowBolt } from './crossbow-bolt';
import { CrossbowDesk } from './crossbow-desk';

/** Pixels around a figure's chest a click still counts for him: they are small on a camera. */
const PICK_SLACK = 30;
/** How dark the feed goes while nobody is at the desk, and while he stands in the opening: the bolt is what he went out for. */
const UNATTENDED_SHADE = 0.42, SHOT_SHADE = 0.1;
/** How fast the shade comes and goes (per second), and how long the yard stays clear once the bolt has left. */
const SHADE_RATE = 9, CLEAR_AFTER_SHOT = 0.95;
/** How high above the sill the bolt leaves, in feed pixels at zoom 1: a man's shoulder at a door, the barn roof at a window. */
const LOOSE_HEIGHT = { door: 30, window: 51 } as const;
/** Seconds after the shot before the bar or the shutter is heard again: the bolt's sounds and the count come first. */
const CLOSE_AFTER_SHOT = 0.6;
/** How long « Personne à viser de ce côté » stays on the feed. */
const NOTE_SECONDS = 2.2;
const PICK_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
/** Seconds the sight takes to cross from the one who was chosen to the one Hugo turns to. */
const TURN_SLIDE = 0.35;
/** Pixels above a head where its tick points down. */
const TICK_LIFT = 6;

interface Picking {
  readonly sector: SectorId;
  readonly estimate: string;
  selected: number | null;
  /** The order ← → walk, left to right as they were first offered (`pickOrder`). */
  order: number[];
}

const inSectorOf = (sector: SectorId) => (x: number, y: number): boolean => sectorOf(Math.floor(x), Math.floor(y)) === sector;

export class CrossbowPick {
  private readonly post: CrossbowDesk;
  private picking: Picking | null = null;
  private trip: Trip | null = null;
  /** The figures that can be picked, where the main feed drew them on its last frame (stage pixels). */
  private bodies: SightBody[] = [];
  private feed: View | null = null;
  private feedSector: SectorId | null = null;
  private barnFraming = 0;
  private ticks: ReadonlyMap<number, Point> = new Map();
  private pointerSeen: { x: number; y: number } | null = null;
  private shot: { at: number; from: Point; to: Point; staysUp: boolean } | null = null;
  /** Where the sight stood on the feed's last frame while Hugo was out, and where it set off from when he turned. */
  private sightAt: Point | null = null;
  private swing: { at: number; from: Point } | null = null;
  private closeAt: number | null = null;
  /** What is over the feed right now, on its way to what this moment of the trip asks for. */
  private shade = 0;
  private cockSounded = false;
  private note: { text: string; until: number; sector: SectorId } | null = null;
  private readonly bandText = el('span');
  private readonly estimate = el('span', { class: 'crossbow-estimate' });
  private readonly warning = el('span', { class: 'crossbow-warning' });
  private readonly orders = el('span', { class: 'crossbow-orders' });
  private readonly band = el('div', { class: 'crossbow-band' }, [this.bandText, this.estimate, this.warning, this.orders]);
  private readonly actions = el('div', { class: 'crossbow-actions' });
  private readonly submit = el('button', { class: 'btn btn-primary', onClick: () => this.confirm() });
  private readonly awayTitle = el('strong');
  private readonly awayClock = el('span');
  private readonly awayNotice = el('div', { class: 'desk-away crossbow-away' }, [this.awayTitle, this.awayClock]);

  constructor(
    private readonly app: App,
    private readonly sim: NightSim,
    desk: HTMLElement,
    private readonly camera: () => SectorId,
    /** A night page is open, or anything else holds the desk. */
    private readonly pageOpen: () => boolean,
  ) {
    this.post = new CrossbowDesk(app, sim, desk, camera, () => this.press());
    this.band.setAttribute('role', 'status');
    this.band.hidden = true;
    this.awayNotice.hidden = true;
    this.awayNotice.setAttribute('role', 'status');
    if (!this.post.control) return;
    const s = S().crossbowNight.pick;
    this.submit.append(el('span', { class: 'crossbow-shortcut', text: S().night.space }), s.confirm);
    this.submit.setAttribute('aria-keyshortcuts', 'Enter Space');
    // Holding Enter to open the selector must not auto-activate the newly focused button.
    this.submit.addEventListener('keydown', event => {
      if (event.repeat && event.key === 'Enter') event.preventDefault();
    });
    const previous = el('button', { class: 'btn', text: '‹', onClick: () => this.cycle(-1) });
    const next = el('button', { class: 'btn', text: '›', onClick: () => this.cycle(1) });
    previous.setAttribute('aria-label', s.previous);
    previous.setAttribute('aria-keyshortcuts', 'ArrowLeft');
    next.setAttribute('aria-label', s.next);
    next.setAttribute('aria-keyshortcuts', 'ArrowRight');
    this.actions.append(previous, next, this.submit, el('button', { class: 'btn', text: s.cancel, onClick: () => this.cancel() }));
    this.actions.setAttribute('role', 'group');
    this.actions.setAttribute('aria-label', s.controls);
    desk.append(this.band, this.actions, this.awayNotice);
    this.syncBand();
    this.sync();
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('The crossbow needs a running game');
    return this.app.state;
  }

  /** What a bolt going in does, for this view and any other that looses one tonight. */
  get bolt(): CrossbowBolt {
    return this.post.bolt;
  }

  /** Hugo is away from the desk: the night must be stepped with nobody at it. */
  get out(): boolean {
    return this.trip?.away ?? false;
  }

  /** The main feed is choosing a target: its keys and its clicks belong to the selector. */
  get choosing(): boolean {
    return this.picking !== null;
  }

  get opening(): HouseDoor | undefined {
    const trip = this.trip;
    if (!trip || trip.arrivedAt === null) return;
    const age = this.sim.time - trip.arrivedAt;
    const returning = trip.phase === 'back' ? this.sim.time - (trip.until - SORTIE[trip.opening].back) : -Infinity;
    const close = trip.outcome === 'shot' ? CLOSE_AFTER_SHOT : 0;
    const shut = trip.outcome === 'pushed' ? .16 : .35;
    const open = calmMotion() ? Number(returning < close)
      : smoothstep(0, .35, age) * (1 - smoothstep(close, close + shut, returning));
    if (open > 0) return { sector: trip.sector, open, overBarn: trip.sector === 'grange' };
  }

  /** Draw the upstairs window and the yard in the same live picture during a barn sortie. */
  frame(view: View): View {
    if (this.camera() !== 'grange' || this.barnFraming <= 0) return view;
    const t = smoothstep(0, 1, this.barnFraming);
    const zoomed = { ...view, zoom: view.zoom * (1 - .16 * t) };
    const port = barnWindowPoint(zoomed);
    const shift = Math.max(0, view.y + 79 - port.y) * t;
    const before = unproject(zoomed, view.x, view.y);
    const after = unproject(zoomed, view.x, view.y + shift);
    return { ...zoomed, cx: zoomed.cx + before.gx - after.gx, cy: zoomed.cy + before.gy - after.gy };
  }

  private sync(): void {
    this.post.sync(this.out, this.picking !== null);
  }

  /** The desk's button or C: start choosing on the side the camera shows, or stop choosing. */
  private press(): void {
    if (this.out || !this.post.control) return;
    if (this.picking) {
      this.cancel();
      return;
    }
    this.note = null;
    const sector = this.camera();
    const s = S().crossbowNight.pick;
    if (this.sim.cameraLost === sector) {
      this.showNote(s.blind);
      return;
    }
    const refusal = sortieRefusal(this.sim, sector, boltsLeft(this.state), this.pageOpen());
    if (refusal) {
      this.post.refuse(refusal);
      this.syncBand();
      this.sync();
      return;
    }
    const ids = this.visibleTargets(sector);
    if (ids.length === 0) {
      this.showNote(s.none);
      return;
    }
    audio.play('click');
    const seconds = tripSeconds(OPENINGS[sector], oneArmed(this.state));
    const estimate = fmt(s.estimate, { s: seconds.toLocaleString(getLang(), { maximumFractionDigits: 1 }) });
    this.picking = { sector, estimate, selected: firstPick(this.sim, ids, sector), order: pickOrder([], this.bodies) };
    this.ticks = this.selectionTicks(this.picking.order);
    this.pointerSeen = null;
    this.sync();
    this.syncBand();
    this.submit.focus({ preventScroll: true });
  }

  /** Keep the desk's urgent door alert in sight before committing to a trip. */
  warn(text: string): void {
    setText(this.warning, text);
  }

  private cancel(): void {
    const restore = this.actions.contains(document.activeElement);
    this.picking = null;
    this.sync();
    this.syncBand();
    if (restore) this.post.control?.focus({ preventScroll: true });
  }

  private showNote(text: string): void {
    audio.play('deny');
    this.post.clearRefusal();
    this.sync();
    this.note = { text, until: this.sim.time + NOTE_SECONDS, sector: this.camera() };
    this.syncBand();
  }

  private visibleTargets(sector: SectorId): number[] {
    if (this.feedSector !== sector || this.sim.cameraLost === sector) return [];
    const eligible = new Set(pickable(this.sim, inSectorOf(sector)));
    return this.bodies.filter(body => eligible.has(body.id)).map(body => body.id);
  }

  private cycle(step: 1 | -1): void {
    const picking = this.picking;
    if (!picking) return;
    const ids = new Set(this.visibleTargets(picking.sector));
    picking.order = pickOrder(picking.order, this.bodies.filter(body => ids.has(body.id)));
    picking.selected = cyclePick(picking.order, picking.selected, step);
    if (picking.selected !== null) audio.play('click');
    this.syncBand();
  }

  /** Space, Enter or a click on a mark: Hugo goes for the one chosen. The refusals are asked again, the night has moved on. */
  private confirm(): void {
    const picking = this.picking;
    if (!picking) return;
    if (this.camera() !== picking.sector) {
      this.cancel();
      return;
    }
    const target = picking.selected;
    if (target === null || !this.visibleTargets(picking.sector).includes(target)) {
      audio.play('deny');
      return;
    }
    const refusal = sortieRefusal(this.sim, picking.sector, boltsLeft(this.state), this.pageOpen());
    if (refusal) {
      this.post.refuse(refusal);
      this.cancel();
      return;
    }
    this.picking = null;
    const trip = new Trip(this.sim, picking.sector, target, oneArmed(this.state), inSectorOf(picking.sector));
    this.trip = trip;
    this.shot = null;
    this.sightAt = null;
    this.swing = null;
    this.closeAt = null;
    this.cockSounded = false;
    this.post.opening(trip.opening);
    // Said as he gets up: the trip leaves no pause on the sill for it, and it runs out before the bolt does.
    this.post.sayFirst();
    this.app.refreshPointer();
    this.sync();
    this.syncBand();
  }

  /** Called once a frame after the night has been stepped. */
  update(dt: number): void {
    if (this.note && (this.note.sector !== this.camera() || this.sim.time >= this.note.until)) this.note = null;
    const picking = this.picking;
    if (picking) {
      if (this.sim.cameraLost === picking.sector) {
        this.cancel();
        this.showNote(S().crossbowNight.pick.blind);
      } else if (this.camera() !== picking.sector || this.pageOpen() || this.sim.outcome !== 'ongoing' || boltsLeft(this.state) === 0) this.cancel();
      else this.follow(picking);
    }
    const trip = this.trip;
    if (trip) this.step(trip);
    const shade = this.shadeDue();
    this.shade = calmMotion() ? shade : shade + (this.shade - shade) * Math.exp(-dt * SHADE_RATE);
    const barn = this.picking?.sector === 'grange' || this.trip?.sector === 'grange';
    this.barnFraming = calmMotion() ? Number(barn) : clamp01(this.barnFraming + (barn ? 1 : -1) * dt / .3);
    this.syncBand();
    this.sync();
  }

  private shadeDue(): number {
    const trip = this.trip;
    if (!trip) return 0;
    const shooting = trip.arrivedAt !== null && trip.outcome === null;
    const landing = this.shot !== null && this.sim.time - this.shot.at < CLEAR_AFTER_SHOT;
    return shooting || landing ? SHOT_SHADE : UNATTENDED_SHADE;
  }

  /** Keeps the choice on someone still there, the order of the marks steady, and the choice on whoever the pointer has just moved onto. */
  private follow(picking: Picking): void {
    const ids = this.visibleTargets(picking.sector);
    picking.order = pickOrder(picking.order, this.bodies.filter(body => ids.includes(body.id)));
    if (picking.selected === null || !ids.includes(picking.selected)) picking.selected = firstPick(this.sim, ids, picking.sector);
    const pointer = this.app.pointer;
    if (!pointer.overCanvas || !this.overFeed(pointer)) return;
    const moved = !this.pointerSeen || Math.hypot(pointer.x - this.pointerSeen.x, pointer.y - this.pointerSeen.y) > 2;
    this.pointerSeen = { x: pointer.x, y: pointer.y };
    if (!moved) return;
    const under = this.pickAt(pointer);
    if (under !== null && ids.includes(under)) picking.selected = under;
  }

  private step(trip: Trip): void {
    const time = this.sim.time;
    if (!this.cockSounded && time >= trip.started + tripCockSoundAt(oneArmed(this.state))) {
      this.cockSounded = true;
      audio.play(oneArmed(this.state) ? 'crossbow_cock_one_arm' : 'crossbow_cock', 0.9);
    }
    // Where the one chosen stands as the bolt leaves: the feed's last picture may be a few steps old.
    const target = this.sim.enemies.find((e) => e.id === trip.target);
    const aim = target && doorStance(target);
    const event = trip.tick(this.sim, (id) => this.post.bolt.hit(id));
    if (event) this.on(event, trip, aim);
    if (this.closeAt !== null && time >= this.closeAt) {
      this.closeAt = null;
      this.post.closing(trip.opening);
    }
    if (!trip.away) {
      this.trip = null;
      this.closeAt = null;
      this.app.refreshPointer();
    }
  }

  private on(event: TripEvent, trip: Trip, aim: { x: number; y: number; type: Enemy['type'] } | undefined): void {
    switch (event) {
      case 'arrived':
        this.post.opened(trip.opening);
        break;
      case 'retargeted':
        // The sight crosses over from wherever it last stood on the feed: the turn is seen before the bolt leaves.
        if (this.sightAt) this.swing = { at: this.sim.time, from: this.sightAt };
        break;
      case 'shot': {
        const view = this.feed;
        if (aim && view && this.feedSector === trip.sector) {
          const foot = project(view, aim.x, aim.y);
          const at = { x: foot.x, y: foot.y - figureHeight(aim.type) * view.zoom * 0.95 * 0.55 };
          const sill = doorSill(view, trip.sector);
          const from = trip.sector === 'grange' ? barnWindowPoint(view) : { x: sill.x, y: sill.y - LOOSE_HEIGHT[trip.opening] * view.zoom };
          this.shot = { at: this.sim.time, from, to: at, staysUp: trip.hit === 'planted' || trip.hit === 'marked' };
        }
        this.closeAt = this.sim.time + CLOSE_AFTER_SHOT;
        break;
      }
      case 'gone':
        this.post.closing(trip.opening);
        break;
      case 'pushed':
        this.post.pushed();
        break;
      case 'home':
        break;
    }
  }

  /** Where the picture shows that side, the words of the trip or of the choice; under the desk, how long it stands empty. */
  private syncBand(): void {
    const s = S().crossbowNight;
    const trip = this.trip;
    let text = '';
    if (trip) {
      const where = s.opening[trip.sector];
      let doing: string;
      if (trip.phase === 'going') doing = s.going[trip.opening];
      else if (trip.phase === 'sill') doing = trip.turned ? s.pick.turned : trip.cocking(this.sim.time) > 0 ? s.cockingOneArm : s.stance[trip.opening];
      else if (trip.outcome === 'pushed') doing = s.pushed;
      else if (trip.outcome === 'gone') doing = s.pick.gone;
      else if (trip.outcome === 'shot' && this.closeAt !== null) doing = s.pick.hit;
      else doing = s.returning[trip.opening];
      text = `${where} · ${doing}`;
      setText(this.awayTitle, s.pick.away);
      setText(this.awayClock, fmt(S().night.deskReturn, { s: Math.ceil(trip.remaining(this.sim.time)) }));
    } else if (this.picking) {
      const { selected, order } = this.picking;
      const i = selected === null ? -1 : order.indexOf(selected);
      const enemy = this.sim.enemies.find(enemy => enemy.id === selected);
      text = i >= 0 && enemy ? fmt(s.pick.selected, { i: i + 1, n: order.length, name: S().enemy[enemy.type] }) : s.pick.none;
    } else if (this.note) text = this.note.text;
    setText(this.estimate, this.picking?.selected != null ? this.picking.estimate : '');
    setText(this.orders, this.picking && this.sim.hasPendingOrders ? s.pick.orders : '');
    if (!this.picking) this.warn('');
    this.awayNotice.hidden = !trip;
    this.band.hidden = text === '';
    this.band.dataset.state = trip ? 'away' : this.picking ? 'choosing' : 'note';
    this.actions.hidden = !this.picking;
    this.submit.disabled = this.picking?.selected == null;
    setText(this.bandText, text);
  }

  private overFeed(point: { x: number; y: number }): boolean {
    const v = this.feed;
    return !!v && point.x >= v.x && point.x <= v.x + v.w && point.y >= v.y && point.y <= v.y + v.h;
  }

  private selectionTicks(order: readonly number[]): Map<number, Point> {
    const top = (this.feed?.y ?? 0) + 13;
    return spreadTicks(this.bodies.map(b => ({ id: b.id, x: b.x, y: Math.max(top, b.y - b.h - TICK_LIFT) })), order);
  }

  private pickAt(pointer: Point): number | null {
    return pickTickAt(pointer, this.ticks) ?? pickAt(pointer, this.bodies, PICK_SLACK);
  }

  /**
   * Over the main feed, after its picture: the marks while choosing; while he is out, the empty desk's shade, the one
   * he went for, and the bolt crossing the yard. `drawn` is what the feed has just painted.
   */
  drawFeed(ctx: CanvasRenderingContext2D, view: View, drawn: readonly Enemy[], houseHealth: number): void {
    if (!this.post.control) return;
    this.feed = view;
    const sector = this.camera();
    this.feedSector = sector;
    this.bodies = [];
    if (this.shade > .004) {
      ctx.fillStyle = `rgba(8,7,6,${this.shade})`;
      ctx.fillRect(view.x, view.y, view.w, view.h);
    }
    const trip = this.trip;
    if (!trip && boltsLeft(this.state) === 0) return;
    const ids = new Set(pickable(this.sim, inSectorOf(sector)));
    for (const e of drawn) {
      if (!ids.has(e.id) && e.id !== trip?.target) continue;
      const foot = project(view, e.x, e.y);
      const h = figureHeight(e.type) * view.zoom;
      const chestY = foot.y - h * .52;
      const headY = foot.y - h * .8;
      if ((!inView(view, foot.x, chestY) || !cameraFigureVisible(view, e, foot.x, chestY, houseHealth))
        && (!inView(view, foot.x, headY) || !cameraFigureVisible(view, e, foot.x, headY, houseHealth))) continue;
      this.bodies.push({ id: e.id, x: foot.x, y: foot.y, w: Math.max(24, h * 0.55), h: h * 0.95 });
    }
    if (!this.picking && !trip) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(view.x, view.y, view.w, view.h);
    ctx.clip();
    if (this.picking) {
      // A tick over every head, in a row where they huddle, and the full sight only on the one chosen.
      const selected = this.picking.selected;
      this.ticks = this.selectionTicks(pickOrder(this.picking.order, this.bodies));
      for (const [id, at] of this.ticks) drawPickTick(ctx, at, id === selected);
      const chosen = this.bodies.find((b) => b.id === selected);
      if (chosen) drawPickMark(ctx, { x: chosen.x, y: chosen.y - chosen.h * 0.55 }, Math.max(8, chosen.h * 0.17), 'chosen');
    } else if (trip) {
      const time = this.sim.time;
      const body = this.bodies.find((b) => b.id === trip.target);
      if (body && trip.outcome === null) {
        const chest = { x: body.x, y: body.y - body.h * 0.55 };
        const swing = this.swing;
        const t = swing && !calmMotion() ? Math.min(1, (time - swing.at) / TURN_SLIDE) : 1;
        const ease = t * t * (3 - 2 * t);
        const at = swing && t < 1 ? { x: swing.from.x + (chest.x - swing.from.x) * ease, y: swing.from.y + (chest.y - swing.from.y) * ease } : chest;
        drawPickMark(ctx, at, Math.max(8, body.h * 0.17), 'locked');
        this.sightAt = at;
      }
      const shot = this.shot;
      if (shot) {
        const age = time - shot.at;
        if (!calmMotion()) drawFeedBolt(ctx, shot.from, shot.to, age);
        drawImpact(ctx, shot.to, age, view.zoom, calmMotion(), shot.staysUp);
      }
    }
    ctx.restore();
  }

  /** A click while choosing: on a mark, Hugo goes for him; anywhere else on the feed, nothing fires by mistake. */
  pointerDown(pointer: Pointer, pointerType?: string): boolean {
    if (this.out) return this.overFeed(pointer);
    if (!this.picking || !this.overFeed(pointer)) return false;
    const id = this.pickAt(pointer);
    if (id !== null) {
      this.picking.selected = id;
      if (pointerType === 'touch') this.syncBand();
      else this.confirm();
    }
    return true;
  }

  /** A neighbour with his count of bolts has finished and fallen. */
  fell(boss: NeighborId): void {
    this.post.bolt.fell(boss);
  }

  /** The night is over: what the bolts did goes into the campaign with it. */
  settle(state: GameState): GameState {
    return this.post.bolt.settle(state);
  }

  /** Keys while choosing or while Hugo is out. Returns true when the key was the crossbow's. */
  keyDown(code: string, event: KeyboardEvent): boolean {
    if (this.out) {
      // The desk is empty: nothing on it answers until he is back.
      event.preventDefault();
      return true;
    }
    if (this.picking) {
      if (code === 'Tab') return true;
      if (PICK_KEYS.includes(code)) {
        event.preventDefault();
        this.cycle(code === 'ArrowLeft' || code === 'ArrowUp' ? -1 : 1);
        return true;
      }
      if (code === 'Space' || code === 'Enter' || code === 'NumpadEnter') {
        // Tab can also take focus to a camera, trap or pause button.
        if (event.target instanceof HTMLElement && event.target.closest('button')) return true;
        event.preventDefault();
        this.confirm();
        return true;
      }
      if (code === 'KeyC' || code === 'Escape') {
        event.preventDefault();
        this.cancel();
        return true;
      }
      return false;
    }
    if (code !== 'KeyC' || !this.post.control) return false;
    event.preventDefault();
    this.press();
    return true;
  }

  /** The night ended: nothing more to draw. */
  dispose(): void {
    this.post.dispose();
    this.picking = null;
    this.trip = null;
    this.shade = 0;
    this.band.remove();
    this.actions.remove();
    this.awayNotice.remove();
  }
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
