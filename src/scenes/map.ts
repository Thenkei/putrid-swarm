import { MIGRATION_NIGHT } from '../core/data/waves';
// The village map: pick a destination for the break, or stay home.

import type { Approach } from '../core/journey';
import { driveThroughYard, wagonPlan } from '../core/driveway';
import { impactCount } from './driveway';
import { roadStop } from '../core/roadside';
import { RoadsideScene } from './roadside';
import { DAY_HOURS, HOME_PIN, LOCATIONS } from '../core/data/locations';
import { clockLabel, isUnlocked, neighborStatus, planVisit, remainingSearches, roundTripHours, travelTo } from '../core/game';
import { mechanicWhereabouts } from '../core/mechanic-hours';
import { mowerGoneNote } from '../core/neighbor-day';
import { hasUnclaimedPlanque, spotRevealed } from '../core/planque';
import type { GameState, LocationId } from '../core/types';
import { LOCATION_IDS, RESOURCE_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, daylightLabel, durationLabel, fmt, line as L } from '../engine/i18n';
import { outingNotes, reachableNotes, villageLine } from './outing-notes';
import { drawVillageWeek } from '../render/village-week';
import './village.css';
import { soundNoonTest } from './siren-box';
import { showsShellsOnMap } from '../core/shell-trail';
import { daylightMeter, inventoryBar, resourceChip, shellChip } from './common';
import { shellsOf } from '../core/shells';
import { drawClockPigeons } from '../render/clock-pigeons';
import { calmMotion } from '../render/lighting';
import { shouldPlayCrossing } from '../core/crossing';
import { goCrossing, goDay, goLocation, goTravel } from './flow';
import { drawVillageRoad } from '../render/village-roads';

const MAP_PLATE = 'plate_map';
const MAP_HEIGHT = 652;
const MAP_WIDTH = MAP_HEIGHT * STAGE_W / 853;
const BELL_AT = 1.35;
const lastToll = new WeakMap<App, string>();

export class MapScene implements Scene {
  private root!: HTMLElement;
  private plan!: HTMLElement;
  private home!: HTMLButtonElement;
  private readonly pins = new Map<LocationId, HTMLButtonElement>();
  private readonly portrait = window.matchMedia('(pointer:coarse) and (orientation:portrait)');
  private selected: LocationId | null = null;
  private pickedAt = 0;
  private time = 0;
  private readonly hour: string;
  private toll = false;

  constructor(private readonly app: App) {
    this.hour = [this.state.seed, this.state.day, Math.floor(DAY_HOURS - this.state.hoursLeft)].join('/');
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('MapScene needs a running game');
    return this.app.state;
  }

