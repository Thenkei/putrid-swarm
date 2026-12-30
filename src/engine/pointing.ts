// One hand, one light. What can be pressed in a place lights up under the pointer, and under the focus once the keyboard
// has led it there. Both can be true at once, of two things: a search closed with Escape gives the focus back to what was
// searched, and the mouse goes on to something else. So whichever moved last leads, and only what it is on is lit. The
// focus itself is never taken away: the next key goes on from where it is.

/** Sent to what may no longer be lit, and to what may be from now on, when the lead changes hands. */
const LED = 'led';
/** Held with another key, or on the way to another window: they move nothing. */
const MODIFIERS: ReadonlySet<string> = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'Shift']);

let keysLead = false;

/** Whether the keyboard leads: the mouse that rests beside a thing warms nothing. */
export const ledByKeys = (): boolean => keysLead;
/** Whether the keyboard leads, and is on this thing or on something of it. */
export const reached = (node: Element): boolean => keysLead && node.matches(':focus-visible, :has(:focus-visible)');
/** Whether the player is on this thing: with the pointer, or with the keyboard while it leads. */
export const pointedAt = (node: Element): boolean => keysLead ? reached(node) : node.matches(':hover');

/** Calls `light` whenever one of them may have changed for this thing. */
export function onPointed(node: Element, light: (event: Event) => void): void {
  for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur', LED]) node.addEventListener(type, light);
}

/**
 * Follows the hand from here on, for every scene. `rests` tells a pointer that has not moved: the page has moved under it.
 * Style sheets read who leads on the document (`data-keys-lead`).
 */
export function followHand(rests: (event: PointerEvent) => boolean): void {
  let moused = false;
  const lead = (keys: boolean): void => {
    if (keysLead === keys) return;
    keysLead = keys;
    document.documentElement.toggleAttribute('data-keys-lead', keys);
    const focused = document.activeElement, hovered = document.querySelectorAll(':hover');
    // The one that has lost the lead is told first: where both write in the same place, what stays is the leader's.
    for (const node of new Set(keys ? [...hovered, focused] : [focused, ...hovered])) node?.dispatchEvent(new Event(LED));
  };
  const point = (event: PointerEvent): void => {
    if (event.type === 'pointermove' && rests(event)) return;
    moused = true;
    lead(false);
  };
  window.addEventListener('pointermove', point, true);
  window.addEventListener('pointerdown', point, true);
  window.addEventListener('keydown', event => { if (!MODIFIERS.has(event.key)) moused = false; }, true);
  // A key does not lead by itself: many only act on what is on screen. It does once the focus moves; so does a reader
  // that moves the focus with no key heard here. A click hands the focus on as well, and leads nowhere.
  window.addEventListener('focusin', () => { if (!moused) lead(true); }, true);
}
