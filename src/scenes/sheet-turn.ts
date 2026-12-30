// A sheet told anew: the same paper, other words (the escape, a stop on the road). It used to be replaced in one frame,
// and as it hangs by its middle every one of its lines jumped. It stays now, grows or shrinks to its new words, and the
// lines that have changed come in. Only for something that is told: a panel one compares things on, such as the map's,
// answers better at once.

import { calmMotion } from '../engine/motion';

export const SETTLES: KeyframeAnimationOptions = { duration: 200, easing: 'cubic-bezier(.16, 1, .3, 1)' };
const TURNING = 'sheet-turning';
const SAID: KeyframeAnimationOptions = { duration: 200, easing: 'ease-out' };
/** Lines come in from a whisper rather than from nothing: the sheet would blink empty. */
const FAINT = 0.3;

/** A sheet about to be replaced, read while it is still on screen. */
export interface ToldSheet {
  readonly height: number;
  readonly said: ReadonlySet<string>;
}

type Lines = (sheet: HTMLElement) => Iterable<Element>;
const ownLines: Lines = sheet => sheet.children;
const wordsOf = (line: Element): string => `${line.className}|${line.textContent ?? ''}`;

/** Null when it is not on screen, or when nothing is to move. */
export function toldSheet(sheet: HTMLElement, lines: Lines = ownLines): ToldSheet | null {
  if (calmMotion() || !sheet.offsetHeight) return null;
  return { height: sheet.offsetHeight, said: new Set([...lines(sheet)].map(wordsOf)) };
}

/** Called once the new sheet has taken the place of the one that was read. */
export function turnSheet(before: ToldSheet, sheet: HTMLElement, lines: Lines = ownLines): void {
  // Turned again before it was done: it goes on from where it is, to the height of its new words.
  for (const turning of sheet.getAnimations()) if (turning.id === TURNING) turning.cancel();
  const height = sheet.offsetHeight;
  if (!height) return;
  if (height !== before.height) {
    // Cut to its paper meanwhile: a scroll bar would come and go.
    sheet.animate([{ height: `${before.height}px`, overflow: 'hidden' }, { height: `${height}px`, overflow: 'hidden' }], { ...SETTLES, id: TURNING });
  }
  for (const line of lines(sheet)) {
    if (!before.said.has(wordsOf(line))) line.animate([{ opacity: FAINT }, { opacity: 1 }], SAID);
  }
}
