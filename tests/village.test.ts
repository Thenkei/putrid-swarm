import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { beatSteps, withBeatSeen } from '../src/core/beats';
import { FLOWERS, FLOWER_HOURS, flowerAction, tendFlowers } from '../src/core/flowers';
import { hearTip, passBy } from '../src/core/roadside';
import { markEpic } from '../src/core/epics';
import { LOCATIONS } from '../src/core/data/locations';
import { VICE_ATTEMPT_DAY } from '../src/core/garage-vice';
import { shellBoxIndex } from '../src/core/shell-trail';
import { arriveHome, leaveLocation, newGame, roundTripHours, travelTo, visitBudget } from '../src/core/game';
import { noteFailingCamera } from '../src/core/orchard';
import { deserialize, serialize } from '../src/core/save';
import { LOCATION_IDS, type GameState, type LocationId, type Result } from '../src/core/types';
import { setLang } from '../src/engine/i18n';
import PIECES from '../src/render/map-fronts.json';
import { drawVillageAccess } from '../src/render/village-access';
import { drawFlowers } from '../src/scenes/flowers';
import { reachableNotes, villageLine } from '../src/scenes/outing-notes';
import { openingDate, openingNews, villageAccess } from '../src/scenes/village-access';

const [manifest] = Object.values(import.meta.glob<Record<string, { w: number; h: number }>>('../public/assets/manifest.json', { eager: true, import: 'default' })) as [Record<string, { w: number; h: number }>];

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const home = (s: GameState) => unwrap(arriveHome(unwrap(leaveLocation(s)).state)).state;
const visit = (s: GameState, id: LocationId) => unwrap(travelTo(s, id)).state;
const day = (n: number): GameState => ({ ...newGame(54), day: n });
const lines = (s: GameState) => beatSteps(s, 'arrival:mail').flatMap(step => step.more?.map(l => l.text) ?? []);

describe('the village opens for the week', () => {
  it('explains every closed destination and only announces a new route on its first day', () => {
    for (const id of LOCATION_IDS) {
      const { unlockDay } = LOCATIONS[id];
      const clues = new Set<string>();
      for (let n = 1; n <= 7; n++) {
        const state = day(n);
        const before = serialize(state);
        const notice = villageAccess(state, id);
        expect(serialize(state)).toBe(before);
        const trip = travelTo(state, id);
        if (!trip.ok) {
          expect(trip.error).toEqual({ code: 'locked', unlockDay });
          expect(notice?.status).toBe('closed');
        } else if (n === unlockDay && n > 1) {
          expect(notice?.status).toBe('open');
          const hoursLeft = roundTripHours(LOCATIONS[id]);
          expect(villageAccess({ ...state, hoursLeft }, id)).toEqual(notice);
          expect(villageAccess({ ...state, hoursLeft: hoursLeft - .25 }, id)).toBeNull();
          expect(villageAccess(deserialize(serialize(home(trip.value.state)))!, id)).toBeNull();
        } else expect(notice).toBeNull();
        if (notice) clues.add(notice.words);
      }
      expect(clues.size).toBe(unlockDay === 1 ? 0 : unlockDay);
    }
  });

  it('counts down to the local weekday and lets either of Monday’s errands come first', () => {
    vi.stubGlobal('document', { documentElement: {} });
    onTestFinished(() => { setLang('fr'); vi.unstubAllGlobals(); });
    expect([2, 3, 4].map(openingDate)).toEqual(['Ouverture lundi · Jour 2', 'Ouverture mardi · Jour 3', 'Ouverture mercredi · Jour 4']);
    setLang('en');
    expect([2, 3, 4].map(openingDate)).toEqual(['Opens Monday · Day 2', 'Opens Tuesday · Day 3', 'Opens Wednesday · Day 4']);
    const monday = day(2);
    expect(villageLine(monday)).toMatch(/grocery.*post office/);
    const afterPost = home(visit(monday, 'post'));
    expect(openingNews(afterPost)).toContain('grocery');
    expect(openingNews(home(visit(monday, 'grocery')))).toContain('post office');
    expect(openingNews(home(visit(afterPost, 'grocery')))).toBeNull();
    expect(villageLine({ ...monday, hoursLeft: 7 })).not.toBe(villageLine(monday));
  });
});

