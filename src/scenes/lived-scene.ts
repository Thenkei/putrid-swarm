import { calmMotion } from '../engine/motion';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { closeWith } from '../engine/shade';
import type { HeldAt } from './painted-room';
import './lived-scene.css';

/** One move of a gesture: an arrow of the keyboard, or a press on the chevron that points that way. */
export type Arrow = 'left' | 'right' | 'up' | 'down';
const ARROW_KEYS: Readonly<Record<string, Arrow>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const ARROWS: readonly Arrow[] = ['right', 'down', 'left', 'up'];
const TOWARDS: Readonly<Record<Arrow, readonly [number, number]>> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const SVG = 'http://www.w3.org/2000/svg';
/** Milliseconds a picture takes to another size: the time its view moves in (scenes/painted-room.ts). */
const RESIZES = 520;

/**
 * A painting narrower than the screen (the workshop, the station's window) stands whole in the middle, and the
 * room it leaves on either side is filled with its own colours, out of focus and dark: a small copy of what the
 * canvas shows, taken again each time it is redrawn. The scene stays one picture, edge to edge.
 */
export function ambient(source: HTMLCanvasElement): { readonly node: HTMLCanvasElement; refresh(): void } {
  const node = el('canvas', { class: 'lived-ambient' });
  node.width = 96;
  node.height = 64;
  node.setAttribute('aria-hidden', 'true');
  const ctx = node.getContext('2d');
  return { node, refresh: () => { if (ctx && source.width > 0) ctx.drawImage(source, 0, 0, node.width, node.height); } };
}

/** An arrow drawn in the ink of whatever carries it, pointing right until its `data-key` turns it (lived-scene.css). */
export function arrowMark(key: Arrow, chevron = false): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', chevron ? 'lived-chevron-mark' : 'lived-key');
  svg.dataset.key = key;
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', chevron ? 'M7 3l7 7-7 7' : 'M3 10h13M11 5l5 5-5 5');
  svg.append(path);
  return svg;
}

/** Whether one run of arrows begins the other: two gestures offered together must not, or the first would hide the second. */
const begins = (a: readonly Arrow[], b: readonly Arrow[]): boolean => a.every((key, i) => b[i] === key) || b.every((key, i) => a[i] === key);

/** Something offered on the thing held: its line at the foot of the story, and the arrows that do it. */
interface Gesture { button: HTMLButtonElement; keys: readonly Arrow[]; marks: SVGSVGElement[] }

/**
 * A scene that is lived in rather than read off a card. Its picture is the screen and the story is told at its
 * foot. Nothing is written on the picture: what can be done about the thing held is the next line of the story,
 * and it is done, not chosen. Each gesture is a run of arrows (`data-keys` on its button, "right right up"; one
 * arrow of its own when it has none): chevrons of light about the thing show which way it goes, the keyboard's
 * arrows make it one move at a time, and so does a press on a chevron or on the line. A wrong arrow drops it.
 *
 * The scene owns the frame the picture goes in, the story and the choices; whoever uses it puts a picture in the
 * frame, fills `choices` with buttons and says which thing they belong to (`hold`), or that Hugo stepped back
 * (`release`). Buttons of a `role=group` are settings, not gestures: they stay plain lines to press.
 */
export interface Lived {
  dialog: HTMLDialogElement;
  /** Where the picture goes. */
  frame: HTMLElement;
  story: HTMLElement;
  /** What is being told (a live region). */
  note: HTMLParagraphElement;
  /** What Hugo says aloud over it, written under the story; hidden while he says nothing. */
  said: HTMLParagraphElement;
  /** What can be done about the thing held: fill it, then `hold`. */
  choices: HTMLElement;
  /** The way out, at the top left. */
  leave: HTMLButtonElement;
  /** Tell the next thing: the words come in again each time they change. */
  narrate(text: string): void;
  /** Hugo is at the thing at (x, y) percent of `board`: what `choices` holds is offered there, as gestures, and the thing he leans over stands above the words. */
  hold(board: HTMLElement, at: HeldAt): void;
  /** Hugo stepped back: nothing is offered. */
  release(): void;
  /** Slide a picture wider than the screen until (x percent of `board`) is in the middle. */
  lookAt(board: HTMLElement, x: number): void;
  /** Let a length of time pass over the picture (« 30 min plus tard »). */
  pass(text: string): void;
  /** Put the scene on screen. */
  open(host: HTMLElement): void;
}

