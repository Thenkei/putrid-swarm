import { afterEach, describe, expect, it, vi } from 'vitest';
import { withBeatSeen } from '../src/core/beats';
import { BOSS_NIGHT } from '../src/core/data/locations';
import { epicFlag, markEpic } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { mechanicKnocks, pinnedInvoice } from '../src/core/mechanic-invoice';
import { deserialize, serialize } from '../src/core/save';
import { hasDaylight } from '../src/core/stove';
import {
  canFreeTape, freeTape, nightRecorded, postmanPoints, settleTape, sleeveKept, sleeveSeen, TAPE_FREE_HOURS, TAPE_NIGHT, tapeCardRead, tapeEcho,
  tapeJammed, tapeLead, tapeMorning, tapeOutcome, tapeRelief, tvCorner, tvCornerCalls, type TapeOutcome,
} from '../src/core/tape';
import type { GameState, NightReport } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { daybreakOf, rememberDaybreak } from '../src/scenes/day-retry';
import { story } from '../src/scenes/find-notes';
import { notebookEntries, recordDiscoveries } from '../src/scenes/notebook-entries';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

const on = (day: number, state: GameState = newGame(21)): GameState => ({ ...state, day, phase: 'day', where: 'home' });
const report = (night: number, extra: Partial<NightReport> = {}): NightReport => ({
  night, survived: true, kills: {}, breaches: 0, houseDamage: 0, devicesBroken: 0, barricadeDamage: { portail: 0, grange: 0, arriere: 0, verger: 0 },
  triggers: 0, autoTriggers: 0, bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, ...extra,
});
/** Night 4 as the film leaves it, then the dawn after. */
const evening = (state: GameState = on(TAPE_NIGHT)): GameState => ({ ...state, phase: 'night' });
const dawn = (state: GameState): GameState => ({ ...state, day: TAPE_NIGHT, phase: 'morning', lastNight: report(TAPE_NIGHT, { mechanicStoppedAt: 'verger' }) });
const played = (outcome: TapeOutcome, state: GameState = evening()): GameState => settleTape(markEpic(state, 'vhsPlayed'), outcome);
const jammed = on(TAPE_NIGHT + 1, played('jammed'));
const page = (state: GameState) => notebookEntries(state).filter(entry => entry.topic === 'vhs').map(entry => entry.id);

describe('the NUIT IV tape', () => {
  it('keeps the sleeve off the desk and out of mind in a save that never met it', () => {
    const state = deserialize(serialize(newGame(4)))!;
    expect(sleeveKept(state)).toBe(false);
    expect(sleeveSeen(state)).toBe(false);
  });

  it('does not count the dispatch slip as a look at the sleeve', () => {
    const slip = markEpic(markEpic(newGame(4), 'notes.vhs', 1), 'examined.vhs', 1);
    expect(sleeveSeen(slip)).toBe(false);
    expect(sleeveKept(slip)).toBe(false);
  });

  it('remembers a sleeve that was looked at and left on the parcel', () => {
    const looked = markEpic(markEpic(newGame(4), 'notes.vhs', 3), 'examined.vhs', 1);
    expect(sleeveSeen(looked)).toBe(true);
    expect(sleeveKept(looked)).toBe(false);
    expect(sleeveSeen(markEpic(newGame(4), 'examined.vhs', 2))).toBe(true);
  });

  it('only pays the double fee for a sleeve Hugo took home', () => {
    const seen = markEpic(newGame(4), 'examined.vhs', 2);
    const kept = markEpic(seen, 'vhs');
    expect(postmanPoints(sleeveKept(seen))).toBe(200);
    expect(postmanPoints(sleeveKept(kept))).toBe(400);
  });

  it('puts a pocketed sleeve beside the tape', () => {
    const kept = markEpic(newGame(4), 'vhs');
    expect(sleeveKept(kept)).toBe(true);
    expect(sleeveSeen(kept)).toBe(true);
  });

  it('files the note about the double on the tape page, before the knocking', () => {
    const played = markEpic(markEpic(newGame(4), 'found.knock'), 'found.stuntDouble');
    const tape = discoveredEvidence(played).filter(f => f.page === 'vhs');
    expect(tape).toHaveLength(2);
    expect(tape[0]!.text).toContain('Cachet double');
    expect(discoveredEvidence(markEpic(newGame(4), 'found.knock')).filter(f => f.page === 'vhs')).toHaveLength(1);
  });

  it('prints the label from the picture it was read on', () => {
    const read = markEpic(newGame(4), 'found.rewind');
    const print = (state: typeof read) => discoveredEvidence(state).find(f => f.page === 'vhs')!.picture!;
    expect(print(read).url).toContain('epic-vhs-tape');
    expect(print(markEpic(read, 'vhs')).url).toContain('epic-vhs-signed');
    // Both prints stay inside their painting.
    for (const { crop } of [print(read), print(markEpic(read, 'vhs'))]) {
      const [x, y, w, h] = crop!;
      expect(x + w).toBeLessThanOrEqual(1);
      expect(y + h).toBeLessThanOrEqual(1);
    }
  });
});

