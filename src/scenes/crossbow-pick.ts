// The crossbow at night, picked from the cameras: « Sortir tirer » puts the main feed into picking, the player
// chooses whom the bolt is for, and Hugo goes out to that side's opening for one bolt. While he is out the desk is
// his empty chair: the feed runs on, dimmed, and nothing on the desk answers until the bar or the shutter is back.

import { boltsLeft } from '../core/crossbow';
import { sortieRefusal } from '../core/crossbow-night';
import { cyclePick, firstPick, pickable, pickAt, pickOrder, Trip, tripCockSoundAt, type SightBody, type TripEvent } from '../core/crossbow-pick';
import { sectorOf } from '../core/map';
import type { Enemy, NightSim } from '../core/night';
import type { GameState, NeighborId, SectorId } from '../core/types';
import type { App, Pointer } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';
import { drawFeedBolt, drawImpact, drawPickMark, drawPickTick, FEED_BOLT_SECONDS, spreadTicks, type Point } from '../render/crossbow-sight';
import { figureHeight } from '../render/infected';
import { calmMotion } from '../render/lighting';
import { project, type View } from '../render/projection';
import { doorSill } from '../render/world';
import { oneArmed } from './common';
import type { CrossbowBolt } from './crossbow-bolt';
import { CrossbowDesk } from './crossbow-desk';

