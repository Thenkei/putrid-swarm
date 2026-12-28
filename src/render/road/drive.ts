import * as T from 'three';
import type { Cost } from '../../core/types';
import { sprite, spriteElement } from '../../engine/assets';
import { surface, rng, clamp, PI, TAU, shade, group, rod, box, bake, paint, radial } from './lib';
import { landscape, point, pitch, yaw, LENGTH } from './land';
import { wagon } from './wagon';
import type { Approach } from '../../core/journey';
import { passingWorld } from './passing-world';
import { Suspension } from './suspension';

function dashboard(cabin: HTMLImageElement) {
  const frame = surface(1280, 720, (c, w, h) => {
    c.drawImage(cabin, 0, 0, w, h);
    const hole = new Path2D(
      'M119 49 Q144 36 340 39 L1127 41 Q1262 40 1255 117 L1166 518 Q1164 533 1100 532 L1050 510 Q915 508 855 496 L584 500 Q442 494 350 505 L209 516 L155 533 L117 532 Q105 530 104 504 L78 178 Q68 75 119 49 Z',
    );
    hole.roundRect(611, 54, 270, 73, 14);
    c.globalCompositeOperation = 'destination-out';
    c.fill(hole, 'evenodd');
    // Keep the hand-painted rim and a thin layer of the original silvering.
    c.globalAlpha = 0.83;
    c.beginPath();
    c.roundRect(621, 64, 255, 54, 11);
    c.fill();
  });
  return frame;
}
function wreck(scene: T.Scene, d: number, side: number) {
  const p = group(scene, ...point(d, side * 3.82, -0.04).toArray());
  p.rotation.order = 'YXZ';
  p.rotation.y = yaw(d) + side * 0.22;
  p.rotation.x = pitch(d);
  p.rotation.z = side * -0.07;
  const rust = paint(0x824132),
    tire = paint(0x171618),
    chrome = paint(0x7d7772),
    smoke = paint(0x32353a);
  box(p, rust, 0, 0.53, 0, 1.63, 0.623, 4.14);
  box(p, smoke, 0, 1.09, 0.22, 1.48, 0.57, 2.24);
  box(p, rust, 0, 1.395, 0.2, 1.58, 0.085, 2.27);
  for (const x of [-0.744, 0.744]) {
    for (const z of [-1.34, 1.32]) rod(p, tire, 0.32, [x - 0.115, 0.299, z], [x + 0.115, 0.299, z], 18);
    for (const z of [-0.901, 0.18, 1.33]) box(p, rust, x, 1.1, z, 0.06, 0.557, 0.068);
  }
  box(p, chrome, 0, 0.419, 2.07, 1.74, 0.146, 0.1);
  box(p, tire, 0, 0.67, 2.07, 0.6, 0.11, 0.015);
  box(p, rust, 0, 1.289, -1.301, 1.618, 0.081, 1.395).rotation.x = 0.94;
  bake(p);
  shade(p, 3.8, 6.1, 0.95);
  return { p, d };
}

const images = {
  cabin: 'plate_drive_cabin',
  oak: 'forest_stands_oak',
  beech: 'forest_stands_beech',
  birch: 'forest_stands_birch',
  fir: 'forest_stands_firpair',
  pine: 'obj_trees_pine',
  shrub: 'obj_props2_bush',
  rock: 'obj_props2_rock',
  grass: 'orchard_fg_grass_b',
};

export interface RoadView {
  loot?: Cost;
  cabin: boolean;
  leaving: boolean;
  oneArm: boolean;
  day: number;
  dusk: number;
  steer: number;
  tap: number;
  stop?: { kind: Approach; distance: number };
  start: number;
}

// One offscreen context shared by the game's short drives. Never schedule a second animation loop.
let road: ReturnType<typeof createRoad> | undefined;
export function getRoad() {
  if (road) return road;
  const art: Record<string, HTMLImageElement> = {};
  for (const [key, name] of Object.entries(images)) {
    const image = spriteElement(name);
    if (!image) return;
    art[key] = image;
  }
  const canvas = document.createElement('canvas');
  if (!canvas.getContext('webgl2', { antialias: true, alpha: false })) return;
  road = createRoad(canvas, art);
  return road;
}

