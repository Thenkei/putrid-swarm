import { describe, expect, it } from 'vitest';
import { ARRIVAL_MORE, ARRIVAL_RECALLS, ARRIVALS, arrivalShowsNow, beatOf, beatSeen, beatSteps, chiefNotebookNotes, CROSSBOW_BEAT, crossbowBeatDue, keepBeatsSeen, MAIL_STEPS, textAt, withBeatSeen, type Beat, type BeatId, type Watch } from '../src/core/beats';
import { DANCE } from '../src/core/last-dance';
import { spendBolt, takeCrossbow, QUIVER } from '../src/core/crossbow';
import { breakSeal, rackParcels, recordSealMissed } from '../src/core/crossbow-search';
import { BOSS_NIGHT, DAY_HOURS, LOCATIONS } from '../src/core/data/locations';
import { NIGHTS } from '../src/core/data/waves';
import { NO_STOCK } from '../src/core/encounters';
import { markEpic, unloadMoped } from '../src/core/epics';
import { arriveHome, leaveLocation, newGame, travelTo } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { NEIGHBOR_IDS, type GameState, type LocationId, type NeighborId, type Result } from '../src/core/types';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { NEIGHBOR_ENTRANCES, neighborEntranceAt, neighborEntranceView } from '../src/render/neighbor-entrance';
import { cameraView, project } from '../src/render/projection';
import sprites from '../public/assets/manifest.json';
import sounds from '../public/assets/audio/manifest.json';

const CASE = LOCATIONS.garage.spots.findIndex(spot => spot.key === 'crossbow');
const IDS: BeatId[] = ['crossbow', ...NEIGHBOR_IDS.map(boss => `arrival:${boss}` as const)];
const cardArrivals = NEIGHBOR_IDS.filter(boss => boss !== 'chief');

/** Hugo with the crossbow out of its seal and the case's three bolts. */
function armed(): GameState {
  const s = newGame(7);
  return takeCrossbow({ ...s, locations: { ...s.locations, garage: { ...s.locations.garage, searched: [CASE] } } });
}

describe('what a neighbour’s arrival shows', () => {
  it.each(cardArrivals)('%s: his name and what the camera shows, his account, Hugo’s line, then his card; the card alone on a night played again', boss => {
    const beat = ARRIVALS[boss];
    expect(beat.full).toEqual([
      { title: `enemy.${boss}`, camera: true, text: `beat.arrival.${boss}.see`, ...(boss === 'mail' && { more: MAIL_STEPS }) },
      { title: `enemy.${boss}`, text: `beat.arrival.${boss}.account`, more: [{ text: `beat.arrival.${boss}.if`, when: ARRIVAL_RECALLS[boss] }, ...(ARRIVAL_MORE[boss] ?? [])] },
      { title: `enemy.${boss}`, voice: `vo_boss_${boss}` },
      { title: `enemy.${boss}`, portrait: `por_${boss}_infected`, text: `neighbor.${boss}.boss` },
    ]);
    expect(beat.again).toEqual([beat.full[3]]);
  });

  it('says each recorded line once, in the first showing only', () => {
    for (const boss of cardArrivals) {
      const voices = (steps: Beat['full']) => steps.filter(step => step.voice).length;
      expect(voices(ARRIVALS[boss].full)).toBe(1);
      expect(voices(ARRIVALS[boss].again)).toBe(0);
    }
  });

  it('gives the Chief one camera cue on his first visit and on a replay', () => {
    const state = newGame(11);
    const cue = [{ title: 'enemy.chief', camera: true, text: 'beat.arrival.chief.tip' }];
    expect(beatSteps(state, 'arrival:chief')).toEqual(cue);
    expect(beatSteps(withBeatSeen(state, 'arrival:chief'), 'arrival:chief')).toEqual(cue);
  });

  it('unlocks the Chief’s notebook page from a pre-existing arrival flag after loading a save', () => {
    const saved = newGame(11);
    const old = { ...saved, flags: { ...saved.flags, 'beat:arrival:chief': 1 } };
    const loaded = deserialize(serialize(old))!;
    const entry = en.beat.arrival.chief;
    expect(chiefNotebookNotes(loaded, entry)).toEqual([entry.see, entry.account]);
    expect(beatSteps(loaded, 'arrival:chief')).toEqual(ARRIVALS.chief.again);
  });
});

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

/** Hugo drives to a place on that day, from home, with the whole day ahead. */
const visit = (state: GameState, day: number, id: LocationId): GameState =>
  unwrap(travelTo({ ...state, day, hoursLeft: DAY_HOURS, where: 'home', outing: null, encounter: null, phase: 'day' }, id)).state;
const home = (state: GameState): GameState => unwrap(arriveHome(unwrap(leaveLocation(state)).state)).state;

