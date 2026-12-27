import { describe, expect, it } from 'vitest';
import { ARRIVAL_MORE, beatSteps, keepBeatsSeen, withBeatSeen } from '../src/core/beats';
import { BOSS } from '../src/core/data/enemies';
import { DAY_HOURS } from '../src/core/data/locations';
import { epicFlag, markEpic } from '../src/core/epics';
import { newGame, startNextDay, travelTo } from '../src/core/game';
import { MAILBOX_HOURS, mailboxPapers, slipDried, slipInBox } from '../src/core/mailbox';
import { canSignSlip, letterAtDawn, letterOpened, openLetter, SIGN_SLIP_HOURS, signSlip, SLIP_BACK_FLAG, slipBackRead, slipSigned, turnSlip, withLetterUnderDoor } from '../src/core/registered-letter';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, NightReport } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

const NIGHT = BOSS.mail.deliveryNight;
const noon = MAILBOX_HOURS.slipFrom;
const on = (day: number, hoursLeft = DAY_HOURS, state: GameState = newGame(21)): GameState =>
  ({ ...state, day, phase: 'day', where: 'home', hoursLeft });

describe('the delivery slip in the mailbox', () => {
  it('comes at noon on day 4 and is still there all of day 5, dried', () => {
    expect(slipInBox(on(NIGHT - 1, noon + 0.25))).toBe(false);
    expect(slipInBox(on(NIGHT - 1, noon))).toBe(true);
    expect(slipInBox(on(NIGHT - 1, 0))).toBe(true);
    for (const hours of [DAY_HOURS, noon, 0]) expect(slipInBox(on(NIGHT, hours)), `day 5, ${hours} h left`).toBe(true);
    expect(mailboxPapers(on(NIGHT))).toEqual(['slip']);
    // Its « demain » is read as that evening on day 5 only.
    expect(slipDried(on(NIGHT - 1, noon))).toBe(false);
    expect(slipDried(on(NIGHT))).toBe(true);
  });

  it('is in the box by day only, and on no other day', () => {
    for (const phase of ['morning', 'night'] as const) expect(slipInBox({ ...on(NIGHT), phase })).toBe(false);
    for (const day of [1, 2, 3, NIGHT + 1, NIGHT + 2]) expect(slipInBox(on(day, 0)), `day ${day}`).toBe(false);
  });

  it('shares the box with the baker’s wife’s note on the afternoon of day 4 without either hiding the other', () => {
    expect(mailboxPapers(on(NIGHT - 1, noon))).toEqual(['breadNote', 'slip']);
    expect(mailboxPapers(signSlip(on(NIGHT - 1, noon)))).toEqual(['breadNote', 'slip']);
  });
});

describe('the back of the slip', () => {
  it('is read for no daylight, once and for good, and across a save', () => {
    const before = on(NIGHT - 1, noon);
    expect(slipBackRead(before)).toBe(false);
    const turned = turnSlip(before);
    expect(slipBackRead(turned)).toBe(true);
    expect(turned.hoursLeft).toBe(before.hoursLeft);
    expect(turnSlip(turned)).toBe(turned);
    expect(slipBackRead(deserialize(serialize(turned))!)).toBe(true);
  });

  it('goes in the notebook under her name, with the half of the reasoning Hugo makes for himself', () => {
    const turned = turnSlip(on(NIGHT - 1, noon));
    // The flag is the notebook finding's, so the note and the line recalled at night cannot come apart.
    expect(SLIP_BACK_FLAG).toBe('epic.found.slipBack');
    const note = discoveredEvidence(turned).find(found => found.id === 'slipBack');
    expect(note?.page).toBe('mail');
    expect(discoveredEvidence(on(NIGHT - 1, noon)).some(found => found.id === 'slipBack')).toBe(false);
  });

  it('says, in the Post’s words, the four things the night turns on', () => {
    const back = fr.registeredLetter.back;
    expect(back).toContain('Le présent avis n’est pas un reçu : il ne se signe pas.');
    expect(back).toContain('Seconde présentation : le préposé frappe deux fois et attend.');
    // Decision 1: the sentence that says nobody has to sign is kept with the other three.
    expect(back).toContain('Sans signature dans le délai, il coche la case prévue et dépose le pli.');
    expect(back).toContain('Tout geste contre le préposé vaut refus ; un pli refusé n’est pas représenté.');
    expect(fr.registeredLetter.thought).toBe('“Vaut refus.” Faudra le dire au rondin.');
    for (const key of ['back', 'thought', 'turn', 'dried'] as const) expect(en.registeredLetter[key].length).toBeGreaterThan(0);
  });

  it('is recalled under her account on night 5 only by whoever read it, and never on a night played again', () => {
    const lines = (state: Pick<GameState, 'flags'>) => beatSteps(state, 'arrival:mail').map(step => (step.more ?? []).map(added => added.text));
    const fresh = newGame(11);
    expect(ARRIVAL_MORE.mail).toContainEqual({ text: 'beat.arrival.mail.back', when: { flag: SLIP_BACK_FLAG } });
    expect(lines(fresh)).toEqual([[], [], [], []]);
    expect(lines(turnSlip(fresh))).toEqual([[], ['beat.arrival.mail.back'], [], []]);
    // The wrong turn shows the back too.
    expect(lines(signSlip(on(NIGHT, DAY_HOURS, fresh)))).toEqual([[], ['beat.arrival.mail.back'], [], []]);
    // After « Pas au guichet. Au portail », met on day 4: the recall of the counter first, the small print under it.
    const met = travelTo(on(NIGHT - 1, DAY_HOURS, turnSlip(fresh)), 'post');
    expect(met.ok && lines(met.value.state)).toEqual([[], ['beat.arrival.mail.if', 'beat.arrival.mail.back'], [], []]);
    const read = turnSlip(fresh);
    expect(lines(keepBeatsSeen(read, withBeatSeen(read, 'arrival:mail')))).toEqual([[]]);
    expect(fr.beat.arrival.mail.back).toBe('Au dos de l’avis : “Le préposé frappe deux fois et attend. Tout geste contre le préposé vaut refus.”');
    // Reading the slip changes only her page. Gérard has his own, unrelated recall.
    for (const other of ['mower', 'mechanic', 'chief', 'mayor'] as const) {
      expect(beatSteps(read, `arrival:${other}`)).toEqual(beatSteps(fresh, `arrival:${other}`));
    }
  });
});

