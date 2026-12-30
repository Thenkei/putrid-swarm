// One button per painted object. Desktop markers, hover quotes and the
// compact list all use the same hit area, name, state and action.

import { el } from '../engine/dom';
import { onPointed, pointedAt, reached } from '../engine/pointing';
import { STAGE_H, STAGE_W, type App } from '../engine/app';
import { platePoint } from './common';
import { PLACE_SHAPES } from './place-shapes';
import './place-things.css';

/** A closed outline: its corners in percent of the painting, in order. */
export type PlaceOutline = readonly (readonly [number, number])[];

const SVG = 'http://www.w3.org/2000/svg';
/** How round a corner is drawn, and under what size a thing keeps its whole box to be pressed: stage pixels. */
const CORNER = 6, SMALL = 46;
/** Where the place's top bar ends, in stage pixels: no thing is pressed, or lit, through it. */
const UNDER_BAR = 52;
/** How far from a thing its outline begins to answer the pointer, in stage pixels, and how much of it shows just short of it. */
export const REACH = 190, NEARLY = .5;

export function outlinePath(points: readonly (readonly [number, number])[]): string {
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = points[i]!, a = points[(i + n - 1) % n]!, b = points[(i + 1) % n]!;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const ra = Math.min(CORNER, la / 2) / la, rb = Math.min(CORNER, lb / 2) / lb;
    d += `${i ? 'L' : 'M'}${(p[0] + (a[0] - p[0]) * ra).toFixed(1)} ${(p[1] + (a[1] - p[1]) * ra).toFixed(1)}Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${(p[0] + (b[0] - p[0]) * rb).toFixed(1)} ${(p[1] + (b[1] - p[1]) * rb).toFixed(1)}`;
  }
  return d + 'Z';
}

function holds(outline: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!, b = outline[j]!;
    if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** The same outline without its notches. */
function hull(outline: readonly (readonly [number, number])[]): (readonly [number, number])[] {
  const sorted = [...outline].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (points: typeof sorted) => {
    const kept: typeof sorted = [];
    for (const p of points) {
      while (kept.length > 1) {
        const a = kept[kept.length - 2]!, b = kept[kept.length - 1]!;
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...side(sorted), ...side(sorted.reverse())];
}

/** Where along the height `y` the glint of a thing lies: at `x` when the thing is there, or else in the middle of its widest part. */
function glintAt(outline: readonly (readonly [number, number])[], x: number, y: number): number {
  if (holds(outline, x, y)) return x;
  const edges = outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    return a[1] > y !== b[1] > y ? [a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])] : [];
  }).sort((a, b) => a - b);
  let at = x, widest = 0;
  for (let i = 1; i < edges.length; i += 2) {
    const from = edges[i - 1]!, to = edges[i]!;
    if (to - from > widest) { widest = to - from; at = (from + to) / 2; }
  }
  return at;
}

/** The outline of a thing on the stage, in pixels: its own, or a round a hand wide about its point when none was traced. */
function stageOutline(plate: string, key: string, at: { x: number; y: number }, own?: readonly (readonly [number, number])[]): { points: [number, number][]; traced: boolean } {
  // `at` is on the stage, in pixels; so is `own`, the outline of a thing the game lays in the place itself.
  if (own) return { traced: true, points: own.map(([x, y]) => [x, y] as [number, number]) };
  const traced = PLACE_SHAPES[plate]?.[key];
  if (traced) {
    return {
      traced: true,
      // Only the middle band of a painting is on the stage: an outline is cut where the stage ends, and under the top bar.
      points: traced.map(([x, y]) => {
        const p = platePoint(plate, x / 100, y / 100);
        return [Math.max(2, Math.min(STAGE_W - 2, p.x)), Math.max(UNDER_BAR, Math.min(STAGE_H - 2, p.y))] as [number, number];
      }),
    };
  }
  return { traced: false, points: Array.from({ length: 20 }, (_, i) => [at.x + 34 * Math.cos(i * Math.PI / 10), at.y + 34 * Math.sin(i * Math.PI / 10)] as [number, number]) };
}

