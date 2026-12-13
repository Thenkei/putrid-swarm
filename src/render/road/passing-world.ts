import * as T from 'three';
import { sprite } from '../../engine/assets';
import gait from '../mob-gaits.json';
import type { RoadView } from './drive';
import { LENGTH, point, pitch, yaw } from './land';
import { bake, box, flat, grain, group, mesh, paint, radial, rng, rod, shade, surface, texture } from './lib';

function place(p: T.Object3D, d: number, x: number, height = 0.013) {
  p.position.copy(point(d, x, height));
  p.rotation.set(pitch(d), yaw(d), 0, 'YXZ');
}

function masonry(roof: boolean) {
  return texture(
    surface(512, 384, (c, w, h) => {
      const random = rng(391);
      c.fillStyle = roof ? '#49231b' : '#89684d';
      c.fillRect(0, 0, w, h);
      const step = roof ? 23 : 31;
      for (let i = 0; i < 18; i++)
        for (let x = -random() * 60; x < w; ) {
          const size = roof ? 37 : 30 + random() * 64;
          c.fillStyle = roof ? ['#a9522e', '#874025', '#703622', '#bf6d3e'][i % 4]! : '#e4c49a';
          c.fillRect(x, i * step, size - 2, step - 1);
          c.fillStyle = 'rgba(65,30,10,' + random() * 0.23 + ')';
          c.fillRect(x, i * step, size, step);
          c.fillStyle = '#ffdec642';
          c.fillRect(x, i * step, size - 1, 2);
          x += size;
        }
      const shade = c.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, '#2d1f17ca');
      shade.addColorStop(0.21, '#2d1f1700');
      shade.addColorStop(0.8, '#2d1f1712');
      shade.addColorStop(1, '#29170c92');
      c.fillStyle = shade;
      c.fillRect(0, 0, w, h);
      grain(c, 50);
    }),
  );
}

// The same farm on the bend each morning. Empty the windows before the fire.
function farm(scene: T.Scene) {
  const root = group(scene);
  const wall = paint(0xffffff, masonry(false)),
    tile = paint(0xffffff, masonry(true)),
    frame = paint(0x483226);
  const glass = flat(0xffbf6c);
  const sage = paint(0x516253);
  const gable = new T.Shape();
  gable.moveTo(-3.5, 4.35);
  gable.lineTo(0, 6.45);
  gable.lineTo(3.5, 4.35);
  for (const z of [-3, 3]) mesh(root, new T.ShapeGeometry(gable), paint(0x866043), 0, 0, z);
  for (const sign of [-1, 1]) {
    box(root, frame, sign * 3.48, 2.2, 3.04, 0.18, 4.4, 0.15);
    box(root, frame, sign * 1.94, 5.25, 3.45, 4.66, 0.25, 0.13).rotation.z = -sign * 0.53;
  }
  box(root, frame, 0, 4.32, 3.02, 7.17, 0.23, 0.22);
  box(root, frame, 0, 2.36, 3.02, 7.17, 0.17, 0.22);
  box(root, frame, 0, 5.22, 3.02, 0.92, 1.14, 0.18);
  box(root, glass, 0, 5.22, 3.14, 0.62, 0.85, 0.1);
  box(root, wall, 0, 2.2, 0, 7, 4.4, 6);
  for (const sign of [-1, 1]) {
    box(root, tile, sign * 1.94, 5.38, 0, 4.6, 0.2, 7).rotation.z = -sign * 0.53;
    box(root, frame, sign * 3.48, 4.22, 0, 0.4, 0.18, 7);
  }
  box(root, frame, 1.8, 5.6, 1.75, 0.7, 2.8, 0.7);
  const boards = group(root);
  for (const x of [-2, 0, 2])
    for (const y of [1.32, 3.37]) {
      if (!x && y < 2) {
        box(root, sage, x, 1.08, 3.01, 1.23, 2.22, 0.16);
        box(root, frame, x, 0.2, 3.37, 1.55, 0.29, 0.8);
        box(root, frame, x, 1.42, 3.14, 0.8, 0.82, 0.08);
        continue;
      }
      box(root, frame, x, y - 0.76, 3.12, 1.4, 0.15, 0.4);
      for (const dir of [-1, 1]) box(root, sage, x + dir * 0.77, y, 3.03, 0.31, 1.55, 0.08);
      box(root, frame, x, y, 3.01, 1.16, 1.53, 0.1);
      box(root, glass, x, y, 3.08, 0.94, 1.29, 0.1);
      box(root, frame, x, y, 3.15, 0.09, 1.35, 0.04);
      box(root, frame, x, y + 0.18, 3.15, 1, 0.08, 0.04);
      if (y < 2)
        for (const dy of [-0.32, 0.32]) box(boards, frame, x, y + dy, 3.22, 1.6, 0.24, 0.1).rotation.z = 0.18 * dy * x;
    }
  bake(boards);
  bake(root);
  const smoke = radial([
    [0, '#fff'],
    [0.47, '#ffffff8d'],
    [1, '#ffffff00'],
  ]);
  const plume = Array.from({ length: 14 }, () => {
    const cloud = new T.Sprite(
      new T.SpriteMaterial({ map: smoke, color: 0x302722, transparent: true, depthWrite: false }),
    );
    root.add(cloud);
    return cloud;
  });
  return (day: number, t: number, d: number) => {
    place(root, d, -13, -0.23);
    root.rotation.set(0, yaw(d) + 0.82, 0);
    boards.visible = day >= 4;
    glass.color.set(day <= 2 ? 0xffbe71 : day === 5 ? 0xff650b : 0x251e1a);
    if (day === 5) glass.color.multiplyScalar(0.81 + 0.14 * Math.sin(t * 21) + 0.16 * Math.sin(t * 13));
    wall.color.set(day >= 5 ? 0x876b55 : 0xe9d2b7);
    plume.forEach((p, i) => {
      p.visible = day >= 3 && day <= 6;
      const k = (i / 14 + t * 0.12) % 1;
      p.position.set(1.7 + 6 * k * k + Math.sin(k * 17) * k, 6.8 + 12 * k, 1.7 + 2 * k);
      p.scale.setScalar(1.4 + 9 * k);
      p.material.opacity = Math.sin(k * Math.PI) * (day === 5 ? 0.63 : 0.26);
    });
  };
}

