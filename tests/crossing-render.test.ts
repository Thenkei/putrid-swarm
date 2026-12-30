import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { newGame } from '../src/core/game';
import type { GameState } from '../src/core/types';
import type { App } from '../src/engine/app';
import { CrossingScene } from '../src/scenes/crossing';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false, thuds: 0, light: 0, words: 'up', went: [] as string[] }));

vi.mock('../src/engine/app', () => ({ STAGE_W: 1280, STAGE_H: 720 }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: keyof typeof manifest) => !env.hidden.has(key) && manifest[key] ? { ...manifest[key], img: { key } } : undefined,
}));
vi.mock('../src/engine/audio', () => ({ audio: { play() { env.thuds++; } } }));
vi.mock('../src/engine/dom', () => ({ el: () => ({}), putAway(panel: { away?: boolean }) { panel.away = true; } }));
vi.mock('../src/engine/voice', () => ({ hush() { env.words = 'cut'; }, dropCurtain() { env.words = 'down'; }, raiseCurtain() { env.words = 'up'; } }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => env.calm, applyDayGrade(_ctx: unknown, _frame: unknown, light: number) { env.light = light; } }));
vi.mock('../src/scenes/common', () => ({ drawPlate() {} }));
vi.mock('../src/scenes/flow', () => ({ goLocation: (_app: unknown, id: string) => env.went.push(id) }));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
  env.thuds = 0;
  env.words = 'up';
  env.went.length = 0;
});

type Event =
  | { kind: 'draw'; key: string; args: number[]; x: number; y: number }
  | { kind: 'ellipse'; x: number; y: number; radius: number }
  | { kind: 'translate'; x: number; y: number }
  | { kind: 'flip'; x: number };

/** Renders the scene at `time` and returns what reached the canvas, in order. With `hoursLeft`, at that hour of the day. */
function frameAt(time: number, hoursLeft?: number): Event[] {
  const scene = new CrossingScene({ state: hoursLeft === undefined ? null : { hoursLeft } } as App, 'garage');
  scene.update(time);
  return paint(scene);
}

function paint(scene: CrossingScene): Event[] {
  const events: Event[] = [];
  let x = 0, y = 0;
  const ctx = {
    save() {}, restore() {}, beginPath() {}, closePath() {}, clip() {}, fill() {}, stroke() {},
    moveTo() {}, lineTo() {}, quadraticCurveTo() {}, fillRect() {},
    scale(sx: number) { if (sx < 0) events.push({ kind: 'flip', x }); },
    createRadialGradient: () => ({ addColorStop() {} }),
    ellipse(ex: number, ey: number, radius: number) { events.push({ kind: 'ellipse', x: ex, y: ey, radius }); },
    translate(tx: number, ty: number) { x = tx; y = ty; events.push({ kind: 'translate', x, y }); },
    drawImage(img: { key: string }, ...args: number[]) { events.push({ kind: 'draw', key: img.key, args, x, y }); },
  };
  scene.render(ctx as unknown as CanvasRenderingContext2D);
  return events;
}

/** The shift of the screen that best lines up two sets of ground contacts, if most of them match. */
function matchContacts(before: ReadonlySet<number>, after: ReadonlySet<number>): number | undefined {
  let best = 0, shift = 0;
  for (let d = -15; d <= 15; d++) {
    let overlap = 0;
    for (const x of before) if (after.has(x + d)) overlap++;
    if (overlap > best || (overlap === best && Math.abs(d) < Math.abs(shift))) { best = overlap; shift = d; }
  }
  return best >= .5 * Math.min(before.size, after.size) && best > 0 ? shift : undefined;
}

async function pixels(file: string) {
  const { data, info } = await sharp('public/assets/' + file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, opaque: (x: number, y: number) => data[(y * info.width + x) * 4 + 3]! >= 160 };
}