function tellOf(button: HTMLButtonElement, comes: string): (Node | string | null)[] {
  const tag = button.querySelector('.tag');
  const name = [...(tag?.childNodes ?? [])].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim();
  const state = tag?.querySelector('small')?.textContent?.trim() ?? '';
  const holds = tag?.querySelector('.cost')?.cloneNode(true) ?? null;
  const quote = tag?.querySelector('.place-quote');
  return [
    el('b', { text: name || (button.getAttribute('aria-label') ?? '') }),
    state ? el('span', { class: 'place-thing-state', text: state }) : null,
    holds,
    comes && comes !== state ? el('span', { class: 'place-thing-comes', text: comes }) : null,
    quote?.cloneNode(true) ?? null,
  ];
}

/** Stay alongside the painted object, clear of the clock and the lower controls. */
function positionQuote(card: HTMLElement, button: HTMLButtonElement, markers: HTMLElement) {
  const x = parseFloat(button.style.left), y = parseFloat(button.style.top);
  const left = x > STAGE_W / 2;
  const edge = parseFloat(button.style.width) / 2 + 16;
  const height = card.offsetHeight;
  const limit = STAGE_H - 132 - height;
  const side = left ? x - edge - card.offsetWidth : x + edge;
  const start = Math.max(12, Math.min(side, STAGE_W - card.offsetWidth - 12));
  let top = Math.max(70, Math.min(limit, y - height / 2));
  // Avoid hiding the next glint, e.g. wire rolls beside the timber rack.
  for (const mark of markers.querySelectorAll<HTMLElement>('.place-marker:not(.is-on)')) {
    const mx = parseFloat(mark.style.left), my = parseFloat(mark.style.top);
    if (mx < start - 14 || mx > start + card.offsetWidth + 14 || my < top - 14 || my > top + height + 14) continue;
    const clear = my <= y ? my + 18 : my - height - 18;
    if (clear >= 70 && clear <= limit && Math.abs(clear + height / 2 - y) < height / 2 + 38) top = clear;
  }
  card.classList.toggle('to-left', left);
  card.style.left = start + 'px';
  card.style.top = top + 'px';
  card.style.setProperty('--pin', Math.max(14, Math.min(y - top, height - 14)) + 'px');
}

export interface PlaceThings {
  /** The outlines, drawn under the buttons: laid in the place before them. */
  readonly layer: SVGSVGElement;
  readonly markers: HTMLElement;
  /** What is under the pointer or the focus. */
  readonly line: HTMLElement;
  /**
   * On compact screens the same actions are also available by name beside or below the room.
   */
  readonly list: HTMLElement;
  /**
   * Give a button of the place the shape of its thing. `key` names its outline on the painting; the button stands
   * where its old mark stood, which is where a thing without a traced outline keeps a round. `rest` keeps a little of the
   * outline lit while the pointer is away: for a state of the place (a lot somebody stands on), never for a hint.
   */
  dress(button: HTMLButtonElement, key: string, rest?: boolean, own?: readonly (readonly [number, number])[]): HTMLButtonElement;
  /** The optional repair list uses the same marks on the painting and the touch controls. */
  markSupplies(spots: readonly number[], label: string): void;
  /** The pointer has moved over the place: the outlines near it answer. */
  warm(clientX: number, clientY: number): void;
  cool(): void;
}

/** Keep the entire 16:9 room in the space left by the live controls. On
 * desktop the frame has no box and the ordinary stage is already correct.
 * Work in stage units so the canvas and every prop share the same rounding. */
