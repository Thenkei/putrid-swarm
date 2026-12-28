import { beforeAll, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { carDepartureShot, departingCar, drawDepartingCar, wagonFrame } from '../src/render/car-departure';
import { FORWARD_START, REVERSE_SECONDS } from '../src/core/car-path';
import sweep from '../src/render/wagon-turn.json';
import { wagonDetails } from '../src/render/wagon-details';
import { roadSuspension } from '../src/render/country-road';
import { drawForest, drawStand, projectStand } from '../src/render/forest';
import { depthOf, project, type Rot, type View } from '../src/render/projection';
import { DEPTH_SORTED_TREES, treesIn, type Tree } from '../src/render/scenery';
import type { Drawable } from '../src/render/world';

type Point = { x: number; y: number };
type Matrix = [number, number, number, number, number, number];
const id = (): Matrix => [1, 0, 0, 1, 0, 0];
function compose([a,b,c,d,e,f]: Matrix, [A,B,C,D,E,F]: Matrix): Matrix {
  return [a*A+c*B, b*A+d*B, a*C+c*D, b*C+d*D, a*E+c*F+e, b*E+d*F+f];
}
const map = ([a,b,c,d,e,f]: Matrix, x: number, y: number): Point => ({ x: a*x+c*y+e, y: b*x+d*y+f });

interface Image { key?: string; width: number; height: number; draws?: Draw[] }
interface Draw { image: Image; matrix: Matrix; op: string; source: [number, number, number, number] }
class Surface implements Image {
  width = 300; height = 150; draws: Draw[] = [];
  private m = id();
  private stack: [Matrix, string][] = [];
  globalCompositeOperation = 'source-over'; globalAlpha = 1;
  getContext() { return this; }
  getTransform() { return { a: this.m[0], d: this.m[3], e: this.m[4], f: this.m[5] }; }
  save() { this.stack.push([this.m, this.globalCompositeOperation]); }
  restore() { [this.m, this.globalCompositeOperation] = this.stack.pop()!; }
  transform(...m: Matrix) { this.m = compose(this.m, m); }
  setTransform(...m: Matrix) { this.m = m; }
  translate(x: number, y: number) { this.transform(1,0,0,1,x,y); }
  scale(x: number, y: number) { this.transform(x,0,0,y,0,0); }
  beginPath() {} arc() {} fill() {} rect() {} clip() {} fillRect() {}
  createRadialGradient() { return { addColorStop() {} }; }
  createLinearGradient() { return { addColorStop() {} }; }
  clearRect() { this.draws.length = 0; }
  drawImage(image: Image, ...args: number[]) {
    let sx = 0, sy = 0, sw = image.width, sh = image.height;
    if (args.length === 8) [sx, sy, sw, sh] = args.splice(0, 4) as [number, number, number, number];
    const [x, y, w = sw, h = sh] = args as [number, number, number?, number?];
    this.draws.push({ image, op: this.globalCompositeOperation, source: [sx, sy, sw, sh],
      matrix: compose(this.m, [w/sw, 0, 0, h/sh, x-sx*w/sw, y-sy*h/sh]) });
  }
  get ctx() { return this as unknown as CanvasRenderingContext2D; }
}
const sprites = vi.hoisted(() => new Map<string, { w: number; h: number; footX?: number; footY?: number; img: Image }>());
const unavailable = vi.hoisted(() => ({ stands: false }));
vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => unavailable.stands && key.startsWith('forest_stands') ? undefined : sprites.get(key) }));
vi.mock('../src/render/shadows', () => ({ castShadow() {}, contactShadow() {} }));
const pixels = new Map<string, Uint8Array>();
beforeAll(async () => {
  for (const [key, entry] of Object.entries(manifest).filter(([k]) => k.startsWith('forest_stands') || k.startsWith('obj_trees') ||
    ['wagon_board', 'wagon_cabin_one_arm', 'car_turn_sweep', 'wagon_tyres'].includes(k))) {
    sprites.set(key, { ...entry, img: { key, width: entry.w, height: entry.h } });
    pixels.set(key, await sharp('public/assets/' + entry.file).ensureAlpha().raw().toBuffer());
  }
});

