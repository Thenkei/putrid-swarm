import { describe, expect, it } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { CLOTHESLINE, CLOTHESLINE_POSTS, isStaticBlocked, terrainAt } from '../src/core/map';
import { CALL_SECONDS, CHALKED_TRAIL_SECONDS, CORNERED_SECONDS, CUB_LEAVES_LINE, CUB_REACHES_WOOD, HOLLOW_GRACE, HOLLOW_OPENINGS, HOLLOW_SECONDS, HOLLOW_SETTLE, HOLLOW_START, HOLLOW_TELL, HOLLOW_TURN, hollowGaze, hollowOpen, hollowStage, hollowWon, PAIL_STRIKES, planCubRun, porchTraffic, STARTLE, STRIKE_RECOVERY, strikePail, TRAIL_SECONDS, trailSeconds, watchHollow, type Hollow } from '../src/core/moon-pack';
import { FAMILY_FIRST_DAY, FAMILY_LAST_DAY, FAMILY_TYRES_NIGHT, familyAtGrocery, familyTyres } from '../src/core/moon-family';
import { THRESHOLDS } from '../src/house-layout';
import { markEpic, MOON_NIGHT, packTrail } from '../src/core/epics';
import { newGame, startNextDay } from '../src/core/game';
import { build, placementProblem } from '../src/core/yard';
import { zombieClothContacts } from '../src/render/moon-laundry';
import { CUB_MOVES, cubCrouchCel, cubRisingCel, cubVaultCel, heldStride, WOLF_LEAP, wolfLeapCel, WOLF_RUN, WOLF_SETTLE, WOLF_SETTLE_SECONDS, WOLF_WALK, wolfCel, wolfMoves, wolfStride } from '../src/render/moon-pack';
import { mobGaitSheets } from '../src/render/mob-cycles';
import {
  closing, cubCrossing, DEN, fallingBack, felledCel, FRAME, grassSlide, onScreen, ownGround, risingCel, runningCel, stragglerCel, stragglers, thrownCel, TUFT_ROOT, WIDE,
  type Body, type Cel,
} from '../src/render/moon-hollow';
import { RESCUE, REUNION_AT, rescueShot, takenApart } from '../src/render/pack-rescue';
import { NightSim } from '../src/core/night';
import { serialize, deserialize } from '../src/core/save';
import type { GameState } from '../src/core/types';

describe('the print chalked at the shed', () => {
  const evening: GameState = { ...newGame(54), day: MOON_NIGHT, phase: 'night' };
  it('keeps the trail readable four seconds longer that night', () => {
    expect(trailSeconds(evening)).toBe(TRAIL_SECONDS);
    expect(TRAIL_SECONDS).toBe(12);
    expect(trailSeconds(markEpic(evening, 'trail'))).toBe(CHALKED_TRAIL_SECONDS);
    expect(CHALKED_TRAIL_SECONDS).toBe(16);
  });
  it('gives nothing for a print only looked at, and survives the save made during the day', () => {
    const looked = markEpic(markEpic(evening, 'notes.trail', 3), 'examined.trail', 2);
    expect(trailSeconds(looked)).toBe(TRAIL_SECONDS);
    const chalked = deserialize(serialize(markEpic({ ...evening, phase: 'day' }, 'trail')))!;
    expect(trailSeconds(chalked)).toBe(CHALKED_TRAIL_SECONDS);
  });
});

