import { afterEach, describe, expect, it, vi } from 'vitest';
import { durationLabel, setLang } from '../src/engine/i18n';

describe('a duration in words', () => {
  afterEach(() => { vi.stubGlobal('document', { documentElement: {} }); setLang('fr'); vi.unstubAllGlobals(); });

  it.each([
    ['fr', [[8, '8 min'], [45, '45 min'], [60, '1 h'], [128, '2 h 08'], [143, '2 h 23']]],
    ['en', [[8, '8 min'], [45, '45 min'], [60, '1h'], [128, '2h 8m'], [143, '2h 23m']]],
  ] as const)('writes the minutes after an hour the way %s does', (lang, cases) => {
    vi.stubGlobal('document', { documentElement: {} });
    setLang(lang);
    expect(cases.map(([minutes]) => durationLabel(minutes / 60))).toEqual(cases.map(([, words]) => words));
  });
});
