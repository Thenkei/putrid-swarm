import { expect, it } from 'vitest';
import { newCampaign, newGame } from '../src/core/game';
import { NightSim, type SimEvent } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { prepareWatch, removeWatch, watchFor } from '../src/core/watch';
import { SECTOR_IDS, type GameState } from '../src/core/types';
import { isBuildable } from '../src/core/map';
import { watchPoint } from '../src/render/watch';

const day = (day: number) => ({...newCampaign(83), day});
const night = (s: GameState) => new NightSim(s.day,s.yard,s.seed,null,null,null,null,null,28,s);
function fight(s: GameState) {
  const sim = night(s);
  const events: SimEvent[] = [];
  const left = new Set<number>();
  for(let i=0;i<60*155 && sim.outcome === 'ongoing';i++) {
    sim.step(1/60);
    const rig = sim.installedRig;
    if (rig) left.add(rig.left);
    events.push(...sim.drainEvents().filter(e=>e.type === 'hedge'));
  }
  return { events, left: [...left], report: sim.report() };
}

it('leaves every buildable tile free at all four hedges',()=>{
  for (const sector of SECTOR_IDS) {
    const {x,y,inward} = watchPoint(sector);
    for (const d of [-1,0,1]) {
      expect(isBuildable(Math.floor(x+d*inward.y),Math.floor(y-d*inward.x))).toBe(false);
    }
  }
});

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

it.each(['wire','chimes'] as const)('returns time and parts for %s exactly once and only before dark at home',kind=>{
  const before = day(3);
  const built = prepareWatch(before,kind,'grange')!;
  const loaded = deserialize(serialize(built))!;
  const undone = removeWatch(loaded)!;
  expect(undone).toEqual(deserialize(serialize(before)));
  expect(removeWatch(undone)).toBeNull();
  expect(removeWatch({...loaded,where:'road'})).toBeNull();
  expect(removeWatch({...loaded,phase:'night'})).toBeNull();
  expect(removeWatch({...loaded,day:4})).toBeNull();
  expect(prepareWatch(undone,'chimes','verger')).not.toBeNull();
});

it('catches only the first three matching runners, preserves the report on reload and repeats the fight',()=>{
  const s = prepareWatch(day(2),'wire','grange')!;
  expect(night(s).installedRig).toEqual({kind:'wire',sector:'grange',left:3});
  const result = fight(s);
  expect(result.left).toEqual([3,2,1,0]);
  expect(result.report.watch?.stopped).toBe(3);
  expect(result.report.watch?.sprints).toBeGreaterThan(0);
  expect(result.events.filter(e=>e.type==='hedge' && e.cue==='sprint')).toHaveLength(1);
  expect(result.events.filter(e=>e.type==='hedge' && e.cue==='wire')).toEqual([2,1,0].map(left=>({
    type:'hedge', cue:'wire', sector:'grange', left,
  })));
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
