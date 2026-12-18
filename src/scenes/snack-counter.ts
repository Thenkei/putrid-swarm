import { LOCATIONS } from '../core/data/locations';
import { clockLabel } from '../core/game';
import { hasStoveIdea, RIG_HOURS, RIG_STEPS, rigDone, stoveReserved } from '../core/stove';
import type { GameState } from '../core/types';
import { el } from '../engine/dom';
import { durationLabel, line as L } from '../engine/i18n';
import { seenFind } from './find-notes';
import type { Lived } from './lived-scene';
import type { paintedRoom } from './painted-room';

/** Return straight from the counter, allowing for the drive back and any work already done. */
function kitchenTime(state: GameState) {
  const home = Math.max(0, state.hoursLeft - LOCATIONS.grocery.travelHours);
  const left = RIG_STEPS.reduce((sum, step) => sum + (rigDone(state, step) ? 0 : RIG_HOURS[step]), 0);
  const work = !left ? L('Cuisine · tout est prêt', 'Kitchen · ready')
    : L('Cuisine · ', 'Kitchen · ') + durationLabel(left) + ' minimum';
  return el('div', { class: 'snack-hours' }, [
    el('b', { text: work }),
    el('span', { text: L('Retour ', 'Home ') + clockLabel(home) + ' · ' +
      (home < 1e-9 ? L('nuit', 'nightfall') : durationLabel(home) + L(' de jour', ' of daylight')) }),
  ]);
}

/** Two ways to handle the same papers. A finger can use the labels even when
 * the folded menu in the painting is only a few pixels high. */
export function snackCounter(scene: Lived, room: ReturnType<typeof paintedRoom>, inspectOnly: boolean) {
  const { dialog, frame } = scene;
  dialog.classList.add('at-snack');
  const points = room.board.querySelectorAll<HTMLButtonElement>('.room-point');
  const labels = [L('Page au mur', 'Wall page'), L('Menu plié', 'Folded menu')];
  let held: number | null = null;
  const tabs = labels.map((text, i) => el('button', {
    text, onClick: () => (held === i ? room.back : points[i]!).click(),
  }));
  const strip = el('div', { class: 'snack-papers' }, tabs);
  dialog.append(strip);
  // Frame the midpoint between the papers. Only recenter on a change of view
  // or viewport, so dragging the panorama by hand still works.
  const center = () => {
    const x = held === null ? (room.anchor(0).x + room.anchor(1).x) / 2 : room.anchor(held).x;
    scene.lookAt(room.board, x);
  };
  const observer = new ResizeObserver(center);
  observer.observe(frame);
  dialog.addEventListener('close', () => observer.disconnect(), { once: true });
  return (state: GameState, selected: number | null) => {
    held = selected;
    center();
    if (hasStoveIdea(state)) {
      if (stoveReserved(state)) strip.hidden = true;
      else strip.replaceChildren(kitchenTime(state));
      return;
    }
    const seen = seenFind(state, 'menu') & 3;
    tabs.forEach((tab, i) => {
      const read = Boolean(seen & (1 << i));
      tab.dataset.read = String(read);
      tab.setAttribute('aria-pressed', String(i === held));
      tab.setAttribute('aria-label', labels[i] + (read ? L(' · lu', ' · read') : L(' · à lire', ' · unread')));
    });
    if (held === null && seen) scene.narrate(inspectOnly
      ? L('Trop de bruit. Tu peux lire les papiers. Il faudra revenir les chercher.', 'Too much noise. You can read the papers. Come back for them later.')
      : seen === 3 ? L('Les deux papiers sont encore là. Reprends-en un pour les emporter ensemble.', 'Both papers are still here. Pick up either one to take them together.')
      : seen === 1 ? L('La page est toujours au mur. Le menu plié, lui, attend sur le comptoir.', 'The page is still on the wall. The folded menu waits on the counter.')
      : L('Le dessin du cuistot, je l’ai vu. Et cette page au mur ?', 'I’ve seen the cook’s drawing. What about that page on the wall?'));
  };
}
