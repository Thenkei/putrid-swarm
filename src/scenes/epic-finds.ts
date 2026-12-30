import { snackOpen } from '../core/stove';
import { snackCounter } from './snack-counter';
import { notebookButton } from './field-notebook';
import type { GameState } from '../core/types';
import { epicFlag, GARDEN_NIGHT, markEpic, MOON_NIGHT } from '../core/epics';
import type { App } from '../engine/app';
import { pictureFor, warmPictures } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import { calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';
import { livedScene } from './lived-scene';
import { paintedRoom, type Outline, type PaintedRoom } from './painted-room';
import './epic-finds.css';

import { needsBothPapers, papers, story, seenFind, type Find } from './find-notes';
import trailUrl from '../assets/shed-muddy-trail.webp';
import snackUrl from '../assets/find-snack.webp';
import tillUrl from '../assets/find-till.webp';
import billUrl from '../assets/find-till-bill.webp';
import printUrl from '../assets/find-till-print.webp';
import trolleyUrl from '../assets/find-trolley.webp';
import slipUrl from '../assets/find-trolley-slip.webp';
import sleeveUrl from '../assets/find-trolley-sleeve.webp';
// Centre of each inspection and local outline of the artwork below. A placement moves
// the papers, hover contour, inspection crop and pick-up animation together.
const positions = { menu: [334, 356], vhs: [399, 250], trail: [555, 523], photo: [398, 327] } as const;
type Paper = Exclude<Find, 'trail'>;
// Project flat paper onto the checkout or parcel lid. The loose leaf sits slightly askew.
const checkout = [.97, -.3, .46, .42] as const;
const surface: Record<Paper, readonly [number, number, number, number]> = {
  menu: checkout, photo: checkout, vhs: [.91, -.24, .54, .35],
};
/** How long the chalk takes to go round the print: only the shed's floor is seen in the room drawn again. */
const CHALK_SECONDS = .5;
const PAPER_W = 29;
const PAPER_H = 34;
const MENU_STUB = .11;
const TILT = .1;

function paperOutline(kind: Paper) {
  const [x, y] = positions[kind];
  const [a, b, c, d] = surface[kind];
  const project = (u: number, v: number) => [x + a * u + c * v, y + b * u + d * v] as const;
  const loose = (u: number, v: number) => project(u * Math.cos(TILT) - v * Math.sin(TILT), u * Math.sin(TILT) + v * Math.cos(TILT));
  const right = -6 + PAPER_W, bottom = -17 + PAPER_H;
  const sheet = [loose(-6, -17), loose(right, -17), loose(right, bottom), loose(-6, bottom)];
  return needsBothPapers(kind) ? sheet : [project(-27, -16), ...sheet, project(-27, 17)];
}

export const FIND_OUTLINES = {
  menu: paperOutline('menu'),
  vhs: paperOutline('vhs'),
  trail: [[544, 539], [557.5, 529], [620, 485.5], [642.5, 478], [657.5, 489], [642.5, 505.5], [580, 553], [555, 554]],
  photo: paperOutline('photo'),
} as const;

export function findsAt(s: GameState): Find[] {
  if (s.where === 'grocery' && snackOpen(s.day)) return s.day === GARDEN_NIGHT ? ['photo', 'menu'] : ['menu'];
  if (s.where === 'post' && s.day === 4) return ['vhs'];
  if (s.where === 'shed' && s.day === MOON_NIGHT) return ['trail'];
  return [];
}

/** What a close view changes in the room it draws again: how far the chalk has gone round the print, from 0 to 1. */
export interface FindView { readonly kind: Find; readonly chalked: number }

// Painted in stage coordinates after the shop foreground and before the dusk wash.
// The inspection uses the same rendered frame, including dust, occlusion and shadows.
export function drawEpicFind(c: CanvasRenderingContext2D, state: GameState, kind: Find, view?: FindView) {
  const [x, y] = positions[kind];
  const kept = epicFlag(state, kind);
  c.save();
  c.translate(x, y);
  if (kind === 'trail') {
    const ground = pictureFor(trailUrl);
    if (ground.naturalWidth) c.drawImage(ground, -117, -58.5, 234, 117);
    const traced = smoothstep(0, .86, view?.chalked ?? 1);
    if (kept && traced > 0) {
      c.beginPath();
      c.ellipse(41, 4, 10, 6, -.5, .4, .4 + 3.7 * traced);
      c.strokeStyle = '#ddd1b3cf';
      c.lineWidth = .95;
      c.setLineDash([3.3, .48, 1.3, .32]);
      c.stroke();
    }
  } else {
    c.transform(...surface[kind], 0, 0);
    const [under, loose] = papers[kind].map(pictureFor);
    // Canvas shadow distances are device pixels even inside the enlarged inspection.
    const { a, b } = c.getTransform();
    const scale = Math.hypot(a, b);
    c.shadowColor = '#29120bc4';
    c.shadowBlur = 1.35 * scale;
    c.shadowOffsetX = -.65 * scale;
    c.shadowOffsetY = 1.15 * scale;
    // The snack's first paper is pinned to its wall, which the shop seen from above does not show: only the menu lies here.
    if (!needsBothPapers(kind) && under?.naturalWidth) c.drawImage(under, -27, -16, 34, 33);
    if (loose?.naturalWidth) {
      c.save();
      c.rotate(TILT);
      if (kept) {
        if (kind === 'menu') c.drawImage(loose, 0, 0, loose.naturalWidth, loose.naturalHeight * MENU_STUB, -6, -17, PAPER_W, PAPER_H * MENU_STUB);
      } else c.drawImage(loose, -6, -17, PAPER_W, PAPER_H);
      c.restore();
    }
  }
  c.restore();
}

const snackAlt = () => L('Le coin snack : une friteuse, des cornets roulés dans de vieux magazines, une enseigne.', 'The snack corner: a fryer, cones rolled out of old magazines, a sign.');

/**
 * The places looked at in a painting of their own: the picture, its two papers laid over it where they belong, in the
 * order they are read, and which of them leave when they are taken.
 */
const PAINTED = {
  // The page on the wall, the menu on the counter. They leave together: a drawing pin stays on the wall, a grease ring on the counter.
  menu: { art: snackUrl, lying: [[papers.menu[0], 'snack-page'], [papers.menu[1], 'snack-menu']], leaving: [1, 2] },
  // The bill and the print, their far edge under the till, each cut to its place on the picture (tools/find-till.py). The bill stays.
  photo: { art: tillUrl, lying: [[billUrl, 'till-paper'], [printUrl, 'till-paper']], leaving: [2] },
  // The slip and the sleeve on the lid of the largest parcel (tools/find-trolley.py). The slip stays under its string,
  // whole to be seen once the sleeve that lay on it is gone.
  vhs: { art: trolleyUrl, lying: [[slipUrl, 'trolley-paper'], [sleeveUrl, 'trolley-paper']], leaving: [2], bared: { index: 0, shape: [
    [28.1, 58.4], [29.1, 57], [29.9, 57.2], [42.6, 47.3], [43.6, 47.7], [51.6, 57.2], [50.6, 58.6], [38.1, 68.9], [37.7, 69.8], [36.9, 70], [33.4, 65.8], [33, 66.4], [32, 63.4],
  ] } },
} as const;

function paintedScene(kind: keyof typeof PAINTED) {
  const { art, lying, leaving } = PAINTED[kind], bared = kind === 'vhs' ? PAINTED.vhs.bared : undefined;
  const sheets = lying.map(([url, name]) => {
    const sheet = el('img', { class: name });
    sheet.src = url;
    sheet.alt = '';
    return sheet;
  });
  return {
    art, sheets,
    /** What Hugo takes leaves its place, there and then or before he came back to it. */
    taken(room: PaintedRoom, moving: boolean) {
      for (const side of leaving) {
        sheets[side - 1]!.classList.toggle('is-leaving', moving);
        sheets[side - 1]!.classList.add('is-gone');
        room.taken(side - 1, bared);
      }
    },
    /** The paper Hugo has in his hands is not where it was: 1 the first, 2 the second, 0 neither. */
    held(side: number) {
      sheets.forEach((sheet, i) => sheet.classList.toggle('is-held', side === i + 1));
    },
  };
}

function evidenceInsert(kind: Find) {
  const paper = el('img', { class: 'find-insert' });
  paper.alt = '';
  paper.hidden = true;
  if (kind !== 'trail') paper.src = papers[kind][1];
  return paper;
}

/** A picture with nothing painted on it: the room is drawn over it, in its own coordinates. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
/**
 * Where the two things of a find are on its picture (percent), and the side of it the paper read is held up on.
 * `shape` is the outline of the thing as it is shown there, corner after corner, in percent of the picture: at the
 * snack the two papers as epic-finds.css lays them on the painting, at the till what shows of them, on the trolley
 * the slip as far as the sleeve that lies on it, in the shed the grooves and the small paw of the ground that is
 * drawn over the whole picture.
 */
const THINGS: Readonly<Record<Find, readonly [Thing, Thing]>> = {
  menu: [
    { x: 50.7, y: 43.3, closeup: { y: 40, scale: 1.3 }, held: 'left', shape: [[44.1, 25.2], [44.6, 24.3], [57, 23.8], [57.5, 24.8], [57.9, 61.8], [57.5, 62.9], [44.9, 63.2], [44.4, 62.3]] },
    { x: 76, y: 84.3, closeup: { y: 84.3, scale: 1.5 }, held: 'left', shape: [[70.7, 81.7], [78.6, 80], [79.3, 80.5], [82.9, 90.6], [82.8, 91.4], [73, 94.4], [72.2, 93.9], [71.5, 87.6]] },
  ],
  vhs: [
    { x: 38.3, y: 60, held: 'right', shape: [[28.1, 58.4], [29.2, 57], [30, 57.1], [38.2, 50.8], [49.7, 59.5], [38.2, 69.1], [37.8, 70], [36.6, 70.2], [33.2, 66.4], [32, 63.6]] },
    { x: 47.5, y: 46.5, held: 'right', shape: [[31.7, 45.5], [43.4, 32.8], [63.1, 46], [52, 61.1]] },
  ],
  trail: [
    { x: 28, y: 45, held: 'right', shape: [[13.5, 49.3], [20.3, 42.8], [26.7, 36.2], [31.3, 32.3], [39.3, 25.3], [46.3, 20.2], [44.8, 31.4], [39.3, 35.8], [30, 44.5], [20.3, 55.2], [12, 63.2]] },
    { x: 67.5, y: 53, held: 'right', shape: [[66.6, 45.9], [68.5, 45.6], [69.1, 48.5], [70.2, 49.2], [70.7, 53.5], [69.4, 57], [67, 58.4], [64.6, 57.3], [63.9, 52.5], [64.3, 49.2], [65.8, 48.6]] },
  ],
  photo: [
    { x: 27.5, y: 77, held: 'right', shape: [[17, 76.4], [20.4, 71.9], [22.6, 73], [29.1, 69.4], [37, 71.6], [38.3, 73.8], [36.4, 76.1], [36.3, 77.8], [33.2, 80.8], [32.7, 82.3], [31.9, 82.9], [17.3, 77.1]] },
    { x: 47.5, y: 63, held: 'right', shape: [[38.3, 63.8], [44.5, 60.6], [44.8, 57.2], [47.2, 56.6], [56.7, 64.4], [44.1, 69.3]] },
  ],
};
interface Thing { x: number; y: number; closeup?: { y: number; scale: number }; held: 'left' | 'right'; shape: Outline }
/** How far the picture is brought up when Hugo leans over a thing that does not say it itself. */
const LEAN = 1.3;

export function epicFind(app: App, kind: Find, inspectOnly: boolean, renderRoom: (ctx: CanvasRenderingContext2D, view: FindView) => void) {
  const [x, y] = positions[kind], words = story(kind);
  let activeDialog: HTMLDialogElement | null = null;
  let advance: ((dt: number) => void) | undefined;
  const spot = el('button', { class: 'epic-find', style: { left: x + 'px', top: y + 'px' }, onClick: () => inspect(kind) });
  spot.dataset.find = kind;
  spot.setAttribute('aria-label', words.title);
  spot.setAttribute('aria-haspopup', 'dialog');
  // Its painting is on its way as soon as the room is seen, and there when he leans over it.
  if (kind !== 'trail') for (const url of [PAINTED[kind].art, ...PAINTED[kind].lying.map(([sheet]) => sheet)]) pictureFor(url);
  function inspect(kind: Find) {
    // A small screen opens the same discovery from a line beneath the painting.
    const from = document.activeElement;
    const origin = from instanceof HTMLButtonElement && from.classList.contains('place-list-item')
      && from.dataset.line === spot.dataset.line ? from : spot;
    // The snack is looked at from its counter, the till from its foot and the parcels over their lids, each in its own painting.
    const painted = kind === 'trail' ? null : paintedScene(kind);
    let chalkAge = CHALK_SECONDS;
    const frame = el('canvas', { class: 'room-overlay' });
    frame.width = 1280;
    frame.height = 640;
    frame.setAttribute('aria-hidden', 'true');
    // The shed's floor is the room, drawn again at inspection resolution with its dusk grade.
    const paint = () => {
      const ctx = painted ? null : frame.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(frame.width / 234, frame.height / 117);
      ctx.translate(117 - x, 58.5 - y);
      renderRoom(ctx, { kind, chalked: chalkAge / CHALK_SECONDS });
      ctx.restore();
    };
    const both = needsBothPapers(kind);
    const paper = evidenceInsert(kind);
    /** The thing Hugo is leaning over, and whether he has just pocketed what there was to take. */
    let held: number | null = null;
    let taken = false;
    // The place is lived in (scenes/lived-scene.ts): its picture is the screen, what Hugo reads
    // is told under it, the paper he reads is held up beside it, and taking it is offered on the thing itself.
    let pending = 0;
    const scene = livedScene({
      name: 'find-dialog', title: words.title, leave: L('Reprendre la fouille', 'Keep searching'), heading: [notebookButton(app, kind, () => window.clearTimeout(pending))],
      // Escape steps back from a thing before it leaves the place.
      onEscape: () => { if (held === null) return false; room.back.click(); return true; },
    });
    const { dialog, said, choices } = scene;
    // Its name is its words: the arrow drawn before them is not read out.
    scene.leave.setAttribute('aria-label', scene.leave.textContent ?? '');
    const quote = (id: 'vo_stove_napalm' | 'vo_stove_idea' | 'vo_lamp_print' | 'vo_tape_sleeve' | 'vo_tape_tonight' | null) => {
      said.textContent = id ? L('« ', '“') + S().voice[id] + L(' »', '”') : '';
      said.hidden = !id;
    };
    /** Lift the selected paper from the counter or the parcel. The trail has no paper. */
    const showPaper = (side: number) => {
      const shown = kind !== 'trail' && side !== 0;
      const other = shown && papers[kind as Exclude<Find, 'trail'>][side - 1]!;
      if (other && paper.getAttribute('src') !== other) {
        paper.src = other;
        // One paper for the other: this one is raised as the first was, not changed for it in the hand.
        for (const raised of paper.getAnimations()) if (raised instanceof CSSAnimation) { raised.cancel(); raised.play(); }
      }
      paper.hidden = !shown;
      painted?.held(side);
    };
    const readBoth = () => (seenFind(app.state!, kind) & 3) === 3;
    const detail = el('button', {
      class: 'btn btn-primary', text: words.act, onClick: () => {
        if (epicFlag(app.state!, kind)) return;
        app.state = markEpic(app.state!, kind);
        app.save();
        audio.play(kind === 'trail' ? 'click' : 'letter_fold', .42);
        chalkAge = calmMotion() ? CHALK_SECONDS : 0;
        painted?.taken(room, !calmMotion());
        // He steps back with it in his pocket: the place is seen as he leaves it.
        taken = true;
        room.back.click();
        // The sleeve in his pocket, he says what the film is for and when: tonight, in the quiet before they come.
        if (kind === 'vhs') say('vo_tape_tonight', { interrupt: true, subtitle: false });
        scene.leave.focus({ preventScroll: true });
      }
    });
    const examined = 'examined.' + kind;
    const choose = (right: boolean) => {
      const kept = epicFlag(app.state!, kind);
      const side = right ? 2 : 1;
      showPaper(side);
      const before = seenFind(app.state!, kind);
      if (epicFlag(app.state!, examined) !== side) {
        app.state = markEpic(markEpic(app.state!, 'notes.' + kind, before | side), examined, side);
        app.save();
      }
      scene.narrate(right ? words.clue + (kept ? ' ' + words.result : '') : words.other);
      quote(null);
      if (both) {
        // He preaches over the page the first time he unfolds it, and has his idea once both papers are read.
        window.clearTimeout(pending);
        const completes = (before & 3) !== 3 && readBoth();
        const idea = () => {
          if (!dialog.open) return;
          quote('vo_stove_idea');
          say('vo_stove_idea', { interrupt: true, subtitle: false });
        };
        if (right) {
          quote(readBoth() ? 'vo_stove_idea' : null);
          if (completes) idea();
        } else {
          quote('vo_stove_napalm');
          const seconds = before & 1 ? 0 : say('vo_stove_napalm', { interrupt: true, subtitle: false });
          if (completes) pending = window.setTimeout(idea, (seconds + .5) * 1000);
        }
      }
      if (kind === 'photo') {
        // His own ashtray, taken from across the street: said the first time the print is read, written under it after.
        quote(right ? 'vo_lamp_print' : null);
        if (right && !(before & 2)) say('vo_lamp_print', { interrupt: true, subtitle: false });
      }
      if (kind === 'vhs') {
        // "Tape not returned": his defence of the film, said the first time the sleeve is read, written under it after.
        quote(right ? 'vo_tape_sleeve' : null);
        if (right && !(before & 2)) say('vo_tape_sleeve', { interrupt: true, subtitle: false });
      }
      // What there is to take is taken from the thing itself, once it has been read.
      choices.replaceChildren(...((both ? readBoth() : right) && !kept && !inspectOnly ? [detail] : []));
    };
    const things = THINGS[kind];
    const lean = (thing: Thing) => thing.closeup ?? { y: thing.y, scale: LEAN };
    const room = paintedRoom(painted?.art ?? BLANK, 2, both ? snackAlt() : words.opening,
      [{ ...things[0], closeup: lean(things[0]), label: words.first, read: words.other }, { ...things[1], closeup: lean(things[1]), label: words.second, read: words.clue }],
      index => {
        held = index;
        if (index === null) {
          window.clearTimeout(pending);
          showPaper(0);
          // Said as he pockets the sleeve, written under the place ever after.
          quote(kind === 'vhs' && epicFlag(app.state!, kind) ? 'vo_tape_tonight' : null);
          scene.release();
          scene.narrate(epicFlag(app.state!, kind) ? words.result + (taken ? ' ' + L('Noté dans le carnet.', 'Written in the notebook.') : '') : words.opening);
          counter?.(app.state!, null);
          return;
        }
        choose(index === 1);
        paper.dataset.held = things[index]!.held;
        const at = room.anchor(index);
        if (counter) paper.style.setProperty('--paper-x', at.x + '%');
        scene.hold(room.board, at);
        if (counter) counter(app.state!, index);
        else scene.lookAt(room.board, at.x);
      });
    const counter = kind === 'trail' ? null : snackCounter(scene, room, inspectOnly, kind);
    room.image.after(...(painted?.sheets ?? [frame]));
    if (epicFlag(app.state!, kind)) painted?.taken(room, false);
    paint();
    scene.frame.style.setProperty('--room-ratio', String(room.ratio));
    scene.frame.replaceChildren(room.host);
    // In front of a thing, the way out of the place is the way back to the whole of it.
    scene.leave.after(room.back);
    // Stepping back is a press anywhere on the picture that is not something to do.
    room.board.addEventListener('click', event => {
      if (held !== null && !(event.target as HTMLElement).closest('button')) room.back.click();
    });
    // At the counter, the till or the parcel trolley the paper is lifted from its place. Other finds
    // share the story area on portrait screens.
    const upright = window.matchMedia('(orientation:portrait)');
    const seat = () => { if (upright.matches && !counter) scene.story.prepend(paper); else room.board.append(paper); };
    upright.addEventListener('change', seat);
    seat();
    scene.narrate(epicFlag(app.state!, kind) ? words.result : words.opening);
    if (kind === 'vhs' && epicFlag(app.state!, kind)) quote('vo_tape_tonight');
    dialog.addEventListener('close', () => {
      window.clearTimeout(pending);
      if (counter) spot.dispatchEvent(new Event('change'));
      upright.removeEventListener('change', seat);
      if (activeDialog === dialog) {
        activeDialog = null;
        advance = undefined;
      }
      if (spot.isConnected && !activeDialog) {
        (origin.getClientRects().length ? origin : spot).focus({ preventScroll: true });
      }
    }, { once: true });
    activeDialog = dialog;
    advance = dt => {
      if (chalkAge >= CHALK_SECONDS) return;
      chalkAge = calmMotion() ? CHALK_SECONDS : Math.min(CHALK_SECONDS, chalkAge + dt);
      paint();
    };
    scene.open(app.ui);
    counter?.(app.state!, null);
    (room.board.querySelector<HTMLElement>('.room-point') ?? scene.leave).focus({ preventScroll: true });
    if (both) for (const id of ['vo_stove_napalm', 'vo_stove_idea']) void audio.prepareSample(id);
    if (kind === 'photo') void audio.prepareSample('vo_lamp_print');
    if (kind === 'vhs') { void audio.prepareSample('vo_tape_sleeve'); void audio.prepareSample('vo_tape_tonight'); }
    // A close-up can be opened before its heavy illustration finishes decoding.
    const art = kind === 'trail' ? [trailUrl] : papers[kind];
    void warmPictures(art).then(() => {
      if (dialog.open && dialog.isConnected) paint();
    });
  }
  return {
    kind, spot,
    get open() { return activeDialog?.open ?? false; },
    update(dt: number) { if (activeDialog?.open) advance?.(dt); },
    close() { activeDialog?.close(); },
  };
}
