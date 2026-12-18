import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import './painted-room.css';

export interface Detail {
  x: number;
  y: number;
  label: string;
  read: string;
  finding?: string;
  closeup?: { y: number; scale: number };
  /**
   * The outline of the thing as it is painted, corner after corner, in percent of the painting. It is what lights up
   * under the hand and, with a mouse, what is pressed. Unsaid, a round a hand wide about the point.
   */
  shape?: Outline;
}

/** A closed outline on a painting: its corners in percent of it, in order. */
export type Outline = readonly (readonly [number, number])[];

const SVG = 'http://www.w3.org/2000/svg';
/** How round a corner of an outline is drawn, and under what size a thing keeps a thumb-wide round to be pressed: percent of the painting's height. */
const CORNER = .9, SMALL = 9;

/** An outline as a path with its corners eased, so that a few corners follow a painted edge without looking cut out. */
function outlinePath(points: readonly (readonly [number, number])[]): string {
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = points[i]!, a = points[(i + n - 1) % n]!, b = points[(i + 1) % n]!;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const ra = Math.min(CORNER, la / 2) / la, rb = Math.min(CORNER, lb / 2) / lb;
    const from = [p[0] + (a[0] - p[0]) * ra, p[1] + (a[1] - p[1]) * ra], to = [p[0] + (b[0] - p[0]) * rb, p[1] + (b[1] - p[1]) * rb];
    d += `${i ? 'L' : 'M'}${from[0]!.toFixed(2)} ${from[1]!.toFixed(2)}Q${p[0].toFixed(2)} ${p[1].toFixed(2)} ${to[0]!.toFixed(2)} ${to[1]!.toFixed(2)}`;
  }
  return d + 'Z';
}