function traffic(scene: T.Scene, ambulance: boolean) {
  const p = group(scene),
    body = paint(ambulance ? 0xeedebc : 0x48704d),
    tire = paint(0x24201f),
    steel = paint(0x756b56),
    stripe = paint(0xb22d17),
    window = paint(0x29343a),
    head = flat(0xffe6aa);
  const blue = flat(0x4089ff);
  window.map = texture(
    surface(192, 96, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#9b9090');
      g.addColorStop(0.62, '#414544');
      g.addColorStop(1, '#201e20');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#292521';
      ctx.beginPath();
      ctx.ellipse(145, 51, 13, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(123, 67, 44, 33);
      ctx.fillStyle = '#fff0c72c';
      for (let k = 0; k < 4; k++) ctx.fillRect(0, 5 + k * 6, w, 2);
      grain(ctx, 22);
    }),
  );
  window.color.set(0xdac6a5);
  for (const side of [-1, 1]) {
    for (const z of [-1.4, 1.32]) {
      const r = ambulance ? 0.39 : z < 0 ? 0.77 : 0.43;
      rod(p, tire, r, [side * 0.76, r, z], [side * 1.08, r, z], 18);
      rod(p, steel, r * 0.55, [side * 0.73, r, z], [side * 1.09, r, z], 14);
    }
    box(p, head, side * 0.62, 0.78, 2.24, 0.32, 0.16, 0.03);
  }
  box(p, tire, 0, 0.4, 0, 1.59, 0.23, 4.35);
  box(p, body, 0, 0.79, 0, ambulance ? 1.87 : 1.04, 0.68, 4.4);
  box(p, steel, 0, 0.49, 2.23, 1.94, 0.14, 0.12);
  box(p, tire, 0, 0.86, 2.21, 0.84, 0.35, 0.04);
  for (let n = -3; n <= 3; n++) box(p, steel, n * 0.11, 0.86, 2.24, 0.026, 0.32, 0.03);
  const z = ambulance ? 1.11 : -0.71;
  box(p, window, 0, 1.59, z, 1.8, 1, 1.57);
  box(p, body, 0, 2.12, z, 1.93, 0.11, 1.74);
  for (const x of [-0.9, 0.9]) for (const f of [-0.79, 0.79]) box(p, body, x, 1.59, z + f, 0.08, 1, 0.08);
  for (const side of [-1, 1]) {
    rod(p, tire, 0.025, [side * 0.92, 1.36, z + 0.72], [side * 1.15, 1.65, z + 0.88]);
    box(p, tire, side * 1.15, 1.65, z + 0.88, 0.18, 0.27, 0.11);
    box(p, tire, side * 0.4, 1.16, z + 0.81, 0.68, 0.038, 0.03).rotation.z = 0.15;
    box(p, steel, side * 0.88, 0.96, -1.34, 0.49, 0.11, 1.73);
  }
  box(p, tire, 0, 1.61, z + 0.82, 0.047, 1, 0.05);
  box(p, steel, 0, 0.45, 2.31, 0.53, 0.17, 0.04);
  if (ambulance) {
    for (const side of [-1, 1]) box(p, steel, side * 0.85, 0.83, 2.24, 0.15, 0.26, 0.04);
    box(p, body, 0, 1.49, -1, 1.94, 1.98, 2.64);
    box(p, stripe, 0, 1.04, 0, 1.98, 0.12, 4.4);
    for (const side of [-1, 1]) {
      box(p, stripe, side * 0.98, 1.73, -1, 0.05, 0.22, 0.85);
      box(p, stripe, side * 0.98, 1.73, -1, 0.05, 0.85, 0.22);
      box(p, blue, side * 0.51, 2.29, 1.11, 0.48, 0.22, 0.36);
    }
  } else {
    box(p, body, 0, 1.21, 1.13, 1.04, 0.24, 2.12);
    for (const side of [-1, 1]) box(p, body, side * 0.91, 1.6, -1.31, 0.52, 0.11, 1.88);
    rod(p, tire, 0.073, [0.43, 1, 1.4], [0.43, 2.39, 1.4]);
    rod(p, steel, 0.091, [0.43, 1.37, 1.4], [0.43, 2.11, 1.4]);
  }
  bake(p);
  shade(p, 3.4, 6);
  return (visible: boolean, d: number, t: number) => {
    p.visible = visible;
    if (!visible) return;
    place(p, d, -1.53);
    blue.color.set(Math.sin(17 * t) > 0.1 ? 0x54ddff : 0x12276b);
  };
}

