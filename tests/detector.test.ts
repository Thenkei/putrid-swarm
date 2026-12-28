import { describe, expect, it } from 'vitest';
import { beatOf, beatSeen, beatSteps, DETECTOR_BEAT, detectorBeatDue, keepBeatsSeen, textAt, withBeatSeen } from '../src/core/beats';
import { chiefReport } from '../src/core/chief-report';
import { breakSeal, rackParcels, sealNumber } from '../src/core/crossbow-search';
import { BOSS } from '../src/core/data/enemies';
import { BOSS_NIGHT, DAY_HOURS, LOCATIONS } from '../src/core/data/locations';
import {
  comesTooLate, detectorEcho, detectorFoundDay, detectorHeldBy, detectorKeptFromChief, detectorLate, detectorLead, detectorNight,
  detectorScanned, hasDetector, isDetectorSpot, SCAN_SECONDS, settleScan,
} from '../src/core/dead-channel';
import { newGame, prepareSearch, travelTo } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { failingCamera, failingCameraKnown, noteFailingCamera, ORCHARD, outageFor } from '../src/core/orchard';
import { canRigRattle } from '../src/core/rattle';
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

const CASE = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'detector');
const on = (day: number, state: GameState = newGame(31)): GameState =>
  ({ ...state, day, phase: 'day', where: 'home', outing: null, encounter: null, hoursLeft: DAY_HOURS });
/** Hugo home again on `day` with the Chief's detector, taken from the counter that day. */
function taken(day: number, state: GameState = newGame(31)): GameState {
  const shop = unwrap(travelTo(on(day, state), 'hardware')).state;
  return on(day, unwrap(prepareSearch(shop, CASE)).success.state);
}
/** The morning after the Chief's night, held. */
function dawnAfterChief(state: GameState): GameState {
  const report = new NightSim(BOSS_NIGHT.chief, state.yard, state.seed).report();
  return { ...state, phase: 'morning', day: BOSS_NIGHT.chief, where: 'home', outing: null, lastNight: { ...report, survived: true, bossDefeated: null } };
}

describe('the orchard screen that jumps, on the day of the outage', () => {
  it('is there to be read on day 2 only, and until the camera has gone', () => {
    expect(failingCamera(on(1))).toBeNull();
    expect(failingCamera(on(2))).toBe(ORCHARD.sector);
    expect(failingCamera({ ...on(2), orchard: 'cut' })).toBeNull();
    expect(failingCamera(on(3, { ...newGame(31), orchard: 'spared' }))).toBeNull();
    // It is the same fact as the outage of the night: one camera, once.
    expect(failingCamera(on(2))).toBe(outageFor(on(2))!.sector);
  });

  it('is known once Hugo has looked at it, for that day, and the save keeps it', () => {
    expect(failingCameraKnown(on(2))).toBe(false);
    const seen = noteFailingCamera(on(2));
    expect(failingCameraKnown(seen)).toBe(true);
    expect(noteFailingCamera(seen)).toBe(seen);
    expect(failingCameraKnown(deserialize(serialize(seen))!)).toBe(true);
    expect(failingCameraKnown({ ...seen, day: 3, orchard: 'spared' })).toBe(false);
    // Nothing to look at on another day: the state comes back as it was.
    expect(noteFailingCamera(on(1))).toEqual(on(1));
    expect(noteFailingCamera(on(4))).toEqual(on(4));
  });

  it('leaves the tins by the hedge exactly as they were', () => {
    expect(canRigRattle(noteFailingCamera(on(2)))).toBe(canRigRattle(on(2)));
  });
});

describe('the lead to the hardware shop’s counter', () => {
  it('starts on day 2, once the screen was seen, and never on day 1', () => {
    expect(detectorLead(on(1))).toBe(false);
    expect(detectorLead(on(2))).toBe(false);
    expect(detectorLead(noteFailingCamera(on(2)))).toBe(true);
  });

  it('goes once the case is emptied, and with the day', () => {
    const seen = noteFailingCamera(on(2));
    expect(detectorLead(taken(2, seen))).toBe(false);
    expect(detectorLead({ ...seen, day: 3, orchard: 'spared' })).toBe(false);
    // Taken on day 1 for no reason: day 2 has no lead to give, only what the thing is for.
    expect(detectorLead(noteFailingCamera(on(2, taken(1))))).toBe(false);
  });
});

