import { describe, expect, it } from 'vitest';
import { cameraPriority, otherCameraSignal, trapSignal } from '../src/core/camera-priority';
import { doorPressure } from '../src/core/door-pressure';
import { newGame } from '../src/core/game';
import { NIGHT_STEP, NightSim } from '../src/core/night';
import { ENTRIES, sectorOf } from '../src/core/map';
import { SECTOR_IDS, type EnemyTypeId, type SectorId } from '../src/core/types';

const yard = newGame(11).yard;
const log = yard.devices.find(d => d.type === 'log')!;
const barrier = (id: number, x: number, y: number) => ({...log, type: 'barrier' as const, id, x, y, hp:220});
const step = (sim: NightSim, frames: number) => {
  for (let i = 0; i < frames; i++) sim.step(NIGHT_STEP);
};
function setup(types: EnemyTypeId[], hp: number, devices = [log], ally = false, sector: SectorId = 'portail') {
  const groups = types.map(type => ({sector,type,count:1,every:0,delay:0}));
  const sim = new NightSim({waves:[{groups}],breath:4,hold:30,dawn:60},{...yard,devices},11,null,null,
    ally ? {sector,factor:.5,turnsAtWave:null,loss:0} : null);
  for (let i = 0; i < 1800 && sim.enemies.length < types.length; i++) sim.step(NIGHT_STEP);
  expect(sim.enemies.length).toBe(types.length);
  sim.barricades[sector].hp = hp;
  for (const e of sim.enemies) {
    if (e.type === 'mower') continue;
    const entry = ENTRIES[sector];
    Object.assign(e,{x:entry.x+.5,y:entry.y+.5,target:sector,cooldown:0,stunnedFor:0,nettedFor:0});
  }
  step(sim,1);
  return sim;
}