  enter(): void {
    this.toll = lastToll.get(this.app) !== this.hour;
    audio.setAmbience(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    audio.setMusic(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    this.root = el('div', { class: 'travel-map' });
    this.app.ui.append(this.root);
    this.build();
    this.portrait.addEventListener('change', this.positionPins);
  }

  exit(): void {
    this.portrait.removeEventListener('change', this.positionPins);
  }

  private get mapFrame() {
    return { x: this.portrait.matches ? (STAGE_W - MAP_WIDTH) / 2 : 12, y: 56, w: MAP_WIDTH, h: MAP_HEIGHT };
  }

  private positionPins = () => {
    const frame = this.mapFrame;
    for (const [id, pin] of this.pins) {
      const { x, y } = LOCATIONS[id].pin;
      pin.style.left = `${frame.x + x * frame.w}px`;
      pin.style.top = `${frame.y + y * frame.h}px`;
    }
    this.home.style.left = `${frame.x + HOME_PIN.x * frame.w}px`;
    this.home.style.top = `${frame.y + HOME_PIN.y * frame.h}px`;
  };

  private build(): void {
    // Day 4, the first picture after noon: the Wednesday test, a sound and a line, nothing on screen.
    soundNoonTest(this.app);
    const s = S();
    const state = this.state;

    const topbar = el('div', { class: 'topbar' }, [
      el('span', { class: 'label-strong', text: s.map.title }),
      el('span', { class: 'sep' }),
      el('span', { text: clockLabel(state.hoursLeft) }),
      daylightMeter(state.hoursLeft),
      el('span', { class: 'muted', text: daylightLabel(state.hoursLeft) }),
      inventoryBar(state.inventory, shellsOf(state)),
    ]);

    const notes = outingNotes(state);
    const pins = LOCATION_IDS.map((id) => {
      const location = LOCATIONS[id];
      const unlocked = isUnlocked(location, state.day);
      const left = remainingSearches(state, location);
      const sub = !unlocked ? fmt(s.map.locked, { n: location.unlockDay }) : left > 0 ? fmt(s.map.left, { n: left }) : s.map.empty;
      const cache = id === 'shed' && hasUnclaimedPlanque(state);
      const reminders = new Map<string, HTMLElement>();
      for (const { place, pin, tag } of notes) {
        if (place !== id || !pin || reminders.has(pin)) continue;
        reminders.set(pin, el('small', { class: 'map-cache', text: pin, data: tag ? { lead: tag } : {} }));
      }
      const neighbor = location.neighbor;
      // The garage is read at the hour the break would pull up, not the hour it leaves the yard.
      const onRoad = neighbor === 'mechanic' && mechanicWhereabouts(state.day, state.hoursLeft - location.travelHours, state.flags) === 'road';
      const note = !neighbor || !unlocked ? '' : neighborStatus(neighbor, state.day) === 'gone' ? neighbor === 'mower' ? s.neighbor.mower[mowerGoneNote(state.day)] : s.neighbor[neighbor].gone
        : onRoad ? s.neighbor.mechanic.onRoad : '';
      const pin = el(
        'button',
        {
          class: unlocked ? 'pin' : 'pin locked',
          data: { pin: id },
          title: [note, cache ? s.scavenge.directoryCache : ''].filter(Boolean).join('\n'),
          onClick: () => this.select(id),
        },
        [
          el('span', { class: 'tag' }, [s.location[id].name, el('small', { text: sub }), ...reminders.values()]),
          el('span', { class: 'stem' }), el('span', { class: 'dot' }),
        ],
      );
      pin.setAttribute('aria-pressed', 'false');
      this.pins.set(id, pin);
      return pin;
    });
    this.home = el('button', { class: 'pin home', onClick: () => goDay(this.app) }, [
      el('span', { class: 'tag' }, [s.location.home, el('small', { text: s.map.stayHome })]),
      el('span', { class: 'stem' }), el('span', { class: 'dot' }),
    ]);
    this.plan = this.card();
    this.root.replaceChildren(topbar, el('div', { class: 'map-pins' }, [...pins, this.home]), this.plan);
    this.positionPins();
  }

  private select(id: LocationId | null): void {
    if (this.selected === id) return;
    audio.play('click');
    this.selected = id;
    this.pickedAt = this.time;
    for (const [place, pin] of this.pins) {
      pin.classList.toggle('sel', place === id);
      pin.setAttribute('aria-pressed', String(place === id));
    }
    const card = this.card();
    this.plan.replaceWith(card);
    this.plan = card;
  }

  private card(): HTMLElement {
    const s = S();
    const state = this.state;
    const { impacts } = wagonPlan(state);
    const back = impacts.length ? el('button', {
      class: 'btn check-driveway', onClick: () => goDay(this.app, { inspectDriveway: true }),
    }, [
      L('‹ Revoir l’allée', '‹ Check driveway'),
      el('small', { text: impactCount(impacts) }),
    ]) : el('button', { class: 'btn', text: s.map.home, onClick: () => goDay(this.app) });
    const notes = reachableNotes(state);
    if (!this.selected) return el('div', { class: 'panel map-card' }, [
      el('div', { class: 'map-details' }, [
        el('p', { class: 'village-line', text: villageLine(state) }),
        el('p', { text: s.map.choose }),
        notes.length ? el('section', { class: 'map-notes' }, [
          el('b', { text: L('Avant la nuit', 'Before dark') }),
          ...notes.map(({ place, words }) => el('button', { data: { route: place }, onClick: () => {
            this.select(place);
            this.plan.querySelector<HTMLButtonElement>('.btn-primary')?.focus({ preventScroll: true });
          } }, [el('strong', { text: s.location[place].name }), words])),
        ]) : null,
      ]),
      el('div', { class: 'map-actions' }, [back]),
    ]);

    const location = LOCATIONS[this.selected];
    const id = location.id;
    const unlocked = isUnlocked(location, state.day);
    const enough = state.hoursLeft + 1e-9 >= roundTripHours(location);
    const spots = location.spots.filter((spot, index) =>
      spotRevealed(state, spot) && !state.locations[id].searched.includes(index));
    const loot = RESOURCE_IDS.filter(resource => spots.some(spot => spot.loot[resource]));
    // The cartridge shows on a place's card only once its trail has been read; on the lot itself, once there, it always does.
    const shells = spots.some(spot => spot.shells) && showsShellsOnMap(state, id);
    const lines: HTMLElement[] = [
      el('h3', { text: s.location[id].name }),
    ];
    if (unlocked) lines.push(
      ...(id === 'townhall' ? [el('p', { class: 'village-line', text: L('Salle des fêtes · porte derrière le pupitre', 'Village hall · door behind the lectern') })] : []),
      ...notes.filter(n => n.place === id).map(n => el('p', { class: 'village-line', text: n.words })),
      el('div', { class: 'map-loot' }, [
        el('span', { class: 'muted', text: loot.length || shells ? s.map.loot : s.map.noMaterials }),
        ...loot.map(resource => resourceChip(resource, '')),
        shells ? shellChip('') : null,
      ]),
      el('span', { class: 'map-route', text: fmt(s.map.roundTrip, { duration: durationLabel(roundTripHours(location)) }) }),
    );
    // The herd's rule, visible: only on the trips it would cut, at the hours it is on the road, until it has been passed.
    if (unlocked && enough && shouldPlayCrossing(state, id)) lines.push(el('span', { class: 'map-route map-hooves', text: s.map.hooves }));
    const reason = !unlocked ? fmt(s.map.locked, { n: location.unlockDay }) : !enough ? s.map.noTime : '';
    if (reason) lines.push(el('p', { style: { color: '#ff8a78' }, text: reason }));
    else {
      const { searches, hoursAfterReturn } = planVisit(state, location);
      const atDusk = hoursAfterReturn < 1e-9;
      const oneWay = location.travelHours;
      const work = Math.max(0, state.hoursLeft - roundTripHours(location) - hoursAfterReturn);
      const phases = [
        { hours: oneWay, label: s.map.outbound, class: 'outbound' },
        { hours: work, label: s.map.atStop, class: 'at-stop' },
        { hours: oneWay, label: s.map.homebound, class: 'homebound' },
        { hours: hoursAfterReturn, label: s.map.prepTime, class: 'at-home' },
      ].filter(phase => phase.hours > 1e-9);
      const budget = el('div', { class: 'map-budget' }, phases.map(phase => el('span', {
        class: phase.class, title: `${phase.label} · ${durationLabel(phase.hours)}`,
        style: { flexGrow: String(phase.hours) },
      })));
      budget.setAttribute('role', 'img');
      budget.setAttribute('aria-label', phases.map(phase => `${phase.label} · ${durationLabel(phase.hours)}`).join(', '));
      lines.push(el('section', { class: 'map-plan' }, [
        el('h4', { text: searches ? fmt(s.map.searchBudget, { n: searches }) : s.map.noSearches }),
        budget,
        el('dl', { class: atDusk ? 'return-at-dusk' : '' }, [
          el('div', {}, [el('dt', { text: s.map.arrival }), el('dd', { text: clockLabel(state.hoursLeft - oneWay) })]),
          el('div', { class: 'return-time' }, [el('dt', { text: s.map.returnEstimate }), el('dd', { text: clockLabel(hoursAfterReturn) })]),
          el('div', {}, [el('dt', { text: s.map.prepTime }), el('dd', { text: atDusk ? s.map.dusk : durationLabel(hoursAfterReturn) })]),
        ]),
      ]));
    }
    return el('div', { class: 'panel map-card' }, [
      el('div', { class: 'map-details' }, lines),
      notes.length ? el('button', { class: 'map-notes-back', text: L('‹ Avant la nuit', '‹ Before dark'), onClick: () => {
        this.select(null);
        this.plan.querySelector<HTMLButtonElement>('[data-route]')?.focus({ preventScroll: true });
      } }) : null,
      el('div', { class: 'map-actions' }, [
        el('button', {
          class: 'btn btn-primary',
          text: s.map.drive,
          disabled: !unlocked || !enough,
          onClick: () => this.drive(id),
        }),
        back,
      ]),
    ]);
  }

  private drive(id: LocationId): void {
    const departure = this.state;
    this.app.save('outing');
    const stop = roadStop(departure, id);
    if (stop) {
      this.travel(id, departure, windscreen => this.app.go(() => new RoadsideScene(this.app, this.app.state ?? departure, id, stop, windscreen)),
        undefined, stop === 'shutter' ? undefined : stop);
      return;
    }
    if (shouldPlayCrossing(departure, id)) {
      // The wagon has left the yard even if the herd makes the driver turn back.
      const yard = driveThroughYard(departure.yard);
      if (yard !== departure.yard) {
        this.app.state = { ...departure, yard };
        this.app.save();
      }
      this.travel(id, departure, () => goCrossing(this.app, id), undefined, 'herd');
      return;
    }
    const result = travelTo(departure, id);
    if (!result.ok) {
      audio.play('deny');
      this.app.toast(result.error.code === 'no_time' ? S().map.noTime : S().err.generic, 'error');
      return;
    }
    this.app.state = result.value.state;
    this.app.save();
    this.travel(id, departure, () => goLocation(this.app, id, result.value.meeting), departure.hoursLeft - LOCATIONS[id].travelHours);
  }

  private travel(id: LocationId, departure: GameState, next: (windscreen?: HTMLCanvasElement) => void, arrival?: number, approach?: Approach): void {
    const s = S();
    goTravel(this.app, {
      // The village illustration in the rotation depends on the destination.
      plate: LOCATION_IDS.indexOf(id) % 2 === 0 ? 'plate_village' : 'plate_town',
      title: s.location[id].name,
      sub: fmt(s.map.travel, { duration: durationLabel(LOCATIONS[id].travelHours) }),
      ...(arrival !== undefined && { arrival: fmt(s.map.arrivalClock, { clock: clockLabel(arrival) }) }),
      departure,
      ...(approach && { approach }),
      next,
    });
  }

  update(dt: number): void {
    const previous = this.time;
    this.time += dt;
    if (this.toll && previous < BELL_AT && this.time >= BELL_AT) {
      lastToll.set(this.app, this.hour);
      audio.play('village_bell', .77);
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#17120d';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    const art = sprite(MAP_PLATE);
    if (!art) return;
    const frame = this.mapFrame;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(frame.x, frame.y, frame.w, frame.h, 6);
    ctx.clip();
    ctx.drawImage(art.img, frame.x, frame.y, frame.w, frame.h);
    const still = calmMotion();
    drawVillageWeek(ctx, frame, this.state, still ? 0 : this.time);
    drawClockPigeons(ctx, { x: frame.x + frame.w * .934, y: frame.y + frame.h * .158 },
      { x: frame.x + frame.w * .538, y: frame.y + frame.h * .322 }, this.toll ? this.time - BELL_AT : 6, still);
    // Late light as the day runs out.
    const dusk = 1 - this.state.hoursLeft / DAY_HOURS;
    ctx.fillStyle = `rgba(40, 30, 90, ${Math.max(0, dusk - 0.55) * 0.55})`;
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
    if (this.selected) {
      const location = LOCATIONS[this.selected];
      const available = isUnlocked(location, this.state.day) && this.state.hoursLeft + 1e-9 >= roundTripHours(location);
      drawVillageRoad(ctx, location.id, frame, this.time - this.pickedAt, available, still);
    }
    if (this.portrait.matches) {
      for (const id of LOCATION_IDS) {
        const location = LOCATIONS[id];
        const p = location.pin;
        ctx.beginPath();
        ctx.arc(frame.x + p.x * frame.w, frame.y + p.y * frame.h, id === this.selected ? 9 : 6, 0, Math.PI * 2);
        ctx.fillStyle = id === this.selected ? '#ffeda9' : isUnlocked(location, this.state.day) ? '#daaa63' : '#9a8872';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#25190e';
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = '#735638';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(frame.x, frame.y, frame.w, frame.h, 6);
    ctx.stroke();
  }

  onKeyDown(code: string): void {
    if (code !== 'Escape') return;
    if (!this.selected) return goDay(this.app);
    const pin = this.pins.get(this.selected);
    this.select(null);
    pin?.focus({ preventScroll: true });
  }
}