// Paper figures stand on the actual road, so the verge, fog and mirror all
// agree with the windscreen. Only the raised sleeve pivots on the shoulder.
function caller(scene: T.Scene, mail: boolean) {
  const p = group(scene);
  const coat = mail ? '#4e4b47' : '#a04d22';
  const face = sprite(mail ? 'por_mail_alive' : 'por_rival_camper');
  const body = texture(
    surface(220, 400, (c) => {
      function fill(color: string, path: string) {
        c.fillStyle = color;
        const shape = new Path2D(path);
        c.fill(shape);
        c.strokeStyle = '#251810';
        c.lineWidth = 3;
        c.stroke(shape);
      }
      fill(
        '#312921',
        'M78 342 L103 344 L97 396 L47 396 Q42 380 73 374 Z M115 341 L139 345 L147 375 Q177 389 158 396 L123 396 Z',
      );
      fill(
        '#3a3937',
        'M75 186 L142 186 L148 255 L145 305 L149 369 L119 373 L107 251 L99 310 L104 320 L94 373 L65 369 L69 294 Z',
      );
      fill(coat, 'M76 95 L143 100 L156 182 L148 222 Q104 230 64 218 Z');
      fill('#392b20', 'M70 208 L150 205 L151 217 L69 218 Z');
      if (face) {
        // Both portraits are busts. Keep the raised shoulder free of the map.
        c.save();
        if (!mail) {
          c.beginPath();
          c.rect(43, 0, 157, 120);
          c.clip();
        }
        c.drawImage(face.img, 41, 3, 150, 178);
        c.restore();
        if (!mail) fill('#ccb585', 'M104 162 L169 144 L172 205 L111 212 Z');
      }
      if (mail) fill('#754628', 'M42 157 L84 167 L78 236 L28 225 Z');
    }),
  );
  mesh(p, new T.PlaneGeometry(0.99, 1.8), flat(0xf2d7b6, body, { alphaTest: 0.45 }), 0, 0.9, 0);
  const arm = group(p, -0.19, 1.235, -0.03);
  const sleeve = paint(mail ? 0x756861 : 0xbd622b);
  rod(arm, sleeve, 0.085, [0, 0, 0], [-0.22, 0.13, 0]);
  rod(arm, sleeve, 0.067, [-0.22, 0.13, 0], [-0.23, 0.43, 0.01]);
  mesh(arm, new T.SphereGeometry(0.067, 9, 7), paint(0xd69764), -0.23, 0.48, 0.01).scale.y = 1.45;
  bake(arm);
  shade(p, 1.36, 0.71);
  return (show: boolean, d: number, t: number, x: number) => {
    p.visible = show;
    if (!show) return;
    place(p, d, x);
    arm.rotation.z = -0.42 + 0.45 * Math.sin(7 * t);
  };
}

