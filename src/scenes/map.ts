// The village map: pick a destination for the break, or stay home.

import { DAY_HOURS, HOME_PIN, LOCATIONS } from '../core/data/locations';
import { clockLabel, isUnlocked, neighborStatus, planVisit, remainingSearches, roundTripHours, travelTo } from '../core/game';
import { mechanicWhereabouts } from '../core/mechanic-hours';
import { mowerGoneNote } from '../core/neighbor-day';
import { hasUnclaimedPlanque, spotRevealed } from '../core/planque';
import type { GameState, LocationId } from '../core/types';
import { LOCATION_IDS, RESOURCE_IDS } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, durationLabel, fmt } from '../engine/i18n';
import { drawPlate, inventoryBar, platePoint, resourceChip, shellChip } from './common';
import { shellsOf } from '../core/shells';
import { drawClockPigeons } from '../render/clock-pigeons';
import { calmMotion } from '../render/lighting';
import { shouldPlayCrossing } from '../core/crossing';
import { driveThroughYard } from '../core/driveway';
import { goCrossing, goDay, goLocation, goTravel } from './flow';

const MAP_PLATE = 'plate_map';
const MAP_FOCUS_Y = 0.25;
const BELL_AT = 1.35;
const lastToll = new WeakMap<App, string>();

