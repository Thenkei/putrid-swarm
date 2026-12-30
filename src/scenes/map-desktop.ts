import { weekdayOf } from '../core/calendar';
import { shouldPlayCrossing } from '../core/crossing';
import type { LocationDef } from '../core/data/locations';
import { clockLabel, isUnlocked, roundTripHours, visitBudget } from '../core/game';
import { locationPlate } from '../core/pictures';
import { shellsOf } from '../core/shells';
import type { GameState } from '../core/types';
import { STAGE_H, STAGE_W } from '../engine/app';
import { assetUrl, sprite } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import { drawClosedFront, hasFront } from '../render/village-access';
import { el } from '../engine/dom';
import { S, daylightLabel, durationLabel, fmt, line as L } from '../engine/i18n';
import { daylightMeter, heroArt, inventoryBar, oneArmed, resourceChip } from './common';
import { desktopPlace, placeIcon } from './location-hud';
import { possibleLoot } from './visit-planner';
import { desktopClock } from './yard-desktop';
import './map-desktop.css';

// The top of the painting is trees. Let these run under the clock, preserving
// every road to the south. The canvas and the clickable doors share this frame.
const WIDE = { x: -72, y: 0, w: STAGE_H * STAGE_W / 853, h: STAGE_H };
const COMPACT = { x: 12, y: 56, w: 652 * STAGE_W / 853, h: 652 };
export const villageFrame = () => desktopPlace?.matches ? WIDE : COMPACT;

/** Refit the map without rebuilding the current plan or losing keyboard focus. */
export function arrangeMap(root: HTMLElement, state: GameState, pins: HTMLElement) {
  const s = S();
  const labels = el('button', { class: 'btn map-labels', onClick: () => {
    labels.setAttribute('aria-pressed', String(root.classList.toggle('show-names')));
  } }, [el('kbd', { text: 'Alt' }), L('Lieux', 'Names')]);
  labels.setAttribute('aria-label', L('Afficher les noms des lieux', 'Show place names'));
  const top = el('div', { class: 'topbar' });
  const title = el('span', { class: 'label-strong', text: s.map.title });
  const inventory = inventoryBar(state.inventory, shellsOf(state));
  const day = fmt(s.day.day, { n: state.day, weekday: s.weekday[weekdayOf(state.day)] });
  const time = clockLabel(state.hoursLeft);
  const remaining = daylightLabel(state.hoursLeft);
  const clock = desktopClock(day, time, remaining, daylightMeter(state.hoursLeft));
  const compact = [title, el('span', { class: 'sep' }), el('span', { text: time }),
    daylightMeter(state.hoursLeft), el('span', { class: 'muted', text: remaining }), inventory];
  const touch = window.matchMedia('(hover: none)').matches;
  root.classList.toggle('show-names', touch);
  labels.setAttribute('aria-pressed', String(touch));
  root.prepend(top);
  const fit = () => {
    const desktop = desktopPlace?.matches;
    root.classList.toggle('map-desktop', !!desktop);
    root.classList.remove('show-keys');
    if (desktop) {
      const { x, y, w, h } = villageFrame();
      Object.assign(pins.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      top.replaceChildren(clock, title, inventory);
      root.append(labels);
    } else {
      pins.removeAttribute('style');
      labels.remove();
      top.replaceChildren(...compact);
    }
  };
  fit();
  desktopPlace?.addEventListener('change', fit);
  return () => desktopPlace?.removeEventListener('change', fit);
}

/**
 * A place is read beside its pin and kept above it, where it hides no other door. Call this before it is chosen: the
 * function it returns then carries the tag there from where the hand pressed it, instead of cutting to it.
 */
export function tagInHand(pin: HTMLElement): (() => void) | null {
  const tag = pin.querySelector<HTMLElement>('.tag'), stem = pin.querySelector<HTMLElement>('.stem');
  if (!tag || !stem || calmMotion() || getComputedStyle(tag).visibility !== 'visible') return null;
  const from = tag.getBoundingClientRect(), scale = from.width / tag.offsetWidth;
  const size = ({ width, height }: DOMRect) => ({ width: width / scale + 'px', height: height / scale + 'px' });
  return () => {
    const to = tag.getBoundingClientRect();
    if (Math.hypot(from.left - to.left, from.top - to.top) < 2) return;
    // It is hung by its foot, or by a corner: as large as it was, it is measured where that puts it.
    const { width, height } = tag.style;
    Object.assign(tag.style, size(from));
    const hung = tag.getBoundingClientRect();
    Object.assign(tag.style, { width, height });
    const steady = { alignContent: 'start', overflow: 'hidden' };
    tag.animate([
      { ...steady, ...size(from), translate: `${(from.left - hung.left) / scale}px ${(from.top - hung.top) / scale}px` },
      { ...steady, ...size(to), translate: '0 0' },
    ], { duration: 190, easing: 'cubic-bezier(.3,.6,.3,1)' });
    stem.animate({ opacity: [0, 0, 1] }, 260);
  };
}

/** Show what the player can still reach. Don't roll encounters or expose hidden loot. */
export function routePreview(state: GameState, place: LocationDef, note: string) {
  const duration = roundTripHours(place);
  if (!isUnlocked(place, state.day) || state.hoursLeft + 1e-9 < duration) return null;
  const { spots, pickup, limit } = visitBudget(state, place);
  const loot = possibleLoot(state, place, spots);
  if (pickup && !loot.some(chip => chip.dataset.resource === pickup)) loot.push(resourceChip(pickup, ''));
  const risk = shouldPlayCrossing(state, place.id) ? S().map.hooves : !limit && !pickup ? S().map.noSearches : '';
  return el('span', { class: 'map-preview' }, [
    el('span', { class: 'map-preview-time' }, [placeIcon('clock'), fmt(S().map.roundTrip, { duration: durationLabel(duration) })]),
    loot.length > 0 && el('span', { class: 'cost' }, loot),
    risk && el('span', { class: 'map-risk', text: risk }),
    note && el('span', { class: 'map-neighbor', text: note }),
  ]);
}

/** A still from the journey or the destination. Closed interiors remain unseen. */
export function mapCover(state: GameState, text: string, place?: LocationDef) {
  if (place && !isUnlocked(place, state.day) && hasFront(place.id)) {
    const art = sprite('plate_map');
    const canvas = el('canvas');
    canvas.width = 600;
    canvas.height = 364;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (art && ctx) {
      drawClosedFront(ctx, art.img, place.id, state);
      return el('h3', { class: 'map-cover map-front' }, [canvas, el('span', { text })]);
    }
  }
  const key = !place ? 'plate_village' : isUnlocked(place, state.day) ? locationPlate(place.id, state.day) : 'plate_town';
  const picture = assetUrl(heroArt(key, oneArmed(state)));
  const image = el('img');
  image.alt = '';
  if (picture) image.src = picture;
  return el(place ? 'h3' : 'p', { class: place ? 'map-cover' : 'map-cover village-line' }, [
    picture && image, el('span', { text }),
  ]);
}
