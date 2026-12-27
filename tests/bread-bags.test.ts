import { describe, expect, it } from 'vitest';
import { BOSS } from '../src/core/data/enemies';
import { markEpic } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { MAILBOX_HOURS, mailboxPapers, slipInBox } from '../src/core/mailbox';
import { deserialize, serialize } from '../src/core/save';
import {
  BREAD,
  NOTHING_HELD,
  SHED,
  breadSheets,
  canFree,
  carriesWifeNote,
  errandOf,
  latchLeftUp,
  press,
  promptsOf,
  pullOf,
  resultOf,
  shedDoorSign,
  silenceCeilingOf,
  startShed,
  tick,
  wifeNoteWaits,
  type Held,
  type Shed,
} from '../src/core/shed';
import type { GameState, ShedChapter } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

const STEP = 1 / 60;
const on = (day: number, hoursLeft = 12, state: GameState = newGame(21)): GameState => ({ ...state, day, phase: 'day', where: 'home', hoursLeft });
const read = (state: GameState, ...sheets: string[]): GameState => sheets.reduce((s, sheet) => markEpic(s, 'found.' + sheet), state);

/** Time passing in the shed with keys held, until `done` or `limit` seconds. Returns the shed and the seconds it took. */
function hold(shed: Shed, held: Partial<Held>, done: (shed: Shed) => boolean, limit = 30): { shed: Shed; seconds: number } {
  const keys: Held = { ...NOTHING_HELD, ...held };
  let seconds = 0;
  while (!done(shed) && seconds < limit) {
    shed = tick(shed, STEP, keys).shed;
    seconds += STEP;
  }
  return { shed, seconds };
}
const atThePost = (briefed: boolean): Shed => hold(startShed(briefed), { forward: true }, s => s.beat === 'play').shed;

describe('the baker’s round before the shed, dawn by dawn', () => {
  it('leaves one empty bag on the latch after night 1, nothing on the orchard’s morning, the note and three bags after night 3', () => {
    expect(breadSheets(1)).toEqual(['bag']);
    expect(breadSheets(2)).toEqual([]);
    expect(breadSheets(3)).toEqual(['note', 'bags']);
    for (const night of [0, 4, 5, 6, 7]) expect(breadSheets(night), `night ${night}`).toEqual([]);
    expect(BREAD.noteNight).toBe(SHED.night - 1);
  });

  it('adds a single sheet to the dawn of day 2, which has room for one more', () => {
    expect(breadSheets(BREAD.firstBagNight)).toHaveLength(1);
  });

  it('writes one notebook line per sheet opened, on the page of the house and not of the post', () => {
    const lines = (state: GameState) => discoveredEvidence(state).filter(f => ['breadBag', 'wifeNote', 'breadBags', 'latchUp'].includes(f.id));
    expect(lines(on(2))).toEqual([]);
    expect(lines(read(on(2), 'breadBag')).map(f => f.id)).toEqual(['breadBag']);
    const all = lines(read(on(4), 'breadBag', 'wifeNote', 'breadBags', 'latchUp'));
    expect(all.map(f => f.id)).toEqual(['breadBag', 'wifeNote', 'breadBags', 'latchUp']);
    for (const line of all) expect(line.page).toBe('home');
  });

  it('keeps what was read across a save', () => {
    const kept = deserialize(serialize(read(on(4), 'wifeNote', 'breadBags')))!;
    expect(carriesWifeNote(kept)).toBe(true);
    expect(latchLeftUp(kept)).toBe(true);
  });
});

