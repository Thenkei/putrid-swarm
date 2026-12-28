import { describe, expect, it, vi } from 'vitest';
import { PARKED } from '../src/core/car-path';
import { DOOR_OUTWARD, THRESHOLDS } from '../src/house-layout';
import { actCel, approachView, footfalls, heroApproachShot, leadAfter, sampleApproach, SETTLE, strideAt, stridePlan, TIN_KEYS, walkPhase, wayFor, windowCelAt, fallCelAt } from '../src/render/hero-approach';
import ACTS from '../src/render/hero-acts.json';
import { CAT_BONNET_AT, CAT_LANDS_AT, CAT_SETTLES_AT, catWakeTime, sampleYardCat } from '../src/render/yard-cat';
import { groundTerrainAt } from '../src/render/terrainfield';
import { project } from '../src/render/projection';
import { BOARDING_VIEW, departureView, boardCel, carDepartureShot, carManeuver, departingCar, wagonDust } from '../src/render/car-departure';
import WALK from '../src/render/hero-walk.json';

// The route uses the registered feet, timing and scene geometry without drawing the atlas.
vi.mock('../src/engine/assets', () => ({ sprite: () => ({}) }));

it.each(['reverse', 'carefulReverse', 'forward'] as const)('frames the whole wagon from boarding to road (%s)', route => {
  const shot = carDepartureShot(false, route)!;
  expect(departureView(shot, 0)).toEqual(BOARDING_VIEW);
  expect(departureView(shot, shot.latchAt)).toEqual(BOARDING_VIEW);
  expect(departureView(shot, shot.ignitionAt).zoom).toBeGreaterThan(BOARDING_VIEW.zoom);
  // Switching from the closed door to rolling wheels must not reframe the shot.
  const before = departureView(shot, shot.ignitionAt - .0001);
  const after = departureView(shot, shot.ignitionAt);
  for (const key of ['zoom', 'cx', 'cy'] as const) expect(after[key]).toBeCloseTo(before[key], 3);
  const duration = shot.duration - shot.rollAt;
  for (let i = 0; i <= 80; i++) {
    const t = duration * i / 80;
    const { position } = carManeuver(t, route);
    const view = departureView(shot, shot.rollAt + t);
    const foot = project(view, position.x, position.y);
    // Allow room for the sweep of the nose, the rack and the near tyre.
    expect(foot.x).toBeGreaterThan(100 * view.zoom);
    expect(foot.x).toBeLessThan(view.w - 100 * view.zoom);
    expect(foot.y).toBeGreaterThan(90 * view.zoom);
    expect(foot.y).toBeLessThan(view.h - 50 * view.zoom);
  }
});

it.each(['reverse', 'carefulReverse', 'forward'] as const)('leaves gravel at actual tyre contacts and clears the reverse light on the %s exit', route => {
  const shot = carDepartureShot(true, route, true)!;
  expect(wagonDust(route, 0)).toEqual([]);
  expect(departingCar(shot, shot.rollAt, 1)).toMatchObject({ reverseLamp: route === 'forward' ? 0 : 1, headlights: 1 });
  expect(departingCar(shot, shot.forwardAt + .01, 0)).toMatchObject({ reverseLamp: 0, headlights: 0 });
  const duration = shot.duration - shot.rollAt;
  const sides = new Set<number>();
  const phases = new Set<string>();
  for (let t = 0; t < duration; t += .1) {
    for (const puff of wagonDust(route, t)) {
      const at = t - puff.age;
      const { position, yaw } = carManeuver(at, route);
      const x = puff.x - position.x, y = puff.y - position.y;
      const side = x * Math.cos(yaw) + y * Math.sin(yaw);
      expect(Math.abs(side)).toBeCloseTo(.57);
      expect(y * Math.cos(yaw) - x * Math.sin(yaw)).toBeCloseTo(-.95);
      sides.add(Math.sign(side));
      phases.add(at < shot.reverseEnd ? 'reverse' : 'forward');
      expect(at < shot.reverseEnd || at >= shot.forwardAt - shot.rollAt).toBe(true);
    }
  }
  expect(sides.size).toBe(2);
  expect(phases.size).toBe(route === 'forward' ? 1 : 2);
  expect(wagonDust(route, duration + 1)).toEqual([]);
});

