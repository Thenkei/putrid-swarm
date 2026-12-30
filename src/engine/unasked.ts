// A sheet the game lays by itself comes under a hand still playing at what it replaces. The next press of that hand, in
// the same place or of the same key, was meant for what has just left: until there has been time to see that something
// else lies there, it does nothing. A hand that goes to a button, or takes another key, has seen the sheet and never waits.

/** By then whoever presses has looked at what is there (ms). */
const LOOKED_AT = 1100;
/** A mouse shakes under a press. Further than this from where it was, it is going somewhere (CSS pixels). */
const STIRRED = 24;

let place: { readonly x: number; readonly y: number } | null = null;
let key = '';
if (typeof window !== 'undefined') {
  for (const type of ['pointermove', 'pointerdown'] as const)
    window.addEventListener(type, ({ clientX: x, clientY: y }) => { place = { x, y }; }, { capture: true, passive: true });
  window.addEventListener('keydown', event => { key = event.code; }, { capture: true, passive: true });
}

/** Call it as the sheet is laid, and only for one the player has not asked for. */
export function unasked(sheet: HTMLElement): void {
  const laid = performance.now(), from = place, last = key;
  const seen = new AbortController(), listening = { capture: true, signal: seen.signal } as const;
  const stray = (same: boolean): boolean => {
    const early = performance.now() - laid < LOOKED_AT;
    if (!early) seen.abort();
    return early && same;
  };
  let pressed = false;
  sheet.addEventListener('mousedown', event => {
    pressed = stray(!!from && Math.hypot(event.clientX - from.x, event.clientY - from.y) < STIRRED);
    // Nor does it take the keys to the button it fell on.
    if (pressed) event.preventDefault();
  }, listening);
  sheet.addEventListener('click', event => {
    if (!pressed) return;
    pressed = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, listening);
  sheet.addEventListener('keydown', event => {
    // Escape leaves the one as it leaves the other, and Tab presses nothing.
    if (event.code !== 'Escape' && event.code !== 'Tab' && stray(event.code === last)) event.preventDefault();
  }, listening);
}