describe('her note in the mailbox on day 4', () => {
  const noon = MAILBOX_HOURS.slipFrom;

  it('waits there all of day 4 for whoever did not read it at dawn, and is gone after the night', () => {
    expect(wifeNoteWaits(on(4))).toBe(true);
    expect(wifeNoteWaits(on(4, 0))).toBe(true);
    expect(wifeNoteWaits({ ...on(3), phase: 'morning' })).toBe(false);
    expect(wifeNoteWaits(on(3))).toBe(false);
    expect(wifeNoteWaits({ ...on(4), phase: 'night' })).toBe(false);
    expect(wifeNoteWaits({ ...on(4), phase: 'morning' })).toBe(false);
    expect(wifeNoteWaits(on(5))).toBe(false);
  });

  it('leaves the box once read, at dawn or in the yard', () => {
    expect(wifeNoteWaits(read(on(4), 'wifeNote'))).toBe(false);
    expect(mailboxPapers(read(on(4), 'wifeNote'))).toEqual([]);
  });

  it('is alone in the box until noon, then shares it with the Mail Carrier’s slip, oldest first', () => {
    expect(BOSS.mail.deliveryNight - 1).toBe(BREAD.noteNight + 1);
    expect(mailboxPapers(on(4, 12))).toEqual(['breadNote']);
    expect(mailboxPapers(on(4, noon + 0.25))).toEqual(['breadNote']);
    expect(mailboxPapers(on(4, noon))).toEqual(['breadNote', 'slip']);
    expect(mailboxPapers(on(4, 0))).toEqual(['breadNote', 'slip']);
  });

  it('is not lost when the slip arrives, and the slip does not wait for it', () => {
    // Unread at noon: both. Read after noon: the slip stays. Read before noon: the slip still comes.
    expect(mailboxPapers(on(4, noon))).toContain('breadNote');
    expect(mailboxPapers(read(on(4, noon), 'wifeNote'))).toEqual(['slip']);
    expect(mailboxPapers(read(on(4, 12), 'wifeNote'))).toEqual([]);
    expect(mailboxPapers(read(on(4, noon - 1), 'wifeNote'))).toEqual(['slip']);
  });

  it('keeps the slip to its own hour on day 4, alone in the box on day 5, and out of every other day', () => {
    expect(slipInBox(on(4, noon + 0.25))).toBe(false);
    expect(slipInBox(on(4, noon))).toBe(true);
    // Nobody takes the slip out: it is still there on the day of her round (tests/delivery-slip.test.ts). Her note is gone by then.
    expect(mailboxPapers(on(5, 12))).toEqual(['slip']);
    for (const day of [1, 2, 3, 6, 7]) {
      expect(slipInBox(on(day, 0)), `day ${day}`).toBe(false);
      expect(mailboxPapers(on(day, 0)), `day ${day}`).toEqual([]);
    }
  });
});

describe('the latch Hugo left up', () => {
  it('is left up only by whoever unhooked the three bags', () => {
    expect(latchLeftUp(on(4))).toBe(false);
    expect(latchLeftUp(read(on(4), 'breadBag', 'wifeNote'))).toBe(false);
    expect(latchLeftUp(read(on(4), 'breadBags'))).toBe(true);
  });

  it('changes nothing to the night: the door bangs at the same moment, read or not', () => {
    expect(shedDoorSign(read(on(4), 'breadBags'))).toEqual(shedDoorSign(on(4)));
    expect(shedDoorSign(on(4))).toEqual(SHED.doorSign);
  });

  it('is heard on night 4 in both languages, after the door', () => {
    expect(fr.night.shedDoor).toBe('{sector} · La porte de la remise claque. Le loquet retombe.');
    expect(en.night.shedDoor).toMatch(/slams\. The latch drops\.$/);
  });
});

describe('the shed, for whoever carries her message', () => {
  it('is carried only by whoever read the note', () => {
    expect(carriesWifeNote(on(5))).toBe(false);
    expect(carriesWifeNote(read(on(5), 'breadBag', 'breadBags'))).toBe(false);
    expect(carriesWifeNote(read(on(5), 'wifeNote'))).toBe(true);
  });

  it('brings him back by words alone, from the first second, without crouching', () => {
    const { shed, seconds } = hold(atThePost(true), { act: true }, s => s.named);
    expect(shed.beat).toBe('flash');
    expect(shed.named).toBe(true);
    expect(shed.close).toBe(false);
    expect(shed.holding).toBeNull();
    // From 0.10 to 0.55 at the built pace of silence.
    expect(seconds).toBeCloseTo((SHED.lucid - SHED.start) / SHED.silenceRate, 1);
    expect(shed.trail).toEqual(['told', 'named']);
  });

  it('stops short of him without the note, exactly as before', () => {
    const { shed } = hold(atThePost(false), { act: true }, s => s.named, 20);
    expect(shed.named).toBe(false);
    expect(shed.beat).toBe('play');
    expect(shed.presence).toBeCloseTo(SHED.silenceCeiling);
    expect(shed.trail).toEqual(['sat']);
    expect(silenceCeilingOf(shed)).toBe(SHED.silenceCeiling);
  });

  it('uses the ceiling her name already had, and no other', () => {
    expect(silenceCeilingOf(startShed(true))).toBe(SHED.silenceNamedCeiling);
    expect(silenceCeilingOf({ named: true, briefed: false })).toBe(SHED.silenceNamedCeiling);
    expect(silenceCeilingOf(startShed())).toBe(SHED.silenceCeiling);
  });

  it('offers the same gestures: only what the one at the post is called changes, in the scene', () => {
    expect(promptsOf(atThePost(true)).map(p => p.id)).toEqual(promptsOf(atThePost(false)).map(p => p.id));
  });

  it('counts the errand once, then is the scene it always was', () => {
    const flashed = hold(hold(atThePost(true), { act: true }, s => s.named).shed, {}, s => s.beat === 'play').shed;
    const again = hold(flashed, { act: true }, s => s.presence >= SHED.silenceNamedCeiling - 1e-9).shed;
    expect(again.trail).toEqual(['told', 'named', 'sat']);
    expect(pullOf(again)).toBe(SHED.pull);
  });

  it('does not ask for her message with the leads or the hammer in hand', () => {
    const bench = hold(atThePost(true), { left: true }, s => s.place === 'bench' && s.heading === null).shed;
    const armed = hold(press(bench, 'up').shed, { right: true }, s => s.place === 'post' && s.heading === null).shed;
    expect(armed.holding).toBe('hammer');
    expect(promptsOf(armed).map(p => p.id)).not.toContain('silence');
    expect(hold(armed, { act: true }, s => s.named, 10).shed.named).toBe(false);
  });

  it('frees him no more easily: whoever used the current cannot open the padlock, note or not', () => {
    const lucid: Shed = { ...atThePost(true), presence: 0.7, named: true, close: true, near: 1 };
    expect(canFree(lucid)).toBe(true);
    expect(canFree({ ...lucid, hurt: true })).toBe(false);
  });

  it('costs the morning what the seconds inside cost, and nothing else', () => {
    const left = (briefed: boolean) => resultOf({ ...atThePost(briefed), elapsed: 20, beat: 'over', ending: 'chained' });
    expect(left(true)).toEqual({ ...left(false), errand: 'unsaid' });
  });

  it('saves the first trip to the shelf: sooner there than with a bowl of water', () => {
    const errand = hold(atThePost(true), { act: true }, s => s.named).seconds;
    // Water: to the shelf, the bowl, back, crouch, drink.
    let shed = hold(atThePost(false), { right: true }, s => s.place === 'shelf' && s.heading === null).shed;
    const walk = SHED.walkSeconds * 2 + SHED.approachSeconds;
    shed = press(shed, 'act').shed;
    shed = hold(shed, { left: true }, s => s.place === 'post' && s.heading === null).shed;
    shed = hold(shed, { forward: true }, s => s.close).shed;
    const drink = hold(shed, { act: true }, s => s.named).seconds;
    expect(errand).toBeLessThan(walk + drink);
  });
});