/** Every line of the arrival tonight, page by page: what each page writes or says. */
const pages = (state: Pick<GameState, 'flags'>, boss: NeighborId): string[][] =>
  beatSteps(state, `arrival:${boss}`).map(step => [step.text ?? step.voice!, ...(step.more ?? []).map(added => added.text)]);
const without = (boss: NeighborId): string[][] =>
  [[`beat.arrival.${boss}.see`], [`beat.arrival.${boss}.account`], [`vo_boss_${boss}`], [`neighbor.${boss}.boss`]];
const withRecall = (boss: NeighborId): string[][] =>
  [[`beat.arrival.${boss}.see`], [`beat.arrival.${boss}.account`, `beat.arrival.${boss}.if`], [`vo_boss_${boss}`], [`neighbor.${boss}.boss`]];

describe('the « si… » line under a neighbour’s account', () => {
  const fresh = newGame(11);

  it('shows just the last exchange on the first camera page, leaving the daisy on the next page', () => {
    const flags: Record<string, number> = { 'flowers:laid': 5, [DANCE.read]: 4 };
    const see = 'beat.arrival.mail.see';
    expect(pages({ flags }, 'mail')[0]).toEqual([see]);
    for (const [action, line] of [['carried', 'unsaid'], ['answered', 'reply'], ['posted', 'step']] as const) {
      flags[DANCE[action]] = 5;
      const state = { ...fresh, flags };
      expect(pages(state, 'mail')[0]).toEqual([see, 'beat.arrival.mail.' + line]);
      expect(pages(state, 'mail')[1]).toEqual(['beat.arrival.mail.account', 'beat.arrival.mail.flowers']);
      expect(pages(withBeatSeen(state, 'arrival:mail'), 'mail')).toEqual([['neighbor.mail.boss']]);
    }
  });

  it.each(cardArrivals)('%s: four pages, and none of the line when nothing was seen by day', boss => {
    expect(pages(fresh, boss)).toEqual(without(boss));
  });

  it('the Mower: met alive at his shed on day 1 or on day 2, not after his night', () => {
    expect(pages(visit(fresh, 1, 'shed'), 'mower')).toEqual(withRecall('mower'));
    expect(pages(visit(fresh, 2, 'shed'), 'mower')).toEqual(withRecall('mower'));
    expect(pages(visit(fresh, 3, 'shed'), 'mower')).toEqual(without('mower'));
  });

  it('Gérard: the moped came home with Hugo; a bill alone is not enough', () => {
    const moped = unloadMoped(markEpic({ ...fresh, day: 3 }, 'loaded'), NO_STOCK, NO_STOCK).state;
    expect(pages(moped, 'mechanic')).toEqual(withRecall('mechanic'));
    expect(pages(markEpic(fresh, 'loaded'), 'mechanic')).toEqual(without('mechanic'));
    expect(pages(visit(fresh, 2, 'garage'), 'mechanic')).toEqual(without('mechanic'));
  });

  it('la Factrice: seen on day 4, the day she said « Pas au guichet. Au portail »; on day 5 alone she never said it', () => {
    expect(pages(visit(fresh, 4, 'post'), 'mail')).toEqual(withRecall('mail'));
    expect(pages(visit(visit(fresh, 4, 'post'), 5, 'post'), 'mail')).toEqual(withRecall('mail'));
    expect(pages(visit(fresh, 5, 'post'), 'mail')).toEqual(without('mail'));
    expect(pages(visit(fresh, 3, 'post'), 'mail')).toEqual(without('mail'));
  });

  it('the Chief: he missed the seal at a later visit and wrote it in the register; broken at his last visit, never missed', () => {
    const right = rackParcels(fresh.seed).findIndex(parcel => parcel.content === 'crossbow');
    const taken = breakSeal(visit(fresh, 3, 'police'), right).state;
    const missed = recordSealMissed(visit(home(taken), 4, 'police'));
    const lastVisit = breakSeal(visit(fresh, BOSS_NIGHT.chief, 'police'), right).state;
    for (const { beat } of [fr, en]) {
      const entry = beat.arrival.chief;
      const notebook = (state: GameState) => chiefNotebookNotes(withBeatSeen(state, 'arrival:chief'), entry);
      expect(chiefNotebookNotes(missed, entry)).toEqual([]);
      expect(notebook(taken)).toEqual([entry.see, entry.account]);
      expect(notebook(missed)).toEqual([entry.see, entry.account, entry.if]);
      expect(notebook(home(lastVisit))).toEqual([entry.see, entry.account]);
    }
  });

  it('la Maire: met at the town hall on day 7, the day she hands over her proxy', () => {
    expect(pages(visit(fresh, 7, 'townhall'), 'mayor')).toEqual(withRecall('mayor'));
    expect(pages(visit(fresh, 6, 'townhall'), 'mayor')).toEqual(without('mayor'));
  });

  it('a night played again shows the card alone, whatever was seen by day', () => {
    const seen = visit(fresh, 1, 'shed');
    const replayed = keepBeatsSeen(seen, withBeatSeen(seen, 'arrival:mower'));
    expect(pages(replayed, 'mower')).toEqual([['neighbor.mower.boss']]);
  });

  it('an older save without the flag shows the four pages without the line; one with it keeps it', () => {
    const old = JSON.parse(serialize(visit(fresh, 4, 'post'))) as { flags: Record<string, number> };
    delete old.flags['met:mail:4'];
    expect(pages(deserialize(JSON.stringify(old))!, 'mail')).toEqual(without('mail'));
    expect(pages(deserialize(serialize(visit(fresh, 7, 'townhall')))!, 'mayor')).toEqual(withRecall('mayor'));
  });

  it('the side the camera shows is the one the lines name: the lane and the gate', () => {
    for (const boss of ['mower', 'mail', 'chief', 'mayor'] as const) {
      const groups = NIGHTS[BOSS_NIGHT[boss] - 1]!.waves.flatMap(wave => wave.groups).filter(group => group.type === boss);
      expect(groups.map(group => group.sector), boss).toEqual(['portail']);
    }
  });
});

