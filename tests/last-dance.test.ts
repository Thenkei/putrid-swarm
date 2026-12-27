import { describe, expect, it } from 'vitest';
import { albumPrints, hallAction, remember } from '../src/core/band';
import { withBeatSeen } from '../src/core/beats';
import { LOCATIONS } from '../src/core/data/locations';
import { FLOWERS, flowerAction, tendFlowers } from '../src/core/flowers';
import { arriveHome, leaveLocation, newGame, searchAttemptKey, travelTo } from '../src/core/game';
import { askDance, canAskDance, canPostDance, DANCE, DANCE_TRACE, danceStage, postDance, readDance, seeDanceTrace, takeDance } from '../src/core/last-dance';
import { letterOpened, openLetter, slipBackRead, slipSigned } from '../src/core/registered-letter';
import { deserialize, serialize } from '../src/core/save';
import { makeNoise, NOISE_PER_LOST_SEARCH } from '../src/core/street-noise';
import type { GameState, Result } from '../src/core/types';
import { danceCoda } from '../src/scenes/dance-ticket';
import { notebookEntries, recordDiscoveries } from '../src/scenes/notebook-entries';
import { reachableNotes } from '../src/scenes/outing-notes';

function moved(result: Result<{ state: GameState }, unknown>): GameState {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value.state;
}

const visit = (s: GameState, place: 'townhall' | 'post' | 'shed') => moved(travelTo(s, place));
const home = (s: GameState) => moved(arriveHome(moved(leaveLocation(s))));
const reload = (s: GameState) => deserialize(serialize(s))!;
const wednesday = { ...newGame(542), day: 4 };
const hall = visit(wednesday, 'townhall');
const read = readDance(hall);
const carried = takeDance(read);
const counter = visit(home(carried), 'post');
const answered = askDance(counter);
const box = visit(home(answered), 'shed');
const posted = postDance(box);

describe('the pink dance ticket', () => {
  it('resumes each stage in place and gets home at dusk with only five hours for three drives', () => {
    const start = { ...wednesday, day: 5, hoursLeft: 5, shed: 'chained' as const };
    const old = reload(remember(visit(start, 'townhall'), 'poster'));
    expect(danceStage(old)).toBe('hidden');
    const paper = reload(readDance(old));
    expect(danceStage(paper)).toBe('read');
    expect(readDance(paper)).toBe(paper);
    const ticket = reload(takeDance(paper));
    expect(danceStage(ticket)).toBe('carried');
    expect(takeDance(ticket)).toBe(ticket);
    const post = reload(visit(home(ticket), 'post'));
    expect(canAskDance(post)).toBe(true);
    const reply = reload(askDance(post));
    expect(danceStage(reply)).toBe('answered');
    expect(askDance(reply)).toBe(reply);
    const stop12 = reload(visit(home(reply), 'shed'));
    expect(canPostDance(stop12)).toBe(true);
    const sent = reload(postDance(stop12));
    expect(danceStage(sent)).toBe('posted');
    for (const repeat of [readDance, takeDance, askDance, postDance]) expect(repeat(sent)).toBe(sent);
    expect(home(sent).hoursLeft).toBe(0);
    expect(sent.flags).toMatchObject({ [DANCE.read]: 5, [DANCE.carried]: 5, [DANCE.answered]: 5, [DANCE.posted]: 5 });
  });

  it('keeps the 2009 complaint separate from the registered letter and its slip', () => {
    for (const stage of [read, carried, answered, posted]) {
      expect(letterOpened(stage)).toBe(false);
      expect(slipBackRead(stage)).toBe(false);
      expect(slipSigned(stage)).toBe(false);
    }
    const friday = openLetter({ ...hall, day: 6 });
    expect(danceStage(friday)).toBe('hidden');
    const archive = readDance(friday);
    expect(danceStage(archive)).toBe('read');
    expect(letterOpened(archive)).toBe(true);
    expect(takeDance(archive)).toBe(archive);
  });

  it('requires an open hall, the ticket and the right stop, in order', () => {
    const paidSearch = { spot: 0, attempt: searchAttemptKey(hall), hoursBefore: hall.hoursLeft, move: { kind: 'start' as const } };
    const busy = { ...read, paidSearch };
    expect(takeDance(busy)).toBe(busy);
    for (const closed of [wednesday, { ...hall, day: 3 }, { ...hall, paidSearch }, hallAction(hall, 'feedback')]) {
      expect(readDance(closed)).toBe(closed);
    }
    const closed = hallAction(read, 'feedback');
    expect(takeDance(closed)).toBe(closed);
    expect(takeDance(hall)).toBe(hall);
    expect(askDance(carried)).toBe(carried);
    expect(postDance(answered)).toBe(answered);
    const empty = visit(home(read), 'post');
    expect(askDance(empty)).toBe(empty);
    const unsigned = visit(home(carried), 'shed');
    expect(postDance(unsigned)).toBe(unsigned);
  });

  it('cannot interrupt a search or dispute, linger in the noise or come back after her night', () => {
    for (const [s, place, allowed, act] of [
      [counter, 'post', canAskDance, askDance], [box, 'shed', canPostDance, postDance],
    ] as const) {
      const busy = { spot: 0, attempt: searchAttemptKey(s), hoursBefore: s.hoursLeft, move: { kind: 'start' as const } };
      const blocked: GameState[] = [
        { ...s, day: 3 }, { ...s, day: 6 }, { ...s, phase: 'night' }, { ...s, outing: null },
        { ...s, paidSearch: busy }, makeNoise(s, LOCATIONS[place].spots.length * NOISE_PER_LOST_SEARCH),
      ];
      for (const state of blocked) {
        expect(allowed(state)).toBe(false);
        expect(act(state)).toBe(state);
      }
    }
    const disputed = visit({ ...home(answered), totals: { ...answered.totals, searches: 10 } }, 'shed');
    expect(disputed.encounter?.kind).toBe('dispute');
    expect(postDance(disputed)).toBe(disputed);
  });

  it('shares both visits with the fourteenth daisy without requiring or consuming it', () => {
    const seen = tendFlowers(visit({ ...newGame(542), day: 3 }, 'shed'), 'seen');
    const poster = visit({ ...home(seen), day: 4 }, 'townhall');
    const ticket = takeDance(readDance(poster));
    const reply = askDance(visit(home(ticket), 'post'));
    expect(flowerAction(reply)).toBe('asked');
    const daisy = tendFlowers(reply, 'asked');
    const shed = visit({ ...home(daisy), day: 5, hoursLeft: .75, shed: 'chained' }, 'shed');
    const laid = tendFlowers(shed, 'laid');
    expect(canPostDance(laid)).toBe(true);
    const sent = reload(postDance(laid));
    expect(sent.flags).toMatchObject({ [FLOWERS.seen]: 3, [FLOWERS.asked]: 4, [FLOWERS.laid]: 5, [DANCE.posted]: 5 });
    expect(home(sent).hoursLeft).toBe(0);
    expect(posted.flags[FLOWERS.laid]).toBeUndefined();
  });

  it('adds the 2009 print on discovery and the Mower on delivery, even without meeting him alive', () => {
    expect(albumPrints(hall)).toEqual([0, 6, 8]);
    expect(albumPrints(read)).toEqual([0, 6, 7, 8]);
    expect(albumPrints(answered)).toEqual([0, 2, 6, 7, 8]);
    expect(albumPrints(remember(reload(posted), 'fair'))).toEqual([0, 2, 4, 6, 7, 8]);
  });
});

