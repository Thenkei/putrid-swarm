import { MIGRATION_NIGHT } from '../core/data/waves';
// The village map: pick a destination for the break, or stay home.

import type { Approach } from '../core/journey';
import { wagonPlan } from '../core/driveway';
import { coverAfterDeparture } from '../core/clear-driveway';
import { yardForecast } from '../core/yard-forecast';
import { impactCount, lostTrapWarning } from './driveway';
import { departureTarget, outboundStop } from '../core/outbound';
import { DAY_HOURS, HOME_PIN, LOCATIONS } from '../core/data/locations';
import { clockLabel, isUnlocked, neighborStatus, remainingSearches, roundTripHours, travelTo, visitBudget } from '../core/game';
import { mechanicWhereabouts } from '../core/mechanic-hours';
import { mowerGoneNote } from '../core/neighbor-day';
import { hasUnclaimedPlanque } from '../core/planque';
import type { GameState, LocationId } from '../core/types';
import { LOCATION_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, daylightLabel, durationLabel, fmt, line as L } from '../engine/i18n';
import { outingNotes, reachableNotes, villageLine } from './outing-notes';
import { drawVillageWeek } from '../render/village-week';
import './village.css';
import { soundNoonTest } from './siren-box';
import { singleSearchPlan } from './stash';
import { visitPlanner } from './visit-planner';
import { daylightMeter, inventoryBar, periodChip } from './common';
import { shellsOf } from '../core/shells';
import { drawClockPigeons } from '../render/clock-pigeons';
import { calmMotion } from '../render/lighting';
import { shouldPlayCrossing } from '../core/crossing';
import { goDay, goLocation, goOutbound, goTravel } from './flow';
import { drawVillageRoad } from '../render/village-roads';
import { confirmConvoy } from './day-choices';

const MAP_PLATE = 'plate_map';
const MAP_FRAME = { x: 12, y: 56, w: 652 * STAGE_W / 853, h: 652 };
const pinPosition = ({ x, y }: { x: number; y: number }) => ({ left: `${100 * x}%`, top: `${100 * y}%` });
const BELL_AT = 1.35;
const lastToll = new WeakMap<App, string>();

/** Retained while checking the driveway or turning back from the herd. */
export interface MapDraft {
  readonly selected: LocationId | null;
  readonly searches: ReadonlyMap<LocationId, number>;
}

export class MapScene implements Scene {
  private root!: HTMLElement;
  private plan!: HTMLElement;
  private readonly pins = new Map<LocationId, HTMLButtonElement>();
  private selected: LocationId | null = null;
  private pickedAt = 0;
  private readonly searches = new Map<LocationId, number>();
  private time = 0;
  private readonly hour: string;
  private readonly drivewayWarning: string;
  private toll = false;

  constructor(private readonly app: App, private readonly lead?: LocationId | MapDraft) {
    this.hour = [this.state.seed, this.state.day, Math.floor(DAY_HOURS - this.state.hoursLeft)].join('/');
    const plan = wagonPlan(this.state);
    this.drivewayWarning = impactCount(plan.impacts);
    if (plan.impacts.length) {
      const standing = yardForecast(this.state.yard.devices);
      const lost = lostTrapWarning(standing.cover, coverAfterDeparture(this.state, plan, standing));
      if (lost) this.drivewayWarning += ' · ' + lost;
    }
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('MapScene needs a running game');
    return this.app.state;
  }