describe('taking the Chief’s detector', () => {
  it('is the one lot of the village that is his repair case', () => {
    expect(isDetectorSpot('hardware', 'detector')).toBe(true);
    expect(isDetectorSpot('hardware', 'counter')).toBe(false);
    expect(isDetectorSpot('garage', 'detector')).toBe(false);
    expect(LOCATIONS.hardware.spots[CASE]!.loot).toEqual({});
  });

  it('keeps the day it left the counter, on a success only, and in the save', () => {
    const shop = unwrap(travelTo(on(2), 'hardware')).state;
    const attempt = unwrap(prepareSearch(shop, CASE));
    expect(detectorFoundDay(shop)).toBe(0);
    expect(detectorFoundDay(attempt.paid)).toBe(0);
    expect(detectorFoundDay(attempt.failure)).toBe(0);
    expect(detectorFoundDay(attempt.success.state)).toBe(2);
    expect(detectorFoundDay(attempt.graded('clean').state)).toBe(2);
    expect(detectorFoundDay(deserialize(serialize(attempt.success.state))!)).toBe(2);
    // Another lot of the same shop says nothing of it.
    const counter = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'counter');
    expect(detectorFoundDay(unwrap(prepareSearch(shop, counter)).success.state)).toBe(0);
  });

  it('reads a save from before the day was kept as taken on day 1', () => {
    const state = taken(2);
    const { 'detector:day': _day, ...flags } = state.flags;
    const old = { ...state, flags };
    expect(hasDetector(old)).toBe(true);
    expect(detectorFoundDay(old)).toBe(1);
    expect(detectorLate(old)).toBe(false);
  });

  it('comes too late from day 3 on: the one outage of the game is over', () => {
    expect([1, 2, 3, 4, 7].map(comesTooLate)).toEqual([false, false, true, true, true]);
    expect(detectorLate(taken(1))).toBe(false);
    expect(detectorLate(taken(2))).toBe(false);
    for (const day of [3, 5, 7]) {
      const late = taken(day, { ...newGame(31), orchard: 'spared' });
      expect(detectorLate(late)).toBe(true);
      // No camera will go dark for it: nothing of the night can be offered.
      expect(outageFor(late)).toBeNull();
      expect(failingCamera(late)).toBeNull();
    }
    expect(detectorLate(on(5))).toBe(false);
  });

  it('cannot be taken back: the case stays emptied for the rest of the week', () => {
    const state = taken(2);
    for (const day of [3, 4, 5, 6]) {
      const shop = unwrap(travelTo(on(day, state), 'hardware')).state;
      expect(prepareSearch(shop, CASE)).toMatchObject({ ok: false, error: { code: 'already_searched' } });
      expect(hasDetector(shop)).toBe(true);
    }
  });
});

describe('the scan, settled at dawn', () => {
  it('takes one battery and is kept with the run', () => {
    const state = taken(2);
    const stocked = { ...state, inventory: { ...state.inventory, battery: 2 } };
    const dawn = settleScan(stocked);
    expect(dawn.inventory.battery).toBe(1);
    expect(detectorScanned(dawn)).toBe(true);
    expect(detectorScanned(stocked)).toBe(false);
    expect(detectorScanned(deserialize(serialize(dawn))!)).toBe(true);
  });

  it('settles nothing without a battery to pay with', () => {
    const state = taken(2);
    const dry = { ...state, inventory: { ...state.inventory, battery: 0 } };
    expect(settleScan(dry)).toBe(dry);
  });
});

describe('what the morning after says of it', () => {
  const cut = (state: GameState): GameState => ({ ...state, orchard: 'cut', phase: 'morning' });

  it('says it gave its ten seconds, or stayed off, for whoever had it on the desk that night', () => {
    const held = taken(2);
    expect(detectorNight(held)).toBeNull();
    expect(detectorNight(cut(held))).toBe('idle');
    expect(detectorNight(cut(settleScan({ ...held, inventory: { ...held.inventory, battery: 1 } })))).toBe('used');
    // The same note is still true on day 5.
    const later: GameState = { ...cut(held), orchard: 'maimed', day: 5, phase: 'day' };
    expect(detectorNight(later)).toBe('idle');
  });

  it('says nothing of that night without it, taken too late, or in a save from before it was kept', () => {
    expect(detectorNight(cut(on(2)))).toBeNull();
    expect(detectorNight(taken(4, { ...newGame(31), orchard: 'spared' }))).toBeNull();
    const state = cut(taken(2));
    const { 'detector:day': _day, ...flags } = state.flags;
    expect(detectorNight({ ...state, flags })).toBeNull();
  });

  it('sets the baker’s eleven beside its ten once both are known', () => {
    const state = taken(2);
    expect(detectorEcho(state)).toBe(false);
    expect(detectorEcho({ ...state, intel: ['chief'] })).toBe(true);
    expect(detectorEcho({ ...on(5), intel: ['chief'] })).toBe(false);
    expect(detectorEcho({ ...state, intel: ['stash', 'tonight'] })).toBe(false);
  });

  it('is still on Hugo’s desk when the Chief comes, unless it was taken after his night', () => {
    expect(detectorHeldBy(taken(2), 1)).toBe(false);
    expect(detectorHeldBy(taken(2), 2)).toBe(true);
    expect(detectorKeptFromChief(on(6))).toBe(false);
    expect(detectorKeptFromChief(taken(1))).toBe(true);
    expect(detectorKeptFromChief(taken(6, { ...newGame(31), orchard: 'spared' }))).toBe(true);
    expect(detectorKeptFromChief(taken(7, { ...newGame(31), orchard: 'spared' }))).toBe(false);
  });
});

