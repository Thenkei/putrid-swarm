import { describe, expect, it } from 'vitest';
import { boltsLeft, caseOpened, crossbowReady, hasCrossbow, recordBoltHits, recordBoltKill, spendBolt } from '../src/core/crossbow';
import {
  breakSeal, CASE_ANSWER_COUNT, caseAnswersLeft, chiefMissesSeal, crossbowChip, crossbowTakenDay, emptyPlace, parcelBroken, rackParcels, rackPlace,
  rackVisible, readRegister, receiptDigit, recordCaseAnswer, recordSealMissed, registerDigit, registerNotesMissingSeal, registerRead,
  SEAL_HOURS, sealHours, sealNumber, sealRefusal, sealsLeft, wrongSeals,
} from '../src/core/crossbow-search';
import { chiefReport } from '../src/core/chief-report';
import { DAY_HOURS, DAY_START_HOUR, LOCATIONS } from '../src/core/data/locations';
import { arriveHome, leaveLocation, newGame, noticeChiefEscort, prepareSearch, searchSpot, searchStop, travelTo } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { scavengeEn } from '../src/i18n/scavenge-en';
import { scavengeFr } from '../src/i18n/scavenge-fr';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const CASE = LOCATIONS.garage.spots.findIndex(spot => spot.key === 'crossbow');
const at = (hour: number) => DAY_HOURS + DAY_START_HOUR - hour;
const station = (state: GameState, day: number) => unwrap(travelTo({ ...state, day, hoursLeft: DAY_HOURS, where: 'home', outing: null, encounter: null, phase: 'day' }, 'police')).state;
const right = (state: GameState) => rackParcels(state.seed).findIndex(p => p.content === 'crossbow');
const wrong = (state: GameState, nth = 0) => rackParcels(state.seed).map((p, i) => [p, i] as const).filter(([p]) => p.content !== 'crossbow')[nth]![1];
const opened = (state: GameState): GameState => ({ ...state, locations: { ...state.locations, garage: { ...state.locations.garage, searched: [CASE] } } });

describe('the seal number', () => {
  it('draws four parcels where neither half names the crossbow alone and both together always do', () => {
    const numbers = new Set<number>();
    for (let seed = 0; seed < 4000; seed++) {
      const parcels = rackParcels(seed * 7919 + 13);
      const seal = sealNumber(seed * 7919 + 13);
      numbers.add(seal);
      expect(parcels).toHaveLength(4);
      expect(new Set(parcels.map(p => p.number)).size).toBe(4);
      expect(parcels.map(p => p.number)).toEqual([...parcels.map(p => p.number)].sort((a, b) => a - b));
      for (const p of parcels) expect(p.number).toBeGreaterThanOrEqual(11);
      const units = receiptDigit(seed * 7919 + 13), tens = registerDigit(seed * 7919 + 13);
      expect(tens * 10 + units).toBe(seal);
      const byReceipt = parcels.filter(p => p.number % 10 === units);
      const byRegister = parcels.filter(p => Math.floor(p.number / 10) === tens);
      const byBoth = parcels.filter(p => p.number % 10 === units && Math.floor(p.number / 10) === tens);
      expect(byReceipt).toHaveLength(2);
      expect(byRegister).toHaveLength(2);
      expect(byBoth).toEqual([{ number: seal, content: 'crossbow' }]);
      // The fourth parcel answers to neither half.
      expect(parcels.filter(p => !byReceipt.includes(p) && !byRegister.includes(p))).toHaveLength(1);
      expect(new Set(parcels.filter(p => p.content !== 'crossbow').map(p => p.content))).toEqual(new Set(['rod', 'cue', 'umbrella']));
    }
    // The seed moves the number: it is not one riddle learned once.
    expect(numbers.size).toBeGreaterThan(60);
  });

  it('can never be read on the older seals of the evidence locker, in either language', () => {
    const numbers = new Set<number>();
    for (let seed = 0; seed < 20000; seed++) for (const p of rackParcels(seed * 104729 + 7)) numbers.add(p.number);
    // Every rack number is two digits from 1 to 9: a label whose every pair of digits holds a 0 cannot carry one.
    for (const n of numbers) expect(String(n)).toMatch(/^[1-9]{2}$/);
    const labels = [...scavengeFr.spots.police.locker.items, ...scavengeEn.spots.police.locker.items].filter(item => /\d/.test(item));
    expect(labels).toHaveLength(8);
    for (const label of labels) {
      expect(label).toMatch(/B-\d{3}$/);
      const digits = label.replace(/\D/g, '');
      for (const n of numbers) {
        expect(digits.includes(String(n)), `${label} reads as seal ${n}`).toBe(false);
        expect(label.endsWith(` ${n}`)).toBe(false);
      }
    }
  });

  it('is fixed by the seed, so a reload reads the same rack', () => {
    expect(rackParcels(42)).toEqual(rackParcels(42));
    const state = station(newGame(42), 3);
    expect(rackParcels(deserialize(serialize(state))!.seed)).toEqual(rackParcels(42));
  });
});