/** Pixels around a figure's chest a click still counts for him: they are small on a camera. */
const PICK_SLACK = 30;
/** How dark the feed goes while nobody is at the desk. */
const UNATTENDED_SHADE = 0.42;
/** How high above the sill the bolt leaves, in feed pixels at zoom 1: a man's shoulder at a door, the barn roof at a window. */
const LOOSE_HEIGHT = { door: 30, window: 64 } as const;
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
  private pointerSeen: { x: number; y: number } | null = null;
  private shot: { at: number; id: number; from: Point; to: Point } | null = null;
  /** Where the sight stood on the feed's last frame while Hugo was out, and where it set off from when he turned. */
  private sightAt: Point | null = null;
  private swing: { at: number; from: Point } | null = null;
  private closeAt: number | null = null;
  private cockSounded = false;
  private note: { text: string; until: number } | null = null;
  private readonly bandText = el('span');
  private readonly band = el('div', { class: 'crossbow-band' }, [this.bandText]);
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
    desk.append(this.band, this.awayNotice);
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
    const sector = this.camera();
    const refusal = sortieRefusal(this.sim, sector, boltsLeft(this.state), this.pageOpen());
    if (refusal) {
      this.post.refuse(refusal);
      this.sync();
      return;
    }
    const ids = pickable(this.sim, inSectorOf(sector));
    if (ids.length === 0) {
      audio.play('deny');
      this.note = { text: S().crossbowNight.pick.none, until: this.sim.time + NOTE_SECONDS };
      return;
    }
    audio.play('click');
    this.picking = { sector, selected: firstPick(this.sim, ids, sector), order: [] };
    this.pointerSeen = null;
    this.sync();
  }

  private cancel(): void {
    this.picking = null;
    this.sync();
  }

  /** Space, Enter or a click on a mark: Hugo goes for the one chosen. The refusals are asked again, the night has moved on. */
  private confirm(): void {
    const picking = this.picking;
    if (!picking) return;
    const target = picking.selected;
    if (target === null || !pickable(this.sim, inSectorOf(picking.sector)).includes(target)) {
      audio.play('deny');
      return;
    }
    const refusal = sortieRefusal(this.sim, picking.sector, boltsLeft(this.state), this.pageOpen());
    this.picking = null;
    if (refusal) {
      this.post.refuse(refusal);
      this.sync();
      return;
    }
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
  }

  /** Called once a frame after the night has been stepped. */
  update(): void {
    const picking = this.picking;
    if (picking) {
      if (this.camera() !== picking.sector || this.pageOpen() || this.sim.outcome !== 'ongoing' || boltsLeft(this.state) === 0) this.cancel();
      else this.follow(picking);
    }
    const trip = this.trip;
    if (trip) this.step(trip);
    this.syncBand();
    this.sync();
  }

  /** Keeps the choice on someone still there, the order of the marks steady, and the choice on whoever the pointer has just moved onto. */
  private follow(picking: Picking): void {
    picking.order = pickOrder(picking.order, this.bodies);
    const ids = pickable(this.sim, inSectorOf(picking.sector));
    if (picking.selected === null || !ids.includes(picking.selected)) picking.selected = firstPick(this.sim, ids, picking.sector);
    const pointer = this.app.pointer;
    if (!pointer.overCanvas || !this.overFeed(pointer)) return;
    const moved = !this.pointerSeen || Math.hypot(pointer.x - this.pointerSeen.x, pointer.y - this.pointerSeen.y) > 2;
    this.pointerSeen = { x: pointer.x, y: pointer.y };
    if (!moved) return;
    const under = pickAt(pointer, this.bodies, PICK_SLACK);
    if (under !== null) picking.selected = under;
  }

  private step(trip: Trip): void {
    const time = this.sim.time;
    if (!this.cockSounded && time >= trip.started + tripCockSoundAt(oneArmed(this.state))) {
      this.cockSounded = true;
      audio.play(oneArmed(this.state) ? 'crossbow_cock_one_arm' : 'crossbow_cock', 0.9);
    }
    // Where the one chosen stands as the bolt leaves: the feed's last picture may be a few steps old.
    const target = this.sim.enemies.find((e) => e.id === trip.target);
    const aim = target && { x: target.x, y: target.y, type: target.type };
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
        if (aim && view) {
          const foot = project(view, aim.x, aim.y);
          const at = { x: foot.x, y: foot.y - figureHeight(aim.type) * view.zoom * 0.95 * 0.55 };
          const sill = doorSill(view, trip.sector);
          this.shot = { at: this.sim.time, id: trip.target, from: { x: sill.x, y: sill.y - LOOSE_HEIGHT[trip.opening] * view.zoom }, to: at };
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
      else doing = s.returning[trip.opening];
      text = `${where} · ${doing}`;
      setText(this.awayTitle, s.pick.away);
      setText(this.awayClock, fmt(S().night.deskReturn, { s: Math.ceil(trip.remaining(this.sim.time)) }));
    } else if (this.picking) text = s.pick.choose;
    else if (this.note && this.sim.time < this.note.until) text = this.note.text;
    this.awayNotice.hidden = !trip;
    this.band.hidden = text === '';
    this.band.dataset.state = trip ? 'away' : this.picking ? 'choosing' : 'note';
    setText(this.bandText, text);
  }

  private overFeed(point: { x: number; y: number }): boolean {
    const v = this.feed;
    return !!v && point.x >= v.x && point.x <= v.x + v.w && point.y >= v.y && point.y <= v.y + v.h;
  }

  private chestOf(id: number): Point | null {
    const body = this.bodies.find((b) => b.id === id);
    return body ? { x: body.x, y: body.y - body.h * 0.55 } : null;
  }

  /**
   * Over the main feed, after its picture: the marks while choosing; while he is out, the empty desk's shade, the one
   * he went for, and the bolt crossing the yard. `drawn` is what the feed has just painted.
   */
  drawFeed(ctx: CanvasRenderingContext2D, view: View, drawn: readonly Enemy[]): void {
    this.feed = view;
    const sector = this.picking?.sector ?? this.trip?.sector ?? null;
    this.bodies = [];
    if (sector === null) return;
    const ids = new Set(pickable(this.sim, inSectorOf(sector)));
    const trip = this.trip;
    for (const e of drawn) {
      if (!ids.has(e.id) && e.id !== trip?.target) continue;
      const foot = project(view, e.x, e.y);
      if (foot.x < view.x || foot.x > view.x + view.w || foot.y < view.y || foot.y > view.y + view.h + 20) continue;
      const h = figureHeight(e.type) * view.zoom;
      this.bodies.push({ id: e.id, x: foot.x, y: foot.y, w: Math.max(24, h * 0.55), h: h * 0.95 });
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(view.x, view.y, view.w, view.h);
    ctx.clip();
    if (this.picking) {
      // A tick over every head, in a row where they huddle, and the full sight only on the one chosen.
      const selected = this.picking.selected;
      const ticks = spreadTicks(this.bodies.map((b) => ({ id: b.id, x: b.x, y: b.y - b.h - TICK_LIFT })), pickOrder(this.picking.order, this.bodies));
      for (const [id, at] of ticks) drawPickTick(ctx, at, id === selected);
      const chosen = this.bodies.find((b) => b.id === selected);
      if (chosen) drawPickMark(ctx, { x: chosen.x, y: chosen.y - chosen.h * 0.55 }, Math.max(8, chosen.h * 0.17), 'chosen');
    } else if (trip) {
      ctx.fillStyle = `rgba(8,7,6,${UNATTENDED_SHADE})`;
      ctx.fillRect(view.x, view.y, view.w, view.h);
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
        const to = this.chestOf(shot.id) ?? shot.to;
        const age = time - shot.at;
        if (!calmMotion()) drawFeedBolt(ctx, shot.from, to, age);
        drawImpact(ctx, to, calmMotion() ? age : age - FEED_BOLT_SECONDS * 0.7, view.zoom, calmMotion());
      }
    }
    ctx.restore();
  }

  /** A click while choosing: on a mark, Hugo goes for him; anywhere else on the feed, nothing fires by mistake. */
  pointerDown(pointer: Pointer): boolean {
    if (this.out) return this.overFeed(pointer);
    if (!this.picking || !this.overFeed(pointer)) return false;
    const id = pickAt(pointer, this.bodies, PICK_SLACK);
    if (id !== null) {
      this.picking.selected = id;
      this.confirm();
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
      if (PICK_KEYS.includes(code)) {
        event.preventDefault();
        this.picking.order = pickOrder(this.picking.order, this.bodies);
        this.picking.selected = cyclePick(this.picking.order, this.picking.selected, code === 'ArrowLeft' || code === 'ArrowUp' ? -1 : 1);
        audio.play('click');
        return true;
      }
      if (code === 'Space' || code === 'Enter' || code === 'NumpadEnter') {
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
    this.band.remove();
    this.awayNotice.remove();
  }
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
