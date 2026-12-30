import { TAPE_NIGHT } from '../core/tape';
import type { LocationId } from '../core/types';
import { pictureFor, warmPictures } from '../engine/assets';
import { smoothstep } from '../render/noise';
import boardsUrl from '../assets/searched-boards.webp';
import cageUrl from '../assets/searched-cage.webp';
import deskUrl from '../assets/searched-desk.webp';
import drawerUrl from '../assets/searched-drawer.webp';
import papersUrl from '../assets/searched-papers.webp';
import parcelUrl from '../assets/searched-parcel.webp';
import sideboardUrl from '../assets/searched-sideboard.webp';
import timberUrl from '../assets/searched-timber.webp';
import toolchestUrl from '../assets/searched-toolchest.webp';

type Brush = CanvasRenderingContext2D;

// What a search leaves behind where a whole thing is gone, or stands open: painted out of the plates themselves by
// tools/searched-*.py. Coordinates are on the full 1280 × 853 plates, before the stage crop.
interface Trace {
  readonly key: string;
  readonly url: string;
  readonly x: number;
  readonly y: number;
}
/** A pile, or a cage, seen without what was taken from it. */
const PILES: Partial<Record<LocationId, Trace>> = {
  hardware: { key: 'timber', url: timberUrl, x: 434, y: 106 },
  townhall: { key: 'boards', url: boardsUrl, x: 156, y: 268 },
  // Its padlock hangs open as well.
  post: { key: 'cage', url: cageUrl, x: 948, y: 148 },
};
/** A drawer pulled out. `shut`: how far it is from there while it is closed. `room`: all but what the front of its cabinet hides. */
interface Drawer extends Trace {
  readonly shut: readonly [number, number];
  readonly room: string;
}
/** The carton of the postal cart, whose lid opens where it stands. */
type Carton = Trace & { readonly shut?: undefined };
const PARCEL: Carton = { key: 'parcels', url: parcelUrl, x: 346, y: 298 };
const OPENED: Partial<Record<LocationId, Drawer | Carton>> = {
  shed: { key: 'drawers', url: drawerUrl, x: 764, y: 296, shut: [22.5, -14.2], room: 'M700 280L834.5 308V337.2L900 350.6V420H700Z' },
  garage: { key: 'toolchest', url: toolchestUrl, x: 968, y: 340, shut: [24.2, -12.5], room: 'M940 327.6L1083.2 377.3V396.6L1120 409.6V470H940Z' },
  police: { key: 'desk', url: deskUrl, x: 364, y: 336, shut: [-24.2, -10.8], room: 'M480 313.6L368.5 358.7V385.8L330 402.8V460H480Z' },
  townhall: { key: 'sideboard', url: sideboardUrl, x: 742, y: 266, shut: [24.2, -13.3], room: 'M720 257.4L869.4 299.3V316.9L920 327.3V380H720Z' },
  post: PARCEL,
};

/** The torn paper of one spot in each place, off what was kept there: where its cell of the strip goes on the plate. */
const PAPERS: Record<LocationId, { readonly key: string; readonly cell: number; readonly x: number; readonly y: number }> = {
  shed: { key: 'bench', cell: 0, x: 158, y: 437 },
  garage: { key: 'workbench', cell: 1, x: 208, y: 365 },
  hardware: { key: 'counter', cell: 2, x: 527, y: 383 },
  grocery: { key: 'batteries', cell: 3, x: 272, y: 418 },
  post: { key: 'parcels', cell: 4, x: 302, y: 346 },
  police: { key: 'radios', cell: 5, x: 126, y: 498 },
  townhall: { key: 'leaflets', cell: 6, x: 929, y: 620 },
};
const PAPER_W = 72, PAPER_H = 44;

/** To wait for before the place shows: what its searches left is painted there once, not again at every frame. */
export const warmSearched = (id: LocationId): Promise<void> =>
  warmPictures([papersUrl, ...[PILES[id], OPENED[id]].flatMap(trace => trace ? [trace.url] : [])]);

/** Lays the gap over the pile. False where the spot is not a pile. */
export function drawPile(c: Brush, id: LocationId, key: string, top: number): boolean {
  const pile = PILES[id];
  if (pile?.key !== key) return false;
  const art = pictureFor(pile.url);
  if (art.naturalWidth) c.drawImage(art, pile.x, pile.y + top);
  return true;
}

/** The drawer or the carton found in that spot, as far open as `amount` says, from 0 to 1. */
export function drawOpened(c: Brush, id: LocationId, key: string, day: number, top: number, amount: number): void {
  const trace = OPENED[id];
  if (trace?.key !== key || amount <= 0) return;
  // The slip and the sleeve of that day lie on the lid of this carton: it is down under them.
  if (trace === PARCEL && day === TAPE_NIGHT) return;
  const art = pictureFor(trace.url);
  if (!art.naturalWidth) return;
  c.save();
  c.translate(0, top);
  c.globalAlpha *= smoothstep(0, .25, amount);
  if (trace.shut) slide(c, art, trace, 1 - amount);
  else unfold(c, art, amount);
  c.restore();
}

function slide(c: Brush, art: HTMLImageElement, { x, y, shut, room }: Drawer, left: number): void {
  // What has not come out yet stays behind the front of the cabinet. The shadow falls on what is below.
  c.clip(new Path2D(room));
  c.drawImage(art, x + shut[0] * left, y + shut[1] * left);
}

/** Each flap of the lid: the end of its crease on the left, the crease, then the way to the tape that held it, how far it turns, where its picture is. */
const FLAPS = [
  { x: 396.4, y: 302.1, crease: [50.5, 16.7], across: [-22.7, 5.8], turn: .78, from: 136 },
  { x: 351.1, y: 313.6, crease: [52.1, 18.1], across: [22.7, -5.8], turn: 1.25, from: 72 },
] as const;
/** The flaps swing up from the tape, then fall outwards. The one at the back goes first: the other passes in front of it. */
function unfold(c: Brush, art: HTMLImageElement, amount: number): void {
  c.drawImage(art, 0, 0, 108, 72, PARCEL.x, PARCEL.y, 108, 72);
  for (const { x, y, crease, across, turn, from } of FLAPS) {
    const angle = Math.PI * turn * amount;
    const lean = Math.cos(angle), rise = 28.5 * Math.sin(angle);
    c.save();
    // One flap is 104 × 60 pixels of the picture, with a clear margin of 2 all round.
    c.transform(crease[0] / 104, crease[1] / 104, across[0] * lean / 60, (across[1] * lean - rise) / 60, x, y);
    c.drawImage(art, 0, from, 108, 64, -2, -2, 108, 64);
    c.restore();
  }
}

/** The paper settles where it stays as `amount` goes from 0 to 1. */
export function drawPaper(c: Brush, id: LocationId, key: string, top: number, amount: number): void {
  const paper = PAPERS[id];
  if (paper.key !== key) return;
  const art = pictureFor(papersUrl);
  if (!art.naturalWidth) return;
  c.save();
  c.globalAlpha *= amount;
  // On whole pixels of the stage once at rest: the plate is cropped between two of them, and the ink is one wide.
  c.drawImage(art, PAPER_W * paper.cell, 0, PAPER_W, PAPER_H, paper.x, Math.round(paper.y + top) - 8 * (1 - amount), PAPER_W, PAPER_H);
  c.restore();
}
