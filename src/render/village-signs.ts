// What the week changes on the village map. Each piece is painted on the map's own painting, then lifted off it
// (tools/village-signs.py): laid back where it was, it has the ink, the grain and the light of what is round it.

import { pictureFor, warmPictures } from '../engine/assets';
import PIECES from './village-signs.json';
import sheetUrl from './village-signs.webp';

type Brush = CanvasRenderingContext2D;
export type Sign = keyof typeof PIECES;
/** The size the map ships at. Every position is in its pixels. */
export const MAP_SIZE = { w: 1280, h: 853 } as const;
/** Pixels of the sheet to one of the map, for the pieces that are turned as they are laid. */
const FINER = 2;

export const warmSigns = (): Promise<void> => warmPictures([sheetUrl]);

/**
 * The sheet, once it can be drawn from. Until then nothing is. Its width is known before its pixels are there, and what
 * was drawn from it then would be kept empty (village-week.ts).
 */
export function signSheet(): HTMLImageElement | null {
  const sheet = pictureFor(sheetUrl);
  return sheet.complete && sheet.naturalWidth ? sheet : null;
}

/** A piece where it was painted, or `dx`, `dy` further. Its foot stays put while its head rises by `breath`. */
export function laySign(c: Brush, sign: Sign, dx = 0, dy = 0, breath = 0): void {
  const sheet = signSheet();
  if (!sheet) return;
  const { x, y, w, h, left, top } = PIECES[sign];
  c.drawImage(sheet, x, y, w, h, left + dx, top + dy - breath, w, h + breath);
}

/** A piece round the origin of the canvas, at the slant the canvas has. */
export function turnSign(c: Brush, sign: Sign): void {
  const sheet = signSheet();
  if (!sheet) return;
  const { x, y, w, h } = PIECES[sign];
  c.drawImage(sheet, x, y, w, h, -w / 2 / FINER, -h / 2 / FINER, w / FINER, h / FINER);
}