describe('the canvas case at the garage', () => {
  it('holds three bolts and no crossbow, and the chip says so honestly', () => {
    const garage = unwrap(travelTo(newGame(12), 'garage')).state;
    expect(crossbowChip(garage)).toBeNull();
    const after = unwrap(searchSpot(garage, CASE)).state;
    expect(caseOpened(after)).toBe(true);
    expect(hasCrossbow(after)).toBe(false);
    expect(boltsLeft(after)).toBe(3);
    expect(crossbowChip(after)).toEqual({ kind: 'bolts', bolts: 3 });
  });

  it('counts the bolts the same whichever comes first, and says « none yet » for a crossbow without its case', () => {
    const takeAt = (state: GameState, day: number) => {
      const outcome = breakSeal(station(state, day), right(state));
      expect(outcome.result).toBe('crossbow');
      return outcome.state;
    };
    const toGarage = (state: GameState, day: number) =>
      unwrap(travelTo({ ...state, day, hoursLeft: DAY_HOURS, where: 'home', outing: null, encounter: null, phase: 'day' }, 'garage')).state;

    // The case, then the crossbow.
    const caseFirst = takeAt(unwrap(searchSpot(toGarage(newGame(31), 1), CASE)).state, 3);
    expect(crossbowChip(caseFirst)).toEqual({ kind: 'crossbow', bolts: 3 });
    expect(crossbowReady(caseFirst)).toBe(true);

    // The crossbow alone, on day 7 with nobody at the station: nothing to shoot, and not « no bolts left ».
    const alone = takeAt(newGame(31), 7);
    expect(caseOpened(alone)).toBe(false);
    expect(crossbowChip(alone)).toEqual({ kind: 'crossbowOnly', bolts: 0 });
    expect(crossbowReady(alone)).toBe(false);
    expect(spendBolt(alone)).toBe(alone);

    // Then the case: the three bolts, and the count.
    const caseAfter = unwrap(searchSpot(toGarage(alone, 7), CASE)).state;
    expect(boltsLeft(caseAfter)).toBe(3);
    expect(crossbowChip(caseAfter)).toEqual({ kind: 'crossbow', bolts: 3 });
    expect(crossbowReady(caseAfter)).toBe(true);

    // All three shot is « no bolts left », a different chip from « none yet ».
    const spent = spendBolt(spendBolt(spendBolt(caseAfter)));
    expect(crossbowChip(spent)).toEqual({ kind: 'crossbow', bolts: 0 });
    expect(crossbowReady(spent)).toBe(false);
  });

  it('reads an old save that opened the case under the old rules as three bolts and no crossbow', () => {
    const old = deserialize(serialize(opened(newGame(5))))!;
    expect(boltsLeft(old)).toBe(3);
    expect(hasCrossbow(old)).toBe(false);
  });
});

describe('Gérard and the case', () => {
  it('answers twice in order, only once the case is open and only at his bench, never the same twice', () => {
    expect(CASE_ANSWER_COUNT).toBe(fr.neighbor.mechanic.caseAnswers.length);
    expect(en.neighbor.mechanic.caseAnswers).toHaveLength(CASE_ANSWER_COUNT);
    const bench = { ...newGame(3), day: 2, hoursLeft: at(10) };
    expect(caseAnswersLeft(bench)).toEqual([]);
    const open = opened(bench);
    expect(caseAnswersLeft(open)).toEqual([0, 1]);
    expect(caseAnswersLeft({ ...open, hoursLeft: at(14) })).toEqual([]);
    expect(caseAnswersLeft({ ...open, day: 5 })).toEqual([]);
    const once = deserialize(serialize(recordCaseAnswer(open)))!;
    expect(caseAnswersLeft(once)).toEqual([1]);
    const twice = recordCaseAnswer({ ...once, day: 4 });
    expect(caseAnswersLeft(twice)).toEqual([]);
    expect(recordCaseAnswer(twice)).toBe(twice);
  });
});