it('gallops the herd on the sixteen painted cels, landing where the thuds, the dust and the ripples are', async () => {
  const atlas = await pixels(manifest.crossing_deer_gallop.file);
  const gallop = (events: Event[]) => {
    const draw = events.find((e): e is Extract<Event, { kind: 'draw' }> => e.kind === 'draw')!;
    expect(draw.key).toBe('crossing_deer_gallop');
    const [sx, sy, sw, sh, dx, dy, dw, dh] = draw.args as [number, number, number, number, number, number, number, number];
    // The lowest painted row of the cel, the hooves within a few pixels of it, and the head: the
    // upper quarter of the figure.
    let top = sh, bottom = 0;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (atlas.opaque(sx + x, sy + y)) { top = Math.min(top, y); bottom = y; }
    const hooves: number[] = [];
    for (let x = 0; x < sw; x++) {
      for (let y = bottom - 8; y <= bottom; y++) if (atlas.opaque(sx + x, sy + y)) { hooves.push(x); break; }
    }
    let head = 0, count = 0;
    for (let y = top; y < top + (bottom - top) / 4; y++) for (let x = 0; x < sw; x++) if (atlas.opaque(sx + x, sy + y)) { head += x; count++; }
    const screenX = (x: number) => draw.x + dx + (x + .5) * dw / sw;
    // Where the cel touches the ground, to the pixel of the screen.
    const contacts = new Set<number>();
    for (let x = 0; x < sw; x++) {
      for (let y = bottom - 6; y <= bottom; y++) if (atlas.opaque(sx + x, sy + y)) { contacts.add(Math.round(screenX(x))); break; }
    }
    const shadow = events.find((e): e is Extract<Event, { kind: 'ellipse' }> => e.kind === 'ellipse')!;
    return {
      cel: `${sx},${sy}`, scale: dw / sw, enlarged: dh > sh, shadow,
      // How far the lowest hoof is above the road the shadow lies on.
      clearance: shadow.y - (draw.y + dy + (bottom + 1) * dh / sh),
      hooves: hooves.map(screenX), contacts, centre: draw.x, head: screenX(head / count),
      after: events.slice(events.indexOf(draw) + 1),
    };
  };

  // The thuds, as the scene plays them frame by frame.
  const scene = new CrossingScene({ state: null } as App, 'garage');
  const thuds: number[] = [];
  for (let time = 0; time < 4.6; time += 1 / 240) {
    const before = env.thuds;
    scene.update(1 / 240);
    if (env.thuds > before) thuds.push(time + 1 / 240);
  }
  // Two thuds before the herd is in sight, then the lead stag's landings across the road.
  expect(thuds.filter(t => t < 1.5)).toHaveLength(2);
  const landings = thuds.filter(t => t >= 1.5);
  expect(landings.length).toBeGreaterThanOrEqual(4);

  const scales = new Set<number>(), shadows = new Set<number>(), cels = new Set<string>();
  for (const [i, landing] of landings.entries()) {
    const events = frameAt(landing);
    const deer = gallop(events);
    // A forefoot comes down on the road on that very frame, ahead of the body.
    expect(Math.abs(deer.clearance)).toBeLessThan(1.5);
    expect(Math.min(...deer.hooves)).toBeGreaterThan(deer.centre);
    // The dust rises between the forefeet, the coffee in the mug starts to ripple.
    expect(deer.after.some(e => e.kind === 'translate' && e.x >= Math.min(...deer.hooves) && e.x <= Math.max(...deer.hooves) &&
      Math.abs(e.y - deer.shadow.y) < 3)).toBe(true);
    expect(events.some(e => e.kind === 'ellipse' && e.x === 198 && e.y === 579)).toBe(true);

    const next = landings[i + 1];
    if (next === undefined) continue;
    // Between two landings the stag runs through the whole painted stride, and is off the ground in the leap.
    for (let k = 0; k < 64; k++) {
      const deer = gallop(frameAt(landing + (next - landing) * (k + .5) / 64));
      cels.add(deer.cel);
      scales.add(Math.round(deer.scale * 1e6));
      shadows.add(deer.shadow.radius);
      expect(deer.enlarged).toBe(false);
      // Every cel runs to the right, the way the herd crosses.
      expect(deer.head).toBeGreaterThan(deer.centre);
    }
    expect(gallop(frameAt(landing + (next - landing) * .68)).clearance).toBeGreaterThan(12);

    // A hoof stays where it came down. Frame to frame at 60 fps, while the stag is on the ground, the
    // contacts of one frame are matched to the next by the shift that lines most of them up: that
    // shift is how far a planted hoof slid along the road. A frame whose contacts match none of the
    // last (one foot lifting as another lands) adds nothing. On the cels as painted, a body at an even
    // pace let the forefeet slide 62 to 72 pixels a stride, up to 11 in one frame.
    let slid = 0, worst = 0, matched = 0;
    let previous: ReturnType<typeof gallop> | undefined;
    for (let time = landing; time < next; time += 1 / 60) {
      const deer = gallop(frameAt(time));
      const shift = previous && previous.clearance < 1 && deer.clearance < 1 ? matchContacts(previous.contacts, deer.contacts) : undefined;
      if (shift !== undefined) {
        slid += Math.abs(shift);
        worst = Math.max(worst, Math.abs(shift));
        matched++;
      }
      previous = deer;
    }
    // Most of a stance is on the ground, so the measure has frames to compare.
    expect(matched).toBeGreaterThanOrEqual(5);
    expect(slid).toBeLessThanOrEqual(4);
    expect(worst).toBeLessThanOrEqual(2);

    // And the body keeps a near even pace through the bound: its travel over each sixteenth of the
    // stride, measured at the same point of every cel, against the mean. Holding the hooves with the
    // painted stance cost a stop at each landing (no travel over some cels, 1.77 times the mean in the leap).
    const bodyAt = (time: number) => frameAt(time).find((e): e is Extract<Event, { kind: 'draw' }> => e.kind === 'draw')!.x;
    const travel = Array.from({ length: 16 }, (_, k) =>
      bodyAt(landing + (next - landing) * (k + 1) / 16) - bodyAt(landing + (next - landing) * k / 16));
    const mean = travel.reduce((sum, step) => sum + step, 0) / travel.length;
    expect(Math.min(...travel) / mean).toBeGreaterThan(.85);
    expect(Math.max(...travel) / mean).toBeLessThan(1.15);
  }
  // The pace within a bound changed, not the crossing: the stag still reaches the far side as it fades.
  const leaving = frameAt(1.5 + 2.17 * .995).find((e): e is Extract<Event, { kind: 'draw' }> => e.kind === 'draw')!;
  expect(leaving.x).toBeGreaterThan(1235);
  expect(cels.size).toBe(16);
  expect(scales.size).toBe(1);
  expect(shadows.size).toBe(1);
});