describe('what closes the four places on the map', () => {
  it('has every painted piece on the sheet that ships', () => {
    const { w, h } = manifest.map_fronts!;
    for (const [name, piece] of Object.entries(PIECES)) {
      expect(piece.x + piece.w, name).toBeLessThanOrEqual(w);
      expect(piece.y + piece.h, name).toBeLessThanOrEqual(h);
    }
  });

  it('draws nothing, closed, opening or open, until that sheet has loaded', () => {
    const calls: string[] = [];
    const brush = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
      get: (own, key) => key in own ? own[String(key)] : () => { calls.push(String(key)); },
    }) as unknown as CanvasRenderingContext2D;
    for (let n = 1; n <= 5; n++) drawVillageAccess(brush, day(n), .6, false, new Set(LOCATION_IDS));
    expect(calls).toContain('translate');
    expect(calls.filter(call => /^(draw|fill|stroke|put)/.test(call))).toEqual([]);
  });
});

describe('the fourteenth daisy', () => {
  it('survives the drive and a reload, costs one quarter hour once and changes what Hugo remembers at the gate', () => {
    const there = visit(day(3), 'shed');
    const seen = tendFlowers(there, 'seen');
    expect(seen.hoursLeft).toBe(there.hoursLeft);
    expect(tendFlowers(seen, 'asked')).toBe(seen);
    const saved = deserialize(serialize(home(seen)))!;
    expect(reachableNotes(saved).map(n => n.place)).toContain('post');
    const post = visit(saved, 'post');
    const asked = tendFlowers(post, 'asked');
    expect(asked.hoursLeft).toBe(post.hoursLeft);
    expect(lines(asked)).toEqual(['beat.arrival.mail.daisy']);
    const again = visit(home(asked), 'shed');
    const laid = tendFlowers(again, 'laid');
    expect(laid.hoursLeft).toBe(again.hoursLeft - FLOWER_HOURS);
    expect(tendFlowers(laid, 'laid')).toBe(laid);
    expect(flowerAction(laid)).toBeNull();
    expect(lines(laid)).toEqual(['beat.arrival.mail.flowers']);
    expect(lines(withBeatSeen(laid, 'arrival:mail'))).toEqual([]);
    expect(villageLine({ ...laid, day: 6 })).not.toBe(villageLine(day(6)));
  });

  it('closes after Thursday, protects the return trip and allows the exact last quarter hour', () => {
    const state = { ...day(5), flags: { [FLOWERS.seen]: 3, [FLOWERS.asked]: 4 } };
    expect(flowerAction(day(2))).toBeNull();
    expect(flowerAction({ ...state, day: 6 })).toBeNull();
    expect(tendFlowers(state, 'laid')).toBe(state);
    const short = visit({ ...state, hoursLeft: .5 }, 'shed');
    expect(tendFlowers(short, 'laid')).toBe(short);
    expect(reachableNotes({ ...state, hoursLeft: .5 })).toEqual([]);
    const exact = visit({ ...state, hoursLeft: .75 }, 'shed');
    expect(home(tendFlowers(exact, 'laid')).hoursLeft).toBe(0);
  });

  it('leaves on the shed’s floor thirteen that wither by Friday, or a whole row that keeps', () => {
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 464; });
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const floor = (n: number, flags: Record<string, number> = {}, where: GameState['where'] = 'shed') => {
      const drawn: string[] = [];
      const ctx = { drawImage: (picture: { src: string }) => drawn.push(picture.src.replace(/^.*\/shed-|\.webp.*$/g, '')) };
      drawFlowers(ctx as unknown as CanvasRenderingContext2D, { ...day(n), where, flags });
      return drawn;
    };
    expect([1, 2, 3, 5, 6, 7].map(n => floor(n))).toEqual([[], [], ['daisies'], ['daisies'], ['daisies-faded'], ['daisies-faded']]);
    expect([4, 7].map(n => floor(n, { [FLOWERS.laid]: 4 }))).toEqual([['daisies-whole'], ['daisies-whole']]);
    expect(floor(3, {}, 'post')).toEqual([]);
  });
});

