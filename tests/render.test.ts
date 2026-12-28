// The parts of the renderer that are plain arithmetic: the projection, the noise the scenery is
// made of, how the terrains share the ground, and where the trees stand. None of it needs a canvas.

import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { newGame } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { GRID_H, GRID_W, HOUSE, HOUSE_CENTER, LANES, PARKED_CAR, PROPS, SPAWN_CELLS } from '../src/core/map';
import { DEVICE_TYPE_IDS, SECTOR_IDS } from '../src/core/types';
import { carManeuver, wagonFrame } from '../src/render/car-departure';
import { defensePaintMatrix, deviceArt, floodlightEmitter, type DefenseArt } from '../src/render/defenses';
import { fbm, hash2, periodicFbm, seeded, smoothstep, valueNoise } from '../src/render/noise';
import { cameraView, depthOf, groundMatrix, project, TH, TW, unproject, viewBounds, type Rot, type View } from '../src/render/projection';
import { TREES, TREE_ROWS, treesIn } from '../src/render/scenery';
import { FIELD_MARGIN, GROUND_TERRAINS, buildTerrainField, groundTerrainAt, layerAlpha, onTrack, roadCentre, vergeCover, weightAt } from '../src/render/terrainfield';
import { drawBarrierFootprint, drawParticle, pickDoor, propSpriteKey } from '../src/render/world';
import { drawHornWaves, netFlightAt, netWrapAt } from '../src/render/trap-fx';
import { yardSun } from '../src/render/sky';
import { castSilhouette } from '../src/render/shadows';
import { DOOR_OPENINGS, VISIBLE_DOORS, THRESHOLDS, doorStance } from '../src/render/house';
import { stanceReach } from '../src/house-layout';
import { HOUSE_PAINT_SCALE, PROP_FEET, houseOffset, propRoot, spriteRect } from '../src/render/registration';

const view = (rot: Rot, zoom = 1, cx = 11, cy = 11): View => ({ rot, zoom, cx, cy, x: 292, y: 56, w: 976, h: 652 });

describe('departure maneuver', () => {
  it('reverses clear of the parking spot and pauses before making the left-hand turn', () => {
    const parked = carManeuver(0);
    expect(parked.position).toEqual({ x: PARKED_CAR.x + PARKED_CAR.w / 2, y: PARKED_CAR.y + PARKED_CAR.h / 2 });
    const reverse = carManeuver(0.5);
    expect(reverse.position.y).toBeLessThan(parked.position.y);
    expect(reverse.yaw).toBeLessThan(parked.yaw);
    const shifted = carManeuver(1.2);
    const beforeShift = carManeuver(1.15);
    expect(shifted).toMatchObject({ position: beforeShift.position, yaw: beforeShift.yaw, distance: beforeShift.distance });
    expect(shifted.steer).toBeGreaterThan(beforeShift.steer);
    const moving = carManeuver(1.85);
    expect(moving.position.x).toBeGreaterThan(shifted.position.x);
    expect(moving.position.y).toBeGreaterThan(shifted.position.y);
    expect(moving.yaw).toBeLessThan(shifted.yaw);
  });

  it('stays on gravel and follows the barn road past the tree line', () => {
    for (let frame = 0; frame <= 240; frame++) {
      const { position: { x, y } } = carManeuver(frame / 60);
      expect(groundTerrainAt(x, y)).toBe('gravel');
    }
    const road = carManeuver(2.6);
    const outside = carManeuver(4);
    expect(road.position.y).toBe(roadCentre('barn', road.position.x));
    expect(road.yaw).toBeCloseTo(-Math.PI / 2);
    expect(outside.position.x).toBeGreaterThan(GRID_W);
    expect(outside.position.y).toBe(roadCentre('barn', outside.position.x));
    expect(onTrack(outside.position.x, outside.position.y)).toBe(true);
  });

  it('rolls through every painted angle of the nose-first bend without a jump in speed', () => {
    const fps = 60;
    let previous = carManeuver(0, 'forward'), speed = 0;
    for (let frame = 1; frame <= 3.5 * fps; frame++) {
      const pose = carManeuver(frame / fps, 'forward');
      const degrees = Math.abs(pose.yaw - previous.yaw) * 180 / Math.PI;
      expect(degrees).toBeLessThan(2.5); // Finest interval in the painted turn.
      expect(Math.abs(wagonFrame(pose.yaw) - wagonFrame(previous.yaw))).toBeLessThanOrEqual(1);
      const nextSpeed = (pose.distance - previous.distance) * fps;
      expect(nextSpeed).toBeGreaterThan(0);
      expect(Math.abs(nextSpeed - speed) * fps).toBeLessThan(7); // cells/s²
      previous = pose;
      speed = nextSpeed;
    }
    expect(previous.position.y).toBe(roadCentre('barn', previous.position.x));
  });

  it('unwinds the front wheels progressively as the nose-first departure joins the road', () => {
    const tick = 1 / 60;
    let previous = carManeuver(2.95, 'forward').steer;
    expect(previous).toBeLessThan(-.15);
    for (let frame = 1; frame <= 24; frame++) {
      const angle = carManeuver(2.95 + frame*tick, 'forward').steer;
      expect(angle).toBeGreaterThanOrEqual(previous);
      expect(angle - previous).toBeLessThan(Math.PI / 180);
      previous = angle;
    }
    expect(previous).toBeCloseTo(0, 6);
  });
});