describe('the television corner on day 4', () => {
  it('is a room of the house on the day of the film, and no other day while nothing is stuck', () => {
    expect(tvCorner(on(TAPE_NIGHT))).toBe('card');
    for (const day of [1, 2, 3, 5, 6, 7]) expect(tvCorner(on(day)), `day ${day}`).toBeUndefined();
  });

  it('never calls on its day: nothing in it waits to be done', () => {
    expect(tvCornerCalls(on(TAPE_NIGHT))).toBe(false);
    expect(tvCornerCalls(markEpic(on(TAPE_NIGHT), 'found.tapeCard'))).toBe(false);
  });

  it('leaves the parcel trolley on the post office pin once the card is read, until the sleeve is pocketed, that day only', () => {
    const read = markEpic(on(TAPE_NIGHT), 'found.tapeCard');
    expect(tapeCardRead(on(TAPE_NIGHT))).toBe(false);
    expect(tapeLead(on(TAPE_NIGHT))).toBe(false);
    expect(tapeLead(read)).toBe(true);
    expect(tapeLead(markEpic(read, 'vhs'))).toBe(false);
    expect(tapeLead({ ...read, day: TAPE_NIGHT + 1 })).toBe(false);
    // Only read on the parcel, the sleeve is still there to take.
    expect(tapeLead(markEpic(read, 'notes.vhs', 2))).toBe(true);
    const independent = markEpic(on(TAPE_NIGHT), 'examined.vhs', 2);
    expect(tapeLead(independent)).toBe(true);
    expect(tapeLead(markEpic(independent, 'vhs'))).toBe(false);
    expect(tapeLead(markEpic(on(TAPE_NIGHT), 'notes.vhs', 1))).toBe(false);
  });

  it('writes the card and the two tapes on the tape page of the notebook, in the first person', () => {
    const notes = discoveredEvidence(markEpic(markEpic(on(TAPE_NIGHT), 'found.tapeCard'), 'found.tapeDeck')).filter(found => found.page === 'vhs');
    expect(notes.map(found => found.id)).toEqual(['tapeCard', 'tapeDeck']);
    expect(notes[0]!.text).toMatch(/rappel du vidéoclub.*louée pour une nuit.*par la poste/);
    expect(notes[1]!.text).toMatch(/Un seul magnétoscope pour deux cassettes/);
    for (const note of notes) expect(note.text).not.toMatch(/\btu\b|\bvous\b/i);
  });

  it('puts the four stills of the film on the back of the sleeve, and a fifth torn off, as it is pocketed and in the notebook', () => {
    const back = 'Au dos, quatre vignettes\u00a0: les halles, le cinéma, le dessous des rails, le garage. La cinquième est arrachée.';
    expect(story('vhs').result).toBe('La ficelle serre encore le bordereau. Tu gardes la jaquette et la dédicace du facteur. ' + back);
    const kept = notebookEntries(markEpic(on(TAPE_NIGHT), 'vhs')).find(entry => entry.id === 'vhs.kept')!;
    // The note ends on what he means to do with it: the film is for tonight, before they come.
    expect(kept.text.endsWith(back + ' Ce soir, avant qu’ils arrivent, je regarde le film.')).toBe(true);
  });
});

