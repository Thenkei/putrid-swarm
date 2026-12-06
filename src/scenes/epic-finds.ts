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
import './epic-finds.css';

import { needsBothPapers, papers, story, seenFind, type Find } from './find-notes';
import trailUrl from '../assets/shed-muddy-trail.webp';
import snackUrl from '../assets/find-snack.webp';
const positions = { menu: [314, 360], vhs: [408, 254], trail: [555, 523], photo: [379, 329] } as const;
const actionSeconds = { menu: .62, vhs: .48, trail: .50, photo: .54 } as const;
const PAPER_W = 29;
const PAPER_H = 34;
const MENU_STUB = .11;

function findAt(s: GameState): Find | undefined {
  if (s.where === 'grocery' && s.day === 2) return 'menu';
  if (s.where === 'post' && s.day === 4) return 'vhs';
  if (s.where === 'shed' && s.day === MOON_NIGHT) return 'trail';
  if (s.where === 'grocery' && s.day === GARDEN_NIGHT) return 'photo';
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
function liftPaper(c: CanvasRenderingContext2D, art: HTMLImageElement, kind: Exclude<Find, 'trail'>, t: number): void {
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
  c.shadowBlur = 1.1 + 3.1 * lift;
  c.shadowOffsetY = .7 + 4 * lift;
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
export function drawEpicFind(c: CanvasRenderingContext2D, state: GameState, actionAge?: number) {
  const kind = findAt(state);
  if (!kind) return;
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
    c.rotate(-.13);
    c.transform(1, -.13, .13, .60, 0, 0);
    const [under, loose] = papers[kind].map(pictureFor);
    c.shadowColor = '#2d1c1180';
    c.shadowBlur = 1.1;
    c.shadowOffsetY = .7;
    // The snack's first paper is pinned to its wall, which the shop seen from above does not show: only the menu lies here.
    if (!needsBothPapers(kind) && under?.naturalWidth) c.drawImage(under, -27, -16, 34, 33);
    if (loose?.naturalWidth) {
      c.save();
      c.rotate(.1);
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

/** The snack corner at the back of the grocery, with its two papers laid over the painting where they belong. */
function snackScene() {
  const [page, menu] = papers.menu;
  const picture = (url: string, name: string) => {
    const img = el('img', { class: name });
    img.src = url;
    img.alt = '';
    return img;
  };
  const wall = picture(snackUrl, 'snack-wall'), pinned = picture(page, 'snack-page'), folded = picture(menu, 'snack-menu');
  wall.alt = L('Le coin snack : une friteuse, des cornets roulés dans de vieux magazines, une enseigne.', 'The snack corner: a fryer, cones rolled out of old magazines, a sign.');
  return {
    layers: [wall, pinned, folded],
    /** Both papers leave together: a drawing pin stays on the wall, a grease ring on the counter. */
    taken(gone: boolean, moving: boolean) {
      for (const paper of [pinned, folded]) {
        paper.classList.toggle('is-leaving', gone && moving);
        paper.classList.toggle('is-gone', gone);
      }
    },
  };
}

function evidenceInsert(kind: Find) {
  const paper = el('img', { class: 'find-insert' });
  paper.alt = '';
  if (kind !== 'trail') paper.src = papers[kind][1];
  return paper;
}

export function epicFind(app: App, inspectOnly: boolean, renderRoom: (ctx: CanvasRenderingContext2D, actionAge?: number) => void) {
  const kind = findAt(app.state!);
  if (!kind) return null;
  const [x, y] = positions[kind], words = story(kind);
  let activeDialog: HTMLDialogElement | null = null;
  let advance: ((dt: number) => void) | undefined;
  const spot = el('button', { class: 'epic-find', style: { left: x + 'px', top: y + 'px' }, onClick: () => inspect(kind) });
  spot.setAttribute('aria-label', words.title);
  spot.setAttribute('aria-haspopup', 'dialog');
  function inspect(kind: Find) {
    const duration = actionSeconds[kind];
    let actionAge: number = duration;
    const frame = el('canvas');
    frame.width = 720;
    frame.height = 360;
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
    paint();
    const read = el('p');
    read.setAttribute('role', 'status');
    const paper = evidenceInsert(kind);
    // What Hugo says over a paper is written under it: the subtitle band is behind the dialog.
    const said = el('p', { class: 'find-said' });
    said.hidden = true;
    const account = el('div', { class: 'find-account', data: { kind } }, [paper, el('div', { class: 'find-words' }, [read, said])]);
    const both = needsBothPapers(kind);
    const quote = (id: 'vo_stove_napalm' | 'vo_stove_idea' | null) => {
      said.textContent = id ? L('« ', '“') + S().voice[id] + L(' »', '”') : '';
      said.hidden = !id;
    };
    /** The paper shown beside the text: the second one everywhere, either one at the snack counter. */
    const showPaper = (side: number) => {
      const shown = kind !== 'trail' && (side === 2 || (both && side === 1));
      if (shown) paper.src = papers[kind as Exclude<Find, 'trail'>][side - 1]!;
      paper.hidden = !shown;
    };
    const readBoth = () => (seenFind(app.state!, kind) & 3) === 3;
    let pending = 0;
    const actions = el('div', { class: 'find-actions' });
    const back = el('button', { class: 'btn', text: L('Reprendre la fouille', 'Keep searching'), onClick: () => dialog.close() });
    // The snack is looked at from its counter, in its own painting: the page on the wall, the menu by the fryer.
    const scene = both ? snackScene() : null;
    const view = el('div', { class: 'find-view', data: { kind } }, scene ? scene.layers : [frame]);
    scene?.taken(Boolean(epicFlag(app.state!, kind)), false);
    const detail = el('button', {
      class: 'btn', text: words.act, onClick: () => {
        if (epicFlag(app.state!, kind)) return;
        app.state = markEpic(app.state!, kind);
        app.save();
        audio.play(kind === 'trail' ? 'click' : 'letter_fold', .42);
        actionAge = calmMotion() ? duration : 0;
        read.textContent = words.result + ' ' + L('Noté dans le carnet.', 'Written in the notebook.');
        quote(null);
        scene?.taken(true, !calmMotion());
        detail.remove();
        second.focus();
        paint();
      }
    });
    const examined = 'examined.' + kind;
    const choose = (right: boolean) => {
      detail.remove();
      const kept = epicFlag(app.state!, kind);
      const side = right ? 2 : 1;
      showPaper(side);
      const before = seenFind(app.state!, kind);
      if (epicFlag(app.state!, examined) !== side) {
        app.state = markEpic(markEpic(app.state!, 'notes.' + kind, before | side), examined, side);
        app.save();
      }
      read.textContent = right ? words.clue + (kept ? ' ' + words.result : '') : words.other;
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
      if ((both ? readBoth() : right) && !kept && !inspectOnly) {
        actions.prepend(detail);
        detail.focus();
      }
    };
    const target = (label: string, right: boolean) => {
      const b = el('button', { class: 'find-target ' + (right ? 'find-right' : 'find-left'), onClick: () => choose(right) }, [el('span', { text: label })]);
      b.setAttribute('aria-label', label);
      return b;
    };
    const second = target(words.second, true);
    view.append(target(words.first, false), second);
    const last = epicFlag(app.state!, examined);
    const kept = Boolean(epicFlag(app.state!, kind));
    showPaper(kept ? 2 : last);
    read.textContent = kept ? words.result : [words.opening, words.other, words.clue][last] ?? words.opening;
    if (both && !kept) quote(last === 1 ? 'vo_stove_napalm' : last === 2 && readBoth() ? 'vo_stove_idea' : null);
    if ((both ? readBoth() : last === 2) && !kept && !inspectOnly) actions.append(detail);
    actions.append(back);
    const dialog = el('dialog', { class: 'garage-key-dialog find-dialog' }, [el('header', { class: 'find-heading' }, [el('h2', { text: words.title }), notebookButton(app, kind)]), view, account, actions]);
    dialog.setAttribute('aria-label', words.title);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('close', () => {
      window.clearTimeout(pending);
      if (activeDialog === dialog) {
        activeDialog = null;
        advance = undefined;
      }
      dialog.remove();
      if (spot.isConnected && !activeDialog) spot.focus({ preventScroll: true });
    }, { once: true });
    activeDialog = dialog;
    advance = dt => {
      if (actionAge >= duration) return;
      actionAge = calmMotion() ? duration : Math.min(duration, actionAge + dt);
      paint();
    };
    app.ui.append(dialog);
    dialog.showModal();
    if (both) for (const id of ['vo_stove_napalm', 'vo_stove_idea']) void audio.prepareSample(id);
    // A close-up can be opened before its heavy illustration finishes decoding.
    const art = kind === 'trail' ? [trailUrl] : papers[kind];
    void Promise.allSettled(art.map(url => pictureFor(url).decode())).then(() => {
      if (dialog.open && dialog.isConnected) paint();
    });
  }
  return {
    spot,
    get open() { return activeDialog?.open ?? false; },
    update(dt: number) { if (activeDialog?.open) advance?.(dt); },
    close() { activeDialog?.close(); },
  };
}