describe('signing the slip, the wrong turn', () => {
  it('costs a quarter of an hour, once, and shows the back', () => {
    const before = on(NIGHT - 1, noon);
    expect(SIGN_SLIP_HOURS).toBe(0.25);
    expect(canSignSlip(before)).toBe(true);
    const signed = signSlip(before);
    expect(signed.hoursLeft).toBe(noon - 0.25);
    expect(slipSigned(signed)).toBe(true);
    expect(slipBackRead(signed)).toBe(true);
    // Tried once: the button does not come back, on that day or the next.
    expect(canSignSlip(signed)).toBe(false);
    expect(signSlip(signed)).toBe(signed);
    expect(canSignSlip(on(NIGHT, DAY_HOURS, signed))).toBe(false);
    const kept = deserialize(serialize(signed))!;
    expect(slipSigned(kept)).toBe(true);
    expect(kept.hoursLeft).toBe(noon - 0.25);
  });

  it('is offered on day 5 as on day 4, only while the slip is in the box and the day has the quarter of an hour', () => {
    expect(canSignSlip(on(NIGHT))).toBe(true);
    expect(canSignSlip(on(NIGHT, 0.25))).toBe(true);
    expect(canSignSlip(on(NIGHT, 0.2))).toBe(false);
    expect(signSlip(on(NIGHT, 0.2)).hoursLeft).toBe(0.2);
    expect(canSignSlip(on(NIGHT - 1, noon + 1))).toBe(false);
    expect(canSignSlip(on(NIGHT + 1))).toBe(false);
    expect(canSignSlip({ ...on(NIGHT), phase: 'night' })).toBe(false);
  });

  it('changes nothing else: the yard, the stock and every other flag are as they were', () => {
    const before = markEpic(on(NIGHT, 5), 'menu');
    const signed = signSlip(before);
    expect(signed.yard).toBe(before.yard);
    expect(signed.inventory).toBe(before.inventory);
    expect(Object.keys(signed.flags).filter(key => !(key in before.flags)).sort()).toEqual(['epic.found.slipBack', 'epic.slipSigned']);
    expect(epicFlag(signed, 'menu')).toBe(1);
  });

  it('is written on its button with its cost, says why it was wrong, and leaves a line on the slip', () => {
    expect(fr.registeredLetter.sign.replace('{duration}', `${SIGN_SLIP_HOURS * 60} min`)).toBe('Signer l’avis et le remettre dans la boîte · 15 min');
    expect(en.registeredLetter.sign).toContain('{duration}');
    expect(fr.registeredLetter.signDone).toContain('C’était écrit au dos : il ne se signe pas.');
    expect(fr.registeredLetter.signTried).toBe('Ta signature est sur l’avis. Elle ne sert à rien. Elle est très lisible.');
  });
});

describe('who the slip speaks to', () => {
  it('says « tu » in its narration from top to bottom, and « vous » nowhere', () => {
    const { notice, dried, back, thought, signDone, signTried } = fr.registeredLetter;
    expect(notice).toContain('Le tien est encore lisible.');
    expect(signDone.startsWith('Tu signes, tu dates')).toBe(true);
    expect(signTried.startsWith('Ta signature')).toBe(true);
    for (const text of [notice, dried, back, thought, signDone, signTried]) expect(text).not.toMatch(/\b(vous|votre|vos|vôtre)\b/i);
    // Day 5's sentence takes no side: it has no pronoun at all.
    expect(dried).toBe('L’avis a séché dans la boîte. Son “demain” est devenu ce soir.');
  });
});

