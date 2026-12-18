import { snackOpen } from '../core/stove';
import { snackCounter } from './snack-counter';
import { notebookButton } from './field-notebook';
import type { GameState } from '../core/types';
import { epicFlag, GARDEN_NIGHT, markEpic, MOON_NIGHT } from '../core/epics';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import { calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';
import { livedScene } from './lived-scene';
import { paintedRoom, type Outline } from './painted-room';
import './epic-finds.css';

import { needsBothPapers, papers, story, seenFind, type Find } from './find-notes';
import trailUrl from '../assets/shed-muddy-trail.webp';
import snackUrl from '../assets/find-snack.webp';
// Centre of each inspection and local outline of the artwork below. A placement moves
// the papers, hover contour, inspection crop and pick-up animation together.
const positions = { menu: [334, 356], vhs: [399, 250], trail: [555, 523], photo: [398, 327] } as const;
type Paper = Exclude<Find, 'trail'>;
// Project flat paper onto the checkout or parcel lid. The loose leaf sits slightly askew.
const checkout = [.97, -.3, .46, .42] as const;
const surface: Record<Paper, readonly [number, number, number, number]> = {
  menu: checkout, photo: checkout, vhs: [.91, -.24, .54, .35],
};
const actionSeconds = { menu: .62, vhs: .48, trail: .50, photo: .54 } as const;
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

const pictures = new Map<string, HTMLImageElement>();
function pictureFor(url: string) {
  let picture = pictures.get(url);
  if (!picture) {
    picture = new Image();
    picture.src = url;
    pictures.set(url, picture);
  }
  return picture;
}

/** Each object leaves the counter from the same registered position as its resting paint. */
function liftPaper(c: CanvasRenderingContext2D, art: HTMLImageElement, kind: Paper, t: number): void {
  const lift = smoothstep(0, .35, t);
  const leave = smoothstep(.22, 1, t);
  const torn = kind === 'menu' ? MENU_STUB : 0;
  const top = -17 + PAPER_H * torn;
  c.save();
  c.translate(8 + (kind === 'vhs' ? 23 * lift + 19 * leave : 18 * leave), top - 13 * lift + 65 * leave);
  c.rotate(kind === 'vhs' ? .19 * lift : -.29 * lift + .21 * leave);
  c.scale(1 - .21 * leave, 1 - (kind === 'menu' ? .59 * lift : .18 * lift));
  c.translate(-8, -top);
  c.globalAlpha *= 1 - smoothstep(.58, 1, t);
  c.shadowBlur *= 1 + 2.8 * lift;
  c.shadowOffsetY *= 1 + 3.5 * lift;
  c.drawImage(art, 0, art.naturalHeight * torn, art.naturalWidth, art.naturalHeight * (1 - torn), -6, top, PAPER_W, PAPER_H * (1 - torn));
  if (kind === 'photo' && t > .10 && t < .55) {
    const glintAt = -17 + 50 * smoothstep(.10, .55, t);
    const glint = c.createLinearGradient(-7, glintAt - 5, 14, glintAt + 4);
    glint.addColorStop(0, 'transparent');
    glint.addColorStop(.5, 'rgba(255,235,195,.33)');
    glint.addColorStop(1, 'transparent');
    c.shadowColor = 'transparent';
    c.fillStyle = glint;
    c.fillRect(-4, -15, 25, 30);
  }
  c.restore();
}

// Painted in stage coordinates after the shop foreground and before the dusk wash.
// The inspection uses the same rendered frame, including dust, occlusion and shadows.
export function drawEpicFind(c: CanvasRenderingContext2D, state: GameState, kind: Find, actionAge?: number) {
  const [x, y] = positions[kind];
  const kept = epicFlag(state, kind);
  const phase = actionAge === undefined ? 1 : actionAge / actionSeconds[kind];
  c.save();
  c.translate(x, y);
  if (kind === 'trail') {
    const ground = pictureFor(trailUrl);
    if (ground.naturalWidth) c.drawImage(ground, -117, -58.5, 234, 117);
    const traced = smoothstep(0, .86, phase);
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
      if (!kept) c.drawImage(loose, -6, -17, PAPER_W, PAPER_H);
      else {
        if (kind === 'menu') c.drawImage(loose, 0, 0, loose.naturalWidth, loose.naturalHeight * MENU_STUB, -6, -17, PAPER_W, PAPER_H * MENU_STUB);
        if (phase < 1) liftPaper(c, loose, kind, phase);
      }
      c.restore();
    }
  }
  c.restore();
}

const snackAlt = () => L('Le coin snack : une friteuse, des cornets roulés dans de vieux magazines, une enseigne.', 'The snack corner: a fryer, cones rolled out of old magazines, a sign.');