describe('the hollow oak', () => {
  const tick = 1 / 60;
  /** Plays the stand-off with a rule for when Hugo calls, until the cub is there or the stragglers are. */
  function stand(calls: (hollow: Hollow) => boolean) {
    let hollow = HOLLOW_START;
    while (!hollowWon(hollow) && hollowStage(hollow.time) === 'standoff') hollow = watchHollow(hollow, tick, calls(hollow));
    return hollow;
  }
  it('opens four times, each shorter than the last, and all of them close before the time is gone', () => {
    expect(HOLLOW_OPENINGS).toHaveLength(4);
    let last = Infinity, closed = 0;
    for (const [start, end] of HOLLOW_OPENINGS) {
      expect(start).toBeGreaterThan(closed + HOLLOW_TURN);
      expect(hollowOpen(start)).toBe(true);
      expect(hollowOpen(end)).toBe(false);
      expect(end - start).toBeLessThan(last);
      expect(end - start).toBeGreaterThan(HOLLOW_TELL * 2);
      last = end - start; closed = end;
    }
    expect(closed).toBeLessThan(HOLLOW_SECONDS);
    expect(hollowOpen(0)).toBe(false);
    expect(hollowOpen(4.5)).toBe(false);
  });
  it('shows the watcher’s back before an opening counts and his face as it ends', () => {
    expect(hollowGaze(0)).toBe(0);
    for (const [start, end] of HOLLOW_OPENINGS) {
      expect(hollowGaze(start - HOLLOW_TURN)).toBeCloseTo(0);
      expect(hollowGaze(start)).toBeCloseTo(1);
      expect(hollowGaze(end - HOLLOW_TELL)).toBeCloseTo(1);
      expect(hollowGaze(end - HOLLOW_TELL / 2)).toBeCloseTo(.5);
      expect(hollowGaze(end)).toBeCloseTo(0);
    }
  });
  it('only corners Hugo once the time is gone, then lets him run', () => {
    expect(hollowStage(0)).toBe('standoff');
    expect(hollowStage(HOLLOW_SECONDS - .01)).toBe('standoff');
    expect(hollowStage(HOLLOW_SECONDS)).toBe('cornered');
    expect(hollowStage(HOLLOW_SECONDS + CORNERED_SECONDS - .01)).toBe('cornered');
    expect(hollowStage(HOLLOW_SECONDS + CORNERED_SECONDS)).toBe('fled');
    expect(CORNERED_SECONDS).toBe(5);
  });
  it('brings the cub over in two openings to a caller who falls silent as the watcher turns back', () => {
    const careful = stand(h => HOLLOW_OPENINGS.some(([start, end]) => h.time >= start && h.time < end - HOLLOW_TELL));
    expect(hollowWon(careful)).toBe(true);
    expect(careful.heard).toBe(0);
    expect(careful.time).toBeGreaterThan(HOLLOW_OPENINGS[1][0]);
    expect(careful.time).toBeLessThan(HOLLOW_OPENINGS[1][1]);
    // Half a second of reaction at every opening still leaves the last one spare.
    const slow = stand(h => HOLLOW_OPENINGS.some(([start, end]) => h.time >= start + .5 && h.time < end - HOLLOW_TELL));
    expect(hollowWon(slow)).toBe(true);
    expect(slow.time).toBeGreaterThan(HOLLOW_OPENINGS[2][0]);
    expect(slow.time).toBeLessThan(HOLLOW_OPENINGS[3][0]);
    expect(HOLLOW_SECONDS).toBe(13.5);
    expect(CALL_SECONDS).toBe(2);
  });
  it('never brings him over to a man who stays silent', () => {
    const silent = stand(() => false);
    expect(silent).toMatchObject({ gained: 0, heard: 0 });
    expect(hollowStage(silent.time)).toBe('cornered');
  });
  it('makes a call the watcher hears cost a second and a quarter of the way, once', () => {
    let hollow = HOLLOW_START;
    while (hollow.time < HOLLOW_OPENINGS[0][1] - HOLLOW_TELL) hollow = watchHollow(hollow, tick, hollowOpen(hollow.time));
    const before = hollow;
    expect(before.gained).toBeGreaterThan(STARTLE.setback);
    // Held through the turn back: the grace passes, then he hears it.
    while (hollow.heard === 0) hollow = watchHollow(hollow, tick, true);
    expect(hollow.time).toBeGreaterThan(HOLLOW_OPENINGS[0][1] + HOLLOW_GRACE + STARTLE.cost - tick);
    expect(hollow.time).toBeLessThan(HOLLOW_OPENINGS[0][1] + HOLLOW_GRACE + STARTLE.cost + 2 * tick);
    const gave = hollow.gained;
    expect(gave).toBeLessThan(before.gained + .25 - STARTLE.setback);
    // Still holding: nothing more is lost, and nothing is won when the next opening comes.
    while (hollow.time < hollow.deafUntil + .2) hollow = watchHollow(hollow, tick, true);
    expect(hollow).toMatchObject({ heard: 1, gained: gave, calling: false });
    expect(hollowOpen(hollow.time)).toBe(true);
    hollow = watchHollow(watchHollow(hollow, tick, false), tick, true);
    expect(hollow.calling).toBe(true);
    expect(hollow.gained).toBeGreaterThan(gave);
  });
  it('forgives a call let go just as the opening closes, and one made while the shot settles', () => {
    let hollow = HOLLOW_START;
    hollow = watchHollow(hollow, HOLLOW_SETTLE / 2, true);
    expect(hollow).toMatchObject({ heard: 0, calling: false });
    while (hollow.time < HOLLOW_OPENINGS[0][1] + HOLLOW_GRACE - 2 * tick) hollow = watchHollow(hollow, tick, hollowOpen(hollow.time) || hollow.calling);
    expect(hollow).toMatchObject({ heard: 0, calling: true });
    expect(watchHollow(hollow, tick, false)).toMatchObject({ heard: 0, calling: false });
    // A call begun under his eyes has no such grace.
    let late = watchHollow(HOLLOW_START, 1, false);
    late = watchHollow(late, tick, true);
    expect(late).toMatchObject({ heard: 1, spent: true });
    expect(late.time).toBeCloseTo(1 + tick + STARTLE.cost);
  });
  it('takes three strikes heard on the pail, and the arm cannot fall twice at once', () => {
    const at = (time: number, hollow: Hollow) => watchHollow(hollow, time - hollow.time, false);
    let hollow = strikePail(at(1, HOLLOW_START));
    expect(hollow).toMatchObject({ strikes: 0, wasted: 1, gained: 0 });
    // Too soon after a strike nothing happens at all.
    expect(strikePail(at(1 + STRIKE_RECOVERY / 2, hollow))).toMatchObject({ strikes: 0, wasted: 1 });
    hollow = strikePail(at(HOLLOW_OPENINGS[0][0] + .2, hollow));
    expect(hollow).toMatchObject({ strikes: 1, wasted: 1 });
    expect(strikePail(hollow)).toBe(hollow);
    hollow = strikePail(at(hollow.time + STRIKE_RECOVERY, hollow));
    expect(hollow.strikes).toBe(2);
    expect(hollowWon(hollow)).toBe(false);
    hollow = strikePail(at(HOLLOW_OPENINGS[1][0], hollow));
    expect(hollow).toMatchObject({ strikes: PAIL_STRIKES, gained: 1, heard: 0 });
    expect(hollowWon(hollow)).toBe(true);
    expect(PAIL_STRIKES).toBe(3);
  });
});

