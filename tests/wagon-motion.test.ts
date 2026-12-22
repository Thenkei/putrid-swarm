import { afterEach, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/game';
import { build } from '../src/core/yard';
import { wagonPlan } from '../src/core/driveway';
import { carDepartureShot, departingCar, drawDepartingCar } from '../src/render/car-departure';
import { roadsideTrees } from '../src/render/country-road';
import { wagonJolt } from '../src/render/wagon-motion';
import { beamDust, beamLight } from '../src/render/wagon-wake';
import { WAGON } from '../src/render/registration';
import sweep from '../src/render/wagon-turn.json';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => motion.reduced }));
vi.mock('../src/render/shadows', () => ({ contactShadow() {} }));
vi.mock('../src/engine/assets', async () => {
  const {default:entries} = await import('../public/assets/manifest.json');
  return { sprite: (key:keyof typeof entries) => ({...entries[key], img:key}) };
});

afterEach(() => {
  motion.reduced = false;
  vi.unstubAllGlobals();
});

it.each([false,true])('compresses the boarding body only after the trailing boot lifts (one arm: %s)', one => {
  const shot = carDepartureShot(one)!;
  const seat = shot.board.keys[5]!;
  const board = (t: number) => {
    const car = departingCar(shot, t, 0);
    if (car.kind !== 'boarding') throw Error('Expected the door painting');
    return car;
  };
  expect(board(seat).dip).toBe(0);
  expect(board(seat+.075).dip).toBeGreaterThan(2);
  expect(board(seat+.22).dip).toBeLessThan(1);
  expect(board(shot.ignitionAt-.001).dip).toBe(0);
  // The uncompressed tyres must use the parked plate before the spring
  // translation. The moving door and full drawings share that translation.
  vi.stubGlobal('Path2D', class {});
  const events: (string | number)[] = [];
  const ctx = {
    save(){}, restore(){}, transform(){}, scale(){}, clip(){},
    translate: (_x: number,y: number) => events.push(y),
    drawImage: (key: string) => events.push(key),
  } as unknown as CanvasRenderingContext2D;
  for (const t of [seat+.015, seat+.09, seat+.188]) {
    events.length=0;
    const car = board(t);
    drawDepartingCar(ctx, car, {x:0,y:0}, WAGON.h);
    expect(events[0]).toBe(WAGON.front);
    expect(events[1]).toBeCloseTo(car.dip!*1.5);
    expect(events.at(-1)).toBe(car.inbetween === undefined ? 'wagon_board' : 'wagon_board_ink');
  }
  motion.reduced = true;
  expect(board(seat+.075).dip).toBe(0);
});

it('reacts once on the collision clock, with the luggage and straps following the chassis', () => {
  const placed = build(newGame(94), 'log', 17, 11);
  if (!placed.ok) throw Error('Missing test obstacle');
  const {route,impacts} = wagonPlan(placed.value);
  const hit = impacts[0]!;
  const contacts = new Map([[hit.before.id, hit]]);
  const sample = (age: number,load=0) => wagonJolt(route, hit.at+age, contacts, load);
  const rest = {heave:0,pitch:0,boards:0,leather:0};
  expect(sample(-.02)).toEqual(rest);
  expect(sample(0)).toEqual(rest);
  expect(sample(.025).heave).toBeGreaterThan(0);
  expect(sample(.025).boards).toBe(0);
  expect(sample(.06).boards).toBeLessThan(0);
  expect(sample(.06).leather).toBe(0);
  expect(sample(.12).leather).toBeLessThan(0);
  expect(sample(.12,1)).not.toEqual(sample(.12));
  expect(sample(1)).toEqual(rest);
  const push = new Map([[hit.before.id,{...hit,after:{...hit.after,broken:false}}]]);
  expect(wagonJolt(route,hit.at+.06,push,0).heave).toBeLessThan(sample(.06).heave);
  const shot = carDepartureShot(false,route)!;
  const t = shot.rollAt+hit.at+.06;
  const normal = departingCar(shot,t,0);
  const struck = departingCar(shot,t,0,null,contacts);
  if (normal.kind!=='driving' || struck.kind!=='driving') throw Error('Expected a moving wagon');
  expect(struck.position).toEqual(normal.position);
  expect(struck.distance).toBe(normal.distance);
  expect(struck.shake-normal.shake).toBeCloseTo(sample(.06).heave);
  expect(departingCar(shot,t,0,null,contacts)).toEqual(struck);
  motion.reduced = true;
  expect(departingCar(shot,t,0,null,contacts)).toEqual(normal);
});

it('keeps the gust on the same roadside crowns as the camera travels past', () => {
  const trees = (offset: number,time: number) => roadsideTrees(offset, 47, 650, 400, time);
  const first = trees(0, 3).filter(s => s.x>0 && s.x<1280);
  const moved = trees(110, 3).filter(s => s.x>-110 && s.x<1170);
  expect(first.length).toBeGreaterThan(5);
  for(const [index,tree] of first.entries()){
    const next = moved[index]!;
    expect(next.key).toBe(tree.key);
    expect(next.x).toBeCloseTo(tree.x-110);
    expect(next.y).toBeCloseTo(tree.y+110*sweep.slope);
    expect(next.bend).toBe(tree.bend);
  }
  expect(trees(0,3)).not.toEqual(trees(0,4));
  motion.reduced = true;
  expect(trees(0,3).every(tree=>tree.bend===0)).toBe(true);
});

it('only lights grains inside the headlight pools and holds still on reduced motion', () => {
  expect(beamLight(.42,2.2)).toBe(1);
  expect(beamLight(-.42,2.2)).toBe(1);
  for (const [u,v] of [[.42,-3],[0,7],[2.5,2.2]] as const) expect(beamLight(u,v)).toBe(0);
  const arc = vi.fn();
  const ctx = {save(){},restore(){},beginPath(){},fill(){},arc,globalAlpha:1} as unknown as CanvasRenderingContext2D;
  beamDust(ctx,15.2,12.7,-.6,2,1);
  expect(arc).toHaveBeenCalled();
  arc.mockClear();
  beamDust(ctx,15.2,12.7,-.6,2,0);
  motion.reduced=true;
  beamDust(ctx,15.2,12.7,-.6,2,1);
  expect(arc).not.toHaveBeenCalled();
});
