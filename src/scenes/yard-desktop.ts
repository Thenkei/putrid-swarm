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

interface Spot { readonly x: number; readonly y: number }
/** Where a quote stands round the pointer. */
export interface Corner { readonly left: boolean; readonly above: boolean }
export interface QuoteRoom {
  /** Foot of every palisade of the row being drawn, or just put up. */
  readonly row: readonly Spot[];
  /** The corner the quote already has along that row. */
  readonly held: Corner | null;
  /** The house panel when it is open: nothing is read under it. */
  readonly panel: HTMLElement | null;
  /** The label, in the yard, of the thing the quote speaks of. */
  readonly label: HTMLElement | null;
}

// Distance from the pointer to the quote (`.info-card.by-pointer` has the same), and the paint of a palisade above its foot.
const ASIDE = 25, AWAY = 22, POST = 26;

/** Along a row the quote keeps off the palisades already laid out. It leaves its corner only for one that hides fewer of
 * them, so that it does not hop about while the row grows. */
export function quoteCorner({ x, y }: Spot, { w, h }: { readonly w: number; readonly h: number }, row: readonly Spot[],
  held: Corner | null, right = 1268): Corner {
  // The maximum card width is 420 in the game's 1280 × 720 coordinate system.
  const left = x > 825 || (x > 325 && x < 640) || x + ASIDE + w > right;
  const usual: Corner = { left, above: y > 410 };
  const edges = (at: Corner) => ({ x: at.left ? x - ASIDE - w : x + ASIDE, y: at.above ? y - AWAY - h : y + AWAY });
  const fits = (at: Corner) => { const e = edges(at); return e.x >= 12 && e.x + w <= right && e.y >= 66 && e.y + h <= 580; };
  const hidden = (at: Corner) => {
    const e = edges(at);
    return row.filter(foot => foot.x > e.x && foot.x < e.x + w && foot.y > e.y && foot.y - POST < e.y + h).length;
  };
  let best = held && fits(held) ? held : usual;
  for (const at of [usual, { left, above: !usual.above }, { left: !left, above: usual.above }, { left: !left, above: !usual.above }]) {
    if (hidden(at) < hidden(best) && (at === usual || fits(at))) best = at;
  }
  return best;
}

/** At its place above the hotbar, the quote steps aside from the label of what it speaks of. */
function keepOff(card: HTMLElement, label: HTMLElement | null): void {
  card.style.removeProperty('--aside');
  if (!label) return;
  const quote = card.getBoundingClientRect(), name = label.getBoundingClientRect();
  if (quote.left >= name.right || quote.right <= name.left || quote.top >= name.bottom || quote.bottom <= name.top) return;
  const right = name.right - quote.left, left = quote.right - name.left;
  // Measured on the screen, moved on the stage, which may be drawn larger.
  const off = (right <= left ? right : -left) * card.offsetWidth / quote.width;
  card.style.setProperty('--aside', off + 10 * Math.sign(off) + 'px');
}

/** Ground quotes follow the pointer. Keyboard and toolbar previews stay above the hotbar.
 * Cards containing an action must stay still so a pointer can reach them. */
export function positionYardQuote(card: HTMLElement, pointer: Pointer, anchor: boolean, { row, held, panel, label }: QuoteRoom): Corner | null {
  const floating = pointer.overCanvas && !anchor && !card.querySelector('button');
  // What Hugo says is written at the head of the yard. It leaves it to what is aimed at there, until the hand is well
  // down again or something is read at the foot (yard-desktop.css).
  const aimsHigh = card.classList.contains('aims-high');
  card.classList.toggle('aims-high', card.hasChildNodes() ? floating && pointer.y < (aimsHigh ? 300 : 215) : aimsHigh);
  // From one corner to another it goes round the pointer. It does not travel from its place above the hotbar.
  card.classList.toggle('goes-round', floating && card.classList.contains('by-pointer'));
  card.classList.toggle('by-pointer', floating);
  if (!floating) {
    keepOff(card, label);
    return null;
  }
  // Reading its size makes the browser lay the card out: only when something is in its way.
  const size = row.length || panel ? { w: card.offsetWidth, h: card.offsetHeight } : { w: 0, h: 0 };
  // The panel shrinks towards its right edge.
  const right = panel ? panel.offsetLeft + panel.offsetWidth * (1 - (parseFloat(getComputedStyle(panel).scale) || 1)) - 8 : undefined;
  const corner = quoteCorner(pointer, size, row, held, right);
  card.classList.toggle('to-left', corner.left);
  card.classList.toggle('above-pointer', corner.above);
  card.style.setProperty('--tip-x', pointer.x + 'px');
  card.style.setProperty('--tip-y', pointer.y + 'px');
  return row.length ? corner : null;
}
