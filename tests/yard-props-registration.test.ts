import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { PARKED } from '../src/core/car-path';
import { propMount, WAGON } from '../src/render/registration';
import { TH, TW, world, type Rot } from '../src/render/projection';
import { propSpriteKey } from '../src/render/world';
import { CAT_BONNET_AT, sampleYardCat } from '../src/render/yard-cat';

type Pixel = readonly [number, number];

// Painted landmarks use the 320 × 242 reference frame, including areas
// mirrored in the ferry sprite. Mirror the texel after converting units.
const wagonPixel = (x: number, y: number, ferry = false) => {
  const u = Math.floor(x * 1.5);
  return 4 * (480 * Math.floor(y * 1.5) + (ferry ? 479 - u : u));
};

async function contacts(kind: 'veg' | 'woodpile' | 'car', rot: Rot, samples: readonly Pixel[]) {
  const key = propSpriteKey(kind, rot);
  const { data, info } = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const mount = propMount(kind, rot, { veg: 84, woodpile: 74, car: 112 }[kind]);
  const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3] ?? 0;
  const scale = kind === 'car' ? info.height / WAGON.h : 1;
  return samples.map(([u, v]) => {
    const x = Math.floor(u * scale), nearY = Math.floor(v * scale);
    for (let y = nearY - 2; y <= nearY + 2; y++) {
      if (alpha(x, y) < 160 || alpha(x, y + 1) >= 160) continue;
      const dx = (x + .5 - mount.foot[0] * info.width) * mount.h / info.height;
      const dy = (y + 1 - mount.foot[1] * info.height) * mount.h / info.height;
      return { x: dx, y: dx * (mount.fit?.shearY ?? 0) + dy * (mount.fit?.scaleY ?? 1) };
    }
    throw new Error(`Missing painted contact at (${x}, ${nearY}) in ${key}`);
  });
}

