import { el } from '../engine/dom';
import { closeWith } from '../engine/shade';
import paperBreadBag from '../assets/paper-bread-bag.webp';
import paperDeliverySlip from '../assets/paper-delivery-slip.webp';
import './lived-scene.css';
import './hand-paper.css';

/**
 * A paper held in the hand. The paper itself fills the screen over the scene it was found in: what is written on it
 * is on it, in the hand or the print that wrote it, and what Hugo makes of it is told at the foot of the screen,
 * like the story of a lived scene (scenes/lived-scene.ts). No heading, no card, no row of buttons: the way out is
 * at the top left, and a press beside the paper puts it back.
 *
 * A dialog with the class `paper-scene` is laid out for it: its way out (`.lived-leave`), a `.paper-stage` with
 * the paper, a `.paper-foot` with the story.
 */

/** Put the paper held in this dialog back down, the way it came up (hand-paper.css, `paper-comes`). */
export function putPaperDown(dialog: HTMLDialogElement, then?: () => void): void {
  closeWith(dialog, [{ opacity: 0, translate: '0 min(26px, 2.4dvh)' }], { seconds: .18, then });
}

/** How small and how large a paper may be drawn to be held whole. */
const PAPER_ZOOM = { min: .62, max: 1.9 };

/** Draw the paper as large as its stage has room for, whatever is written on it. */
export function fitPaper(stage: HTMLElement, paper: HTMLElement, minZoom = PAPER_ZOOM.min): void {
  paper.style.zoom = '1';
  const w = paper.offsetWidth, h = paper.offsetHeight;
  if (!w || !h || !stage.clientWidth || !stage.clientHeight) return;
  const width = stage.clientWidth * .94 / w;
  const height = stage.clientHeight * .95 / h;
  paper.style.zoom = String(Math.max(PAPER_ZOOM.min, Math.min(PAPER_ZOOM.max, width, Math.max(minZoom, height))));
}

/**
 * A line of the game that tells of a paper and quotes it: what is told goes to the foot of the screen, what is
 * quoted is written on the paper. « Au dos, d’une écriture ronde : “Monsieur, …” » gives the two.
 */
export function quoted(text: string): { told: string; written: string } {
  const found = /^(.*?)\s*[“«]\s*(.*?)\s*[”»]\s*$/s.exec(text);
  if (!found) return { told: '', written: text };
  return { told: found[1]!.replace(/\s*:$/, '.'), written: found[2]! };
}

/** The paintings the papers are written on (hand-paper.css reads them off the element). */
const paint = (node: HTMLElement, url: string): HTMLElement => {
  node.style.setProperty('--paper', `url("${url}")`);
  return node;
};

/**
 * Her note: a baker's bread bag opened out flat, kraft, folded in four, written on its back in a round hand. The
 * last sentence of what is written is how it is signed. Returns the paper and the line told under it.
 */
export function breadBagNote(text: string): HTMLElement[] {
  const { told, written } = quoted(text);
  const cut = written.lastIndexOf('. ', written.length - 3);
  const body = cut > 0 ? written.slice(0, cut + 1) : written;
  const signed = cut > 0 ? written.slice(cut + 2) : '';
  const paper = paint(el('div', { class: 'hand-paper paper-bag' }, [
    el('p', { class: 'paper-hand', text: body }),
    signed ? el('p', { class: 'paper-hand paper-signed', text: signed }) : null,
  ]), paperBreadBag);
  return told ? [paper, el('p', { class: 'held-told', text: told })] : [paper];
}

/** The Post's slip, rained on: a face of it, to be filled by whoever holds it (scenes/day.ts). */
export function slipPaper(back: boolean, children: (Node | null)[]): HTMLElement {
  return paint(el('div', { class: 'hand-paper paper-slip' + (back ? ' paper-slip-back' : '') }, children), paperDeliverySlip);
}