describe('before dark', () => {
  const has = (s: GameState, place: LocationId) => reachableNotes(s).some(n => n.place === place);
  it('uses the arrival clock and stops sending Hugo to a neighbour he has already seen today', () => {
    expect(has({ ...day(1), hoursLeft: 5.75 }, 'garage')).toBe(true);
    expect(has({ ...day(1), hoursLeft: 5.5 }, 'garage')).toBe(false);
    expect(has(home(visit(day(1), 'garage')), 'garage')).toBe(false);
    expect(has(day(5), 'garage')).toBe(false);
  });
  it('only points to the repairs counter after seeing the flicker, and drops it when the day passes', () => {
    expect(has(day(2), 'hardware')).toBe(false);
    const seen = noteFailingCamera(day(2));
    expect(has(seen, 'hardware')).toBe(true);
    expect(has({ ...seen, day: 3 }, 'hardware')).toBe(false);
    expect(has({ ...seen, hoursLeft: 1.5 }, 'hardware')).toBe(false);
  });

  it('keeps the snack tip until the papers leave the shop, even with no paid searches left', () => {
    const lead = (s: GameState) => reachableNotes(s).find(n => n.tag === 'snack');
    const base = day(2);
    expect(lead(base)).toBeUndefined();
    expect(lead(passBy(base, 'mail'))).toBeUndefined();
    const mail = hearTip(base, 'mail');
    const exact = { ...mail, hoursLeft: 1.5 };
    expect(visitBudget(exact, LOCATIONS.grocery).limit).toBe(0);
    expect(lead(exact)).toMatchObject({ place: 'grocery', search: false });
    expect(lead({ ...exact, hoursLeft: 1.25 })).toBeUndefined();
    expect(lead(markEpic(base, 'found.cone'))).toBeDefined();
    expect(reachableNotes(markEpic(mail, 'found.cone')).filter(n => n.tag === 'snack')).toHaveLength(1);
    expect(lead({ ...mail, day: 5 })).toBeDefined();
    expect(lead({ ...mail, day: 6 })).toBeUndefined();
    expect(lead(markEpic(mail, 'menu'))).toBeUndefined();
  });

  it('remembers the missing paper across a save, including older single-paper notes', () => {
    const reminder = (s: GameState) => reachableNotes(deserialize(serialize(s))!).find(n => n.tag === 'snack')?.words;
    const one = markEpic(day(3), 'examined.menu', 1);
    const two = markEpic(day(3), 'notes.menu', 2);
    const both = markEpic(two, 'examined.menu', 1);
    expect(new Set([one, two, both].map(reminder).filter(Boolean)).size).toBe(3);
    expect(reminder(markEpic(both, 'menu'))).toBeUndefined();
  });

  it('does not send Hugo to the locker when only the free vice pickup still fits', () => {
    const lead = (s: GameState) => reachableNotes(s).some(n => n.place === 'garage' && n.tag === 'shells');
    const base = day(5);
    const late = { ...base, hoursLeft: 1, flags: { [VICE_ATTEMPT_DAY]: 3, 'shells:bookRead': 2 } };
    expect(visitBudget(late, LOCATIONS.garage, 1)).toMatchObject({ paid: 0, pickup: 'springs' });
    expect(lead(late)).toBe(false);
    const exact = { ...late, hoursLeft: 1.5 };
    expect(lead(exact)).toBe(true);
    expect(lead({ ...exact, flags: {} })).toBe(false);
    const empty = { ...base.locations.garage, searched: [shellBoxIndex('garage')] };
    expect(lead({ ...exact, locations: { ...base.locations, garage: empty } })).toBe(false);
  });

  it('updates the repair errand as supplies run out, lots are emptied and the stock is replenished', () => {
    const base = day(6);
    const broken = { ...base, inventory: { ...base.inventory, springs: 0 },
      yard: { ...base.yard, devices: base.yard.devices.map(d => d.type === 'spikes' ? { ...d, broken: true, hp: 0 } : d) } };
    expect(has(broken, 'shed')).toBe(true);
    const empty = { ...broken, locations: { ...broken.locations, shed: { ...broken.locations.shed, searched: [0, 1, 2, 3, 4] } } };
    expect(has(empty, 'shed')).toBe(false);
    expect(has(empty, 'garage')).toBe(true);
    expect(has({ ...empty, inventory: base.inventory }, 'garage')).toBe(false);
  });
});
