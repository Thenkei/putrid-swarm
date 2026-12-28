import { driveThroughYard } from '../core/driveway';
import { SEARCH_HOURS, type LocationDef } from '../core/data/locations';
import { clockLabel, roundTripHours, visitBudget } from '../core/game';
import { showsShellsOnMap } from '../core/shell-trail';
import { RESOURCE_IDS, type GameState } from '../core/types';
import { repairEstimate } from '../core/repairs';
import { el } from '../engine/dom';
import { S, durationLabel, fmt, line as L } from '../engine/i18n';
import { singleSearchPlan } from './stash';
import type { OutingNote } from './outing-notes';
import { resourceChip, shellChip } from './common';

/** Use the same disclosure rules for the pin and the chosen trip. */
export function possibleLoot(state: GameState, place: LocationDef, spots: ReturnType<typeof visitBudget>['spots']) {
  const chips = RESOURCE_IDS.filter(resource => spots.some(spot => spot.loot[resource]))
    .map(resource => resourceChip(resource, ''));
  if (spots.some(spot => spot.shells) && showsShellsOnMap(state, place.id)) chips.push(shellChip(''));
  return chips;
}

/** Recalculate estimates in place. Keep the buttons stable for repeated
 * taps, keyboard focus and the scroll position of a small map card. */