describe('noise', () => {
  it('gives the same value for the same place, within 0..1', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37 - 20;
      const y = i * -0.91 + 7;
      for (const value of [hash2(i, -i * 3, 5), valueNoise(x, y, 5), fbm(x, y, 5, 4), periodicFbm(x, y, 4, 5, 4)]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      expect(fbm(x, y, 5, 4)).toBe(fbm(x, y, 5, 4));
    }
  });

  it('differs between seeds and between neighbouring lattice points', () => {
    const values = new Set<number>();
    for (let i = 0; i < 64; i++) values.add(hash2(i % 8, Math.floor(i / 8), 1));
    expect(values.size).toBeGreaterThan(60);
    expect(hash2(3, 4, 1)).not.toBe(hash2(3, 4, 2));
  });

  it('is smooth: a small step changes it a little', () => {
    for (let i = 0; i < 100; i++) {
      const x = i * 0.73;
      const y = i * 0.41;
      expect(Math.abs(valueNoise(x + 0.01, y, 9) - valueNoise(x, y, 9))).toBeLessThan(0.04);
    }
  });

  it('wraps without a seam when asked to repeat', () => {
    for (let i = 0; i < 50; i++) {
      const x = i * 0.137;
      const y = i * 0.291;
      expect(periodicFbm(x + 4, y, 4, 3, 4)).toBeCloseTo(periodicFbm(x, y, 4, 3, 4), 10);
      expect(periodicFbm(x, y - 4, 4, 3, 4)).toBeCloseTo(periodicFbm(x, y, 4, 3, 4), 10);
    }
  });

  it('has a seeded generator that replays', () => {
    const a = seeded(42);
    const b = seeded(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, -3)).toBe(0);
    expect(smoothstep(0, 1, 7)).toBe(1);
  });
});

