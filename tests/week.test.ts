import { expect, it } from 'vitest';
import { newCampaign, newGame } from '../src/core/game';
import { answerIncident, decision, incidents, incidentIds, scheduled, today, wavedThrough, weekPlan, type Incident } from '../src/core/week';
import { planForNight } from '../src/core/data/waves';
import { serialize, deserialize } from '../src/core/save';
import { mechanicAtBench, mechanicOnRoad } from '../src/core/mechanic-hours';
import { villageBulletin } from '../src/scenes/week';
import { approachCounts, prepareWatch } from '../src/core/watch';
import { knowsPostalRoute, moves, route } from '../src/core/escape';

const setup = (id:Incident) => ({...newGame(1),day:incidents[id],flags:{['week.date.'+id]:incidents[id]}});
it('draws two or three compatible dates and does not advance the campaign RNG',()=>{
  const all = new Set<string>();
  for (let seed=1;seed<=160;seed++) {
    const s = newCampaign(seed);
    const ids = incidentIds.filter(id=>scheduled(s,id));
    expect([2,3]).toContain(ids.length);
    expect(new Set(ids.map(id=>incidents[id])).size).toBe(ids.length);
    expect(s.flags).toEqual(newCampaign(seed).flags);
    expect(deserialize(serialize(s))?.flags).toEqual(s.flags);
    expect(s.rng).toBe(newGame(seed).rng);
    ids.forEach(id=>all.add(id));
  }
  expect(all.size).toBe(8);
  expect(today(newGame(10))).toBeUndefined();
});

it('commits each answer once, rejects unaffordable actions and keeps old dates closed',()=>{
  for(const id of incidentIds) for(const answer of ['help','keep'] as const) {
    const s=setup(id);
    const next=answerIncident(s,id,answer)!;
    expect(decision(next,id)).toBe(answer);
    expect(answerIncident(next,id,answer)).toBeNull();
    expect(decision(deserialize(serialize(next))!,id)).toBe(answer);
    expect(answerIncident({...s,day:s.day+1},id,answer)).toBeNull();
    expect(answerIncident({...s,where:'garage'},id,answer)).toBeNull();
  }
  const s=setup('toll');
  expect(answerIncident({...s,inventory:{...s.inventory,wood:0}},'toll','help')).toBeNull();
  expect(answerIncident({...setup('visitor'),hoursLeft:0},'visitor','help')).toBeNull();
});

it('keeps the garage and roadblock consistent with village decisions',()=>{
  // Broken down on the bend, he is not at his bench before Hugo has given him a hand.
  expect(mechanicOnRoad(setup('tow'))).toBe(true);
  expect(mechanicAtBench(answerIncident(setup('tow'),'tow','help')!)).toBe(true);
  expect(mechanicAtBench(setup('parcel'))).toBe(true);
  const tow=answerIncident(setup('tow'),'tow','keep')!;
  expect(mechanicAtBench(tow)).toBe(false);
  expect(mechanicOnRoad(tow)).toBe(true);
  expect(mechanicAtBench({...tow,day:3})).toBe(true);
  expect(wavedThrough({...answerIncident(setup('visitor'),'visitor','help')!,day:3})).toBe(true);
  expect(wavedThrough({...answerIncident(setup('toll'),'toll','help')!,day:5})).toBe(true);
});

it('redirects only the opening group, preserves the siren, and never mutates the canonical night',()=>{
  for (const id of ['tracks','fuse','flood'] as const) {
    const s=answerIncident(setup(id),id,'help')!;
    const original=planForNight(s.day,'verger');
    const before=JSON.stringify(original);
    const altered=weekPlan(original,s.day,s);
    expect(altered.waves.slice(1)).toEqual(original.waves.slice(1));
    expect(altered.waves[0]).not.toEqual(original.waves[0]);
    expect(JSON.stringify(original)).toBe(before);
    expect(weekPlan(original,s.day,newGame(1))).toEqual(original);
  }
});

it('airs a report on the day of the decision and a reminder on the day of free passage',()=>{
  const visit=answerIncident(setup('visitor'),'visitor','help')!;
  expect(villageBulletin(visit)).toContain('Mardi');
  expect(villageBulletin({...visit,day:2})).toBe('');
  expect(villageBulletin({...visit,day:3})).toContain('Hugo');
  expect(villageBulletin({...visit,day:4})).toBe('');
  const pass=answerIncident(setup('toll'),'toll','help')!;
  expect(villageBulletin({...pass,day:5})).toContain('barrage');
  const fuse=answerIncident(setup('fuse'),'fuse','help')!;
  expect(villageBulletin(fuse)).toContain('chiens');
  expect(villageBulletin({...fuse,day:5})).toBe('');
});

it('keeps the shortcut if the driver already knows the route and takes the parcel battery',()=>{
  const parcel=setup('parcel');
  const known={...parcel,flags:{...parcel.flags,'road:mail':1}};
  for (const state of [parcel,known]) {
    const next=answerIncident(state,'parcel','keep')!;
    expect(knowsPostalRoute(next)).toBe(state===known);
    expect(moves(route(10,['goodbye','load','alone'],{...next,day:7})!).includes('postal')).toBe(state===known);
  }
});

it('counts arrivals at an already paid hedge without moving the rig or spending twice',()=>{
  for (const [id,kind,counts] of [['tracks','wire',[6,12,6]], ['flood','chimes',[13,9,9]]] as const) {
    const state=setup(id);
    const paid=prepareWatch({...state,flags:{...state.flags,'week.version':1}},kind,'grange')!;
    const states=[paid,answerIncident(paid,id,'help')!,answerIncident(paid,id,'keep')!];
    expect(states.map(s=>approachCounts(s)('grange',kind))).toEqual(counts);
    for (const next of states) {
      expect(next.flags['watch.'+state.day]).toBe(paid.flags['watch.'+state.day]);
      expect(next.inventory.wire).toBe(paid.inventory.wire);
    }
  }
});

it('a returned parcel, the depot key and the committee pass survive until the convoy',()=>{
  const state={...newGame(2),day:7,flags:Object.assign({},...(['parcel','toll','rail'] as const).map(id=>answerIncident(setup(id),id,'help')!.flags))};
  const fork=['goodbye','load','alone'];
  expect(moves(route(10,fork,state)!)).toContain('postal');
  const forest=[...fork,'postal'];
  expect(moves(route(10,forest,state)!)).toContain('siding');
  const gate=[...forest,'siding','rush'];
  expect(route(10,[...gate,'pass'],state)!.minutes-route(10,gate,state)!.minutes).toBe(4);
});
