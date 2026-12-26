import { afterEach, describe, expect, it, vi } from 'vitest';
import { chiefReport } from '../src/core/chief-report';
import { breakSeal, rackParcels, readRegister, registerRead } from '../src/core/crossbow-search';
import { BOSS_NIGHT, DAY_HOURS, LOCATIONS } from '../src/core/data/locations';
import { arriveHome, concludeNight, leaveLocation, newGame, prepareSearch, travelTo } from '../src/core/game';
import { TOW_TRUCK_HOUR } from '../src/core/mechanic-hours';
import { mechanicInvoice, mechanicShellsBilled, pinnedInvoice } from '../src/core/mechanic-invoice';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import {
  GAUGE_STRAY_HOURS, SHELL_PLACES, bookRead, bookReadable, bookShowsHugoLine, boxNoted, canStrayGauge, gaugeMinutes, gaugeStrayed, hullCount,
  hullPocketed, hullsWaiting, isShellPlace, ledgerSetBeside, markGaugeStrayed, pocketHull, readBook, readSeizure,
  registerNotesMissingShells, seizureRead, shellBoxIndex, shellBoxSearched, shellLead, shellLeadLeftBehind, shellsOnChiefReport,
  showsShellsOnMap, strayGauge, trailRead, type ShellPlace,
} from '../src/core/shell-trail';
import { SHELLS, gunFirstFired, lockerShellsTaken, shellsOf, withGunFired } from '../src/core/shells';
import type { GameState, LocationId, NightReport, Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';
import { daybreakOf, offersDayAgain, rememberDaybreak } from '../src/scenes/day-retry';
import { notebookEntries, recordDiscoveries } from '../src/scenes/notebook-entries';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const on = (day: number, state: GameState = newGame(31)): GameState =>
  ({ ...state, day, phase: 'day', where: 'home', outing: null, encounter: null, hoursLeft: DAY_HOURS });
const at = (place: LocationId, day: number, state: GameState = newGame(31)): GameState => unwrap(travelTo(on(day, state), place)).state;
/** The box of `place` taken on `day`, Hugo still standing there. */
const boxTaken = (place: ShellPlace, day: number, state: GameState = newGame(31), finish: 'clean' | 'rough' | 'plain' = 'clean') =>
  unwrap(prepareSearch(at(place, day, state), shellBoxIndex(place))).graded(finish);
const home = (state: GameState): GameState => unwrap(arriveHome(unwrap(leaveLocation(state)).state)).state;

const report = (night: number, extra: Partial<NightReport> = {}): NightReport => ({
  night, survived: true, kills: {}, breaches: 0, houseDamage: 0, devicesBroken: 0, barricadeDamage: { portail: 0, grange: 0, arriere: 0, verger: 0 },
  triggers: 0, autoTriggers: 0, bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, ...extra,
});
/** The morning after `night`, on which the gun fired `fired` times. */
const dawnAfter = (night: number, fired: number, state: GameState = newGame(31)): GameState =>
  ({ ...state, day: night, phase: 'morning', where: 'home', lastNight: report(night, fired ? { shellsFired: fired } : {}), flags: withGunFired(state.flags, night, fired) });
/** The day that morning opens onto. */
const dayAfter = (morning: GameState): GameState => on(morning.day + 1, morning);

describe('the counts the trail leaves alone', () => {
  it('starts with a box of twenty-five and three bought singly, as the sales book has it', () => {
    expect(SHELLS.start).toBe(28);
    expect(SHELLS.start).toBe(25 + 3);
    expect(fr.shellTrail.book.lines[2]).toBe('Hugo, ch. du lavoir. 1 boîte cal. 12, plus 3 à l’unité. Payé.');
    expect(en.shellTrail.book.lines[2]).toMatch(/1 box.*3 singles/);
  });

  it('finds as many as before in the three places, and nowhere else', () => {
    expect(SHELL_PLACES.map(place => LOCATIONS[place].spots[shellBoxIndex(place)]!.shells)).toEqual([[2, 3], [2, 3], [3, 4]]);
    const holding = Object.values(LOCATIONS).flatMap(location => location.spots.filter(spot => spot.shells).map(spot => `${location.id}.${spot.key}`));
    // A fourth source would have no trail to it, and its cartridge would never show on the map.
    expect(holding.sort()).toEqual(SHELL_PLACES.map(place => `${place}.${LOCATIONS[place].spots[shellBoxIndex(place)]!.key}`).sort());
    expect(boxTaken('hardware', 1).shells).toBe(3);
    expect(boxTaken('hardware', 1, newGame(31), 'rough').shells).toBe(2);
    expect(boxTaken('police', 3).shells).toBe(4);
    expect(Object.keys(LOCATIONS).filter(id => isShellPlace(id as LocationId))).toEqual(['garage', 'hardware', 'police']);
  });
});

describe('the hulls in the corridor', () => {
  it('are kept from the first night the gun fires, by the night itself', () => {
    const evening: GameState = { ...newGame(31), day: 3, phase: 'night', hoursLeft: 0 };
    const quiet = new NightSim(3, evening.yard, evening.seed);
    const fired = { report: () => ({ ...quiet.report(), survived: true, shellsFired: 4 }), toYard: quiet.toYard.bind(quiet) } as unknown as NightSim;
    const still = { report: () => ({ ...quiet.report(), survived: true }), toYard: quiet.toYard.bind(quiet) } as unknown as NightSim;
    expect(gunFirstFired(concludeNight(evening, still))).toBe(0);
    const morning = concludeNight(evening, fired);
    expect(gunFirstFired(morning)).toBe(3);
    expect(shellsOf(morning)).toBe(SHELLS.start - 4);
    // A later night does not move it.
    expect(withGunFired(morning.flags, 5, 2)).toBe(morning.flags);
    // A save from before it was kept only knows of last night.
    expect(gunFirstFired({ flags: {}, lastNight: report(4, { shellsFired: 1 }) })).toBe(4);
    expect(gunFirstFired({ flags: {}, lastNight: report(4) })).toBe(0);
  });

  it('wait from the morning after, and every morning until one is pocketed', () => {
    expect(hullsWaiting(dawnAfter(2, 0))).toBe(false);
    const morning = dawnAfter(2, 3);
    expect(hullsWaiting(morning)).toBe(true);
    expect(hullCount(morning)).toBe(3);
    expect(hullsWaiting(dayAfter(morning))).toBe(true);
    // Left shut: they are still there two mornings later, and no longer counted.
    const later = dawnAfter(4, 0, dayAfter(morning));
    expect(hullsWaiting(later)).toBe(true);
    expect(hullCount(later)).toBe(0);
    const pocketed = pocketHull(later);
    expect(hullPocketed(pocketed)).toBe(true);
    expect(hullsWaiting(pocketed)).toBe(false);
    expect(pocketHull(pocketed)).toBe(pocketed);
    expect(hullPocketed(deserialize(serialize(pocketed))!)).toBe(true);
    // Nothing to pocket where nothing was fired.
    expect(pocketHull(dawnAfter(3, 0))).toEqual(dawnAfter(3, 0));
  });

  it('are held back at the dawn of day 2, whose report already has its two new sheets', () => {
    const dawn2 = dawnAfter(1, 2);
    expect(hullsWaiting(dawn2)).toBe(false);
    expect(hullsWaiting(dayAfter(dawn2))).toBe(false);
    expect(pocketHull(dawn2)).toBe(dawn2);
    // The next morning has them, though that night may have fired nothing.
    const dawn3 = dawnAfter(2, 0, dayAfter(dawn2));
    expect(hullsWaiting(dawn3)).toBe(true);
    expect(hullCount(dawn3)).toBe(0);
  });

  it('give the hardware shop its lead, and nothing else', () => {
    const pocketed = dayAfter(pocketHull(dawnAfter(2, 3)));
    expect(SHELL_PLACES.map(place => shellLead(pocketed, place))).toEqual([true, false, false]);
  });
});

describe('the sales book on the hardware shop’s counter', () => {
  it('is read for free at the hardware shop, from day 1, and kept once', () => {
    expect(bookReadable(on(1))).toBe(false);
    expect(readBook(on(1))).toEqual(on(1));
    const shop = at('hardware', 1);
    expect(bookReadable(shop)).toBe(true);
    const read = readBook(shop);
    expect(bookRead(read)).toBe(true);
    expect(read.hoursLeft).toBe(shop.hoursLeft);
    expect(readBook(read)).toBe(read);
    expect(bookRead(deserialize(serialize(read))!)).toBe(true);
    expect(bookReadable(at('garage', 1))).toBe(false);
  });

  it('leads to its own drawer and to Gérard’s locker', () => {
    const read = readBook(at('hardware', 1));
    expect(SHELL_PLACES.map(place => shellLead(read, place))).toEqual([true, true, false]);
  });

  it('carries Hugo’s own line on a later visit than the one he took the box on', () => {
    const taken = boxTaken('hardware', 1).state;
    expect(boxNoted(taken)).toBe(true);
    expect(bookShowsHugoLine(taken)).toBe(false);
    const back = at('hardware', 2, home(taken));
    expect(bookShowsHugoLine(back)).toBe(true);
    // A box somebody else emptied, or one taken before the book was kept, is nobody's line.
    const looted: GameState = { ...newGame(31), locations: { ...newGame(31).locations, hardware: { ...newGame(31).locations.hardware, searched: [shellBoxIndex('hardware')], visits: 3 } } };
    expect(boxNoted(looted)).toBe(false);
    expect(bookShowsHugoLine(looted)).toBe(false);
  });
});

describe('the cartridge on the village map', () => {
  it('shows on a place’s card only once its trail has been read, and until its box is taken', () => {
    const fresh = on(3);
    expect((Object.keys(LOCATIONS) as LocationId[]).filter(id => showsShellsOnMap(fresh, id))).toEqual([]);
    const hull = dayAfter(pocketHull(dawnAfter(2, 1)));
    expect((Object.keys(LOCATIONS) as LocationId[]).filter(id => showsShellsOnMap(hull, id))).toEqual(['hardware']);
    const book = on(3, readBook(at('hardware', 3, hull)));
    expect((Object.keys(LOCATIONS) as LocationId[]).filter(id => showsShellsOnMap(book, id))).toEqual(['garage', 'hardware']);
    const register = on(3, readSeizure(at('police', 3, book)));
    expect((Object.keys(LOCATIONS) as LocationId[]).filter(id => showsShellsOnMap(register, id))).toEqual(['garage', 'hardware', 'police']);
    const emptied = on(3, boxTaken('garage', 3, register).state);
    expect(showsShellsOnMap(emptied, 'garage')).toBe(false);
    expect(shellBoxSearched(emptied, 'garage')).toBe(true);
    expect(trailRead(emptied, 'garage')).toBe(true);
    expect(showsShellsOnMap(register, 'grocery')).toBe(false);
  });
});

describe('the two boxes in the till’s drawer', () => {
  it('takes a quarter of an hour for the red ones, once, and gives nothing', () => {
    expect(GAUGE_STRAY_HOURS).toBe(0.25);
    const shop = at('hardware', 1);
    expect(canStrayGauge(shop)).toBe(true);
    expect(gaugeMinutes(shop)).toBe(15);
    const strayed = strayGauge(shop);
    expect(gaugeStrayed(strayed)).toBe(true);
    expect(strayed.hoursLeft).toBe(shop.hoursLeft - GAUGE_STRAY_HOURS);
    expect(shellsOf(strayed)).toBe(shellsOf(shop));
    expect(strayed.outing).toEqual(shop.outing);
    expect(canStrayGauge(strayed)).toBe(false);
    expect(gaugeMinutes(strayed)).toBe(0);
    expect(strayGauge(strayed)).toBe(strayed);
    expect(gaugeStrayed(deserialize(serialize(strayed))!)).toBe(true);
    expect(markGaugeStrayed(strayed)).toBe(strayed);
  });

  it('never takes the drive home: it costs what the day has left beyond it, none if need be', () => {
    const drive = LOCATIONS.hardware.travelHours;
    const shop = at('hardware', 1);
    expect(gaugeMinutes({ ...shop, hoursLeft: drive + .1 })).toBe(6);
    expect(gaugeMinutes({ ...shop, hoursLeft: drive + 5.5 / 60 })).toBe(5);
    expect(gaugeMinutes({ ...shop, hoursLeft: drive })).toBe(0);
    const late = strayGauge({ ...shop, hoursLeft: drive + 0.1 });
    expect(late.hoursLeft).toBeCloseTo(drive);
    expect(gaugeStrayed(late)).toBe(true);
    const last = strayGauge({ ...at('hardware', 1), hoursLeft: drive });
    expect(last.hoursLeft).toBe(drive);
    expect(gaugeStrayed(last)).toBe(true);
    expect(unwrap(leaveLocation(last)).state.hoursLeft).toBe(0);
  });

  it('leaves as many shells in the green box, whichever was tried first', () => {
    const straight = unwrap(prepareSearch(at('hardware', 1), shellBoxIndex('hardware')));
    const after = unwrap(prepareSearch(strayGauge(at('hardware', 1)), shellBoxIndex('hardware')));
    for (const finish of ['clean', 'plain', 'rough'] as const) expect(after.graded(finish).shells).toBe(straight.graded(finish).shells);
  });
});

describe('Gérard’s locker', () => {
  it('has its shells counted and named on his slip while he is at his bench, beside the lot they came with', () => {
    const morning = boxTaken('garage', 1);
    expect(morning.shells).toBe(3);
    expect(mechanicShellsBilled(morning.state)).toBe(3);
    expect(mechanicInvoice(morning.state).supplies).toBe(1);
    // After the tow truck's hour nobody counts, nor once he is gone.
    const afternoon = { ...at('garage', 1), hoursLeft: DAY_HOURS + 7 - TOW_TRUCK_HOUR };
    expect(mechanicShellsBilled(unwrap(prepareSearch(afternoon, shellBoxIndex('garage'))).graded('clean').state)).toBe(0);
    expect(mechanicShellsBilled(boxTaken('garage', BOSS_NIGHT.mechanic + 1).state)).toBe(0);
    // A lot without shells adds none.
    expect(mechanicShellsBilled(unwrap(prepareSearch(at('garage', 1), 0)).graded('clean').state)).toBe(0);
  });

  it('sets the slip beside the sales book at the dawn of day 5, for whoever read both', () => {
    const billed = home(boxTaken('garage', 1).state);
    const dawn: GameState = { ...billed, day: BOSS_NIGHT.mechanic, phase: 'morning', lastNight: report(BOSS_NIGHT.mechanic, { mechanicStoppedAt: 'verger' }) };
    expect(pinnedInvoice(dawn)?.shells).toBe(3);
    expect(ledgerSetBeside(dawn)).toBe(false);
    const read = on(1, readBook(at('hardware', 1, billed)));
    expect(ledgerSetBeside({ ...dawn, flags: read.flags })).toBe(true);
    // The book read, and nothing of his locker on the slip: one paper only.
    const gift: GameState = { ...dawn, flags: { ...read.flags, 'bills:shells': 0 } };
    expect(pinnedInvoice(gift)?.shells).toBeUndefined();
    expect(ledgerSetBeside(gift)).toBe(false);
  });
});

describe('the Chief’s register and his locker', () => {
  it('reads the seizure with the page, from day 3, apart from the crossbow’s line', () => {
    expect(readSeizure(on(3))).toEqual(on(3));
    const station = at('police', 3);
    const read = readSeizure(readRegister(station));
    expect(seizureRead(read)).toBe(true);
    expect(registerRead(read)).toBe(true);
    expect(SHELL_PLACES.map(place => shellLead(read, place))).toEqual([false, false, true]);
    // A save that read the page before the line was on it has not read the line.
    expect(seizureRead(readRegister(station))).toBe(false);
  });

  it('notes what left the locker under his eye, from the day after, and nothing once he is gone', () => {
    const taken = boxTaken('police', 4);
    expect(lockerShellsTaken(taken.state)).toEqual({ day: 4, shells: 4 });
    expect(registerNotesMissingShells(taken.state)).toBe(0);
    expect(registerNotesMissingShells(on(5, taken.state))).toBe(4);
    expect(registerNotesMissingShells(on(7, taken.state))).toBe(4);
    expect(registerNotesMissingShells(on(5))).toBe(0);
    const late = boxTaken('police', BOSS_NIGHT.chief + 1).state;
    expect(lockerShellsTaken(late)).toBeNull();
    expect(registerNotesMissingShells(on(8, late))).toBe(0);
    expect(shellsOnChiefReport(late)).toBe(0);
  });

  it('adds a line to a report he writes anyway, and never opens one', () => {
    const dawnAfterChief = (state: GameState): GameState => {
      const night = new NightSim(BOSS_NIGHT.chief, state.yard, state.seed).report();
      return { ...state, phase: 'morning', day: BOSS_NIGHT.chief, where: 'home', outing: null, lastNight: { ...night, survived: true, bossDefeated: null } };
    };
    const shells = boxTaken('police', 4).state;
    expect(chiefReport(dawnAfterChief(shells))).toBeNull();
    const station = at('police', 5, home(shells));
    const crossbow = breakSeal(station, rackParcels(station.seed).findIndex(parcel => parcel.content === 'crossbow'));
    expect(crossbow.result).toBe('crossbow');
    expect(chiefReport(dawnAfterChief(crossbow.state))?.shells).toBe(4);
    // The crossbow alone: the report has no line for shells.
    const only = at('police', 5);
    const alone = breakSeal(only, rackParcels(only.seed).findIndex(parcel => parcel.content === 'crossbow'));
    expect(chiefReport(dawnAfterChief(alone.state))).not.toHaveProperty('shells');
  });
});

describe('a house lost with the gun empty', () => {
  const lost = (state: GameState, night: number, dry = true): GameState =>
    ({ ...state, day: night, phase: 'lost', lastNight: report(night, { survived: false, ...(dry && { dry: true as const }) }) });

  it('names the box whose lead was held and never followed, the first in the trail’s order', () => {
    expect(shellLeadLeftBehind(lost(on(4), 4))).toBeNull();
    const hull = dayAfter(pocketHull(dawnAfter(2, 2)));
    expect(shellLeadLeftBehind(lost(hull, 3))).toBe('hardware');
    // The book alone points at the hardware shop on the map, but the sentence about its till is the hull's.
    const book = on(3, readBook(at('hardware', 3)));
    expect(shellLeadLeftBehind(lost(book, 3))).toBe('garage');
    const all = on(3, readSeizure(at('police', 3, on(3, readBook(at('hardware', 3, hull))))));
    expect(shellLeadLeftBehind(lost(all, 3))).toBe('hardware');
    const counter = on(3, boxTaken('hardware', 3, all).state);
    expect(shellLeadLeftBehind(lost(counter, 3))).toBe('garage');
    const locker = on(3, boxTaken('garage', 3, counter).state);
    expect(shellLeadLeftBehind(lost(locker, 3))).toBe('police');
    expect(shellLeadLeftBehind(lost(on(3, boxTaken('police', 3, locker).state), 3))).toBeNull();
    // Lost with shells left: the trail is not what failed.
    expect(shellLeadLeftBehind(lost(all, 3, false))).toBeNull();
  });

  describe('offers its morning again', () => {
    afterEach(() => vi.unstubAllGlobals());
    const storage = () => {
      const kept = new Map<string, string>();
      vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
    };

    it('on any night, and still on night 2 however it was lost', () => {
      storage();
      for (const night of [1, 3, 4, 5, 6, 7]) {
        rememberDaybreak(on(night));
        expect(offersDayAgain(lost(on(night), night))).toBe(true);
        expect(daybreakOf(lost(on(night), night))?.day).toBe(night);
        expect(offersDayAgain(lost(on(night), night, false))).toBe(false);
        expect(daybreakOf(lost(on(night), night, false))).toBeNull();
      }
      rememberDaybreak(on(2));
      expect(daybreakOf(lost(on(2), 2))).not.toBeNull();
      expect(daybreakOf(lost(on(2), 2, false))).not.toBeNull();
    });

    it('with that morning’s shells, and only the morning of that run and that day', () => {
      storage();
      const morning = { ...on(5), shells: 4 };
      rememberDaybreak(morning);
      expect(shellsOf(daybreakOf(lost({ ...morning, shells: 0 }, 5))!)).toBe(4);
      expect(daybreakOf(lost(on(6), 6))).toBeNull();
      expect(daybreakOf(lost(on(5, newGame(99)), 5))).toBeNull();
    });
  });
});

describe('the notebook’s page for the shells', () => {
  const page = (state: GameState): string[] => notebookEntries(state).filter(entry => entry.topic === 'shells').map(entry => entry.id);

  it('is written by what Hugo does: a hull pocketed, a book read, a wrong box, his own line, the register', () => {
    expect(page(on(1))).toEqual([]);
    // Opening the sheet writes nothing: the note says he keeps one.
    expect(page(dawnAfter(2, 3))).toEqual([]);
    expect(page(pocketHull(dawnAfter(2, 3)))).toEqual(['shells.hull']);
    const read = readBook(at('hardware', 1));
    expect(page(read)).toEqual(['shells.book']);
    expect(page(strayGauge(read))).toEqual(['shells.book', 'shells.gauge']);
    expect(page(boxTaken('hardware', 1).state)).toEqual(['shells.noted']);
    expect(page(readSeizure(at('police', 3)))).toEqual(['shells.seized']);
  });

  it('keeps the line of day 5 once the slip is gone from the boards', () => {
    const billed = on(1, readBook(at('hardware', 1, home(boxTaken('garage', 1).state))));
    const dawn: GameState = recordDiscoveries({ ...billed, day: BOSS_NIGHT.mechanic, phase: 'morning', lastNight: report(BOSS_NIGHT.mechanic, { mechanicStoppedAt: 'verger' }) });
    expect(page(dawn)).toContain('shells.ledger');
    const later = on(BOSS_NIGHT.mechanic + 2, { ...dawn, lastNight: report(BOSS_NIGHT.mechanic + 1) });
    expect(pinnedInvoice(later)).toBeNull();
    expect(page(later)).toContain('shells.ledger');
    // Never set side by side: the line is not invented afterwards.
    expect(page(on(BOSS_NIGHT.mechanic + 2, billed))).not.toContain('shells.ledger');
  });
});

describe('the words of the trail', () => {
  it('are written in both languages, the board’s lines as validated', () => {
    const keys = (value: unknown): unknown => (value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, keys(inner)])) : null);
    expect(keys(en.shellTrail)).toEqual(keys(fr.shellTrail));
    const trail = fr.shellTrail;
    expect(trail.hull.title).toBe('Douilles dans le couloir');
    expect(trail.hull.many).toContain('{n} douilles rouges');
    expect(en.shellTrail.hull.many).toContain('{n}');
    expect(trail.lead).toEqual({ hardware: 'Du 12 ?', garage: 'La boîte de Gérard', police: 'L’autre moitié' });
    expect(trail.book.lines).toHaveLength(3);
    expect(trail.book.lines[1]).toBe('Gérard. 1 boîte cal. 12. “Sur ma note.”');
    expect(trail.gauge.text).toContain('“Calibre 16”');
    expect(trail.gauge.text).toContain('“Calibre 12”');
    expect(trail.gauge.right).toContain('{n}');
    expect(en.shellTrail.gauge.right).toContain('{n}');
    expect(trail.register.seized).toBe('Ouverture de la chasse. Dépanneuse, place de l’église, portière ouverte. Une demi-boîte de cartouches cal. 12 sur le siège. Saisie. Au casier.');
    for (const table of [fr, en]) for (const words of [table.shellTrail.register.missing, table.shellTrail.register.report]) expect(words).toContain('{n}');
    expect(trail.end.hardware).toBe('Sous la caisse de la quincaillerie, il restait une boîte.');
  });

  it('never names Gérard in the Chief’s hand, and never says who fell ill', () => {
    for (const table of [fr, en]) {
      expect(table.shellTrail.register.seized).not.toMatch(/Gérard/);
      expect(table.shellTrail.register.missing).not.toMatch(/Gérard|Hugo/);
      expect(JSON.stringify(table.shellTrail)).not.toMatch(/zombie|infect/i);
    }
  });

  it('address Hugo as « tu » and leave instructions for the optional hint', () => {
    expect(fr.shellTrail.gauge.text).toContain('comme les tiennes');
    expect(scavengeFr.spots.hardware.counter.clue).toContain('pile de secours');
    expect(scavengeFr.spots.hardware.counter.clue).not.toMatch(/Prends|Prenez/);
    expect(scavengeFr.spots.hardware.counter.clue).not.toContain('Comptez');
    expect(scavengeFr.reach.hint).toContain('Comptez les coups');
    expect(scavengeEn.spots.hardware.counter.clue).toContain('spare battery');
    expect(scavengeEn.spots.hardware.counter.clue).not.toMatch(/Take/);
    expect(JSON.stringify(fr.shellTrail)).not.toMatch(/\b(vous|votre|vos)\b/i);
  });

  it('ship Hugo’s two lines as recordings', () => {
    expect(fr.voice.vo_shells_hull).toBe('Du douze. Par ici, on en vend à côté des clous.');
    expect(fr.voice.vo_shells_credit).toBe('Gérard, à crédit. Lui.');
    expect(en.voice.vo_shells_hull).toBeTruthy();
    expect(en.voice.vo_shells_credit).toBeTruthy();
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    expect(recorded.vo_shells_hull).toMatchObject({ kind: 'voice', file: 'vo_shells_hull.mp3' });
    expect(recorded.vo_shells_credit).toMatchObject({ kind: 'voice', file: 'vo_shells_credit.mp3' });
  });
});