describe('the three stragglers of the clearing', () => {
  const name = (cel: Cel) => `${cel.sheet} ${cel.index}${cel.mirrored ? ' mirrored' : ''}`;
  const watcher = (bodies: readonly Body[]) => bodies.find(body => body.who === 'shambler')!;
  const leader = (bodies: readonly Body[]) => bodies.find(body => body.who === 'brute')!;
  /** The cels the one to watch goes through between two instants of the stand-off, each once: the man in the cap on the
   * tracks, the butcher by the pail. */
  function turned(from: number, to: number, calm = false, route: 'track' | 'noise' = 'track'): string[] {
    const seen: string[] = [], who = route === 'track' ? watcher : leader;
    for (let time = from; time <= to; time += 1 / 240) {
      const cel = name(stragglerCel(who(stragglers(route, time, 0)), calm)).replace(/^mob_gait_(shambler|brute) (1[6-9]|2\d|3[01])$/, 'his back');
      if (cel !== seen[seen.length - 1]) seen.push(cel);
    }
    return seen;
  }
  const [open, shut] = HOLLOW_OPENINGS[0]!;
  const round = ['mob_file_shambler 21', 'mob_file_shambler 22', 'chief_turn_atlas 1 mirrored', 'chief_turn_atlas 0'];
  const face = 'mob_strike_shambler 15';

  it('are three different villagers in one file: the last looks back on the tracks, the first listens by the pail', () => {
    for (const route of ['track', 'noise'] as const) {
      const file = [...stragglers(route, 0, 0)].sort((one, other) => other.x - one.x).map(body => body.who);
      expect(file).toEqual(['brute', 'runner', 'shambler']);
    }
    // Watching on the tracks until the first opening; listening by the pail once it has begun.
    expect(stragglers('track', 1, 0).filter(body => body.eyes > 0).map(body => body.who)).toEqual(['shambler']);
    expect(stragglers('noise', open + .5, 0).filter(body => body.eyes > 0).map(body => body.who)).toEqual(['brute']);
  });
  it('are drawn from cels their sheets have, whatever they are doing', () => {
    const sheets: Readonly<Record<string, { readonly w: number; readonly h: number }>> = { ...manifest, ...mobGaitSheets };
    const held = (cel: Cel) => {
      const sheet = sheets[cel.sheet]!;
      expect(cel.index, name(cel)).toBeLessThan(Math.floor(sheet.w / cel.w) * Math.floor(sheet.h / cel.h));
    };
    for (const who of ['shambler', 'brute', 'runner'] as const) for (const away of [false, true]) {
      for (let round = 0; round <= 1; round += .05) for (const stride of [null, 0, .3, .7]) held(stragglerCel({ who, round, away, stride }, false));
    }
    for (let i = 0; i < 20; i++) for (const cel of [thrownCel(i), felledCel(i), risingCel(i), runningCel(i / 7)]) held(cel);
  });
  it('end their falls on a finer painting of the same body, and stay on it', () => {
    for (const [fall, down] of [[thrownCel, 7], [felledCel, 12]] as const) {
      expect(fall(down - 1)).toMatchObject({ ground: 141 });
      expect(fall(down - 1).fine).toBeUndefined();
      expect(fall(down)).toMatchObject({ sheet: 'epic_fallen', fine: 2.5 });
      expect(fall(99)).toEqual(fall(down));
    }
    expect(thrownCel(7).index).not.toBe(felledCel(12).index);
  });
  it('turn him on painted cels, the head and the chest before the feet, while the rule has him turn', () => {
    expect(turned(open - HOLLOW_TURN - .05, open + .05)).toEqual([face, 'chief_turn_atlas 0', 'chief_turn_atlas 1', 'mob_file_shambler 22', 'mob_file_shambler 21', 'his back']);
    expect(turned(shut - HOLLOW_TELL - .05, shut + .05)).toEqual(['his back', ...round, face]);
    // Neither before nor after.
    expect(turned(0, open - HOLLOW_TURN - .01)).toEqual([face]);
    expect(turned(open + .01, shut - HOLLOW_TELL - .01)).toEqual(['his back']);
  });
  it('turn the butcher the same way by the pail, his face over his shoulder first and last', () => {
    const planted = 'mob_strike_brute 15';
    expect(turned(open - HOLLOW_TURN - .05, open + .05, false, 'noise')).toEqual(['his back', 'mob_glance_brute 0', 'mob_gait_brute 12 mirrored', 'mob_gait_brute 4', planted]);
    expect(turned(shut - HOLLOW_TELL - .05, shut + .05, false, 'noise')).toEqual([planted, 'mob_gait_brute 4 mirrored', 'mob_gait_brute 12 mirrored', 'mob_glance_brute 0', 'his back']);
  });
  it('play no turn when movement is reduced: he shows his back or his face', () => {
    expect(turned(open - HOLLOW_TURN - .05, shut + .05, true)).toEqual([face, 'his back', face]);
  });
  it('light his eyes for as long as he is seen looking, and on no other cel', () => {
    for (let time = .5; time < HOLLOW_SECONDS; time += .05) {
      const body = watcher(stragglers('track', time, 0));
      expect(body.eyes > 0, `${time}`).toBe(hollowGaze(time) < .5);
      if (body.eyes > 0) expect(name(stragglerCel(body, false))).toMatch(/^(mob_strike_shambler 15|chief_turn_atlas [01])/);
    }
  });
  it('walk into the clearing with their backs to him, then the last one looks round', () => {
    const at = (seconds: number) => stragglers('track', 0, 0, seconds);
    expect(at(1).every((body, i) => body.x < stragglers('track', 0, 0)[i]!.x && body.round === 0 && body.stride !== null)).toBe(true);
    expect(watcher(at(2.5)).round).toBeGreaterThan(0);
    expect(at(3)).toEqual(stragglers('track', 0, 0, 3));
    expect(watcher(at(3)).round).toBe(1);
    // A stand-off begun before they are there finds him looking all the same, and nobody jumps.
    expect(watcher(stragglers('track', .4, 0, 1.2)).round).toBe(1);
    for (const [i, body] of stragglers('track', 0, 0, 1.2).entries()) expect(stragglers('track', 1 / 60, 0, 1.2 + 1 / 60)[i]!.x - body.x).toBeLessThan(6);
  });
  it('come to the pail facing it, and stand with their backs to it between two blows', () => {
    const third = 1 / PAIL_STRIKES, quiet = 4.4;
    expect(hollowGaze(quiet)).toBe(0);
    expect(stragglers('noise', quiet, third * 1.85).every(body => body.round === 1)).toBe(true);
    expect(stragglers('noise', quiet, third).every(body => body.round === 0)).toBe(true);
    // The two others only turn an ear once a blow has been heard.
    expect(stragglers('noise', open + .5, 0).map(body => body.round)).toEqual([1, 0, 0]);
    expect(stragglers('noise', open + .5, third).map(body => body.round)).toEqual([1, 1, 1]);
  });
  it('never walk through one another: to the pail, for him, or back to the roots', () => {
    const clear = (bodies: readonly Body[]) => expect(leader(bodies).x - watcher(bodies).x).toBeGreaterThan(.55 * watcher(bodies).height);
    for (let time = 0; time <= HOLLOW_SECONDS; time += .1) for (let lured = 0; lured <= 1; lured += .1) clear(stragglers('noise', time, lured));
    for (const route of ['track', 'noise'] as const) for (const lured of [0, 1 / 3, 2 / 3]) {
      const start = stragglers(route, HOLLOW_SECONDS, route === 'noise' ? lured : 0);
      const near = closing(start, CORNERED_SECONDS);
      for (let s = 0; s <= CORNERED_SECONDS; s += .1) clear(closing(start, s));
      for (let s = 0; s <= 2; s += .1) clear(fallingBack(near, s));
      expect(near.every(body => body.round === 1 && body.eyes === 1)).toBe(true);
      expect(fallingBack(near, 2).every(body => body.round === 0 && body.stride === null)).toBe(true);
    }
  });
  it('lie apart once the parents have been, the nearer in front, both whole in the last picture, and the third is gone', () => {
    // The soonest the cub can be called all the way, or the pail heard a third time, in each opening.
    for (const route of ['track', 'noise'] as const) for (const [i, [from]] of HOLLOW_OPENINGS.entries()) {
      const won = route === 'track' && i === 0 ? from + CALL_SECONDS : from + .2;
      const start = { bodies: stragglers(route, won, route === 'noise' ? .7 : 0), cub: cubCrossing(1) };
      expect(takenApart(start, 0).map(({ cel }) => cel)).toEqual([undefined, undefined, undefined]);
      const lying = takenApart(start, RESCUE.close - .05);
      expect(lying.map(({ body, cel }) => [body.who, cel?.ground !== undefined])).toEqual([['shambler', true], ['brute', true]]);
      const [near, far] = lying.map(({ body }) => body) as [Body, Body];
      expect(near.y - far.y).toBeGreaterThan(.27 * near.height);
      const last = rescueShot(start, RESCUE.gone, WIDE);
      // What each covers towards the left edge of the frame, in standing heights, on its last cel.
      for (const [body, covers] of [[near, .48], [far, .58]] as const) expect(onScreen(last, { x: body.x - covers * body.height, y: body.y }).x).toBeGreaterThan(0);
      expect(lying[0]!.y).toBeGreaterThan(lying[1]!.y);
      // Off the ground only while he is thrown.
      expect(takenApart(start, RESCUE.hit + .27)[0]!.lift).toBeGreaterThan(30);
      expect(lying.every(({ lift }) => lift < 1e-6)).toBe(true);
    }
  });
});

