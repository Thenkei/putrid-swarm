import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { heroApproachShot, sampleApproach, strideAt, stridePlan, wayFor, type ApproachingHero } from '../src/render/hero-approach';
import { drawHeroStep } from '../src/render/hero-pose';
import { world } from '../src/render/projection';
import { HeroWatch } from '../src/render/hero-watch';
import type { Enemy } from '../src/core/night';
import anchors from '../src/render/hero-anchors.json';
import between from '../src/render/hero-between.json';
import walk from '../src/render/hero-walk.json';

const options=vi.hoisted(()=>({reduced:false, extra:true, between:true}));
vi.mock('../src/render/lighting',()=>({calmMotion:()=>options.reduced}));
vi.mock('../src/render/shadows',()=>({contactShadow:vi.fn()}));
vi.mock('../src/engine/assets',async()=>{
  const {default:entries}=await import('../public/assets/manifest.json');
  return {sprite:(key:keyof typeof entries)=>{
    if((key==='hero_pivots' && !options.extra) || (key==='hero_between' && !options.between))return undefined;
    return {...entries[key],img:key};
  }};
});

type Sample = [key:keyof typeof manifest,...coords:number[]];
const ctx = (output:Sample[]) => ({
  drawImage:(...args:Sample)=>output.push(args),
  save(){},restore(){},rotate(){},translate(){},
}) as unknown as CanvasRenderingContext2D;

const compass=[
  [1,0,'right'],[0,1,'left'],[1,1,'down'],[0,-1,'up'],[-1,0,'up_left'],
  [1,-1,'profile_right'],[-1,1,'profile_left'],[-1,-1,'away'],
] as const;

