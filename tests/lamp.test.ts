import { describe, expect, it } from 'vitest';
import { epicFlag, GARDEN_NIGHT, markEpic } from '../src/core/epics';
import { CURTAIN_DELAY } from '../src/core/garden-escort';
import { newGame } from '../src/core/game';
import { ashtrayLead, canSetLamp, canStrayLamp, coldAshtraySeen, hasWindowPrint, LAMP_HOURS, LAMP_WRONG_TURNS, lampAnswered, lampLeftUnset, lampSet, lampStrayed, lampStrayHours, lampWrongTurnHours, setLamp, strayLamp, windowCalls, windowStage } from '../src/core/lamp';
import { deserialize, serialize } from '../src/core/save';
import { hasDaylight, RIG_HOURS } from '../src/core/stove';
import type { GameState } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { windowLead } from '../src/scenes/find-notes';
import { outingNotes, reachableNotes } from '../src/scenes/outing-notes';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

const on = (day: number, state: GameState = newGame(21)): GameState => ({ ...state, day, phase: 'day', where: 'home' });
const morning = on(GARDEN_NIGHT);
const looked = markEpic(morning, 'found.coldAshtray');
const print = markEpic(morning, 'photo');

describe('the window on the morning of the gardens', () => {
  it('remembers the last paper under the till even without an earlier look at the sill', () => {
    const bill = markEpic(morning, 'examined.photo', 1);
    const seen = markEpic(bill, 'notes.photo', 3);
    const saved = deserialize(serialize(seen))!;
    expect(windowLead(morning)).toBeNull();
    expect(windowLead(looked)?.words).toMatch(/sous la caisse|under the till/i);
    expect(windowLead(bill)?.words).toMatch(/addition|bill/i);
    expect(windowLead(saved)?.words).toMatch(/tirage|print/i);
    expect(windowLead(markEpic(saved, 'photo'))).toBeNull();
    expect(windowLead(on(GARDEN_NIGHT + 1, saved))).toBeNull();
  });

  it('keeps the menu and the print separate even if there is only time to drive', () => {
    const both = { ...looked, flags: { ...looked.flags, 'road:mail': 1 }, hoursLeft: 1.5 };
    const grocery = (notes: ReturnType<typeof outingNotes>) => notes.filter(n => n.place === 'grocery').map(n => n.tag);
    expect(grocery(reachableNotes(both))).toEqual(expect.arrayContaining(['snack', 'window']));
    expect(grocery(reachableNotes(markEpic(both, 'menu')))).toEqual(['window']);
    expect(grocery(reachableNotes(markEpic(both, 'photo')))).toEqual(['snack']);
    expect(grocery(reachableNotes({ ...both, hoursLeft: 1.49 }))).toEqual([]);
  });

  it('is only a sill before the print: nothing to set, nothing to get wrong', () => {
    expect(windowStage(morning)).toBe('before');
    expect(canSetLamp(morning)).toBe(false);
    expect(setLamp(morning)).toBe(morning);
    for (const turn of LAMP_WRONG_TURNS) {
      expect(canStrayLamp(morning, turn), turn).toBe(false);
      expect(strayLamp(morning, turn), turn).toBe(morning);
    }
  });

  it('calls from its plaque until the cold ashtray has been looked at, then keeps quiet until the print is home', () => {
    expect(coldAshtraySeen(morning)).toBe(false);
    expect(windowCalls(morning)).toBe(true);
    expect(windowCalls(looked)).toBe(false);
    expect(windowCalls(markEpic(looked, 'photo'))).toBe(true);
    expect(windowCalls(setLamp(markEpic(looked, 'photo')))).toBe(false);
  });

  it('leaves the snack on the grocery pin for the day: after the ashtray, until the print is taken, and on that day only', () => {
    expect(ashtrayLead(morning)).toBe(false);
    expect(ashtrayLead(looked)).toBe(true);
    expect(ashtrayLead(markEpic(looked, 'photo'))).toBe(false);
    expect(ashtrayLead({ ...looked, day: GARDEN_NIGHT + 1 })).toBe(false);
    expect(ashtrayLead({ ...looked, day: GARDEN_NIGHT - 1 })).toBe(false);
  });

  it('writes the cold ashtray on the window page of the notebook, naming the counter and nothing more', () => {
    const page = discoveredEvidence(looked).filter(found => found.page === 'photo');
    expect(page.map(found => found.id)).toEqual(['coldAshtray']);
    expect(page[0]!.text).toBe('Cendrier froid sur le rebord. Le cuistot n’est pas passé. Il doit être à son comptoir, au fond de l’épicerie.');
    // The day says « le cuistot »; who he is to Hugo is the night's to say.
    expect(page[0]!.text).not.toMatch(/d’en face|ami/);
  });
});