export class MapScene implements Scene {
  private root!: HTMLElement;
  private selected: LocationId | null = null;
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
    audio.setAmbience('day');
    audio.setMusic('day');
    this.root = el('div');
    this.app.ui.append(this.root);
    this.refresh();
  }

  private refresh(): void {
    const s = S();
    const state = this.state;

    const topbar = el('div', { class: 'topbar' }, [
      el('span', { class: 'label-strong', text: s.map.title }),
      el('span', { class: 'sep' }),
      el('span', { text: clockLabel(state.hoursLeft) }),
      el('span', { class: 'meter' }, [el('i', { style: { width: `${(state.hoursLeft / DAY_HOURS) * 100}%` } })]),
      el('span', { class: 'muted', text: fmt(s.day.hoursLeft, { duration: durationLabel(state.hoursLeft) }) }),
      inventoryBar(state.inventory, shellsOf(state)),
    ]);

    const pins = LOCATION_IDS.map((id) => {
      const location = LOCATIONS[id];
      const p = platePoint(MAP_PLATE, location.pin.x, location.pin.y, MAP_FOCUS_Y);
      const unlocked = isUnlocked(location, state.day);
      const left = remainingSearches(state, location);
      const sub = !unlocked ? fmt(s.map.locked, { n: location.unlockDay }) : left > 0 ? fmt(s.map.left, { n: left }) : s.map.empty;
      const cache = id === 'shed' && hasUnclaimedPlanque(state);
      const neighbor = location.neighbor;
      // The garage is read at the hour the break would pull up, not the hour it leaves the yard.
      const onRoad = neighbor === 'mechanic' && mechanicWhereabouts(state.day, state.hoursLeft - location.travelHours) === 'road';
      const note = !neighbor || !unlocked ? '' : neighborStatus(neighbor, state.day) === 'gone' ? neighbor === 'mower' ? s.neighbor.mower[mowerGoneNote(state.day)] : s.neighbor[neighbor].gone
        : onRoad ? s.neighbor.mechanic.onRoad : '';
      const pin = el(
        'button',
        {
          class: `pin ${unlocked ? '' : 'locked'} ${this.selected === id ? 'sel' : ''}`,
          data: { pin: id },
          title: [note, cache ? s.scavenge.directoryCache : ''].filter(Boolean).join('\n'),
          style: { left: `${p.x}px`, top: `${p.y}px` },
          onClick: () => {
            audio.play('click');
            this.selected = id;
            this.refresh();
            this.root.querySelector<HTMLButtonElement>(`[data-pin="${id}"]`)?.focus({ preventScroll: true });
          },
        },
        [
          el('span', { class: 'tag' }, [s.location[id].name, el('small', { text: sub }), cache ? el('small', { class: 'map-cache', text: s.spot.shed['parcel-cache'] }) : null]),
          el('span', { class: 'stem' }), el('span', { class: 'dot' }),
        ],
      );
      pin.setAttribute('aria-pressed', String(this.selected === id));
      return pin;
    });
    const home = platePoint(MAP_PLATE, HOME_PIN.x, HOME_PIN.y, MAP_FOCUS_Y);
    pins.push(
      el('button', { class: 'pin home', style: { left: `${home.x}px`, top: `${home.y}px` }, onClick: () => goDay(this.app) }, [
        el('span', { class: 'tag' }, [s.location.home, el('small', { text: s.map.stayHome })]),
        el('span', { class: 'stem' }),
        el('span', { class: 'dot' }),
      ]),
    );

    this.root.replaceChildren(topbar, ...pins, this.card());
  }

  private card(): HTMLElement {
    const s = S();
    const state = this.state;
    const back = el('button', { class: 'btn', text: s.map.home, onClick: () => goDay(this.app) });
    if (!this.selected) return el('div', { class: 'panel map-card' }, [el('p', { text: s.map.choose }), back]);

    const location = LOCATIONS[this.selected];
    const id = location.id;
    const unlocked = isUnlocked(location, state.day);
    const enough = state.hoursLeft + 1e-9 >= roundTripHours(location);
    const spots = location.spots.filter((spot, index) =>
      spotRevealed(state, spot) && !state.locations[id].searched.includes(index));
    const loot = RESOURCE_IDS.filter(resource => spots.some(spot => spot.loot[resource]));
    const shells = spots.some(spot => spot.shells);
    const lines: HTMLElement[] = [
      el('h3', { text: s.location[id].name }),
      el('div', { class: 'map-loot' }, [
        el('span', { class: 'muted', text: s.map.loot }),
        ...(loot.length || shells ? [...loot.map(resource => resourceChip(resource, '')), shells ? shellChip('') : null] : [s.map.noMaterials]),
      ]),
      el('span', { class: 'map-route', text: fmt(s.map.roundTrip, { duration: durationLabel(roundTripHours(location)) }) }),
    ];
    const reason = !unlocked ? fmt(s.map.locked, { n: location.unlockDay }) : !enough ? s.map.noTime : '';
    if (reason) lines.push(el('p', { style: { color: '#ff8a78' }, text: reason }));
    else {
      const { searches, hoursAfterReturn } = planVisit(state, location);
      const atDusk = hoursAfterReturn < 1e-9;
      const clockIcon = el('span', { class: 'map-return-icon', text: '↶◷' });
      clockIcon.setAttribute('aria-hidden', 'true');
      lines.push(el('section', { class: 'map-plan' }, [
        el('h4', { text: searches ? fmt(s.map.searchBudget, { n: searches }) : s.map.noSearches }),
        el('dl', { class: atDusk ? 'return-at-dusk' : '' }, [
          el('div', {}, [el('dt', { text: s.map.returnEstimate }), el('dd', {}, [clockIcon, clockLabel(hoursAfterReturn)])]),
          el('div', {}, [el('dt', { text: s.map.prepTime }), el('dd', { text: atDusk ? s.map.dusk : durationLabel(hoursAfterReturn) })]),
        ]),
      ]));
    }
    lines.push(el('div', { class: 'map-actions' }, [
      el('button', {
        class: 'btn btn-primary',
        text: s.map.drive,
        disabled: !unlocked || !enough,
        onClick: () => this.drive(id),
      }),
      back,
    ]));
    return el('div', { class: 'panel map-card' }, lines);
  }

  private drive(id: LocationId): void {
    const departure = this.state;
    if (shouldPlayCrossing(departure, id)) {
      // The wagon has left the yard even if the herd makes the driver turn back.
      const yard = driveThroughYard(departure.yard);
      if (yard !== departure.yard) {
        this.app.state = { ...departure, yard };
        this.app.save();
      }
      this.travel(id, departure, () => goCrossing(this.app, id));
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
    this.travel(id, departure, () => goLocation(this.app, id, result.value.meeting));
  }

  private travel(id: LocationId, departure: GameState, next: () => void): void {
    const s = S();
    goTravel(this.app, {
      // The village illustration in the rotation depends on the destination.
      plate: LOCATION_IDS.indexOf(id) % 2 === 0 ? 'plate_village' : 'plate_town',
      title: s.location[id].name,
      sub: fmt(s.map.travel, { duration: durationLabel(LOCATIONS[id].travelHours) }),
      departure,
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
    drawPlate(ctx, MAP_PLATE, { focusY: MAP_FOCUS_Y });
    drawClockPigeons(ctx, platePoint(MAP_PLATE, .934, .158, MAP_FOCUS_Y),
      platePoint(MAP_PLATE, .538, .322, MAP_FOCUS_Y), this.toll ? this.time - BELL_AT : 6, calmMotion());
    // Late light as the day runs out.
    const dusk = 1 - this.state.hoursLeft / DAY_HOURS;
    ctx.fillStyle = `rgba(40, 30, 90, ${Math.max(0, dusk - 0.55) * 0.55})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  onKeyDown(code: string): void {
    if (code === 'Escape') goDay(this.app);
  }
}
