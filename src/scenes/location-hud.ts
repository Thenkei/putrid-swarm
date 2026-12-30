import { weekdayOf } from '../core/calendar';
import { CONCEAL_HOURS, SEARCH_HOURS } from '../core/data/locations';
import { clockLabel } from '../core/game';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { dayKey } from '../engine/bindings';
import { S, daylightLabel, durationLabel, fmt, line as L } from '../engine/i18n';
import { svg } from '../engine/svg';
import { closeSoftly, closeThenAnswer } from '../engine/shade';
import { daylightMeter, periodChip } from './common';
import { desktopClock } from './yard-desktop';
import './location-hud.css';

// Keep the full painting in a windowed PC game. The list is also the touch
// fallback for details too small to press directly on the painting.
export const desktopPlace = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(orientation: landscape) and (width > 1100px) and (height > 620px), (orientation: landscape) and (hover: hover) and (min-width: 900px) and (min-height: 500px)')
  : null;

const icons = {
  home: 'M2 11 12 3l10 8M5 10v11h5v-6h4v6h5V10M17 7V4h2v5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
  noise: 'M2 10v4m4-8v12m4-16v20m4-15v10m4-13v16m4-11v6',
  menu: 'M3 5h18M3 12h18M3 19h18',
  wagon: 'm8 13 3-9h19l7 10 7 3 2 7h-5m-10 0H19m-10 0H4l1-8 3-3M8 13h28M17 4v9M27 4l3 9M6 16h3m32 4h3M18 17h3M12 2h13M10 4 2 1M9.5 24a4.5 4.5 0 1 1 9 0 4.5 4.5 0 1 1-9 0M31.5 24a4.5 4.5 0 1 1 9 0 4.5 4.5 0 1 1-9 0',
};
export function placeIcon(name: keyof typeof icons) {
  return svg('svg', { class: 'place-icon', viewBox: name === 'wagon' ? '0 0 48 32' : '0 0 24 24', 'aria-hidden': 'true' },
    [svg('path', { d: icons[name] })]);
}

function mouse(right: boolean) {
  return svg('svg', { class: 'place-icon', viewBox: '0 0 20 24', 'aria-hidden': 'true' }, [
    svg('rect', { x: 3, y: 1.5, width: 14, height: 21, rx: 6.8 }),
    svg('path', { d: 'M3 11h14M10 2v9' }),
    svg('path', { stroke: 'none', fill: 'currentColor', d: right ? 'M11 3a5 5 0 0 1 5 5v2h-5z' : 'M9 3a5 5 0 0 0-5 5v2h5z' }),
  ]);
}

interface ReturnEstimate { arrival: string; warning: string }

/** A stash can still get Hugo home in time when a search would make him late. */
export function searchQuote(search: ReturnEstimate | null, stash: ReturnEstimate | null) {
  const row = (action: 'search' | 'stash', { arrival, warning }: ReturnEstimate) => {
    const hide = action === 'stash';
    return el('span', { class: 'place-action', data: { action } }, [
      el('span', { class: 'place-inputs' }, [mouse(hide), hide ? L('Cacher', 'Stash') : L('Fouiller', 'Search')]),
      el('span', { class: 'place-cost' }, [
        durationLabel(hide ? CONCEAL_HOURS : SEARCH_HOURS), el('span', { text: '→' }), placeIcon('home'), el('time', { text: arrival }),
      ]),
      warning && el('span', { class: 'place-warning', text: warning }),
    ]);
  };
  return el('span', { class: 'place-quote' }, [
    search && row('search', search), stash && row('stash', stash),
  ]);
}

