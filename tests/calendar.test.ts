import { describe, expect, it } from 'vitest';
import { WEEKDAYS, weekdayOf } from '../src/core/calendar';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

describe('the week of the run', () => {
  it('starts on a Sunday and comes back to one at the dawn after the seventh night', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(weekdayOf)).toEqual(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']);
  });

  it('names each day in French and in English', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((day) => fr.weekday[weekdayOf(day)])).toEqual(['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((day) => en.weekday[weekdayOf(day)])).toEqual(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    for (const day of WEEKDAYS) expect(fr.weekday[day] && en.weekday[day]).toBeTruthy();
  });

  it('keeps counting past one week, and gives a day for a number that makes no sense', () => {
    expect(weekdayOf(15)).toBe('sunday');
    expect(weekdayOf(10)).toBe('tuesday');
    expect(weekdayOf(0)).toBe('saturday');
    expect(weekdayOf(-6)).toBe('sunday');
    expect(weekdayOf(3.7)).toBe('tuesday');
  });

  it('is what the day title is written with', () => {
    expect(fr.day.day).toBe('Jour {n} · {weekday}');
    expect(en.day.day).toBe('Day {n} · {weekday}');
  });

  it('is on the morning chapter cards too, between the day and the hour', () => {
    expect([fr.orchard.when, fr.shed.when, fr.radio.when]).toEqual(['Jour {n} · {weekday} · 7 h 10', 'Jour {n} · {weekday} · 6 h 50', 'Jour {n} · {weekday} · 6 h 40']);
    for (const table of [fr, en]) for (const when of [table.orchard.when, table.shed.when, table.radio.when]) expect(when).toMatch(/\{n\} · \{weekday\} · \d/);
  });
});
