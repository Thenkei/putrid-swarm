import { el } from '../engine/dom';
import emptyUrl from '../assets/epic-kitchen-empty.webp';
import porchUrl from '../assets/epic-kitchen-porch.webp';
import rigUrl from '../assets/epic-kitchen-rig.webp';
import type { LeftRoom, PaintedRoom } from './painted-room';
import './stove-out.css';

type Box = readonly [x: number, y: number, width: number, height: number];

/** The kitchen's paintings, in their pixels, and where the door and the stove are on them (tools/kitchen-stove-out.py). */
const ROOM = [1280, 540] as const, DOOR: Box = [941, 0, 226, 448], RIG: Box = [798, 88, 384, 406];
/** How much of the door is added above the paintings, which cut it at its upper pane: it is seen as the door swings away. */
const ABOVE = 48;
/** How far past its outline the place of the stove melts into the painting he leaves. */
const MELTS = 20, PLACE: Box = [RIG[0] - MELTS, RIG[1] - MELTS, RIG[2] + 2 * MELTS, RIG[3] + 2 * MELTS];
/** Milliseconds. It is heavy: the empty room has come in over the other one (`showRoom`) before the door is shut behind it. */
const GOES = 1300, CHANGES = 900;
/** One pull, as the picture answers an arrow (lived-scene.ts): most of the way at once, then it drags to a stop. */
const PULL = 'cubic-bezier(.2, .7, .3, 1)';
/** What hides the stove once it is out: the jamb, then the boots that stand before it. At first the lance still lies across the jamb. */
const behind = (jamb: number) => `polygon(0 0, ${jamb}% 0, ${jamb}% 82.8%, 89.8% 84.3%, 89.8% 100%, 0 100%)`;

/** The lane behind the door, the stove alone, the empty kitchen where the stove stood, and that kitchen's door. */
interface Ready { readonly porch: HTMLImageElement; readonly rig: HTMLImageElement; readonly place: HTMLCanvasElement; readonly shut: HTMLCanvasElement }
let ready: Ready | 'asked' | undefined;

/** Have it all ready before the stove is asked to go: nothing is left to fetch, or to melt together, under the gesture itself. */
export function prepareStoveOut(): void {
  if (ready) return;
  ready = 'asked';
  const fetched = async (url: string, className: string, at: Box) => {
    const image = laid(el('img', { class: className }), at);
    image.src = url;
    image.alt = '';
    await image.decode();
    return image;
  };
  Promise.all([fetched(emptyUrl, '', [0, 0, ...ROOM]), fetched(porchUrl, 'stove-out-porch', DOOR), fetched(rigUrl, '', RIG)]).then(
    ([empty, porch, rig]) => { ready = { porch, rig, place: placeOf(rig, empty), shut: doorOf(empty) }; },
    // Asked for again the next time the kitchen is shown. Until then the room changes as after any other gesture.
    () => { ready = undefined; });
}

function laid<T extends HTMLElement>(node: T, [x, y, width, height]: Box): T {
  Object.assign(node.style, { left: x / ROOM[0] * 100 + '%', top: y / ROOM[1] * 100 + '%', width: width / ROOM[0] * 100 + '%', height: height / ROOM[1] * 100 + '%' });
  return node;
}

function sheet(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = el('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

/** The door as it is on a painting of the room, short of its dark first rows. The pane that goes on above it is the one below, mirrored. */
function doorOf(painting: CanvasImageSource): HTMLCanvasElement {
  const [x, y, width, height] = DOOR, added = ABOVE + 2;
  const [door, ink] = sheet(width, ABOVE + height);
  ink?.drawImage(painting, x, y, width, height, 0, ABOVE, width, height);
  ink?.scale(1, -1);
  ink?.drawImage(painting, x, 30, width, added, 0, -added, width, added);
  return door;
}

/** What the empty kitchen shows where the stove stood, fading out a little past its outline. */
function placeOf(rig: HTMLImageElement, empty: HTMLImageElement): HTMLCanvasElement {
  const [x, y, width, height] = PLACE;
  const [place, ink] = sheet(width, height);
  if (!ink) return place;
  for (const soft of ['blur(7px)', 'blur(7px)', 'blur(3px)', 'none', 'none']) {
    ink.filter = soft;
    ink.drawImage(rig, MELTS, MELTS);
  }
  ink.globalCompositeOperation = 'source-in';
  ink.drawImage(empty, -x, -y);
  return place;
}

/**
 * The stove leaves the kitchen the way it is pushed. While the empty room comes in over the one he `left`, the door
 * opens on the lane, the stove goes out through it in the two pulls the gesture has just asked for, across the sill
 * then behind the jamb, and the door falls shut. It holds nothing back: the room answers all along. When its pictures
 * have not come yet, or nothing is to move (no `left`), the room changes as it does after any other gesture.
 */
export function stoveGoesOut(room: PaintedRoom, left?: LeftRoom | null): void {
  if (!left || !ready || ready === 'asked') return;
  const { porch, rig, place, shut } = ready;
  // No stove fades where it stood: only the one that goes out is left.
  left.still.getContext('2d')?.drawImage(place, PLACE[0], PLACE[1]);
  const timing = { duration: GOES, fill: 'both' } as const;
  const leaf = laid(el('div', { class: 'stove-out-leaf' }, [doorOf(left.still), shut]), [DOOR[0], DOOR[1] - ABOVE, DOOR[2], DOOR[3] + ABOVE]);
  const pulled = el('div', { class: 'stove-out-pulled' }, [rig]);
  const way = el('div', { class: 'stove-out-way' }, [pulled]);
  const scene = el('div', { class: 'stove-out' }, [porch, leaf, way]);
  scene.setAttribute('aria-hidden', 'true');
  room.image.after(scene);
  // As far from the eye as the room is wide: how it was painted.
  scene.style.perspective = room.board.clientWidth + 'px';
  // The door is painted again with the rest of the room, at the same pace, while it is open.
  shut.animate({ opacity: [0, 1] }, { ...timing, duration: CHANGES, easing: 'ease-in-out' });
  way.animate([{ clipPath: behind(92.2) }, { clipPath: behind(91), offset: .14 }, { clipPath: behind(91) }], timing);
  pulled.animate([
    { transform: 'none', offset: 0 },
    { transform: 'none', offset: .08, easing: PULL },
    { transform: 'scale(.845)', offset: .39 },
    { transform: 'scale(.845)', offset: .42, easing: 'cubic-bezier(.35, .3, .6, 1)' },
    { transform: 'translateX(22.5%) scale(.845)', offset: .86 },
    { transform: 'translateX(22.5%) scale(.845)', offset: 1 },
  ], timing);
  const swings = leaf.animate([
    { transform: 'rotateY(0deg)', offset: 0, easing: PULL },
    { transform: 'rotateY(80deg)', offset: .3 },
    { transform: 'rotateY(80deg)', offset: .74, easing: 'cubic-bezier(.5, 0, .9, .6)' },
    { transform: 'rotateY(0deg)', offset: 1 },
  ], timing);
  swings.onfinish = swings.oncancel = () => scene.remove();
}