function choice(app: App, kind: string, title: string, body: HTMLElement, back: string, action: string, proceed: () => void) {
  const dialog = el('dialog', { class: 'place-choice ' + kind });
  dialog.setAttribute('aria-label', title);
  const cancel = el('button', { class: 'btn', text: back, onClick: () => closeSoftly(dialog) });
  const accept = el('button', { class: 'btn btn-primary', text: action, onClick: () => closeThenAnswer(dialog, proceed) });
  dialog.append(el('h2', { text: title }), body, el('div', { class: 'actions' }, [cancel, accept]));
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('click', event => {
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeSoftly(dialog);
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  app.ui.append(dialog);
  dialog.showModal();
  cancel.focus({ preventScroll: true });
}

export function confirmStash(app: App, name: string, arrival: string, warning: string, accept: () => void) {
  choice(app, 'stash-choice', L('Cacher une réserve', 'Hide a stash'),
    el('div', {}, [
      el('p', { text: name + ' · ' + durationLabel(CONCEAL_HOURS) + ' → ' + arrival }),
      el('p', { text: L('La cache limite les pillages.', 'A stash helps protect this lot from looting.') }),
      warning && el('p', { class: 'place-warning', text: warning }),
    ]), S().stashCover.cancel, L('Cacher ici', 'Stash here'), accept);
}

function showControls(app: App, repairs: boolean, menu: () => void) {
  const row = (label: string, key: string) => el('div', {}, [label, el('kbd', { text: key })]);
  choice(app, 'place-controls', L('Commandes', 'Controls'), el('div', { class: 'place-bindings' }, [
    row(L('Fouiller', 'Search'), L('Clic gauche', 'Left click')),
    row(L('Cacher une réserve', 'Hide a stash'), L('Clic droit', 'Right click')),
    row(L('Repérer les objets', 'Reveal objects'), 'Alt'),
    row(L('Interagir', 'Interact'), '1 – 9, 0'),
    row(L('Carnet', 'Notebook'), dayKey('notebook')),
    row(L('Coffre', 'Boot'), dayKey('boot')),
    repairs && row(L('Travaux', 'Repairs'), dayKey('supplies')),
  ]), L('Reprendre', 'Resume'), S().end.menu, menu);
}

/** Move the live controls when the window changes size. No new visit, loot
 * animation, notebook, puzzle or encounter is started by a resize. */
export function arrangeLocation(app: App, state: GameState, previous: GameState | undefined, nodes: {
  hud: HTMLElement; topbar: HTMLElement; place: HTMLElement; notebook: HTMLButtonElement;
  readouts: HTMLElement; stash: HTMLDetailsElement; cargo: HTMLElement | null;
  equipment: HTMLElement | null; supplies: HTMLButtonElement | null; sound: HTMLElement;
  menu: () => void;
}) {
  const { hud, topbar, place, notebook, readouts, stash, cargo, equipment, supplies, sound, menu } = nodes;
  const s = S();
  const time = clockLabel(state.hoursLeft);
  const remaining = daylightLabel(state.hoursLeft);
  const meter = daylightMeter(state.hoursLeft, previous?.hoursLeft);
  const day = fmt(s.day.day, { n: state.day, weekday: s.weekday[weekdayOf(state.day)] });
  const clock = desktopClock(day, time, remaining, meter);
  const openMenu = el('button', {
    class: 'icon-btn', title: L('Commandes et menu', 'Controls and menu'),
    onClick: () => showControls(app, !!supplies, menu),
  }, [placeIcon('menu')]);
  openMenu.setAttribute('aria-label', openMenu.title);
  openMenu.setAttribute('aria-haspopup', 'dialog');
  const summary = stash.querySelector('summary')!;
  const shelf = el('div', { class: 'place-shelf' });
  const stocks = stash.querySelector('.home-stocks')!;
  const cargoTitle = cargo?.querySelector('.muted');
  const empty = cargo?.querySelector('.trunk-empty');
  return () => {
    const desktop = desktopPlace?.matches ?? false;
    hud.classList.toggle('place-desktop', desktop);
    notebook.classList.toggle('notebook-shelf', desktop);
    notebook.classList.toggle('btn', !desktop);
    notebook.textContent = desktop ? '' : L('Carnet', 'Notebook');
    if (empty) empty.textContent = desktop ? L('Vide', 'Empty') : L('Coffre vide', 'Empty boot');
    if (cargoTitle && empty) cargoTitle.textContent = desktop ? L('Coffre', 'Boot') : s.loc.trunk;
    topbar.replaceChildren();
    if (desktop) {
      clock.querySelector('.yard-day')!.append(meter);
      topbar.append(clock, place);
      if (supplies) topbar.append(supplies);
      topbar.append(sound, openMenu);
      summary.replaceChildren(placeIcon('wagon'), cargo ?? s.loc.trunk);
      summary.title = L('Coffre et réserves au refuge', 'Boot and home supplies') + ' (' + dayKey('boot') + ')';
      summary.setAttribute('aria-keyshortcuts', dayKey('boot'));
      shelf.replaceChildren(notebook, stash);
      readouts.prepend(shelf);
      if (equipment) stocks.append(equipment);
    } else {
      topbar.append(place, el('span', { class: 'sep' }), el('span', { text: time }), periodChip(state.hoursLeft), meter,
        el('span', { class: 'muted', text: remaining }));
      if (equipment) topbar.append(equipment);
      if (supplies) topbar.append(supplies);
      topbar.append(notebook);
      shelf.remove();
      summary.textContent = s.encounter.stash;
      summary.removeAttribute('title');
      summary.removeAttribute('aria-keyshortcuts');
      if (cargo) readouts.prepend(cargo);
      readouts.append(stash);
    }
  };
}