describe('projection', () => {
  it('unprojects what it projects, on both sides of the house and at any zoom', () => {
    for (const rot of [0, 1] as const) {
      for (const zoom of [0.62, 1, 1.5]) {
        const v = view(rot, zoom, 7.3, 14.1);
        for (const [gx, gy] of [[0, 0], [11, 11], [21.5, 3.25], [-4, 26]] as const) {
          const p = project(v, gx, gy);
          const g = unproject(v, p.x, p.y);
          expect(g.gx).toBeCloseTo(gx, 9);
          expect(g.gy).toBeCloseTo(gy, 9);
        }
      }
    }
  });

  it('shows the centre of the view in the middle of its rectangle', () => {
    const v = view(1, 1.22, 6.5, 12);
    const p = project(v, v.cx, v.cy);
    expect(p.x).toBeCloseTo(v.x + v.w / 2, 9);
    expect(p.y).toBeCloseTo(v.y + v.h / 2, 9);
  });

  it('lays the ground with the same matrix it projects points with', () => {
    for (const rot of [0, 1] as const) {
      const v = view(rot, 0.8, 9, 13);
      const [a, b, c, d, e, f] = groundMatrix(v);
      for (const [gx, gy] of [[0, 0], [5, 17], [22, 22], [-3.5, 8.25]] as const) {
        const p = project(v, gx, gy);
        expect(a * gx + c * gy + e).toBeCloseTo(p.x, 8);
        expect(b * gx + d * gy + f).toBeCloseTo(p.y, 8);
      }
    }
  });

  it('sees the other side as the same lot turned half a circle', () => {
    const front = view(0);
    const back = view(1);
    const centre = project(front, 11, 11);
    for (const [gx, gy] of [[3, 8], [15.5, 20], [11, 2]] as const) {
      const a = project(front, gx, gy);
      const b = project(back, gx, gy);
      expect(b.x - centre.x).toBeCloseTo(-(a.x - centre.x), 8);
      expect(b.y - centre.y).toBeCloseTo(-(a.y - centre.y), 8);
    }
  });

  it('orders what is nearer the viewer after what is further, and lower on the screen', () => {
    for (const rot of [0, 1] as const) {
      const v = view(rot);
      const far = { x: 4, y: 6 };
      const near = rot === 0 ? { x: 9, y: 12 } : { x: 1, y: 2 };
      expect(depthOf(rot, near.x, near.y)).toBeGreaterThan(depthOf(rot, far.x, far.y));
      expect(project(v, near.x, near.y).y).toBeGreaterThan(project(v, far.x, far.y).y);
    }
  });

  it('bounds everything a view shows', () => {
    const v = view(1, 0.7, 4, 19);
    const bounds = viewBounds(v);
    for (const [sx, sy] of [[v.x, v.y], [v.x + v.w, v.y], [v.x, v.y + v.h], [v.x + v.w, v.y + v.h], [v.x + v.w / 2, v.y + v.h / 2]] as const) {
      const g = unproject(v, sx, sy);
      expect(g.gx).toBeGreaterThanOrEqual(bounds.x - 1e-9);
      expect(g.gx).toBeLessThanOrEqual(bounds.x + bounds.w + 1e-9);
      expect(g.gy).toBeGreaterThanOrEqual(bounds.y - 1e-9);
      expect(g.gy).toBeLessThanOrEqual(bounds.y + bounds.h + 1e-9);
    }
  });

  it('points each camera at its own door, from the side that door is on', () => {
    const rect = { x: 12, y: 54, w: 884, h: 497 };
    expect(cameraView('portail', rect, 1.22).rot).toBe(0);
    expect(cameraView('grange', rect, 1.22).rot).toBe(0);
    expect(cameraView('arriere', rect, 1.22).rot).toBe(1);
    expect(cameraView('verger', rect, 1.22).rot).toBe(1);
    // The house is in the upper part of every feed: the approach fills the rest.
    for (const sector of SECTOR_IDS) {
      const v = cameraView(sector, rect, 1.22);
      const house = project(v, 11, 11);
      expect(house.y).toBeLessThan(rect.y + rect.h / 2);
      expect(house.y).toBeGreaterThan(rect.y - rect.h / 2);
    }
  });

  it('has distinct, shipped front and rear artwork for each yard prop and defense pose', () => {
    const [manifest] = Object.values(import.meta.glob<Record<string, { file: string }>>('../public/assets/manifest.json', { eager: true, import: 'default' }));
    const checkPair = (front: string, rear: string) => {
      const frontFile = manifest?.[front]?.file;
      const rearFile = manifest?.[rear]?.file;
      expect(frontFile, front).toBeTruthy();
      expect(rearFile, rear).toBeTruthy();
      expect(rearFile).not.toBe(frontFile);
    };
    for (const { kind } of PROPS) checkPair(propSpriteKey(kind, 0), propSpriteKey(kind, 1));
    for (const type of DEVICE_TYPE_IDS) {
      const facings = type === 'fence' ? [0, 1, 2, 3] as const : [0, 1] as const;
      for (const facing of facings) {
        for (const pose of ['resting', 'armed', 'triggered', 'broken'] as const) {
          checkPair(deviceArt(type, facing, pose, 0).key, deviceArt(type, facing, pose, 1).key);
        }
      }
    }
  });
});