describe('the shade turned down onto the ashtray', () => {
  it('opens with the print, on the day of the gardens only', () => {
    expect(hasWindowPrint(print)).toBe(true);
    expect(windowStage(print)).toBe('print');
    expect(canSetLamp(print)).toBe(true);
    expect(canSetLamp({ ...print, day: GARDEN_NIGHT + 1 })).toBe(false);
  });

  it('costs a quarter of an hour of daylight, the price of a gesture of the kitchen', () => {
    expect(LAMP_HOURS).toBe(0.25);
    expect(LAMP_HOURS).toBe(RIG_HOURS.rod);
    const set = setLamp(print);
    expect(lampSet(set)).toBe(true);
    expect(windowStage(set)).toBe('set');
    expect(set.hoursLeft).toBe(print.hoursLeft - LAMP_HOURS);
  });

  it('is made once: the same gesture again takes nothing more', () => {
    const set = setLamp(print);
    expect(canSetLamp(set)).toBe(false);
    expect(setLamp(set)).toBe(set);
  });

  it('is not made in daylight the day no longer has: the night will be played at the curtain', () => {
    const late = { ...print, hoursLeft: 0.1 };
    expect(canSetLamp(late)).toBe(true);
    expect(hasDaylight(late, LAMP_HOURS)).toBe(false);
    expect(windowCalls(late)).toBe(false);
    expect(windowCalls({ ...late, hoursLeft: LAMP_HOURS })).toBe(true);
    expect(setLamp(late)).toBe(late);
    expect(lampLeftUnset(late)).toBe(true);
    // With exactly a quarter of an hour, it is made and the day is over.
    const just = setLamp({ ...print, hoursLeft: LAMP_HOURS });
    expect(lampSet(just)).toBe(true);
    expect(just.hoursLeft).toBe(0);
  });

  it('keeps the lamp of a save that set it when it was free', () => {
    const old = deserialize(serialize(markEpic(print, 'lamp')))!;
    expect(lampSet(old)).toBe(true);
    expect(windowStage(old)).toBe('set');
    expect(old.hoursLeft).toBe(print.hoursLeft);
  });

  it('is a fact of the day: a night 3 played again still has it, and what was tried', () => {
    const set = setLamp(strayLamp(print, 'curtain'));
    const again = deserialize(serialize({ ...set, phase: 'night' }))!;
    expect(lampSet(again)).toBe(true);
    expect(lampStrayed(again, 'curtain')).toBe(true);
  });

  it('writes the shade in the notebook when it is turned down, not when the lamp is only looked at', () => {
    const shade = (state: GameState) => discoveredEvidence(state).find(found => found.id === 'shade');
    expect(shade(print)).toBeUndefined();
    // A save from when looking at the lamp wrote its reflection: nothing has been turned down yet.
    expect(shade(markEpic(print, 'found.shade'))).toBeUndefined();
    const note = shade(setLamp(print))!;
    expect(note.page).toBe('photo');
    expect(note.text).toBe('Abat-jour rabattu sur le cendrier. Sur son tirage, on ne voit pas la lampe\u00a0: seulement ce qu’elle éclaire.');
    expect(note.picture?.crop).toBeTruthy();
  });
});