describe('paired yard paintings', () => {
  it.each([
    ['veg', [[15,189], [165,226], [240,138]], [[20,274], [219,314], [316,205]], 2, 1],
    ['woodpile', [[22,206], [68,227], [204,183]], [[35,277], [88,315], [280,274]], 1, 1],
  ] as const)('keeps all three %s feet inside the same grid footprint when the camera turns', async (kind, frontPixels, rearPixels, cellsX, cellsY) => {
    const front = await contacts(kind, 0, frontPixels), rear = await contacts(kind, 1, rearPixels);
    for (const points of [front, rear]) {
      const left = points[0]!, near = points[1]!, right = points[2]!;
      expect(Math.hypot((left.x + right.x) / 2, (left.y + right.y) / 2)).toBeLessThan(1);
      for (const end of [left, right]) {
        expect(Math.abs(near.y - end.y - Math.abs(near.x - end.x) * TH / TW)).toBeLessThan(1);
      }
      for (const point of points) {
        expect(Math.abs(point.y / TH + point.x / TW)).toBeLessThan(cellsX / 2 + .01);
        expect(Math.abs(point.y / TH - point.x / TW)).toBeLessThan(cellsY / 2 + .01);
      }
    }
    for (let i = 0; i < front.length; i++) {
      expect(Math.hypot(front[i]!.x - rear[i]!.x, front[i]!.y - rear[i]!.y)).toBeLessThan(2);
    }
  });

  it.each(['front', 'back'] as const)('keeps the proportions of the flat %s drawing', async side => {
    // Measure the actual drawing, before a yard pivot or perspective correction.
    const drawing = side === 'front'
      ? sharp('art/raw/wagon_2d_turn_0.png').extract({ left: 32, top: 58, width: 620, height: 475 }) // c00
      : sharp('art/raw/wagon_2d_parking.png').extract({ left: 893, top: 96, width: 869, height: 700 });
    const sprite = sharp(`public/assets/sprites/${WAGON[side]}.webp`);
    async function aspect(image: sharp.Sharp, parkingSheet = false) {
      const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let left = info.width, right = -1, top = info.height, bottom = -1;
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
        const i = 4 * (y * info.width + x);
        // The nose of the other parked car overlaps the top left of this crop.
        if (parkingSheet && x + 893 < 906 - (y + 96 - 480) * .22) continue;
        if (data[i+3]! < 128) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      expect(Math.min(left, top, info.width - 1 - right, info.height - 1 - bottom)).toBeGreaterThan(0);
      return (bottom - top + 1) / (right - left + 1);
    }
    const original = await aspect(drawing, side === 'back');
    expect(Math.abs(await aspect(sprite) - original)).toBeLessThan(.005);
  });

  it.each([
    [WAGON.front, 'windscreen', 100, 91, 60, .38],
    [WAGON.front, 'driver door', 191, 103, 17, -.4],
    [WAGON.front, 'rear passenger door', 226, 92, 21, -.41],
    [WAGON.front, 'quarter window', 260, 74, 25, -.4],
    [WAGON.back, 'rear screen', 58, 103, 62, .32],
    [WAGON.occupied, 'rear screen', 58, 103, 62, .32],
    [WAGON.occupied, 'rear passenger door', 181, 100, 21, -.55],
    [WAGON.ferry, 'rear screen', 58, 103, 62, .32],
    [WAGON.ferry, 'driver door', 223, 86, 16, -.45],
  ] as const)('keeps painted detail across the %s %s', async (key, _pane, x, y, width, slope) => {
    // Follow the window sill through the interior of the glass, clear of the seal.
    // The old quarter window repeated a single column. Bodywork behind the glass
    // also leaked bright yellow pixels through the seats.
    const data = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer();
    let detailedRows = 0, leaks = 0;
    for (let row = 0; row < 16; row++) {
      const shades = [];
      for (let col = 0; col < width; col++) {
        const py = y + row + Math.round(col * slope);
        const i = wagonPixel(x + col, py, key === WAGON.ferry);
        const r = data[i]!, g = data[i+1]!, b = data[i+2]!;
        // The tan upholstery has red highlights. Yellow enamel has a
        // stronger green channel and a much larger red-to-blue spread.
        if (data[i+3]! < 240 || (r - b > 90 && g > (r + b) / 2 + 10)) leaks++;
        shades.push(g);
      }
      if (Math.max(...shades) - Math.min(...shades) > 30) detailedRows++;
    }
    expect(detailedRows).toBeGreaterThan(11);
    expect(leaks).toBe(0);
  });

  it('keeps the parked wagon on both axles relative to its parking spot', async () => {
    // The paintings have different foreshortening. Their visible wheels
    // still straddle the same point and follow the same grid diagonal.
    const front = await contacts('car', 0, WAGON.frontContacts);
    const rear = await contacts('car', 1, WAGON.rearContacts);
    for (const points of [front, rear]) {
      const near = points[0]!, far = points[1]!;
      expect(Math.hypot((near.x + far.x) / 2 - 19, (near.y + far.y) / 2 - 10.5)).toBeLessThan(.5);
      expect(Math.hypot(far.x - near.x, near.y - far.y)).toBeGreaterThan(62);
      expect(Math.abs(Math.atan2(near.y - far.y, far.x - near.x) - Math.atan2(TH, TW))).toBeLessThan(.16);
    }
    expect(propMount('car', 0, 112)).toEqual({ h: 112, foot: [.5, .76] });
  });

  it.each([
    [WAGON.front, 197, 156, true],
    [WAGON.back, 241, 130, false],
    [WAGON.occupied, 241, 130, false],
    [WAGON.ferry, 79, 130, true],
  ] as const)('keeps the red door on the driver’s side and both painted hubs intact in %s',
    async (key, doorX, doorY, driverSide) => {
      const { data, info } = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([WAGON.w, WAGON.h]).toEqual([320, 242]);
      expect([info.width, info.height]).toEqual([480, 363]);
      // Sample a patch inside the panel, averaging out chips and scratches.
      let red = 0, green = 0;
      for (let y = doorY-6; y <= doorY+6; y++) for (let x = doorX-6; x <= doorX+6; x++) {
        const i = wagonPixel(x, y);
        red += data[i]!;
        green += data[i+1]!;
      }
      expect(red / (13 * 13)).toBeGreaterThan(130);
      expect(red > 2 * green).toBe(driverSide);
      if (key !== WAGON.front) {
        for (const [x, y] of WAGON.tailLights) {
          const i = wagonPixel(x, y, key === WAGON.ferry);
          expect(data[i]!).toBeGreaterThan(2 * data[i + 1]!);
        }
      }
      // The rolling rim comes from the painting itself. No holes or flat
      // filler where its hubcap and bolts should be.
      const hubs = key === WAGON.front ? [[147,201],[274.5,145]] as const
        : key === WAGON.ferry ? WAGON.ferryHubs : WAGON.rearHubs;
      for (const [x, y] of hubs) {
        let detailedRows = 0, opacity = 255;
        for (let row = -12; row <= 12; row++) {
          const shades = [];
          for (let col = -7; col <= 7; col++) {
            const i = wagonPixel(x + col, y + row);
            opacity = Math.min(opacity, data[i + 3]!);
            shades.push(data[i + 1]!);
          }
          if (Math.max(...shades) - Math.min(...shades) > 40) detailedRows++;
        }
        expect(opacity).toBeGreaterThan(240);
        expect(detailedRows).toBeGreaterThan(20);
      }
    });

  it.each([
    [0, [188, 38], [87, 136]],
    [1, [146, 58], [247, 60]],
  ] as const)('rests the cat on the painted roof timber and bonnet in view %s', async (rot, rack, bonnet) => {
    const data = await sharp(`public/assets/sprites/${propSpriteKey('car', rot)}.webp`).ensureAlpha().raw().toBuffer();
    const mount = propMount('car', rot, 112), centre = world(rot, PARKED.x, PARKED.y);
    for (const [time, [paintX, paintY]] of [[-1, rack], [CAT_BONNET_AT, bonnet]] as const) {
      const i = wagonPixel(paintX, paintY);
      expect(data[i + 3]).toBeGreaterThan(240);
      // Both perches are warm, but only the yellow bonnet has a bright
      // green channel. A landing on the dark windscreen would fail here.
      expect(data[i]! - data[i + 2]!).toBeGreaterThan(90);
      expect(data[i + 1]! > 150).toBe(time === CAT_BONNET_AT);
      const cat = sampleYardCat(time), root = world(rot, cat.x, cat.y);
      const dx = root.x - centre.x, dy = root.y - centre.y - cat.lift;
      const scale = mount.h / WAGON.h;
      const x = mount.foot[0] * WAGON.w + dx / scale;
      const y = mount.foot[1] * WAGON.h + (dy - dx * (mount.fit?.shearY ?? 0)) / scale;
      expect(Math.hypot(x - paintX, y - paintY)).toBeLessThan(3);
    }
  });
});