describe('the walk from the house to the wagon', () => {
  it.each([0, 1, 2])('keeps the approach and the parked wagon in frame until boarding (visit %s)', visit => {
    for (const injured of [false, true]) {
      const shot = heroApproachShot(visit, injured, 1)!;
      for (let i = 0; i <= 40; i++) {
        const time = shot.duration * i / 40;
        const view = approachView(shot, time, BOARDING_VIEW);
        const hero = sampleApproach(shot, time);
        const feet = project(view, hero.position.x, hero.position.y);
        const wagon = project(view, PARKED.x, PARKED.y);
        expect(feet.x).toBeGreaterThan(45 * view.zoom);
        expect(feet.x).toBeLessThan(view.w - 45 * view.zoom);
        expect(feet.y - (hero.lift + 78) * view.zoom).toBeGreaterThan(0);
        expect(feet.y).toBeLessThan(view.h);
        expect(wagon.y + 30 * view.zoom).toBeLessThan(view.h);
      }
      const last = approachView(shot, shot.duration, BOARDING_VIEW);
      expect(last.cx).toBeCloseTo(BOARDING_VIEW.cx);
      expect(last.cy).toBeCloseTo(BOARDING_VIEW.cy);
      expect(last.zoom).toBeCloseTo(BOARDING_VIEW.zoom);
    }
  });

  it.each([false, true])('clears the sill before either door closes (one arm = %s)', oneArmed => {
    for (const [visit, sector] of [[0, 'portail'], [2, 'grange']] as const) {
      const shot = heroApproachShot(visit, oneArmed, 1)!;
      expect(shot.start).toBe(sector);
      const sill = THRESHOLDS[sector];
      const [nx, ny] = DOOR_OUTWARD[sector];
      const beyondSill = (at: number) => {
        const { position } = sampleApproach(shot, at);
        return (position.x - sill.gx) * nx + (position.y - sill.gy) * ny;
      };
      expect(sampleApproach(shot, 0)).toMatchObject({ opening: 0, emergence: 0 });
      expect(beyondSill(.4)).toBeLessThan(0);
      expect(sampleApproach(shot, .65).opening).toBe(1);
      expect(beyondSill(shot.intro)).toBeGreaterThan(1);
      expect(sampleApproach(shot, shot.intro).position).toEqual(shot.walk[0]!.from);
      expect(sampleApproach(shot, shot.intro - 0.0001).position.x).toBeCloseTo(shot.walk[0]!.from.x);
      expect(sampleApproach(shot, shot.intro - 0.0001).position.y).toBeCloseTo(shot.walk[0]!.from.y);
      expect(sampleApproach(shot, shot.intro + .6).opening).toBe(0);
      const atCar = sampleApproach(shot, shot.duration);
      expect(atCar.position.x).toBeCloseTo(shot.walk.at(-1)!.to.x);
      expect(atCar.position.y).toBeCloseTo(shot.walk.at(-1)!.to.y);
      // Stopped by the car: only the trailing boot still moves, coming down beside the other.
      const stopped = sampleApproach(shot, shot.duration - .12);
      expect(stopped.position).toEqual(atCar.position);
      expect(stopped.stride!.halt!).toBeLessThan(atCar.stride!.halt!);
      expect(atCar.stride!.halt).toBe(7);
    }
  });

  it('uses the upstairs escape only while its facade can support the climb', () => {
    expect(heroApproachShot(1, false, 1)!.start).toBe('window');
    expect(heroApproachShot(1, false, .5)!.start).toBe('portail');
    expect(heroApproachShot(1, true, .1)!.start).toBe('grange');
  });

  it.each([false, true])('climbs down on the painted cels, in order, and sounds the landing on contact (one arm = %s)', oneArmed => {
    // The descent used to switch three grip cels and stretch his legs along a fall; now every painted cel plays
    // once, in order, from his head out of the window to the walk's own cel he sets off on.
    const shot = heroApproachShot(1, oneArmed, 1)!;
    expect(shot.window).toBeDefined();
    let previous = 0;
    for (let frame = 0; frame < Math.ceil(shot.intro * 60); frame++) {
      const cel = sampleApproach(shot, frame / 60).windowCel!;
      expect(cel - previous).toBeGreaterThanOrEqual(0);
      expect(cel - previous).toBeLessThanOrEqual(1);
      previous = cel;
    }
    expect(previous).toBe(ACTS.window.cels - 2);
    const hand = shot.cues.find(cue => cue.sound === 'hand')!.at;
    expect(ACTS.window.at[windowCelAt(hand / shot.intro)]).toBeCloseTo(.41);
    const contact = shot.cues.find(cue => cue.sound === 'step_shed' && !cue.position)!.at;
    expect(ACTS.window.at[sampleApproach(shot, contact).windowCel!]).toBeCloseTo(.89);
    expect(sampleApproach(shot, contact).lift).toBeLessThan(1);
    // Up on the porch roof he is too high for a shadow on the ground.
    expect(sampleApproach(shot, hand).lift).toBeGreaterThan(22);
    // The last painted cel is the walk's: the passing pose of the walk toward the camera, where it takes over.
    expect(ACTS.window.at.at(-1)).toBe(1);
    expect(sampleApproach(shot, shot.intro).stride).toMatchObject({ way: 'down', phase: .25 });
  });

  it('falls when seized on the steps from the halt he stands on, one painted cel after another, and lies there', () => {
    // The grab used to tip his standing cel over like a plank; now the painted fall starts on the halt itself.
    expect(fallCelAt(0)).toBe(0);
    let previous = 0;
    for (let seconds = 0; seconds <= 2.3; seconds += 1 / 60) {
      const cel = fallCelAt(seconds);
      expect(cel - previous).toBeGreaterThanOrEqual(0);
      expect(cel - previous).toBeLessThanOrEqual(1);
      previous = cel;
    }
    expect(ACTS.fall.at[fallCelAt(.58)]).toBe(.58);
    expect(previous).toBe(ACTS.fall.cels - 1);
  });

  it.each([0, 1, 2])('wakes the cat on an approaching boot and registers every outdoor step to its surface (exit %s)', visit => {
    for (const oneArm of [false, true]) {
      const shot = heroApproachShot(visit, oneArm, 1)!;
      const steps = shot.cues.filter(cue => cue.position);
      expect(steps.some(cue => cue.at === catWakeTime(shot))).toBe(true);
      for (const cue of steps) {
        const boots = sampleApproach(shot, cue.at).position;
        expect(cue.position).toEqual(boots);
        const terrain = groundTerrainAt(boots.x, boots.y);
        expect(cue.sound).toBe(terrain === 'gravel' ? 'step_gravel' : terrain === 'path' ? 'step_shed' : 'step_grass');
      }
      expect(steps.some(cue => cue.sound === 'step_gravel')).toBe(true);
      expect(catWakeTime(shot) + CAT_LANDS_AT).toBeLessThan(shot.duration + 1.25);
    }
  });

  it.each([0, 1, 2])('brings a heel down on the painted walk exactly where a footstep sounds (exit %s)', visit => {
    for (const oneArmed of [false, true]) {
      const shot = heroApproachShot(visit, oneArmed, 1)!;
      const steps = shot.cues.filter(cue => cue.sound.startsWith('step') && cue.at > (shot.start === 'window' ? shot.intro : 0));
      expect(steps.length).toBeGreaterThanOrEqual(6);
      for (const cue of steps) {
        const { stride } = sampleApproach(shot, cue.at);
        // A contact of the stride, or the trailing boot set down once he has stopped at the car.
        if (stride!.halt !== undefined && stride!.halt > 4) {
          expect(cue.at).toBeGreaterThan(shot.duration - .2);
          continue;
        }
        const half = (2 * walkPhase(stride!.phase)) % 1;
        expect(Math.min(half, 1 - half)).toBeLessThan(1e-6);
      }
      // Out of the door and across the yard in one stride: it never runs backwards nor skips more than two cels a
      // frame, and the painting only changes where the boots pass each other, never mid-step.
      let previous = sampleApproach(shot, 0).stride;
      for (let at = 1 / 60; at < shot.duration; at += 1 / 60) {
        const { stride } = sampleApproach(shot, at);
        if (!stride || !previous) { previous = stride; continue; }
        expect(stride.phase).toBeGreaterThanOrEqual(previous.phase - 1e-9);
        expect(stride.phase - previous.phase).toBeLessThan(1 / 8);
        if (stride.way !== previous.way) {
          const passing = Math.ceil(previous.phase * 4 - 1e-9);
          expect(passing % 2).toBe(1);
          expect(passing).toBeLessThanOrEqual(stride.phase * 4 + 1e-9);
        }
        previous = stride;
      }
    }
  });

  it('walks each stretch of the departure on the painting that goes its way', () => {
    // Through the front door: out along the porch (down-left), along the house, down past the fence, along the wagon.
    const front = heroApproachShot(0, false, 1)!;
    // The last stretch climbs the screen along the side of the wagon, on the walk painted a little away from us.
    expect(front.plan.legs.map(leg => leg.way)).toEqual(['left', 'right', 'down', 'right', 'up']);
    expect(heroApproachShot(2, false, 1)!.plan.legs.map(leg => leg.way)).toEqual(['right', 'right', 'down', 'left']);
    expect(wayFor(1, 1)).toBe('down');
    expect(wayFor(1, 0)).toBe('right');
    expect(wayFor(0, 1)).toBe('left');
    expect(wayFor(0, -1)).toBe('up');
  });

  it('keeps every stretch of every departure close to the way its painting walks, so the boots hold', () => {
    // What is left between where a stretch goes on screen and where its painting walks makes the planted boot
    // drift sideways by the sine of that angle: under a third of a step at most.
    const onScreen = (dx: number, dy: number) => Math.atan2((dx + dy) * 16, (dx - dy) * 32);
    for (const visit of [0, 1, 2]) for (const oneArmed of [false, true]) {
      for (const leg of heroApproachShot(visit, oneArmed, 1)!.plan.legs) {
        const step = WALK[leg.way].step;
        const painted = Math.atan2(-step[1]!, -step[0]!);
        const off = onScreen(leg.to.x - leg.from.x, leg.to.y - leg.from.y) - painted;
        expect(Math.abs(Math.sin(off)), `visit ${visit}, ${leg.way} leg`).toBeLessThan(.33);
      }
    }
  });

  it('plays the gesture at the tin from the standing cel he arrives on to the one he sets off from, in order', () => {
    // The slap at the tin used to pop between three cels of the older sheet; now every cel is shown once, in order.
    expect(actCel(0)).toBe(0);
    expect(actCel(TIN_KEYS)).toBe(ACTS.tin.keys.length - 1);
    let previous = 0;
    for (let key = 0; key <= TIN_KEYS; key += .05) {
      const cel = actCel(key);
      expect(cel - previous).toBeGreaterThanOrEqual(0);
      expect(cel - previous).toBeLessThanOrEqual(1);
      previous = cel;
    }
  });

  it.each([false, true])('gets into the wagon from the halt he stops on, one painted cel after another (one arm = %s)', oneArmed => {
    // The boarding used to cut from his halt to an older pose already mid-step at the door, and switch four poses.
    // Its first cel is drawn (tools/hero-acts.py) from the up-right halt's standing cel on its second row, where the
    // walk leaves him, with one arm or two alike; its last is the door shut on him, at the latch. From the barn
    // (every third outing) he still arrives walking down-left.
    for (const visit of [0, 1, 2]) {
      const atCar = sampleApproach(heroApproachShot(visit, oneArmed, 1)!, 1e3);
      expect(atCar.stride).toMatchObject({ way: visit === 2 ? 'left' : 'up', halt: 7, row: 1 });
      expect(atCar.position.x).toBeCloseTo(15 + 2.83);
      expect(atCar.position.y).toBeCloseTo(13 + 1.22);
    }
    const shot = carDepartureShot(oneArmed)!;
    const keys = (shot.board ?? { keys: oneArmed ? [0, .3, .52, .8, 1.15, 1.55, 1.98, 2.37] : [0, .2, .34, .5, .68, .86, 1.05, 1.25] }).keys;
    expect(keys.at(-1)).toBe(shot.latchAt);
    expect(boardCel(keys, 0)).toBe(0);
    expect(boardCel(keys, shot.latchAt)).toBe(ACTS.board.cels - 1);
    let previous = 0;
    for (let time = 0; time <= shot.latchAt + .2; time += 1 / 60) {
      const cel = boardCel(keys, time);
      expect(cel - previous).toBeGreaterThanOrEqual(0);
      expect(cel - previous).toBeLessThanOrEqual(1);
      previous = cel;
    }
    expect(previous).toBe(ACTS.board.cels - 1);
    // From the barn he arrives facing the camera and turns round to the door before his first step toward it.
    const painted = { ...shot, board: { art: {} as never, oneArmed, variants: 2, keys }, turnRound: {} as never };
    const turned = [0, keys[1]! * .3, keys[1]! * .9].map(time => departingCar(painted, time, 0, 'left'));
    expect(turned.map(car => car.kind === 'boarding' && car.turning ? car.cel : -1)).toEqual([0, 1, 2]);
    const stepping = departingCar(painted, keys[1]!, 0, 'left');
    expect(stepping.kind === 'boarding' && !stepping.turning && stepping.cel).toBe(boardCel(keys, keys[1]!));
    const fromDoor = departingCar(painted, 0, 0, 'up');
    expect(fromDoor.kind === 'boarding' && !fromDoor.turning && fromDoor.cel).toBe(0);
  });

  it('stops on a contact, settles, and sets off again from the leg it stopped on', () => {
    const route = [{ x: 10.25, y: 13.19 }, { x: 11.69, y: 12.96 }, { x: 14.88, y: 16.5 }];
    const plan = stridePlan(route);
    // A whole number of steps from the passing pose he sets off on to the passing pose of the halt.
    expect(((plan.end - plan.lead) * 2) % 1).toBeCloseTo(0);
    expect(Math.abs(plan.scale - 1)).toBeLessThan(.1);
    const before = strideAt(plan, plan.length - 1e-3);
    expect(before.halt).toBeGreaterThan(3.9);
    expect(strideAt(plan, plan.length).halt).toBe(4);
    expect(strideAt(plan, plan.length, SETTLE / 2).halt).toBeCloseTo(5.5);
    const standing = strideAt(plan, plan.length, 1);
    expect(standing.halt).toBe(7);
    // The last quarter of a stride before the end is the halt; the walk before it ends on a contact.
    const contact = plan.end - .25;
    expect(strideAt(plan, 0).halt).toBeUndefined();
    expect(Math.abs((2 * contact) - Math.round(2 * contact))).toBeLessThan(1e-9);
    const again = stridePlan([route[2]!, { x: 12, y: 17 }], { lead: leadAfter(standing) });
    expect(walkPhase(again.lead)).toBe(standing.row === 1 ? .75 : .25);
    expect(strideAt(again, 0, 0, 0).halt).toBe(7);
    expect(strideAt(again, 0, 0, 1).halt).toBe(4);
  });

  it('steps out of the door onto the landing and stands there on the night he goes no further', () => {
    for (const visit of [0, 2]) {
      const shot = heroApproachShot(visit, false, 1)!;
      const landed = sampleApproach(shot, shot.intro + SETTLE + .01, true);
      expect(landed.position).toEqual(shot.walk[0]!.from);
      expect(landed.stride!.halt).toBe(7);
      expect(landed.emergence).toBeUndefined();
      const out = sampleApproach(shot, (shot.intro + .51) / 2, true);
      expect(out.emergence).toBeGreaterThan(0);
      expect(out.stride!.halt).toBeUndefined();
    }
  });

  it('sounds a step on every painted heel strike of a yard walk, and none once he stands still', () => {
    // A route like the full-moon night's: down the yard, down-left to the tracks, then off down-right.
    const route = [{ x: 12.4, y: 13.1 }, { x: 10.5, y: 14.7 }, { x: 10.5, y: 16.8 }, { x: 13.2, y: 17.4 }];
    const plan = stridePlan(route);
    const lengths = route.slice(1).map((p, i) => Math.hypot(p.x - route[i]!.x, p.y - route[i]!.y));
    const total = lengths.reduce((a, b) => a + b, 0);
    const along = (p: { x: number; y: number }) => {
      let walked = 0;
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1]!, b = route[i]!;
        const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / lengths[i - 1]! ** 2;
        if (t >= -1e-9 && t <= 1 + 1e-9 && Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y) < 1e-6) return walked + t * lengths[i - 1]!;
        walked += lengths[i - 1]!;
      }
      throw new Error('off the route');
    };
    // Frame by frame at the scene's 4.4 tiles a second, and on for a second after he has arrived.
    const heard: { x: number; y: number }[] = [];
    let last = 0;
    for (let frame = 1; frame <= Math.ceil((total / 4.4 + 1) * 60); frame++) {
      const distance = frame / 60 * 4.4;
      heard.push(...footfalls(plan, last, distance));
      last = distance;
    }
    // One per half stride from the first contact to the halt's.
    expect(heard.length).toBe(Math.round(2 * (plan.end - plan.lead)));
    expect(heard.length).toBeGreaterThan(6);
    for (const fall of heard) {
      const half = 2 * strideAt(plan, along(fall)).phase;
      expect(Math.abs(half - Math.round(half))).toBeLessThan(1e-6);
    }
    expect(footfalls(plan, total, total + 5)).toEqual([]);
    expect(footfalls(plan, 3, 3)).toEqual([]);
  });

  it('lands continuously on the bonnet and on the ground, then sits clear of the moving wagon', () => {
    for (const t of [CAT_BONNET_AT, CAT_LANDS_AT, CAT_SETTLES_AT]) {
      const before = sampleYardCat(t - .00001), landed = sampleYardCat(t);
      for (const axis of ['x','y','lift'] as const) expect(before[axis]).toBeCloseTo(landed[axis], 2);
      expect(landed.shadow.lift).toBe(landed.lift);
    }
    const cat = sampleYardCat(CAT_SETTLES_AT);
    expect(cat.cel).toBe(7);
    for (let t = 0; t < 6; t += .1) {
      const { position } = carManeuver(t);
      expect(Math.hypot(position.x - cat.x, position.y - cat.y)).toBeGreaterThan(3);
    }
  });
});