describe('how the film leaves the recorder on night 4', () => {
  it('keeps one outcome with the run, through a save, and none before the film', () => {
    expect(tapeOutcome(evening())).toBeUndefined();
    for (const outcome of ['rewound', 'jammed', 'early', 'unplayed'] as const) {
      const state = settleTape(evening(), outcome);
      expect(tapeOutcome(state)).toBe(outcome);
      expect(tapeOutcome(deserialize(serialize(state))!)).toBe(outcome);
    }
  });

  it('lets a night played again decide again: the last outcome is the one that counts', () => {
    expect(tapeOutcome(settleTape(settleTape(evening(), 'jammed'), 'rewound'))).toBe('rewound');
    expect(tapeJammed(settleTape(settleTape(evening(), 'jammed'), 'rewound'))).toBe(false);
  });

  it('jams only when ejected at the red gate: rewound there, ejected before it or never played, the tape comes out whole', () => {
    expect(tapeJammed(played('jammed'))).toBe(true);
    for (const outcome of ['rewound', 'early'] as const) expect(tapeJammed(played(outcome)), outcome).toBe(false);
    expect(tapeJammed(settleTape(evening(), 'unplayed'))).toBe(false);
    expect(tapeJammed(evening())).toBe(false);
  });

  it('does not record the night while the film is stuck in the only recorder, and changes nothing else', () => {
    expect(nightRecorded(evening())).toBe(true);
    expect(nightRecorded(played('rewound'))).toBe(true);
    expect(nightRecorded(played('jammed'))).toBe(false);
    // The nights after it too, for as long as nobody frees it.
    expect(nightRecorded({ ...jammed, day: 6, phase: 'night' })).toBe(false);
    const before = evening(), after = played('jammed');
    expect({ ...after, flags: before.flags }).toEqual(before);
    expect(Object.keys(after.flags).filter(key => !(key in before.flags))).toEqual(['epic.vhsPlayed', 'epic.tapeOutcome']);
  });

  it('leaves Gérard’s knocking on its own rule, whatever became of the tape', () => {
    const withMoped = markEpic(markEpic(evening(), 'moped'), 'mopedDay', 3);
    for (const outcome of ['rewound', 'jammed', 'early', 'unplayed'] as const) {
      expect(mechanicKnocks(settleTape(withMoped, outcome)), outcome).toBe(true);
      expect(mechanicKnocks(settleTape(evening(), outcome)), outcome).toBe(false);
    }
  });
});

describe('the dawn after the film', () => {
  it('says where the tape is, for whoever pressed play: four states, the sleeve telling two of them apart', () => {
    expect(tapeMorning(dawn(played('rewound')), TAPE_NIGHT)).toBe('rewound');
    expect(tapeMorning(dawn(played('rewound', markEpic(evening(), 'vhs'))), TAPE_NIGHT)).toBe('sleeved');
    expect(tapeMorning(dawn(played('early')), TAPE_NIGHT)).toBe('early');
    expect(tapeMorning(dawn(played('jammed')), TAPE_NIGHT)).toBe('jammed');
  });

  it('has no sheet for a tape never played, nor on any other dawn', () => {
    expect(tapeMorning(dawn(settleTape(evening(), 'unplayed')), TAPE_NIGHT)).toBeUndefined();
    expect(tapeMorning(dawn(evening()), TAPE_NIGHT)).toBeUndefined();
    expect(tapeMorning(dawn(played('jammed')), TAPE_NIGHT + 1)).toBeUndefined();
  });

  it('keeps the sheet of a save from before the outcome was kept', () => {
    expect(tapeMorning(dawn(markEpic(evening(), 'vhsPlayed')), TAPE_NIGHT)).toBe('legacy');
  });

  it('writes one line per outcome on the tape page, the unplayed tape included', () => {
    const lines = {
      tapeRewound: 'J’ai rembobiné au portail rouge. Première fois que je fais ce qu’une étiquette me demande.',
      tapeJam: 'La cassette du vidéoclub est coincée dans le magnétoscope. Les caméras n’ont rien enregistré cette nuit. C’était écrit sur l’étiquette.',
      tapeEarly: 'Sortie avant le portail rouge. Je ne saurai pas ce que la bande y fait.',
      tapeUnplayed: 'Je ne l’ai pas regardée. Elle a passé cette soirée-là comme les autres.',
    };
    for (const [id, text] of Object.entries(lines)) {
      const found = discoveredEvidence(markEpic(dawn(evening()), 'found.' + id)).find(note => note.id === id);
      expect(found, id).toMatchObject({ page: 'vhs', text });
    }
  });
});

