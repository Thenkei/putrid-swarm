import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import cels from '../src/render/neighbour-cels.json';
import { drawGardenGesture, warmGardenArt } from '../src/render/garden-scenery';
import { celPlace, palmReach, poseReach } from '../src/render/neighbour-cels';

const { cel, anchor, feet, scale, stand } = cels;
const WALK = ['stride', 'passing', 'stride back', 'settle', 'kneel', 'listen'] as const;
const GESTURES = ['look', 'salute', 'lift'] as const;

interface Pose { name: string; data: Uint8Array }
const poses: Record<string, Pose> = {};

/** One cel of a shipped sheet, as RGBA. */
async function cut(file: string, names: readonly string[]) {
  const { width, height, hasAlpha } = await sharp(file).metadata();
  expect([width, height, hasAlpha]).toEqual([3 * cel, Math.ceil(names.length / 3) * cel, true]);
  for (const [i, name] of names.entries()) {
    const data = await sharp(file).extract({ left: i % 3 * cel, top: Math.floor(i / 3) * cel, width: cel, height: cel }).ensureAlpha().raw().toBuffer();
    poses[name] = { name, data };
  }
}

const painted = (pose: Pose, x: number, y: number) => pose.data[(y * cel + x) * 4 + 3]! > 128;
const rowPainted = (pose: Pose, y: number) => Array.from({ length: cel }, (_, x) => x).some(x => painted(pose, x, y));
const top = (pose: Pose) => Array.from({ length: cel }, (_, y) => y).find(y => rowPainted(pose, y))!;
const ground = (pose: Pose) => Array.from({ length: cel }, (_, y) => cel - 1 - y).find(y => rowPainted(pose, y))!;

/** Middle of what touches the path: the columns painted in the rows just above the boot line. */
function groundMiddle(pose: Pose) {
  const columns = Array.from({ length: cel }, (_, x) => x).filter(x => Array.from({ length: 13 }, (_, i) => feet - 1 - i).some(y => painted(pose, x, y)));
  return (columns[0]! + columns.at(-1)! + 1) / 2;
}

/** Column of the middle of his brick-red bonnet: the largest red patch of the cel. */
function bonnetColumn(pose: Pose) {
  const red = new Uint8Array(cel * cel);
  for (let p = 0; p < red.length; p++) {
    const [r, g, b, a] = [pose.data[p * 4]!, pose.data[p * 4 + 1]!, pose.data[p * 4 + 2]!, pose.data[p * 4 + 3]!];
    const chroma = r - Math.min(g, b);
    red[p] = a > 250 && r > 51 && r < 204 && chroma > r * .4 && Math.abs(g - b) < chroma * .27 ? 1 : 0;
  }
  const seen = new Uint8Array(red.length);
  let best: number[] = [];
  for (let start = 0; start < red.length; start++) {
    if (!red[start] || seen[start]) continue;
    const patch = [start];
    seen[start] = 1;
    for (let i = 0; i < patch.length; i++) {
      const x = patch[i]! % cel, y = Math.floor(patch[i]! / cel);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
        const next = ny * cel + nx;
        if (nx >= 0 && nx < cel && ny >= 0 && ny < cel && red[next] && !seen[next]) { seen[next] = 1; patch.push(next); }
      }
    }
    if (patch.length > best.length) best = patch;
  }
  expect(best.length).toBeGreaterThan(200);
  return best.reduce((sum, p) => sum + p % cel, 0) / best.length + .5;
}

beforeAll(async () => {
  await cut('src/render/epic-neighbour.webp', WALK);
  await cut('src/render/garden-neighbour-gestures.webp', GESTURES);
});

describe('the painted cels of the man across the street', () => {
  it('stands every pose on one boot row', () => {
    for (const pose of Object.values(poses)) expect(Math.abs(ground(pose) - (feet - 1)), pose.name).toBeLessThanOrEqual(1);
  });

  it('knows how high every pose reaches', () => {
    for (const [i, name] of WALK.entries()) expect(Math.abs(top(poses[name]!) - cels.walk.tops[i]!), name).toBeLessThanOrEqual(1);
    for (const [i, name] of GESTURES.entries()) expect(Math.abs(top(poses[name]!) - cels.gestures.tops[i]!), name).toBeLessThanOrEqual(1);
  });

  it('walks at one height with his head on one column', () => {
    const walking = WALK.slice(0, 3).map(name => poses[name]!);
    for (const pose of walking) expect(Math.abs(ground(pose) + 1 - top(pose) - stand), pose.name).toBeLessThanOrEqual(1);
    const heads = walking.map(bonnetColumn);
    expect(Math.max(...heads) - Math.min(...heads)).toBeLessThan(1.5);
    // He leans into his walk: the head is ahead of the anchor, and the lifting pose he walks in carries it there too.
    expect(heads[0]! - anchor).toBeGreaterThan(10);
    expect(Math.abs(bonnetColumn(poses.lift!) - heads[1]!)).toBeLessThan(2);
  });

  it('holds every still pose with the middle of his boots on the anchor', () => {
    for (const name of ['settle', 'kneel', 'listen', 'look', 'salute']) expect(Math.abs(groundMiddle(poses[name]!) - anchor), name).toBeLessThanOrEqual(2);
  });

  it('keeps the crouches and the gestures one man: no pose towers over the walk', () => {
    for (const name of ['settle', 'kneel', 'listen', 'look', 'salute']) {
      const height = ground(poses[name]!) + 1 - top(poses[name]!);
      expect(height, name).toBeLessThan(stand * .82);
      expect(height, name).toBeGreaterThan(stand * .55);
    }
    // Looking up and saluting are the same crouch: only the arm moves.
    expect(Math.abs(top(poses.look!) - top(poses.salute!))).toBeLessThanOrEqual(2);
  });

  it('measured the lifting palm and the air between his legs on the cel itself', () => {
    const lift = poses.lift!;
    const [palmX, palmY] = cels.gestures.palm as [number, number];
    // The cupped hand is right under the point, and nothing of him is above it.
    const near = (rows: number[]) => rows.some(y => [-4, -2, 0, 2, 4].some(dx => painted(lift, palmX + dx, y)));
    expect(near([palmY, palmY + 2, palmY + 4, palmY + 6])).toBe(true);
    expect(near(Array.from({ length: palmY - 3 }, (_, y) => y))).toBe(false);
    expect(palmX).toBeGreaterThan(bonnetColumn(lift) + 30);
    const [gap, knee] = cels.gestures.split as [number, number];
    for (let y = knee; y < feet; y++) {
      expect(painted(lift, gap, y), 'row ' + y).toBe(false);
      expect(Array.from({ length: gap }, (_, x) => x).some(x => painted(lift, x, y)), 'back leg, row ' + y).toBe(true);
      expect(Array.from({ length: cel - gap }, (_, x) => x + gap).some(x => painted(lift, x, y)), 'front leg, row ' + y).toBe(true);
    }
    // Above the swing row the two legs are one piece of cloth.
    expect(painted(lift, gap, knee - 6)).toBe(true);
  });
});