const views = [0, 1] as const;
const view = (rot: Rot, x: number, y: number): View => ({ rot, cx: x, cy: y, zoom: rot ? 1.72 : .83, x: 0, y: 0, w: 700, h: 380 });
const alpha = (key: string, x: number, y: number) => pixels.get(key)![(Math.floor(y) * sprites.get(key)!.w + Math.floor(x)) * 4 + 3] ?? 0;

describe('the woodland fringe', () => {
  it.each([
    ['fir', [150,411], [138,411]], ['firpair', [146,412], [152,411]],
    ['beech', [177,411], [193,411]], ['birch', [201,410], [201,411]],
    ['oak', [224,408], [247,409]], ['coppice', [213,368], [243,371]],
  ] as const)('keeps the %s root at its planting point through wind and brush', (species, front, back) => {
    for (const rot of views) for (const flip of [false, true]) for (const height of [45, 175]) {
      const tree: Tree = { gx: 2.8, gy: -1.6, key: `forest_stands_${species}`, h: height, row: 0, trait: .78, flip };
      const v = view(rot, 3.5, .8), root = project(v, tree.gx, tree.gy), stand = projectStand(v, tree)!;
      const [x, y] = flip !== (rot === 1) ? back : front;
      expect(alpha(stand.key, x, y)).toBeGreaterThan(150);
      expect(Math.abs((root.y - (stand.y - stand.h)) / v.zoom - height)).toBeLessThan(.01);
      for (const part of [0, rot ? -.23 : .23]) {
        const c = new Surface(); drawStand(c.ctx, stand, rot ? -.031 : .031, 1, part);
        const bark = map(c.draws[0]!.matrix, x + .5, y + .5);
        expect(Math.hypot(bark.x - root.x, bark.y - root.y) / v.zoom).toBeLessThan(1);
      }
    }
  });

  it('registers the optional oak and pine paintings to the bark when both stand faces are unavailable', () => {
    unavailable.stands = true;
    try {
      for (const [species, x, y] of [['fir',121,404], ['oak',212,398]] as const) for (const rot of views) {
        const tree: Tree = { gx: 3, gy: -1, key: `forest_stands_${species}`, h: 165, row: 0, trait: .42, flip: false };
        const v = view(rot, 3, -1), stand = projectStand(v, tree)!;
        expect(alpha(stand.key, x, y)).toBeGreaterThan(150);
        const c = new Surface(); drawStand(c.ctx, stand, rot ? -.03 : .03, 1, -.18);
        const p = map(c.draws[0]!.matrix, x, y);
        expect(Math.hypot(p.x - stand.rootX, p.y - stand.rootY) / v.zoom).toBeLessThan(1);
      }
    } finally { unavailable.stands = false; }
  });

  it.each([
    [0, 28.428, 12.904, 30.500, 14.251], [1, 26.640, 7.566, 26.097, 6.200],
  ] as const)('sorts the mature beech in front of its roadside neighbour in view %s', (rot, gx, gy, nx, ny) => {
    vi.stubGlobal('document', { createElement: () => new Surface() });
    try {
      const fringe = DEPTH_SORTED_TREES.find(t => Math.hypot(t.gx - gx, t.gy - gy) < .01)!;
      const near = treesIn(nx - .01, ny - .01, nx + .01, ny + .01)[0]!;
      const v = view(rot, gx, gy), n = projectStand(v, near)!;
      const c = new Surface(), foreground: Drawable[] = [];
      drawForest(c.ctx, v, .8, foreground);
      const depth = depthOf(rot, near.gx, near.gy);
      const draws = foreground.filter(d => d.depth === depth);
      expect(draws.length).toBeGreaterThan(0);
      expect(depth).toBeGreaterThan(depthOf(rot, fringe.gx, fringe.gy));
      c.draws.length = 0;
      for (const item of draws) item.draw();
      const faces: Matrix[] = [];
      function visit(image: Image, m: Matrix) {
        if (image.key === n.key) faces.push(m);
        for (const draw of image.draws ?? []) visit(draw.image, compose(m, draw.matrix));
      }
      visit(c, id());
      const art = sprites.get(n.key)!, bark = [art.w * n.foot[0], art.h * n.foot[1]] as const;
      expect(alpha(n.key, ...bark)).toBeGreaterThan(150);
      expect(faces.some(m => {
        const p = map(m, ...bark);
        return Math.hypot(p.x - n.rootX, p.y - n.rootY) < .01;
      })).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  const angles = sweep.angles.map(degrees => degrees + 45);
  const stripHeight = (sweep.height-sweep.tyreTop)*sweep.resolution;
  const stripWidth = sweep.width*sweep.resolution;

  it('keeps the lamps on the painted lenses and the grille moving in one direction', () => {
    expect(angles).toHaveLength(48);
    let previous = -Infinity;
    for (const [i,tag] of sweep.tags.entries()) {
      const { head, tail } = wagonDetails[tag]!;
      const [x,y,k] = (sweep.places as Record<string, number[]>)[tag]! as [number,number,number];
      const surface = (u:number,v:number) => alpha('car_turn_sweep',
        (i%sweep.columns*sweep.width+x+k*u)*sweep.resolution,
        (Math.floor(i/sweep.columns)*sweep.height+y+k*v)*sweep.resolution);
      for (const [u,v] of head) expect(surface(u,v),tag).toBeGreaterThan(220);
      if (tail) for (const v of [tail[1],tail[4]]) expect(surface(tail[0],v),tag).toBeGreaterThan(220);
      const grille=x+k*(head[0][0]+head[1][0])/2;
      expect(grille,tag).toBeGreaterThan(previous);
      if (i) expect(grille-previous,tag).toBeLessThan(12);
      previous=grille;
    }
  });

  it('keeps contact shadows at the tread through both steering locks', () => {
    expect(sweep.contacts).toHaveLength(sweep.hubs.length);
    for (const [pose,contacts] of sweep.contacts.entries()) {
      expect(contacts.length).toBeGreaterThanOrEqual(2);
      expect(contacts.length).toBeLessThanOrEqual(3);
      for (const [x,y] of contacts) {
        const px=pose%sweep.columns*stripWidth+x!*sweep.resolution;
        const py=Math.floor(pose/sweep.columns)*stripHeight+(y!-sweep.tyreTop)*sweep.resolution;
        expect(alpha('wagon_tyres',px,py-3),String(pose)).toBeGreaterThan(120);
        expect(alpha('wagon_tyres',px,py+3),String(pose)).toBeLessThan(120);
      }
    }
  });

  it('checks behind before reversing and settles on the road with the load on the rear springs', () => {
    const reverse = carDepartureShot(false)!;
    const forward = carDepartureShot(true,'forward')!;
    const glance = departingCar(reverse,reverse.rollAt,0);
    const ahead = departingCar(forward,forward.rollAt,0);
    if (glance.kind!=='driving' || ahead.kind!=='driving') throw Error('Expected the driver');
    expect(glance.lookBack).toBe(1);
    expect(ahead.lookBack).toBe(0);
    for (const outbound of [true,false]) {
      expect(roadSuspension(70,0,outbound).shake).toBe(0);
      expect(Math.abs(roadSuspension(70,0,outbound).pitch)).toBe(0);
      expect(roadSuspension(70,4.8,outbound).pitch*(outbound ? 1 : -1)).toBeGreaterThan(0);
      const paint=(load:number)=>{
        const surface=new Surface();
        drawDepartingCar(surface.ctx,{...glance,yaw:outbound ? -Math.PI/2 : 0},
          {x:0,y:0},sweep.unit,{load,mud:0,scratches:0,wet:0});
        const body=surface.draws.find(d=>d.image.key==='car_turn_sweep')!;
        const rear=sweep.hubs[wagonFrame(outbound ? -Math.PI/2 : 0)]![outbound ? 0 : 1]!;
        const y=map(body.matrix,body.source[0]+rear[0]!*sweep.resolution,body.source[1]+rear[1]!*sweep.resolution).y;
        return { y, tyres:surface.draws.filter(d=>d.image.key==='wagon_tyres') };
      };
      const empty=paint(0), loaded=paint(1);
      expect(loaded.tyres).toEqual(empty.tyres);
      expect(loaded.y-empty.y).toBeGreaterThan(4);
    }
  });

  it.each(angles)('keeps the painted rims centred while rolling in either direction at %s degrees', angle => {
    const shot = carDepartureShot(false)!;
    const car = departingCar(shot, shot.rollAt, 0);
    if (car.kind !== 'driving') throw Error('Driver must be seated');
    const yaw = -angle*Math.PI/180, frame = wagonFrame(yaw);
    expect(sweep.angles[frame]).toBe(angle-45);
    const hubs = sweep.hubs[frame]!;
    const paint = (distance: number) => {
      const surface = new Surface();
      drawDepartingCar(surface.ctx, { ...car, steer: 0, distance, yaw }, { x: 0, y: 0 }, sweep.unit);
      return surface.draws.filter(draw => draw.image.key === 'wagon_tyres');
    };
    const [base,...discs] = paint(0);
    expect(discs.length).toBe(hubs.length);
    expect(base!.source).toEqual([frame%sweep.columns*stripWidth,Math.floor(frame/sweep.columns)*stripHeight,stripWidth,stripHeight]);
    for (const direction of [-1,1]) {
      const [tyres,...rolling] = paint(direction*.30*Math.PI/2);
      expect(tyres).toEqual(base);
      for (const [j,draw] of rolling.entries()) {
        const [x,y,rx,ry,m] = hubs[j]! as [number,number,number,number,number];
        const cx = base!.source[0]+x*sweep.resolution;
        const cy = base!.source[1]+(y-sweep.tyreTop)*sweep.resolution;
        expect(alpha('wagon_tyres',cx,cy)).toBeGreaterThan(220);
        const here = map(draw.matrix,cx,cy), rest = map(base!.matrix,cx,cy);
        expect(here.x).toBeCloseTo(rest.x,8);
        expect(here.y).toBeCloseTo(rest.y,8);
        const mark = map(draw.matrix,cx+rx*sweep.resolution,cy+rx*m*sweep.resolution);
        expect(mark.x).toBeCloseTo(rest.x,8);
        expect(mark.y-rest.y).toBeCloseTo(ry*direction*Math.sign(angle-45),8);
      }
    }
  });

  it.each(angles)('keeps visible rubber on both sides at %s degrees with no cut atlas edges', angle => {
    const frame = angles.indexOf(angle), ox=frame%sweep.columns*stripWidth;
    const oy=Math.floor(frame/sweep.columns)*stripHeight;
    const tyre = (x:number,y:number) => alpha('wagon_tyres',ox+x,oy+y);
    // A front wheel can straddle the centreline. Sample both actual hubs,
    // or the two sides of the bumper when looking directly into the tread.
    const hubs = sweep.hubs[frame]!;
    const windows = hubs.length ? hubs.map(hub => Math.round(hub[0]!*sweep.resolution)) : [184,392];
    for(const centre of windows) {
      let bottom=-1;
      const radius=hubs.length ? 39 : 64;
      const start=centre-radius, end=centre+radius;
      for(let y=stripHeight-1;y>=0 && bottom<0;y--)for(let x=start;x<end;x++){
        if(tyre(x,y)>127){bottom=y;break;}
      }
      expect(bottom).toBeGreaterThan(stripHeight*.32);
      expect(bottom).toBeLessThan(stripHeight-2);
      let tread=0;
      for(let x=start;x<end;x++)if(tyre(x,bottom-4)>127)tread++;
      expect(tread).toBeGreaterThan(10);
    }
    let cut=0;
    for(let x=0;x<stripWidth;x++)cut+=tyre(x,0);
    expect(cut).toBe(0);
  });

  it('falls back when the wheels or the required cabin variant are missing', () => {
    for (const key of ['wagon_tyres', 'wagon_cabin_one_arm']) {
      const art = sprites.get(key)!;
      sprites.delete(key);
      try {
        expect(carDepartureShot(true)).toBeNull();
        expect(Boolean(carDepartureShot(false))).toBe(key !== 'wagon_tyres');
      } finally {
        sprites.set(key, art);
      }
    }
  });

  it.each(angles)('keeps the knotted sleeve registered to the cabin at %s degrees', angle => {
    const paint = (oneArm: boolean) => {
      const shot = carDepartureShot(oneArm)!;
      const car = departingCar(shot, shot.rollAt, 0);
      if (car.kind !== 'driving') throw Error('Driver must be seated');
      const surface = new Surface();
      drawDepartingCar(surface.ctx, { ...car, yaw: -angle * Math.PI / 180, pitch: .02, shake: .3 },
        { x: 310, y: 180 }, 225);
      return surface.draws;
    };
    const key = 'wagon_cabin_one_arm';
    expect(paint(false).some(d => d.image.key === key)).toBe(false);
    const draws = paint(true);
    const overlay = draws.find(d => d.image.key === key)!;
    const body = draws.find(d => d.image.key === 'car_turn_sweep')!;
    const [x,y,w,h] = overlay.source;
    const origin = map(overlay.matrix, x, y);
    const target = map(body.matrix, body.source[0] + sweep.cabin.x * sweep.resolution,
      body.source[1] + sweep.cabin.y * sweep.resolution);
    expect(Math.hypot(origin.x - target.x, origin.y - target.y)).toBeLessThan(.001);
    let ink = 0, margin = Infinity;
    for (let j = y; j < y+h; j++) for (let i = x; i < x+w; i++) {
      if (alpha(key, i, j) <= 127) continue;
      ink++;
      margin = Math.min(margin, j-y, i-x, x+w-1-i, y+h-1-j);
    }
    // Filtering at the edge of a cropped sleeve must never pick up the next pose.
    expect(margin).toBeGreaterThan(1);
    expect(ink).toBeGreaterThan(50);
    expect(ink).toBeLessThan(w*h*.1);
  });

  it('changes lock without changing the body, sleeve or rear wheel during the gear change', () => {
    const shot=carDepartureShot(true)!;
    const car=departingCar(shot,shot.rollAt,0);
    if(car.kind!=='driving')throw Error('Driver must be seated');
    const paint=(steer:number,yaw=-65*Math.PI/180)=>{
      const surface=new Surface();
      drawDepartingCar(surface.ctx,{...car,steer,yaw},{x:0,y:0},112);
      return surface.draws;
    };
    const straight=paint(0), locked=paint(.45);
    const body=(draws:Draw[])=>draws.filter(d=>d.image.key!=='wagon_tyres');
    expect(body(straight)).toEqual(body(locked));
    const atRest=straight[0]!,turned=locked[0]!;
    expect(atRest.source).not.toEqual(turned.source);
    const layer=pixels.get('wagon_tyres')!, width=manifest.wagon_tyres.w;
    const difference=(from:number,to:number)=>{
      let sum=0;
      for(let y=0;y<stripHeight;y++)for(let x=from;x<to;x++){
        const opacity=(d:Draw)=>layer[((y+d.source[1])*width+d.source[0]+x)*4+3]!;
        sum+=Math.abs(opacity(atRest)-opacity(turned));
      }
      return sum;
    };
    expect(difference(0,180)).toBe(0);
    expect(difference(190,260)).toBeGreaterThan(10000);
    const nose=-Math.PI/4;
    expect(paint(.4,nose)[0]!.matrix[0]).toBe(-paint(-.4,nose)[0]!.matrix[0]);
    expect(body(paint(.4,nose))).toEqual(body(paint(-.4,nose)));
  });

  it('keeps the wheels on the ground while the engine and suspension move the body', () => {
    const shot = carDepartureShot(false)!;
    const car = departingCar(shot, shot.rollAt, 0);
    if (car.kind !== 'driving') throw Error('Driver must be seated');
    const paint = (shake: number, pitch: number) => {
      const surface = new Surface();
      drawDepartingCar(surface.ctx, { ...car, shake, pitch }, { x: 320, y: 210 }, 220);
      return surface.draws;
    };
    const tyres = (draws: Draw[]) => draws.filter(d => d.image.key === 'wagon_tyres');
    const body = (draws: Draw[]) => draws.find(d => d.image.key === 'car_turn_sweep')!.matrix;
    const rest = paint(0, 0);
    expect(tyres(rest)).toHaveLength(3);
    for (const moving of [paint(1, 0), paint(0, -.024)]) {
      expect(tyres(moving)).toEqual(tyres(rest));
      expect(body(moving)).not.toEqual(body(rest));
    }
  });

  it('turns the wagon about one ground mount at a constant scale, including while braking', () => {
    const shot = carDepartureShot(false)!, height = 112, root = { x: 371, y: 209 };
    const frames = new Set<number>();
    for (let tick = 0; tick <= (shot.duration - shot.rollAt) * 60; tick++) {
      const roll = tick / 60;
      const car = departingCar(shot, shot.rollAt + roll, 1);
      if (car.kind !== 'driving') throw Error('Driver must be seated');
      if (roll > REVERSE_SECONDS && roll < FORWARD_START) expect(car.brake).toBe(1);
      if (roll > FORWARD_START + .1 || roll < REVERSE_SECONDS - .33) expect(car.brake).toBe(0);
      const surface = new Surface();
      drawDepartingCar(surface.ctx, car, root, height);
      const m = surface.draws.find(draw => draw.image.key === 'car_turn_sweep')!.matrix;
      expect(m[0]).toBeCloseTo(m[3], 10);
      expect(m[1]).toBeCloseTo(-m[2], 10);
      expect(Math.hypot(m[0], m[1])).toBeCloseTo(height / (sweep.unit * sweep.resolution), 10);
      const frame = wagonFrame(car.yaw);
      frames.add(frame);
      const mount = map(m, (frame % sweep.columns * sweep.width + sweep.pivot[0]!) * sweep.resolution,
        (Math.floor(frame / sweep.columns) * sweep.height + sweep.pivot[1]!) * sweep.resolution);
      expect(mount.x).toBeCloseTo(root.x, 8);
      expect(mount.y).toBeCloseTo(root.y, 8);
    }
    for (const angle of angles.filter(a => a<=90)) expect(frames.has(angles.indexOf(angle))).toBe(true);
  });

  it.each([
    [3.15, 28.294, 17.667],
    [3.70, 30.500, 14.251],
  ] as const)('keeps the departing wagon behind the foreground branches %s seconds after rolling', (roll, gx, gy) => {
    vi.stubGlobal('document', { createElement: () => new Surface() });
    try {
      const shot = carDepartureShot(false)!, time = shot.rollAt + roll;
      const car = departingCar(shot, time, .5), p = car.position;
      const v: View = { ...view(0, p.x, p.y), zoom: 1 }, root = project(v, p.x, p.y);
      const tree = treesIn(gx - .01, gy - .01, gx + .01, gy + .01)[0]!, stand = projectStand(v, tree)!;
      const c = new Surface(), foreground: Drawable[] = [];
      drawForest(c.ctx, v, time, foreground);
      const depth = depthOf(0, tree.gx, tree.gy);
      expect(foreground.some(item => item.depth === depth)).toBe(true);
      expect(depth).toBeGreaterThan(depthOf(0, p.x, p.y) + .4);
      c.draws.length = 0;
      drawDepartingCar(c.ctx, car, root, 112);
      let overlapping = 0;
      // Test the actual visible silhouettes, including the direction of the tree.
      const art = sprites.get(stand.key)!;
      const scale = 112 / sweep.unit;
      const left = Math.max(stand.x - stand.w/2, root.x - sweep.pivot[0]! * scale);
      const right = Math.min(stand.x + stand.w/2, root.x + (sweep.width - sweep.pivot[0]!) * scale);
      const top = Math.max(stand.y - stand.h, root.y - sweep.pivot[1]! * scale);
      const bottom = Math.min(stand.y, root.y + (sweep.height - sweep.pivot[1]!) * scale);
      for (let x = Math.floor(left)+.5; x < right; x++) for (let y = Math.floor(top)+.5; y < bottom; y++) {
        const leafX = ((stand.mirror ? -1 : 1) * (x - stand.x) / stand.w + .5) * art.w;
        const leafY = (y - stand.y + stand.h) * art.h / stand.h;
        if (leafX < 0 || leafX >= art.w || leafY < 0 || leafY >= art.h || alpha(stand.key, leafX, leafY) <= 160) continue;
        const wagonInk = c.draws.some(({ matrix: [a,b,k,d,e,f], source, image }) => {
          const u = ((x-e)*d - (y-f)*k) / (a*d-b*k), v = ((y-f)*a - (x-e)*b) / (a*d-b*k);
          const [sx, sy, sw, sh] = source;
          return u >= sx && u < sx+sw && v >= sy && v < sy+sh && alpha(image.key!, u, v) > 160;
        });
        if (wagonInk) overlapping++;
      }
      expect(overlapping).toBeGreaterThan(10);
    } finally { vi.unstubAllGlobals(); }
  });
});