export function visitPlanner(state: GameState, place: LocationDef, requested: number | undefined, change: (paid: number | undefined) => void, notes: OutingNote[]) {
  const s = S().map;
  const oneWay = place.travelHours;
  const repairs = repairEstimate(driveThroughYard(state.yard));
  const loot = el('div', { class: 'map-loot' });
  const title = el('h4');
  const budget = el('div', { class: 'map-budget' });
  budget.setAttribute('role', 'img');
  const time = el('dd');
  const home = el('dd');
  const goal = el('dt');
  const times = el('dl', {}, [
    el('div', {}, [el('dt', { text: s.arrival }), el('dd', { text: clockLabel(state.hoursLeft - oneWay) })]),
    el('div', { class: 'return-time' }, [goal, time]),
    el('div', {}, [el('dt', { text: s.prepTime }), home]),
  ]);
  const { limit, pickup, hoursAfterReturn: direct } = visitBudget(state, place, 0);
  // Respect greetings, free pickups and the real search limit. Never recommend
  // an empty out-and-back just to buy time for the yard.
  const fitting = Math.min(limit, Math.floor((direct - repairs.hours + 1e-9) / SEARCH_HOURS));
  const canAdjust = fitting > 0 || (fitting === 0 && pickup !== null);
  const warning = canAdjust ? el('button', { class: 'map-repairs', onClick: () => {
    count = fitting;
    change(count);
    update();
    more.focus({ preventScroll: true });
  } }) : el('small', { class: 'map-repairs' });
  let count = requested ?? limit;
  const adjust = (delta: number, label: string) => {
    const button = el('button', {
      text: delta < 0 ? '−' : '+', title: label, data: { adjust: String(delta) },
      onClick: () => {
        if (count + delta < 0 || count + delta > limit) return;
        count += delta;
        change(count === limit ? undefined : count);
        update();
      },
    });
    button.setAttribute('aria-label', label);
    return button;
  };
  const less = adjust(-1, L('Prévoir une fouille de moins', 'Plan one fewer search'));
  const more = adjust(1, L('Prévoir une fouille de plus', 'Plan one more search'));
  const stepper = el('div', { class: 'map-searches' }, [less,
    el('div', {}, [title, el('small', { text: durationLabel(SEARCH_HOURS) + L(' par fouille', ' per search') })]),
    more,
  ]);
  const setTarget = (paid: number) => {
    count = paid;
    change(count);
    update();
    times.scrollIntoView({ block: 'nearest' });
  };
  const single = singleSearchPlan(state, place.id, () => setTarget(1));
  const trolley = place.id === 'post';
  const directTrip = notes.length ? el('button', { class: 'map-single map-snack' + (trolley ? ' map-trolley' : ''), onClick: () => setTarget(0) }, [
    el('span', { class: 'snack-photo' }),
    ...notes.map(note => el('b', { class: note.tag === 'window' ? 'map-window' : '', text: note.words })),
    el('span', { class: 'stash-time', text: L('Sans fouille · retour ', 'No searches · home ') + clockLabel(direct) }),
  ]) : null;
  const plan = el('section', { class: 'map-plan' }, [directTrip, limit ? stepper : title, budget, times, warning]);
  // Keep the search buttons stationary when an extra search brings up the repair warning.
  plan.classList.toggle('has-repairs', repairs.hours > 0);
  times.setAttribute('aria-live', 'polite');
  times.setAttribute('aria-atomic', 'true');
  function update() {
    const { hoursAfterReturn, spots, paid } = visitBudget(state, place, count);
    directTrip?.setAttribute('aria-pressed', String(!paid));
    if (single && !single.disabled) single.setAttribute('aria-pressed', String(paid === 1));
    const atDusk = hoursAfterReturn < 1e-9;
    const work = Math.max(0, state.hoursLeft - roundTripHours(place) - hoursAfterReturn);
    const phases = [
      { hours: oneWay, label: s.outbound, class: 'outbound' },
      { hours: work, label: s.atStop, class: 'at-stop' },
      { hours: oneWay, label: s.homebound, class: 'homebound' },
      { hours: hoursAfterReturn, label: s.prepTime, class: 'at-home' },
    ].filter(phase => phase.hours > 1e-9);
    budget.replaceChildren(...phases.map(phase => el('span', {
      class: phase.class, title: phase.label + ' · ' + durationLabel(phase.hours),
      style: { flexGrow: String(phase.hours) },
    })));
    budget.setAttribute('aria-label', phases.map(phase => phase.label + ' · ' + durationLabel(phase.hours)).join(', '));

    less.setAttribute('aria-disabled', String(!paid));
    more.setAttribute('aria-disabled', String(paid === limit));
    title.textContent = limit ? L('Fouilles', 'Searches') + ` · ${paid}/${limit}`
      : pickup ? L('Retrait sans fouille', 'Pickup only') : directTrip ? trolley ? L('Chariot des colis', 'Parcel trolley') : L('Passage au snack', 'Snack counter only') : s.noSearches;
    goal.textContent = !limit ? L('Retour direct', 'Direct return') : paid === limit ? s.returnEstimate : L('Retour visé', 'Target return');
    time.textContent = clockLabel(hoursAfterReturn);
    home.textContent = atDusk ? s.dusk : durationLabel(hoursAfterReturn);
    times.classList.toggle('return-at-dusk', atDusk);
    warning.hidden = repairs.hours <= hoursAfterReturn + 1e-9;
    if (!warning.hidden) {
      const work = L('Réparations · ', 'Repairs · ') + durationLabel(repairs.hours);
      const adjust = fitting ? fmt(L('{n} {n:fouille|fouilles}', '{n} {n:search|searches}'), { n: fitting })
        : L('Retrait seul', 'Pickup only');
      warning.textContent = canAdjust ? work + ' → ' + adjust : work +
        (fitting < 0 ? L(' · trop tard', ' · too late') : L(' · sans fouille', ' · no searches'));
    }

    // Keep unrevealed caches and cartridges secret. A free pickup is available
    // even if the player plans to leave without searching a single lot.
    const materials = possibleLoot(state, place, spots);
    loot.replaceChildren();
    // A lack of daylight says nothing about the materials left on the shelf.
    if (materials.length || (!pickup && limit > 0)) {
      loot.append(el('span', { class: 'muted', text: materials.length ? s.loot : !paid && limit ? L('Pas de fouille prévue', 'No search planned') : s.noMaterials }),
        ...materials);
    }
    if (pickup) loot.append(el('span', { class: 'map-pickup' }, [
      resourceChip(pickup, ''), S().res[pickup] + L(' · sans délai', ' · no time cost'),
    ]));
  }
  update();
  return { plan, single, loot };
}
