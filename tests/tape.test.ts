import { describe, expect, it } from 'vitest';
import { markEpic } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { sleeveKept, sleeveSeen } from '../src/core/tape';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

describe('the NUIT IV tape', () => {
  it('keeps the sleeve off the desk and out of mind in a save that never met it', () => {
    const state = deserialize(serialize(newGame(4)))!;
    expect(sleeveKept(state)).toBe(false);
    expect(sleeveSeen(state)).toBe(false);
  });

  it('does not count the dispatch slip as a look at the sleeve', () => {
    const slip = markEpic(markEpic(newGame(4), 'notes.vhs', 1), 'examined.vhs', 1);
    expect(sleeveSeen(slip)).toBe(false);
    expect(sleeveKept(slip)).toBe(false);
  });

  it('remembers a sleeve that was looked at and left on the parcel', () => {
    const looked = markEpic(markEpic(newGame(4), 'notes.vhs', 3), 'examined.vhs', 1);
    expect(sleeveSeen(looked)).toBe(true);
    expect(sleeveKept(looked)).toBe(false);
    expect(sleeveSeen(markEpic(newGame(4), 'examined.vhs', 2))).toBe(true);
  });

  it('puts a pocketed sleeve beside the tape', () => {
    const kept = markEpic(newGame(4), 'vhs');
    expect(sleeveKept(kept)).toBe(true);
    expect(sleeveSeen(kept)).toBe(true);
  });

  it('files the note about the double on the tape page, before the knocking', () => {
    const played = markEpic(markEpic(newGame(4), 'found.knock'), 'found.stuntDouble');
    const tape = discoveredEvidence(played).filter(f => f.page === 'vhs');
    expect(tape).toHaveLength(2);
    expect(tape[0]!.text).toContain('Cachet double');
    expect(discoveredEvidence(markEpic(newGame(4), 'found.knock')).filter(f => f.page === 'vhs')).toHaveLength(1);
  });

  it('prints the label from the picture it was read on', () => {
    const read = markEpic(newGame(4), 'found.rewind');
    const print = (state: typeof read) => discoveredEvidence(state).find(f => f.page === 'vhs')!.picture!;
    expect(print(read).url).toContain('epic-vhs-tape');
    expect(print(markEpic(read, 'vhs')).url).toContain('epic-vhs-signed');
    // Both prints stay inside their painting.
    for (const { crop } of [print(read), print(markEpic(read, 'vhs'))]) {
      const [x, y, w, h] = crop!;
      expect(x + w).toBeLessThanOrEqual(1);
      expect(y + h).toBeLessThanOrEqual(1);
    }
  });
});
