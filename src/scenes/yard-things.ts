import { HOUSE_CENTER, LANES, ENTRIES } from '../core/map';
import type { SectorId } from '../core/types';
import { el } from '../engine/dom';
import { project, type View } from '../render/projection';
import { VISIBLE_DOORS } from '../render/house';
import { doorSill } from '../render/world';
import { pickUp } from './held-thing';
import './yard-things.css';

/**
 * What lies in the yard by day, each at the place it was left. Nothing is written on the picture (yard-things.css):
 * the mark is the spot itself, and the yard names the thing on its bottom line. A paper is picked up to be read
 * (scenes/held-thing.ts); anything else opens the scene it is when pressed, or is handled where it stands. The yard turns and
 * slides under them: whoever owns the view lays them out again at every frame (`layThings`).
 */
export interface Lying {
  /** Its name for the day: a redraw finds it again by that, with what the player has already made of it. */
  readonly key: string;
  readonly node: HTMLElement;
  /** Where it lies, in the coordinates of the stage, for the yard as it is seen now. */
  readonly at: (view: View) => { x: number; y: number };
}

type Place = Lying['at'];

/** On the ground of the yard, at a point of its grid; `lift` raises the pin off the grass, in pixels of the painting. */
export const onGround = (x: number, y: number, lift = 0): Place => view => {
  const p = project(view, x, y);
  return { x: p.x, y: p.y - lift * view.zoom };
};

/** On the house, measured from the middle of its roof in pixels of the painting: what waits inside has its pin on the wall. */
export const onHouse = (dx: number, dy: number): Place => view => {
  const p = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  return { x: p.x + dx * view.zoom, y: p.y + dy * view.zoom };
};

/** At a door of the house; seen from the other side, it is behind the roof. */
export const atDoor = (sector: SectorId): Place => view => {
  if (!VISIBLE_DOORS[view.rot].includes(sector)) return onHouse(0, -34)(view);
  const sill = doorSill(view, sector);
  return { x: sill.x, y: sill.y - 26 * view.zoom };
};

/** In the grass of an approach, `inward` cells in from its hedge and `aside` cells off its lane. */
export const atHedge = (sector: SectorId, inward: number, aside = 0): Place => {
  const edge = LANES[sector][0]!, door = ENTRIES[sector];
  const toward = { x: Math.sign(door.x - edge.x), y: Math.sign(door.y - edge.y) };
  return onGround(edge.x + .5 + toward.x * inward - toward.y * aside, edge.y + .5 + toward.y * inward + toward.x * aside, 8);
};

const tag = (text: string) => el('span', { class: 'yard-tag', text });

/** A paper, a note, something only read: picked up from where it lies, and put back. */
export function lyingPaper<T extends HTMLDetailsElement>(detail: T): T {
  const summary = detail.querySelector<HTMLElement>(':scope > summary');
  if (detail.classList.contains('yard-thing')) return detail;
  pickUp(detail);
  // Held up, it is alone on the screen: nothing else needs closing for it.
  detail.removeAttribute('name');
  detail.classList.add('yard-thing');
  if (summary) {
    summary.classList.add('yard-mark');
    summary.replaceChildren(tag(summary.textContent ?? ''));
  }
  return detail;
}

/** Something that is not read but gone to: pressed, it opens the scene it is. */
export function lyingThing(label: string, open: () => void): HTMLElement {
  const mark = el('button', { class: 'yard-mark', onClick: () => { thing.classList.add('held-read'); open(); } }, [tag(label)]);
  mark.setAttribute('aria-haspopup', 'dialog');
  const thing = el('div', { class: 'yard-thing' }, [mark]);
  return thing;
}

/**
 * What someone standing in the yard says, at their feet, for as long as they are heard. A press on it is having heard
 * them. It says all there is to say of itself: the bottom line does not name it (`watched`).
 */
export function spokenThere(name: string, words: string, face: string | undefined, heard: () => void): HTMLElement {
  const spoken = el('div', { class: 'yard-thing yard-words', data: { watched: 'true' } }, [
    el('button', { class: 'yard-mark', onClick: heard }, [
      face && el('i', { style: { backgroundImage: `url("${face}")` } }),
      el('span', {}, [el('strong', { text: name }), el('span', { text: words })]),
    ]),
  ]);
  spoken.addEventListener('animationend', () => spoken.classList.add('said'), { once: true });
  return spoken;
}

/** The part of the yard's window that nothing of the desk covers, relative to it: the marks keep inside it, whatever their size. */
export interface Clear { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** How far a mark begins before the middle of its pin (yard-things.css). */
const PIN_LEAD = 14;

/**
 * Put each thing on its place in the window `frame` (stage coordinates) for this view. One that lies out of sight, or
 * under a panel of the desk, waits at the nearest edge of what is clear. Its name runs from the pin toward whichever
 * side has the room for it, and a mark that would cover another stands under it.
 */
export function layThings(things: readonly Lying[], view: View, frame: { x: number; y: number }, clear: Clear): void {
  const placed = things.map(thing => {
    const p = thing.at(view);
    const mark = thing.node.querySelector<HTMLElement>('.yard-mark');
    const wide = mark?.offsetWidth || 160, high = mark?.offsetHeight || 36;
    let x = Math.max(clear.left, Math.min(clear.right, p.x - frame.x));
    const y = Math.max(clear.top + high / 2, Math.min(clear.bottom - high / 2, p.y - frame.y));
    // On the map the mark is a centred circle. Keep the entire hit area clear
    // of the desk, including the larger targets used on touch screens.
    if (wide === high) {
      x = Math.max(clear.left + wide / 2, Math.min(clear.right - wide / 2, x));
      return { thing, x, y, side: 'right' as const, from: x - wide / 2, to: x + wide / 2, high };
    }
    // To the right of the pin if the name fits there, else to its left; on a window too narrow for either, the pin gives way.
    const fitsRight = x - PIN_LEAD + wide <= clear.right + PIN_LEAD, fitsLeft = x + PIN_LEAD - wide >= clear.left - PIN_LEAD;
    const side: 'left' | 'right' = fitsRight && (x <= (clear.left + clear.right) / 2 || !fitsLeft) ? 'right' : fitsLeft ? 'left' : 'right';
    if (!fitsRight && !fitsLeft) x = Math.max(clear.left, clear.right + PIN_LEAD * 2 - wide);
    const from = side === 'right' ? x - PIN_LEAD : x + PIN_LEAD - wide;
    return { thing, x, y, side, from, to: from + wide, high };
  }).sort((a, b) => a.y - b.y);
  placed.forEach((item, index) => {
    // Those above are settled: this one steps down until it covers none of them.
    for (let moved = true; moved;) {
      moved = false;
      for (const above of placed.slice(0, index)) {
        const room = (item.high + above.high) / 2 + 2;
        if (item.from < above.to && above.from < item.to && Math.abs(item.y - above.y) < room) {
          item.y = above.y + room;
          moved = true;
        }
      }
    }
    const style = item.thing.node.style;
    const left = Math.round(item.x) + 'px', top = Math.round(item.y) + 'px';
    if (style.left !== left) style.left = left;
    if (style.top !== top) style.top = top;
    if (item.thing.node.dataset.side !== item.side) item.thing.node.dataset.side = item.side;
  });
}
