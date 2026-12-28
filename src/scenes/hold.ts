import './hold.css';

/** Something the player keeps hold of: a line, a pin, or their own hand going in somewhere. */
export interface Grip {
  /** Whether it is held at this moment. */
  readonly held: () => boolean;
  readonly take: () => void;
  readonly letGo: () => void;
}

/** Only the pointer that took a handle can release it. Two-handed controls can each have their own finger. */
export function pressed(
  handle: HTMLElement | SVGElement, take: (event: PointerEvent) => void, letGo: (event: PointerEvent) => void,
  { twoHanded = false } = {},
): void {
  let owner: number | null = null;
  handle.addEventListener('pointerdown', down => {
    const event = down as PointerEvent;
    if (owner !== null || event.button !== 0 || (!event.isPrimary && !twoHanded)) return;
    handle.setPointerCapture(event.pointerId);
    owner = event.pointerId;
    take(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, up => {
    const event = up as PointerEvent;
    if (owner !== event.pointerId) return;
    owner = null;
    letGo(event);
  });
  handle.addEventListener('contextmenu', event => event.preventDefault());
  // Letting go can end the search. The tap a touch screen makes of it would then land on the room behind, and open
  // whatever lies there.
  handle.addEventListener('touchend', event => event.preventDefault());
}

/** Held right where it is seen; `take` is told where the picture was pressed. */
export function holdInPicture(
  picture: SVGElement, take: (event: PointerEvent) => void, letGo: () => void, options?: { twoHanded?: boolean },
): void {
  picture.classList.add('hold-scene');
  pressed(picture, take, letGo, options);
  // Pressing the picture must neither take the focus from a button, which would let go, nor drag a painting away.
  picture.addEventListener('mousedown', event => event.preventDefault());
}

/**
 * Held by its button, with a pointer or with Space and Enter.
 * Looking away lets go: nothing goes on being held behind the player's back.
 */
export function holdByButton(button: HTMLButtonElement, { held, take, letGo }: Grip): void {
  button.classList.add('hold-button');
  // Pointerdown on a new pin precedes blur on the old one. Only release this button's own grip.
  const release = (): void => { if (held()) letGo(); };
  pressed(button, take, release);
  button.addEventListener('blur', release);
  button.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) take();
  });
  button.addEventListener('keyup', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    release();
  });
  // A press that comes without a pointer or a key is a screen reader's: it cannot be held, so it takes hold, then lets go.
  button.addEventListener('click', event => {
    if (event.detail === 0) (held() ? letGo : take)();
  });
}

/** One thing to hold, by its button or in the picture. */
export function holdable(button: HTMLButtonElement, picture: SVGElement, grip: Grip): void {
  holdByButton(button, grip);
  holdInPicture(picture, grip.take, grip.letGo);
}

/** Says on the button itself, for the eye and for a reader, whether it is being held. */
export function showHeld(button: HTMLButtonElement, held: boolean): void {
  button.classList.toggle('held', held);
  button.setAttribute('aria-pressed', String(held));
}