describe('the crossbow explained', () => {
  it('takes at most three pages, points at the control once, and is shown once a run', () => {
    expect(CROSSBOW_BEAT.full.length).toBeLessThanOrEqual(3);
    expect(CROSSBOW_BEAT.full.filter(step => step.point === 'crossbow')).toHaveLength(1);
    expect(CROSSBOW_BEAT.again).toEqual([]);
  });

  it('is due the first night the crossbow is at the desk with a bolt, never before, never again', () => {
    expect(crossbowBeatDue(newGame(7))).toBe(false);
    const hugo = armed();
    expect(crossbowBeatDue(hugo)).toBe(true);
    expect(crossbowBeatDue(withBeatSeen(hugo, 'crossbow'))).toBe(false);
    let spent = hugo;
    for (let i = 0; i < QUIVER; i++) spent = spendBolt(spent);
    expect(crossbowBeatDue(spent)).toBe(false);
  });

  it('says the facts and nothing of a way of aiming that is gone', () => {
    const { bolts, sortie, hits } = fr.beat.crossbow;
    expect(bolts).toContain('Trois carreaux');
    expect(bolts).toContain('Aucun ne revient');
    expect(sortie).toContain('« Sortir tirer »');
    expect(sortie).toContain(' C,');
    expect(hits).toContain('Un voisin en prend deux');
    expect(Object.values(fr.beat.crossbow).join(' ')).not.toMatch(/vis(e|er|ée)|viseur|ouverture/i);
  });
});

describe('every page reads off the strings and the assets', () => {
  it.each(IDS)('%s', id => {
    const beat = beatOf(id);
    for (const step of [...beat.full, ...beat.again]) {
      for (const path of [step.title, step.text, ...(step.more ?? []).map(added => added.text)].filter((p): p is string => p !== undefined)) {
        expect(textAt(fr, path), `${path} (fr)`).toBeTruthy();
        expect(textAt(en, path), `${path} (en)`).toBeTruthy();
      }
      if (step.voice) {
        expect(fr.voice[step.voice as keyof typeof fr.voice], step.voice).toBeTruthy();
        expect(step.voice in sounds, `${step.voice} recorded`).toBe(true);
      }
      if (step.portrait) expect(step.portrait in sprites, step.portrait).toBe(true);
    }
  });

  it('reads nothing but a string at the end of a path', () => {
    expect(textAt(fr, 'enemy.mower')).toBe('Le Tondeur');
    expect(textAt(fr, 'enemy')).toBeUndefined();
    expect(textAt(fr, 'enemy.nobody')).toBeUndefined();
    expect(textAt(fr, 'enemy.mower.more')).toBeUndefined();
  });
});

