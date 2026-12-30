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
import { sprite, warmArt } from '../engine/assets';
import { travelArt } from '../render/art-sets';
import { audio } from '../engine/audio';
import { digitShortcut } from '../engine/bindings';
import { el } from '../engine/dom';
import { S, durationLabel, fmt, line as L } from '../engine/i18n';
import { outingNotes, reachableNotes, villageLine } from './outing-notes';
import { openingDate, villageAccess } from './village-access';
import { warmSigns } from '../render/village-signs';
import { drawVillageWeek } from '../render/village-week';
import './village.css';
import { soundNoonTest } from './siren-box';
import { singleSearchPlan } from './stash';
import { visitPlanner } from './visit-planner';
import { arrangeMap, mapCover, routePreview, tagInHand, villageFrame } from './map-desktop';
import { firstHudCue } from './hud-cues';
import { drawClockPigeons } from '../render/clock-pigeons';
import { calmMotion } from '../render/lighting';
import { shouldPlayCrossing } from '../core/crossing';
import { goDay, goLocation, goOutbound, goTravel } from './flow';
import { drawVillageRoad } from '../render/village-roads';
import { confirmConvoy } from './day-choices';

const MAP_PLATE = 'plate_map';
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
  private stopFitting?: () => void;
  private plan!: HTMLElement;
  private readonly pins = new Map<LocationId, HTMLButtonElement>();
  private readonly opening = new Set<LocationId>();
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

  async prepare(): Promise<void> {
    await Promise.all([warmArt([MAP_PLATE, 'map_fronts']), warmSigns()]);
  }

  enter(): void {
    this.toll = this.state.day !== MIGRATION_NIGHT && lastToll.get(this.app) !== this.hour;
    audio.setAmbience(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    audio.setMusic(this.state.day === MIGRATION_NIGHT ? 'none' : 'day');
    // The wagon leaves as soon as a destination is chosen: its sheets are the heaviest of the game.
    void warmArt(travelArt());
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
    const drive = this.plan.querySelector<HTMLButtonElement>('.btn-primary:enabled');
    (drive ?? this.pins.get(place))?.focus({ preventScroll: true });
  }

  private build(): void {
    // Day 4, the first picture after noon: the Wednesday test, a sound and a line, nothing on screen.
    soundNoonTest(this.app);
    const s = S();
    const state = this.state;

    const names = {
      shed: L('Cabanon', 'Shed'), garage: 'Garage', hardware: L('Quincaillerie', 'Hardware'),
      grocery: L('Épicerie', 'Grocery'), post: L('Poste', 'Post office'), police: 'Police',
      townhall: L('Mairie', 'Town hall'),
    };
    const notes = outingNotes(state);
    const pins = LOCATION_IDS.map((id, index) => {
      const location = LOCATIONS[id];
      const unlocked = isUnlocked(location, state.day);
      const left = remainingSearches(state, location);
      const late = unlocked && state.hoursLeft + 1e-9 < roundTripHours(location);
      const notice = villageAccess(state, id);
      const justOpened = notice?.status === 'open' && firstHudCue(state.seed, `place.${id}`);
      const sub = !unlocked ? openingDate(location.unlockDay)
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
      const preview = routePreview(state, location, note);
      const key = String(index + 1);
      const pin = el(
        'button',
        {
          class: !unlocked ? 'pin locked' : late ? 'pin late' : 'pin',
          style: pinPosition(location.pin),
          data: { pin: id, ...(stash && { stash: 'true' }) },
          onClick: event => event.detail === 0 ? this.follow(id) : this.select(id),
        },
        [
          el('span', { class: 'tag' }, [
            el('kbd', { text: key }),
            el('span', { class: 'pin-full' }, [s.location[id].name, el('small', { text: sub })]),
            el('span', { class: 'pin-short' }, [names[id], el('small', { text: short })]),
            ...reminders.values(),
            preview,
          ]),
          el('span', { class: 'stem' }), el('span', { class: 'dot' }),
        ],
      );
      if (notes.some(n => n.place === id) && unlocked && !late) pin.classList.add('has-lead');
      if (justOpened) {
        pin.classList.add('just-opened');
        this.opening.add(id);
      }
      pin.setAttribute('aria-label', [s.location[id].name, sub, note, ...reminders.keys(), stash?.words].filter(Boolean).join(' · '));
      pin.setAttribute('aria-keyshortcuts', key);
      const description = [justOpened && L('Nouveau lieu', 'New location'), notice?.title, notice?.words,
        cache && s.scavenge.directoryCache, preview?.querySelector('.map-preview-time')?.textContent,
        preview?.querySelector('.map-risk')?.textContent, ...Array.from(preview?.querySelectorAll('img') ?? [], icon => icon.alt)];
      if (description.some(Boolean)) pin.setAttribute('aria-description', description.filter(Boolean).join(' · '));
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
    const doors = el('div', { class: 'map-pins' }, [...pins, home]);
    this.root.replaceChildren(doors, this.plan);
    this.stopFitting = arrangeMap(this.root, state, doors);
    this.fitLeads();
  }

  private select(id: LocationId | null): void {
    if (this.selected === id) return;
    if (id && !isUnlocked(LOCATIONS[id], this.state.day)) audio.play('letter_fold', .45);
    else audio.play('click');
    this.selected = id;
    this.pickedAt = this.time;
    const settle = id && this.pins.get(id) ? tagInHand(this.pins.get(id)!) : null;
    for (const [place, pin] of this.pins) {
      pin.classList.toggle('sel', place === id);
      pin.setAttribute('aria-pressed', String(place === id));
    }
    const card = this.card();
    this.plan.replaceWith(card);
    this.plan = card;
    this.fitLeads();
    settle?.();
  }

  /** Leads too many for the card close up. What is still under its foot fades there, as on the report at dawn. */
  private fitLeads(): void {
    const details = this.plan.querySelector<HTMLElement>('.map-details');
    if (!details) return;
    if (details.scrollHeight > details.clientHeight + 1) this.plan.classList.add('tight');
    const fadeUnread = () => { details.classList.toggle('scrolls', details.scrollTop + details.clientHeight < details.scrollHeight - 2); };
    details.addEventListener('scroll', fadeUnread, { passive: true });
    // One search more or less makes the card longer or shorter under the hand.
    details.addEventListener('click', fadeUnread);
    fadeUnread();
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
        mapCover(state, villageLine(state)),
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
      mapCover(state, s.location[id].name, location),
    ];
    const notice = villageAccess(state, id);
    if (notice) {
      const paper = el('div', { class:'map-access', data:{access:notice.status} }, [
        el('strong', { text:notice.title }),
        el('p', { text:notice.words }),
        !unlocked && el('span', { text:openingDate(location.unlockDay) }),
      ]);
      paper.setAttribute('role', 'status');
      lines.push(paper);
    }
    if (unlocked) lines.push(
      ...(id === 'garage' && mechanicWhereabouts(state.day, state.hoursLeft - location.travelHours, state.flags) === 'road'
        ? [el('p', { class: 'village-line', text: L('À l’arrivée · ', 'On arrival · ') + s.neighbor.mechanic.onRoad })] : []),
      ...(id === 'townhall' ? [el('p', { class: 'village-line', text: L('Salle des fêtes · porte derrière le pupitre', 'Village hall · door behind the lectern') })] : []),
      ...notes.filter(n => n.place === id && n.tag !== 'stash' && n.tag !== 'shells' && (!enough || !freeVisits.includes(n))).map(n => el('p', { class: 'village-line', text: n.words })),
      el('span', { class: 'map-route', text: fmt(s.map.roundTrip, { duration: durationLabel(roundTripHours(location)) }) }),
    );
    // The herd's rule, visible: only on the trips it would cut, at the hours it is on the road, until it has been passed.
    if (unlocked && enough && shouldPlayCrossing(state, id)) lines.push(el('span', { class: 'map-route map-hooves', text: s.map.hooves }));
    if (!unlocked) {
      if (!notice) lines.push(el('p', { text: openingDate(location.unlockDay) }));
    } else if (!enough) {
      lines.push(el('p', { style: { color: '#ff8a78' }, text: s.map.noTime }));
      const single = singleSearchPlan(state, id);
      if (single) lines.push(single);
      lines.push(el('p', {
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
    const drive = el('button', {
      class: 'btn btn-primary',
      text: s.map.drive,
      disabled: !unlocked || !enough,
      onClick: () => this.drive(id),
    });
    // Enter on a pin moves focus here. A repeat still belongs to that
    // first keypress and must not commit the trip via a native button click.
    drive.addEventListener('keydown', event => {
      if (event.repeat && event.key === 'Enter') event.preventDefault();
    });
    return el('div', { class: 'panel map-card' }, [
      el('div', { class: 'map-details' }, lines),
      notes.length ? el('button', { class: 'map-notes-back', onClick: () => {
        this.select(null);
        this.plan.querySelector<HTMLButtonElement>('[data-route]')?.focus({ preventScroll: true });
      } }, [
        el('span', { text: L('‹ Avant la nuit', '‹ Before dark') }),
        el('span', { class: 'short-notes', text: L('‹ Pistes', '‹ Leads') }),
      ]) : null,
      el('div', { class: 'map-actions' }, [drive, back]),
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
      this.travel(id, departure, seamless => goOutbound(this.app, seamless),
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

  private travel(id: LocationId, departure: GameState, next: (seamless?: boolean) => void, arrival?: number, approach?: Approach): void {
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
    // The hinges move once per run with the same cue as the ring on the pin.
    if (previous < .18 && this.time >= .18) {
      if (this.opening.has('grocery')) audio.play('moped_door', .34);
      if (this.opening.has('police')) audio.play('barrier', .32);
    }
    if (previous < .82 && this.time >= .82) {
      if (this.opening.has('post')) audio.play('ready', .32);
      if (this.opening.has('townhall')) audio.play('loot_wood', .36);
    }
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
    const frame = villageFrame();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(frame.x, frame.y, frame.w, frame.h, 6);
    ctx.clip();
    ctx.drawImage(art.img, frame.x, frame.y, frame.w, frame.h);
    const still = calmMotion();
    drawVillageWeek(ctx, frame, this.state, still ? 0 : this.time, still ? undefined : this.opening);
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

  exit(): void {
    this.stopFitting?.();
  }

  onKeyUp(code: string): void {
    if (code === 'AltLeft' || code === 'AltRight') this.onBlur();
  }

  onBlur(): void {
    this.root.classList.remove('show-keys');
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.isComposing || document.querySelector('dialog[open]')) return;
    if (code === 'Escape') {
      if (!this.selected) return goDay(this.app);
      const pin = this.pins.get(this.selected);
      this.select(null);
      pin?.focus({ preventScroll: true });
      return;
    }
    if ((code === 'AltLeft' || code === 'AltRight') && this.root.classList.contains('map-desktop')) {
      event.preventDefault();
      this.root.classList.add('show-keys');
      return;
    }
    // On AZERTY, '-' is Digit6. Give an open search stepper priority
    // over the physical number row, keeping Alt+6 for the destination.
    if (this.selected && !event.altKey && (event.key === '+' || event.key === '-')) {
      const step = this.plan.querySelector<HTMLButtonElement>(`[data-adjust="${event.key === '+' ? 1 : -1}"]`);
      if (step) {
        event.preventDefault();
        step.click();
        return;
      }
    }
    const digit = digitShortcut(event);
    const destination = digit && LOCATION_IDS[Number(digit) - 1];
    if (destination && !(event.altKey && code.startsWith('Numpad'))) {
      event.preventDefault();
      this.follow(destination);
    }
  }
}
