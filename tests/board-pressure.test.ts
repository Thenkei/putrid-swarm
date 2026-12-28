import { afterEach, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/game';
import { NIGHT_STEP, NightSim } from '../src/core/night';
import { DefenseMotion, deviceArt, drawDefense } from '../src/render/defenses';

const mode = vi.hoisted(() => ({ reduced:false }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => mode.reduced }));
vi.mock('../src/engine/assets', async () => {
  const {default:entries} = await import('../public/assets/manifest.json');
  return {sprite:(key:keyof typeof entries) => ({...entries[key],img:{key}})};
});
afterEach(() => {
  mode.reduced = false;
  vi.unstubAllGlobals();
});

function crowd(atFence=false) {
  const yard = newGame(42).yard;
  const fence = yard.devices.find(d=>d.type==='fence')!;
  const group = {type:'shambler',sector:'portail',count:2,every:0,delay:0} as const;
  const sim = new NightSim({waves:[{groups:[group]}],breath:4,hold:30,dawn:60},{...yard,devices:[fence]},42);
  for(let i=0; i<900 && sim.enemies.length<2; i++) sim.step(NIGHT_STEP);
  expect(sim.enemies.length).toBe(2);
  const motion = new DefenseMotion();
  motion.update(sim);
  const target = atFence ? fence.id : 'portail' as const;
  for(const enemy of sim.enemies) {
    enemy.fx=1; enemy.fy=0;
    enemy.action='attack';
    enemy.gripTarget=target;
    enemy.actionSeconds=.48;
  }
  const sample = (frames=1) => {
    sim.time += frames*NIGHT_STEP;
    motion.update(sim);
    return motion.at(target)!;
  };
  return {sim,motion,target,sample,first:sim.enemies[0]!,second:sim.enemies[1]!};
}

it('holds the door under two shoulders and springs back as each grip is interrupted',()=>{
  const {sim,motion,sample,first,second} = crowd();
  const hp = sim.barricades.portail.hp;
  const peak = sample(10);
  expect(peak.pullX).toBe(0);
  expect(peak.pullY).toBeGreaterThan(1.3);
  expect(peak.pullY).toBeLessThanOrEqual(1.68);
  const shed = peak.pressure!.fleckAt;
  expect(shed).toBe(sim.time);
  expect(sample(60).pressure!.fleckAt).toBe(shed);
  first.stunnedFor = .3;
  expect(sample().pullY).toBeGreaterThan(1.3);
  second.nettedFor = 1;
  const recoil = Array.from({length:35},()=>sample().pullY);
  expect(recoil[0]).toBeGreaterThan(.8);
  expect(Math.min(...recoil)).toBeLessThan(-.06);
  expect(recoil.at(-1)).toBeCloseTo(0,4);
  expect(motion.at('grange')!.pullY).toBe(0);
  expect(sim.barricades.portail.hp).toBe(hp);
  expect(peak.strikes).toBe(0);
});

it('carries staggered hand pressure between tugs and never replays it on a paused update',()=>{
  const {sample,first,second} = crowd();
  const tension: number[] = [];
  for (let i=0;i<80;i++) {
    first.actionSeconds = i*NIGHT_STEP;
    second.actionSeconds = first.actionSeconds+.46;
    const value = sample().pullY;
    if(i>10) tension.push(value);
    expect(sample(0).pullY).toBe(value);
  }
  expect(Math.min(...tension)).toBeGreaterThan(.12);
  expect(Math.max(...tension)).toBeGreaterThan(1);
});

it('lets the last grip spring free at the same rate across render intervals',()=>{
  const release = (step:number) => {
    const {sample,first,second} = crowd();
    sample(10);
    first.gripTarget = second.gripTarget = null;
    let value = 0;
    for (let i=0; i<18; i+=step) value = sample(step).pullY;
    return value;
  };
  expect(release(1)).toBeCloseTo(release(6),6);
});

it('combines pushes in yard coordinates, cancelling opposite sides of the same palisade',()=>{
  const {sample,second} = crowd(true);
  second.fx = -1;
  const opposed = sample(9);
  expect(opposed.pullX).toBeCloseTo(0,5);
  expect(opposed.pressure!.fleckAt).toBe(-Infinity);
  second.fx = 1;
  expect(sample(8).pullX).toBeGreaterThan(1.3);
  second.hitFlash = 1;
  expect(sample().pullX).toBeGreaterThan(1.3);
  expect(sample(30).pullX).toBeCloseTo(1,2);
});

it('anchors the bearing nail in both views and emits one brief spray only while motion is enabled',()=>{
  const {sim,motion,target,sample} = crowd(true);
  sample(8);
  const transform=vi.fn(), rotate=vi.fn();
  const ctx={
    save(){},restore(){},translate(){},scale(){},rotate,transform,
    drawImage(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},
  } as unknown as CanvasRenderingContext2D;
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>ctx})});
  const paint=(rot:0|1)=>{
    transform.mockClear(); rotate.mockClear();
    const previous=(pose: Parameters<typeof deviceArt>[2])=>deviceArt('fence',0,pose,rot);
    drawDefense(ctx,0,0,1,{id:target,art:previous('resting'),kind:'fence',rot,previous,motion,hpRatio:1,time:sim.time});
  };
  paint(0);
  const front=transform.mock.lastCall!;
  expect(front[2]*155+front[4]).toBeCloseTo(0);
  expect(front[3]*155+front[5]).toBeCloseTo(155);
  expect(rotate).toHaveBeenCalledTimes(3);
  paint(1);
  const rear=transform.mock.lastCall!;
  expect(rear[0]*36+rear[4]).toBeCloseTo(36);
  expect(rear[1]*36+rear[5]).toBeCloseTo(0);
  expect(rotate).toHaveBeenCalledTimes(3);
  mode.reduced=true;
  paint(0);
  expect(rotate).not.toHaveBeenCalled();
  expect(transform).toHaveBeenCalledTimes(2);
  mode.reduced=false;
  sample(24);
  paint(0);
  expect(rotate).not.toHaveBeenCalled();
});
