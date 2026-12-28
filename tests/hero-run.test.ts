import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { footfalls, strideAt, stridePlan, type ApproachingHero } from '../src/render/hero-approach';
import { drawHeroRun, RUN_STRIDE } from '../src/render/hero-run';
import type { View } from '../src/render/projection';
import { contactShadow } from '../src/render/shadows';

const motion = vi.hoisted(() => ({ reduced:false }));
vi.mock('../src/render/lighting', () => ({calmMotion:()=>motion.reduced}));
vi.mock('../src/render/shadows', () => ({contactShadow:vi.fn()}));
vi.mock('../src/engine/assets', () => ({sprite:(key:string) => key==='hero_run' ? { w:2688, h:3584, img:key } : undefined}));

describe('Hugo running between the wagon and the wood', () => {
  it('keeps his footfalls on a single beat through the bends and ends on his halt', () => {
    const route = [{x:7.5,y:19.1},{x:10.5,y:16.8},{x:10.5,y:14.7},{x:11.69,y:12.96}];
    const plan = stridePlan(route,{strideCells:RUN_STRIDE,halts:false});
    const beat = RUN_STRIDE/2;
    const contacts = footfalls(plan,0,plan.length);
    expect(contacts.length).toBeGreaterThan(4);
    contacts.forEach((_,i) => expect(strideAt(plan,(i+.5)*beat).phase).toBeCloseTo((i+1)/2));
    const halt = stridePlan(route,{strideCells:RUN_STRIDE});
    expect(strideAt(halt,halt.length,1).halt).toBe(7);
  });

  it('registers both arm variants on the same boots with two flight poses per stride', async () => {
    const entry = manifest.hero_run;
    const { data, info } = await sharp('public/assets/'+entry.file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    const cell=224;
    expect([entry.w,entry.h]).toEqual([12*cell,16*cell]);
    expect([info.width,info.height]).toEqual([entry.w,entry.h]);
    function bottom(row:number, cel:number) {
      for(let y=cell-1;y>=0;y--){
        const start=(row*cell+y)*entry.w+cel*cell;
        if(data.subarray(start,start+cell).some((alpha:number)=>alpha>128)) return y;
      }
      return -1;
    }
    for(let row=0;row<16;row+=2) for(let cel=0;cel<12;cel++){
      const y=bottom(row,cel);
      expect(y).toBeGreaterThan(155);
      expect(y).toBeLessThan(cell-2);
      expect(bottom(row+1,cel)).toEqual(y);
    }
    // In profile the airborne boots clear the resting ground line at y=197.
    for(const row of [12,14]) for(const cel of [5,11]) expect(bottom(row,cel)).toBeLessThan(191);
  });

  it('holds a planted cel with no scuff when motion is reduced, then yields to the shared halt', () => {
    const drawImage=vi.fn(), ellipse=vi.fn();
    const ctx={drawImage,ellipse,save(){},restore(){},translate(){},scale(){},beginPath(){},fill(){}} as unknown as CanvasRenderingContext2D;
    const view={zoom:1} as View;
    const hero={shot:{oneArmed:true},position:{x:10,y:15},lift:0,run:true} as ApproachingHero;
    motion.reduced=true;
    for(const phase of [.05,.4,.7]){
      const stride={way:'profile_left' as const, phase};
      expect(drawHeroRun(ctx,{...hero,stride},hero.position,view)).toBe(true);
      expect(drawImage.mock.lastCall?.slice(1,5)).toEqual([224,15*224,224,224]);
    }
    expect(ellipse).not.toHaveBeenCalled();
    expect(contactShadow).not.toHaveBeenCalled();
    motion.reduced=false;
    const stride={way:'profile_left' as const,phase:.5};
    expect(drawHeroRun(ctx,{...hero,stride},hero.position,view)).toBe(true);
    expect(drawImage.mock.lastCall?.[1]).toBe(6*224);
    expect(ellipse).toHaveBeenCalled();
    expect(contactShadow).toHaveBeenCalledTimes(1);
    drawHeroRun(ctx,{...hero,stride:{...stride,phase:11/12}},hero.position,view);
    expect(contactShadow).toHaveBeenCalledTimes(1);
    expect(drawHeroRun(ctx,{...hero,stride:{...stride,halt:2}},hero.position,view)).toBe(false);
  });
});