describe('the grass between the eye and the clearing', () => {
  it('never shows where it is cut, however low the camera of the rescue goes', () => {
    const starts = [
      { bodies: stragglers('noise', 9, 1), cub: { ...DEN, scale: .72 } },
      { bodies: stragglers('track', 9, 0), cub: cubCrossing(1) },
    ];
    for (const start of starts) for (let moment = 0; moment < REUNION_AT; moment += .05) {
      expect(TUFT_ROOT + grassSlide(rescueShot(start, moment, WIDE), 1).y).toBeGreaterThanOrEqual(FRAME.h);
    }
  });
});

describe('the family before its night', () => {
  const day = (n: number, flags: GameState['flags'] = {}): GameState => ({ ...newGame(54), day: n, phase: 'day', flags });
  it('is crossed at the grocery from the day it opens to the fourth day, and nowhere else', () => {
    expect(FAMILY_FIRST_DAY).toBe(2);
    expect(FAMILY_LAST_DAY).toBe(4);
    expect([1, 2, 3, 4, 5, 6, 7].filter(n => familyAtGrocery(day(n), 'grocery'))).toEqual([2, 3, 4]);
    expect(familyAtGrocery(day(3), 'post')).toBe(false);
    expect(familyAtGrocery({ ...day(3), phase: 'night' }, 'grocery')).toBe(false);
  });
  it('is crossed once, and the meeting is kept by the save', () => {
    const seen = markEpic(day(2), 'familySeen', 2);
    expect(familyAtGrocery(seen, 'grocery')).toBe(false);
    expect(familyAtGrocery({ ...deserialize(serialize(seen))!, day: 4 }, 'grocery')).toBe(false);
  });
  it('leaves its tyre tracks on one morning, before the day of the full moon', () => {
    expect([1, 2, 3, 4, 5, 6, 7].filter(familyTyres)).toEqual([FAMILY_TYRES_NIGHT]);
    expect(FAMILY_TYRES_NIGHT).toBeGreaterThanOrEqual(FAMILY_LAST_DAY);
    expect(FAMILY_TYRES_NIGHT + 1).toBeLessThan(MOON_NIGHT);
  });
});

