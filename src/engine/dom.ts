// Minimal DOM builder for the HUD. Scenes own a root element and drop it on exit.

import { calmMotion } from './motion';

type Child = Node | string | null | undefined | false;

export interface ElProps {
  class?: string;
  text?: string;
  html?: string;
  title?: string;
  style?: Partial<CSSStyleDeclaration>;
  disabled?: boolean;
  onClick?: (event: MouseEvent) => void;
  onEnter?: (event: MouseEvent) => void;
  onLeave?: (event: MouseEvent) => void;
  data?: Readonly<Record<string, string>>;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: ElProps = {}, children: readonly Child[] = []): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.html !== undefined) node.innerHTML = props.html;
  if (props.title) node.title = props.title;
  if (props.style) Object.assign(node.style, props.style);
  if (props.disabled && 'disabled' in node) (node as HTMLButtonElement).disabled = true;
  const target: HTMLElement = node;
  if (props.onClick) target.addEventListener('click', props.onClick);
  if (props.onEnter) target.addEventListener('mouseenter', props.onEnter);
  if (props.onLeave) target.addEventListener('mouseleave', props.onLeave);
  if (props.data) for (const [key, value] of Object.entries(props.data)) node.dataset[key] = value;
  for (const child of children) if (child) node.append(child);
  return node;
}

/**
 * How many pixels of the screen one of `node` is worth. A window grows with a large screen (styles.css, `--magnify`): the
 * pixels it is given, those it measures itself in and those it scrolls by are these larger ones, while the pointer and
 * getBoundingClientRect go on counting in those of the screen.
 */
export const magnified = (node: Element): number => node.currentCSSZoom || 1;

/** How long a panel takes to leave, as `.put-away` draws it (seconds). */
const PUT_AWAY = 0.15;

/** Takes a panel off the screen. It leaves the page once its closing movement is over, and answers to nothing meanwhile. */
export function putAway(panel: HTMLElement): void {
  if (calmMotion() || !panel.isConnected) return panel.remove();
  panel.inert = true;
  panel.classList.add('put-away');
  // Its movement starts with the next picture: a moment more, or it would be cut before its end.
  window.setTimeout(() => panel.remove(), (PUT_AWAY + .04) * 1000);
}

/** For a panel that can be asked for again while it is still leaving `place`: it comes back alone, never beside itself. */
export function bringBack(place: HTMLElement, panel: HTMLElement): void {
  for (const leaving of place.querySelectorAll(':scope > .put-away')) leaving.remove();
  place.append(panel);
}

/**
 * A picture that is played takes the keys as it comes on screen. The ring round what has them shows where Tab has led:
 * here the game has given them, and nothing is drawn round the picture (`has-keys`) until Tab comes back to it.
 */
export function giveKeys(picture: HTMLElement): void {
  if (document.activeElement === picture) return;
  const gone = (): void => {
    // The window has lost the focus, not the picture in it.
    if (document.activeElement === picture) return;
    picture.classList.remove('has-keys');
    picture.removeEventListener('blur', gone);
  };
  picture.classList.add('has-keys');
  picture.addEventListener('blur', gone);
  picture.focus({ preventScroll: true });
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Let the arrows choose a side without overriding native Space, Enter or Tab. */
export function choiceRow(left: HTMLButtonElement, right: HTMLButtonElement): HTMLDivElement {
  const row = el('div', { class: 'row' }, [left, right]);
  row.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'ArrowLeft') left.focus();
    else if (event.code === 'ArrowRight') right.focus();
    else return;
    event.preventDefault();
  });
  return row;
}

/** Keep Tab inside an open dialog. Leaving the game window also pauses play. */
export function keepTab(panel: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const stops = Array.from(panel.querySelectorAll<HTMLElement>('button:enabled, input:enabled, [tabindex="0"]'))
    .filter(node => node.getClientRects().length > 0);
  const first = stops[0], last = stops.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
  if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}