describe('drawing him from the registration', () => {
  type Matrix = [number, number, number, number, number, number];
  /** Records where each blit puts a pixel of the sheet, through every transform in force. */
  function recorder() {
    let m: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    const blits: { source: number[]; at: (x: number, y: number) => [number, number] }[] = [];
    const ctx = {
      save() { stack.push([...m]); }, restore() { m = stack.pop()!; },
      translate(x: number, y: number) { m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; },
      scale(x: number, y: number) { m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y; },
      transform(a: number, b: number, c: number, d: number, e: number, f: number) {
        const [u, v, w, z, tx, ty] = m;
        m = [u * a + w * b, v * a + z * b, u * c + w * d, v * c + z * d, tx + u * e + w * f, ty + v * e + z * f];
      },
      drawImage(_img: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
        const [a, b, c, d, e, f] = m;
        blits.push({ source: [sx, sy, sw, sh], at: (x, y) => {
          const u = dx + (x - sx) * dw / sw, v = dy + (y - sy) * dh / sh;
          return [a * u + c * v + e, b * u + d * v + f];
        } });
      },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, blits };
  }

  beforeAll(() => {
    vi.stubGlobal('Image', class { complete = true; naturalWidth = 3 * cel; naturalHeight = cel; decoding = ''; src = ''; });
    warmGardenArt();
  });
  afterAll(() => vi.unstubAllGlobals());

  it('lays the anchor of a cel on the point he stands on', () => {
    const place = celPlace(400, 295);
    expect(place.x + anchor * scale).toBeCloseTo(400);
    expect(place.y + feet * scale).toBeCloseTo(295);
    expect(place.size).toBeCloseTo(cel * scale);
    expect(poseReach('walk', 0)).toBeCloseTo(stand * scale);
    expect(poseReach('gestures', 2)).toBeCloseTo((feet - cels.gestures.tops[2]!) * scale);
  });

  it('draws each gesture with its anchor on his feet, whichever window he faces', () => {
    for (const frame of [0, 1, 2]) {
      for (const faceRight of [false, true]) {
        const { ctx, blits } = recorder();
        expect(drawGardenGesture(ctx, frame, 400, 295, faceRight, 0)).toBe(true);
        expect(blits).toHaveLength(1);
        expect(blits[0]!.source).toEqual([frame * cel, 0, cel, cel]);
        const [x, y] = blits[0]!.at(frame * cel + anchor, feet);
        expect(x).toBeCloseTo(400);
        expect(y).toBeCloseTo(295);
        // Only the two crouching gestures turn round; the lift always faces the washing.
        const ahead = blits[0]!.at(frame * cel + anchor + 10, feet)[0] - 400;
        expect(ahead).toBeCloseTo((faceRight && frame !== 2 ? -10 : 10) * scale);
      }
    }
  });

  it('swings the legs of the lifting pose about the measured row and keeps his palm where the washing rests', () => {
    const [gap, knee] = cels.gestures.split as [number, number];
    const { ctx, blits } = recorder();
    expect(drawGardenGesture(ctx, 2, 400, 295, false, 1.1)).toBe(true);
    expect(blits.map(blit => blit.source)).toEqual([
      [2 * cel, knee, gap, cel - knee], [2 * cel + gap, knee, cel - gap, cel - knee], [2 * cel, 0, cel, knee + 1],
    ]);
    const hip = [400 + (gap - anchor) * scale, 295 - (feet - knee) * scale];
    for (const blit of blits) {
      const [x, y] = blit.at(2 * cel + gap, knee);
      expect(x).toBeCloseTo(hip[0]!);
      expect(y).toBeCloseTo(hip[1]!);
    }
    // The two boots part by the same distance, one forward and one back.
    const back = blits[0]!.at(2 * cel + gap, feet)[0], front = blits[1]!.at(2 * cel + gap, feet)[0];
    expect(front - hip[0]!).toBeCloseTo(hip[0]! - back);
    expect(front).toBeGreaterThan(back);
    const [palmX, palmY] = cels.gestures.palm as [number, number];
    const [x, y] = blits[2]!.at(2 * cel + palmX, palmY);
    expect(x).toBeCloseTo(400 + palmReach().ahead);
    expect(y).toBeCloseTo(295 - palmReach().above);
  });
});