describe('what only looks like a signal', () => {
  it('stands on each side of the right gesture: the lamp in the open pane, the curtain waved', () => {
    expect([...LAMP_WRONG_TURNS]).toEqual(['window', 'curtain']);
    for (const turn of LAMP_WRONG_TURNS) expect(lampWrongTurnHours(turn), turn).toBe(0.25);
  });

  it('costs its quarter of an hour and leaves the sill as it was', () => {
    for (const turn of LAMP_WRONG_TURNS) {
      const after = strayLamp(print, turn);
      expect(after.hoursLeft, turn).toBe(print.hoursLeft - lampWrongTurnHours(turn));
      expect(lampSet(after), turn).toBe(false);
      expect(windowStage(after), turn).toBe('print');
      // The right gesture is still open after it.
      expect(canSetLamp(after), turn).toBe(true);
    }
  });

  it('is tried once', () => {
    const tried = strayLamp(print, 'window');
    expect(lampStrayed(tried, 'window')).toBe(true);
    expect(canStrayLamp(tried, 'window')).toBe(false);
    expect(strayLamp(tried, 'window')).toBe(tried);
    expect(canStrayLamp(tried, 'curtain')).toBe(true);
  });

  it('is no longer offered once the lamp is set', () => {
    const set = setLamp(print);
    for (const turn of LAMP_WRONG_TURNS) {
      expect(canStrayLamp(set, turn), turn).toBe(false);
      expect(strayLamp(set, turn), turn).toBe(set);
    }
  });

  it('is not tried in daylight the day no longer has', () => {
    const late = { ...print, hoursLeft: 0.2 };
    expect(strayLamp(late, 'curtain')).toBe(late);
  });

  it('adds up to three quarters of an hour at worst, a quarter for whoever reads before acting', () => {
    const worst = setLamp(LAMP_WRONG_TURNS.reduce((state, turn) => strayLamp(state, turn), print));
    expect(lampStrayHours(worst)).toBe(0.5);
    expect(print.hoursLeft - worst.hoursLeft).toBe(0.75);
    expect(lampStrayHours(setLamp(print))).toBe(0);
    expect(print.hoursLeft - setLamp(print).hoursLeft).toBe(0.25);
  });
});

describe('what the lamp leaves', () => {
  it('names the work left undone only for whoever brought the print home and set nothing', () => {
    expect(lampLeftUnset(morning)).toBe(false);
    expect(lampLeftUnset(print)).toBe(true);
    expect(lampLeftUnset(strayLamp(print, 'curtain'))).toBe(true);
    expect(lampLeftUnset(setLamp(print))).toBe(false);
  });

  it('does not move the night: the curtain still costs its instant, the lamp none', () => {
    expect(CURTAIN_DELAY).toBe(0.4);
  });

  it('turns his three flashes of night 7 into the lamp of night 3, for whoever brought him home with it', () => {
    const flashes = (state: GameState) => discoveredEvidence(markEpic(state, 'found.flashes')).find(found => found.id === 'flashes')!.text;
    const home = (state: GameState) => markEpic(state, 'neighbor');
    expect(lampAnswered(home(setLamp(print)))).toBe(true);
    expect(flashes(home(setLamp(print)))).toMatch(/^Trois éclats dans le verre du poste\. Ma lampe de l’autre soir, dans l’autre sens\. Elle donne la fréquence reçue\. Fréquence \d+\.$/);
    // Brought home at the curtain, or never brought home: the flashes are only his lamp.
    expect(lampAnswered(home(print))).toBe(false);
    expect(flashes(home(print))).toMatch(/^Trois éclats dans le verre du poste\. La lampe donne la fréquence reçue\. Fréquence \d+\.$/);
    expect(lampAnswered(setLamp(print))).toBe(false);
    expect(epicFlag(setLamp(print), 'neighbor')).toBe(0);
  });

  it('gives Hugo one line in front of the print, recorded, in both languages', () => {
    expect(fr.voice.vo_lamp_print).toBe('Mon cendrier. Pris de chez lui. Bon à savoir.');
    expect(en.voice.vo_lamp_print).toBeTruthy();
    const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
    expect(recorded.vo_lamp_print).toMatchObject({ kind: 'voice', file: 'vo_lamp_print.mp3' });
  });
});