describe('the letter at dawn', () => {
  const report = (night: number, more: Partial<NightReport> = {}): NightReport => ({
    night, survived: true, kills: {}, breaches: 0, houseDamage: 0, devicesBroken: 0,
    barricadeDamage: { portail: 0, grange: 0, arriere: 0, verger: 0 }, triggers: 0, autoTriggers: 0,
    bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, ...more,
  });
  /** The morning after `night`, as `concludeNight` leaves it. */
  const dawn = (night: number, more: Partial<NightReport> = {}, state: GameState = newGame(21)): GameState => {
    const last = report(night, more);
    return { ...state, day: night, phase: 'morning', hoursLeft: 0, lastNight: last, flags: withLetterUnderDoor(state.flags, last) };
  };

  it('is to open the morning after her night, and still there the morning after for whoever left it shut', () => {
    const first = dawn(NIGHT, { letterDelivered: true });
    expect(letterAtDawn(first)).toBe('delivered');
    // Opened or not, that first morning keeps its sheet.
    expect(letterAtDawn(openLetter(first))).toBe('delivered');
    const day = startNextDay(first);
    expect(day.phase).toBe('day');
    expect(letterAtDawn(day)).toBeNull();
    const second = dawn(NIGHT + 1, {}, day);
    expect(letterAtDawn(second)).toBe('shut');
    expect(letterAtDawn(deserialize(serialize(second))!)).toBe('shut');
  });

  it('counts the same opened late, and then leaves the morning', () => {
    const second = dawn(NIGHT + 1, {}, startNextDay(dawn(NIGHT, { letterDelivered: true })));
    expect(letterOpened(second)).toBe(false);
    const opened = openLetter(second);
    // The flag the last scene asks for (scenes/finale.ts).
    expect(epicFlag(opened, 'readComplaint')).toBe(1);
    expect(openLetter(opened)).toBe(opened);
    expect(letterAtDawn(opened)).toBeNull();
    expect(letterAtDawn(dawn(NIGHT + 1, {}, startNextDay(openLetter(dawn(NIGHT, { letterDelivered: true })))))).toBeNull();
  });

  it('leaves her ticked box at the foot of the door after a refusal, that morning only', () => {
    const refused = dawn(NIGHT, { letterRefused: true });
    expect(letterAtDawn(refused)).toBe('refused');
    expect(letterAtDawn(dawn(NIGHT + 1, {}, startNextDay(refused)))).toBeNull();
    expect(fr.registeredLetter.mudTitle).toBe('Au pied de la porte');
    expect(fr.registeredLetter.mud).toContain('une croix bien nette dans une case : “Refusé.”');
    // The morning says why there is no letter, and nothing of what was in it.
    expect(fr.registeredLetter.mud).not.toMatch(/tondeuse|7 h 12|réclamation|voisin/i);
    expect(en.registeredLetter.mud).toContain('“Refused.”');
  });

  it('has nothing to show when she never reached the door, on another night’s morning, or in an older save', () => {
    expect(letterAtDawn(dawn(NIGHT))).toBeNull();
    expect(letterAtDawn(dawn(NIGHT - 1))).toBeNull();
    // A report from another night cannot leave a letter, whatever it claims.
    expect(withLetterUnderDoor({}, report(NIGHT - 1, { letterDelivered: true }))).toEqual({});
    expect(withLetterUnderDoor({}, report(NIGHT, { letterDelivered: true }))).toEqual({ 'epic.letterUnderDoor': 1 });
    // Saved before the letter was kept: the later morning has no sheet, as it never had.
    const old = { ...dawn(NIGHT + 1), flags: {} };
    expect(letterAtDawn(old)).toBeNull();
  });

  it('keeps the refusal in the notebook under her name, in Hugo’s voice', () => {
    const noted = markEpic(dawn(NIGHT, { letterRefused: true }), 'found.refusedLetter');
    const note = discoveredEvidence(noted).find(found => found.id === 'refusedLetter');
    expect(note?.page).toBe('mail');
    expect(note?.text).toContain('C’est moi qui ai refusé, il paraît.');
    expect(fr.registeredLetter.stillShut).toBe('Le recommandé, toujours fermé');
  });
});

describe('the honest key', () => {
  it('names her as every other line does, and is not the cue it replaces', () => {
    expect(fr.night.touchesCarrier).toBe('Touche la Factrice');
    expect(fr.night.touchesCarrier).toContain(fr.enemy.mail.replace('La ', 'la '));
    expect(en.night.touchesCarrier).toContain(en.enemy.mail.replace('The ', ''));
    for (const table of [fr, en]) expect([table.night.now, table.night.awaitsOrder]).not.toContain(table.night.touchesCarrier);
  });
});