describe('the canvas case', () => {
  it('says the three tips do not rust, in both languages, and never why', () => {
    expect(scavengeFr.crossbow.tips).toBe('Tout rouille dans cet atelier. Pas les trois pointes.');
    expect(scavengeEn.crossbow.tips).toBe('Everything rusts in this workshop. Not the three tips.');
    for (const words of [...Object.values(scavengeFr.crossbow), ...Object.values(scavengeEn.crossbow)]) {
      expect(words).not.toMatch(/argent|loup|garou|silver|wolf|werewolf/i);
    }
  });
});

describe('the rack at the police station', () => {
  it('opens on day 3 and breaks a seal for half an hour, one of the Chief’s two searches', () => {
    expect(rackVisible(station(newGame(9), 3))).toBe(true);
    const state = station(newGame(9), 3);
    const before = state.hoursLeft;
    const outcome = breakSeal(state, right(state));
    expect(outcome.result).toBe('crossbow');
    expect(outcome.state.hoursLeft).toBe(before - SEAL_HOURS);
    expect(hasCrossbow(outcome.state)).toBe(true);
    expect(crossbowTakenDay(outcome.state)).toBe(3);
    expect(parcelBroken(outcome.state, right(state))).toBe(true);
    expect(searchStop(outcome.state, LOCATIONS.police)).toBeNull();
    // The second search of the visit is the last one.
    const lot = unwrap(searchSpot(outcome.state, 0)).state;
    expect(searchStop(lot, LOCATIONS.police)).toBe('escorted');
    expect(sealRefusal(lot, wrong(lot))).toBe('escorted');
    expect(breakSeal(outcome.state, right(state))).toMatchObject({ result: 'refused', reason: 'broken' });
  });

  it('is left with a gap where the crossbow was, whichever of the four places it stood in, and keeps the decoys', () => {
    const places = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const before = station(newGame(seed), 3);
      expect(emptyPlace(before)).toBeNull();
      expect(sealsLeft(before)).toBe(4);
      const decoy = breakSeal(before, wrong(before)).state;
      expect(emptyPlace(decoy)).toBeNull();
      expect(sealsLeft(decoy)).toBe(3);
      const taken = breakSeal(before, right(before)).state;
      expect(emptyPlace(taken)).toBe(right(before));
      expect(sealsLeft(taken)).toBe(3);
      places.add(right(before));
    }
    expect([...places].sort()).toEqual([0, 1, 2, 3]);
  });

  it('counts a lot already searched: a seal after it is the last of the visit', () => {
    const state = unwrap(searchSpot(station(newGame(9), 4), 0)).state;
    const outcome = breakSeal(state, right(state));
    expect(outcome.result).toBe('crossbow');
    expect(searchStop(outcome.state, LOCATIONS.police)).toBe('escorted');
    expect(prepareSearch(outcome.state, 1)).toMatchObject({ ok: false, error: { code: 'escorted_out' } });
  });

  it('ends the visit at the first wrong seal with his warning, and locks the rack in the cell at the second', () => {
    const state = station(newGame(31), 3);
    const first = breakSeal(state, wrong(state, 0));
    expect(first).toMatchObject({ result: 'wrong', chief: 'warned' });
    expect(first.state.hoursLeft).toBe(state.hoursLeft - SEAL_HOURS);
    expect(searchStop(first.state, LOCATIONS.police)).toBe('escorted');
    expect(noticeChiefEscort(first.state)).not.toBe(first.state);
    expect(hasCrossbow(first.state)).toBe(false);
    expect(rackPlace(first.state)).toBe('floor');
    const next = station(deserialize(serialize(first.state))!, 4);
    expect(rackVisible(next)).toBe(true);
    const second = breakSeal(next, wrong(next, 1));
    expect(second).toMatchObject({ result: 'wrong', chief: 'backroom' });
    expect(wrongSeals(second.state)).toBe(2);
    expect(rackPlace(second.state)).toBe('locked');
    for (const day of [5, 6]) {
      const later = station(second.state, day);
      expect(rackVisible(later)).toBe(false);
      expect(breakSeal(later, right(later))).toMatchObject({ result: 'refused', reason: 'unavailable' });
    }
  });

  it('stands in the open cell on day 7, every parcel free of anyone counting', () => {
    let state = station(newGame(31), 3);
    state = breakSeal(state, wrong(state, 0)).state;
    state = station(state, 4);
    state = breakSeal(state, wrong(state, 1)).state;
    const last = station(state, 7);
    expect(rackPlace(last)).toBe('backroom');
    expect(rackVisible(last)).toBe(true);
    const decoy = breakSeal(last, wrong(last, 2));
    expect(decoy).toMatchObject({ result: 'wrong', chief: null });
    // Nobody at the desk: a seal costs no time.
    expect(decoy.state.hoursLeft).toBe(last.hoursLeft);
    expect(wrongSeals(decoy.state)).toBe(2);
    expect(searchStop(decoy.state, LOCATIONS.police)).toBeNull();
    const found = breakSeal(decoy.state, right(last));
    expect(found.result).toBe('crossbow');
    expect(found.state.hoursLeft).toBe(last.hoursLeft);
    expect(crossbowTakenDay(found.state)).toBe(7);
    // A rack never moved is simply still there, on the floor.
    expect(rackPlace(station(newGame(31), 7))).toBe('floor');
  });

  it('costs half an hour while the Chief keeps the station, and nothing on day 7 with nobody at the desk', () => {
    for (const day of [3, 4, 5, 6]) expect(sealHours({ day })).toBe(SEAL_HOURS);
    expect(sealHours({ day: 7 })).toBe(0);
    const last = station(newGame(9), 7);
    const justHome = { ...last, hoursLeft: LOCATIONS.police.travelHours };
    expect(sealRefusal(justHome, right(last))).toBeNull();
    const found = breakSeal(justHome, right(last));
    expect(found.result).toBe('crossbow');
    expect(found.state.hoursLeft).toBe(LOCATIONS.police.travelHours);
  });

  it('refuses a seal without daylight for it and the drive home', () => {
    const state = station(newGame(9), 3);
    const short = { ...state, hoursLeft: LOCATIONS.police.travelHours + SEAL_HOURS - 0.25 };
    expect(sealRefusal(short, right(state))).toBe('no_time');
    expect(sealRefusal({ ...state, where: 'garage' }, right(state))).toBe('unavailable');
  });
});