  enter(): void {
    this.toll = this.state.day !== MIGRATION_NIGHT && lastToll.get(this.app) !== this.hour;
    audio.setAmbience(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    audio.setMusic(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    this.root = el('div', { class: 'travel-map' });
    this.app.ui.append(this.root);
    this.build();
    const lead = this.lead;
    if (typeof lead === 'object') {
      // Moving older gear can cost daylight. Respect the new search limit.
      for (const [id, count] of lead.searches) {
        this.searches.set(id, visitBudget(this.state, LOCATIONS[id], count).paid);
      }
      if (lead.selected) this.follow(lead.selected);
    } else if (lead && reachableNotes(this.state).some(note => note.place === lead)) this.follow(lead);
  }

  private follow(place: LocationId): void {
    this.select(place);
    this.plan.querySelector<HTMLButtonElement>('.btn-primary')?.focus({ preventScroll: true });
  }

  private build(): void {
    // Day 4, the first picture after noon: the Wednesday test, a sound and a line, nothing on screen.
    soundNoonTest(this.app);
    const s = S();
    const state = this.state;

    const labels = el('button', { class: 'btn map-labels', text: L('Noms des lieux', 'Place names'), onClick: () => {
      labels.setAttribute('aria-pressed', String(this.root.classList.toggle('show-names')));
    } });
    labels.setAttribute('aria-pressed', 'false');
    const topbar = el('div', { class: 'topbar' }, [
      el('span', { class: 'label-strong', text: s.map.title }),
      el('span', { class: 'sep' }),
      el('span', { text: clockLabel(state.hoursLeft) }),
      periodChip(state.hoursLeft),
      daylightMeter(state.hoursLeft),
      el('span', { class: 'muted', text: daylightLabel(state.hoursLeft) }),
      labels,
      inventoryBar(state.inventory, shellsOf(state)),
    ]);

    const names = {
      shed: L('Cabanon', 'Shed'), garage: 'Garage', hardware: L('Quincaillerie', 'Hardware'),
      grocery: L('Épicerie', 'Grocery'), post: L('Poste', 'Post office'), police: 'Police',
      townhall: L('Mairie', 'Town hall'),
    };
    const notes = outingNotes(state);
    const pins = LOCATION_IDS.map((id) => {
      const location = LOCATIONS[id];
      const unlocked = isUnlocked(location, state.day);
      const left = remainingSearches(state, location);
      const late = unlocked && state.hoursLeft + 1e-9 < roundTripHours(location);
      const sub = !unlocked ? fmt(s.map.locked, { n: location.unlockDay })
        : late ? L('Trop tard', 'Too late')
        : left ? fmt(s.map.left, { n: left })
        : id === 'hardware' && state.springReceipt === 'left' ? s.springReceipt.found : s.map.empty;
      const short = !unlocked ? L('Jour ', 'Day ') + location.unlockDay
        : late ? sub : left ? fmt(L('{n} {n:zone|zones}', '{n} {n:spot|spots}'), { n: left })
        : sub === s.map.empty ? sub : L('Reçu', 'Receipt');
      const cache = id === 'shed' && hasUnclaimedPlanque(state);
      const stash = notes.find(n => n.place === id && n.tag === 'stash');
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
          class: !unlocked ? 'pin locked' : late ? 'pin late' : 'pin',
          style: pinPosition(location.pin),
          data: { pin: id, ...(stash && { stash: 'true' }) },
          title: [note, stash?.words, cache ? s.scavenge.directoryCache : ''].filter(Boolean).join('\n'),
          onClick: () => this.select(id),
        },
        [
          el('span', { class: 'tag' }, [
            el('span', { class: 'pin-full' }, [s.location[id].name, el('small', { text: sub })]),
            el('span', { class: 'pin-short' }, [names[id], el('small', { text: short })]),
            ...reminders.values(),
          ]),
          el('span', { class: 'stem' }), el('span', { class: 'dot' }),
        ],
      );
      if (notes.some(n => n.place === id) && unlocked && !late) pin.classList.add('has-lead');
      pin.setAttribute('aria-label', [s.location[id].name, sub, note, ...reminders.keys(), stash?.words].filter(Boolean).join(' · '));
      pin.setAttribute('aria-pressed', 'false');
      this.pins.set(id, pin);
      return pin;
    });
    const home = el('button', { class: 'pin home', style: pinPosition(HOME_PIN), onClick: () => goDay(this.app) }, [
      el('span', { class: 'tag' }, [s.location.home, el('small', { text: s.map.stayHome })]),
      el('span', { class: 'stem' }), el('span', { class: 'dot' }),
    ]);
    home.setAttribute('aria-label', s.map.stayHome);
    this.plan = this.card();
    this.root.replaceChildren(topbar, el('div', { class: 'map-pins' }, [...pins, home]), this.plan);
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
    const back = this.drivewayWarning ? el('button', {
      class: 'btn check-driveway', onClick: () => goDay(this.app, {
        inspectDriveway: { selected: this.selected, searches: new Map(this.searches) },
      }),
    }, [
      L('‹ Revoir l’allée', '‹ Check driveway'),
      el('small', { text: this.drivewayWarning }),
    ]) : el('button', { class: 'btn', text: s.map.home, onClick: () => goDay(this.app) });
    const notes = reachableNotes(state);
    if (!this.selected) return el('div', { class: 'map-card map-rest' }, [
      el('div', { class: 'map-details' }, [
        el('p', { class: 'village-line', text: villageLine(state) }),
        el('p', { text: s.map.choose }),
        notes.length ? el('section', { class: 'map-notes' }, [
          el('b', { text: L('Avant la nuit', 'Before dark') }),
          ...notes.map(({ place, words, tag }) => el('button', { data: { route: place, ...(tag && { lead: tag }) }, onClick: () => this.follow(place) },
            [el('strong', { text: s.location[place].name }), words])),
        ]) : null,
      ]),
      el('div', { class: 'map-actions' }, [back]),
    ]);

    const location = LOCATIONS[this.selected];
    const id = location.id;
    const unlocked = isUnlocked(location, state.day);
    const enough = state.hoursLeft + 1e-9 >= roundTripHours(location);
    const freeVisits = notes.filter(n => n.place === id && (n.tag === 'snack' || n.tag === 'window' || n.tag === 'tape'));
    const lines: HTMLElement[] = [
      el('h3', { text: s.location[id].name }),
    ];
    if (unlocked) lines.push(
      ...(id === 'garage' && mechanicWhereabouts(state.day, state.hoursLeft - location.travelHours, state.flags) === 'road'
        ? [el('p', { class: 'village-line', text: L('À l’arrivée · ', 'On arrival · ') + s.neighbor.mechanic.onRoad })] : []),
      ...(id === 'townhall' ? [el('p', { class: 'village-line', text: L('Salle des fêtes · porte derrière le pupitre', 'Village hall · door behind the lectern') })] : []),
      ...notes.filter(n => n.place === id && n.tag !== 'stash' && n.tag !== 'shells' && (!enough || !freeVisits.includes(n))).map(n => el('p', { class: 'village-line', text: n.words })),
      el('span', { class: 'map-route', text: fmt(s.map.roundTrip, { duration: durationLabel(roundTripHours(location)) }) }),
    );
    // The herd's rule, visible: only on the trips it would cut, at the hours it is on the road, until it has been passed.
    if (unlocked && enough && shouldPlayCrossing(state, id)) lines.push(el('span', { class: 'map-route map-hooves', text: s.map.hooves }));
    const reason = !unlocked ? fmt(s.map.locked, { n: location.unlockDay }) : !enough ? s.map.noTime : '';
    if (reason) {
      lines.push(el('p', { style: { color: '#ff8a78' }, text: reason }));
      const single = unlocked && singleSearchPlan(state, id);
      if (single) lines.push(single);
      if (unlocked) lines.push(el('p', {
        text: L('Retour au plus tôt à ', 'Earliest return at ') + clockLabel(state.hoursLeft - roundTripHours(location))
          + L(' · nuit à ', ' · nightfall at ') + clockLabel(0),
      }));
    } else {
      const planner = visitPlanner(state, location, this.searches.get(id), paid => {
        if (paid === undefined) this.searches.delete(id);
        else this.searches.set(id, paid);
      }, freeVisits);
      lines.push(planner.plan);
      if (planner.single) lines.push(planner.single);
      lines.push(planner.loot);
    }
    return el('div', { class: 'panel map-card' }, [
      el('div', { class: 'map-details' }, lines),
      notes.length ? el('button', { class: 'map-notes-back', onClick: () => {
        this.select(null);
        this.plan.querySelector<HTMLButtonElement>('[data-route]')?.focus({ preventScroll: true });
      } }, [
        el('span', { text: L('‹ Avant la nuit', '‹ Before dark') }),
        el('span', { class: 'short-notes', text: L('‹ Pistes', '‹ Leads') }),
      ]) : null,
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

  private drive(id: LocationId, confirmed = false): void {
    const departure = this.state;
    const { hoursAfterReturn } = visitBudget(departure, LOCATIONS[id], this.searches.get(id));
    if (!confirmed && !confirmConvoy(departure, hoursAfterReturn, () => this.drive(id, true))) return;
    this.app.save('outing', id);
    const pending = outboundStop(departure, id, this.searches);
    if (pending) {
      // The rollback point stays in the yard. Continue goes to the decision
      // with the same damage as the departure shown from the original yard.
      this.app.state = pending;
      this.app.save();
      this.travel(id, departure, (windscreen, seamless) => goOutbound(this.app, windscreen, seamless),
        undefined, pending.outbound.stop);
      return;
    }
    const yardMinutes = departureTarget(departure, id, this.searches.get(id));
    const result = travelTo(departure, id, yardMinutes);
    if (!result.ok) {
      audio.play('deny');
      this.app.toast(result.error.code === 'no_time' ? S().map.noTime : S().err.generic, 'error');
      return;
    }
    this.app.state = result.value.state;
    this.app.save();
    this.travel(id, departure, () => goLocation(this.app, id, result.value.meeting), departure.hoursLeft - LOCATIONS[id].travelHours);
  }

  private travel(id: LocationId, departure: GameState, next: (windscreen?: HTMLCanvasElement, seamless?: boolean) => void, arrival?: number, approach?: Approach): void {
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
    const frame = MAP_FRAME;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(frame.x, frame.y, frame.w, frame.h, 6);
    ctx.clip();
    ctx.drawImage(art.img, frame.x, frame.y, frame.w, frame.h);
    const still = calmMotion();
    drawVillageWeek(ctx, frame, this.state, still ? 0 : this.time);
    if (this.state.day !== MIGRATION_NIGHT) drawClockPigeons(ctx, { x: frame.x + frame.w * .934, y: frame.y + frame.h * .158 },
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