function createRoad(canvas: HTMLCanvasElement, art: Record<string, HTMLImageElement>) {
  const cabin = art.cabin!;
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 16 / 9, 0.06, 160);
  // A small rear camera feeds the painted mirror without a CPU pixel readback.
  const rear = new T.PerspectiveCamera(18, 255 / 54, 0.12, 145);
  const reflection = new T.WebGLRenderTarget(384, 82);
  const inset = new T.Scene(),
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const glass = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map: reflection.texture,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  glass.scale.x = -1;
  glass.position.z = -1;
  inset.add(glass);
  let mirrorClock = 1;
  const environment = landscape(scene, art);
  const land = environment.update, model = wagon(environment);
  scene.add(model.root);
  const passing = passingWorld(scene);
  const wrecks = [wreck(scene, 99, -1), wreck(scene, 261, 1), wreck(scene, 451, -1)];
  const dash = dashboard(cabin),
    r = rng(889);
  const leaves = Array.from({ length: 42 }, () => [r(), r(), r(), r()] as const);
  // The rear wheels leave a short wake in the road litter. Store release
  // points in road space so changing lanes never drags airborne leaves along.
  const wake = Array.from({ length: 14 }, (_, i) => {
    const leaf = new T.Mesh(new T.CircleGeometry(.051 + r() * .035, 5),
      new T.MeshLambertMaterial({ color: [0xb95015, 0xcb8125, 0x9a3618][i % 3]!, side: T.DoubleSide }));
    leaf.scale.y = .53;
    scene.add(leaf);
    return { leaf, birth: -1, offset: r() * 1.1, side: i % 2 ? -1 : 1, lane: 0, s: 0 };
  });
  const dustMap = radial([
    [0, '#fff'],
    [1, '#ffffff00'],
  ]);
  const dust = Array.from({ length: 20 }, () => {
    const particle = new T.Sprite(new T.SpriteMaterial({ map: dustMap, depthWrite: false, color: 0xe7bc84 }));
    scene.add(particle);
    return particle;
  });
  const forward = new T.Vector3(),
    lampPosition = new T.Vector3(), hood = new T.Vector3();
  let dist = 0,
    spin = 0,
    suspension = new Suspension(undefined, 0),
    sim = 0,
    night = 0;
  let current: RoadView | undefined;
  let quality = 1,
    low = 0,
    high = 0;
  function tick(ctx: CanvasRenderingContext2D, ui: RoadView, dt: number, speed: number) {
    if (renderer.getContext().isContextLost()) return false;
    if (current !== ui) {
      current = ui;
      model.load(ui.loot);
      for (const w of wake) w.birth = -1;
      sim = spin = 0;
      suspension = new Suspension(ui.loot, speed);
      dist = ui.start;
      mirrorClock = 1;
    }
    const target = Math.min(1600, Math.max(800, ctx.canvas.width));
    const w = Math.round((target * quality) / 16) * 16,
      h = (w / 16) * 9;
    if (canvas.width !== w) renderer.setSize(w, h, false);
    const inside = ui.cabin,
      step = dt;
    sim += step;
    dist += step * speed;
    spin -= (step * speed) / 0.331;
    const turn = (yaw(dist + 2) - yaw(dist - 2)) * .25;
    const chassis = suspension.update(step, dist, speed, ui.steer, turn);
    const { bounce, roll } = chassis;
    const s = dist,
      x = suspension.lane;
    const pos = point(s, x, 0.028),
      angle = yaw(s),
      slope = pitch(s);
    night = ui.dusk;
    const light = clamp((night - 0.42) * 3);
    model.root.position.copy(pos);
    model.root.rotation.set(slope, angle, 0, 'YXZ');
    model.root.visible = !inside;
    model.move({
      oneArm: ui.oneArm,
      angle: suspension.steering,
      spin,
      ...chassis,
      light,
    });
    passing(ui, s, sim);
    for (const { p, d } of wrecks) {
      p.position.z = -d - Math.round((s - d) / LENGTH) * LENGTH - Math.sin(yaw(d)) * (d === 261 ? 3.82 : -3.82);
      p.visible = ui.day >= 3 && Math.abs(-p.position.z - s) < 106;
    }
    const front = forward.set(0, 0, -1).applyQuaternion(model.root.quaternion);
    // The chase camera follows the road tangent. The chassis and lamps
    // follow the heading, so a lane change doesn't jerk the horizon.
    model.root.rotation.y += suspension.heading;
    const beam = hood.set(0, 0, -1).applyQuaternion(model.root.quaternion);
    const origin = lampPosition.copy(pos).addScaledVector(beam, 2.24);
    origin.y += 0.71;
    const az = angle;
    if (inside) {
      ui.leaving = false;
      camera.position.copy(pos).addScaledVector(front, 0.33);
      camera.position.y += 1.325 + bounce * 2;
      const look = point(s + 15, x, 1.0);
      look.x += ui.steer * 0.33;
      camera.lookAt(look);
      camera.rotateZ(roll * 0.57);
      camera.fov = 66;
    } else {
      const eye = point(s - 6.92, x - 1.42 + ui.steer * 0.72, 2.24 + bounce * 0.6);
      camera.position.copy(eye);
      const target = pos.clone().addScaledVector(front, 4.7);
      target.y += 1.02;
      // Emerge from the canopy at the same front three-quarter angle as the yard.
      // Swing over the shoulder, then settle into the normal chase camera.
      const orbit = ui.leaving ? 1 - T.MathUtils.smoothstep(sim, 0, 1.62) : 0;
      if (orbit > 0) {
        const shoulder = new T.Vector3(-front.z, 0, front.x);
        const crane = pos.clone().addScaledVector(shoulder, 2.84).addScaledVector(front, 1.65);
        crane.y += 8.65;
        camera.position.lerp(crane, orbit);
        // Keep clear of the vertical directly over the roof, with the wagon framed
        // until we can see the vanishing point beyond it.
        const arc = Math.sin(orbit * PI);
        camera.position.addScaledVector(shoulder, arc * 1.36);
        camera.position.y += arc * 1.39;
        target.lerp(pos.clone().addScaledVector(front, .12), 1 - (1 - orbit) ** 6);
      }
      camera.lookAt(target);
      camera.rotateZ(roll * 0.28);
      camera.fov = 48 + 11 * orbit;
    }
    camera.updateProjectionMatrix();
    land(s, az, night, origin, beam, light, ui.day);
    for (const w of wake) {
      const age = (sim + w.offset) % 1.1;
      const birth = sim - age;
      if (birth > w.birth + .01) {
        w.birth = birth;
        w.s = s - 1.52;
        w.lane = x + w.side * .76;
      }
      w.leaf.visible = !inside && birth > 0 && age < .69 && speed > 1;
      if (!w.leaf.visible) continue;
      const t = age / .69;
      const lift = 4 * t * (1 - t);
      w.leaf.position.copy(point(w.s + t * 1.1, w.lane + w.side * t * (.45 + w.offset), .045 + lift * (.17 + w.offset * .43)));
      w.leaf.rotation.set(PI / 2 + lift * Math.sin(t * 11), lift * 2, t * 7 * w.side);
    }
    dust.forEach((v, i) => {
      v.visible = !inside && speed > 0.1;
      if (!v.visible) return;
      const a = (sim * 1.65 + i * 0.37) % 1;
      v.position.copy(point(s - 1.6 - a * speed * 0.42, x + (i % 2 ? 1 : -1) * (0.78 + a * 0.56), 0.1 + a * 0.42));
      v.scale.setScalar(0.32 + a * 1.34);
      v.material.opacity = (1 - a) * 0.22 * (1 - 0.79 * night) * Math.min(speed / 10, 1);
    });
    if (inside && quality > 0.81) {
      mirrorClock += dt;
      if (mirrorClock >= 1 / 20) {
        mirrorClock = 0;
        rear.position.copy(pos).addScaledVector(front, -2.16);
        rear.position.y += 1.38;
        rear.lookAt(point(s - 14, x, 0.54));
        land(s, az + PI, night, origin, beam, light, ui.day);
        renderer.setRenderTarget(reflection);
        renderer.render(scene, rear);
        renderer.setRenderTarget(null);
        land(s, az, night, origin, beam, light, ui.day);
      }
    } else mirrorClock = 1;
    renderer.render(scene, camera);
    if (inside && quality > 0.81) {
      const k = canvas.width / 1280;
      renderer.autoClear = false;
      renderer.setViewport(619 * k, 600 * k, 259 * k, 58 * k);
      renderer.render(inset, lens);
      renderer.setViewport(0, 0, canvas.width, canvas.height);
      renderer.autoClear = true;
    }
    if (dt > 0 && dt < 0.3) {
      low = dt > 0.039 ? low + 1 : Math.max(0, low - 1);
      high = dt < 0.021 ? high + 1 : 0;
      if (low > 24 && quality > 0.68) {
        quality -= 0.17;
        low = 0;
      }
      if (high > 240 && quality < 0.99) {
        quality += 0.17;
        high = 0;
      }
    }
    ctx.drawImage(canvas, 0, 0, 1280, 720);
    overlay(ctx, inside, ui.oneArm, ui.tap);
    return true;
  }
  function overlay(c: CanvasRenderingContext2D, inside: boolean, oneArm: boolean, tap: number) {
    for (const [x, y, a, b] of leaves) {
      const t = (sim * (0.09 + 0.13 * b) + a) % 1;
      const k = 2 + t * t * 9;
      c.save();
      c.translate(1280 * x + (x - 0.5) * t * t * 800 + Math.sin(a * 80 + t * 7) * 35, y * 190 + 550 * t);
      c.rotate(a * 97 + t * 9);
      c.fillStyle = ['#b34516', '#f5a640', '#783810', '#e6bb47'][Math.floor(b * 4)]!;
      c.globalAlpha = Math.sin(t * PI) * 0.86;
      c.beginPath();
      c.ellipse(0, 0, k, k * (0.13 + 0.28 * Math.abs(Math.cos(t * 9))), 0, 0, TAU);
      c.fill();
      c.restore();
    }
    if (inside) {
      c.save();
      if (quality <= 0.81)
        c.drawImage(
          cabin,
          (621 * cabin.width) / 1280,
          (64 * cabin.height) / 720,
          (255 * cabin.width) / 1280,
          (54 * cabin.height) / 720,
          621,
          64,
          255,
          54,
        );
      if (night > 0.01) c.filter = 'brightness(' + (1 - 0.55 * night) + ')';
      c.drawImage(dash, 0, 0);
      wheelGrip(c, suspension.steering, oneArm, tap);
      c.restore();
    }
  }
  return tick;
}

// The painted dash includes the wheel rim. Its leather binding and Hugo's
// grips share a pivot, leaving the instruments and windshield fixed.
export function wheelGrip(c: CanvasRenderingContext2D, steering: number, oneArm: boolean, tap: number) {
  const grip = sprite('radio_hands_dial');
  c.save();
  c.translate(333, 866);
  c.rotate(-steering * 1.65);
  c.fillStyle = '#381f10';
  c.fillRect(-10, -276, 20, 36);
  c.fillStyle = '#be8751';
  c.fillRect(-8, -276, 16, 32);
  c.fillStyle = '#f2cb8e';
  c.fillRect(-8, -273, 16, 4);
  if (grip) for (const side of [-1, 1]) {
    if (oneArm && side < 0) continue;
    c.save();
    c.rotate(side * (oneArm ? .43 : .65));
    c.translate(0, -258 + (side > 0 ? 11 * tap : 0));
    c.scale(side, 1);
    c.rotate(-.8 + side * steering * 1.1);
    const h = 87 * grip.h / grip.w;
    c.drawImage(grip.img, -36, -37, 87, h);
    c.restore();
  }
  c.restore();
}