function barrier(scene: T.Scene) {
  const p = group(scene),
    stripe = paint(0xad3821),
    wood = paint(0xddbc8c);
  for (const x of [-1, 1]) {
    for (const s of [-1, 1]) box(p, wood, x, 0.56, s * 0.23, 0.13, 1.22, 0.12).rotation.x = 0.42 * s;
  }
  box(p, wood, 0, 0.9, 0, 2.9, 0.34, 0.12);
  for (let i = -3; i <= 3; i++) box(p, stripe, 0.42 * i, 0.9, 0.07, 0.19, 0.33, 0.02).rotation.z = -0.32;
  bake(p);
  shade(p, 4, 1.7);
  return p;
}

function procession(scene: T.Scene) {
  const random = rng(631);
  const people = group(scene);
  const atlas = sprite('mob_gait_shambler');
  if (!atlas) return () => {};
  const poses = Array.from({ length: 4 }, () => {
    const map = texture(atlas.img);
    map.repeat.set(1 / gait.columns, 0.25);
    return paint(0x917567, map, { alphaTest: 0.36 });
  });
  const walkers = Array.from({ length: 38 }, (_, i) => {
    const h = 2 + random() * 0.52;
    const person = mesh(people, new T.PlaneGeometry((h * gait.cellWidth) / gait.cellHeight, h), poses[i % 4]!);
    return { person, h, x: 5.25 + random() * 7, d: 161 + i * 1.14 + random() * 2 };
  });
  return (day: number, d: number, t: number) => {
    people.visible = day >= 3 && day <= 5;
    if (!people.visible) return;
    poses.forEach((p, i) => {
      const f = (Math.floor(t * 13) + 4 * i) % gait.frames;
      p.map!.offset.set((f % gait.columns) / gait.columns, 0.75 - 0.25 * Math.floor(f / gait.columns));
    });
    for (const { person, h, x, d: at } of walkers) {
      place(person, at + d - t * 0.73, x, h * 0.47 - 0.13 + 0.05 * (x - 6));
      person.rotation.x = 0;
    }
  };
}

function herd(scene: T.Scene) {
  const atlas = sprite('crossing_deer_gallop');
  if (!atlas) return () => {};
  const deer = Array.from({ length: 4 }, () => {
    const map = texture(atlas.img);
    map.repeat.set(0.25, 0.25);
    return { map, obj: mesh(scene, new T.PlaneGeometry(2.4, 1.86), paint(0xddc099, map, { alphaTest: 0.32 })) };
  });
  return (show: boolean, d: number, t: number) =>
    deer.forEach(({ map, obj }, i) => {
      const time = (t + i * 0.69) % 2.76;
      obj.visible = show;
      if (!show) return;
      const f = Math.floor(time * 24) % 16;
      map.offset.set(0.25 * (f % 4), 0.75 - 0.25 * Math.floor(f / 4));
      place(obj, d + 5 + i * 1.3, time * 6 - 8, 0.88 + 0.14 * Math.max(0, -Math.sin((f * Math.PI) / 8)));
    });
}

export function passingWorld(scene: T.Scene) {
  const ambulance = traffic(scene, true),
    tractor = traffic(scene, false),
    cottage = farm(scene);
  const post = caller(scene, true),
    camper = caller(scene, false),
    crossing = herd(scene),
    crowd = procession(scene);
  const rail = barrier(scene),
    block = barrier(scene);
  const cases = group(scene);
  for (const x of [-0.3, 0.33]) {
    box(cases, paint(0x794229), x, 0.22, 0, 0.53, 0.42, 0.3);
    for (const side of [-1, 1]) box(cases, paint(0xc4915a), x + side * 0.17, 0.22, 0, 0.045, 0.44, 0.32);
    box(cases, paint(0xb18648), x, 0.455, 0, 0.19, 0.06, 0.045);
  }
  shade(cases, 2, 0.75);
  return (view: RoadView, s: number, t: number) => {
    const { day, stop, start } = view;
    const loop = Math.round((s - 72) / LENGTH) * LENGTH;
    cottage(day, t, loop + 44);
    crowd(day, loop, t);
    tractor(day === 1 && t < 8, start + 49 - 5 * t, t);
    ambulance(day === 2 && t < 6, start + 65 - 13 * t, t);
    cases.visible = day >= 2;
    place(cases, loop + 49, 3.46);
    rail.visible = day >= 4;
    place(rail, loop + 33, -2.36);
    rail.rotation.y -= 0.35;
    const target = s + (stop?.distance ?? 0) + 4.65;
    post(stop?.kind === 'mail', target, t, 2.17);
    camper(stop?.kind === 'camper', target, t, 2.17);
    crossing(stop?.kind === 'herd', target, t);
    block.visible = stop?.kind === 'ambush';
    if (block.visible) place(block, target, 1.04);
  };
}
