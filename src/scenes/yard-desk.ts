import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import './yard-desk.css';

/** A continuous list beside or below the painting on small displays. Keep the actual controls,
 * including their listeners and open papers, when the device turns. */
export function renderYardDesk(
  root: HTMLElement, frame: HTMLElement, topbar: HTMLElement, panel: HTMLElement,
  things: HTMLElement, sidebar: HTMLElement, putAway: (() => void) | null,
): void {
  const offset = root.querySelector('.yard-scroll')?.scrollTop ?? 0;
  const previous = root.querySelector('.yard-jumps [aria-current=location]')?.getAttribute('aria-controls');
  const scroll = el('div', { class: 'yard-scroll' }, [things, panel, sidebar]);
  const s = S().day;
  const sections = [
    [s.build, panel],
    [s.house, panel.querySelector<HTMLElement>('.band-shelf')!],
    [line('Portes', 'Doors'), sidebar.querySelector<HTMLElement>('.door-chips')!],
    [line('Route · Nuit', 'Road · Night'), sidebar.querySelector<HTMLElement>('.day-actions')!],
  ] as const;
  const distance = (target: HTMLElement) => target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 5;
  // On a tablet several sections can fit at the bottom together. Keep the chosen
  // shortcut highlighted until the player scrolls away, including after a repair.
  let pinned: { index: number; top: number } | undefined;
  const jumps = sections.map(([text, target], index) => {
    target.id = 'yard-section-' + index;
    const button = el('button', { text, onClick: () => {
      scroll.scrollTop += distance(target);
      pinned = { index, top: scroll.scrollTop };
      markSection();
    } });
    button.setAttribute('aria-controls', target.id);
    return button;
  });
  const nav = el('nav', { class: 'yard-jumps' }, jumps);
  nav.setAttribute('aria-label', line('Dans la cour', 'In the yard'));
  const markSection = () => {
    if (pinned && Math.abs(scroll.scrollTop - pinned.top) > 1) pinned = undefined;
    let active = pinned?.index ?? 0;
    if (!pinned) {
      const bottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1;
      for (const [i, [, target]] of sections.entries()) if (bottom || distance(target) <= 2) active = i;
    }
    jumps.forEach((button, i) => button.setAttribute('aria-current', i === active ? 'location' : 'false'));
  };
  scroll.addEventListener('scroll', markSection, { passive: true });
  jumps[0]!.setAttribute('aria-current', 'location');
  const free = putAway && el('button', { class: 'yard-free', title: s.freeHand, text: '×', onClick: putAway });
  free?.setAttribute('aria-label', s.freeHand);
  const desk = el('div', { class: 'yard-desk' }, [topbar, nav, free, scroll]);
  root.replaceChildren(frame, desk);
  // A placement or repair rebuilds the menu. Leave the same tools under the thumb.
  if (offset) {
    scroll.scrollTop = offset;
    const index = sections.findIndex(([, target]) => target.id === previous);
    if (index >= 0) pinned = { index, top: scroll.scrollTop };
    markSection();
  }
}