/** Whether a point is inside an outline. */
function holds(outline: Outline, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!, b = outline[j]!;
    if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** The round a thing without an outline of its own is given: a hand wide, about its point. */
function round(x: number, y: number, ratio: number): Outline {
  return Array.from({ length: 20 }, (_, i) => [x + 4 * Math.cos(i * Math.PI / 10), y + 4 * ratio * Math.sin(i * Math.PI / 10)] as const);
}

/** Register the lamp's spill to the foreground of the window painting. */
export function lightRoomWindow(image: HTMLImageElement, lit: boolean) {
  const layer = image.parentElement!;
  if (!layer.hasAttribute('data-window-light')) {
    const light = el('i', { class: 'room-lamp' });
    light.setAttribute('aria-hidden', 'true');
    image.after(light);
  }
  layer.dataset.windowLight = String(lit);
}

/** How far from a thing its outline begins to answer the hand, in widths of the board, and how much of it shows just short of the thing. */
const REACH = .16, NEARLY = .5;

/** A part of a painting the room is held on, in fractions of it: left, top, width, height. */
export type Framing = readonly [number, number, number, number];

/**
 * Keep the painted board, its hit areas and its close-ups in one coordinate space. With a `framing` the board shows
 * that part of the painting only; points, marks and the lamp's light stay in percent of the whole painting.
 */
export function paintedRoom(url: string, ratio: number, description: string, points: Detail[],
  examine: (index: number | null) => void, framing?: Framing) {
  const image = el('img');
  image.src = url;
  image.alt = description;
  const layer = el('div', { class: 'room-painting' }, [image]);
  const board = el('div', { class: 'room-board' }, [layer]);
  const [left, top, width, height] = framing ?? [0, 0, 1, 1];
  const shown = ratio * width / height;
  board.style.setProperty('--ratio', String(shown));
  if (framing) Object.assign(layer.style, { position: 'absolute', left: -left / width * 100 + '%', top: -top / height * 100 + '%', width: 100 / width + '%', height: 100 / height + '%' });
  const host = el('div', { class: 'room-mat' }, [board]);
  const back = el('button', {
    class: 'btn room-wide', text: L('Vue d’ensemble', 'Wide view'), onClick: () => {
      layer.style.transform = '';
      layer.classList.remove('is-close');
      back.hidden = true;
      examine(null);
      buttons[selected]?.focus({ preventScroll: true });
    }
  });
  let selected = 0;
  // Nothing is laid on the picture to mark its things. Each has its outline, as it is painted: under the hand the
  // thing itself lights up, soberly, and a little of it shows as the hand comes near (`--heat`, 0 far from it).
  const shapes = document.createElementNS(SVG, 'svg');
  shapes.setAttribute('class', 'room-shapes');
  shapes.setAttribute('viewBox', `0 0 ${100 * ratio} 100`);
  shapes.setAttribute('preserveAspectRatio', 'none');
  shapes.setAttribute('aria-hidden', 'true');
  const outlines: SVGPathElement[] = [];
  const buttons = points.map((p, i) => {
    const outline = p.shape ?? round(p.x, p.y, ratio);
    const xs = outline.map(c => c[0]), ys = outline.map(c => c[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('class', 'room-shape');
    path.setAttribute('d', outlinePath(outline.map(c => [c[0] * ratio, c[1]] as const)));
    shapes.append(path);
    outlines.push(path);
    // With a mouse the thing is pressed on its outline; a small thing, and any thing under a finger, on the box about
    // it. So is a thing whose outline leaves the middle of its box empty (a tap over a sink): the middle of the box is
    // where a finger, the keyboard's Enter and the browser checks press.
    const fitted = p.shape !== undefined && (x1 - x0) * ratio >= SMALL && y1 - y0 >= SMALL && holds(outline, (x0 + x1) / 2, (y0 + y1) / 2);
    const b = el('button', {
      class: 'room-point' + (fitted ? ' room-point-fitted' : ''),
      style: { left: (x0 + x1) / 2 + '%', top: (y0 + y1) / 2 + '%', width: x1 - x0 + '%', height: y1 - y0 + '%' }, onClick: () => {
        selected = i;
        cool();
        layer.style.transformOrigin = p.x + '% ' + (p.closeup?.y ?? p.y) + '%';
        layer.style.transform = `scale(${p.closeup?.scale ?? 1.72})`;
        layer.classList.add('is-close');
        back.hidden = false;
        examine(i);
        back.focus({ preventScroll: true });
      }
    });
    // A thumb-sized button on a cropped edge (the study curtain or
    // ashtray) must stay entirely inside the visible part of the picture.
    if (framing) {
      b.style.left = `clamp(${100 * left}% + 22px, ${b.style.left}, ${100 * (left + width)}% - 22px)`;
      b.style.top = `clamp(${100 * top}% + 22px, ${b.style.top}, ${100 * (top + height)}% - 22px)`;
    }
    if (fitted) b.style.setProperty('--outline', `polygon(${outline.map(c => `${((c[0] - x0) / (x1 - x0) * 100).toFixed(2)}% ${((c[1] - y0) / (y1 - y0) * 100).toFixed(2)}%`).join(',')})`);
    b.setAttribute('aria-label', p.label);
    const lit = (): void => {
      path.classList.toggle('is-on', b.matches(':hover, :focus-visible'));
      path.classList.toggle('is-focus', b.matches(':focus-visible'));
    };
    for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) b.addEventListener(type, lit);
    return b;
  });
  // A moving reflection follows the metal, not the hit area around it.
  for (const p of points) {
    if (p.finding === 'curtain' || p.finding === 'plectrum') {
      const mark = el('i', { class: 'room-material mark-' + p.finding });
      mark.setAttribute('aria-hidden', 'true');
      layer.append(mark);
    }
  }
  layer.append(shapes, ...buttons);
  back.hidden = true;
  const warm = (clientX: number, clientY: number): void => {
    const reach = board.getBoundingClientRect().width * REACH;
    buttons.forEach((button, i) => {
      const box = button.getBoundingClientRect();
      const away = Math.hypot(Math.max(box.left - clientX, 0, clientX - box.right), Math.max(box.top - clientY, 0, clientY - box.bottom));
      outlines[i]!.style.setProperty('--heat', (NEARLY * Math.max(0, 1 - away / reach)).toFixed(2));
    });
  };
  const cool = (): void => { for (const path of outlines) { path.style.removeProperty('--heat'); path.classList.remove('is-on', 'is-focus'); } };
  let cooling = 0;
  board.addEventListener('pointermove', event => { if (event.pointerType !== 'touch' && !layer.classList.contains('is-close')) warm(event.clientX, event.clientY); });
  board.addEventListener('pointerleave', () => { for (const path of outlines) path.style.removeProperty('--heat'); });
  // A finger has no way of coming near: where it lands beside a thing, the things around answer for a moment.
  board.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || layer.classList.contains('is-close') || (event.target as Element).closest('.room-point')) return;
    warm(event.clientX, event.clientY);
    clearTimeout(cooling);
    cooling = window.setTimeout(() => { for (const path of outlines) path.style.removeProperty('--heat'); }, 1600);
  });
  /** Where a point stays on the board once the room is held on it, in percent of the board. */
  const anchor = (index: number) => {
    const p = points[index]!;
    return { x: (p.x / 100 - left) / width * 100, y: ((p.closeup?.y ?? p.y) / 100 - top) / height * 100 };
  };
  return { host, back, image, board, layer, anchor, ratio: shown };
}