describe('the clothesline in wave two', () => {
  const game = newGame(54);
  it('starts on the lawn and runs across open cells to the forest', () => {
    const moonCubAt=planCubRun([]);
    expect(terrainAt(Math.floor(CLOTHESLINE.x), Math.floor(CLOTHESLINE.y))).toBe('grass');
    expect(moonCubAt(CUB_LEAVES_LINE)).toMatchObject(CLOTHESLINE);
    for (let t=CUB_LEAVES_LINE;t<=CUB_REACHES_WOOD;t+=.05) {
      const p=moonCubAt(t);
      expect(isStaticBlocked(Math.floor(p.x),Math.floor(p.y))).toBe(false);
    }
    const end=moonCubAt(CUB_REACHES_WOOD);
    expect(terrainAt(Math.floor(end.x),Math.floor(end.y))).toBe('forest');
  });
  it('skirts the armed stakes under the sheet and clears the standing driveway fence', () => {
    const spikes={x:16,y:3,type:'spikes' as const,hp:40};
    const fence={x:14,y:16,type:'fence' as const,hp:60};
    const run=planCubRun([spikes,fence]);
    let crossed=false;
    for(let age=0;age<=CUB_REACHES_WOOD;age+=.025) {
      const p=run(age), x=Math.floor(p.x), y=Math.floor(p.y);
      expect(x===spikes.x && y===spikes.y).toBe(false);
      expect(isStaticBlocked(x,y)).toBe(false);
      if(x===fence.x && y===fence.y) {expect(p.lift).toBeGreaterThan(55);crossed=true;}
    }
    expect(crossed).toBe(true);
    expect(run(CUB_REACHES_WOOD).lift).toBe(0);
    fence.hp=0;
    expect(run(18.8).lift).toBe(0);
  });
  it('allows a spike trap under the linen and reserves just the footings', () => {
    const x = Math.floor(CLOTHESLINE.x), y = Math.floor(CLOTHESLINE.y);
    expect(build(game, 'spikes', x, y).ok).toBe(true);
    const [first,last] = CLOTHESLINE_POSTS;
    expect(first.y).toBe(last.y);
    expect(first.x).toBeLessThan(CLOTHESLINE.x);
    expect(last.x).toBeGreaterThan(CLOTHESLINE.x);
    for (const post of CLOTHESLINE_POSTS) {
      expect(placementProblem(game.yard,'spikes',Math.floor(post.x),Math.floor(post.y))?.code).toBe('not_buildable');
    }
  });
  it('finds a continuous detour when adjacent traps cover a turn beside the well', () => {
    const traps=[{x:16,y:7,type:'net' as const,hp:30},{x:16,y:8,type:'spikes' as const,hp:30}];
    const run=planCubRun(traps);
    let prev=run(0);
    for(let t=0;t<CUB_REACHES_WOOD;t+=.04) {
      const p=run(t), x=Math.floor(p.x), y=Math.floor(p.y);
      expect(isStaticBlocked(x,y) || traps.some(d=>d.x===x && d.y===y)).toBe(false);
      expect(Math.hypot(p.x-prev.x,p.y-prev.y)).toBeLessThan(.2);
      expect(p.lift).toBe(0);
      prev=p;
    }
  });

  it('folds the sheet at each body in contact, including restrained walkers', () => {
    const body = {...CLOTHESLINE,alive:true,type:'shambler' as const,crawlDepth:0};
    const second = {...body,x:body.x+.35,y:body.y-.22};
    const touching = zombieClothContacts([body,second]);
    expect(touching).toHaveLength(2);
    expect(touching[0]!.x).toBeLessThan(touching[1]!.x);
    expect(touching[0]!.pressure).toBeGreaterThan(.8);
    const reverse = zombieClothContacts([body,second],1);
    expect(reverse[0]!.x).toBeGreaterThan(reverse[1]!.x);
    expect(reverse[1]!.pressure).toBe(touching[1]!.pressure);
    expect(zombieClothContacts([{...body,crawlDepth:1}])[0]!.pressure).toBeLessThan(touching[0]!.pressure);
    expect(zombieClothContacts([{...body,alive:false},{...body,x:body.x+1,y:body.y+1}])).toEqual([]);
  });
  function secondWave() {
    const sim = new NightSim(MOON_NIGHT, game.yard, game.seed);
    expect(sim.moonAge).toBeNull();
    for (let i=0;i<3000 && sim.moonAge===null;i++) sim.step(1/30);
    expect(sim.waveIndex).toBe(2);
    return sim;
  }
  it('turns all live attackers away from the barricades and towards the linen', () => {
    const sim=secondWave();
    const hp=Object.values(sim.barricades).map(b=>b.hp);
    const distance=(e:{x:number;y:number})=>Math.hypot(e.x-CLOTHESLINE.x,e.y-CLOTHESLINE.y);
    const original=sim.enemies.map(e=>({e,d:distance(e)}));
    for(let i=0;i<180;i++)sim.step(1/30);
    expect(Object.values(sim.barricades).map(b=>b.hp)).toEqual(hp);
    expect(original.filter(({e,d})=>e.alive && distance(e)<d).length).toBeGreaterThan(0);
    expect(sim.moonAge).toBeGreaterThan(5);
  });
  it.each([1,7,54,99])('brings wave two across the steps, then leaves time to follow on seed %i', seed=>{
    const sim=new NightSim(MOON_NIGHT,game.yard,seed);
    const step={x:THRESHOLDS.portail.gx,y:THRESHOLDS.portail.gy+1.25};
    for(let i=0;i<3000 && sim.moonAge===null;i++)sim.step(1/30);
    let lastContact=0, contactTicks=0;
    for(let i=0;i<CUB_REACHES_WOOD*30;i++){
      sim.step(1/30);
      if(i>17*30 && porchTraffic(sim.enemies,step)==='occupied'){lastContact=i;contactTicks++;}
    }
    expect(contactTicks).toBeGreaterThan(30);
    expect(CUB_REACHES_WOOD-lastContact/30).toBeGreaterThan(4);
    expect(sim.waveIndex).toBe(2);
    sim.settlePack('neutral');
    for(let i=0;i<1200 && sim.waveIndex===2;i++)sim.step(1/30);
    expect(sim.waveIndex).toBe(3);
  });
  it('distinguishes an approaching walker from one that has passed or is caught in a trap',()=>{
    const e={...secondWave().enemies[0]!,type:'shambler' as const,alive:true,x:2.8,y:0,fx:-1,fy:0,moveSpeed:2,
      stunnedFor:0,nettedFor:0,crawlDepth:0};
    const step={x:0,y:0};
    expect(porchTraffic([e],step)).toBe('near');
    expect(porchTraffic([{...e,fx:1}],step)).toBe('clear');
    expect(porchTraffic([{...e,x:1}],step)).toBe('occupied');
    for(const disabled of [{alive:false},{stunnedFor:1},{nettedFor:1},{type:'deer' as const}]){
      expect(porchTraffic([{...e,x:1,...disabled}],step)).toBe('clear');
    }
  });
  it('clears the pursuit without killing the Chief or his escort', () => {
    const sim=secondWave();
    sim.settlePack('allied');
    expect(sim.enemies.every(e=>!e.alive)).toBe(true);
    for(let i=0;i<3000 && !sim.enemies.some(e=>e.fileRank);i++)sim.step(1/30);
    expect(sim.waveIndex).toBe(3);
    expect(sim.enemies.some(e=>e.type==='chief' && e.alive)).toBe(true);
    expect(sim.enemies.some(e=>e.fileRank && e.alive)).toBe(true);
    expect(sim.report().bossDefeated).toBeNull();
  });
  it('resumes normal waves when left alone', () => {
    const sim=secondWave(); sim.settlePack('neutral');
    expect(sim.moonAge).toBeNull();
    expect(sim.remainingSpawns()).toBeGreaterThan(0);
    expect(sim.enemies.some(e=>e.alive)).toBe(true);
  });
  it.each(['werewolves','outside'] as const)('loads %s on night six and on older night-five saves', fate => {
    const lost = { ...game, phase: 'lost', day: MOON_NIGHT, fate } as const;
    expect(deserialize(serialize(lost))).toMatchObject({ phase:'lost', fate, yard:{houseHp:game.yard.houseHp} });
    expect(deserialize(serialize({ ...lost, day:5 }))?.fate).toBe(fate);
    expect(deserialize(serialize({ ...lost, day:4 }))?.fate).toBeNull();
  });
});