it('keeps the crossing stag’s antlers at one scale on the flipbook when the gallop is missing', async () => {
  env.hidden.add('crossing_deer_gallop');
  const antlerSpans: number[] = [], hoofHeights: number[] = [], shadows: number[] = [];
  const frames = ['en_deer_front_p', 'en_deer_front_a', 'en_deer_front_b', 'en_deer_front'] as const;
  for (const [i, key] of frames.entries()) {
    const art = await pixels(manifest[key].file);
    let left = art.width, right = 0, hoof = 0;
    for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) {
      if (!art.opaque(x, y)) continue;
      if (y < art.height * .25) { left = Math.min(left, x); right = Math.max(right, x); }
      hoof = Math.max(hoof, y);
    }
    const events = frameAt(1.5 + (i + .5) / 7);
    const shadow = events.find(e => e.kind === 'ellipse')!;
    const draw = events.find((e): e is Extract<Event, { kind: 'draw' }> => e.kind === 'draw')!;
    expect(draw.key).toBe(key);
    const [x, top, w, h] = draw.args as [number, number, number, number];
    shadows.push(shadow.kind === 'ellipse' ? shadow.radius : NaN);
    // Every painting has its crown ahead of its rump as it runs to the right.
    expect(x + (left + right) / 2 * w / art.width).toBeGreaterThan(0);
    antlerSpans.push((right - left + 1) * w / art.width);
    hoofHeights.push(shadow.y - draw.y - top - hoof * h / art.height);
  }
  expect(antlerSpans).toHaveLength(4);
  expect(Math.max(...antlerSpans) / Math.min(...antlerSpans)).toBeLessThan(1.08);
  expect(hoofHeights[0]! - hoofHeights[1]!).toBeGreaterThan(16);
  expect(new Set(shadows).size).toBe(1);
});