describe('time on the boards', () => {
  it('counts down only the current grips and matches the real breach', () => {
    const sim=setup(['shambler','brute'],28,[]);
    const time=sim.time;
    const pressure=doorPressure(sim,'portail')!;
    expect(pressure.attackers).toHaveLength(2);
    expect(pressure.seconds).toBeCloseTo(28 / 9.5 - NIGHT_STEP);
    expect(sim.report().breaches).toBe(0);
    for(let i=0;i<200 && sim.barricades.portail.hp>0;i++)step(sim,1);
    expect(sim.report().breaches).toBe(1);
    expect(Math.abs(sim.time-time-pressure.seconds)).toBeLessThan(NIGHT_STEP+.001);
    expect(doorPressure(sim,'portail')).toBeNull();
  });

  it('gives the alarm on a lethal blow above 25%, and cancels as soon as the log interrupts it', () => {
    const sim=setup(['mechanic'],48);
    const pressure=doorPressure(sim,'portail')!;
    expect(pressure.seconds).toBe(1.5);
    expect(trapSignal(sim,'portail',new Set(),pressure)).toBeNull();
    step(sim,46);
    expect(trapSignal(sim,'portail',new Set(),pressure)?.device.id).toBe(log.id);
    expect(sim.trigger(log.id).ok).toBe(true);
    expect(doorPressure(sim,'portail')).toBeNull();
    step(sim,100);
    expect(sim.barricades.portail.hp).toBe(48);
  });

  it('combines blows with bites, but does not count a blow that would arrive after the breach', () => {
    const sim=setup(['boar','shambler'],31,[]);
    const pressure=doorPressure(sim,'portail')!;
    expect(pressure.attackers).toHaveLength(2);
    expect(pressure.seconds).toBeCloseTo(2-NIGHT_STEP);
    sim.barricades.portail.hp=1;
    const early=doorPressure(sim,'portail')!;
    expect(early.seconds).toBeCloseTo(.4);
    expect(early.attackers.map(e=>e.type)).toEqual(['shambler']);
    step(sim,27);
    expect(sim.barricades.portail.hp).toBe(0);
  });

  it('uses the same resistance as the blow for an ally and a lamp, and never for an inside blow', () => {
    const sim=setup(['mechanic'],25,[],true);
    expect(doorPressure(sim,'portail')?.seconds).toBe(1.5);
    sim.lampDoor='portail';
    expect(doorPressure(sim,'portail')).toBeNull();
    step(sim,93);
    expect(sim.barricades.portail.hp).toBeCloseTo(25-sim.doorDamage('portail',50));
    sim.crookedBar('portail',25);
    expect(sim.barricades.portail.hp).toBe(0);
  });

  it('ignores a swing at a fence, a camera outage, a restraining net and a harmless knock', () => {
    const sim=setup(['boar'],18,[]);
    const e=sim.enemies[0]!;
    expect(doorPressure(sim,'portail')).not.toBeNull();
    sim.cameraLost='portail';
    expect(doorPressure(sim,'portail')).toBeNull();
    sim.cameraLost=null;
    e.nettedFor=1;
    expect(doorPressure(sim,'portail')).toBeNull();
    e.nettedFor=0;
    e.y+=2;
    expect(doorPressure(sim,'portail')).toBeNull();
    const mail=setup(['mail'],16,[]);
    expect(doorPressure(mail,'portail')).toBeNull();
  });

  it('calls for the horn for a single last bite, except under the Chief or without power', () => {
    const horn={...log,type:'horn' as const,x:9,y:17};
    const sim=setup(['shambler'],6,[horn]);
    const pressure=doorPressure(sim,'portail')!;
    const cue=()=>trapSignal(sim,'portail',new Set(),pressure);
    expect(cue()?.device.id).toBe(horn.id);
    sim.enemies[0]!.shielded=true;
    expect(cue()).toBeNull();
    sim.enemies[0]!.shielded=false;
    sim.energy=0;
    expect(cue()).toBeNull();
    sim.energy=100;
    expect(sim.trigger(horn.id).ok).toBe(true);
    step(sim,1);
    expect(doorPressure(sim,'portail')).toBeNull();
    step(sim,170);
    expect(sim.report().traps[horn.id]!.contacts).toBe(1);
    expect(sim.barricades.portail.hp).toBeGreaterThan(5);
  });

  it.each([
    ['portail',8,12], ['grange',12,13], ['arriere',13,9], ['verger',8,8],
  ] as const)('can save %s from a neighbouring camera without firing on the switch', (door,x,y) => {
    const horn={...log,type:'horn' as const,id:60,x,y};
    const controls=sectorOf(x,y);
    expect(controls).not.toBe(door);
    const sim=setup(['shambler'],6,[horn],false,door);
    const pressure=doorPressure(sim,door)!;
    expect(trapSignal(sim,door,new Set(),pressure)).toBeNull();
    const response=()=>otherCameraSignal(sim,door,pressure,door,new Set());
    expect(response()).toMatchObject({sector:controls,slot:0,device:{id:60},opportunity:{now:true,targets:1}});
    expect(otherCameraSignal(sim,door,pressure,controls,new Set([60]))).toBeNull();
    sim.cameraLost=controls;
    expect(response()).toBeNull();
    sim.cameraLost=door;
    expect(sim.opportunity(60).now).toBe(false);
    expect(response()).toBeNull();
    sim.cameraLost=null;
    sim.energy=17;
    expect(response()).toBeNull();
    sim.energy=100;
    const cue=response()!;
    sim.act({kind:'look',sector:cue.sector});
    expect(sim.report().triggers).toBe(0);
    sim.act({kind:'key',slot:cue.slot});
    step(sim,180);
    expect(sim.barricades[door].hp).toBeGreaterThan(5);
    expect(sim.report().traps[60]).toMatchObject({fired:1,contacts:1});
    expect(sim.energy).toBe(82);
  });

  it('keeps counting down when the horn is enclosed, even after a manual blast', () => {
    const horn={...log,type:'horn' as const,id:60,x:6,y:10};
    const walls=[[5,10],[7,10],[6,9],[6,11]].map(([x,y],i)=>({
      ...log,id:70+i,x:x!,y:y!,type:'fence' as const,
    }));
    const sim=setup(['shambler'],6,[horn,...walls]);
    const pressure=doorPressure(sim,'portail')!;
    expect(sim.opportunity(60)).toEqual({targets:0,now:false});
    expect(otherCameraSignal(sim,'portail',pressure,'grange',new Set())).toBeNull();
    expect(sim.trigger(60).ok).toBe(true);
    step(sim,30);
    expect(sim.enemies[0]!.lureDevice).toBeNull();
    expect(doorPressure(sim,'portail')!.seconds).toBeCloseTo(pressure.seconds-.5);
    step(sim,125);
    expect(sim.report().traps[60]?.contacts).toBe(0);
    expect(sim.barricades.portail.hp).toBe(0);
  });

  it('does not advertise a different group or a lamp as the answer to an armed hoist', () => {
    const other={...log,id:2,y:19};
    const lamp={...log,id:3,type:'floodlight' as const,x:11};
    const sim=setup(['mechanic','shambler','shambler'],48,[other,lamp,log]);
    for (const e of sim.enemies) if (e.type==='shambler') Object.assign(e,{x:10.5,y:19.5,stunnedFor:3});
    step(sim,47);
    const pressure=doorPressure(sim,'portail')!;
    expect(sim.opportunity(2).now).toBe(true);
    expect(sim.opportunity(3).now).toBe(true);
    expect(trapSignal(sim,'portail',new Set(),pressure)?.device.id).toBe(log.id);
    expect(trapSignal(sim,'portail',new Set([log.id]),pressure)).toBeNull();
  });
});