describe('the tracks at the refuge', () => {
  const game = newGame(54);
  const report = { ...new NightSim(5, game.yard, game.seed).report(), survived: true };
  const dawn: GameState = { ...game, phase: 'morning', day: 5, lastNight: report };
  it.each([
    ['cub', 1, 'woodland'], ['packExit', 1, 'clothesline'], ['packExit', 2, 'clothesline'],
  ] as const)('reads %s=%i from the old gate route as one of today’s two trails, through a reload', (flag, value, trail) => {
    const result = markEpic(dawn, flag, value);
    expect(packTrail(result)).toBe(trail);
    const day = startNextDay(result);
    expect(packTrail(deserialize(serialize(day))!)).toBe(trail);
    expect(packTrail({ ...day, phase: 'night' })).toBeUndefined();
    expect(packTrail({ ...day, day: 7 })).toBeUndefined();
  });
  it('keeps only the evidence a legacy save can establish', () => {
    expect(packTrail(dawn)).toBeUndefined();
    expect(packTrail(markEpic(dawn, 'cub'))).toBe('woodland');
    expect(packTrail({ ...dawn, lastNight: null })).toBeUndefined();
    expect(packTrail({ ...dawn, phase: 'night' })).toBeUndefined();
  });
  it('rewinds a mid-night checkpoint without keeping abandoned tracks', () => {
    const saved = markEpic({ ...game, day: 5, phase: 'night' }, 'packExit', 1);
    expect(deserialize(serialize(saved))!.flags['epic.packExit']).toBeUndefined();
  });
  it.each([[1,'woodland'],[2,'clothesline']] as const)('keeps a night-six pact %i from the report through day seven', (pact, trail) => {
    const newDawn: GameState = { ...dawn, day: MOON_NIGHT, lastNight: { ...report, night: MOON_NIGHT } };
    const settled = markEpic(markEpic(newDawn, 'moonPact', pact), 'moonResolvedNight', MOON_NIGHT);
    expect(packTrail(settled)).toBe(trail);
    const day = deserialize(serialize(startNextDay(settled)))!;
    expect(day.day).toBe(MOON_NIGHT + 1);
    expect(packTrail(day)).toBe(trail);
    expect(packTrail({ ...day, phase: 'night' })).toBeUndefined();
  });
  it('keeps both relay allies when reloading after the new moon scene', () => {
    const checkpoint: GameState = { ...game, day: MOON_NIGHT, phase: 'night', flags: {
      'epic.gardenNight': 3, 'epic.neighbor': 1, 'epic.gardenWalk': 1,
      'epic.moonResolvedNight': MOON_NIGHT, 'epic.moonPact': 1, 'epic.cub': 1,
    } };
    expect(deserialize(serialize(checkpoint))).toMatchObject({ phase: 'day', flags: checkpoint.flags });
  });
});