/** The two papers of the snack corner, laid over its painting where they belong: the page on the wall, the menu on the counter. */
function snackScene() {
  const [page, menu] = papers.menu;
  const picture = (url: string, name: string) => {
    const img = el('img', { class: name });
    img.src = url;
    img.alt = '';
    return img;
  };
  const pinned = picture(page, 'snack-page'), folded = picture(menu, 'snack-menu');
  return {
    papers: [pinned, folded],
    /** Both papers leave together: a drawing pin stays on the wall, a grease ring on the counter. */
    taken(gone: boolean, moving: boolean) {
      for (const paper of [pinned, folded]) {
        paper.classList.toggle('is-leaving', gone && moving);
        paper.classList.toggle('is-gone', gone);
      }
    },
    /** The paper Hugo has in his hands is not where it was: 1 the page, 2 the menu, 0 neither. */
    held(side: number) {
      pinned.classList.toggle('is-held', side === 1);
      folded.classList.toggle('is-held', side === 2);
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
 * snack the two papers as epic-finds.css lays them on the painting, in the shed the grooves and the small paw of the
 * ground that is drawn over the whole picture. The trolley and the till have none: their papers are drawn small, one
 * on the other, on the room seen from above.
 */
const THINGS: Readonly<Record<Find, readonly [Thing, Thing]>> = {
  menu: [
    { x: 50.7, y: 43.3, closeup: { y: 40, scale: 1.3 }, held: 'left', shape: [[44.1, 25.2], [44.6, 24.3], [57, 23.8], [57.5, 24.8], [57.9, 61.8], [57.5, 62.9], [44.9, 63.2], [44.4, 62.3]] },
    { x: 76, y: 84.3, closeup: { y: 84.3, scale: 1.5 }, held: 'left', shape: [[70.7, 81.7], [78.6, 80], [79.3, 80.5], [82.9, 90.6], [82.8, 91.4], [73, 94.4], [72.2, 93.9], [71.5, 87.6]] },
  ],
  vhs: [{ x: 42, y: 50, held: 'right' }, { x: 56, y: 50, held: 'right' }],
  trail: [
    { x: 28, y: 45, held: 'right', shape: [[13.5, 49.3], [20.3, 42.8], [26.7, 36.2], [31.3, 32.3], [39.3, 25.3], [46.3, 20.2], [44.8, 31.4], [39.3, 35.8], [30, 44.5], [20.3, 55.2], [12, 63.2]] },
    { x: 67.5, y: 53, held: 'right', shape: [[66.6, 45.9], [68.5, 45.6], [69.1, 48.5], [70.2, 49.2], [70.7, 53.5], [69.4, 57], [67, 58.4], [64.6, 57.3], [63.9, 52.5], [64.3, 49.2], [65.8, 48.6]] },
  ],
  photo: [{ x: 42, y: 50, held: 'right' }, { x: 56, y: 50, held: 'right' }],
};
interface Thing { x: number; y: number; closeup?: { y: number; scale: number }; held: 'left' | 'right'; shape?: Outline }
/** How far the room drawn from above is brought up when Hugo leans over one of its things. */
const LEAN = 1.3;

export function epicFind(app: App, kind: Find, inspectOnly: boolean, renderRoom: (ctx: CanvasRenderingContext2D, actionAge?: number) => void) {
  const [x, y] = positions[kind], words = story(kind);
  let activeDialog: HTMLDialogElement | null = null;
  let advance: ((dt: number) => void) | undefined;
  const spot = el('button', { class: 'epic-find', style: { left: x + 'px', top: y + 'px' }, onClick: () => inspect(kind) });
  spot.dataset.find = kind;
  spot.setAttribute('aria-label', words.title);
  spot.setAttribute('aria-haspopup', 'dialog');
  function inspect(kind: Find) {
    // A small screen opens the same discovery from a line beneath the painting.
    const from = document.activeElement;
    const origin = from instanceof HTMLButtonElement && from.classList.contains('place-list-item')
      && from.dataset.line === spot.dataset.line ? from : spot;
    const duration = actionSeconds[kind];
    let actionAge: number = duration;
    const frame = el('canvas', { class: 'room-overlay' });
    frame.width = 1280;
    frame.height = 640;
    frame.setAttribute('aria-hidden', 'true');
    // Redraw the room at inspection resolution with its foreground and dusk grade.
    const paint = () => {
      const ctx = frame.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(frame.width / 234, frame.height / 117);
      ctx.translate(117 - x, 58.5 - y);
      renderRoom(ctx, actionAge < duration ? actionAge : undefined);
      ctx.restore();
    };
    const both = needsBothPapers(kind);
    // The snack is looked at from its counter, in its own painting: the page on the wall, the menu by the fryer.
    const snack = both ? snackScene() : null;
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
    /** The paper held up beside the thing: the second one everywhere, either one at the snack counter. */
    const showPaper = (side: number) => {
      const shown = kind !== 'trail' && (side === 2 || ((both || kind === 'photo') && side === 1));
      if (shown) paper.src = papers[kind as Exclude<Find, 'trail'>][side - 1]!;
      paper.hidden = !shown;
      snack?.held(shown ? side : 0);
    };
    const readBoth = () => (seenFind(app.state!, kind) & 3) === 3;
    const detail = el('button', {
      class: 'btn btn-primary', text: words.act, onClick: () => {
        if (epicFlag(app.state!, kind)) return;
        app.state = markEpic(app.state!, kind);
        app.save();
        audio.play(kind === 'trail' ? 'click' : 'letter_fold', .42);
        actionAge = calmMotion() ? duration : 0;
        snack?.taken(true, !calmMotion());
        paint();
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
    const room = paintedRoom(snack ? snackUrl : BLANK, 2, snack ? snackAlt() : words.opening,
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
    const counter = kind === 'menu' || kind === 'photo' ? snackCounter(scene, room, inspectOnly, kind) : null;
    if (snack) room.image.after(...snack.papers);
    else room.image.after(frame);
    snack?.taken(Boolean(epicFlag(app.state!, kind)), false);
    paint();
    scene.frame.style.setProperty('--room-ratio', String(room.ratio));
    scene.frame.replaceChildren(room.host);
    // In front of a thing, the way out of the place is the way back to the whole of it.
    scene.leave.after(room.back);
    // Stepping back is a press anywhere on the picture that is not something to do.
    room.board.addEventListener('click', event => {
      if (held !== null && !(event.target as HTMLElement).closest('button')) room.back.click();
    });
    // At the snack counter or till the paper is lifted from its place. Other finds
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
      if (actionAge >= duration) return;
      actionAge = calmMotion() ? duration : Math.min(duration, actionAge + dt);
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
    void Promise.allSettled(art.map(url => pictureFor(url).decode())).then(() => {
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