it('runs the same gallop the other way at dusk, on the same road', () => {
  type Draw = Extract<Event, { kind: 'draw' }>;
  const bodies = (events: Event[]) => events.filter((e): e is Draw => e.kind === 'draw');
  const leadShadow = (events: Event[]) => events.find((e): e is Extract<Event, { kind: 'ellipse' }> => e.kind === 'ellipse')!;
  let frames = 0;
  for (let time = 1.7; time < 3.6; time += .05) {
    const dawn = frameAt(time, 12), dusk = frameAt(time, 3);
    // No hour at all (a scene built without a game) is the morning's picture.
    expect(dawn).toEqual(frameAt(time));
    expect(bodies(dusk)).toHaveLength(bodies(dawn).length);
    for (const [i, body] of bodies(dawn).entries()) {
      const mirrored = bodies(dusk)[i]!;
      // The same cel at the same size, as far from the right edge of the road as it was from the left.
      expect(mirrored.args).toEqual(body.args);
      expect(mirrored.x).toBeCloseTo(1300 - body.x, 6);
      frames++;
    }
    // Every deer is painted facing left, and only at dusk.
    expect(dusk.filter(e => e.kind === 'flip').map(e => e.x)).toEqual(bodies(dusk).map(e => e.x));
    expect(dawn.some(e => e.kind === 'flip')).toBe(false);
    // The road is not mirrored: it still climbs to the right, and the lead stag's shadow lies on it either way.
    for (const shadow of [leadShadow(dawn), leadShadow(dusk)]) expect(shadow.y).toBeCloseTo(492 - (shadow.x - 45) / 1210 * 32, 6);
    // The dust of a landing stays behind the stag: to its right when it runs left.
    const dust = (events: Event[]) => events.filter((e): e is Extract<Event, { kind: 'translate' }> => e.kind === 'translate').map(e => e.x).filter(x => !bodies(events).some(b => b.x === x));
    expect(dust(dusk).map(x => 1300 - x)).toEqual(dust(dawn).map(x => expect.closeTo(x, 6)));
  }
  expect(frames).toBeGreaterThan(40);
});

it('holds the herd in one still picture for reduced motion', () => {
  env.calm = true;
  const draws = frameAt(2).filter(e => e.kind === 'draw');
  expect(draws).toHaveLength(3);
  expect(draws.every(e => e.kind === 'draw' && e.key === 'en_deer_front')).toBe(true);
  expect(frameAt(3).filter(e => e.kind === 'draw')).toEqual(draws);
});

