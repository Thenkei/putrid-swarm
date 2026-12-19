import type { GameState, JournalLine } from './types';

export function journalDate(state: GameState) {
  const dawn = state.phase === 'morning' || state.phase === 'held';
  return { day: state.day + Number(dawn), night: state.phase === 'night' };
}

/** Only discoveries made since the last state change get today's date. Old checkpoints have no order to recover. */
export function recordJournal(state: GameState, ids: readonly string[]): GameState {
  const lines = state.journal ?? [];
  const known = new Set(lines.map(line => line.id));
  const additions: JournalLine[] = [];
  const date = state.journal ? journalDate(state) : { day: 0, night: false };
  for (const id of ids) {
    if (known.has(id)) continue;
    known.add(id);
    additions.push({ id, ...(id === 'opening' ? { day: 1, night: false } : date) });
  }
  return additions.length || !state.journal ? { ...state, journal: [...lines, ...additions] } : state;
}

export function restoreJournal(value: unknown): JournalLine[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  return value.filter((line): line is JournalLine => {
    if (!line || typeof line.id !== 'string' || seen.has(line.id) || !Number.isInteger(line.day) ||
        line.day < 0 || line.day > 8 || typeof line.night !== 'boolean') return false;
    if (line.id.startsWith('ink.') ? typeof line.words !== 'string' : line.words !== undefined) return false;
    seen.add(line.id);
    return true;
  });
}

/** Each written line belongs to its original page, even after going back in time. */
export function writeNote(state: GameState, line: JournalLine, words: string): GameState {
  if (!line.id.startsWith('ink.')) return state;
  const before = state.journal ?? [];
  const index = before.findIndex(l => l.id === line.id);
  if (index < 0 && !words) return state;
  const journal = [...before];
  if (index < 0) journal.push({ ...line, words });
  else if (!words) journal.splice(index, 1);
  else journal[index] = { ...before[index]!, words };
  return { ...state, journal };
}

/** Replaying the evening rolls its discoveries back, but keeps what the player wrote or edited by hand. */
export function journalAfterRetry(evening: GameState, lost: GameState): GameState {
  if (!lost.journal) return evening;
  const facts = new Set(evening.journal?.filter(l => l.words === undefined).map(l => l.id));
  const journal = lost.journal.filter(l => l.words !== undefined || facts.has(l.id));
  return { ...evening, journal };
}