describe('a page kept for what was found by day', () => {
  // The shape of a lore line added later: a data change only.
  const beat: Beat = {
    full: [{ title: 'enemy.mower' }, { text: 'neighbor.mower.gone', when: { flag: 'shed:receipts' } }, { text: 'neighbor.mower.later', unless: { flag: 'shed:receipts' } }],
    again: [{ text: 'neighbor.mower.boss', when: { flag: 'count', atLeast: 2 } }],
  };
  const flags = (f: Record<string, number>) => ({ flags: f });

  it('shows the page only when its flag holds, and its alternative otherwise', () => {
    expect(beatSteps(flags({}), 'arrival:mower', beat).map(s => s.text ?? s.title)).toEqual(['enemy.mower', 'neighbor.mower.later']);
    expect(beatSteps(flags({ 'shed:receipts': 1 }), 'arrival:mower', beat).map(s => s.text ?? s.title)).toEqual(['enemy.mower', 'neighbor.mower.gone']);
  });

  it('weighs a count against its threshold in the short version too', () => {
    const seen = { 'beat:arrival:mower': 1 };
    expect(beatSteps(flags({ ...seen, count: 1 }), 'arrival:mower', beat)).toEqual([]);
    expect(beatSteps(flags({ ...seen, count: 2 }), 'arrival:mower', beat)).toHaveLength(1);
  });
});

describe('seen, in the run', () => {
  it('shows the whole arrival first, and the short card once it was seen', () => {
    const s = newGame(3);
    expect(beatSteps(s, 'arrival:mail')).toHaveLength(4);
    const after = withBeatSeen(s, 'arrival:mail');
    expect(beatSeen(after, 'arrival:mail')).toBe(true);
    expect(beatSeen(after, 'arrival:chief')).toBe(false);
    expect(beatSteps(after, 'arrival:mail')).toEqual(ARRIVALS.mail.again);
    expect(withBeatSeen(after, 'arrival:mail')).toBe(after);
  });

  it('is kept by the save', () => {
    const s = withBeatSeen(armed(), 'crossbow');
    const back = deserialize(serialize(s));
    expect(back && beatSeen(back, 'crossbow')).toBe(true);
  });

  it('carries over to the evening of a lost night played again, and nothing else does', () => {
    const evening = newGame(5);
    const lost = withBeatSeen(withBeatSeen({ ...evening, flags: { ...evening.flags, other: 4 } }, 'arrival:mower'), 'crossbow');
    const replayed = keepBeatsSeen(evening, lost);
    expect(beatSeen(replayed, 'arrival:mower')).toBe(true);
    expect(beatSeen(replayed, 'crossbow')).toBe(true);
    expect(replayed.flags['other']).toBeUndefined();
    expect(keepBeatsSeen(evening, evening)).toBe(evening);
  });
});

describe('when an arrival is shown', () => {
  const at: Watch = { away: false, insert: false, coaching: false, over: false };

  it('at once when Hugo is at the monitor with nothing else on screen', () => {
    expect(arrivalShowsNow(at)).toBe(true);
  });

  it.each([
    ['in the house or out with the crossbow', { away: true }],
    ['inside a sequence of the night', { insert: true }],
    ['held by the first night’s lesson', { coaching: true }],
    ['the night decided', { over: true }],
  ] as const)('not while he is %s: it waits', (_, change) => {
    expect(arrivalShowsNow({ ...at, ...change })).toBe(false);
  });
});

describe('the staged arrivals', () => {
  it.each(NEIGHBOR_IDS)('%s performs the gesture and ends at the live feet without changing the actor', boss => {
    const actor = Object.freeze({ id: 8, x: 11.5, y: 18.5, fx: 0, fy: -1, travel: .17 });
    const entry = { x: 10, y: 12 };
    const take = NEIGHBOR_ENTRANCES[boss];
    const approach = neighborEntranceAt(boss, actor, entry, 0, false);
    expect(approach.actor.y).toBeGreaterThan(actor.y);
    expect(approach.performance.walking).toBe(true);
    const held = neighborEntranceAt(boss, actor, entry, take.approach + .68, false);
    expect(held.actor).toMatchObject({ ...actor, action: 'idle' });
    expect(held.performance.gesture?.kind).toBe(take.gesture);
    const calm = neighborEntranceAt(boss, actor, entry, 0, true);
    expect(calm.actor).toMatchObject(actor);
    expect(calm.performance.walking).toBe(false);
    expect(calm.performance.gesture).toBeUndefined();
    expect(take.cues.every(cue => cue.sound in sounds)).toBe(true);
  });

  it('keeps the subject in frame on either side of the house', () => {
    const rect = { x: 12, y: 54, w: 884, h: 497 };
    const boots = { x: 11.5, y: 18.5 };
    for (const sector of ['portail', 'arriere'] as const) {
      const live = cameraView(sector, rect, 1.22);
      const close = neighborEntranceView(live, boots, 92, 3, false);
      const framed = project(close, boots.x, boots.y);
      expect(framed.x).toBeCloseTo(rect.x + rect.w / 2);
      expect(framed.y).toBeGreaterThan(rect.y + rect.h / 2);
      expect(framed.y).toBeLessThan(rect.y + rect.h - 84);
      expect(neighborEntranceView(live, boots, 92, 0, true)).toEqual(neighborEntranceView(live, boots, 92, 3, true));
    }
  });
});