describe('painted pivots and planted boots',()=>{
  it('pins the stance pivot to a heel strike even when sampled between frames',()=>{
    for (const injured of [false,true]) {
      const shot=heroApproachShot(0,injured,1)!;
      const cue=shot.cues.find(c=>c.position && sampleApproach(shot,c.at).stride?.way==='down')!;
      function support(t:number) {
        const hero=sampleApproach(shot,t);
        const translate=vi.fn();
        const brush=ctx([]);
        brush.translate=translate;
        drawHeroStep(brush,hero,hero.stride!);
        const [u,v]=translate.mock.calls[0]!;
        const p=world(0,hero.position.x,hero.position.y);
        return {x:p.x+u,y:p.y+v};
      }
      const planted=support(cue.at);
      for (const elapsed of [.016,.008,.021]) {
        const p=support(cue.at+elapsed);
        expect(p.x).toBeCloseTo(planted.x,6);
        expect(p.y).toBeCloseTo(planted.y,6);
      }
    }
  });

  it('tracks a visible walker, holds through a near-tie and releases after a brief absence',()=>{
    const watch=new HeroWatch();
    const lens={rot:0,x:0,y:0,w:240,h:200,cx:10,cy:10,zoom:1} as const;
    const foot={x:10,y:10};
    const walker=(id:number,x:number,y:number)=>({id,x,y,alive:true,type:'shambler',stunnedFor:0,nettedFor:0,crawlDepth:0}) as Enemy;
    const right=walker(1,12,10),left=walker(2,10,11.8);
    const ignored=[{...left,stunnedFor:1},walker(3,13,7)];
    expect(watch.sample(0,foot,lens,ignored)).toEqual({watch:null,alert:0});
    expect(watch.sample(.1,foot,lens,[right]).watch).toBe('right');
    expect(watch.sample(.2,foot,lens,[left,right]).watch).toBe('right');
    expect(watch.sample(.3,foot,lens,[right,{...left,y:11}])).toEqual({watch:'left',alert:1});
    expect(watch.sample(.4,foot,lens,[]).watch).toBe('left');
    expect(watch.sample(.6,foot,lens,[]).watch).toBeNull();
  });

  it('picks all eight bearings in the isometric projection',()=>{
    for(const [x,y,way] of compass)expect(wayFor(x,y)).toBe(way);
  });

  it('looks into the bend before turning the shoulders and shows the intermediate view',()=>{
    const plan=stridePlan([{x:0,y:0},{x:4,y:4},{x:7,y:4}]);
    const poses=Array.from({length:220},(_,i)=>strideAt(plan,plan.length*i/220).pivot);
    const look=poses.findIndex(p=>p?.gaze==='inside_right');
    const body=poses.findIndex(p=>p?.body==='inside_right');
    expect(look).toBeGreaterThan(0);
    expect(body).toBeGreaterThan(look);
    expect(poses[look]?.body).toBe('down');
    expect(poses.at(-1)).toBeUndefined();
  });

  it('clears the last palisade and settles on the correct foot for boarding',()=>{
    for(const start of [0,1,2]){
      const shot=heroApproachShot(start,false,1)!;
      let gap=Infinity;
      for(let t=shot.intro;t<shot.duration;t+=1/120){
        const {x,y}=sampleApproach(shot,t).position;
        gap=Math.min(gap,Math.hypot(Math.max(0,x-15,14-x),Math.max(0,y-17,16-y)));
      }
      expect(gap).toBeGreaterThan(.13);
      expect(sampleApproach(shot,shot.duration).stride).toMatchObject({halt:7,row:1});
    }
  });

  it('keeps every crop in bounds and never borrows a sleeve from the other variant',()=>{
    let draws=0;
    for(const oneArmed of [false,true])for(const extra of [true,false]){
      options.extra=extra;
      const shot=heroApproachShot(0,oneArmed,1)!;
      const samples: Sample[]=[];
      const brush=ctx(samples);
      for(const [,,way] of compass)for(let i=0;i<32;i++){
        const hero={shot,lift:0,alert:1,clock:1} as ApproachingHero;
        drawHeroStep(brush,hero,{way,phase:i/32});
        drawHeroStep(brush,hero,{way,phase:i/32,halt:i%8,row:i<16?0:1});
      }
      for(const visit of [0,1,2]){
        const departure=heroApproachShot(visit,oneArmed,1)!;
        for(let t=0;t<departure.duration;t+=1/60){
          const hero=sampleApproach(departure,t);
          if(hero.stride)drawHeroStep(brush,hero,hero.stride);
        }
      }
      for(const [key,x,y,w,h,...dest] of samples) {
        const art=manifest[key];
        const indices=[x!,y!,w!,h!,...dest];
        if(indices.some(n=>!Number.isFinite(n)) || x!<0 || y!<0 || w!<=0 || h!<=0 ||
            x!+w!>art.w || y!+h!>art.h)throw Error('Invalid crop '+key+' '+indices.join(','));
        const arm=Math.floor(y!/(key==='hero_between'?h!:art.h/10))%2;
        if(arm!==Number(oneArmed))throw Error('Incorrect sleeve '+key+' '+y);
        draws++;
      }
    }
    options.extra=true;
    expect(draws).toBeGreaterThan(10000);
  });

  it('registers head, ankle and ground on the actual alpha of both pivot rows',async()=>{
    const {w,h,file}=manifest.hero_pivots;
    const {data,info}=await sharp('public/assets/'+file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    expect([info.width,info.height]).toEqual([w,h]);
    for(const [r,row] of anchors.pivot.entries())for(const [i,mark] of row.entries()){
      const [x,y,u,v]=mark as [number,number,number,number];
      const origin=r*h/10*w+i*w/row.length;
      expect(data[origin+(y+17)*w+x]).toBeGreaterThan(128);
      expect(v-y).toBeGreaterThan(230);
      expect(v).toBeLessThan(278);
      const bottom=data.subarray(origin+v*w,origin+v*w+w/row.length);
      expect(bottom.some((a:number)=>a>100)).toBe(true);
      expect(u).toBeGreaterThan(15);
      expect(u).toBeLessThan(208);
    }
  });

  it('keeps the original contacts and exposes every extra painting in both sleeves',()=>{
    for(const oneArmed of [false,true]) {
      const shot=heroApproachShot(0,oneArmed,1)!;
      const hero={shot,wholePose:true,lift:0} as ApproachingHero;
      const added=new Set<number>();
      for(const facing of ['down','right','profile_right','inside_right'] as const) {
        const samples:Sample[]=[];
        const brush=ctx(samples);
        const pivot=facing==='inside_right'||facing==='profile_right';
        for(let i=0;i<64;i++){
          const stride={phase:i/64,way:'right',pivot:{body:facing,gaze:facing,lean:0}} as const;
          drawHeroStep(brush,hero,stride);
          const sample=samples.at(-1)!;
          const [key,x,y,w,h]=sample;
          if(key==='hero_between'){
            expect((y!/h!)%2).toBe(Number(oneArmed));
            added.add(Math.floor(y!/(2*h!))*between.columns+x!/w!);
          }
          if(i%32===0) {
            options.between=false;
            const original:Sample[]=[];
            drawHeroStep(ctx(original),hero,stride);
            options.between=true;
            expect(sample).toEqual(original[0]);
          }
        }
        expect(samples).toHaveLength(64);
        const unique=new Set(samples.map(s=>s.slice(0,3).join()));
        expect(unique.size).toBe(pivot?10:21);
      }
      expect(added.size).toBe(between.slots.length);
    }
  });

  it('falls back to the original passing pose if the extra sheet is missing or motion is reduced',()=>{
    const hero={shot:heroApproachShot(0,false,1)!,wholePose:true,lift:0} as ApproachingHero;
    const samples:Sample[]=[];
    const brush=ctx(samples), stride={way:'down',phase:5/16} as const;
    options.between=false;
    drawHeroStep(brush,hero,stride);
    options.between=true;
    options.reduced=true;
    drawHeroStep(brush,hero,stride);
    options.reduced=false;
    expect(samples.map(s=>s.slice(0,2))).toEqual([['hero_walk',5*288],['hero_walk',4*288]]);
  });

  it('locates the hair and sole of each intermediate drawing on its own alpha',async()=>{
    const {w,h,file}=manifest.hero_between;
    const {cellWidth,cellHeight}=walk;
    const {data,info}=await sharp('public/assets/'+file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    expect([info.width,info.height]).toEqual([w,h]);
    for(const [slot,variants] of between.slots.entries()) {
      for(const [arm,marks] of variants.entries()){
        const [hair,top,,ground]=marks as [number,number,number,number];
        const row=2*Math.floor(slot/between.columns)+arm;
        const start=row*cellHeight*w+(slot%between.columns)*cellWidth;
        expect(data[start+(top+14)*w+hair]).toBeGreaterThan(128);
        expect(ground-top).toBeGreaterThan(289);
        expect(ground-top).toBeLessThan(313);
        const sole=start+ground*w;
        expect(data.subarray(sole,sole+cellWidth).some((a:number)=>a>100)).toBe(true);
      }
    }
  });

  it('holds a single pose without looking round or breathing in reduced motion',()=>{
    options.reduced=true;
    const shot=heroApproachShot(0,true,1)!;
    for(const [,,way] of compass){
      const samples:Sample[]=[];
      for(let i=0;i<10;i++){
        const hero={shot,clock:i,alert:1} as ApproachingHero;
        drawHeroStep(ctx(samples),hero,{way,phase:i*.1,pivot:{body:'inside_right',gaze:'down',lean:1}});
      }
      expect(samples).toHaveLength(10);
      expect(samples.every(s=>JSON.stringify(s)===JSON.stringify(samples[0]))).toBe(true);
    }
    options.reduced=false;
  });
});
