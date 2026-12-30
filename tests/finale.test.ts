import { describe, expect, it } from 'vitest';
import { dawnDue, owedDawn } from '../src/core/dawn-due';
import {
  BAR_SECONDS,
  FINAL_CHORD,
  FINALE,
  JAM,
  JAM_MODES,
  SONG,
  barStart,
  chartOf,
  chordRate,
  chordsOf,
  dawnLinesOn,
  dawnSongOf,
  endingsOf,
  fallenHouseOf,
  finaleOf,
  HELPED,
  helpedOf,
  keptOnLeaving,
  LEAVING_LINE,
  leftBeforeSong,
  letGo,
  mayorAtDawn,
  parseRecord,
  planOf,
  playsTheSong,
  recordAfter,
  recordMode,
  sectionAt,
  settle,
  songStarted,
  startJam,
  strum,
  toSemiquaver,
  type Jam,
  type JamMode,
  type JamResult,
  type Note,
  type SectionKind,
} from '../src/core/finale';
import { BOSS_NIGHT } from '../src/core/data/locations';
import { LAST_NIGHT } from '../src/core/data/waves';
import { markEpic } from '../src/core/epics';
import { concludeNight, newGame, startNight } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { NightSim } from '../src/core/night';
import type { GameState, NeighborId, NightReport } from '../src/core/types';
import { linesFor } from '../src/engine/voice';
import { DAWN_SPRITES } from '../src/render/finale-dawn';
import manifest from '../public/assets/manifest.json';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

const CHORDS = chordsOf('hard');

const lost = (day: number, patch: Partial<GameState> = {}): GameState => ({ ...newGame(1), day, phase: 'lost', ...patch });

/** What a lost night left behind: its report, as the simulation writes it. */
const fallen = (night: number, extra: Partial<NightReport> = {}): NightReport => ({
  night,
  survived: false,
  kills: {},
  breaches: 1,
  houseDamage: 100,
  devicesBroken: 0,
  barricadeDamage: { portail: 0, grange: 0, arriere: 0, verger: 0 },
  triggers: 0,
  autoTriggers: 0,
  bossDefeated: null,
  durationSeconds: 90,
  cameraLost: null,
  traps: {},
  ...extra,
});
const NEIGHBOR_OF: Readonly<Record<number, NeighborId>> = Object.fromEntries((Object.keys(BOSS_NIGHT) as NeighborId[]).map((id) => [BOSS_NIGHT[id], id]));

describe('the end: which one', () => {
  it('is the desk for a house lost on any night, the seventh included: the mower is not a way out of a fallen house', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((night) => finaleOf(lost(night)))).toEqual(['desk', 'desk', 'desk', 'desk', 'desk', 'desk', 'desk']);
    for (const night of [1, 2, 3, 4, 5, 6, 7]) expect(endingsOf(finaleOf(lost(night)) ?? 'dawn', true)).toEqual(['finale.desk']);
  });

  it('is the desk for a house the simulation lost on the fifth night', () => {
    let state: GameState = { ...newGame(3), day: 5 };
    const night = startNight(state);
    if (!night.ok) throw new Error('night 5 did not start');
    const sim = new NightSim(5, { ...night.value.yard, devices: [] }, 3);
    for (let t = 0; t < 900 * 60 && sim.outcome === 'ongoing'; t++) sim.step(1 / 60);
    state = concludeNight(night.value, sim);
    expect(state.phase).toBe('lost');
    expect(finaleOf(state)).toBe('desk');
    expect(playsTheSong('desk')).toBe(false);
  });

  it('is the shed only for a run that held the seventh night: the dawn does not send them home', () => {
    const held: GameState = { ...newGame(1), day: 7, phase: 'held' };
    expect(finaleOf(held)).toBe('dawn');
    expect(playsTheSong('dawn')).toBe(true);
    expect(playsTheSong('desk')).toBe(false);
  });

  it('is none for a run that is not over, or that the orchard ended', () => {
    expect(finaleOf(newGame(1))).toBeNull();
    const morning: GameState = { ...newGame(1), day: 3, phase: 'morning' };
    expect(finaleOf(morning)).toBeNull();
    expect(finaleOf(lost(2, { orchard: 'cut', fate: 'throat' }))).toBeNull();
  });
});

