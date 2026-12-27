import { describe, expect, it } from 'vitest';
import { newGame, retryChapter, settleShed, yardBeforeShed } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { SHED_TIME } from '../src/core/shed-time';
import { fmt, S } from '../src/engine/i18n';
import { shedWhen } from '../src/scenes/shed-clock';

describe('the baker’s reach on Thursday', () => {
  const dawn = { ...newGame(41), phase: 'morning' as const, day: SHED_TIME.night, shed: 'waiting' as const, hoursLeft: 0 };
  it.each([
    [dawn, 'Jour 5 · jeudi · 6 h 50'],
    [{ ...yardBeforeShed(dawn), hoursLeft: 5.75 }, 'Jour 5 · jeudi · 13:15'],
  ] as const)('keeps the original timestamp after a bite, reload and retry', (entry, when) => {
    expect(shedWhen(entry)).toBe(when);
    const result = settleShed(entry, { ending: 'bitten', learned: [], hours: 2 });
    if (!result.ok) throw new Error(result.error.code);
    const lost = deserialize(serialize(result.value))!;
    expect(lost.fate).toBe('bitten');
    expect(fmt(S().end.fate.bitten.text, { when: shedWhen(lost) })).toMatch(when);
    const retry = retryChapter(lost);
    if (!retry.ok) throw new Error(retry.error.code);
    expect(shedWhen(retry.value.state)).toBe(when);
  });
});
