// The things of a place, as they are painted. Nothing is laid on the painting of a place to mark what can be searched
// or read there: no ring, no label. Each thing has its outline (`place-shapes.ts`, in percent of the painting): it
// shows nothing at rest, a little as the pointer comes near, and lights up soberly under it; what the thing is, what
// it holds and what it costs are told on the line at the foot of the place. The buttons stay what they were (their
// name, their state, their keyboard order): only what is drawn changes.

import { el } from '../engine/dom';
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
const REACH = 190, NEARLY = .5;

function outlinePath(points: readonly (readonly [number, number])[]): string {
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

/**
 * What the line at the foot says of a thing, read off its button: its name, its state, what it holds, and what
 * pressing it comes to (the button's `title`, when it says more than the state).
 */
function tellOf(button: HTMLButtonElement): (Node | string | null)[] {
  const tag = button.querySelector('.tag');
  const name = [...(tag?.childNodes ?? [])].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim();
  const state = tag?.querySelector('small')?.textContent?.trim() ?? '';
  const holds = tag?.querySelector('.cost')?.cloneNode(true) ?? null;
  const comes = button.title.trim();
  return [
    el('b', { text: name || (button.getAttribute('aria-label') ?? '') }),
    state ? el('span', { class: 'place-thing-state', text: state }) : null,
    holds,
    comes && comes !== state ? el('span', { class: 'place-thing-comes', text: comes }) : null,
  ];
}

export interface PlaceThings {
  /** The outlines, drawn under the buttons: laid in the place before them. */
  readonly layer: SVGSVGElement;
  /** What is under the pointer or the focus, told at the foot of the place. Empty, and hidden, when nothing is. */
  readonly line: HTMLElement;
  /**
   * On compact screens the same actions are also available by name beside or below the room.
   */
  readonly list: HTMLElement;
  /**
   * Give a button of the place the shape of its thing. `key` names its outline on the painting; the button stands
   * where its old mark stood, which is where a thing without a traced outline keeps a round. What the line at the
   * foot says of it is read off the button itself (its name, its state, what it holds). `rest` keeps a little of the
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
  line.hidden = true;
  const list = el('div', { class: 'place-list' });
  const dressed: { button: HTMLButtonElement; path: SVGPathElement; item: HTMLButtonElement }[] = [];
  let shown: HTMLButtonElement | null = null;
  const tell = (button: HTMLButtonElement | null, told?: () => (Node | string | null)[]): void => {
    if (button === null) {
      // The line empties only when the thing it told of is the one left.
      line.replaceChildren();
      line.hidden = true;
      shown = null;
      return;
    }
    shown = button;
    line.replaceChildren(...(told?.() ?? []).filter((part): part is Node | string => part !== null));
    line.hidden = false;
  };
  return {
    layer, line, list,
    dress(button, key, rest = false, own) {
      const told = (): (Node | string | null)[] => tellOf(button);
      const { points, traced } = stageOutline(plate, key, { x: parseFloat(button.style.left) || 0, y: parseFloat(button.style.top) || 0 }, own);
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('class', 'place-shape' + (rest ? ' is-held' : ''));
      path.setAttribute('d', outlinePath(points));
      layer.append(path);
      // Large props follow their painted silhouette even on touch: the rectangular
      // bounds of the till otherwise swallow the shelves behind it. Keep a generous
      // box for small details and for shapes whose centre would fall in a hole.
      const fitted = traced && x1 - x0 >= SMALL && y1 - y0 >= SMALL && holds(points, (x0 + x1) / 2, (y0 + y1) / 2);
      button.classList.add('place-point');
      if (fitted) {
        button.classList.add('place-point-fitted');
        if (Math.min(x1 - x0, y1 - y0) >= 2 * SMALL) button.classList.add('place-point-large');
      }
      Object.assign(button.style, { left: `${(x0 + x1) / 2}px`, top: `${(y0 + y1) / 2}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      if (fitted) button.style.setProperty('--outline', `polygon(${points.map(p => `${((p[0] - x0) / (x1 - x0) * 100).toFixed(2)}% ${((p[1] - y0) / (y1 - y0) * 100).toFixed(2)}%`).join(',')})`);
      const lit = (): void => {
        const on = button.matches(':hover, :focus-visible');
        path.classList.toggle('is-on', on);
        item.classList.toggle('is-linked', on);
        path.classList.toggle('is-focus', button.matches(':focus-visible'));
        if (on) tell(button, told);
        else if (shown === button) tell(null);
      };
      for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) button.addEventListener(type, lit);
      // The list and the painting activate the same action and light up together.
      const item = el('button', { class: 'place-list-item', onClick: () => button.click() }, told().slice(0, 3).filter((part): part is Node | string => part !== null));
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
      if (button.classList.contains('blocked')) item.title = button.title;
      const link = (event: Event) => path.classList.toggle('is-linked',
        !item.disabled && (event.type === 'pointerenter' || item.matches(':focus-visible')));
      for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) item.addEventListener(type, link);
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
