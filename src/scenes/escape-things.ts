// What can be looked at or worked at a stop of the convoy (escape.ts), on its painting. Nothing is laid or written there:
// a thing has its outline, as it is painted. What it is and what it costs is told on its line of the sheet, among the
// other decisions; the two light up together and are pressed alike, as in the places that are searched (place-things.ts).

import { STAGE_W } from '../engine/app';
import { onPointed, pointedAt, reached } from '../engine/pointing';
import { svg } from '../engine/svg';
import { NEARLY, outlinePath, REACH, type PlaceOutline } from './place-things';
import './escape-things.css';

/**
 * Traced in stage pixels, on the paintings as a wide window shows them. A narrower one slides the painting, and the
 * outlines with it (`--slide`, beside each position in escape.css).
 */
const PAINTED = {
  // The sign at the fork, down to where its post goes into the leaves.
  inspect: [[[316,232],[322,231],[500,259],[501,250],[507,247],[563,303],[564,310],[497,356],[491,351],[491,341],[425,333],[423,341],[389,681],
    [366,681],[397,341],[397,328],[314,317],[307,310],[307,297],[313,238]]],
  // Behind the window of the station, the till on its drawer.
  receipt: [[[170,458],[188,458],[210,460],[212,464],[209,470],[213,473],[212,485],[236,486],[235,489],[232,501],[174,501],[173,486],[163,484],[163,473],
    [166,470],[171,470],[169,462]]],
  // The pump, with the hose that hangs from it.
  pump: [[[517,386],[520,380],[527,375],[550,372],[580,371],[600,373],[610,378],[615,386],[616,421],[620,426],[624,455],[623,473],[620,503],[616,511],
    [617,580],[620,587],[614,590],[543,590],[514,588],[517,577],[517,554],[509,567],[499,576],[491,578],[484,573],[481,564],[484,552],[493,529],[499,501],
    [502,458],[504,444],[507,432],[502,430],[511,422],[517,416]]],
  // What the man of the Committee holds.
  ledger: [[[544,252],[554,253],[558,248],[563,246],[568,249],[572,253],[584,252],[588,297],[550,296]]],
  // Both tracks, from below the picture to where they are too far to tell.
  tracks: [[[262,348],[276,348],[277,400],[278,450],[281,570],[284,650],[287,734],[167,734],[179,670],[195,620],[210,570],[227,500],[240,440],[252,400]],
    [[302,348],[313,348],[340,390],[380,440],[420,490],[465,545],[510,600],[555,655],[613,734],[485,734],[460,670],[430,610],[400,555],[372,495],[340,435],
      [320,395]]],
} as const satisfies Record<string, readonly PlaceOutline[]>;

export type Painted = keyof typeof PAINTED;

/** Lays the outlines of a stop on its page, each with its line of the sheet. */
export function layThings(page: HTMLElement, sheet: HTMLElement, lines: ReadonlyMap<Painted, HTMLButtonElement>): void {
  if (!lines.size) return;
  const layer = svg('svg', { class: 'place-shapes escape-things', 'aria-hidden': 'true' });
  const things = [...lines].map(([key, line]) => {
    const d = PAINTED[key].map(outlinePath).join('');
    const shape = svg('path', { class: 'place-shape', d });
    // A finger's width about the outline: the till is no larger than a thumb.
    const hand = svg('path', { class: 'escape-hand', 'data-thing': key, d });
    const light = (): void => {
      const pointed = pointedAt(hand);
      hand.classList.toggle('is-idle', line.disabled);
      line.classList.toggle('is-pointed', pointed && !line.disabled);
      shape.classList.toggle('is-on', !line.disabled && (pointed || pointedAt(line)));
      shape.classList.toggle('is-focus', !line.disabled && reached(line));
    };
    for (const node of [hand, line]) onPointed(node, light);
    hand.addEventListener('click', () => line.click());
    light();
    layer.append(shape, hand);
    return { shape, hand, light };
  });
  // The pump answers to its valve and its gauge as well: what they leave to be done is read again after any of them.
  page.addEventListener('click', () => { for (const { light } of things) light(); });
  page.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const scale = layer.getBoundingClientRect().width / STAGE_W || 1;
    const over = sheet.contains(event.target as Node);
    for (const { shape, hand } of things) {
      const box = hand.getBoundingClientRect();
      const away = Math.hypot(Math.max(box.left - event.clientX, 0, event.clientX - box.right), Math.max(box.top - event.clientY, 0, event.clientY - box.bottom)) / scale;
      const heat = over || hand.classList.contains('is-idle') ? 0 : NEARLY * Math.max(0, 1 - away / REACH);
      shape.style.setProperty('--heat', heat.toFixed(2));
    }
  });
  page.addEventListener('pointerleave', () => { for (const { shape } of things) shape.style.removeProperty('--heat'); });
  page.prepend(layer);
}