describe('sprite registration through a camera change', () => {
  async function paintedContacts(art: DefenseArt, samples: readonly (readonly [x: number, y: number])[]) {
    const { data, info } = await sharp(`public/assets/sprites/${art.key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const [a, b, , d, e, f] = defensePaintMatrix(art, info.width / info.height);
    return samples.map(([x, nearY]) => {
      const alpha = (y: number) => data[(y * info.width + x) * 4 + 3] ?? 0;
      for (let y = nearY - 2; y <= nearY + 2; y++) {
        if (alpha(y) < 160 || alpha(y + 1) >= 160) continue;
        const u = (x + 0.5) * 200 / info.width, v = (y + 1) * 200 / info.height;
        return { x: (a * u + e) * (art.flip ? -1 : 1), y: b * u + d * v + f };
      }
      throw new Error(`No timber edge near (${x}, ${nearY}) in ${art.key}`);
    });
  }

  // Sample the underside of the timber at its left, near and right corners. A short
  // vertical search excludes loose springs and splinters below the broken frame.
  const spikeBases = [
    [0, 'resting',   [[13, 81], [66, 103], [113, 71]]],
    [0, 'armed',     [[3, 84],  [55, 106], [103, 73]]],
    [0, 'triggered', [[14, 78], [64, 99],  [106, 67]]],
    [0, 'broken',    [[2, 78],  [49, 94],  [93, 69]]],
    [1, 'resting',   [[16, 96], [70, 127], [118, 74]]],
    [1, 'armed',     [[15, 95], [70, 127], [117, 75]]],
    [1, 'triggered', [[16, 96], [71, 127], [118, 74]]],
    [1, 'broken',    [[18, 90], [74, 124], [118, 74]]],
  ] as const;

  it.each(spikeBases)('keeps the painted spike base on its grid axes in camera %i, pose %s', async (rot, pose, corners) => {
    for (const facing of [0, 1] as const) {
      const screen = await paintedContacts(deviceArt('spikes', facing, pose, rot), corners);
      const left = screen[0]!, near = screen[1]!, right = screen[2]!;
      expect(Math.hypot((left.x + right.x) / 2, (left.y + right.y) / 2)).toBeLessThan(2);
      const width = (right.x - left.x) * (facing === 0 ? 1 : -1);
      expect(Math.abs(width - 39)).toBeLessThan(4);
      for (const end of [left, right]) {
        const gridRise = Math.abs(near.x - end.x) * TH / TW;
        expect(Math.abs(near.y - end.y - gridRise)).toBeLessThan(1.25);
      }
    }
  });

  // Bottom tips of the two net or fence posts and the two feet under the long barrier rail.
  it.each([
    ['net', 0, 'resting', [[43, 185], [146, 158]]],
    ['net', 1, 'resting', [[50, 173], [156, 153]]],
    ['net', 0, 'armed', [[26, 183], [131, 159]]],
    ['net', 1, 'armed', [[50, 174], [156, 154]]],
    ['barrier', 0, 'resting', [[65, 161], [166, 139]]],
    ['barrier', 1, 'resting', [[47, 167], [164, 147]]],
    ['barrier', 0, 'triggered', [[51, 158], [153, 136]]],
    ['barrier', 1, 'triggered', [[38, 167], [156, 147]]],
    ['fence', 0, 'resting', [[25, 110], [149, 148]]],
    ['fence', 1, 'resting', [[22, 106], [147, 147]]],
  ] as const)('aligns the %s supports with the installed axis in camera %i, pose %s', async (type, rot, pose, ends) => {
    for (const facing of [0, 1] as const) {
      const art = deviceArt(type, facing, pose, rot);
      const screen = await paintedContacts(art, ends);
      const left = screen[0]!, right = screen[1]!;
      const slope = (type === 'fence' ? 1 : -1) * (facing === 0 ? 1 : -1) * TH / TW;
      expect(Math.abs((right.y - left.y) - (right.x - left.x) * slope)).toBeLessThan(1.25);
      // A post tip is at ground level, so its shadow and paint meet at the same pixel.
      for (const reach of [.85, yardSun(rot, .1), yardSun(rot, .5), yardSun(rot, .8)]) {
        const matrices: number[][] = [];
        const ctx = { save() {}, restore() {}, drawImage() {}, transform: (...m: number[]) => matrices.push(m) };
        castSilhouette(ctx as unknown as CanvasRenderingContext2D, { width: 40, height: 40 } as HTMLCanvasElement,
          0, 0, art.h, art.flip, 1, reach, art.foot, art.fit);
        const cast = matrices[0]!;
        if (typeof reach !== 'number') {
          expect(-cast[2]!).toBeCloseTo(reach.x);
          expect(-cast[3]!).toBeCloseTo(reach.y);
        }
        for (const tip of screen) {
          const x = tip.x * (art.flip ? -1 : 1);
          expect(Math.abs(cast[0]! * x + cast[2]! * tip.y + cast[4]! - tip.x)).toBeLessThan(1);
          expect(Math.abs(cast[1]! * x + cast[3]! * tip.y + cast[5]! - tip.y)).toBeLessThan(1);
        }
      }
    }
  });

  it('turns the barrier hatching with the installed rail while keeping its clipped square', () => {
    for (const rot of [0, 1] as const) for (const facing of [0, 1] as const) {
      const v = view(rot, 1.45, 5, 13);
      const paths: { gx: number; gy: number }[][] = [];
      const vertex = (x: number, y: number) => paths.at(-1)!.push(unproject(v, x, y));
      let clipped = -1;
      const ctx = { beginPath() { paths.push([]); }, moveTo: vertex, lineTo: vertex, closePath() {},
        clip() { clipped = paths.length - 1; }, save() {}, restore() {}, fill() {}, stroke() {} };
      drawBarrierFootprint(ctx as unknown as CanvasRenderingContext2D, v, { x: 11, y: 14 }, facing);
      expect(clipped).toBe(0);
      const corners = paths[clipped]!;
      expect(corners).toHaveLength(4);
      for (const corner of corners) {
        expect(Math.abs(corner.gx - 11.5)).toBeCloseTo(.45);
        expect(Math.abs(corner.gy - 14.5)).toBeCloseTo(.45);
      }
      for (const [start, end] of paths.slice(1)) {
        expect(end!.gx - start!.gx).toBeCloseTo(facing ? 1 : .44);
        expect(end!.gy - start!.gy).toBeCloseTo(facing ? .44 : 1);
      }
    }
  });

  it.each(['spikes', 'barrier'] as const)('scatters %s grit on the same ground after a half turn', rig => {
    const p = { kind: 'burst', rig, facing: 1, x: 8.5, y: 9.5, age: 1, life: 1 } as const;
    const landings = ([0, 1] as const).map(rot => {
      const v = view(rot, rot ? .69 : 1.45, 7.1, 10.2);
      const root = project(v, p.x, p.y);
      const offsets: { x: number; y: number }[] = [];
      const ctx = { save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, fill() {},
        scale() {}, rotate() {}, translate(x: number, y: number) { offsets.push({ x, y }); } };
      drawParticle(ctx as unknown as CanvasRenderingContext2D, v, p);
      return offsets.slice(1).map(offset => unproject(v, root.x + v.zoom * offset.x, root.y + v.zoom * offset.y));
    });
    expect(landings[0]).toHaveLength(7);
    for (const [i, point] of landings[0]!.entries()) {
      expect(landings[1]![i]!.gx).toBeCloseTo(point.gx);
      expect(landings[1]![i]!.gy).toBeCloseTo(point.gy);
    }
  });

  it('sends the net from its trap to the victim before the ropes settle, and keeps the reduced-motion catch readable', () => {
    const target = { x: 10.1, y: 7.7, nettedFor: 4, netCatch: { x: 8.5, y: 8.5, at: 20 } };
    expect(netFlightAt(target, 19.99)).toBeNull();
    expect(netFlightAt(target, 20)).toMatchObject({ x: 8.5, y: 8.5 });
    const halfway = netFlightAt(target, 20.15)!;
    expect(halfway.x).toBeCloseTo(9.3);
    expect(halfway.y).toBeCloseTo(8.1);
    expect(halfway.lift).toBeGreaterThan(35);
    expect(netWrapAt(target, 20.09, false)).toBe(0);
    expect(netWrapAt(target, 20.09, true)).toBe(1);
    expect(netWrapAt(target, 20.27, false)).toBeGreaterThan(0);
    expect(netFlightAt(target, 20.31)).toBeNull();
    expect(netWrapAt({ ...target, nettedFor: .12 }, 23, false)).toBeLessThan(.5);
    expect(netWrapAt({ ...target, nettedFor: 0 }, 24, true)).toBe(0);
  });

  it('puts the horn reach at the same world anchor and radius in reduced motion', () => {
    const frames = ([0, 1] as const).map(rot => {
      const v = view(rot, rot ? .7 : 1.4);
      const bounds: [number, number, number][] = [];
      const ctx = { beginPath() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
        ellipse(x: number, y: number, r: number) { bounds.push([x, y, r]); } };
      drawHornWaves(ctx as unknown as CanvasRenderingContext2D, v, 8.5, 9.5, 7, .8, 6, true);
      expect(bounds).toHaveLength(1);
      const [x, y, r] = bounds[0]!;
      return { ...unproject(v, x, y), radius: r / v.zoom / (Math.SQRT2 * TW / 2) };
    });
    for (const pulse of frames) {
      expect(pulse.gx).toBeCloseTo(8.5);
      expect(pulse.gy).toBeCloseTo(9.5);
      expect(pulse.radius).toBeCloseTo(7);
    }
  });

  it('keeps the working lamp glow on its leaning pole after a strike', () => {
    for (const rot of [0, 1] as const) for (const facing of [0, 1] as const) {
      const healthy = floodlightEmitter(facing, rot);
      const worn = floodlightEmitter(facing, rot, .1);
      const hit = floodlightEmitter(facing, rot, .1, .025, 1);
      const direction = (rot ? -1 : 1) * (facing ? -1 : 1);
      expect((healthy.dx - worn.dx) * direction).toBeGreaterThan(3);
      expect((worn.dx - hit.dx) * direction).toBeGreaterThan(3);
      expect(hit.lift).toBeLessThan(worn.lift);
    }
  });

  it('keeps the footprint centre under a cropped sprite when rotating a multi-cell prop', () => {
    const car = PROPS.find(p => p.kind === 'car')!;
    const planter = PROPS.find(p => p.kind === 'veg')!;
    for (const prop of [car, planter]) for (const rot of [0, 1] as const) {
      const v = view(rot, 1.47, 13.8, 9.3);
      const p = propRoot(v, prop);
      const root = unproject(v, p.x, p.y);
      expect(root.gx).toBeCloseTo(prop.x + prop.w / 2);
      expect(root.gy).toBeCloseTo(prop.y + prop.h / 2);
    }
  });

  it('puts the painted mailbox post and floodlight pole on their cell for both cameras and installation axes', async () => {
    for (const kind of ['mailbox', 'floodlight'] as const) for (const rot of [0, 1] as const) {
      const key = kind === 'mailbox' ? propSpriteKey(kind, rot) : deviceArt(kind, 0, 'armed', rot).key;
      const { data, info } = await sharp(`public/assets/sprites/${key}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const v = view(rot, 1.25);
      const p = project(v, 12.5, 19.5);
      for (const facing of [0, 1] as const) {
        const art = deviceArt('floodlight', facing, 'armed', rot);
        const foot = kind === 'mailbox' ? PROP_FEET.mailbox[rot] : art.foot;
        const flip = kind === 'floodlight' && art.flip;
        const h = (kind === 'mailbox' ? 52 : art.h) * v.zoom;
        const r = spriteRect(p, h * info.width / info.height, h, foot, flip);
        // Find the real wood at the base, rather than checking coordinates against themselves.
        const row = Math.floor(foot[1] * info.height), x = Math.floor(foot[0] * info.width);
        const alpha = (col: number) => data[(row * info.width + col) * 4 + 3]!;
        expect(alpha(x)).toBeGreaterThan(190);
        let left = x, right = x;
        while (left && alpha(left - 1) > 90) left--;
        while (right + 1 < info.width && alpha(right + 1) > 90) right++;
        const centre = (left + right + 1) / (2 * info.width);
        expect(Math.abs(r.x + r.w * (flip ? 1 - centre : centre) - p.x)).toBeLessThan(1.5);
        const light = floodlightEmitter(facing, rot);
        expect(Math.sign(light.dx)).toBe((rot ? 1 : -1) * (facing ? -1 : 1));
      }
    }
  });

  it('mounts repair targets on the four painted jambs after panning and zooming', () => {
    for (const rot of [0, 1] as const) for (const zoom of [0.62, 1.5]) {
      const v = view(rot, zoom, 10.3, 11.2), root = project(v, HOUSE_CENTER.x, HOUSE_CENTER.y);
      for (const sector of VISIBLE_DOORS[rot]) {
        const d = DOOR_OPENINGS[sector];
        const origin = houseOffset(rot, d.x + d.w / 2, d.y + d.rise / 2);
        // Two points on the upper door leaf are well away from the ground-cell fallback.
        for (const across of [-0.38, 0.38]) {
          const x = root.x + (origin.dx + d.w * across * HOUSE_PAINT_SCALE) * zoom;
          const y = root.y + (-origin.lift + (0.23 * d.h + d.rise * across) * HOUSE_PAINT_SCALE) * zoom;
          expect(pickDoor(v, x, y)).toBe(sector);
        }
      }
    }
  });

  it('carries the last stride of a real attack to each painted sill from either camera', () => {
    const sim = new NightSim(5, { ...newGame(42).yard, devices: [] }, 42);
    const checked = new Set<string>();
    for (let step = 0; step < 6000 && sim.outcome === 'ongoing' && checked.size < 4; step++) {
      sim.step(1 / 60);
      for (const e of sim.enemies) {
        if (e.action !== 'attack' || checked.has(e.target)) continue;
        const posed = doorStance(e);
        if (!posed.threshold) continue;
        const sill = THRESHOLDS[posed.threshold], opening = DOOR_OPENINGS[posed.threshold];
        // Follow the actual planted feet inward to the board. The contact falls inside the jamb,
        // at the bottom of its sloping leaf, independently of the attacker's original route cell.
        const reach = stanceReach(e);
        const x = posed.x + posed.fx * reach, y = posed.y + posed.fy * reach;
        const p = project(sill.view, x, y);
        const across = p.x - sill.sx;
        expect(Math.abs(across)).toBeLessThan(opening.w * HOUSE_PAINT_SCALE / 2);
        expect(p.y - sill.sy).toBeCloseTo(across * opening.rise / opening.w, 6);
        for (const rot of [0, 1] as const) {
          const v = view(rot, 1.47, 13.8, 9.3), pixel = project(v, x, y), root = unproject(v, pixel.x, pixel.y);
          expect(root.gx).toBeCloseTo(x, 7);
          expect(root.gy).toBeCloseTo(y, 7);
        }
        const lured = { ...e, lureDevice: 3 };
        expect(doorStance(lured)).toBe(lured);
        checked.add(posed.threshold);
      }
    }
    expect([...checked].sort()).toEqual([...SECTOR_IDS].sort());
  });
});

