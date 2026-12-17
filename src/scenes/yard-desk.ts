import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import './yard-desk.css';

/** A continuous list under the painting in portrait. Keep the actual controls,
 * including their listeners and open papers, when the device turns. */
export function renderYardDesk(
  root: HTMLElement, frame: HTMLElement, topbar: HTMLElement, panel: HTMLElement,
  things: HTMLElement, sidebar: HTMLElement, putAway: (() => void) | null,
): void {
  const offset = root.querySelector('.yard-scroll')?.scrollTop ?? 0;
  const scroll = el('div', { class: 'yard-scroll' }, [things, panel, sidebar]);
  const s = S().day;
  const sections = [
    [s.build, panel],
    [s.house, panel.querySelector<HTMLElement>('.band-shelf')!],
    [line('Portes', 'Doors'), sidebar.querySelector<HTMLElement>('.door-chips')!],
    [line('Route · Nuit', 'Road · Night'), sidebar.querySelector<HTMLElement>('.day-actions')!],
  ] as const;
  const distance = (target: HTMLElement) => target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 5;
  const jumps = sections.map(([text, target], index) => {
    target.id = 'yard-section-' + index;
    const button = el('button', { text, onClick: () => { scroll.scrollTop += distance(target); } });
    button.setAttribute('aria-controls', target.id);
    return button;
  });
  const nav = el('nav', { class: 'yard-jumps' }, jumps);
  nav.setAttribute('aria-label', line('Dans la cour', 'In the yard'));
  const markSection = () => {
    const bottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1;
    let active = 0;
    for (const [i, [, target]] of sections.entries()) if (bottom || distance(target) <= 2) active = i;
    jumps.forEach((button, i) => button.setAttribute('aria-current', i === active ? 'location' : 'false'));
  };
  scroll.addEventListener('scroll', markSection, { passive: true });
  jumps[0]!.setAttribute('aria-current', 'location');
  const free = putAway && el('button', { class: 'yard-free', title: s.freeHand, text: '×', onClick: putAway });
  free?.setAttribute('aria-label', s.freeHand);
  const desk = el('div', { class: 'yard-desk' }, [topbar, nav, free, scroll]);
  root.replaceChildren(frame, desk);
  // A placement or repair rebuilds the menu. Leave the same tools under the thumb.
  if (offset) scroll.scrollTop = offset;
}
