import { LOCATIONS, SEARCH_HOURS } from '../core/data/locations';
import { clockLabel, knownStash, visitBudget } from '../core/game';
import { hullPocketed, isShellPlace, shellBoxIndex, shellLead } from '../core/shell-trail';
import { locationPlate } from '../core/pictures';
import type { GameState, LocationId } from '../core/types';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { heroArt, oneArmed } from './common';
import './stash.css';

/** A remembered place to look. A clue never guarantees that the lot will
 * still be there or reveals its contents. One tap only sets the return target. */
export function singleSearchPlan(state: GameState, id: LocationId, choose?: () => void) {
  const stash = knownStash(state, id);
  const trail = isShellPlace(id) && shellLead(state, id) ? id : null;
  if (!stash && !trail) return null;
  const single = visitBudget(state, LOCATIONS[id], 1);
  const slip = el('button', {
    class: ['map-single', stash && 'map-stash', trail && 'map-shell-lead'].filter(Boolean).join(' '),
    disabled: !single.paid || !choose, ...(choose && { onClick: choose }),
  });
  const duration = durationLabel(SEARCH_HOURS);
  if (stash) {
    const { spot, unwatched } = stash;
    const name = (S().spot[id] as Readonly<Record<string, string>>)[spot.key]!;
    const photo = el('span', { class: 'stash-detail' });
    const image = assetUrl(heroArt(locationPlate(id, state.day), oneArmed(state)));
    if (image) {
      photo.style.backgroundImage = `url("${image}")`;
      photo.style.backgroundPosition = `${spot.x * 100}% ${spot.y * 100}%`;
    }
    const status = unwatched ? L('Cache à vérifier', 'Check stash') : L('Cache', 'Stash');
    slip.append(photo, el('span', {}, [
      el('small', { text: status + ' · ' + duration }),
      el('b', { text: name }),
    ]));
  }
  if (trail) {
    const s = S().shellTrail;
    const hull = trail === 'hardware' && hullPocketed(state);
    const source = hull ? L('Douille du couloir', 'Hallway hull')
      : trail === 'police' ? L('Main courante', 'Day register') : s.book.name;
    const different = stash && stash.index !== shellBoxIndex(trail);
    slip.append(el('span', { class: hull ? 'lead-hull' : 'lead-ledger', text: hull ? '' : '12' }),
      el('span', {}, [
        el('small', { text: source + (stash ? '' : ' · ' + duration) }),
        el('b', { text: (different ? L('Ou · ', 'Or · ') : '') + s.lead[trail] }),
      ]));
  }
  const action = single.paid
    ? L('Prévoir 1 fouille', 'Plan 1 search') + ' · ' + L('retour ', 'home ') + clockLabel(single.hoursAfterReturn)
    : L('Trop tard pour fouiller', 'Too late to search');
  slip.append(el('span', { class: 'stash-time', text: action }));
  return slip;
}