describe('the page of night 2', () => {
  it('is one page: the camera, the line Hugo always said, what the detector does, its limit, and the scan button lit', () => {
    expect(beatOf('detector')).toBe(DETECTOR_BEAT);
    expect(DETECTOR_BEAT.full).toEqual([
      { title: 'night.detector.title', camera: true, voice: 'vo_cam_lost', text: 'beat.detector.dead', more: [{ text: 'beat.detector.rule' }], point: 'detector' },
    ]);
    expect(DETECTOR_BEAT.again).toEqual([]);
    for (const table of [fr, en]) {
      const page = beatSteps(newGame(3), 'detector')[0]!;
      for (const path of [page.title!, page.text!, page.more![0]!.text]) expect(textAt(table, path)).toBeTruthy();
      expect(table.voice.vo_cam_lost).toBeTruthy();
    }
  });

  it('is due once a run, with the detector on the desk, and not again on a night played from its evening', () => {
    const evening = newGame(3);
    expect(detectorBeatDue(evening, false)).toBe(false);
    expect(detectorBeatDue(evening, true)).toBe(true);
    const seen = withBeatSeen(evening, 'detector');
    expect(beatSeen(seen, 'detector')).toBe(true);
    expect(detectorBeatDue(seen, true)).toBe(false);
    expect(beatSteps(seen, 'detector')).toEqual([]);
    const replay = keepBeatsSeen(evening, seen);
    expect(detectorBeatDue(replay, true)).toBe(false);
  });

  it('lands in the second wave of night 2, where nothing else stops the night', () => {
    const state = on(2);
    const sim = new NightSim(2, state.yard, state.seed, outageFor(state));
    let lostAt: number | null = null;
    let bossAt: number | null = null;
    for (let i = 0; i < 60 * 400 && sim.outcome === 'ongoing' && bossAt === null; i++) {
      sim.step(1 / 60);
      for (const event of sim.drainEvents()) {
        if (event.type === 'camera_lost') lostAt = sim.time;
        if (event.type === 'boss_spawn') bossAt = sim.time;
      }
    }
    expect(lostAt).not.toBeNull();
    // Le Tondeur, the only other moment the night stops for, comes in the last wave: well after.
    expect(bossAt === null || bossAt > lostAt! + 20).toBe(true);
  });
});

