// What a search board living in its own file may ask of the panel around it (src/scenes/scavenge.ts): the panel
// keeps the clock, the cost, the save and the way an attempt ends, so every board pays and fails the same way.

import type { SearchMove } from '../core/search-progress';
import type { PropName } from './search-props';
import type { Room } from './search-rooms';

export interface SearchDesk {
  readonly board: HTMLElement;
  /** The painted floor of the place being searched. */
  readonly floor: PropName;
  /** What stands around the spot, in the painting of that place, unless it is missing. */
  readonly room: Room | null;
  /** The move a reload brings back, if this attempt was already paid for. */
  readonly resume: SearchMove | undefined;
  /** Minutes this attempt had already lost before the reload. */
  readonly lostBefore: number;
  /** Counts a gesture: pays for the search at the first one. False once the attempt is over. */
  gesture(): boolean;
  /** A button whose press is a gesture. */
  button(label: string, action: () => void): HTMLButtonElement;
  hint(rule: string, stakes: string | HTMLElement, onToggle?: (shown: boolean) => void): void;
  retireHint(): void;
  status(text: string, fumbling: boolean): void;
  /** Lays the next step of the work on the sheet: it grows or shrinks to it instead of jumping. */
  turn(lay: () => void): void;
  progress(move: SearchMove): void;
  /** Loses daylight; answers with the minutes the day really had left to lose. */
  fumble(minutes: number): number;
  /** Called with the seconds since the last frame until the attempt ends. */
  everyFrame(step: (dt: number) => void): void;
  /** Called when the game loses the player's attention. */
  onPause(letGo: () => void): void;
  /** Escape first backs out of an uncommitted gesture. Return false to leave the search. */
  onEscape(cancel: () => boolean): void;
  succeed(): void;
  /**
   * Ends the attempt; `struck` takes the blow before the results are shown. The player sees what their gesture has done
   * before they read what it costs: the board stops there, or plays `after` for as long as it stays up.
   */
  miss(message: string, struck: HTMLElement, ending?: MissEnding): void;
}

export interface MissEnding {
  /** What to do better next time, when it is not the spot's usual advice. */
  readonly advice?: string | undefined;
  /** How what was moving comes to its end. Called with the seconds since the last frame, never with reduced motion. */
  readonly after?: ((dt: number) => void) | undefined;
  /** Puts back what `after` has moved: « Revoir le geste » shows the instant of the miss, not what came of it. */
  readonly before?: (() => void) | undefined;
}