describe('terrain field', () => {
  it('keeps every approach clear and lets leaf litter build up toward the orchard trees', () => {
    for (const lane of Object.values(LANES)) {
      for (const cell of lane) expect(vergeCover(cell.x + 0.5, cell.y + 0.5)).toBe(0);
    }
    const shoulder = vergeCover(4.5, 9.5);
    expect(shoulder).toBeGreaterThan(0);
    expect(shoulder).toBeLessThan(1);
    for (const tree of PROPS.filter(p => p.kind === 'apple')) expect(vergeCover(tree.x + 0.5, tree.y + 0.5)).toBe(1);
  });

  // Coarser than the game's: the properties below do not depend on the resolution.
  const field = buildTerrainField(8);

  it('covers the lot and a margin of forest around it', () => {
    expect(field.origin).toBe(-FIELD_MARGIN);
    expect(field.extent).toBe(Math.max(GRID_W, GRID_H) + 2 * FIELD_MARGIN);
    expect(field.size).toBe(field.extent * 8);
  });

  it('shares every point between the terrains, with nothing missing and nothing over', () => {
    const count = field.size * field.size;
    for (let i = 0; i < count; i += 7) {
      let total = 0;
      for (const terrain of GROUND_TERRAINS) {
        const w = field.weights[terrain][i] as number;
        expect(Number.isFinite(w)).toBe(true);
        expect(w).toBeGreaterThanOrEqual(0);
        total += w;
      }
      expect(total).toBeCloseTo(1, 5);
    }
  });

  it('is the mapped terrain away from any border', () => {
    // Middle of the lawn, deep in the wood, middle of the drive, middle of the track.
    expect(weightAt(field, 'grass', 4.5, 17.5)).toBeGreaterThan(0.99);
    expect(weightAt(field, 'forest', -4, -4)).toBeGreaterThan(0.99);
    expect(weightAt(field, 'path', 11, 17)).toBeGreaterThan(0.9);
    expect(weightAt(field, 'gravel', 17.5, 12)).toBeGreaterThan(0.9);
    // The house stands on packed earth, not on a lawn.
    expect(weightAt(field, 'path', (HOUSE.x0 + HOUSE.x1 + 1) / 2, (HOUSE.y0 + HOUSE.y1 + 1) / 2)).toBeGreaterThan(0.99);
  });

  it('carries the two ways out on through the wood', () => {
    expect(groundTerrainAt(11, GRID_H + 3)).toBe('path');
    expect(groundTerrainAt(GRID_W + 3, 12)).toBe('gravel');
    expect(groundTerrainAt(-3, 12)).toBe('forest');
    expect(groundTerrainAt(11, -3)).toBe('forest');
    expect(weightAt(field, 'path', 11, GRID_H + 3)).toBeGreaterThan(0.8);
    expect(weightAt(field, 'gravel', GRID_W + 3, 12)).toBeGreaterThan(0.8);
  });

  it('frays the borders: the lawn does not stop on a ruler line', () => {
    // Along the edge of the lawn on the orchard side, the share of grass at the mapped border varies.
    const shares: number[] = [];
    for (let gy = 3; gy < 19; gy += 0.25) shares.push(weightAt(field, 'grass', 1.0, gy));
    const mean = shares.reduce((sum, v) => sum + v, 0) / shares.length;
    const spread = Math.sqrt(shares.reduce((sum, v) => sum + (v - mean) ** 2, 0) / shares.length);
    expect(spread).toBeGreaterThan(0.15);
  });

  it('gives layer opacities that stack back into the shares', () => {
    const alphas = GROUND_TERRAINS.map((terrain) => layerAlpha(field, terrain));
    const count = field.size * field.size;
    for (let i = 0; i < count; i += 11) {
      // Painted bottom to top, each layer covers what is under it by its own opacity.
      const seen = GROUND_TERRAINS.map(() => 0);
      for (let k = 0; k < GROUND_TERRAINS.length; k++) {
        const a = (alphas[k] as Float32Array)[i] as number;
        for (let under = 0; under < k; under++) seen[under] = (seen[under] as number) * (1 - a);
        seen[k] = a;
      }
      GROUND_TERRAINS.forEach((terrain, k) => expect(seen[k]).toBeCloseTo(field.weights[terrain][i] as number, 4));
    }
  });

  it('keeps tone and blend in range, and is the same every time it is built', () => {
    for (let i = 0; i < field.tone.length; i += 13) {
      expect(field.tone[i]).toBeGreaterThanOrEqual(-1);
      expect(field.tone[i]).toBeLessThanOrEqual(1);
      expect(field.blend[i]).toBeGreaterThanOrEqual(0);
      expect(field.blend[i]).toBeLessThanOrEqual(1);
    }
    const again = buildTerrainField(8);
    for (const terrain of GROUND_TERRAINS) expect(Array.from(again.weights[terrain].subarray(0, 4000))).toEqual(Array.from(field.weights[terrain].subarray(0, 4000)));
  });
});

