import sharp from 'sharp';
import { beforeEach, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import type { App } from '../src/engine/app';
import { CrossingScene } from '../src/scenes/crossing';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false, thuds: 0 }));

vi.mock('../src/engine/app', () => ({ STAGE_W: 1280, STAGE_H: 720 }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: keyof typeof manifest) => !env.hidden.has(key) && manifest[key] ? { ...manifest[key], img: { key } } : undefined,
}));
vi.mock('../src/engine/audio', () => ({ audio: { play() { env.thuds++; } } }));
vi.mock('../src/engine/dom', () => ({ el: () => ({}) }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => env.calm, applyDayGrade() {} }));
vi.mock('../src/scenes/common', () => ({ drawPlate() {} }));
vi.mock('../src/scenes/flow', () => ({}));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
  env.thuds = 0;
});

type Event =
  | { kind: 'draw'; key: string; args: number[]; x: number; y: number }
  | { kind: 'ellipse'; x: number; y: number; radius: number }
  | { kind: 'translate'; x: number; y: number };

/** Renders the scene at `time` and returns what reached the canvas, in order. */
function frameAt(time: number): Event[] {
  const scene = new CrossingScene({ state: null } as App, 'garage');
  scene.update(time);
  return paint(scene);
}

function paint(scene: CrossingScene): Event[] {
  const events: Event[] = [];
  let x = 0, y = 0;
  const ctx = {
    save() {}, restore() {}, beginPath() {}, closePath() {}, clip() {}, fill() {}, stroke() {},
    moveTo() {}, lineTo() {}, quadraticCurveTo() {}, scale() {}, fillRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    ellipse(ex: number, ey: number, radius: number) { events.push({ kind: 'ellipse', x: ex, y: ey, radius }); },
    translate(tx: number, ty: number) { x = tx; y = ty; events.push({ kind: 'translate', x, y }); },
    drawImage(img: { key: string }, ...args: number[]) { events.push({ kind: 'draw', key: img.key, args, x, y }); },
  };
  scene.render(ctx as unknown as CanvasRenderingContext2D);
  return events;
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
    const shadow = events.find((e): e is Extract<Event, { kind: 'ellipse' }> => e.kind === 'ellipse')!;
    return {
      cel: `${sx},${sy}`, scale: dw / sw, enlarged: dh > sh, shadow,
      // How far the lowest hoof is above the road the shadow lies on.
      clearance: shadow.y - (draw.y + dy + (bottom + 1) * dh / sh),
      hooves: hooves.map(screenX), centre: draw.x, head: screenX(head / count),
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
  }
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

it('holds the herd in one still picture for reduced motion', () => {
  env.calm = true;
  const draws = frameAt(2).filter(e => e.kind === 'draw');
  expect(draws).toHaveLength(3);
  expect(draws.every(e => e.kind === 'draw' && e.key === 'en_deer_front')).toBe(true);
  expect(frameAt(3).filter(e => e.kind === 'draw')).toEqual(draws);
});
