import sharp from 'sharp';
import {describe, expect, it, vi} from 'vitest';
import manifest from '../public/assets/manifest.json';
import {newGame} from '../src/core/game';
import {build} from '../src/core/yard';
import {heroApproachShot, sampleApproach} from '../src/render/hero-approach';
import {climbDrawing, queueClimb} from '../src/render/hero-climb';
import {world} from '../src/render/projection';
import {RAIL_HEIGHT, railSink} from '../src/render/rail-load';
import atlas from '../src/render/hero-climb.json';
import {BOARDING_VIEW} from '../src/render/car-departure';

vi.mock('../src/engine/assets', async () => {
  const {default:entries} = await import('../public/assets/manifest.json');
  return {sprite:(key:keyof typeof entries) => ({...entries[key],img:key})};
});

describe('the painted fence crossing',()=>{
  it('keeps the head and both sides of the movement inside the atlas',async()=>{
    const {w,h,file}=manifest.hero_climb;
    const {info,data}=await sharp('public/assets/'+file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    expect([info.width,info.height]).toEqual([w,h]);
    for (const [view,crowns] of atlas.crowns.entries()) {
      expect(crowns).toHaveLength(16);
      for (const [cel,mark] of crowns.entries()) {
        const [hair,top,boot]=mark as [number,number,number];
        const k=atlas.w/atlas.sourceWidth;
        const left=cel%atlas.columns*atlas.w;
        const y=(view*2+Math.floor(cel/atlas.columns))*atlas.h;
        const start=y*w+left;
        expect(data[start+Math.round((top+16)*k)*w+Math.round(hair*k)]).toBeGreaterThan(145);
        const sole=start+Math.floor((boot-2)*k)*w;
        expect(data.subarray(sole,sole+atlas.w).some((a:number)=>a>100)).toBe(true);
        expect(boot*k).toBeLessThan(atlas.h-2);
      }
    }
  });

  it.each([0,2])('keeps the arm on the correct shoulder and splits only at the rail (exit %i)',visit=>{
    let game=newGame(42);
    for(let i=0;i<(visit?7:3);i++) {
      const placed=visit ? build(game,'fence',13+i,12,0) : build(game,'fence',12,13+i,1);
      if(!placed.ok)throw Error('Invalid fence');
      game=placed.value;
    }
    for(const one of [false,true]) {
      const shot=heroApproachShot(visit,one,1,game.yard.devices)!;
      const {at,duration}=shot.climbs[0]!;
      const seen=new Set<number>();
      const sample=(t:number)=>sampleApproach(shot,at+t*duration);
      const view=one ? (visit?2:1) : 0;
      for(let i=0;i<duration*60;i++) {
        const hero=sample(i/(duration*60));
        const pose=climbDrawing(hero)!;
        seen.add(pose.cel);
        expect(pose.sign).toBe(visit?-1:1);
        expect(Math.floor(pose.sy/(2*atlas.h))).toBe(view);
        expect(pose.k).toBeCloseTo(78/atlas.heights[view]!);
        expect(pose.width/atlas.w).toBeCloseTo(pose.height/atlas.h,10);
        if(pose.palm) {
          const fence=hero.climb!.fence;
          const ground=world(0,hero.position.x-fence.x-.5,hero.position.y-fence.y-.5);
          const handX=ground.x+pose.sign*(pose.dx+pose.palm[0]*pose.width/atlas.w);
          const handY=ground.y+pose.dy+pose.palm[1]*pose.height/atlas.h;
          // Both post angles, including when the intact arm bears weight
          // on the far side. Compare in world pixels as the camera moves.
          expect(handX).toBeCloseTo(view===2 ? -8 : visit ? 15 : -15,7);
          expect(handY).toBeCloseTo(-RAIL_HEIGHT+handX*(visit ? .5 : -.5)+railSink(hero.climb!.progress),7);
        }
        const [,,boot]=atlas.crowns[view]![pose.cel]!;
        const sole=pose.dy+boot!*pose.k;
        if(pose.cel>=9) {
          expect(sole).toBeGreaterThanOrEqual(-1.701);
          expect(sole).toBeLessThanOrEqual(0);
        }
        if(pose.cel>=13 || pose.cel===0)expect(sole).toBeCloseTo(0,6);
      }
      expect(seen.size).toBe(16);
      expect(climbDrawing(sample(.16))!.cel).toBe(3);
      expect(climbDrawing(sample(.16))!.palm).toBeDefined();
      expect(climbDrawing(sample(.89))!.tilt).toBeGreaterThan(0);
      expect(climbDrawing(sample(.82))!.cel).toBe(13);
      for (const t of [.28,.35,.40,.48]) {
        const hero=sample(t);
        const layers:{depth:number;draw():void}[]=[];
        const drawImage=vi.fn();
        const transform={a:(hero.left?-1:1)*2.78,d:2.78,e:134.22,f:65.75};
        const rect=vi.fn();
        const ctx={save(){},restore(){},translate(){},scale(){},clip(){},rect,beginPath(){},drawImage,
          getTransform:()=>transform} as unknown as CanvasRenderingContext2D;
        const {x,y}=hero.climb!.fence;
        const rail=x+y+1.3;
        queueClimb(layers,ctx,climbDrawing(hero)!,hero,{x:0,y:0},BOARDING_VIEW,rail);
        expect(layers).toHaveLength(2);
        const [back,front]=layers.sort((a,b)=>a.depth-b.depth);
        expect(back!.depth).toBeLessThan(rail);
        expect(front!.depth).toBeGreaterThan(rail);
        back!.draw();
        front!.draw();
        expect(drawImage).toHaveBeenCalledTimes(2);
        expect(drawImage.mock.calls[0]).toEqual(drawImage.mock.calls[1]);
        const [x0,y0,w,h]=rect.mock.calls.at(-1)!;
        for(const v of [x0*transform.a+transform.e,(x0+w)*transform.a+transform.e,
          y0*transform.d+transform.f,(y0+h)*transform.d+transform.f]) {
          expect(v).toBeCloseTo(Math.round(v),8);
        }
      }
    }
  });
});