describe('tree line', () => {
  it('stands outside the lot, in every row, on all four sides', () => {
    expect(TREES.length).toBeGreaterThan(200);
    for (const tree of TREES) {
      const inside = tree.gx >= 0 && tree.gy >= 0 && tree.gx <= GRID_W && tree.gy <= GRID_H;
      expect(inside).toBe(false);
      expect(tree.row).toBeGreaterThanOrEqual(0);
      expect(tree.row).toBeLessThan(TREE_ROWS);
      expect(tree.trait).toBeGreaterThanOrEqual(0);
      expect(tree.trait).toBeLessThan(1);
    }
    for (let row = 0; row < TREE_ROWS; row++) expect(TREES.some((tree) => tree.row === row)).toBe(true);
    expect(TREES.some((tree) => tree.gy < 0)).toBe(true);
    expect(TREES.some((tree) => tree.gy > GRID_H)).toBe(true);
    expect(TREES.some((tree) => tree.gx < 0)).toBe(true);
    expect(TREES.some((tree) => tree.gx > GRID_W)).toBe(true);
  });

  it('continues beyond every edge and paints the same trees on overlapping tiles', () => {
    for (const [x, y] of [[-25, 5], [GRID_W + 12, 5], [5, -25], [5, GRID_H + 12]] as const) {
      const full = treesIn(x, y, x + 14, y + 14);
      const overlap = treesIn(x + 3, y + 3, x + 11, y + 11);
      expect(overlap.length).toBeGreaterThan(0);
      expect(overlap).toEqual(full.filter(tree =>
        tree.gx >= x + 3 && tree.gx <= x + 11 && tree.gy >= y + 3 && tree.gy <= y + 11,
      ));
    }
  });

  it('leaves the two ways out clear', () => {
    for (const tree of TREES) expect(onTrack(tree.gx, tree.gy, 0.9)).toBe(false);
    expect(onTrack(11, GRID_H + 2)).toBe(true);
    expect(onTrack(GRID_W + 2, 12)).toBe(true);
    expect(onTrack(5, GRID_H + 2)).toBe(false);
    // Nothing on the lot itself counts as a way out: the scenery and the spawn line are untouched.
    for (const prop of PROPS) expect(onTrack(prop.x + 0.5, prop.y + 0.5)).toBe(false);
    expect(SPAWN_CELLS.arriere.every((cell) => !onTrack(cell.x + 0.5, cell.y + 0.5))).toBe(true);
  });
});
