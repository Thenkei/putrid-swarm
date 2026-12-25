import './hold.css';

/** Something the player keeps hold of: a line, or their own hand going in somewhere. */
export interface Grip {
  /** Whether it is held at this moment. */
  readonly held: () => boolean;
  readonly take: () => void;
  readonly letGo: () => void;
}

/**
 * Held by its button, with a pointer or with Space and Enter, or right where it is seen in `picture`.
 * Looking away lets go: nothing goes on being held behind the player's back.
 */
export function holdable(button: HTMLButtonElement, picture: SVGElement, { held, take, letGo }: Grip): void {
  button.classList.add('hold-button');
  picture.classList.add('hold-scene');
  for (const handle of [button, picture] as readonly (HTMLElement | SVGElement)[]) {
    handle.addEventListener('pointerdown', event => {
      const { button: which, pointerId } = event as PointerEvent;
      if (which !== 0) return;
      handle.setPointerCapture(pointerId);
      take();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, letGo);
    handle.addEventListener('contextmenu', event => event.preventDefault());
  }
  // Pressing the picture must neither take the focus from the button, which would let go, nor drag a painting away.
  picture.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('blur', letGo);
  button.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) take();
  });
  button.addEventListener('keyup', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    letGo();
  });
  // A press that comes without a pointer or a key is a screen reader's: it cannot be held, so it takes hold, then lets go.
  button.addEventListener('click', event => {
    if (event.detail === 0) (held() ? letGo : take)();
  });
}

/** Says on the button itself, for the eye and for a reader, whether it is being held. */
export function showHeld(button: HTMLButtonElement, held: boolean): void {
  button.classList.toggle('held', held);
  button.setAttribute('aria-pressed', String(held));
}