describe('the film stuck in the recorder', () => {
  it('brings the television corner back from day 5, calling, for as long as it is stuck', () => {
    for (const day of [5, 6, 7]) {
      expect(tvCorner(on(day, jammed)), `day ${day}`).toBe('jammed');
      expect(tvCornerCalls(on(day, jammed)), `day ${day}`).toBe(true);
    }
    // On the day of the film itself the room is still the reminder's.
    expect(tvCorner(on(TAPE_NIGHT, played('jammed')))).toBe('card');
    for (const outcome of ['rewound', 'early', 'unplayed'] as const) expect(tvCorner(on(5, played(outcome))), outcome).toBeUndefined();
  });

  it('is freed with a quarter of an hour of daylight, once, and the nights are recorded again', () => {
    expect(TAPE_FREE_HOURS).toBe(0.25);
    expect(canFreeTape(jammed)).toBe(true);
    const freed = freeTape(jammed);
    expect(jammed.hoursLeft - freed.hoursLeft).toBe(0.25);
    expect(tapeJammed(freed)).toBe(false);
    expect(nightRecorded({ ...freed, phase: 'night' })).toBe(true);
    expect(tapeOutcome(freed)).toBe('jammed');
    expect(canFreeTape(freed)).toBe(false);
    expect(freeTape(freed)).toBe(freed);
    expect(tapeJammed(deserialize(serialize(freed))!)).toBe(false);
  });

  it('is not offered on the night it jams, at dawn, on a tape that came out whole, or in daylight the day no longer has', () => {
    expect(freeTape(played('jammed'))).toEqual(played('jammed'));
    expect(canFreeTape(dawn(played('jammed')))).toBe(false);
    expect(canFreeTape(on(5, played('rewound')))).toBe(false);
    const late = { ...jammed, hoursLeft: 0.2 };
    expect(hasDaylight(late, TAPE_FREE_HOURS)).toBe(false);
    expect(tvCornerCalls(late)).toBe(false);
    expect(tvCorner(late)).toBe('jammed');
    expect(freeTape(late)).toBe(late);
    expect(tapeJammed(late)).toBe(true);
  });

  it('keeps the room for the day it was freed, quiet, and gives it up the day after', () => {
    const freed = freeTape(on(6, jammed));
    expect(tvCorner(freed)).toBe('freed');
    expect(tvCornerCalls(freed)).toBe(false);
    expect(tvCorner(on(7, freed))).toBeUndefined();
  });

  it('never freed, leaves every later night unrecorded and nothing else', () => {
    for (const day of [5, 6, 7]) expect(nightRecorded({ ...on(day, jammed), phase: 'night' }), `night ${day}`).toBe(false);
  });
});

describe('a day played again', () => {
  afterEach(() => vi.unstubAllGlobals());
  const storage = () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  };
  /** Lost with the gun empty: the night that offers its day again whatever its number. */
  const lostDry = (state: GameState, night: number): GameState => ({ ...state, phase: 'lost', lastNight: { ...report(night), survived: false, dry: true } });

  it('puts the two tapes back as they were on the morning of day 4: Mamie in the recorder, the card unread', () => {
    storage();
    const morning = on(TAPE_NIGHT);
    rememberDaybreak(morning);
    const night = played('jammed', evening(markEpic(markEpic(morning, 'found.tapeCard'), 'vhs')));
    const again = daybreakOf(lostDry(night, TAPE_NIGHT))!;
    expect(tapeOutcome(again)).toBeUndefined();
    expect(tapeJammed(again)).toBe(false);
    expect(tapeCardRead(again)).toBe(false);
    expect(sleeveKept(again)).toBe(false);
    expect(epicFlag(again, 'vhsPlayed')).toBe(0);
    expect(tvCorner(again)).toBe('card');
  });

  it('puts the film back in the recorder on a later morning it was stuck on, however the lost day ended', () => {
    storage();
    rememberDaybreak(jammed);
    const freed = freeTape(jammed);
    expect(tapeJammed(freed)).toBe(false);
    const again = daybreakOf(lostDry({ ...freed, phase: 'night' }, TAPE_NIGHT + 1))!;
    expect(tapeJammed(again)).toBe(true);
    expect(tvCorner(again)).toBe('jammed');
    expect(again.hoursLeft).toBe(jammed.hoursLeft);
  });
});