describe('the end: what a fallen house says', () => {
  const after = (night: number, extra: Partial<NightReport> = {}, patch: Partial<GameState> = {}): GameState => lost(night, { lastNight: fallen(night, extra), ...patch });

  it('gives the last sentence to the neighbour of the night, when he was in the yard and still standing', () => {
    for (const [night, id] of Object.entries(NEIGHBOR_OF)) {
      expect(fallenHouseOf(after(Number(night), { bossArrived: id }))).toMatchObject({ night: Number(night), neighbor: id });
    }
    expect(Object.keys(NEIGHBOR_OF).map(Number).sort()).toEqual([2, 4, 5, 6, 7]);
  });

  it('gives it to nobody when the house fell before he came, or on a night that is nobody’s', () => {
    for (const night of [1, 2, 3, 4, 5, 6, 7]) expect(fallenHouseOf(after(night)).neighbor).toBeNull();
    // Somebody else's name in the report is not this night's neighbour.
    expect(fallenHouseOf(after(3, { bossArrived: 'mower' })).neighbor).toBeNull();
    expect(fallenHouseOf(after(5, { bossArrived: 'mayor' })).neighbor).toBeNull();
  });

  it('gives it to nobody when he was stopped before the house fell', () => {
    expect(fallenHouseOf(after(2, { bossArrived: 'mower', bossDefeated: 'mower' })).neighbor).toBeNull();
    expect(fallenHouseOf(after(7, { bossArrived: 'mayor', bossDefeated: 'mayor' })).neighbor).toBeNull();
  });

  it('reads a save made before arrivals were recorded as nobody’s sentence', () => {
    const { bossArrived: _never, ...old } = fallen(5, { bossArrived: 'mail' });
    expect(fallenHouseOf(lost(5, { lastNight: old }))).toMatchObject({ night: 5, neighbor: null });
    expect(fallenHouseOf(lost(6, { lastNight: null }))).toMatchObject({ night: 6, neighbor: null });
    // The night is the report's own: the day counter is only read when there is no report.
    expect(fallenHouseOf({ day: 5, shed: 'quiet', lastNight: fallen(4, { bossArrived: 'mechanic' }) })).toMatchObject({ night: 4, neighbor: 'mechanic' });
  });

  it('mentions the tarp from the fifth night on, and only once the shed has been visited', () => {
    for (const shed of ['freed', 'finished', 'chained', 'emptied'] as const) {
      expect([1, 2, 3, 4].map((night) => fallenHouseOf(after(night, {}, { shed })).tarp)).toEqual([false, false, false, false]);
      expect([5, 6, 7].map((night) => fallenHouseOf(after(night, {}, { shed })).tarp)).toEqual([true, true, true]);
    }
    for (const shed of ['quiet', 'waiting'] as const) expect([5, 6, 7].map((night) => fallenHouseOf(after(night, {}, { shed })).tarp)).toEqual([false, false, false]);
    expect(fallenHouseOf(after(6, { bossArrived: 'chief' }, { shed: 'chained' }))).toEqual({ night: 6, neighbor: 'chief', tarp: true, dry: false, porch: false });
  });

  it('has a sentence for every neighbour, the generic one and the tarp, in both languages', () => {
    for (const table of [fr, en]) {
      for (const id of Object.keys(BOSS_NIGHT) as NeighborId[]) expect(table.end.lostTo[id]).toContain('{n}');
      expect(table.end.lostText).toContain('{n}');
      expect(table.end.lostTarp).toBeTruthy();
    }
    expect(fr.end.lostTo.mower.replace('{n}', '2')).toBe('Nuit 2. Il a tondu tout droit, du portail au bureau. La bande est impeccable.');
    expect(fr.end.lostTo.mayor.replace('{n}', '7')).toBe('Nuit 7. Elle a fini son discours dans le bureau. Tu as voté pour la stabilité.');
  });

  it('is written by the simulation: the neighbour is recorded once he comes into the yard, not before', () => {
    const yard = newGame(1).yard;
    const doors = { hp: 1e9, level: 1 } as const;
    const held = { ...yard, devices: [], barricades: { portail: doors, grange: doors, arriere: doors, verger: doors } };
    const early = new NightSim(2, held, 1);
    for (let t = 0; t < 60; t++) early.step(1 / 60);
    expect(early.report().bossArrived).toBeUndefined();
    const whole = new NightSim(2, held, 1);
    for (let t = 0; t < 900 * 60 && whole.outcome === 'ongoing'; t++) whole.step(1 / 60);
    expect(whole.report()).toMatchObject({ bossArrived: 'mower', bossDefeated: null });
    const nobody = new NightSim(1, held, 1);
    for (let t = 0; t < 900 * 60 && nobody.outcome === 'ongoing'; t++) nobody.step(1 / 60);
    expect(nobody.report().bossArrived).toBeUndefined();
  });
});

