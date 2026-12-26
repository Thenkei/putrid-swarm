import { expect, it, vi } from 'vitest';
import { distanceAtPhase, drawApproachingHero, heroApproachShot, roundBend, sampleApproach } from '../src/render/hero-approach';
import { BOARDING_VIEW } from '../src/render/car-departure';
import { world } from '../src/render/projection';
import WALK from '../src/render/hero-walk.json';

vi.mock('../src/engine/assets', async () => {
  const {default:entries} = await import('../public/assets/manifest.json');
  return {sprite:(key:keyof typeof entries) => ({...entries[key],img:key})};
});
vi.mock('../src/render/house', () => ({clipAtSill() {}, doorSwing:()=>1, houseDamageStage:()=>0}));
vi.mock('../src/render/shadows', () => ({contactShadow() {}}));
vi.mock('../src/render/lighting', () => ({calmMotion:()=>false}));

it.each([0, 1, 2])('paces the walk and brakes on the last contacts (exit %i)', visit => {
  for (const injured of [false, true]) {
    const shot = heroApproachShot(visit, injured, 1)!;
    const steps = shot.cues.filter(cue => cue.position);
    const gaps = steps.slice(1).map((cue, i) => cue.at - steps[i]!.at);
    // Keep even the foreshortened walk under four steps per second and
    // let the last boot come down without freezing halfway through a step.
    expect(Math.min(...gaps)).toBeGreaterThan(.25);
    expect(Math.max(...gaps)).toBeLessThan(.55);
    expect(gaps.at(-1)).toBeGreaterThan(gaps.at(-2)!);
    expect(gaps.at(-2)).toBeGreaterThan(gaps.at(-3)!);
    for (const [i, turn] of shot.plan.turns.entries()) {
      const at = distanceAtPhase(shot.plan, turn.phase);
      expect(at).toBeCloseTo(shot.plan.legs[i + 1]!.start);
      const h = 1e-5;
      const a = roundBend(shot.plan, at - h), b = roundBend(shot.plan, at), c = roundBend(shot.plan, at + h);
      // Momentum stays continuous through a pivot, even at the porch.
      for (const axis of ['x', 'y'] as const) {
        expect((c[axis] - b[axis]) / h).toBeCloseTo((b[axis] - a[axis]) / h, 3);
      }
    }
  }
});

it.each([0,1,2])('matches the front stride and footstep cues to the path (exit %i)', visit => {
  for (const injured of [false,true]) {
    const shot=heroApproachShot(visit,injured,1)!;
    const {plan}=shot;
    const leg=plan.legs.find(leg=>leg.way==='down')!;
    const size=world(0,leg.to.x-leg.from.x,leg.to.y-leg.from.y);
    const step=Math.hypot(size.x,size.y)/(2*leg.length*leg.rate*plan.scale);
    const painted=Math.hypot(...WALK.down.step)*78/WALK.down.height;
    expect(step).toBeGreaterThan(painted*.9);
    expect(step).toBeLessThan(painted*1.25);
    for(const cue of shot.cues.filter(c=>c.position).slice(0,-1)) {
      const {position,stride}=sampleApproach(shot,cue.at);
      expect(position).toEqual(cue.position);
      const phase=stride!.phase;
      expect(phase*2).toBeCloseTo(Math.round(phase*2),7);
      const path=roundBend(plan,distanceAtPhase(plan,phase));
      expect(position.x).toBeCloseTo(path.x,10);
      expect(position.y).toBeCloseTo(path.y,10);
    }
  }
});

it.each([0,1,2])('uses a single, uniformly scaled painting from sill to halt (exit %i)', visit => {
  for (const injured of [false,true]) {
    const shot=heroApproachShot(visit,injured,1)!;
    const drawImage=vi.fn(), scale=vi.fn(), rotate=vi.fn();
    const ctx={save(){},restore(){},translate(){},scale,rotate,drawImage} as unknown as CanvasRenderingContext2D;
    const seen=new Set<string>();
    for(let i=0;i<=Math.ceil(shot.duration*60);i++) {
      const hero=sampleApproach(shot,Math.min(i/60,shot.duration));
      if(!hero.stride || hero.emergence===0)continue;
      drawImage.mockClear();
      scale.mockClear();
      drawApproachingHero(ctx,hero,{x:0,y:0},BOARDING_VIEW);
      expect(scale.mock.calls).toEqual([[BOARDING_VIEW.zoom,BOARDING_VIEW.zoom]]);
      expect(drawImage).toHaveBeenCalledTimes(1);
      const [art,x,y,w,h,,,dw,dh]=drawImage.mock.lastCall!;
      seen.add(art);
      expect([w,h]).toEqual(art==='hero_pivots'?[224,288]:[288,352]);
      expect(x%w).toBe(0);
      expect(y%h).toBe(0);
      expect(dw/w).toBeCloseTo(dh/h,10);
    }
    expect(seen).toEqual(new Set(['hero_walk','hero_between','hero_pivots','hero_halt']));
    expect(rotate.mock.calls.some(([angle])=>Math.abs(angle)>.01)).toBe(true);
    expect(rotate.mock.calls.every(([angle])=>Math.abs(angle)<.1)).toBe(true);
    expect(rotate.mock.lastCall![0]).toBeCloseTo(0);
    expect(drawImage.mock.lastCall!.slice(0,2)).toEqual(['hero_halt',7*288]);
  }
});
