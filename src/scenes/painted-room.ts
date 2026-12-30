import { el, magnified, putAway } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { calmMotion } from '../engine/motion';
import { onPointed, pointedAt, reached } from '../engine/pointing';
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

/** How much nearer a thing is seen from, unless it says so itself. */
const NEARER = 1.72;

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
  /** Lay the outline of a thing on the painting, and its button with it. */
  const trace = (p: Detail, path: SVGPathElement, b: HTMLButtonElement, shape = p.shape): void => {
    const outline = shape ?? round(p.x, p.y, ratio);
    const xs = outline.map(c => c[0]), ys = outline.map(c => c[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    path.setAttribute('d', outlinePath(outline.map(c => [c[0] * ratio, c[1]] as const)));
    Object.assign(b.style, { left: (x0 + x1) / 2 + '%', top: (y0 + y1) / 2 + '%', width: x1 - x0 + '%', height: y1 - y0 + '%' });
    // A thumb-sized button on a cropped edge (the study curtain or
    // ashtray) must stay entirely inside the visible part of the picture.
    if (framing) {
      b.style.left = `clamp(${100 * left}% + 22px, ${b.style.left}, ${100 * (left + width)}% - 22px)`;
      b.style.top = `clamp(${100 * top}% + 22px, ${b.style.top}, ${100 * (top + height)}% - 22px)`;
    }
    // With a mouse the thing is pressed on its outline; a small thing, and any thing under a finger, on the box about
    // it. So is a thing whose outline leaves the middle of its box empty (a tap over a sink): the middle of the box is
    // where a finger, the keyboard's Enter and the browser checks press.
    const fitted = shape !== undefined && (x1 - x0) * ratio >= SMALL && y1 - y0 >= SMALL && holds(outline, (x0 + x1) / 2, (y0 + y1) / 2);
    b.classList.toggle('room-point-fitted', fitted);
    if (fitted) b.style.setProperty('--outline', `polygon(${outline.map(c => `${((c[0] - x0) / (x1 - x0) * 100).toFixed(2)}% ${((c[1] - y0) / (y1 - y0) * 100).toFixed(2)}%`).join(',')})`);
  };
  const buttons = points.map((p, i) => {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('class', 'room-shape');
    shapes.append(path);
    outlines.push(path);
    const b = el('button', {
      class: 'room-point', onClick: () => {
        selected = i;
        cool();
        layer.style.transformOrigin = p.x + '% ' + (p.closeup?.y ?? p.y) + '%';
        layer.style.transform = `scale(${p.closeup?.scale ?? NEARER})`;
        layer.classList.add('is-close');
        back.hidden = false;
        examine(i);
        back.focus({ preventScroll: true });
      }
    });
    trace(p, path, b);
    b.setAttribute('aria-label', p.label);
    const lit = (): void => {
      path.classList.toggle('is-on', pointedAt(b));
      path.classList.toggle('is-focus', reached(b));
    };
    onPointed(b, lit);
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
  /** Where a point stays on the board once the room is held on it, and from where to where its thing goes there, in percent of the board. */
  const anchor = (index: number): HeldAt => {
    const p = points[index]!, y = p.closeup?.y ?? p.y, scale = p.closeup?.scale ?? NEARER;
    const down = (at: number) => ((y + (at - y) * scale) / 100 - top) / height * 100;
    const ys = (p.shape ?? round(p.x, p.y, ratio)).map(c => c[1]);
    return { x: (p.x / 100 - left) / width * 100, y: down(y), thing: { top: down(Math.min(...ys)), foot: down(Math.max(...ys)), end: down(100) } };
  };
  /** A thing has been taken: nothing lights up where it was. What it lay on, if it did, is `bared` and traced whole. */
  const taken = (index: number, bared?: { readonly index: number; readonly shape: Outline }): void => {
    outlines[index]!.classList.add('is-gone');
    if (bared) trace(points[bared.index]!, outlines[bared.index]!, buttons[bared.index]!, bared.shape);
  };
  return { host, back, image, board, layer, anchor, taken, ratio: shown };
}

export type PaintedRoom = ReturnType<typeof paintedRoom>;

/** Where Hugo is on a board, in percent of it. `thing` is what he leans over, as it is seen from there: its top, its foot, and the end of the painting under it. */
export interface HeldAt { readonly x: number; readonly y: number; readonly thing?: { readonly top: number; readonly foot: number; readonly end: number } }

/** Milliseconds: a room shows what a gesture made of it, the view moves to where the new one is seen from, and another picture takes the place of one. */
const CHANGES = 900, MOVES = 520, GIVES_WAY = 420;

/** A room about to be painted again, read while it is still on screen (`leaveRoom`). */
export interface LeftRoom {
  readonly ratio: number;
  /** Its painting, alone: the light, the papers and the points laid on it are those of the room that comes. */
  readonly still: HTMLCanvasElement;
  readonly view: { readonly transform: string; readonly transformOrigin: string; readonly translate: string };
  /** How far the rest of the room had fallen back behind the thing he was at, and where that thing is. */
  readonly shade: string;
  readonly at: readonly [string, string];
}

/** Null when nothing is to move, or when the painting has not come yet. */
export function leaveRoom(room: PaintedRoom): LeftRoom | null {
  const { image, layer, board } = room;
  if (calmMotion() || !room.host.isConnected || !image.complete || !image.naturalWidth) return null;
  const still = stillSized(image.naturalWidth, image.naturalHeight), ink = still.getContext('2d');
  if (!ink) return null;
  const look = getComputedStyle(image);
  // Left again while it was still changing: as far as it had come over the painting before it.
  const last = layer.querySelector<HTMLCanvasElement>(':scope > .room-before');
  if (last) {
    ink.drawImage(last, 0, 0, still.width, still.height);
    ink.globalAlpha = Number(look.opacity);
  }
  ink.drawImage(image, 0, 0);
  still.style.filter = look.filter;
  const { transform, transformOrigin, translate } = getComputedStyle(layer);
  return {
    ratio: room.ratio, still, view: { transform, transformOrigin, translate }, shade: getComputedStyle(board, '::after').opacity,
    at: [board.style.getPropertyValue('--focus-x'), board.style.getPropertyValue('--focus-y')],
  };
}

/**
 * Put a room in the frame. The same one painted again after a gesture comes in over the one that was `left`: the work
 * is seen being done, from where Hugo stands, while the view goes to where the new one is seen from. Only a still of
 * the old painting is kept, under the new one: a room is never twice in the page. When another room comes, it is the
 * still of the frame (`stillOf`) that gives way to it.
 */
export function showRoom(frame: HTMLElement, now: PaintedRoom, left?: LeftRoom | null, still?: HTMLCanvasElement | null): void {
  if (!left || Math.abs(left.ratio - now.ratio) > .01) {
    if (still) { frame.replaceChildren(now.host, still); return; }
    now.host.classList.add('room-arrives');
    // Once: hidden and shown again (scenes/television.ts), it would come out of the dark a second time.
    now.host.addEventListener('animationend', event => { if (event.target === now.host) now.host.classList.remove('room-arrives'); });
    frame.replaceChildren(now.host);
    return;
  }
  still?.remove();
  now.image.before(left.still);
  now.board.style.setProperty('--focus-x', left.at[0]);
  now.board.style.setProperty('--focus-y', left.at[1]);
  // What he had his hands on was held before the room (scenes/television.ts): it goes softly.
  for (const other of [...frame.children] as HTMLElement[]) {
    if (other.matches('.room-mat')) other.remove(); else putAway(other);
  }
  frame.prepend(now.host);
  // Both end as the room is by then: he may be put straight back in front of the thing (scenes/wire-scene.ts).
  now.layer.animate([left.view, {}], { duration: MOVES, easing: 'cubic-bezier(.4, 0, .2, 1)' });
  now.board.animate([{ opacity: left.shade }, {}], { duration: MOVES, easing: 'ease-out', pseudoElement: '::after' });
  // What is laid on the painting, before or after this, is over both.
  const comes = now.image.animate({ opacity: [0, 1] }, { duration: CHANGES, easing: 'ease-in-out' });
  comes.onfinish = comes.oncancel = () => left.still.remove();
}

/** What a frame shows, in one still that lies over it: its painting, its film or its feed, each where it stands. Null when nothing is to move. */
export function stillOf(frame: HTMLElement): HTMLCanvasElement | null {
  const box = frame.getBoundingClientRect();
  // On a phone the picture is wider than its frame, and slides in it.
  if (calmMotion() || !box.width || !box.height || frame.scrollWidth > frame.clientWidth + 1) return null;
  const dense = Math.min(2, window.devicePixelRatio || 1);
  const still = stillSized(Math.round(box.width * dense), Math.round(box.height * dense)), ink = still.getContext('2d');
  if (!ink) return null;
  // Opaque from edge to edge, even around a picture narrower than the frame.
  ink.fillStyle = getComputedStyle(frame.querySelector('.room-mat') ?? frame).backgroundColor;
  ink.fillRect(0, 0, still.width, still.height);
  let shown = false;
  for (const picture of frame.querySelectorAll<HTMLImageElement | HTMLCanvasElement>('img, canvas')) {
    const at = picture.getBoundingClientRect(), look = getComputedStyle(picture);
    if (!at.width || !at.height || look.visibility === 'hidden' || (picture instanceof HTMLImageElement ? !picture.naturalWidth : !picture.width)) continue;
    const within = (picture.closest('.room-board') ?? frame).getBoundingClientRect();
    ink.save();
    ink.scale(dense, dense);
    ink.translate(-box.left, -box.top);
    ink.beginPath();
    ink.rect(within.left, within.top, within.width, within.height);
    ink.clip();
    ink.globalAlpha = Number(look.opacity);
    ink.filter = look.filter;
    ink.drawImage(picture, at.left, at.top, at.width, at.height);
    ink.restore();
    shown = true;
  }
  if (!shown) return null;
  const pixel = magnified(frame);
  for (const board of frame.querySelectorAll('.room-board')) melt(ink, dense, box, board, pixel);
  Object.assign(still.style, { inset: '0 auto auto 0', width: box.width / pixel + 'px', height: box.height / pixel + 'px' });
  return still;
}

/** A painting that ends before its frame melts into the dark there, in its still as it did on screen (`--melt-sides`, `--melt-foot`, lived-scene.css). */
function melt(ink: CanvasRenderingContext2D, dense: number, frame: DOMRect, node: Element, pixel: number): void {
  // As deep as the style sheet says, down one side, the other, then along the foot; not at all where it says nothing.
  const [sides = 0, , foot = 0] = getComputedStyle(node, '::before').backgroundSize.split(', ')
    .map((size, i) => (parseFloat(size.split(' ')[i < 2 ? 0 : 1] ?? '') || 0) * pixel);
  const board = node.getBoundingClientRect();
  const left = board.left - frame.left, right = board.right - frame.left, top = board.top - frame.top, bottom = board.bottom - frame.top;
  /** From the painting's own edge, at (x, y), into it. */
  const shade = (x: number, y: number, dx: number, dy: number, w: number, h: number) => {
    const dark = ink.createLinearGradient(x, y, x + dx, y + dy);
    for (const [at, alpha] of [[0, 1], [.4, .85], [1, 0]] as const) dark.addColorStop(at, `rgb(12 10 8 / ${alpha})`);
    ink.fillStyle = dark;
    ink.fillRect(Math.min(x, x + dx), Math.min(y, y + dy), w, h);
  };
  ink.save();
  ink.scale(dense, dense);
  if (sides > 0) {
    shade(left, top, sides, 0, sides, board.height);
    shade(right, top, -sides, 0, sides, board.height);
  }
  if (foot > 0) shade(left, bottom, 0, -foot, board.width, foot);
  ink.restore();
}

/** A still laid over the picture that takes its place gives way to it. */
export function giveWay(still: HTMLCanvasElement): void {
  const goes = still.animate({ opacity: [1, 0] }, { duration: GIVES_WAY, easing: 'ease-in-out', fill: 'forwards' });
  goes.onfinish = goes.oncancel = () => still.remove();
}

function stillSized(width: number, height: number): HTMLCanvasElement {
  const still = el('canvas', { class: 'room-before' });
  still.width = width;
  still.height = height;
  still.setAttribute('aria-hidden', 'true');
  return still;
}
