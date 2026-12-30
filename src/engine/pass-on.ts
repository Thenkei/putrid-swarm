// A window on its way out (shade.ts) still lies over the page, and the browser addresses to nobody what the player does
// meanwhile. The window is closed on the spot, and what they did is told again to whom it was meant for: a quick hand
// loses neither a key nor a click to a picture that is leaving. Call these once the window is closed.

/** The focus is back on what lay under the window, which may be another window, listening to its own keys. */
export function passKey(event: KeyboardEvent): void {
  const under = document.activeElement;
  // Someone who listens to the whole page has answered it already, or it goes to the right place by itself.
  if (event.defaultPrevented || !under || (under === event.target && under !== document.body)) return;
  // With the focus nowhere the page hears it as it is, except for the notebook: its key is heard first of all, before the
  // window over its button was closed. So the page is told again, and once only.
  event.stopImmediatePropagation();
  if (!under.dispatchEvent(new KeyboardEvent(event.type, event))) event.preventDefault();
  else if (event.code === 'Space' && !event.repeat) pressOnRelease(under);
}

const PRESSED_BY_SPACE = 'button, summary, input:is([type=button], [type=checkbox], [type=radio])';

/**
 * The space bar presses a button as it is let go, but the browser only does it for a key it saw go down on that button
 * itself. (Enter needs no help: it presses with the character, which the browser already addresses to the button.)
 */
function pressOnRelease(under: Element): void {
  if (!(under instanceof HTMLElement) || !under.matches(PRESSED_BY_SPACE)) return;
  const held = new AbortController();
  // Let go in another application, it is never heard of again.
  window.addEventListener('blur', () => held.abort(), { signal: held.signal });
  window.addEventListener('keyup', up => {
    if (up.code !== 'Space') return;
    held.abort();
    // Once everyone has heard it: a scene may have kept the key for itself. The focus gone elsewhere, nothing is pressed.
    if (up.target === under) setTimeout(() => { if (!up.defaultPrevented) under.click(); });
  }, { capture: true, signal: held.signal });
}

/** A press, then the click that comes of it. */
export function passPress(event: PointerEvent): void {
  const pressed = document.elementFromPoint(event.clientX, event.clientY);
  if (!pressed || pressed === event.target) return;
  event.stopImmediatePropagation();
  pressed.dispatchEvent(new PointerEvent(event.type, event));

  // Nor does it know what was pressed when the button is let go. Only this click is concerned, if there is one.
  const press = new AbortController(), listening = { capture: true, signal: press.signal } as const;
  window.addEventListener('pointerdown', () => press.abort(), listening);
  window.addEventListener('click', click => {
    press.abort();
    const clicked = shared(pressed, document.elementFromPoint(click.clientX, click.clientY));
    if (!clicked || clicked.contains(click.target as Node)) return;
    click.stopImmediatePropagation();
    if (!clicked.dispatchEvent(new PointerEvent(click.type, click))) click.preventDefault();
  }, listening);
}

/** What was clicked, for the browser: the smallest thing that holds both where the button went down and where it came up. */
function shared(pressed: Element, released: Element | null): Element | null {
  let holder: Element | null = pressed;
  while (holder && !holder.contains(released)) holder = holder.parentElement;
  return released && holder;
}
