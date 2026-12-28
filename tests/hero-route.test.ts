import { describe, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/game';
import { idx, isBuildable } from '../src/core/map';
import type { DeviceInstance, Facing } from '../src/core/types';
import { build } from '../src/core/yard';
import { heroApproachShot, roundBend, stridePlan } from '../src/render/hero-approach';
import { heroRoute } from '../src/render/hero-route';

vi.mock('../src/engine/assets', () => ({ sprite: () => ({}) }));

const game = newGame(42);
const original = [0,1,2].map(visit => {
  const { walk } = heroApproachShot(visit,false,1)!;
  return [walk[0]!.from, ...walk.map(leg=>leg.to)];
});

function install(cells: [number,number][], facing: Facing = 0) {
  let state = game;
  for (const [x,y] of cells) {
    const result = build(state,'fence',x,y,facing);
    if (!result.ok) throw Error(JSON.stringify(result.error));
    state = result.value;
  }
  return state.yard.devices;
}

function checkWalk(visit: number, devices: readonly DeviceInstance[]) {
  const route = original[visit]!;
  const { points, crossings } = heroRoute(route,devices);
  expect(points[0]).toEqual(route[0]);
  expect(points.at(-1)).toEqual(route.at(-1));
  const fences = new Set(devices.filter(d=>d.type==='fence' && !d.broken).map(d=>idx(d.x,d.y)));
  const plan = { ...stridePlan(points), crossings: new Map(crossings.map(c=>[c.leg,c.fence])) };
  for (const [i,leg] of plan.legs.entries()) {
    const over = plan.crossings.get(i);
    if (over) {
      expect(leg.from.x===leg.to.x || leg.from.y===leg.to.y).toBe(true);
      expect((leg.from.x+leg.to.x)/2).toBe(over.x+.5);
      expect((leg.from.y+leg.to.y)/2).toBe(over.y+.5);
      expect(leg.length).toBe(2);
      continue;
    }
    // Sample the rendered curve, including its inside corners.
    for (let j=0; j<100; j++) {
      const {x,y} = roundBend(plan,leg.start+leg.length*j/100);
      if (fences.has(idx(Math.floor(x),Math.floor(y)))) throw Error('Crossed a fence at '+[x,y]);
    }
  }
  return crossings;
}

describe('Hugo finding his way to the wagon',()=>{
  it('keeps the original art registrations for the starter yard, wrecks and flat traps',()=>{
    const devices = install([[13,14]]).map(d=>d.y===14 && d.x===13 ? {...d,broken:true,hp:0} : d);
    for(const route of original) {
      expect(heroRoute(route,game.yard.devices).points).toBe(route);
      expect(heroRoute(route,devices).points).toBe(route);
    }
  });

  it('uses nearby gaps and can change the side of the car he approaches from',()=>{
    for(const visit of [0,1]) {
      expect(checkWalk(visit,install([[13,14]]))).toHaveLength(0);
      const extended = install([[15,16]]);
      expect(checkWalk(visit,extended)).toHaveLength(0);
      expect(heroRoute(original[visit]!,extended).points.at(-2)!.y).toBeLessThan(14);
    }
    expect(checkWalk(2,install([[15,9]]))).toHaveLength(0);
  });

  it('routes around any single post on the walk, including both sides of the bumper',()=>{
    for(let x=10;x<=18;x++) for(let y=9;y<=16;y++) {
      if (!isBuildable(x,y) || game.yard.devices.some(d=>d.x===x && d.y===y)) continue;
      // The barn sill can switch exits. The door mark itself lies inside a
      // buildable tile and can only be approached on one side of the wood.
      if ((x===14 && y===9) || (x===17 && y===14)) continue;
      const devices = install([[x,y]]);
      for (const visit of [0,1,2]) expect(checkWalk(visit,devices)).toHaveLength(0);
    }
  });

  it('picks one perpendicular crossing on long built walls and uses a reopened gap',()=>{
    const across = install([[12,13],[12,14],[12,15]],1);
    const open = across.map(d=>d.x===12 && d.y===14 ? {...d,broken:true,hp:0} : d);
    for(const visit of [0,1]) {
      expect(checkWalk(visit,across).map(c=>c.fence)).toMatchObject([{x:12,y:14}]);
      expect(checkWalk(visit,open)).toHaveLength(0);
    }
    const barn = install(Array.from({length:7},(_,i)=>[13+i,12]));
    expect(checkWalk(2,barn).map(c=>c.fence)).toMatchObject([{x:17,y:12}]);
  });

  it('keeps the fixed door mark on the near side of a post and omits impossible walks',()=>{
    const door = install([[17,14]]);
    const closed = install([[17,12],[17,13],[17,15],[17,16],[18,14],[19,14]]);
    for(const route of original) {
      const { points } = heroRoute(route,door);
      expect(points.at(-2)!.y).toBeLessThan(14.5);
      expect(points.at(-1)).toEqual(route.at(-1));
      expect(heroRoute(route,closed)).toEqual({points:[],crossings:[]});
    }
  });
});