export interface LivedOptions {
  /** The scene's own class: its styles and its checks find it by that. */
  name: string;
  title: string;
  /** The words of the way out (« Revenir à la cour »). */
  leave: string;
  /** What stands at the top right, after the title: the hour, the notebook. */
  heading?: readonly HTMLElement[];
  /** Escape steps back from a thing before it leaves: return true when it was used for that. */
  onEscape?: () => boolean;
  /** What the way out does at the press, when something behind the scene must be going on again as it is seen again. It leaves the scene itself. */
  onLeave?: () => void;
  /** A physical object following an unfinished gesture, e.g. a tape being wound. */
  onProgress?: (steps: number) => void;
}

/** One leaves a scene as one came into it (lived-scene.css, `lived-opens`): the picture gives way to what is behind it. */
export function leaveScene(dialog: HTMLDialogElement, then?: () => void): void {
  closeWith(dialog, [{ opacity: 0 }], { seconds: .26, easing: 'ease-out', then });
}

export function livedScene(options: LivedOptions): Lived {
  const note = el('p', { class: 'lived-note' });
  note.setAttribute('role', 'status');
  const said = el('p', { class: 'find-said' });
  said.hidden = true;
  const story = el('div', { class: 'lived-story' }, [note, said]);
  const choices = el('div', { class: 'lived-choices find-actions' });
  const frame = el('div', { class: 'room-frame lived-picture' });
  const passes = el('p', { class: 'lived-passes' });
  passes.setAttribute('aria-hidden', 'true');
  const leave = el('button', { class: 'lived-leave', text: options.leave, onClick: () => (options.onLeave ? options.onLeave() : leaveScene(dialog)) });
  const dialog = el('dialog', { class: 'lived ' + options.name }, [
    el('header', { class: 'find-heading lived-top' }, [leave, el('h2', { text: options.title }), ...(options.heading ?? [])]), frame, story, passes]);
  dialog.setAttribute('aria-label', options.title);
  // The keys of the scene behind (the yard, the night's desk) are not for this one.
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    // Escape is taken on the key itself: a browser stops letting `cancel` be refused after a few in a row.
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!options.onEscape?.()) leaveScene(dialog);
    }
    const arrow = ARROW_KEYS[event.key];
    if (!arrow || !held || !gestures.length || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    move(arrow);
  });

  let held: { board: HTMLElement; at: HeldAt } | null = null;
  /** How far up the painting has gone for the thing held, in pixels. */
  let raised = 0;

  const chevrons = el('div', { class: 'lived-chevrons' });
  chevrons.setAttribute('aria-hidden', 'true');
  let gestures: Gesture[] = [];
  /** The arrows made so far of the gesture under way. */
  let made: Arrow[] = [];
  /** The last move of a gesture presses its button for good: that press is let through. */
  let firing = false;

  /** Read the gestures offered off the buttons in `choices`, and give its arrows to each. */
  function enlist() {
    made = [];
    const buttons = [...choices.querySelectorAll<HTMLButtonElement>('button')].filter(button => !button.closest('[role=group]'));
    const taken: (readonly Arrow[])[] = [];
    const said = (button: HTMLButtonElement): Arrow[] => (button.dataset.keys ?? '').split(' ').filter((key): key is Arrow => key in TOWARDS);
    for (const button of buttons) if (said(button).length) taken.push(said(button));
    // Those that say nothing get one arrow each when there are arrows enough for all, two each otherwise: never
    // a run that begins another, or the shorter would hide the longer.
    const lacking = buttons.filter(button => !said(button).length).length;
    const deal = (runs: Arrow[][]): Arrow[][] | null => {
      const dealt: Arrow[][] = [];
      for (let i = 0; i < lacking; i++) {
        const run = runs.find(candidate => ![...taken, ...dealt].some(other => begins(candidate, other)));
        if (!run) return null;
        dealt.push(run);
      }
      return dealt;
    };
    const dealt = deal(ARROWS.map(key => [key])) ?? deal(ARROWS.flatMap(a => ARROWS.map(b => [a, b]))) ?? [];
    gestures = buttons.map(button => {
      let keys = said(button);
      if (!keys.length) keys = dealt.shift() ?? ['right'];
      button.querySelector(':scope > .lived-keys')?.remove();
      const marks = keys.map(key => arrowMark(key));
      const row = el('span', { class: 'lived-keys' });
      row.setAttribute('aria-hidden', 'true');
      row.append(...marks);
      button.prepend(row);
      button.setAttribute('aria-keyshortcuts', keys.map(key => 'Arrow' + key[0]!.toUpperCase() + key.slice(1)).join(' '));
      button.dataset.steps = String(keys.length);
      return { button, keys, marks };
    });
  }

  /** The gestures that can still be the one under way. */
  const open = () => gestures.filter(g => !g.button.disabled && g.button.isConnected && made.every((key, i) => g.keys[i] === key));

  /** Show how far the gesture under way has come: in its line, and as chevrons about the thing held. */
  function draw() {
    options.onProgress?.(made.length);
    for (const g of gestures) {
      const under = made.length > 0 && made.every((key, i) => g.keys[i] === key);
      g.button.classList.toggle('lived-under-way', under);
      g.marks.forEach((mark, i) => mark.classList.toggle('is-made', under && i < made.length));
    }
    chevrons.replaceChildren();
    if (!held) return;
    const { board, at } = held;
    const live = open();
    const seen = new Set<Arrow>();
    for (const g of live) {
      const key = g.keys[made.length];
      if (!key || seen.has(key)) continue;
      seen.add(key);
      // As many chevrons as the gesture goes on that way, when it is the only one that goes there.
      const alone = live.filter(other => other.keys[made.length] === key).length === 1;
      let run = 1;
      while (alone && g.keys[made.length + run] === key && run < 4) run++;
      const [dx, dy] = TOWARDS[key];
      const reach = Math.max(54, Math.min(board.clientWidth * (dx ? .075 : .06), 104));
      for (let i = 0; i < run; i++) {
        const chevron = el('button', { class: 'lived-chevron', data: { key }, onClick: event => { event.stopPropagation(); move(key); } });
        chevron.tabIndex = -1;
        chevron.style.setProperty('--nth', String(i));
        const away = reach + i * 30;
        // Kept on the picture, and above the story told over its last strip.
        const x = Math.max(26, Math.min(at.x / 100 * board.clientWidth + dx * away, board.clientWidth - 26));
        const y = Math.max(26, Math.min(at.y / 100 * board.clientHeight - raised + dy * away, floor(board) - 26));
        chevron.style.left = x + 'px';
        chevron.style.top = y + 'px';
        chevron.append(arrowMark(key, true));
        chevrons.append(chevron);
      }
    }
  }

  /** How far down the picture is in sight: the story is told over its last strip. Read where things stand once they have settled. */
  function floor(board: HTMLElement): number {
    if (story.offsetLeft >= frame.offsetLeft + frame.offsetWidth - 1) return board.clientHeight;
    let top = 0;
    for (let node: Element | null = board; node instanceof HTMLElement && node !== dialog; node = node.offsetParent) top += node.offsetTop;
    return Math.max(60, Math.min(board.clientHeight, story.offsetTop + 34 - top));
  }

  /** How far up the painting goes for what he leans over to stand above the words told over its foot: never so far that its own end comes into the light, nor the top of the thing out of sight. */
  function raise(board: HTMLElement, { thing }: HeldAt): number {
    const high = board.clientHeight, words = floor(board);
    // Whether the painting goes up at all is said by the style sheet: only its light would, in a window too low for that layout.
    if (!thing || words >= high || !getComputedStyle(board).getPropertyValue('--rises')) return 0;
    const [top, foot, end] = [thing.top, thing.foot, thing.end].map(at => at / 100 * high) as [number, number, number];
    return Math.max(0, Math.min(foot - (words - 20), top - 12, end - Math.min(high, words + 22)));
  }

  /** One arrow: the next move of a gesture, or a wrong one that drops what was under way. */
  function move(arrow: Arrow, only?: Gesture) {
    const pool = (only ? [only] : open()).filter(g => !g.button.disabled && g.keys[made.length] === arrow);
    if (!pool.length) {
      if (!made.length) return;
      made = [];
      audio.play('deny', .22);
      shake(held?.board, [0, 0], true);
      draw();
      return;
    }
    made = [...made, arrow];
    shake(held?.board, TOWARDS[arrow]);
    const done = pool.find(g => g.keys.length === made.length);
    if (!done) {
      audio.play('click', .3);
      draw();
      return;
    }
    made = [];
    firing = true;
    try { done.button.click(); } finally { firing = false; }
    // Whoever was pressed may have offered something else: what is drawn is what is there now.
    if (held) draw();
  }

  /** The picture answers each move with a short push that way, or a shudder when the gesture is dropped. */
  function shake(board: HTMLElement | undefined, [dx, dy]: readonly [number, number], dropped = false) {
    if (!board || !board.animate || calmMotion()) return;
    const frames = dropped
      ? [{ translate: '-4px 0' }, { translate: '4px 0' }, { translate: '-2px 0' }, { translate: '0 0' }]
      : [{ translate: `${dx * 9}px ${dy * 9}px` }, { translate: '0 0' }];
    board.animate(frames, { duration: dropped ? 240 : 260, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }

  // A press on the line of a gesture is its next move, not the whole of it.
  choices.addEventListener('click', event => {
    if (firing) return;
    const button = (event.target as Element).closest('button');
    const gesture = gestures.find(g => g.button === button);
    if (!gesture || gesture.button.disabled) return;
    const under = made.every((key, i) => gesture.keys[i] === key);
    if (!under) made = [];
    // Let this last click reach the action itself. During keyboard activation
    // browsers suppress a second .click() on the same button.
    if (made.length === gesture.keys.length - 1) {
      if (made.length) {
        shake(held?.board, TOWARDS[gesture.keys[made.length]!]);
        made = [];
        draw();
      }
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    move(gesture.keys[made.length]!, gesture);
  }, true);

  /** Put what can be done after the story, and its chevrons about the thing it is done to. */
  function place() {
    // A painting narrower than the screen: the story begins where it does (lived-scene.css).
    story.style.setProperty('--beside', (frame.querySelector<HTMLElement>('.room-board')?.offsetLeft ?? 0) + 'px');
    const offered = held !== null && choices.childElementCount > 0;
    // Moved only when its place changes: a button put back where it already is would lose the focus it has.
    if (!offered) choices.remove(); else if (choices.parentElement !== story) story.append(choices);
    if (held) {
      const { board, at } = held;
      raised = raise(board, at);
      board.style.setProperty('--raised', raised + 'px');
      board.style.setProperty('--focus-x', at.x + '%');
      board.style.setProperty('--focus-y', `calc(${at.y}% - ${raised}px)`);
      if (offered && chevrons.parentElement !== board) board.append(chevrons);
    }
    if (offered) draw(); else chevrons.remove();
    // What is said aloud is written just above the story, however far that has grown over the picture.
    dialog.style.setProperty('--grown', Math.max(0, frame.offsetTop + frame.offsetHeight - 56 - story.offsetTop) + 'px');
  }
  /** Where the story began and how high the picture was, in a window of that size; the move under way from there, the story's own first, and how far it had to go. */
  let stood: { top: number; high: number; view: string } | undefined;
  let moves: Animation[] = [];
  let far = 0;

  /**
   * The story takes the lines it needs, over the foot of the picture or, in a small window, from its height
   * (lived-scene.css): it is seen going to its new size, and the picture with it when it gives those lines up.
   */
  function settle() {
    const was = stood, view = innerWidth + ' ' + innerHeight, top = story.offsetTop, high = frame.offsetHeight;
    stood = { top, high, view };
    // The lines changed again on the way: they go on from where they had come to.
    const left = far * (1 - (moves[0]?.effect?.getComputedTiming().progress ?? 1));
    for (const move of moves.splice(0)) move.cancel();
    far = was?.view === view ? was.top + left - top : 0;
    const mat = frame.querySelector<HTMLElement>(':scope > .room-mat'), board = mat?.querySelector<HTMLElement>('.room-board');
    if (!far || !mat || !board?.clientHeight || calmMotion()) return;
    const ratio = board.clientWidth / board.clientHeight;
    const wide = (high: number) => Math.min(mat.clientWidth, high * ratio);
    const from = was!.high === high ? 1 : wide(mat.clientHeight + far) / wide(mat.clientHeight);
    const timing = { duration: RESIZES, easing: 'cubic-bezier(.4, 0, .2, 1)' }, transformOrigin = '50% 0';
    // The last lines come up from the story's own foot, never over what stands under it.
    moves = [
      story.animate([{ translate: `0 ${far}px`, clipPath: `inset(0 0 ${Math.max(0, far)}px)` }, { translate: '0 0', clipPath: 'inset(0 0 0px)' }], timing),
      mat.animate([{ scale: from, transformOrigin }, { scale: 1, transformOrigin }], timing),
    ];
    // The picture that gives way to this one was taken at the size it had; what is said aloud is written over its foot.
    const before = frame.querySelector(':scope > .room-before'), aloud = dialog.querySelector(':scope > #subtitle');
    if (before) moves.push(before.animate([{ scale: 1, transformOrigin }, { scale: 1 / from, transformOrigin }], { ...timing, fill: 'forwards' }));
    if (aloud) moves.push(aloud.animate([{ translate: `0 ${far}px` }, { translate: '0 0' }], timing));
  }
  const watch = new ResizeObserver(() => { place(); settle(); });
  watch.observe(frame);
  watch.observe(story);
  // Another picture in the frame may be another size, and the same board may be given another shape.
  const pictured = new MutationObserver(() => { const board = frame.querySelector('.room-board'); if (board) watch.observe(board); });
  pictured.observe(frame, { childList: true });
  dialog.addEventListener('close', () => { watch.disconnect(); pictured.disconnect(); dialog.remove(); }, { once: true });

  return {
    dialog, frame, story, note, said, choices, leave,
    narrate(text) {
      note.textContent = text;
      story.classList.remove('lived-tells');
      void story.offsetWidth;
      story.classList.add('lived-tells');
      story.scrollTop = 0;
    },
    hold(board, at) {
      held = { board, at };
      dialog.classList.add('lived-close');
      enlist();
      place();
    },
    release() {
      held?.board.style.removeProperty('--raised');
      held = null;
      raised = 0;
      gestures = [];
      made = [];
      dialog.classList.remove('lived-close');
      choices.remove();
      chevrons.remove();
    },
    lookAt(board, x) {
      if (frame.scrollWidth <= frame.clientWidth + 1) return;
      frame.scrollTo({ left: x / 100 * board.clientWidth + board.offsetLeft - frame.clientWidth / 2 });
    },
    pass(text) {
      passes.classList.remove('lived-passing');
      passes.textContent = text;
      void passes.offsetWidth;
      passes.classList.add('lived-passing');
    },
    open(host) {
      host.append(dialog);
      dialog.showModal();
      place();
    },
  };
}
