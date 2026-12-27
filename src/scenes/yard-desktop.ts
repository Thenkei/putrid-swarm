import { DEVICES } from '../core/data/devices';
import type { DeviceTypeId } from '../core/types';
import { el } from '../engine/dom';
import { dayKey } from '../engine/bindings';
import { line, S } from '../engine/i18n';
import type { Pointer } from '../engine/app';
import './yard-desktop.css';

// Keep the hotbar in a windowed PC game. Narrow touch screens use the scrolling desk.
export const desktopYard = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(min-width: 1025px), (min-width: 900px) and (hover: hover)') : null;

function symbol(path: string) {
  return el('span', { class: 'yard-symbol', html:
    `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>` });
}

export function desktopClock(day: string, time: string, remaining: string, daylight: HTMLElement) {
  return el('span', { class: 'yard-clock', title: remaining }, [
    symbol('M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0'),
    el('time', { text: time }),
    el('span', { class: 'yard-day' }, [el('span', { class: 'label-strong', text: day }), daylight]),
  ]);
}

export function desktopHome(meter: HTMLElement, hp: number, alert: boolean, open: boolean, toggle: () => void) {
  const title = line('Maison · Portes et travaux', 'House · Doors and repairs');
  const home = el('button', { class: 'yard-home', title, onClick: toggle }, [
    symbol('M2 12 12 3l10 9M5 10v11h5v-6h4v6h5V10M17 7V4h2v5'), meter, String(hp),
  ]);
  home.classList.toggle('attention', alert);
  home.setAttribute('aria-label', [title, meter.title, alert ? line('À vérifier', 'Needs attention') : ''].filter(Boolean).join(' · '));
  home.setAttribute('aria-expanded', String(open));
  home.setAttribute('aria-controls', 'yard-management');
  return home;
}

export function desktopView(flip: HTMLButtonElement, center: HTMLButtonElement, rotate: HTMLButtonElement | null) {
  flip.title = S().day.flip + ' (' + dayKey('flip') + ')';
  flip.setAttribute('aria-label', flip.title);
  flip.setAttribute('aria-keyshortcuts', dayKey('flip'));
  flip.replaceChildren(symbol('M4 9a9 9 0 0 1 16-2m0-4v5h-5M20 15a9 9 0 0 1-16 2m0 4v-5h5'), el('kbd', { text: dayKey('flip') }));
  center.append(el('kbd', { text: '0' }));
  if (rotate) {
    rotate.append(el('kbd', { text: dayKey('rotate') }));
    rotate.setAttribute('aria-keyshortcuts', dayKey('rotate'));
  }
  return el('div', { class: 'yard-camera' }, [flip, center, rotate]);
}

export function desktopPrice(type: DeviceTypeId, name: string, cost: HTMLElement, duration: string, end?: string) {
  const { tagAuto, tagManual, tagPassive } = S().day;
  const mode = DEVICES[type].mode;
  return el('div', { class: 'yard-price' }, [
    el('div', { class: 'plan-price' }, [
      el('b', { text: name }),
      el('span', { class: 'muted', text: mode === 'auto' ? tagAuto : mode === 'manual' ? tagManual : tagPassive }),
    ]),
    el('div', { class: 'plan-price' }, [
      cost, el('time', { text: duration }), end && el('span', { class: 'plan-end', text: '→ ' + end }),
    ]),
  ]);
}

/** Ground quotes follow the pointer. Keyboard and toolbar previews stay above the hotbar.
 * Cards containing an action must stay still so a pointer can reach them. */
export function positionYardQuote(card: HTMLElement, pointer: Pointer, anchor: boolean) {
  const floating = pointer.overCanvas && !anchor && !card.querySelector('button');
  card.classList.toggle('by-pointer', floating);
  if (!floating) return;
  const { x, y } = pointer;
  // The maximum card width is 420 in the game's 1280 × 720 coordinate system.
  const left = x > 825 || (x > 325 && x < 640);
  card.classList.toggle('to-left', left);
  card.classList.toggle('above-pointer', y > 410);
  card.style.setProperty('--tip-x', (x + (left ? -25 : 25)) + 'px');
  card.style.setProperty('--tip-y', (y + (y > 410 ? -22 : 22)) + 'px');
}
