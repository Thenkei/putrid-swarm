// Show desktop requirements before the large download on devices without a fine pointer.

export interface Pointers {
  /** The screen takes fingers. */
  readonly touch: boolean;
  /** Something as precise as a mouse is attached. */
  readonly finePointer: boolean;
  /** Something that can hover is attached. */
  readonly hover: boolean;
}

/** A touch laptop has a trackpad and passes; so does a tablet with a mouse. */
export const touchOnly = (pointers: Pointers): boolean => pointers.touch && !pointers.finePointer && !pointers.hover;

export function readPointers(): Pointers {
  const matches = (query: string): boolean => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      // No media queries: assume a desk, which is what the game is made for.
      return true;
    }
  };
  // Browsers do not agree on how a touch screen is announced: any one of the three will do.
  const touch = (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window || (matches('(any-pointer: coarse)') && !matches('(any-pointer: fine)'));
  return { touch, finePointer: matches('(any-pointer: fine)'), hover: matches('(any-hover: hover)') };
}
