import { expect, it } from 'vitest';
import { newCampaign } from '../src/core/game';
import { ENTRIES, SPAWN_CELLS } from '../src/core/map';
import { NightSim } from '../src/core/night';
import { SECTOR_IDS } from '../src/core/types';
import { holdSeconds, prepareWatch } from '../src/core/watch';
import { catchPose } from '../src/render/hedge-catch';
import { cameraView, project, unproject } from '../src/render/projection';
import { hedgeView, springMotion } from '../src/render/watch';

it.each(SECTOR_IDS)('frames the whole hedge and keeps the door under the cursor at %s', sector => {
  const box = {x:12,y:54,w:884,h:497};
  const standard = cameraView(sector,box,1.22);
  const view = hedgeView(standard,sector);
  for (const cell of [...SPAWN_CELLS[sector], ENTRIES[sector]]) {
    const x = cell.x+.5, y = cell.y+.5;
    const point = project(view,x,y);
    expect(point.y).toBeCloseTo(project(standard,x,y).y);
    expect(Math.min(point.x - box.x, box.x + box.w - point.x)).toBeGreaterThan(70);
    expect(point.y - box.y).toBeGreaterThan(90);
    expect(box.y + box.h - point.y).toBeGreaterThan(10);
    const ground = unproject(view,point.x,point.y);
    expect(ground.gx).toBeCloseTo(x);
    expect(ground.gy).toBeCloseTo(y);
  }
});

it.each(['portail','grange'] as const)('separates simultaneous catches along the %s hedge without crossing it',sector=>{
  const state = prepareWatch({...newCampaign(83),day:2},'wire',sector)!;
  const sim = new NightSim(2,state.yard,state.seed,null,null,null,null,null,28,state);
  for (let n=0;n<60*125 && sim.installedRig?.left===3;n++) sim.step(1/60);
  const a = sim.enemies.find(enemy=>enemy.hedgeCatch)!;
  const b = {...a,id:9001};
  const normal = sector==='portail' ? 'y' : 'x';
  const tangent = sector==='portail' ? 'x' : 'y';
  const edge = a[normal];
  const cell = Math.floor(a[tangent]);
  sim.enemies.splice(0,sim.enemies.length,a,b);
  for(let i=0;i<20;i++) sim.step(1/60);
  for(const enemy of [a,b]) {
    expect(enemy[normal]).toBe(edge);
    expect(Math.floor(enemy[tangent])).toBe(cell);
  }
  expect(b[tangent]-a[tangent]).toBeGreaterThan(.8);
  expect(a.stunnedFor).toBe(b.stunnedFor);
});

it('settles the cable after a strike, dropping it only after the last charge',()=>{
  expect(springMotion(.05,false).tug).toBeGreaterThan(.5);
  expect(springMotion(.1,false).drop).toBe(0);
  expect(springMotion(.1,true).drop).toBeGreaterThan(0);
  expect(springMotion(.9,false)).toEqual({tug:0,ring:0,drop:0});
  expect(springMotion(Infinity,true)).toEqual({tug:0,ring:0,drop:1});
});

it('the runner stumbles forwards and the hound recoils, with distinct steady poses under reduced motion',()=>{
  expect(catchPose('wire',.2,false).forward).toBeGreaterThan(0);
  expect(catchPose('chimes',.2,false).forward).toBeLessThan(0);
  for (const kind of ['wire','chimes'] as const) {
    const cels=new Set<number>();
    for(let i=0;i<holdSeconds*60;i++) {
      const age = i/60;
      const pose = catchPose(kind,age,false);
      cels.add(pose.cel);
      expect(pose.cel).toBeGreaterThanOrEqual(0);
      expect(pose.cel).toBeLessThan(14);
      expect(catchPose(kind,age,true)).toEqual(catchPose(kind,0,true));
    }
    expect(cels.size).toBeGreaterThan(8);
    const rest = catchPose(kind,holdSeconds,false);
    expect(rest.cel).toBe(1);
    expect(Math.hypot(rest.lean,rest.forward)).toBe(0);
  }
});

it.each(['wire','chimes'] as const)('expires the %s reaction independently of any longer stun', kind=>{
  const day = kind === 'wire' ? 2 : 3;
  const state = prepareWatch({...newCampaign(83),day},kind,'grange')!;
  const sim = new NightSim(day,state.yard,state.seed,null,null,null,null,null,28,state);
  for (let n=0;n<60*125 && sim.installedRig?.left===3;n++) sim.step(1/60);
  const e=sim.enemies.find(enemy=>enemy.hedgeCatch)!;
  expect(e.hedgeCatch).toEqual({kind,sector:'grange',at:sim.time});
  expect(e.stunnedFor).toBeCloseTo(holdSeconds-1/60);
  expect(e.burst).toBeUndefined();
  e.stunnedFor+=1;
  for(let i=0;i<holdSeconds*60+1;i++) sim.step(1/60);
  expect(e.hedgeCatch).toBeUndefined();
  expect(e.stunnedFor).toBeGreaterThan(.9);
});