describe('the lane under the mower', () => {
  it.each(SECTOR_IDS)('warns for the committed run at %s, then clears on impact', sector => {
    const sim=setup(['mower'],44,[],false,sector);
    for(let i=0;i<620 && !doorPressure(sim,sector);i++)step(sim,1);
    const pressure=doorPressure(sim,sector)!;
    expect(pressure.seconds).toBeGreaterThan(2.8);
    const time=sim.time;
    for(let i=0;i<200&&sim.barricades[sector].hp>0;i++)step(sim,1);
    expect(sim.barricades[sector].hp).toBe(0);
    expect(Math.abs(sim.time-time-pressure.seconds)).toBeLessThan(.1);
    expect(doorPressure(sim,sector)).toBeNull();
  });

  it('only offers a barrier still ahead of the mower and checks the real interruption', () => {
    const sim=setup(['mower'],43,[barrier(1,10,19),barrier(2,10,15),barrier(3,9,15)]);
    for(let i=0;i<620 && !doorPressure(sim,'portail');i++)step(sim,1);
    expect(trapSignal(sim,'portail',new Set(),doorPressure(sim,'portail'))?.device.id).toBe(1);
    for(let i=0;i<180 && sim.device(1)!.state!=='broken';i++)step(sim,1);
    const pressure=doorPressure(sim,'portail')!;
    expect(sim.device(1)!.state).toBe('broken');
    expect(sim.opportunity(3).now).toBe(false);
    expect(trapSignal(sim,'portail',new Set(),pressure)?.device.id).toBe(2);
    sim.trigger(2);
    expect(doorPressure(sim,'portail')).toBeNull();
    step(sim,120);
    expect(sim.barricades.portail.hp).toBe(43);
    expect(sim.enemies[0]!.boss?.phase).toBe('jam');
  });
});

it('prioritises a real entry, then the earliest breach over a distant crowd or a fragile but unthreatened door', () => {
  const camera=(sector:SectorId,breakIn:number|null,count:number,atDoor=1,breached=false)=>({
    sector,breakIn,dark:false,cue:false,doorRatio:breached?0:.3,
    threat:{count,atDoor,breached,boss:null,bossAtDoor:false},
  });
  const hoist=camera('grange',.65,1);
  const crowd=camera('portail',1.8,14,2);
  const open=camera('arriere',null,8,0,true);
  expect(cameraPriority([crowd,hoist,open],'portail')).toEqual({sector:'grange',reason:'critical'});
  expect(cameraPriority([open,hoist,crowd],'grange')?.sector).toBe('grange');
  expect(cameraPriority([{...hoist,dark:true},crowd],'grange')?.sector).toBe('portail');
  expect(cameraPriority([crowd,hoist,camera('verger',null,1,1,true)],'portail')?.sector).toBe('verger');
});
