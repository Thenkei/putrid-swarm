import { RESOURCE_IDS, type Cost } from '../core/types';
import { en } from '../i18n/en';
import { fr, type Strings } from '../i18n/fr';

export type Lang = 'fr' | 'en';

/**
 * French sets a space inside its quotes and before its marks of two parts. The browser ends a line at any plain one, and
 * left « alone there or began the next line with a question mark: these hold on to the words. Every French text of the
 * game comes through here, whichever way it was typed.
 */
const setMarks = (french: string): string => french.replace(/« /g, '«\u00a0').replace(/ (?=[»!?:;%])/g, '\u00a0');

const typeset = <T>(value: T): T => (typeof value === 'string' ? setMarks(value)
  : Array.isArray(value) ? value.map(typeset)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, typeset(entry)]))
  : value) as T;

const TABLES: Readonly<Record<Lang, Strings>> = { fr: typeset(fr), en };
const STORAGE_KEY = 'putrid-swarm.lang';

let current: Lang = 'fr';

export function initLang(): Lang {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the default still applies.
  }
  if (stored === 'fr' || stored === 'en') current = stored;
  else current = navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  document.documentElement.lang = current;
  return current;
}

export function setLang(lang: Lang): void {
  current = lang;
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Non-fatal: the choice simply will not survive a reload.
  }
}

export const getLang = (): Lang => current;

export const line = (french: string, english: string): string => current === 'fr' ? setMarks(french) : english;

/** Typed access to the whole table, for structured lookups (`S().device[type].name`). */
export const S = (): Strings => TABLES[current];

export function describeCost(cost: Cost): string {
  return RESOURCE_IDS.filter((id) => (cost[id] ?? 0) > 0)
    .map((id) => `${cost[id]} ${isSingular(cost[id] ?? 0) ? S().resOne[id] : S().res[id].toLowerCase()}`)
    .join(', ');
}

/** French counts zero and one as singular; English only one. */
export const isSingular = (n: number): boolean => (current === 'fr' ? Math.abs(n) < 2 : n === 1);

/** Fills `{name}` placeholders, and picks a word by number with `{n:pièce|pièces}`. */
export function fmt(template: string, params: Readonly<Record<string, string | number>> = {}): string {
  return template
    .replace(/\{(\w+):([^|}]*)\|([^}]*)\}/g, (match, key: string, one: string, many: string) => (key in params ? (isSingular(Number(params[key])) ? one : many) : match))
    .replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

/** A localized decimal for measurements such as seconds or distance. */
export function decimalLabel(value: number): string {
  const text = String(Math.round(value * 100) / 100);
  return current === 'fr' ? text.replace('.', ',') : text;
}

/** Fractional damage must never make a surviving defense look destroyed. */
export function healthLabel(hp: number): string {
  return hp > 0 && hp < .01 ? '< ' + decimalLabel(.01) : decimalLabel(hp);
}

/** A daylight budget or travel duration, distinct from a clock time such as 10:15. */
export function durationLabel(hours: number): string {
  const total = Math.round(hours * 60);
  const whole = Math.floor(total / 60);
  const minutes = total % 60;
  if (!whole) return `${minutes} min`;
  const hourPart = current === 'fr' ? `${whole} h` : `${whole}h`;
  if (!minutes) return hourPart;
  // French writes the minutes after an hour in two figures, as it does the time: 2 h 08.
  return current === 'fr' ? `${hourPart} ${String(minutes).padStart(2, '0')}` : `${hourPart} ${minutes}m`;
}

export function daylightLabel(hours: number): string {
  return Math.round(hours * 60) <= 0 ? S().map.dusk : fmt(S().day.hoursLeft, { duration: durationLabel(hours) });
}