describe('the register and what comes back', () => {
  it('is read for free from day 3 and keeps the other half for the notebook', () => {
    const state = station(newGame(17), 3);
    const read = readRegister(state);
    expect(read.hoursLeft).toBe(state.hoursLeft);
    expect(registerRead(deserialize(serialize(read))!)).toBe(true);
    expect(registerRead(readRegister({ ...state, day: 2 }))).toBe(false);
  });

  it('has the Chief miss the seal at the next visit, once, and write it in the register on a later day', () => {
    const state = station(newGame(17), 3);
    const taken = breakSeal(state, right(state)).state;
    expect(chiefMissesSeal(taken)).toBe(false);
    const again = station(unwrap(arriveHome(unwrap(leaveLocation(taken)).state)).state, 3);
    expect(chiefMissesSeal(again)).toBe(true);
    const noticed = recordSealMissed(again);
    expect(chiefMissesSeal(noticed)).toBe(false);
    expect(recordSealMissed(noticed)).toBe(noticed);
    expect(registerNotesMissingSeal(noticed)).toBe(false);
    expect(registerNotesMissingSeal({ ...noticed, day: 4 })).toBe(true);
    // Taken on day 7, with him gone, nobody misses it.
    let late = station(newGame(17), 7);
    late = breakSeal(late, right(late)).state;
    expect(chiefMissesSeal({ ...late, locations: { ...late.locations, police: { ...late.locations.police, visits: 9 } } })).toBe(false);
  });

  it('names the seal number in his line in both languages', () => {
    expect(fr.neighbor.chief.sealMissed).toContain('{n}');
    expect(en.neighbor.chief.sealMissed).toContain('{n}');
  });
});