describe('waiting for the herd', () => {
  const FRAME = 1 / 60;
  type Draw = Extract<Event, { kind: 'draw' }>;
  const deer = (events: Event[]) => events.filter((e): e is Draw => e.kind === 'draw');
  const at = (body: Draw) => `${body.args.join()} ${body.x} ${body.y}`;
  const day = (hoursLeft: number): GameState => ({ ...newGame(54), day: 2, phase: 'day', where: 'home', hoursLeft });
  /** The scene `time` seconds in, then the road taken there and then (the convoy's question already answered). */
  function take(route: 'wait' | 'garage', time: number, hoursLeft = 12) {
    const app = { state: day(hoursLeft), save() {}, ui: { append() {} } } as unknown as App;
    const scene = new CrossingScene(app, 'grocery');
    scene.update(time);
    paint(scene);
    const before = env.light;
    (scene as unknown as { choose(route: 'wait' | 'garage', confirmed: boolean): void }).choose(route, true);
    return { app, scene, before };
  }

  it.each([['dawn', 12], ['dusk', 3]] as const)('shows the others going by at %s, then drives on', (end, hoursLeft) => {
    const { app, scene, before } = take('wait', 8, hoursLeft);
    expect(app.state).toMatchObject({ where: 'grocery', flags: { 'herd:watched': 1 } });
    expect(env.went).toEqual([]);
    const sizes = new Set<number>();
    let most = 0, seconds = 0, last: Draw[] = [], light = before;
    while (!env.went.length && seconds < 10) {
      scene.update(FRAME);
      seconds += FRAME;
      const now = deer(paint(scene));
      for (const body of now) sizes.add(Math.round(body.args[7]! * 100));
      most = Math.max(most, now.length);
      if (now.length) last = now;
      // The half hour goes by in the light. It was written at the press, and showed at once.
      expect(Math.abs(env.light - light)).toBeLessThan(.004);
      light = env.light;
    }
    // Five of them, three or more at a time, and nobody waits in front of an empty road.
    expect(sizes.size).toBe(5);
    expect(most).toBeGreaterThanOrEqual(3);
    expect(seconds).toBeGreaterThan(3.5);
    expect(seconds).toBeLessThan(5);
    expect(env.went).toEqual(['grocery']);
    expect(end === 'dawn' ? last[0]!.x : 1300 - last[0]!.x).toBeGreaterThan(1150);
    if (end === 'dawn') expect(light).toBeLessThan(before);
    else expect(light).toBeGreaterThan(before);
    expect(env.words).toBe('up');
  });

  it('brings the whole herd out for whoever did not wait to be told', () => {
    const { scene } = take('wait', .2);
    const sizes = new Set<number>();
    let seconds = 0, first = Infinity;
    for (; !env.went.length && seconds < 12; seconds += FRAME) {
      scene.update(FRAME);
      for (const body of deer(paint(scene))) { sizes.add(Math.round(body.args[7]! * 100)); first = Math.min(first, seconds); }
    }
    // The lead stag of the others stands as tall as the first of all.
    expect(sizes.size).toBe(7);
    expect(first).toBeLessThan(.4);
    expect(seconds).toBeLessThan(8);
  });

  it.each(['wait', 'garage'] as const)('never freezes them while the picture goes dark (%s)', route => {
    const { scene } = take(route, 4.6);
    for (let i = 0; i < 60; i++) scene.update(FRAME);
    if (route === 'wait') scene.onPointerDown();
    expect(env.went).toEqual([route === 'wait' ? 'grocery' : 'garage']);
    let frames = deer(paint(scene)).map(at);
    expect(frames.length).toBeGreaterThan(0);
    for (let i = 0; i < 6; i++) {
      // A planted hoof holds the body for the length of a cel, a twenty-fifth of a second at the least.
      for (let k = 0; k < 6; k++) scene.update(FRAME);
      const next = deer(paint(scene)).map(at);
      expect(next).not.toEqual(frames);
      frames = next;
    }
    expect(env.went).toHaveLength(1);
  });

  it('is cut short by a press, but not by the second half of a double one', () => {
    const { scene } = take('wait', 8);
    const key = { preventDefault() {} } as KeyboardEvent;
    scene.update(.2);
    scene.onPointerDown();
    scene.onKeyDown('Space', key);
    expect(env.went).toEqual([]);
    scene.update(.3);
    // The roads are behind him: an arrow or the way back decides nothing any more.
    scene.onKeyDown('ArrowLeft', key);
    expect(env.went).toEqual([]);
    scene.onKeyDown('Escape', key);
    expect(env.went).toEqual(['grocery']);
    expect(env.words).toBe('cut');
    scene.onPointerDown();
    for (let i = 0; i < 600; i++) scene.update(FRAME);
    expect(env.went).toEqual(['grocery']);
    expect(env.words).toBe('cut');
  });

  it('lets the still herd leave the road under reduced motion', () => {
    env.calm = true;
    const { scene } = take('wait', 5);
    const standing = deer(paint(scene)).map(at);
    let seconds = 0;
    for (; !env.went.length && seconds < 5; seconds += FRAME) {
      scene.update(FRAME);
      expect(deer(paint(scene)).map(at)).toEqual(standing);
    }
    expect(seconds).toBeGreaterThan(1.5);
    expect(seconds).toBeLessThan(2.5);
  });
});