describe('the end: the seventh dawn', () => {
  it('never has Hugo say they are leaving: that line is out of the pool on the last night, and only then', () => {
    expect(fr.voice[LEAVING_LINE]).toBe('Il fait jour. Ils s’en vont.');
    for (const oneArmed of [false, true]) {
      const usual = linesFor('dawn', oneArmed);
      expect(usual).toContain(LEAVING_LINE);
      for (const night of [1, 2, 3, 4, 5, 6]) expect(dawnLinesOn(night, usual)).toEqual(usual);
      const last = dawnLinesOn(LAST_NIGHT, usual);
      expect(last).not.toContain(LEAVING_LINE);
      expect(last).toHaveLength(usual.length - 1);
      expect(last.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('shows the day and the hour of the complaint in the registered letter', () => {
    expect(fr.finale.calm.when).toBe('Dimanche. 7 h 12.');
    expect(en.finale.calm.when).toBe('Sunday. 7:12 am.');
    expect(fr.registeredLetter.complaint).toContain('dimanche à 7 h 12');
  });
});

describe('the end: left from the pause menu', () => {
  it('counts the ending wherever it is left, and the song only once it is being played', () => {
    expect(keptOnLeaving('letter')).toEqual({ ending: true, song: false });
    expect(keptOnLeaving('shed')).toEqual({ ending: true, song: false });
    expect(keptOnLeaving('jam')).toEqual({ ending: true, song: true });
  });

  it('counts the dawn and never the last chord: a song that was left was not played out', () => {
    for (const stage of ['letter', 'shed', 'jam'] as const) expect(keptOnLeaving(stage).ending).toBe(true);
    expect(endingsOf('dawn', false)).toEqual(['finale.dawn']);
    expect(endingsOf('dawn', true)).toEqual(['finale.dawn', 'finale.chord']);
  });

  it('says the song was given only once its first note was played', () => {
    const held = { ...newGame(7), phase: 'held' as const };
    // An older save, or a song played whole or cut short: the sentence it always had.
    expect(dawnSongOf(held)).toBe('given');
    expect(dawnSongOf(leftBeforeSong(held, 'jam', false))).toBe('given');
    for (const stage of ['letter', 'shed'] as const) expect(dawnSongOf(leftBeforeSong(held, stage, false))).toBe('unplayed');
    // The song again from the end screen, left in the shed, changes nothing either way.
    expect(dawnSongOf(leftBeforeSong(held, 'shed', true))).toBe('given');
    const unplayed = leftBeforeSong(held, 'letter', false);
    expect(dawnSongOf(leftBeforeSong(unplayed, 'shed', true))).toBe('unplayed');
    // The first note, encore or not, clears it for good.
    expect(dawnSongOf(songStarted(unplayed))).toBe('given');
    expect(songStarted(held)).toBe(held);
    expect(songStarted(unplayed).flags).toEqual(held.flags);
  });

  it('comes back to the seventh dawn as long as it was neither played nor left', () => {
    const held = { ...newGame(7), phase: 'held' as const };
    // A run held before this was recorded reopens on its results, as it always did.
    expect(dawnDue(held)).toBe(false);
    const owed = owedDawn(held);
    expect(dawnDue(owed)).toBe(true);
    expect(dawnDue({ ...owed, phase: 'lost' })).toBe(false);
    expect(dawnDue(songStarted(owed))).toBe(false);
    for (const stage of ['letter', 'shed', 'practice'] as const) {
      const left = leftBeforeSong(owed, stage, false);
      expect(dawnDue(left)).toBe(false);
      expect(dawnSongOf(left)).toBe('unplayed');
    }
    // It comes through a save.
    expect(dawnDue(deserialize(serialize(owed))!)).toBe(true);
  });

  it('has a dawn sentence for a song never played, in both languages, that keeps the opening', () => {
    expect(fr.end.dawn.unplayed.startsWith(fr.end.dawn.text.replace('Tu le leur as donné.', ''))).toBe(true);
    expect(en.end.dawn.unplayed.startsWith(en.end.dawn.text.replace('You gave them one.', ''))).toBe(true);
    expect(fr.end.dawn.unplayed).not.toContain('donné');
  });

  it('weighs a song left halfway against the record like any other', () => {
    const left = { mode: 'soft' as const, mown: 41, score: 15, best: 6, hits: 6, perfect: 3, full: false };
    expect(recordAfter(null, left)).toMatchObject({ record: { mown: 41, best: 6 }, beaten: false, previous: null });
    expect(recordAfter({ mown: 30, score: 12, best: 9 }, left)).toMatchObject({ record: { mown: 41, best: 9 }, beaten: true });
  });
});

describe('the end: la Maire at the seventh dawn', () => {
  const dawn = (night: number, extra: Partial<NightReport> = {}): GameState => ({ ...newGame(1), day: night, phase: 'held', lastNight: { ...fallen(night, extra), survived: true } });

  it('finds her stopped when the last night stopped her, and standing when she came and it did not', () => {
    expect(BOSS_NIGHT.mayor).toBe(LAST_NIGHT);
    expect(mayorAtDawn(dawn(LAST_NIGHT, { bossArrived: 'mayor', bossDefeated: 'mayor' }))).toBe('stopped');
    expect(mayorAtDawn(dawn(LAST_NIGHT, { bossArrived: 'mayor' }))).toBe('standing');
  });

  it('says nothing of her when she never came into the yard, or when the report is not of her night', () => {
    expect(mayorAtDawn(dawn(LAST_NIGHT))).toBeNull();
    expect(mayorAtDawn(dawn(6, { bossArrived: 'chief' }))).toBeNull();
    expect(mayorAtDawn({ lastNight: null })).toBeNull();
  });

  it('reads a save made before arrivals were recorded as the dawn that was always shown, unless she was stopped', () => {
    const { bossArrived: _never, ...old } = fallen(LAST_NIGHT, { bossArrived: 'mayor' });
    expect(mayorAtDawn({ lastNight: old })).toBeNull();
    expect(mayorAtDawn({ lastNight: { ...old, bossDefeated: 'mayor' } })).toBe('stopped');
  });

  it('has her after-line for the lectern in the grass, and a line of its own for the lectern she still stands at', () => {
    // Plain text, never recorded: it is shown, not played.
    expect(fr.neighbor.mayor.defeated).toContain('La campagne est terminée.');
    expect(Object.values(fr.voice)).not.toContain(fr.neighbor.mayor.defeated);
    for (const table of [fr, en]) {
      expect(table.finale.mayorStanding.length).toBeGreaterThan(0);
      expect(table.finale.mayorStanding).not.toBe(table.neighbor.mayor.defeated);
    }
  });
});

describe('the end: those Hugo helped', () => {
  const held = (patch: Partial<GameState> = {}): GameState => ({ ...newGame(1), day: LAST_NIGHT, phase: 'held', ...patch });

  it('shows nobody for a week in which nobody was helped, and for a save that has none of the flags', () => {
    expect(helpedOf(held())).toEqual([]);
    expect(helpedOf(held({ flags: {}, shed: 'quiet' }))).toEqual([]);
  });

  it('shows the man across the street once he was brought home, and the family once the boy got through', () => {
    expect(helpedOf(markEpic(held(), 'neighbor'))).toEqual(['neighbour']);
    expect(helpedOf(markEpic(held(), 'cub'))).toEqual(['family']);
    // A walk that was started and lost, or a pact that was refused, helped nobody.
    expect(helpedOf(markEpic(held(), 'gardenWalk'))).toEqual([]);
    expect(helpedOf(markEpic(held(), 'moonPact', 2))).toEqual([]);
  });

  it('shows the baker only when he was let off his chain', () => {
    expect(helpedOf(held({ shed: 'freed' }))).toEqual(['baker']);
    for (const shed of ['quiet', 'waiting', 'chained', 'finished', 'emptied'] as const) expect(helpedOf(held({ shed }))).toEqual([]);
  });

  it('ships every figure it lays in the garden', () => {
    const shipped = manifest as Record<string, { file: string } | undefined>;
    expect(DAWN_SPRITES).toEqual(['boss_mayor_back', 'shed_baker_more_stand', 'finale_family']);
    for (const key of DAWN_SPRITES) expect(shipped[key]?.file).toMatch(/^sprites\//);
  });

  it('shows all three together, in one order', () => {
    expect(helpedOf(markEpic(markEpic(held({ shed: 'freed' }), 'cub'), 'neighbor'))).toEqual(HELPED);
    expect(HELPED).toEqual(['neighbour', 'baker', 'family']);
  });
});

describe('the end: the song, as measured', () => {
  const kinds = (kind: SectionKind) => SONG.sections.filter((s) => s.kind === kind);

  it('covers every bar from the first beat to the final chord, once, in order', () => {
    let next = 0;
    for (const section of SONG.sections) {
      expect(section.from).toBe(next);
      expect(section.to).toBeGreaterThanOrEqual(section.from);
      next = section.to + 1;
    }
    expect(next).toBe(SONG.finalChord.bar);
    expect(sectionAt(FINALE.offset + 0.01)?.kind).toBe('riff');
    expect(sectionAt(barStart(40) + 0.5)?.kind).toBe('solo');
    expect(sectionAt(FINAL_CHORD + 0.1)).toBeNull();
  });

  it('puts the final chord on a beat one, where it was heard, before the silence and the end of the file', () => {
    expect(FINAL_CHORD).toBeCloseTo(FINALE.offset + SONG.finalChord.bar * BAR_SECONDS, 10);
    expect(Math.abs(FINAL_CHORD - SONG.finalChord.measured)).toBeLessThan(0.03);
    expect(SONG.finalChord.ringsUntil).toBeGreaterThan(FINAL_CHORD);
    expect(SONG.finalChord.silence).toBeGreaterThan(SONG.finalChord.ringsUntil);
    expect(SONG.finalChord.silence).toBeLessThan(FINALE.seconds);
  });

  it('turns away from E every other pair of bars, only while the line plays, and peaks inside the solo', () => {
    const [solo] = kinds('solo');
    expect(solo).toBeDefined();
    expect(SONG.peak.from).toBeGreaterThanOrEqual(solo?.from ?? Infinity);
    expect(SONG.peak.to).toBeLessThanOrEqual(solo?.to ?? -Infinity);
    for (const bar of SONG.away) {
      expect(['lead', 'solo', 'outro']).toContain(planOf(bar)?.section.kind);
      expect((bar - 8) % 4).toBeGreaterThanOrEqual(2);
    }
    for (const fill of SONG.fills) {
      expect(planOf(fill.bar)?.fill).toBe(fill.beat);
      expect(fill.beat).toBeGreaterThanOrEqual(1);
      expect(fill.beat).toBeLessThanOrEqual(4);
    }
    // The riff comes round twice: the second time is its own round.
    expect(kinds('riff').map((s) => planOf(s.from)?.round)).toEqual([0, 1]);
  });
});

describe('the end: the chart', () => {
  const chart = chartOf();
  const quaver = 30 / FINALE.bpm;

  it('is the same song every time', () => {
    expect(chartOf()).toEqual(chart);
  });

  it('sits on the beat grid of the track, in order, with room to find the keys', () => {
    expect(chart.length).toBeGreaterThan(120);
    chart.forEach((note, i) => {
      const slots = (note.time - FINALE.offset) / quaver;
      expect(Math.abs(slots - Math.round(slots))).toBeLessThan(1e-6);
      expect(note.chord).toBeGreaterThanOrEqual(0);
      expect(note.chord).toBeLessThan(CHORDS);
      if (i > 0) expect(note.time).toBeGreaterThan((chart[i - 1] as Note).time);
    });
    expect((chart[0] as Note).time).toBeGreaterThanOrEqual(FINALE.offset + FINALE.barsIn * quaver * 8 - 1e-9);
  });

  it('never asks for two notes closer than a quaver, and gets busier', () => {
    for (let i = 1; i < chart.length; i++) expect((chart[i] as Note).time - (chart[i - 1] as Note).time).toBeGreaterThan(quaver - 1e-6);
    const density = (from: number, to: number): number => chart.filter((n) => n.time >= from && n.time < to).length / (to - from);
    expect(density(40, 70)).toBeGreaterThan(density(4, 14));
  });

  it('leaves something to play after leaving is offered, and uses every chord', () => {
    expect(chart.some((n) => n.time > FINALE.skipAfter + 20)).toBe(true);
    expect(new Set(chart.map((n) => n.chord)).size).toBe(CHORDS);
  });
});

describe('the end: strumming', () => {
  const chart: Note[] = [
    { time: 1, chord: 0 },
    { time: 2, chord: 3 },
    { time: 3, chord: 1 },
  ];

  it('scores the right chord on time, better when it is dead on', () => {
    const dead = strum(startJam(), chart, 1.01, 0);
    expect(dead).toMatchObject({ verdict: 'perfect', mown: 3 });
    expect(dead.jam).toMatchObject({ next: 1, combo: 1, perfect: 1, mown: 3, score: 3 });
    const near = strum(startJam(), chart, 1 + JAM.hard.good - 0.01, 0);
    expect(near).toMatchObject({ verdict: 'good', mown: 2 });
    expect(near.jam).toMatchObject({ next: 1, good: 1, score: 2 });
  });

  it('breaks the streak on a wrong chord, and leaves the note to be played', () => {
    const first = strum(startJam(), chart, 1, 0).jam;
    const wrong = strum(first, chart, 2, 5);
    expect(wrong.verdict).toBe('wrong');
    expect(wrong.jam).toMatchObject({ combo: 0, next: 1 });
    expect(strum(wrong.jam, chart, 2.05, 3).verdict).toBe('perfect');
  });

  it('still makes noise between the notes, and none with no chord held', () => {
    const free = strum(startJam(), chart, 0.3, 2);
    expect(free).toMatchObject({ verdict: 'free', mown: 1 });
    expect(free.jam).toMatchObject({ next: 0, combo: 0, strums: 1 });
    const air = strum(startJam(), chart, 1, null);
    expect(air).toMatchObject({ verdict: 'air', mown: 0 });
    expect(air.jam.next).toBe(0);
  });

  it('only credits the first correct stroke on each note, not free strums, wrong chords or air', () => {
    let jam = startJam();
    for (const chord of [null, 3, 5, 1, 0, 0, 0]) jam = strum(jam, chart, 1, chord).jam;
    expect(jam).toMatchObject({ next: 1, score: 3, mown: 8, combo: 1, perfect: 1 });
    expect(settle(jam, chart, 4)).toMatchObject({ missed: 2, score: 3, combo: 0 });
  });

  it('lets go of notes that went by, and counts them', () => {
    const late = settle(strum(startJam(), chart, 1, 0).jam, chart, 2.5);
    expect(late).toMatchObject({ next: 2, missed: 1, combo: 0 });
    const untouched = startJam();
    expect(settle(untouched, chart, 0.5)).toBe(untouched);
  });

  it('tells which notes went by, with time or under a later stroke, and that a wrong chord or another chart let none go', () => {
    const first = strum(startJam(), chart, 1, 0).jam;
    expect(letGo(startJam(), first, chart)).toEqual([]);
    expect(letGo(first, settle(first, chart, 2.5), chart)).toEqual([chart[1]]);
    // The stroke plays the third note, and only the second was let go.
    const late = strum(first, chart, 3, 1);
    expect(late.verdict).toBe('perfect');
    expect(letGo(first, late.jam, chart)).toEqual([chart[1]]);
    expect(letGo(first, strum(first, chart, 2, 5).jam, chart)).toEqual([]);
    expect(letGo(first, { ...first, next: 3, combo: 0 }, chart)).toEqual([]);
    expect(letGo(startJam(), settle(startJam(), chart, 9), chart)).toEqual(chart);
  });

  it('answers a note let go by on the song’s own grid, in either mode, before the ear has moved on', () => {
    const slot = 15 / FINALE.bpm;
    for (const mode of JAM_MODES) for (const { time } of chartOf(mode)) {
      const gone = time + JAM[mode].good + .005, heard = gone + toSemiquaver(gone);
      const beats = (heard - FINALE.offset) / slot;
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6);
      expect(heard - gone).toBeLessThanOrEqual(slot);
    }
    // Before the first beat the grid is the same.
    expect(toSemiquaver(FINALE.offset - .03)).toBeCloseTo(.03);
  });

  it('carries a streak: every eight right notes in a row is one more per strum', () => {
    const long: Note[] = Array.from({ length: 20 }, (_, i) => ({ time: 1 + i * 0.4, chord: i % CHORDS }));
    let jam: Jam = startJam();
    const mown: number[] = [];
    for (const note of long) {
      const result = strum(jam, long, note.time, note.chord);
      jam = result.jam;
      mown.push(result.mown);
    }
    expect(mown[0]).toBe(3);
    expect(mown[7]).toBe(4);
    expect(mown[15]).toBe(5);
    expect(jam).toMatchObject({ combo: 20, best: 20, perfect: 20, missed: 0, score: 7 * 3 + 8 * 4 + 5 * 5 });
  });

  it('plays the whole song clean, and mows more that way than by thrashing', () => {
    const chart = chartOf();
    let clean: Jam = startJam();
    for (const note of chart) clean = strum(clean, chart, note.time, note.chord).jam;
    expect(clean).toMatchObject({ next: chart.length, missed: 0, perfect: chart.length });
    let thrash: Jam = startJam();
    for (let t = 0; t < FINALE.seconds; t += 0.2) thrash = strum(thrash, chart, t + 0.1, 0).jam;
    expect(clean.mown).toBeGreaterThan(thrash.mown * 1.5);
    expect(thrash.mown).toBeGreaterThan(0);
  });

  it('tunes the chord keys to a pentatonic, the last one an octave up', () => {
    expect(chordRate(0)).toBe(1);
    expect(chordRate(CHORDS - 1)).toBeCloseTo(2, 10);
    for (let i = 1; i < CHORDS; i++) expect(chordRate(i)).toBeGreaterThan(chordRate(i - 1));
  });
});

describe('the end: the gentle way to play it', () => {
  const soft = chartOf('soft');
  const hard = chartOf('hard');
  const beat = 60 / FINALE.bpm;

  it('is the same song, with far fewer notes and only three keys', () => {
    expect(chartOf('soft')).toEqual(soft);
    expect(chordsOf('soft')).toBe(3);
    expect(soft.length).toBeGreaterThan(40);
    expect(soft.length).toBeLessThan(hard.length * 0.65);
    for (const note of soft) expect(note.chord).toBeLessThan(3);
    expect(new Set(soft.map((n) => n.chord)).size).toBe(3);
  });

  it('never asks for anything faster than the beat, and lands on it', () => {
    for (let i = 1; i < soft.length; i++) expect((soft[i] as Note).time - (soft[i - 1] as Note).time).toBeGreaterThan(beat - 1e-6);
    for (const note of soft) {
      const beats = (note.time - FINALE.offset) / beat;
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6);
    }
  });

  it('gives the notes longer on screen and forgives a later hand', () => {
    expect(JAM.soft.lead).toBeGreaterThan(JAM.hard.lead * 1.5);
    expect(JAM.soft.good).toBeGreaterThan(JAM.hard.good);
    const note = soft[0] as Note;
    const late = note.time + JAM.hard.good + 0.05;
    expect(strum(startJam(), soft, late, note.chord, 'soft').verdict).toBe('good');
    expect(strum(startJam(), soft, late, note.chord, 'hard').verdict).not.toBe('good');
    // A note is only let go once the wider window has closed.
    expect(settle(startJam(), soft, late, 'soft').next).toBe(0);
    expect(settle(startJam(), soft, late, 'hard').next).toBe(1);
  });

  it('plays clean from end to end, on three chords that belong to the key', () => {
    let jam: Jam = startJam();
    for (const note of soft) jam = strum(jam, soft, note.time, note.chord, 'soft').jam;
    expect(jam).toMatchObject({ next: soft.length, missed: 0, perfect: soft.length });
    // E, A, B: root, fourth, fifth.
    expect([0, 1, 2].map((chord) => Math.round(12 * Math.log2(chordRate(chord, 'soft'))))).toEqual([0, 5, 7]);
  });

  it('knows exactly two ways to play', () => {
    expect(JAM_MODES).toEqual(['soft', 'hard']);
  });
});

/** Which bar of the track a moment falls in. */
const barAt = (time: number): number => Math.floor((time - FINALE.offset) / BAR_SECONDS + 1e-9);
/** Notes per bar, averaged over a set of bars. */
const perBar = (chart: readonly Note[], bars: readonly number[]): number => (bars.length === 0 ? 0 : chart.filter((n) => bars.includes(barAt(n.time))).length / bars.length);
/** The played bars (after the count-in, before the final chord) that pass a test. */
const barsWhere = (test: (bar: number) => boolean): number[] => Array.from({ length: SONG.finalChord.bar - FINALE.barsIn }, (_, i) => i + FINALE.barsIn).filter(test);
const kindOf = (bar: number): SectionKind | undefined => planOf(bar)?.section.kind;
const MODES: readonly JamMode[] = ['soft', 'hard'];

describe('the end: the chart follows the song', () => {
  it('ends on the final chord, on the root, after the drums have had the last two beats to themselves', () => {
    for (const mode of MODES) {
      const chart = chartOf(mode);
      expect(chart.at(-1)).toEqual({ time: FINAL_CHORD, chord: 0 });
      expect(FINAL_CHORD - (chart.at(-2) as Note).time).toBeGreaterThanOrEqual(2 * (60 / FINALE.bpm) - 1e-9);
    }
  });

  it('leaves every drum fill to the drums', () => {
    for (const mode of MODES) {
      const chart = chartOf(mode);
      for (const fill of SONG.fills) {
        const from = barStart(fill.bar) + (fill.beat - 1) * (60 / FINALE.bpm);
        expect(chart.filter((n) => n.time >= from - 1e-9 && n.time < barStart(fill.bar + 1) - 1e-9)).toEqual([]);
      }
    }
  });

  it('sits on the root while the riff chugs', () => {
    for (const mode of MODES) {
      const riff = chartOf(mode).filter((n) => sectionAt(n.time)?.kind === 'riff');
      expect(riff.filter((n) => n.chord === 0).length).toBeGreaterThan(riff.length / 2);
    }
  });

  it('breathes where the line holds a note, and moves where it moves', () => {
    for (const mode of MODES) {
      const chart = chartOf(mode);
      const line = (bar: number) => kindOf(bar) === 'lead' || kindOf(bar) === 'solo';
      const away = barsWhere((bar) => line(bar) && planOf(bar)?.away === true);
      const home = barsWhere((bar) => line(bar) && planOf(bar)?.away === false);
      expect(perBar(chart, away)).toBeLessThan(perBar(chart, home) * 0.75);
    }
  });

  it('plays each section its own way: no bar of the line is played like a bar of the riff', () => {
    for (const mode of MODES) {
      const chart = chartOf(mode);
      const shape = (bar: number): string =>
        chart
          .filter((n) => barAt(n.time) === bar)
          .map((n) => `${Math.round((n.time - barStart(bar)) / (BAR_SECONDS / 8))}:${n.chord}`)
          .join(' ');
      const riff = new Set(barsWhere((bar) => kindOf(bar) === 'riff').map(shape));
      for (const bar of barsWhere((bar) => kindOf(bar) === 'lead' || kindOf(bar) === 'solo')) expect(riff.has(shape(bar))).toBe(false);
    }
  });

  it('gets busier the second time the riff comes round', () => {
    for (const mode of MODES) {
      const chart = chartOf(mode);
      const [first, again] = barsWhere((bar) => kindOf(bar) === 'riff').reduce<[number[], number[]]>(
        (split, bar) => {
          split[planOf(bar)?.round === 0 ? 0 : 1].push(bar);
          return split;
        },
        [[], []],
      );
      expect(perBar(chart, again)).toBeGreaterThan(perBar(chart, first));
    }
  });

  it('makes the solo the high point of the furious way: its peak the busiest stretch, the solo the highest', () => {
    const hard = chartOf('hard');
    const peak = barsWhere((bar) => planOf(bar)?.peak === true);
    expect(Math.max(...peak.map((bar) => perBar(hard, [bar])))).toBe(8);
    for (const kind of ['riff', 'lead', 'outro'] as const) expect(perBar(hard, peak)).toBeGreaterThan(perBar(hard, barsWhere((bar) => kindOf(bar) === kind)));
    expect(perBar(hard, peak)).toBeGreaterThan(perBar(hard, barsWhere((bar) => kindOf(bar) === 'solo' && planOf(bar)?.peak === false)));
    const height = (notes: readonly Note[]) => notes.reduce((sum, n) => sum + n.chord, 0) / Math.max(1, notes.length);
    const inSolo = hard.filter((n) => sectionAt(n.time)?.kind === 'solo');
    for (const kind of ['riff', 'lead'] as const) expect(height(inSolo)).toBeGreaterThan(height(hard.filter((n) => sectionAt(n.time)?.kind === kind)) + 0.5);
  });

  it('makes the solo the busiest stretch of the gentle way too, within its one note a beat', () => {
    const soft = chartOf('soft');
    const solo = perBar(soft, barsWhere((bar) => kindOf(bar) === 'solo'));
    for (const kind of ['riff', 'lead', 'outro'] as const) expect(solo).toBeGreaterThan(perBar(soft, barsWhere((bar) => kindOf(bar) === kind)));
  });
});

describe('the end: what is kept of the song', () => {
  const result = (score: number, mown: number, best = 10): JamResult => ({
    mode: 'soft', score, mown, best, hits: 30, perfect: 5, full: false,
  });

  it('counts a song played both ways as the gentle one', () => {
    expect(recordMode(['hard'])).toBe('hard');
    expect(recordMode(['hard', 'soft'])).toBe('soft');
    expect(recordMode(['soft'])).toBe('soft');
    expect(recordMode([])).toBe('soft');
  });

  it('keeps the highest guitar score, streak and total independently', () => {
    const first = recordAfter(null, result(120, 400, 14));
    expect(first).toEqual({ record: { score: 120, mown: 400, best: 14 }, beaten: false, previous: null });
    const worse = recordAfter(first.record, result(90, 1500, 30));
    expect(worse).toMatchObject({ record: { score: 120, mown: 1500, best: 30 }, beaten: false });
    expect(recordAfter(worse.record, result(120, 1900)).beaten).toBe(false);
    const better = recordAfter(worse.record, result(121, 165, 3));
    expect(better).toEqual({ record: { score: 121, mown: 1500, best: 30 }, beaten: true, previous: worse.record });
  });

  it('finishes the song without setting a record for the blade alone', () => {
    const idle = { ...result(0, 1480, 0), full: true, hits: 0, perfect: 0 };
    expect(recordAfter(null, idle)).toEqual({ record: null, previous: null, beaten: false });
    const prior = { score: 3, mown: 70, best: 1 };
    expect(recordAfter(prior, idle)).toEqual({ record: prior, previous: prior, beaten: false });
  });

  it('preserves old totals without treating them as guitar points', () => {
    const old = parseRecord({ mown: 1480, best: 32 });
    expect(old).toEqual({ mown: 1480, best: 32, score: 0 });
    const first = recordAfter(old, result(74, 120));
    expect(first).toEqual({ record: { score: 74, mown: 1480, best: 32 }, previous: old, beaten: false });
    expect(parseRecord(first.record)).toEqual(first.record);
  });

  it('reads a stored record defensively', () => {
    for (const garbage of [null, 'x', 12, [], { mown: -1, best: 2 }, { mown: 1.5, best: 2 }, { mown: 3 }]) expect(parseRecord(garbage)).toBeNull();
    for (const score of [null, -1, 1.5, 42, '3']) expect(parseRecord({ mown: 12, best: 4, score })).toBeNull();
  });

  it('counts the endings it reached: the scene, and the last chord when the song was played out', () => {
    expect(endingsOf('desk', false)).toEqual(['finale.desk']);
    expect(endingsOf('desk', true)).toEqual(['finale.desk']);
    expect(endingsOf('dawn', false)).toEqual(['finale.dawn']);
    expect(endingsOf('dawn', true)).toEqual(['finale.dawn', 'finale.chord']);
  });
});