describe('the report at the dawn of day 7', () => {
  function dawnAfterChief(state: GameState, fallen: boolean): GameState {
    const report = new NightSim(6, state.yard, state.seed).report();
    const night = { ...report, survived: true, bossDefeated: fallen ? 'chief' as const : null,
      ...(fallen ? { chiefFellAt: { x: 3.4, y: 9.2 } } : {}) };
    return { ...state, phase: 'morning', day: 6, where: 'home', outing: null, lastNight: night };
  }

  it('is left only for a crossbow taken while he kept the station, at the gate or where he fell', () => {
    let state = station(opened(newGame(23)), 4);
    const firstWrong = wrong(state, 0);
    state = breakSeal(state, firstWrong).state;
    state = station(state, 5);
    state = breakSeal(state, right(state)).state;
    const atGate = chiefReport(dawnAfterChief(state, false))!;
    const parcels = rackParcels(23);
    expect(atGate).toEqual({ seal: sealNumber(23), others: [parcels[firstWrong]], bolts: 'three', detector: false, sector: 'portail' });
    const fell = chiefReport(dawnAfterChief(state, true))!;
    expect(fell.sector).not.toBe('portail');
    const nextDay = { ...dawnAfterChief(state, false), phase: 'day' as const, day: 7 };
    expect(chiefReport(deserialize(serialize(nextDay))!)).toEqual(atGate);
    expect(chiefReport({ ...nextDay, day: 8 })).toBeNull();
    expect(chiefReport({ ...dawnAfterChief(state, false), lastNight: { ...dawnAfterChief(state, false).lastNight!, survived: false } })).toBeNull();
    // Nothing taken, or taken on day 7: no report.
    expect(chiefReport(dawnAfterChief(station(newGame(23), 4), false))).toBeNull();
  });

  it('counts the bolts put in him: none, one he walked off or was stopped with, two; and no bolts when the case was never opened', () => {
    let state = station(opened(newGame(23)), 3);
    state = breakSeal(state, right(state)).state;
    expect(chiefReport(dawnAfterChief(spendBolt(state), false))!.bolts).toBe('three');
    const one = recordBoltHits(spendBolt(state), 'chief', 1);
    expect(chiefReport(dawnAfterChief(one, false))!.bolts).toBe('threeOneInHim');
    expect(chiefReport(dawnAfterChief(one, true))!.bolts).toBe('threeOneInHim');
    const two = recordBoltKill(recordBoltHits(spendBolt(spendBolt(state)), 'chief', 2), 'chief', 6);
    expect(chiefReport(dawnAfterChief(two, true))!.bolts).toBe('threeTwoInHim');
    expect(chiefReport(deserialize(serialize({ ...dawnAfterChief(two, true), phase: 'day', day: 7 }))!)!.bolts).toBe('threeTwoInHim');
    // A save from when one bolt felled him holds only the kill: that one bolt.
    expect(chiefReport(dawnAfterChief(recordBoltKill(spendBolt(state), 'chief', 6), true))!.bolts).toBe('threeOneInHim');
    expect(chiefReport(dawnAfterChief(recordBoltKill(state, 'chief', 4), true))!.bolts).toBe('three');
    let unopened = station(newGame(23), 3);
    unopened = breakSeal(unopened, right(unopened)).state;
    expect(chiefReport(dawnAfterChief(unopened, false))!.bolts).toBe('none');
  });
});

describe('the stop at dusk is gone', () => {
  it('drives home at dusk with the case opened and never holds the car on the road', () => {
    const garage = unwrap(searchSpot(unwrap(travelTo(newGame(12), 'garage')).state, CASE)).state;
    const late = { ...garage, hoursLeft: LOCATIONS.garage.travelHours + 0.25 };
    const road = unwrap(leaveLocation(late)).state;
    expect(road.outing && 'crossbowStop' in road.outing).toBe(false);
    if (!road.encounter) expect(arriveHome(road).ok).toBe(true);
    expect('crossbowRoad' in fr).toBe(false);
    expect('crossbowRoad' in en).toBe(false);
  });

  it('loads a save made in the middle of the stop and lets it arrive home with its load', () => {
    const garage = unwrap(searchSpot(unwrap(travelTo(newGame(12), 'garage')).state, CASE)).state;
    const road = unwrap(leaveLocation({ ...garage, hoursLeft: 1 })).state;
    // What an earlier build saved while the stop was pending: the outing on the road, flagged.
    const raw = JSON.parse(serialize({ ...road, encounter: null }));
    raw.outing.crossbowStop = true;
    raw.outing.trunk = { ...raw.outing.trunk, wood: 2 };
    const loaded = deserialize(JSON.stringify(raw));
    expect(loaded).not.toBeNull();
    expect(loaded!.where).toBe('road');
    const home = unwrap(arriveHome(loaded!));
    expect(home.state.where).toBe('home');
    expect(home.brought.wood).toBe(2);
  });

  it('keeps an old save that already played the stop: its flag stays and nothing else happens', () => {
    const played = { ...opened(newGame(12)), flags: { 'crossbow:road': 1 } };
    const loaded = deserialize(serialize(played))!;
    expect(loaded.flags['crossbow:road']).toBe(1);
    expect(boltsLeft(loaded)).toBe(3);
    expect(hasCrossbow(loaded)).toBe(false);
  });
});
