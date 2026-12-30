import { el } from '../engine/dom';
import barrelUrl from '../assets/garage-lock-barrel.webp';
import coreUrl from '../assets/garage-lock-core.webp';
import frameUrl from '../assets/garage-lock-frame.webp';
import { keyDrawing } from './garage-key-art';

export type IgnitionResult = 'wrong' | 'resists' | 'started' | 'broken';
type Key = Parameters<typeof keyDrawing>[0];

/** The drawing of a key, in its own units, and how many pixels one of them is given here: the lock is seen close. */
const WIDE = 180, HIGH = 65, FINE = 3;
/** The line along which a forced blade gives, from its back down, and how much of it is left standing out of the slot. */
const CRACK = [[3, 16], [1, 25], [2.2, 28], [-1.6, 32], [-.4, 35], [-2, 48]] as const, STUB = 8;

/** A blade breaks near its middle, just past a notch: what stays in the lock is still seen to be a blade. */
const weakest = (key: Key): number => Math.max(110, ...key.cuts.filter(cut => cut < 117).map(cut => cut + 7.5));

/** Fetched with the page, long before a key is tried, and shown with the rest of the lock, not a moment after it. */
function layer(name: string, url: string): HTMLImageElement {
  const image = el('img', { class: 'garage-ignition-' + name });
  image.alt = '';
  image.decoding = 'sync';
  image.src = url;
  return image;
}

/** A blank canvas as large as another, and moved by the same rules: the shadow of a piece falls with it. */
function sheet(like: HTMLCanvasElement): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = el('canvas', { class: like.className });
  canvas.width = like.width;
  canvas.height = like.height;
  return [canvas, canvas.getContext('2d')!];
}

/** The shadow a key throws on the frame, softened once and for all: nothing is left to blur while it moves. */
function shadeOf(key: HTMLCanvasElement): HTMLCanvasElement {
  const [shade, ctx] = sheet(key), aside = 2 * key.width;
  ctx.shadowColor = '#1d0a04';
  ctx.shadowBlur = 5 * FINE;
  ctx.shadowOffsetX = aside;
  ctx.drawImage(key, -aside, 0);
  return shade;
}

/** One side of a snapped key, its bare metal bright along the break. */
function half(key: HTMLCanvasElement, broken: number, part: 'stub' | 'piece'): HTMLCanvasElement {
  const [canvas, ctx] = sheet(key), end = part === 'stub' ? WIDE : 0;
  canvas.className = 'garage-ignition-' + part;
  ctx.scale(FINE, FINE);
  const crack = new Path2D();
  for (const [x, y] of CRACK) crack.lineTo(broken + x, y);
  const side = new Path2D(crack);
  side.lineTo(end, HIGH);
  side.lineTo(end, 0);
  ctx.save();
  ctx.clip(side);
  ctx.drawImage(key, 0, 0, WIDE, HIGH);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-atop';
  for (const [colour, width] of [['#ffeebf', 3.6], ['#26150b', 1.6]] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke(crack);
  }
  return canvas;
}

/**
 * The steering lock of the moped, close enough to see a key go in (tools/garage-lock.py). It holds the key where the
 * slot is and hides what is past it, so that the blade disappears into the core and turns with it. How far in the key
 * is, and how it moves, is written in garage-keys.css, by the result.
 */
export function garageLock(key: Key) {
  const whole = keyDrawing(key, false, FINE);
  const held = el('span', { class: 'garage-ignition-key' }, [whole]);
  const shade = el('span', { class: 'garage-ignition-shade' }, [shadeOf(whole)]);
  const view = el('div', { class: 'garage-ignition' }, [layer('frame', frameUrl), shade, layer('barrel', barrelUrl), layer('core', coreUrl), held]);
  view.hidden = true;
  view.setAttribute('aria-hidden', 'true');
  return {
    view,
    show(result: IgnitionResult): void {
      if (result === 'broken') {
        const broken = weakest(key), piece = half(whole, broken, 'piece');
        held.replaceChildren(half(whole, broken, 'stub'), piece);
        shade.replaceChildren(shadeOf(piece));
        view.style.setProperty('--stub', `${-100 * (broken + STUB) / WIDE}%`);
      }
      view.hidden = false;
      view.dataset.result = result;
    },
  };
}