export function fitPlace(app: App, frame: HTMLElement): () => void {
  const stage = app.canvas.parentElement!;
  const clear = () => {
    for (const name of ['--place-x', '--place-y', '--place-zoom']) stage.style.removeProperty(name);
  };
  const fit = () => {
    const area = frame.getBoundingClientRect();
    if (!area.width || !area.height) return clear();
    const bounds = app.ui.getBoundingClientRect();
    const unit = bounds.width / STAGE_W;
    const zoom = Math.min(area.width / STAGE_W, area.height / STAGE_H) / unit;
    stage.style.setProperty('--place-x', (area.left + area.width / 2 - bounds.left) / unit + 'px');
    stage.style.setProperty('--place-y', (area.top + area.height / 2 - bounds.top) / unit + 'px');
    stage.style.setProperty('--place-zoom', String(zoom));
  };
  const observer = new ResizeObserver(fit);
  observer.observe(frame);
  window.addEventListener('resize', fit);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', fit);
    clear();
  };
}

/** The things of one place on one painting. */
export function placeThings(plate: string): PlaceThings {
  const layer = document.createElementNS(SVG, 'svg');
  layer.setAttribute('class', 'place-shapes');
  layer.setAttribute('viewBox', `0 0 ${STAGE_W} ${STAGE_H}`);
  layer.setAttribute('aria-hidden', 'true');
  const line = el('p', { class: 'place-thing' });
  const markers = el('div', { class: 'place-markers' });
  markers.setAttribute('aria-hidden', 'true');
  line.hidden = true;
  const list = el('div', { class: 'place-list' });
  const dressed: { button: HTMLButtonElement; path: SVGPathElement; item: HTMLButtonElement }[] = [];
  let shown: HTMLButtonElement | null = null;
  const tell = (button: HTMLButtonElement, tip: string): void => {
    if (shown === button) return;
    shown = button;
    // Keep a global stop or dusk notice in the room, once. A right-click
    // stash can still be available after the last possible search.
    const notice = tip && line.parentElement?.querySelector('.place-notice')?.textContent;
    const [name, state, goods, note, quote] = tellOf(button, tip === notice ? '' : tip);
    // What a thing may hold stands before its name. How much, known of a reduced lot alone, comes after what is said of that lot.
    const counted = goods instanceof Element && /\d/.test(goods.textContent ?? '') ? goods : null;
    line.replaceChildren(el('span', { class: 'place-object' }, counted ? [name] : [goods, name]));
    for (const part of [state, counted, note, quote]) if (part) line.append(part);
    line.hidden = false;
    positionQuote(line, button, markers);
  };
  return {
    layer, line, list, markers,
    dress(button, key, rest = false, own) {
      const tip = button.title.trim();
      // Avoid a second browser tooltip covering the live preview.
      button.removeAttribute('title');
      const { points, traced } = stageOutline(plate, key, { x: parseFloat(button.style.left) || 0, y: parseFloat(button.style.top) || 0 }, own);
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('class', 'place-shape' + (rest ? ' is-held' : ''));
      path.setAttribute('d', outlinePath(points));
      layer.append(path);
      // Large props follow their painted silhouette even on touch: the rectangular
      // bounds of the till otherwise swallow the shelves behind it. Keep a generous
      // box for small details. A thing whose middle is hidden (Hugo stands at the garage's
      // bench) or empty (the bicycle's frame) is pressed there too: by its outline without notches.
      const middle = [(x0 + x1) / 2, (y0 + y1) / 2] as const;
      const pressed = holds(points, ...middle) ? points : hull(points);
      const fitted = traced && x1 - x0 >= SMALL && y1 - y0 >= SMALL && holds(pressed, ...middle);
      button.classList.add('place-point');
      if (fitted) {
        button.classList.add('place-point-fitted');
        if (Math.min(x1 - x0, y1 - y0) >= 2 * SMALL) button.classList.add('place-point-large');
      }
      Object.assign(button.style, { left: `${(x0 + x1) / 2}px`, top: `${(y0 + y1) / 2}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      if (fitted) button.style.setProperty('--outline', `polygon(${pressed.map(p => `${((p[0] - x0) / (x1 - x0) * 100).toFixed(2)}% ${((p[1] - y0) / (y1 - y0) * 100).toFixed(2)}%`).join(',')})`);
      const digit = dressed.length < 10 ? String((dressed.length + 1) % 10) : '';
      const inactive = button.disabled || button.getAttribute('aria-disabled') === 'true';
      const mark = button.matches('.claimed, .has-receipt') ? el('span', { class: 'attention', text: '!' })
        // A hidden lot wears its ribbon, whole or torn: a round mark would lie on top of it.
        : button.classList.contains('covered') ? null
        : button.classList.contains('looted') ? el('span', { class: 'lost', text: '×' })
        : button.classList.contains('done') ? el('span', { text: '✓' }) : null;
      const marker = el('span', {
        class: 'place-marker', style: { left: glintAt(points, ...middle) + 'px', top: button.style.top, animationDelay: -dressed.length * .57 + 's' },
      }, [mark, digit && el('kbd', { text: digit })]);
      marker.classList.toggle('is-muted', inactive || button.matches('.covered, .spent'));
      if (digit && !inactive) button.setAttribute('aria-keyshortcuts', digit);
      markers.append(marker);
      const lit = (): void => {
        const on = pointedAt(button);
        marker.classList.toggle('is-on', on);
        path.classList.toggle('is-on', on);
        item.classList.toggle('is-linked', on);
        path.classList.toggle('is-focus', reached(button));
        if (on) tell(button, tip);
        else if (shown === button) {
          line.replaceChildren();
          line.hidden = true;
          shown = null;
        }
      };
      onPointed(button, lit);
      // The list and the painting activate the same action and light up together.
      const item = el('button', { class: 'place-list-item', onClick: () => button.click() }, tellOf(button, tip).slice(0, 3));
      item.type = 'button';
      item.disabled = button.disabled || button.getAttribute('aria-disabled') === 'true';
      if (rest) item.classList.add('is-held');
      if (button.classList.contains('cover-target')) {
        item.classList.add('is-target');
        path.classList.add('is-target');
      }
      if (button.classList.contains('covered')) {
        item.dataset.ribbon = button.classList.contains('looted') ? 'torn' : 'tied';
      }
      if (button.classList.contains('blocked')) item.title = tip;
      // A finger enters a line before anything is under it for the style sheets.
      onPointed(item, event => path.classList.toggle('is-linked', !item.disabled && (event.type === 'pointerenter' || pointedAt(item))));
      // Which line is whose: the checks press the line where the thing itself cannot be pressed.
      button.dataset.line = item.dataset.line = String(list.childElementCount);
      list.append(item);
      dressed.push({ button, path, item });
      return item;
    },
    markSupplies(spots, label) {
      for (const { button, path, item } of dressed) {
        if (button.dataset.spot === undefined) continue;
        if (!spots.length && !button.classList.contains('supply-target')) continue;
        const mark = spots.includes(Number(button.dataset.spot));
        for (const node of [button, path, item]) node.classList.toggle('supply-target', mark);
        for (const node of [button, item]) {
          if (mark) node.setAttribute('aria-description', label);
          else node.removeAttribute('aria-description');
        }
      }
    },
    warm(clientX, clientY) {
      const scale = layer.getBoundingClientRect().width / STAGE_W || 1;
      for (const { button, path } of dressed) {
        const box = button.getBoundingClientRect();
        const away = Math.hypot(Math.max(box.left - clientX, 0, clientX - box.right), Math.max(box.top - clientY, 0, clientY - box.bottom)) / scale;
        path.style.setProperty('--heat', (NEARLY * Math.max(0, 1 - away / REACH)).toFixed(2));
      }
    },
    cool() {
      for (const { path } of dressed) path.style.removeProperty('--heat');
    },
  };
}
