import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/game';
import { journalAfterRetry, recordJournal, restoreJournal } from '../src/core/journal';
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

  it('keeps the player’s words when retrying the night from its evening checkpoint', () => {
    const evening = recordJournal(newGame(11), ['opening']);
    const note = { id: 'ink.2', day: 1, night: true, words: 'Revenir au portail.' };
    const lost = recordJournal({ ...evening, phase: 'night', journal: [...evening.journal!, note] }, ['moon.pact.1']);
    expect(journalAfterRetry(evening, lost).journal).toEqual([...evening.journal!, note]);
  });
});
