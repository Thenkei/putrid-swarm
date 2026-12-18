import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/game';
import { journalAfterRetry, recordJournal, restoreJournal, writeNote } from '../src/core/journal';
import { serialize, deserialize } from '../src/core/save';

describe('the pages Hugo writes', () => {
  it('keeps discoveries where they happened, in reading order, across midnight and reloads', () => {
    const first = recordJournal(newGame(54), ['opening','menu.clue']);
    const note = { id: 'ink.2', day: 1, night: false, words: 'Ma piste à moi.' };
    const night = recordJournal({ ...first, journal: [...first.journal!, note], phase: 'night' }, ['opening','menu.first','menu.clue']);
    const dawn = recordJournal({ ...night, phase: 'morning' }, ['menu.first','radio.look.0','menu.clue']);
    expect(dawn.journal).toEqual([
      { id: 'opening', day: 1, night: false }, { id: 'menu.clue', day: 1, night: false },
      note, { id: 'menu.first', day: 1, night: true }, { id: 'radio.look.0', day: 2, night: false },
    ]);
    expect(deserialize(serialize(dawn))?.journal).toEqual(dawn.journal);
    expect(recordJournal(dawn, ['menu.first','menu.clue'])).toBe(dawn);
  });

  it('keeps undated evidence from old saves and dates the next discovery normally', () => {
    const { journal: _journal, ...old } = newGame(12);
    const recovered = recordJournal({ ...old, day: 4 }, ['opening','menu.first']);
    const next = recordJournal(recovered, ['menu.first','menu.clue']);
    expect(next.journal?.map(l => [l.id,l.day])).toEqual([['opening',1],['menu.first',0],['menu.clue',4]]);
    expect(restoreJournal([null, { id: 'ink.1', day: 2, night: false, words: {} }, ...next.journal!, next.journal![0]])).toEqual(next.journal);
  });

  it('edits the right line in place and keeps edits and deletions when returning to an older checkpoint', () => {
    const first = recordJournal(newGame(55), ['opening']);
    const line = { id: 'ink.1', day: 1, night: false };
    const before = writeNote(first, line, 'Au garage');
    const changed = writeNote({ ...before, day: 2 }, { ...line, day: 2 }, 'Avant 14 h');
    expect(changed.journal?.at(-1)).toEqual({ ...line, words: 'Avant 14 h' });
    expect(before.journal?.at(-1)?.words).toEqual('Au garage');
    expect(journalAfterRetry(before, changed).journal).toEqual(changed.journal);
    const erased = writeNote(changed, line, '');
    expect(journalAfterRetry(before, erased).journal).toEqual(first.journal);
    expect(writeNote(erased, line, '')).toBe(erased);
    expect(writeNote(erased, first.journal![0]!, 'override')).toBe(erased);
  });

  it('keeps the player’s words when retrying the night from its evening checkpoint', () => {
    const evening = recordJournal(newGame(11), ['opening']);
    const note = { id: 'ink.2', day: 1, night: true, words: 'Revenir au portail.' };
    const lost = recordJournal({ ...evening, phase: 'night', journal: [...evening.journal!, note] }, ['moon.pact.1']);
    expect(journalAfterRetry(evening, lost).journal).toEqual([...evening.journal!, note]);
  });
});