describe('the prowl and the run of the grown wolves', () => {
  const [listing] = Object.values(import.meta.glob<Record<string, { file: string; w: number; h: number }>>('../public/assets/manifest.json', { eager: true, import: 'default' }));
  const shipped = Object.keys(import.meta.glob('../public/assets/sprites/*.webp'));
  const both = { walk: true, run: true };
  const settleFrames = { ...WOLF_SETTLE, frames: 6 };
  it.each([WOLF_RUN, WOLF_WALK, settleFrames, { ...WOLF_LEAP, frames: 8 }, { ...CUB_MOVES, frames: 12 }])('ships the $sheet sheet laid out as the game cuts it', cycle => {
    const entry = listing?.[cycle.sheet];
    if (!entry) throw new Error(`no ${cycle.sheet} in the manifest`);
    expect(entry.file).toBe(`sprites/${cycle.sheet}.webp`);
    expect(entry.w).toBe(cycle.columns * cycle.width);
    expect(entry.h).toBe(Math.ceil(cycle.frames / cycle.columns) * cycle.height);
    expect(shipped).toContain(`../public/assets/${entry.file}`);
    expect(cycle.ground).toBeLessThan(cycle.height);
  });
  it.each([WOLF_RUN, WOLF_WALK])('times every cel of $sheet, in order, over one stride', cycle => {
    expect(cycle.starts[0]).toBe(0);
    for (let i = 1; i < cycle.frames; i++) expect(cycle.starts[i]!).toBeGreaterThan(cycle.starts[i - 1]!);
    expect(cycle.starts[cycle.frames - 1]!).toBeLessThan(1);
    expect(cycle.stride).toBeGreaterThan(0);
  });
  it('steps through every cel once per stride, in order, whichever way it is counted from', () => {
    for (const cycle of [WOLF_RUN, WOLF_WALK]) {
      const cels = Array.from({ length: 2048 }, (_, i) => wolfCel(i / 2048, cycle.starts));
      expect(new Set(cels).size).toBe(cycle.frames);
      for (let i = 1; i < cels.length; i++) expect(cels[i]! - cels[i - 1]!).toBeGreaterThanOrEqual(0);
      expect(wolfCel(1 - 1e-9, cycle.starts)).toBe(cycle.frames - 1);
    }
    expect(wolfCel(3.25)).toBe(wolfCel(.25));
    expect(wolfCel(-.25)).toBe(wolfCel(.75));
    expect(wolfCel(0)).toBe(0);
  });
  it('prowls a slow move and runs a fast one, a stride per stride of ground', () => {
    const slow = wolfStride(s => s * 100, 2, both), fast = wolfStride(s => s * 400, 2, both);
    expect(slow).toMatchObject({ gait: 'walk' });
    expect(slow.phase).toBeCloseTo(200 / WOLF_WALK.stride, 1);
    expect(fast).toMatchObject({ gait: 'run' });
    expect(fast.phase).toBeGreaterThan(800 / WOLF_RUN.stride - .2);
    expect(fast.phase).toBeLessThan(800 / WOLF_RUN.stride + .2);
    expect(wolfStride(s => s * 100, 0, both)).toEqual({ gait: 'walk', phase: 0 });
  });
  it('changes gait on an eased move without a jump in its stride, and does not flicker near the change', () => {
    // 600 own sizes in two seconds, eased: it sets off at a prowl, runs, and prowls again as it arrives.
    const ease = (s: number) => 600 * (3 * (s / 2) ** 2 - 2 * (s / 2) ** 3);
    const frames = Array.from({ length: 121 }, (_, i) => wolfStride(ease, i / 60, both));
    const gaits = frames.map(f => f.gait).join('').replace(/(walk|run)\1+/g, '$1');
    expect(gaits).toBe('walkrunwalk');
    for (let i = 1; i < frames.length; i++) expect(frames[i]!.phase - frames[i - 1]!.phase).toBeLessThan(.12);
  });
  it('keeps to the one sheet there is when the other is missing', () => {
    expect(wolfStride(s => s * 100, 1, { walk: false, run: true }).gait).toBe('run');
    expect(wolfStride(s => s * 400, 1, { walk: true, run: false }).gait).toBe('walk');
  });
  it('counts the ground a parent covers in its own size, also while it shrinks into the distance', () => {
    expect(ownGround(200, 1.02, 1.02, .5)).toBeCloseTo(100 / 1.02);
    // Moving off, each stretch of painting is worth more of its own size than the last: the rate is distance over scale.
    const at = (u: number) => ownGround(390, 1.06, .56, u), scale = (u: number) => 1.06 - .5 * u;
    for (const u of [0, .3, .7, .99]) expect((at(u + 1e-5) - at(u)) / 1e-5).toBeCloseTo(390 / scale(u), 1);
    expect(at(0)).toBeCloseTo(0);
  });
  describe('a parent setting off from a pose and settling into one', () => {
    const sheets = { walk: true, run: true, settle: true };
    // 120 own sizes in 1.1 seconds, eased, as the father crosses to his post.
    const ease = (s: number) => 120 * Math.min(1, 3 * (s / 1.1) ** 2 - 2 * (s / 1.1) ** 3);
    const at = (s: number, ends: { from?: number; to?: number }) => heldStride(ease, 1.1, s, ends, sheets);
    const window = Math.min(WOLF_SETTLE_SECONDS, 1.1 / 5);
    it('leaves the pose, prowls from its contact cel, and settles back through the stop drawings', () => {
      expect(at(0, { from: 2, to: 0 }).settle).toEqual({ pose: 2, share: 1 });
      expect(at(window * .99, { from: 2, to: 0 }).settle?.share).toBeLessThan(.02);
      expect(at(window + 1e-6, { from: 2, to: 0 })).toMatchObject({ gait: 'walk' });
      expect(at(window + 1e-6, { from: 2, to: 0 }).settle).toBeUndefined();
      expect(at(window + 1e-6, { from: 2, to: 0 }).phase).toBeLessThan(.01);
      expect(at(1.1 - window, { from: 2, to: 0 }).settle).toEqual({ pose: 0, share: 0 });
      expect(at(1.1, { from: 2, to: 0 }).settle?.pose).toBe(0);
      expect(at(1.1, { from: 2, to: 0 }).settle?.share).toBeCloseTo(1);
    });
    it('reaches the stop on the contact cel, whether it set off from a pose or came on already moving', () => {
      for (const ends of [{ from: 2, to: 0 }, { to: 1 }]) {
        const last = at(1.1 - window - 1e-4, ends);
        expect(last.gait).toBe('walk');
        const left = 1 - (last.phase % 1);
        expect(Math.min(left, 1 - left)).toBeLessThan(.02);
      }
    });
    it('keeps a steady stride between the two settles', () => {
      const frames = Array.from({ length: 67 }, (_, i) => at(i / 60, { from: 2, to: 0 })).filter(f => !f.settle);
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i]!.phase).toBeGreaterThanOrEqual(frames[i - 1]!.phase);
        expect(frames[i]!.phase - frames[i - 1]!.phase).toBeLessThan(.12);
      }
    });
    it('is a plain stride without the stop drawings', () => {
      expect(heldStride(ease, 1.1, .05, { from: 2, to: 0 }, { ...sheets, settle: false })).toEqual(wolfStride(ease, .05, sheets));
    });
  });
  it('leaps through the painted drawings in order and lands on the older crouch, then hands back', () => {
    const cels = [...Array.from({ length: 50 }, (_, i) => wolfLeapCel(i / 50)), ...Array.from({ length: 20 }, (_, i) => wolfLeapCel(1, i / 20))];
    for (let i = 1; i < cels.length; i++) expect(cels[i]!).toBeGreaterThanOrEqual(cels[i - 1]!);
    expect(new Set(cels)).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(wolfLeapCel(1, 1)).toBeUndefined();
  });
  it('hides the cub through its drawings and gets it up the same way, shivering only when flat', () => {
    const down = Array.from({ length: 21 }, (_, i) => cubCrouchCel(i / 20, false, 0));
    for (let i = 1; i < down.length; i++) expect(down[i]!).toBeGreaterThanOrEqual(down[i - 1]!);
    expect(down[0]).toBe(0);
    expect(new Set(Array.from({ length: 20 }, (_, i) => cubCrouchCel(1, true, i / 20))).size).toBe(2);
    expect(cubCrouchCel(.3, true, 1 / 7)).toBe(cubCrouchCel(.3, false, 1 / 7));
    const up = [1, .8, .5, .2].map(cubRisingCel);
    for (let i = 1; i < up.length; i++) expect(up[i]!).toBeGreaterThanOrEqual(up[i - 1]!);
  });
  it('vaults on its own drawings in the air and leaves the ground to its run', () => {
    expect(cubVaultCel(5, true)).toBeUndefined();
    const arc = Array.from({ length: 41 }, (_, i) => 400 * (i / 40) * (1 - i / 40));
    const cels = arc.map((lift, i) => cubVaultCel(lift, i < 20)).filter((c): c is number => c !== undefined);
    for (let i = 1; i < cels.length; i++) expect(cels[i]!).toBeGreaterThanOrEqual(cels[i - 1]!);
    expect(new Set(cels).size).toBe(4);
  });
  it('leaves the older cels in charge until the sheets are loaded', () => {
    expect(wolfMoves('run')).toBe(false);
    expect(wolfMoves('walk')).toBe(false);
  });
});