describe('what became of her message', () => {
  const after = (shed: ShedChapter, state = read(on(5), 'wifeNote')): GameState => ({ ...state, shed });

  it('is told for each way the morning ended, to whoever had read the note', () => {
    expect(errandOf(after('freed'))).toBe('done');
    expect(errandOf(after('chained'))).toBe('kept');
    expect(errandOf(after('finished'))).toBe('late');
    expect(errandOf(after('emptied'))).toBe('late');
  });

  it('is not told before the shed is played, nor to whoever never read it', () => {
    expect(errandOf(after('quiet'))).toBeNull();
    expect(errandOf(after('waiting'))).toBeNull();
    for (const shed of ['freed', 'chained', 'finished', 'emptied'] as const) expect(errandOf(after(shed, on(5)))).toBeNull();
  });
});

describe('the words of the baker’s round', () => {
  it('has every sheet, the button and the recap label in both languages', () => {
    for (const table of [fr, en]) {
      for (const key of ['latch', 'mailbox', 'bag', 'note', 'bags'] as const) expect(table.bakery[key].length, key).toBeGreaterThan(10);
      expect(table.shed.prompt.errand).not.toBe(table.shed.prompt.silence);
      expect(table.shed.step.told).not.toBe(table.shed.step.sat);
    }
    expect(fr.shed.prompt.errand).toBe('Lui faire la commission');
    expect(fr.shed.step.told).toBe('La commission');
  });

  it('has her ask for exactly what Hugo already says in the shed: the bakery shut, the sourdough kept, she waits', () => {
    expect(fr.bakery.note).toMatch(/fermé le fournil.*garde le levain.*je l’attends/);
    expect(fr.voice.vo_shed_name_1).toMatch(/vous attend/);
    expect(fr.voice.vo_shed_name_2).toMatch(/fournil/);
    expect(fr.voice.vo_shed_name_3).toMatch(/levain.*vous attend/);
    expect(en.bakery.note).toMatch(/closed the bakery.*sourdough.*waiting for him/);
  });

  it('signs her note with her trade only, unstamped, and never says what he has become', () => {
    expect(fr.bakery.note).toMatch(/sans timbre/);
    expect(fr.bakery.note).toMatch(/La boulangère\.”$/);
    for (const text of [fr.bakery.bag, fr.bakery.note, fr.bakery.bags]) expect(text).not.toMatch(/zombie|infecté|mordu/i);
  });

  it('speaks to Hugo as « tu » on the sheets, and lets her say « vous »', () => {
    expect(fr.bakery.bag).toMatch(/ta tradition/);
    expect(fr.bakery.bags).toMatch(/Tu les décroches tous les trois\. Le loquet reste levé\.$/);
    expect(fr.bakery.bag + fr.bakery.bags).not.toMatch(/\bvous\b|\bvotre\b/i);
    expect(fr.bakery.note).toMatch(/vous êtes le dernier arrêt/);
  });
});