describe('what the tape leaves in the notebook later', () => {
  const withMoped = (state: GameState) => markEpic(markEpic(state, 'moped'), 'mopedDay', 3);
  const readSleeve = (state: GameState) => markEpic(state, 'notes.vhs', 2);

  it('sets his line of the post office beside Gérard’s slip while the moped is on it, and concludes nothing', () => {
    const slip = dawn(withMoped(readSleeve(played('rewound'))));
    expect(BOSS_NIGHT.mechanic).toBe(TAPE_NIGHT);
    expect(pinnedInvoice(slip)?.moped).toBe('whole');
    expect(sleeveSeen(slip)).toBe(true);
    expect(tapeEcho(slip)).toBe(true);
    const echo = notebookEntries(slip).find(entry => entry.id === 'tape.echo')!;
    expect(echo.text).toBe('Au jour 4, j’ai dit que la cassette n’était pas perdue, qu’elle était chez moi. Sur le double de Gérard, ce matin\u00a0: «\u00a0Une mobylette, retrouvée chez le client.\u00a0»');
    // No sleeve read, so nothing said; no moped on the slip, so nothing to set it beside.
    expect(tapeEcho(dawn(withMoped(played('rewound'))))).toBe(false);
    expect(tapeEcho(dawn(readSleeve(played('rewound'))))).toBe(false);
    expect(tapeEcho(on(TAPE_NIGHT, withMoped(readSleeve(evening()))))).toBe(false);
  });

  it('keeps that line once the slip is gone from the boards, and never invents it afterwards', () => {
    const slip = recordDiscoveries(dawn(withMoped(readSleeve(played('rewound')))));
    const later = on(TAPE_NIGHT + 2, { ...slip, lastNight: report(TAPE_NIGHT + 1) });
    expect(pinnedInvoice(later)).toBeNull();
    expect(page(later)).toContain('tape.echo');
    expect(page(on(TAPE_NIGHT + 2, withMoped(readSleeve(played('rewound')))))).not.toContain('tape.echo');
  });

  it('touches the Mail Carrier’s night for whoever saw the double on screen with the sleeve in mind', () => {
    const seen = markEpic(played('rewound'), 'found.stuntDouble');
    expect(tapeRelief(seen)).toBe(false);
    const arrived = withBeatSeen(on(5, seen), 'arrival:mail');
    expect(tapeRelief(arrived)).toBe(true);
    expect(notebookEntries(arrived).find(entry => entry.id === 'tape.relief')!.text).toBe('Dans le film, le titulaire avait une doublure. Sa remplaçante n’en a pas.');
    expect(tapeRelief(withBeatSeen(on(5, played('rewound')), 'arrival:mail'))).toBe(false);
  });
});

describe('what Hugo says about the tape', () => {
  it('has four lines, recorded, in both languages', () => {
    expect(fr.voice.vo_tape_sleeve).toBe('Non rendue, non rendue… Elle est pas perdue. Elle est chez moi.');
    expect(fr.voice.vo_tape_jam).toBe('Bon. Mamie attendra.');
    expect(fr.voice.vo_tape_rewound).toBe('Rembobinée. Qu’ils viennent me la réclamer, maintenant.');
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    for (const id of ['vo_tape_sleeve', 'vo_tape_tonight', 'vo_tape_jam', 'vo_tape_rewound'] as const) {
      expect(en.voice[id]).toBeTruthy();
      expect(recorded[id]).toMatchObject({ kind: 'voice', file: id + '.mp3' });
    }
  });
});