describe('the paper trail', () => {
  const leads = (s: GameState) => reachableNotes(s).filter(n => n.tag === 'dance').map(n => n.place);
  const entries = (s: GameState) => notebookEntries(s).filter(n => n.id.startsWith('dance:')).map(n => n.id);
  const friday = { ...home(posted), day: 6 };

  it('updates the route after each visit and drops expired or unreachable leads', () => {
    expect(leads(wednesday)).toEqual([]);
    expect(leads(remember(wednesday, 'fair'))).toEqual(['townhall']);
    expect(leads(home(read))).toEqual(['townhall']);
    expect(leads(home(hallAction(read, 'feedback')))).toEqual([]);
    expect(leads(home(carried))).toEqual(['post']);
    expect(leads({ ...home(carried), hoursLeft: 1.99 })).toEqual([]);
    expect(leads(home(answered))).toEqual(['shed']);
    expect(leads(home(posted))).toEqual([]);
    for (const stage of [read, carried, answered]) expect(leads({ ...home(stage), day: 6 })).toEqual([]);
  });

  it('keeps the missed delivery out of the notebook when Thursday is replayed', () => {
    const retry = withBeatSeen({ ...home(answered), day: 5 }, 'arrival:mail');
    expect(entries(retry)).toEqual([DANCE.read, DANCE.carried, DANCE.answered]);
    expect(entries({ ...retry, phase: 'morning' })).toContain('dance:late');
    expect(entries({ ...retry, day: 6 })).toContain('dance:late');
    expect(entries(withBeatSeen(friday, 'arrival:mail'))).not.toContain('dance:late');
  });

  it('only finds the torn corner after Thursday if the Mower can collect the reply', () => {
    const stopped = { ...friday, flags: { ...friday.flags, 'stopped.mower': 1 } };
    expect(leads(stopped)).toEqual([]);
    for (const blocked of [posted, friday, visit(stopped, 'shed'), { ...box, day: 6 }])
      expect(seeDanceTrace(blocked)).toBe(blocked);
    expect(leads(friday)).toEqual(['shed']);
    const found = reload(recordDiscoveries(seeDanceTrace(visit(friday, 'shed'))));
    expect(found.journal?.filter(n => n.id === DANCE_TRACE)).toEqual([{ id: DANCE_TRACE, day: 6, night: false }]);
    expect(danceStage(found)).toBe('posted');
    expect(seeDanceTrace(found)).toBe(found);
    expect(leads(home(found))).toEqual([]);
  });
});

describe('the last note', () => {
  it('reserves the promise for her answer, and the dance for a posted reply and a complete song', () => {
    for (const s of [hall, read, carried]) expect(danceCoda(s, true)).toBeNull();
    for (const s of [answered, posted]) expect(danceCoda(s, false)).toContain('promis');
    expect(danceCoda(answered, true)).toContain('jamais posté');
    expect(danceCoda(posted, true)).toContain('qui tournent encore');
  });

  it.each(['mower', 'mail', 'mechanic'] as const)('remembers who fell in the yard (%s)', who => {
    const before = who === 'mower' ? { ...box, flags: { ...box.flags, 'stopped.mower': 1 } } : box;
    const sent = home(postDance(before));
    expect(danceStage(sent)).toBe('posted');
    const s = reload({ ...sent, day: 7, phase: 'held', flags: { ...sent.flags, ['stopped.' + who]: 1 } });
    expect(danceCoda(s, true)).toContain(who === 'mechanic' ? 'qui tournent encore' : 'deux pas');
  });
});
