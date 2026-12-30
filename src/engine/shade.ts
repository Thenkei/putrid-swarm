// A window over the game darkens what is behind it. The style sheet lets that shade fall softly as the window opens
// (styles.css, `window-opens`), but the way out had no such time: the browser takes the shade away with the window, in
// one frame, and the game came back in a flash of light. So a shade of the same colour is left in its place, and lifted.
// It is only something to look at: the window is closed, and the game answers, from the first instant.

import { el, magnified } from './dom';
import { calmMotion } from './motion';
import { passKey, passPress } from './pass-on';

/** Seconds the light takes to come back. */
const LIFT = 0.22;
/** A shade kept over a change of scene gives up after this long if the black never comes (seconds). */
const KEPT_AT_MOST = 4;

interface Shade { readonly colour: string; readonly image: string }

/** What darkens the game behind each open window, read as it opens: a closed one no longer has it. */
const shades = new WeakMap<Element, Shade>();

/** The windows playing their way out: how much of its shade each has left, and how to be done with it. */
const goingOut = new Map<HTMLDialogElement, { readonly left: () => number; readonly end: () => void }>();
/** What was left of a shade when its window was closed: all of it for a window that had no way out. */
const leftOf = new WeakMap<Element, number>();

/** The windows laid over the game, the last one opened on top. */
const laid = new Set<HTMLDialogElement>();
/** An Escape told a second time (`answerEscape`). */
const retold = new WeakSet<Event>();

/** Whether the screen is on its way to black. Lifting a shade then would show the game for a blink before it goes. */
let leaving = (): boolean => false;

const shadeOf = (element: Element, pseudo?: string): Shade => {
  const { backgroundColor, backgroundImage } = getComputedStyle(element, pseudo);
  return { colour: backgroundColor, image: backgroundImage };
};

/**
 * Watches every `<dialog>` of the page, however it is closed: by its own buttons, by the browser on Escape, or taken off
 * the page on the next line.
 */
export function softenDialogs(isLeaving: () => boolean): void {
  leaving = isLeaving;
  // Told before the next picture is painted, unlike the `close` event, which may come after it.
  new MutationObserver(records => {
    for (const target of new Set(records.map(record => record.target))) {
      if (!(target instanceof HTMLDialogElement)) continue;
      laid.delete(target);
      if (target.open) {
        if (!target.matches(':modal')) continue;
        laid.add(target);
        shades.set(target, shadeOf(target, '::backdrop'));
        continue;
      }
      const shade = shades.get(target), left = leftOf.get(target) ?? goingOut.get(target)?.left() ?? 1;
      shades.delete(target);
      leftOf.delete(target);
      // Closed on its way out, a window leaves what is left of its shade: nothing, once it has gone all the way.
      if (shade) lift(shade, { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }, left);
    }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });

  window.addEventListener('keydown', answerEscape, true);

  // Escape puts a window away as its own button does, unless the window has another answer to it. Asked as the event
  // goes down to the window, so as to speak after everything it says itself.
  document.addEventListener('cancel', ({ target }) => {
    if (!(target instanceof HTMLDialogElement)) return;
    target.addEventListener('cancel', event => {
      // The browser asking by itself (the back gesture of a phone) takes no refusal after a few in a row: it closes the
      // window next. What was to come at the end of the way out comes now.
      if (!event.cancelable) return goingOut.get(target)?.end();
      if (event.defaultPrevented) return;
      event.preventDefault();
      closeSoftly(target);
    }, { once: true });
  }, true);
}

/**
 * On Escape the browser asks the window on top to close, and after a few in a row it takes no refusal: a window that only
 * steps back from what is being read in it was closed all the same, and the player thrown out of it. So the window is asked
 * here, as the browser would and as often as it takes. Everyone hears the key first, and whoever answers it keeps it.
 */
function answerEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || retold.has(event)) return;
  for (const dialog of laid) if (!dialog.matches(':modal')) laid.delete(dialog);
  const top = [...laid].at(-1), { target } = event;
  // One on its way out is closed by any key, which then goes to what lay under it (`closeWith`).
  if (!top || goingOut.has(top)) return;
  // A search is emptied before anything is closed: the browser does it, and asks nothing of the window.
  if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  // Held down, it puts one thing away, not everything that lies under it.
  if (event.repeat) return;
  const key = new KeyboardEvent(event.type, event);
  retold.add(key);
  if (target?.dispatchEvent(key) && top.matches(':modal') && !goingOut.has(top)) top.dispatchEvent(new Event('cancel', { cancelable: true }));
}

interface WayOut {
  readonly seconds: number;
  readonly easing?: string;
  /** What comes once the window is closed. Dropped if something else closes it first. */
  readonly then?: (() => void) | undefined;
}

/**
 * A window with a way out of its own plays it while its shade lifts, and closes at the end of it. The movement says where
 * it ends, not where it starts: the window may be hurried out before it has finished coming in. Nothing in it answers
 * meanwhile, and nobody waits for it: asked a second time, or as soon as a key or the pointer is pressed, it closes there
 * and then.
 */
export function closeWith(dialog: HTMLDialogElement, movement: Keyframe[], { seconds, easing = 'ease-in', then }: WayOut): void {
  if (!dialog.open) return;
  const already = goingOut.get(dialog);
  if (already) return already.end();
  const hurried = new AbortController();
  const end = (): void => {
    hurried.abort();
    if (!dialog.open) return;
    // Before the browser forgets it: whoever hears of the closing puts the way out away.
    const way = goingOut.get(dialog);
    if (way) leftOf.set(dialog, way.left());
    dialog.close();
    letKeysGo(dialog);
    then?.();
  };
  if (calmMotion()) return end();

  const timing = { duration: seconds * 1000, easing, fill: 'forwards' } as const;
  // It may still be on its way in, with half a shade: it goes from where it is, as the window does (`movement`).
  const shadow = parseFloat(getComputedStyle(dialog, '::backdrop').opacity) || 0;
  // On the way to black the window goes alone. Its shade stays (`lift`): the game is not lit again for a blink.
  const shade = leaving() ? null : dialog.animate([{ opacity: shadow }, { opacity: 0 }], { ...timing, pseudoElement: '::backdrop' });
  const way = dialog.animate(movement, timing);
  goingOut.set(dialog, { left: () => shadow * (1 - (shade?.effect?.getComputedTiming().progress ?? 0)), end });
  dialog.inert = true;
  // What the player does meanwhile is meant for the game: the window is gone before the game hears of it.
  letKeysGo(dialog);
  const hurry = (): void => {
    end();
    sayClosed(dialog);
  };
  const listening = { capture: true, signal: hurried.signal } as const;
  window.addEventListener('keydown', event => { hurry(); passKey(event); }, listening);
  window.addEventListener('pointerdown', event => { hurry(); passPress(event); }, listening);
  // The same window may be opened again later: nothing of its way out may be left on it.
  dialog.addEventListener('close', () => {
    hurried.abort();
    way.cancel();
    shade?.cancel();
    dialog.inert = false;
    goingOut.delete(dialog);
  }, { once: true });
  way.finished.then(end, () => undefined);
}

/**
 * The browser only takes the focus out of an inert window at the next picture, and out of a closed one too when what had
 * it before is no longer there (the answer given in the window redrew the yard). A window keeps the keys pressed in it to
 * itself: the next one would be lost.
 */
function letKeysGo(dialog: HTMLDialogElement): void {
  if (document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement)) document.activeElement.blur();
}

/**
 * The browser only says a window is closed a moment later, and the game puts its things away when it hears it. What the
 * player has just done must find that done: it is said at once, and not a second time.
 */
function sayClosed(dialog: HTMLDialogElement): void {
  dialog.dispatchEvent(new Event('close'));
  dialog.addEventListener('close', event => event.stopImmediatePropagation(), { capture: true, once: true });
}

