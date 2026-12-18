import { LOCATIONS, SEARCH_HOURS } from '../core/data/locations';
import { clockLabel, knownStash, visitBudget } from '../core/game';
import { locationPlate } from '../core/pictures';
import type { GameState, LocationId } from '../core/types';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { heroArt, oneArmed } from './common';
import './stash.css';

/** A reminder of the spot, never a preview of the next search or a promise of loot.
 * A tap only changes the planned number of searches. */
export function stashPlan(state: GameState, id: LocationId, choose?: () => void) {
  const stash = knownStash(state, id);
  if (!stash) return null;
  const { spot, unwatched } = stash;
  const name = (S().spot[id] as Readonly<Record<string, string>>)[spot.key]!;
  const single = visitBudget(state, LOCATIONS[id], 1);
  const photo = el('span', { class: 'stash-detail' });
  const image = assetUrl(heroArt(locationPlate(id, state.day), oneArmed(state)));
  if (image) {
    photo.style.backgroundImage = `url("${image}")`;
    photo.style.backgroundPosition = `${spot.x * 100}% ${spot.y * 100}%`;
  }
  const action = single.paid
    ? L('Prévoir 1 fouille', 'Plan 1 search') + ' · ' + L('retour ', 'home ') + clockLabel(single.hoursAfterReturn)
    : L('Trop tard pour fouiller', 'Too late to search');
  const status = unwatched ? L('Cache à vérifier', 'Check stash') : L('Cache', 'Stash');
  const slip = el('button', { class: 'map-stash', disabled: !single.paid || !choose, ...(choose && { onClick: choose }) }, [
    photo,
    el('span', {}, [
      el('small', { text: status + ' · ' + durationLabel(SEARCH_HOURS) }),
      el('b', { text: name }),
    ]),
    el('span', { class: 'stash-time', text: action }),
  ]);
  return slip;
}
