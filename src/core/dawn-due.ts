// The mark of a seventh dawn that has yet to be lived. It stands apart from core/finale.ts, which leads back to core/game.ts
// by way of the endings: game.ts sets the mark, and must not import its way round to itself.

import type { GameState } from './types';

/**
 * Set as the seventh night is held, until the song starts or its scene is left from the pause menu. A page closed or
 * reloaded in between comes back to that dawn: the end screen would speak of a song nobody was given the time to play.
 */
export const DAWN_DUE_FLAG = 'finale.due';

/** The run as the seventh night leaves it, its last scene still to be lived. */
export const owedDawn = <T extends Pick<GameState, 'flags'>>(state: T): T => ({ ...state, flags: { ...state.flags, [DAWN_DUE_FLAG]: 1 } });

/** The last scene of a run that is over has yet to be lived. */
export const dawnDue = (state: Pick<GameState, 'phase' | 'flags'>): boolean => state.phase === 'held' && Boolean(state.flags[DAWN_DUE_FLAG]);