/**
 * Whoever leaves the game does not watch its windows go. They are gone before it hears that it is left: the pause that comes
 * then takes the focus, which a window still on its way out would keep to itself.
 */
export function closeLeaving(): void {
  for (const [dialog, { end }] of [...goingOut]) {
    end();
    sayClosed(dialog);
  }
}

/** The usual way out: the window dissolves, with its shade. For a window put away by the player, or whose work is done. */
export function closeSoftly(dialog: HTMLDialogElement, then?: () => void): void {
  closeWith(dialog, [{ opacity: 0 }], { seconds: .16, easing: 'ease-out', then });
}

/** What the scene under a window is told by it. */
export interface Under<Answer> {
  /** What was decided, at the press: nothing waits for the window, which is still dissolving over it. */
  decided(answer: Answer): void;
  /** Nothing is left of the window, whether or not anything was decided in it. */
  gone(): void;
}

/**
 * The way out of a window that has had its answer. It takes effect at the press, seen, heard and saved at once, and the
 * window dissolves over it. However fast the hand, it is only given once.
 */
export function closeOnAnswer(dialog: HTMLDialogElement, answer: () => void, then?: () => void): void {
  if (!dialog.open || goingOut.has(dialog)) return;
  answer();
  closeSoftly(dialog, then);
}

/**
 * The same for a question asked over a scene played from the keyboard: the yard, a room, a search. The scene has the focus
 * back before it hears the answer, since it often hands it on, and the browser refuses it to anything under a window. What
 * dissolves is a copy of the window, left in its place. Only for words and buttons: a canvas in it would come out blank.
 */
export function closeThenAnswer(dialog: HTMLDialogElement, answer: () => void): void {
  if (!dialog.open || goingOut.has(dialog)) return;
  const place = dialog.parentElement, copy = calmMotion() ? null : traceOf(dialog);
  dialog.close();
  // The shade is put up as soon as this is over (`softenDialogs`), and the copy right after: over it, not under.
  if (place && copy) queueMicrotask(() => {
    if (!place.isConnected) return;
    place.append(copy);
    copy.showPopover();
    copy.addEventListener('animationend', () => copy.remove());
  });
  answer();
}

/** A window as it is seen, with nothing in it that answers. */
function traceOf(dialog: HTMLDialogElement): HTMLDialogElement | null {
  if (!('popover' in dialog)) return null;
  const { left, top } = dialog.getBoundingClientRect(), pixel = magnified(dialog), copy = dialog.cloneNode(true) as HTMLDialogElement;
  copy.removeAttribute('open');
  copy.classList.add('window-trace');
  copy.popover = 'manual';
  copy.inert = true;
  Object.assign(copy.style, { left: `${left / pixel}px`, top: `${top / pixel}px`, width: `${dialog.offsetWidth}px`, height: `${dialog.offsetHeight}px` });
  return copy;
}

/** For a panel that is not a dialog: called as it leaves, while it is still on the page. */
export function liftShade(panel: Element): void {
  if (panel.isConnected) lift(shadeOf(panel), panel.getBoundingClientRect(), 1);
}

function lift({ colour, image }: Shade, { left, top, width, height }: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, from: number): void {
  if (calmMotion() || from <= 0) return;
  const node = el('div', { class: 'lifted-shade' });
  Object.assign(node.style, {
    left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, backgroundColor: colour, backgroundImage: image,
  });
  // Above any window still open underneath, where the browser lets it.
  if ('popover' in node) node.popover = 'manual';
  document.body.append(node);
  if (node.popover) node.showPopover();

  const since = performance.now();
  const keep = (): void => {
    if (leaving() && performance.now() - since < KEPT_AT_MOST * 1000) requestAnimationFrame(keep);
    // It is seldom quite black itself: kept until the next scene, it goes as that one comes out of the dark.
    else node.animate({ opacity: [from, 0] }, { duration: LIFT * from * 1000, easing: 'ease-out' }).finished.finally(() => node.remove());
  };
  keep();
}