describe('the Chief’s report at the dawn of day 7', () => {
  it('is written for the detector alone, without a seal, for whoever never touched the rack', () => {
    const report = chiefReport(dawnAfterChief(taken(2)))!;
    expect(report).toEqual({ others: [], bolts: 'none', detector: true, sector: 'portail' });
    expect(report.seal).toBeUndefined();
    // Taken too late to serve, it counts all the same.
    expect(chiefReport(dawnAfterChief(taken(5, { ...newGame(31), orchard: 'spared' })))!.detector).toBe(true);
    // Through the day after, then gone; and nothing for a night that was not held.
    const nextDay = { ...dawnAfterChief(taken(2)), phase: 'day' as const, day: 7 };
    expect(chiefReport(deserialize(serialize(nextDay))!)).toEqual(report);
    expect(chiefReport({ ...nextDay, day: 8 })).toBeNull();
    const lost = dawnAfterChief(taken(2));
    expect(chiefReport({ ...lost, lastNight: { ...lost.lastNight!, survived: false } })).toBeNull();
  });

  it('is not written for nothing, nor for a detector taken once he was gone', () => {
    expect(chiefReport(dawnAfterChief(on(6)))).toBeNull();
    const day7 = { ...dawnAfterChief(on(6)), phase: 'day' as const, day: 7, hoursLeft: DAY_HOURS };
    expect(chiefReport(taken(7, day7))).toBeNull();
  });

  it('adds its line to the crossbow’s report, and lists the other seals broken either way', () => {
    const station = (state: GameState, day: number) => unwrap(travelTo(on(day, state), 'police')).state;
    const parcels = rackParcels(31);
    const right = parcels.findIndex(p => p.content === 'crossbow');
    const decoy = parcels.findIndex(p => p.content !== 'crossbow');
    const both = breakSeal(station(taken(2), 4), right).state;
    expect(chiefReport(dawnAfterChief(both))).toMatchObject({ seal: sealNumber(31), detector: true, others: [] });
    const crossbowOnly = breakSeal(station(newGame(31), 4), right).state;
    expect(chiefReport(dawnAfterChief(crossbowOnly))).toMatchObject({ seal: sealNumber(31), detector: false });
    // A wrong seal broken, the crossbow still under its own: only the detector opens the report, and the seal is on it.
    const wrongOnly = breakSeal(station(taken(2), 4), decoy).state;
    expect(chiefReport(dawnAfterChief(wrongOnly))).toEqual({ others: [parcels[decoy]], bolts: 'none', detector: true, sector: 'portail' });
    expect(chiefReport(dawnAfterChief(breakSeal(station(newGame(31), 4), decoy).state))).toBeNull();
  });
});

describe('what is written and said', () => {
  it('has the deposit tag on the sheet of the case, in both languages, and no promise of a use anywhere', () => {
    expect(scavengeFr.spots.hardware.detector.clue).toContain('“Poste de police. Détecteur de mouvement. Motif : s’éteint au bout de dix secondes. Prêt jeudi.”');
    expect(scavengeEn.spots.hardware.detector.clue).toContain('“Police station. Motion detector. Fault: goes off after ten seconds. Ready Thursday.”');
    for (const table of [scavengeFr, scavengeEn]) {
      expect(table.detector.lit).toBeTruthy();
      expect(table.detector.late).toBeTruthy();
      expect(table.detector.take).toBeTruthy();
    }
    // The old system line told the player what to do with it, and lied from day 3 on.
    expect(fr.night.detector).not.toHaveProperty('found');
    expect(en.night.detector).not.toHaveProperty('found');
    expect(JSON.stringify([fr.night.detector, scavengeFr.detector])).not.toMatch(/Servez-vous|tombe en panne/);
  });

  it('writes the screen, the lead and the use in the Tonight card without a « vous » or a « tu »', () => {
    for (const key of ['screen', 'shop', 'held'] as const) {
      expect(fr.rattle[key]).toBeTruthy();
      expect(en.rattle[key]).toBeTruthy();
      expect(fr.rattle[key]).not.toMatch(/\b(vous|votre|vos|tu|ton|ta|tes|toi)\b/i);
    }
    // The lead names the place, never the object.
    expect(fr.rattle.shop).not.toMatch(/détecteur/i);
    expect(en.rattle.shop).not.toMatch(/detector/i);
  });

  it('writes the numbers of the game out in full: ten seconds of scan, eleven before the whistle', () => {
    expect(SCAN_SECONDS).toBe(10);
    expect(BOSS.chief.whistleEvery).toBe(11);
    for (const words of [scavengeFr.spots.hardware.detector.clue, scavengeFr.detector.lit, fr.rattle.held, fr.beat.detector.rule]) expect(words).toMatch(/dix/i);
    for (const words of [scavengeEn.spots.hardware.detector.clue, scavengeEn.detector.lit, en.rattle.held, en.beat.detector.rule]) expect(words).toMatch(/ten/i);
    expect(fr.voice.vo_baker_chief).toContain('onze');
    // Hugo's promise carries no figure, so it survives a retuned scan.
    expect(fr.voice.vo_detector_promise).toBe('C’est au Chef. Je le lui rapporte dès que ça se calme.');
    expect(fr.voice.vo_detector_promise).not.toMatch(/dix|\d/);
    expect(en.voice.vo_detector_promise).toBeTruthy();
  });

  it('ships Hugo’s promise as a recorded line', () => {
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    expect(recorded.vo_detector_promise).toMatchObject({ kind: 'voice', file: 'vo_detector_promise.mp3' });
  });
});
