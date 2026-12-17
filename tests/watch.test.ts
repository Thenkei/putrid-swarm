import { expect, it } from 'vitest';
import { newCampaign, newGame } from '../src/core/game';
import { NightSim, type SimEvent } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { prepareWatch, watchFor } from '../src/core/watch';
import type { GameState } from '../src/core/types';

const day = (day: number) => ({...newCampaign(83), day});
const night = (s: GameState) => new NightSim(s.day,s.yard,s.seed,null,null,null,null,null,28,s);
function fight(s: GameState) {
  const sim = night(s);
  const events: SimEvent[] = [];
  for(let i=0;i<60*155 && sim.outcome === 'ongoing';i++) {
    sim.step(1/60);
    events.push(...sim.drainEvents().filter(e=>e.type === 'hedge'));
  }
  return { events, report: sim.report() };
}

it('prices one installation for one evening and refuses impossible approaches',()=>{
  const s = day(2);
  expect(prepareWatch(day(1),'wire','grange')).toBeNull();
  expect(prepareWatch(s,'chimes','grange')).toBeNull();
  expect(prepareWatch({...s,hoursLeft:.2},'wire','grange')).toBeNull();
  expect(prepareWatch({...s,inventory:{...s.inventory,wire:0}},'wire','grange')).toBeNull();
  const next = prepareWatch(s,'wire','grange')!;
  expect(next.inventory.wire).toBe(s.inventory.wire-1);
  expect(next.inventory.springs).toBe(s.inventory.springs-1);
  expect(next.hoursLeft).toBe(s.hoursLeft-.25);
  expect(prepareWatch(next,'wire','portail')).toBeNull();
  expect(watchFor(next,3)).toBeNull();
  expect(watchFor(deserialize(serialize(next))!,2)).toEqual({kind:'wire',sector:'grange'});
});

it('catches only the first three matching runners, preserves the report on reload and repeats the fight',()=>{
  const s = prepareWatch(day(2),'wire','grange')!;
  const result = fight(s);
  expect(result.report.watch?.stopped).toBe(3);
  expect(result.report.watch?.sprints).toBeGreaterThan(0);
  expect(result.events).toHaveLength(2);
  expect(fight(deserialize(serialize(s))!)).toEqual(result);
  expect(deserialize(serialize({...s,lastNight:result.report}))?.lastNight?.watch).toEqual(result.report.watch);
  const invalid = {...result.report,watch:{...result.report.watch!,stopped:4}};
  expect(deserialize(serialize({...s,lastNight:invalid}))?.lastNight?.watch).toBeUndefined();
});

it('dogs pair up before flanking and chimes intercept dogs at their original hedge',()=>{
  const s = day(3);
  const base = fight(s);
  expect(base.report.watch?.packs).toBeGreaterThan(0);
  const next = prepareWatch(s,'chimes','verger')!;
  expect(next.inventory.scrap).toBe(s.inventory.scrap-1);
  expect(fight(next).report.watch?.stopped).toBe(3);
});

it('cancels a telegraphed burst on dazzle, and keeps old campaigns untouched',()=>{
  expect(fight({...newGame(83),day:2}).report.watch).toBeUndefined();
  const sim = night(day(2));
  for (let i=0;i<100*60;i++) {
    sim.step(1/60);
    const runner = sim.enemies.find(e=>e.burst?.stage === 'signal');
    if (!runner) continue;
    runner.dazzledFor = .5;
    sim.step(1/60);
    expect(runner.burst).toBeUndefined();
    return;
  }
  throw Error('missing sprint signal');
});
