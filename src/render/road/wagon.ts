import * as T from 'three';
import type { Cost } from '../../core/types';
import type { landscape } from './land';
import {
  PI,
  TAU,
  rng,
  texture,
  surface,
  grain,
  mesh,
  group,
  box,
  rod,
  rail,
  quad,
  bake,
  paint,
  shade,
  radial,
} from './lib';

type V = [number, number, number];
function enamel(base: string, seed: number) {
  return texture(
    surface(768, 220, (c, w, h) => {
      const random = rng(seed);
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#ffdea2');
      grad.addColorStop(0.045, base);
      grad.addColorStop(0.77, base);
      grad.addColorStop(1, '#77442a');
      c.fillStyle = grad;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        const x = random() * w,
          y = i < 600 ? random() * h : h * (1 - Math.pow(random(), 3) * 0.33);
        c.fillStyle = ['#351e1899', '#633722ba', '#d08a4488', '#fff5cd80'][i % 4]!;
        const r = 0.6 + random() ** 6 * 4;
        c.fillRect(x, y, r * 1.3, r);
        if (i % 18 === 0) {
          c.fillStyle = '#75381c44';
          c.fillRect(x, y, 1, random() * 30);
        }
      }
      for (let i = 0; i < 35; i++) {
        const x = w * random(),
          y = random() * h;
        c.strokeStyle = i % 2 ? '#fffccd65' : '#49231289';
        c.lineWidth = random() * 1.7;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + random() * 80, y - random() * 9);
        c.stroke();
      }
      // Chipped lower lip, rusty rivulets and a thin exposed edge of primer.
      for (let i = 0; i < 65; i++) {
        const x = random() * w, y = h * (.78 + random() * .2);
        for (let j = 0; j < 17; j++) {
          const u = x + random() * 29, v = y + random() * 9;
          c.fillStyle = j % 3 ? '#6e321ec7' : '#371f16a9';
          c.fillRect(u, v, 2 + random() * 8, 1 + random() * 3);
          c.fillStyle = '#ffdb8d88';
          c.fillRect(u, v + 3, 5, 1);
        }
      }
      c.fillStyle = '#ffe8adac';
      c.fillRect(0, 6, w, 2);
      grain(c, 31);
    }),
  );
}
function tag() {
  const map = texture(
    surface(384, 86, (c, w, h) => {
      c.fillStyle = '#24201a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f6dcaa';
      c.font = 'bold 61px monospace';
      c.textAlign = 'center';
      c.fillText('4072 PV 43', w / 2, 65, w - 22);
      for (const x of [6, w - 10]) c.fillRect(x, 39, 4, 7);
      grain(c, 22);
    }),
  );
  return paint(0xffffff, map);
}
function glazing() {
  const map = texture(
    surface(384, 230, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#29292b');
      g.addColorStop(0.65, '#8e8370');
      g.addColorStop(1, '#3e474b');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (const [x, a] of [
        [85, 34],
        [125, 6],
        [350, 19],
      ] as const) {
        c.fillStyle = '#f7e1b53a';
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + a, 0);
        c.lineTo(x + a - 110, h);
        c.lineTo(x - 110, h);
        c.fill();
      }
      grain(c, 13);
    }),
  );
  return paint(0xffffff, map, { transparent: true, opacity: 0.48, depthWrite: false });
}
function glass(p: T.Object3D, frame: T.Material, m: T.Material, a: V, b: V, c: V, d: V) {
  quad(p, m, a, b, c, d);
  rail(p, frame, 0.025, [a, b, c, d, a]);
}
function wheel(m: ReturnType<typeof finishes>) {
  const w = new T.Group();
  const side = (mat: T.Material, r: number, th: number, x: number) =>
    rod(w, mat, r, [x - th / 2, 0, 0], [x + th / 2, 0, 0], 32);
  side(m.rubber, 0.317, 0.215, 0);
  side(m.rust, 0.24, 0.221, 0);
  side(m.alloy, 0.212, 0.232, 0);
  side(m.dark, 0.174, 0.235, 0);
  side(m.rim, 0.147, 0.242, 0);
  side(m.alloy, 0.078, 0.265, 0);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU;
    box(w, m.tread, 0, Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0.19, 0.021, 0.027).rotation.x = a;
  }
  for (const s of [-1, 1]) {
    for (const [r, t, mat] of [
      [0.285, 0.026, m.rubber],
      [0.191, 0.012, m.rim],
      [0.087, 0.009, m.dark],
    ] as const) {
      const ring = mesh(w, new T.TorusGeometry(r, t, 6, 36), mat, s * 0.105, 0, 0);
      ring.rotation.y = PI / 2;
    }
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10,
        y = Math.cos(a),
        z = Math.sin(a);
      box(w, m.dark, s * 0.121, y * 0.124, z * 0.124, 0.01, 0.031, 0.045).rotation.x = a;
      if (i % 2 === 0) box(w, m.dark, s * 0.135, y * 0.061, z * 0.061, 0.01, 0.018, 0.018).rotation.x = a;
    }
  }
  return bake(w);
}
function wing(p: T.Object3D, m: ReturnType<typeof finishes>, s: number, a: number, b: number) {
  const W = 0.877,
    edge = (z: number, y: number): V => [s * W, y, z];
  const pts: [number, number][] = [[a, 0.34]];
  for (const z of [-1.46, 1.43]) {
    if (z < a || z > b) continue;
    for (let i = 0; i <= 16; i++)
      pts.push([z - 0.407 * Math.cos((i * PI) / 16), 0.34 + 0.424 * Math.sin((i * PI) / 16)]);
    const arch = pts.slice(-17).map(([v, h]) => edge(v, h));
    rail(p, m.rust, 0.028, arch);
    rail(
      p,
      m.gold,
      0.013,
      arch.map(([x, y, z]) => [x + s * 0.017, y + 0.018, z]),
    );
  }
  pts.push([b, 0.34]);
  for (let i = 1; i < pts.length; i++) {
    const [u, h] = pts[i - 1]!,
      [v, k] = pts[i]!,
      t = (z: number) => (z + 2.25) / 4.5;
    quad(p, m.yellow, edge(u, h), edge(v, k), edge(v, 0.921), edge(u, 0.921), [
      t(u),
      (h - 0.34) / 0.581,
      t(v),
      (k - 0.34) / 0.581,
      t(v),
      1,
      t(u),
      1,
    ]);
  }
  for (const [y, r, mat] of [
    [0.917, 0.02, m.gold],
    [0.814, 0.017, m.dark],
    [0.829, 0.006, m.alloy],
    [0.789, 0.006, m.rust],
  ] as const) {
    rod(p, mat, r, edge(a, y), edge(b, y));
  }
}
function finishes() {
  return {
    yellow: paint(0xfff3d9, enamel('#ecaa2b', 19)),
    gold: paint(0xf6af32),
    red: paint(0xffffff, enamel('#bf3e29', 22)),
    rubber: paint(0x25201e),
    tread: paint(0x39302c),
    alloy: paint(0x938b77),
    rim: paint(0xdac291),
    rust: paint(0x643a26),
    dark: paint(0x19191b),
    seat: paint(0x5c4235),
    glass: glazing(),
    tag: tag(),
    amber: paint(0xf98825),
    tail: paint(0xd1321d),
    lamp: paint(0xffedc4),
    cargo: paint(0xa76735),
    rope: paint(0xe4c89e),
  };
}
export function wagon(environment: ReturnType<typeof landscape>) {
  const root = new T.Group(),
    body = group(root);
  const m = finishes();
  for (const material of [m.yellow, m.red, m.gold, m.glass, m.cargo, m.rim, m.alloy]) {
    roadFinish(material, environment, material === m.glass);
  }
  const shadow = shade(root, 3.6, 6.84, 0.98);
  shadow.position.y = 0.045;
  box(body, m.dark, 0, 0.392, 0, 1.36, 0.213, 4.4);
  box(body, m.seat, 0, 0.535, 0.44, 1.54, 0.07, 3.55);
  box(body, m.yellow, 0, 0.63, -2.066, 1.716, 0.545, 0.402);
  for (const s of [-1, 1]) box(body, m.yellow, 0.788 * s, 0.64, 2.055, 0.15, 0.551, 0.365);
  box(body, m.yellow, 0, 0.835, -1.62, 1.744, 0.148, 1.23);
  box(body, m.yellow, 0, 0.911, -1.665, 1.69, 0.062, 1.163).rotation.x = -0.044;
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x;
    wing(body, m, s, -2.25, -1.003);
    wing(body, m, s, 0.05, 2.23);
    for (const z of [-1.46, 1.43]) {
      rod(body, m.dark, 0.395, [X(0.58), 0.345, z], [X(0.732), 0.345, z], 32);
      box(body, m.rubber, X(0.771), 0.292, z + 0.385, 0.225, 0.285, 0.027);
    }
    rod(body, m.rust, 0.042, [X(0.852), 0.342, -1.02], [X(0.852), 0.342, 1.02]);
    rod(body, m.alloy, 0.016, [X(0.883), 0.368, -1.02], [X(0.883), 0.368, 1.02]);
    rod(body, m.rust, 0.01, [X(0.748), 0.927, -2.219], [X(0.748), 0.975, -1.066]);
    for (const z of [0.054, 1.014]) {
      rod(body, m.dark, 0.012, [X(0.884), z > 1 ? 0.47 : 0.36, z], [X(0.884), 0.925, z]);
      rod(body, m.gold, 0.045, [X(0.847), 0.92, z], [X(0.753), 1.497, z]);
      rod(body, m.dark, 0.022, [X(0.855), 0.929, z - 0.032], [X(0.77), 1.496, z - 0.032]);
    }
    rod(body, m.gold, 0.061, [X(0.835), 0.92, -1.1], [X(0.745), 1.505, -0.544]);
    rod(body, m.gold, 0.065, [X(0.835), 0.902, 2.17], [X(0.751), 1.48, 1.861]);
    box(body, m.gold, X(0.815), 0.942, 1.106, 0.108, 0.075, 2.15);
    for (const [z1, z2, z3, z4] of [
      [0.102, 0.967, 0.957, 0.102],
      [1.06, 2.113, 1.822, 1.06],
    ] as const) {
      glass(
        body,
        m.rubber,
        m.glass,
        [X(0.852), 0.978, z1],
        [X(0.852), 0.978, z2],
        [X(0.766), 1.466, z3],
        [X(0.766), 1.466, z4],
      );
    }
    box(body, m.dark, X(0.893), 0.842, 0.843, 0.045, 0.058, 0.17);
    box(body, m.rim, X(0.921), 0.855, 0.843, 0.016, 0.018, 0.131);
    rod(body, m.alloy, 0.023, [X(0.78), 1.504, -0.52], [X(0.78), 1.504, 1.9]);
    // The door hinge follows the front edge of the red replacement panel.
  }
  box(body, m.gold, 0, 1.512, 0.684, 1.544, 0.073, 2.461);
  box(body, m.yellow, 0, 1.546, 0.684, 1.46, 0.043, 2.326);
  glass(
    body,
    m.dark,
    m.glass,
    [-0.795, 0.972, -1.103],
    [0.795, 0.972, -1.103],
    [0.717, 1.48, -0.567],
    [-0.717, 1.48, -0.567],
  );
  for (const x of [-0.65, 0.048]) {
    rod(body, m.dark, 0.012, [x, 0.982, -1.13], [x + 0.57, 1.04, -1.07]);
    rod(body, m.dark, 0.009, [x + 0.06, 0.964, -1.12], [x + 0.36, 1.023, -1.08]);
  }
  box(body, m.dark, 0, 0.908, -0.875, 1.572, 0.169, 0.342);
  box(body, m.dark, 0, 1.392, -0.551, 0.28, 0.078, 0.052);
  box(body, m.seat, 0, 0.698, 0.993, 1.42, 0.235, 0.388);
  box(body, m.seat, 0, 0.927, 1.142, 1.42, 0.561, 0.124).rotation.x = 0.12;
  for (const x of [-0.409, 0.409]) {
    box(body, m.seat, x, 0.675, -0.236, 0.586, 0.225, 0.551);
    box(body, m.seat, x, 0.944, 0.011, 0.582, 0.55, 0.124).rotation.x = 0.18;
    box(body, m.rust, x, 1.256, 0.064, 0.316, 0.172, 0.12);
    for (let j = 0; j < 5; j++)
      box(body, m.rust, x - 0.2 + j * 0.1, 0.953, -0.05, 0.013, 0.46, 0.014).rotation.x = 0.18;
  }
  mesh(body, new T.TorusGeometry(0.164, 0.019, 8, 26), m.dark, -0.414, 1.025, -0.59).rotation.x = -0.44;
  const wheelHub = group(body, -.414, 1.025, -.59);
  wheelHub.rotation.x = -.44;
  const wheelSpoke = group(wheelHub);
  rod(wheelSpoke, m.dark, .017, [-.16, 0, 0], [.16, 0, 0]);
  // Hugo is only seen from the road camera, through the glass.
  const driver = group(body, -0.409, 0.9, -0.22);
  function form(mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const o = mesh(driver, new T.SphereGeometry(1, 14, 9), mat, x, y, z);
    o.scale.set(w, h, d);
  }
  const skin = paint(0xce8d59);
  form(m.cargo, 0, 0.097, 0, 0.237, 0.271, 0.131);
  form(skin, 0, 0.391, -0.041, 0.112, 0.155, 0.121);
  form(m.rubber, 0, 0.448, -0.009, 0.12, 0.128, 0.127);
  form(m.rubber, 0, 0.385, 0.041, 0.118, 0.123, 0.079);
  form(m.gold, 0, 0.259, 0.004, 0.191, 0.077, 0.148);
  const sleeves = [-1, 1].map(side => group(driver, side * .165, .176, 0));
  for (const side of [-1, 1]) {
    const arm: [V, V, V] = [
      [side * 0.165, 0.176, 0],
      [side * 0.238, 0.02, -0.16],
      [side * 0.138, 0.135, -0.342],
    ];
    const sleeve = sleeves[side < 0 ? 0 : 1]!;
    for (const v of arm) { v[0] -= side * .165; v[1] -= .176; }
    rail(sleeve, m.cargo, 0.053, arm);
    mesh(sleeve, new T.SphereGeometry(0.048, 10, 8), skin, ...arm[2]);
  }
  bake(driver);

  for (const s of [-1, 1]) {
    const door = group(body, s * 0.875, 0, -1);
    box(door, m.red, 0, 0.65, 0.517, 0.047, 0.568, 1.029);
    box(door, m.dark, s * 0.027, 0.814, 0.517, 0.014, 0.032, 1.02);
    box(door, m.rim, s * 0.036, 0.826, 0.517, 0.012, 0.008, 1.01);
    box(door, m.alloy, 0, 0.932, 0.517, 0.065, 0.028, 1.04);
    const corners: [V, V, V, V] = [
      [0, 0.953, 0.012],
      [0, 0.953, 1.016],
      [-s * 0.107, 1.466, 1.016],
      [-s * 0.107, 1.466, 0.502],
    ];
    glass(door, m.dark, m.glass, ...corners);
    rail(
      door,
      m.red,
      0.017,
      corners.slice(1).map(([x, y, z]) => [x + s * 0.012, y + 0.017, z]),
    );
    box(door, m.dark, s * 0.035, 0.852, 0.882, 0.042, 0.063, 0.17);
    box(door, m.rim, s * 0.066, 0.856, 0.882, 0.017, 0.021, 0.128);
    rod(door, m.alloy, 0.026, [0, 0.945, 0.152], [s * 0.165, 1.034, 0.112]);
    box(door, m.dark, s * 0.181, 1.041, 0.092, 0.183, 0.108, 0.09);
    box(door, m.alloy, s * 0.181, 1.041, 0.142, 0.148, 0.083, 0.012);
    bake(door);
  }
  const hatch = group(body, 0, 1.49, 1.912);
  const rear: [V, V, V, V] = [
    [-0.749, 0, 0],
    [0.749, 0, 0],
    [0.806, -0.552, 0.328],
    [-0.806, -0.552, 0.328],
  ];
  glass(hatch, m.rubber, m.glass, ...rear);
  rail(
    hatch,
    m.gold,
    0.043,
    [...rear, rear[0]].map(([x, y, z]) => [x, y, z + 0.016]),
  );
  box(hatch, m.yellow, 0, -0.786, 0.334, 1.402, 0.467, 0.078);
  for (const side of [-1, 1]) {
    box(hatch, m.rust, side * .699, -.79, .374, .016, .455, .008);
    box(hatch, m.rim, side * .683, -.79, .374, .012, .447, .008);
  }
  box(hatch, m.rim, 0, -.566, .38, 1.37, .015, .009);
  box(hatch, m.rust, 0, -.995, .378, 1.39, .027, .013);
  box(hatch, m.dark, 0, -0.64, 0.389, 0.286, 0.043, 0.039);
  box(hatch, m.tag, 0, -0.825, 0.385, 0.48, 0.111, 0.008);
  rod(hatch, m.dark, 0.014, [-0.51, -0.467, 0.311], [0.35, -0.502, 0.336]);
  bake(hatch);
  // Rear load floor, spare, parcel and straps.
  box(body, m.rust, 0, 0.595, 1.658, 1.348, 0.07, 0.87);
  box(body, m.cargo, -0.33, 0.784, 1.653, 0.524, 0.338, 0.441);
  box(body, m.rope, -0.33, 0.787, 1.653, 0.044, 0.351, 0.452);
  box(body, m.rope, -0.33, 0.779, 1.653, 0.539, 0.034, 0.452);
  box(body, m.red, 0.32, 0.787, 1.704, 0.26, 0.357, 0.329);
  rod(body, m.dark, 0.042, [0.32, 0.965, 1.713], [0.32, 0.997, 1.713]);
  // Period grille, plate, bumper stops and paired glass lenses.
  box(body, m.dark, 0, 0.697, -2.263, 1.715, 0.315, 0.054);
  for (let i = 0; i < 7; i++) box(body, m.alloy, 0, 0.583 + i * 0.034, -2.297, 0.943, 0.009, 0.019);
  box(body, m.rim, 0, 0.727, -2.311, 0.088, 0.083, 0.018).rotation.z = PI / 4;
  for (const s of [-1, 1]) {
    box(body, m.rim, s * 0.622, 0.711, -2.3, 0.292, 0.236, 0.062);
    box(body, m.lamp, s * 0.622, 0.711, -2.342, 0.262, 0.202, 0.048);
    for (let i = 0; i < 6; i++)
      box(body, m.alloy, s * 0.622 - 0.103 + i * 0.042, 0.711, -2.368, 0.005, 0.187, 0.005);
    box(body, m.amber, s * 0.807, 0.705, -2.291, 0.094, 0.222, 0.06);
    box(body, m.rubber, s * 0.775, 0.719, 2.255, 0.19, 0.421, 0.092);
    box(body, m.tail, s * 0.775, 0.776, 2.31, 0.158, 0.17, 0.025);
    box(body, m.amber, s * 0.775, 0.892, 2.31, 0.154, 0.055, 0.022);
    box(body, m.rim, s * 0.775, 0.639, 2.31, 0.15, 0.062, 0.025);
    box(body, m.tail, s * 0.775, 0.565, 2.31, 0.15, 0.059, 0.022);
    box(body, m.alloy, 0, 0.43, s * 2.279, 1.869, 0.139, 0.174);
    box(body, m.dark, 0, 0.43, s * 2.367, 1.842, 0.041, 0.013);
    for (const x of [-0.581, 0.581]) box(body, m.rubber, x, 0.426, s * 2.324, 0.08, 0.173, 0.123);
  }
  box(body, m.tag, 0, 0.451, -2.383, 0.481, 0.106, 0.017);
  rod(body, m.rubber, 0.048, [-0.547, 0.282, 2.166], [-0.547, 0.282, 2.404]);
  // Welded roof basket, weathered wooden luggage, leather straps.
  for (const s of [-1, 1]) {
    for (const z of [-0.202, 0.624, 1.475]) rod(body, m.dark, 0.027, [s * 0.76, 1.513, z], [s * 0.604, 1.663, z]);
    for (const y of [1.622, 1.758]) rod(body, m.dark, 0.025, [s * 0.631, y, -0.299], [s * 0.631, y, 1.565]);
    for (const z of [-0.299, 1.565]) {
      rod(body, m.dark, 0.023, [s * 0.631, 1.625, z], [s * 0.631, 1.758, z]);
      rod(body, m.dark, 0.024, [0, 1.758, z], [s * 0.631, 1.758, z]);
    }
  }
  for (let i = 0; i < 7; i++) box(body, m.rubber, 0, 1.627, -0.23 + 0.28 * i, 1.254, 0.041, 0.031);
  box(body, m.rust, 0, 1.752, 0.613, 1.055, 0.188, 1.59);
  for (let j = 0; j < 6; j++) box(body, j % 2 ? m.cargo : m.seat, 0, 1.88, -0.057 + j * 0.27, 1.095, 0.071, 0.26);
  for (const x of [-0.357, 0.357]) {
    box(body, m.dark, x, 1.807, 0.613, 0.075, 0.233, 1.624);
    box(body, m.rope, x, 1.928, 0.613, 0.052, 0.019, 1.607);
    box(body, m.alloy, x, 1.818, 1.431, 0.084, 0.085, 0.023);
  }
  bake(body);
  const cargo = luggage(body, m);
  const tires: T.Group[] = [],
    tire = wheel(m);
  for (const x of [-0.794, 0.794])
    for (const z of [-1.46, 1.43]) {
      const w = tire.clone();
      root.add(w);
      w.position.set(x, 0.337, z);
      tires.push(w);
      const contact = shade(root, 0.83, 1.12, 0.92);
      contact.position.set(x, 0.045, z);
    }
  const flares: T.Sprite[] = [],
    glow = radial([
      [0, '#fff'],
      [0.16, '#ffedaaff'],
      [0.47, '#ffa44849'],
      [1, '#ffab3700'],
    ]);
  for (const s of [-1, 1]) {
    const f = new T.Sprite(
      new T.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    );
    body.add(f);
    f.position.set(s * 0.62, 0.718, -2.415);
    f.scale.set(1.36, 1.36, 1);
    flares.push(f);
  }
  function move({ oneArm = false, angle = 0, spin = 0, bounce = 0, roll = 0, pitch = 0, rack = 0, brake = 0, light = 0 }) {
    sleeves[0]!.visible = !oneArm;
    tires.forEach((w) => {
      w.rotation.order = 'YXZ';
      w.rotation.y = w.position.z < 0 ? angle : 0;
      w.rotation.x = spin;
    });
    body.position.y = bounce;
    body.rotation.z = roll;
    body.rotation.x = pitch;
    cargo.wood.position.y = Math.abs(rack);
    cargo.scrap.position.y = Math.max(0, -rack * 1.35);
    wheelSpoke.rotation.z = angle * 1.65;
    for (const [i, sleeve] of sleeves.entries()) {
      // Pivot at the shoulder. Hands stay on opposite ends of the spoke.
      sleeve.rotation.x = (i ? 1 : -1) * angle * .72;
    }
    m.lamp.emissive.setRGB(light * 1.45, light * 1.17, light * 0.65);
    m.tail.emissive.setRGB(0.63 * light + brake, 0.023 * light + .068 * brake, 0.01 * light);
    flares.forEach((o) => {
      o.visible = light > 0.01;
      o.material.opacity = light * 0.76;
    });
  }
  move({});
  return { root, move, body, load: cargo.load };
}

// Sample the same moving canopy as the pavement. The reflection uses the road's
// painted horizon instead of rendering a second scene for each window.
function roadFinish(material: T.MeshLambertMaterial, env: ReturnType<typeof landscape>, glass: boolean) {
  material.customProgramCacheKey = () => glass ? 'wagon-glass' : 'wagon-enamel';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      shadeMap: env.shadeMap, night: env.night, horizon: { value: env.skyDay }, evening: env.skyDusk,
    });
    shader.vertexShader = 'varying vec3 roadPoint;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\nroadPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader = `varying vec3 roadPoint;
      uniform sampler2D shadeMap,horizon,evening;
      uniform float night;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 uvRoad = roadPoint.xz / vec2(12.,28.);
      float canopy = texture2D(shadeMap,uvRoad).r;
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec2 skyUV = vec2(fract(.5+atan(ray.x,ray.z)*.15915),clamp(.42+ray.y*.54,.02,.99));
      vec3 sky = mix(texture2D(horizon,skyUV).rgb,texture2D(evening,skyUV).rgb,night);
      float rim = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      float foliage = texture2D(shadeMap,uvRoad + ray.xz*.19 + ray.y*.08).r;
      outgoingLight *= mix(.41+.63*canopy,1.,night);
      outgoingLight += sky * (.18+.82*foliage) * (${glass ? '.38 + .38*rim' : '.036 + .18*rim'});
      #include <opaque_fragment>
    `);
  };
}

// Equipment and fuel stay in the car. Only resources actually coming home
// occupy the upper rack and the load space visible through the hatch.
function luggage(body: T.Group, m: ReturnType<typeof finishes>) {
  const wood = group(body);
  for (let i = 0; i < 3; i++) {
    box(wood, i === 1 ? m.cargo : m.rim, -.34, 1.99 + i * .105, .52, .35, .096, 2.45 - i * .15);
    box(wood, m.rust, -.34, 1.99 + i * .105, 1.75 - i * .075, .32, .06, .012);
  }
  for (const z of [-.04, 1.2]) {
    box(wood, m.rubber, -.34, 2.087, z, .37, .334, .084);
    box(wood, m.alloy, -.34, 2.262, z, .11, .016, .093);
  }
  const scrap = group(body);
  for (const s of [-1, 1]) {
    const x = .22 + s * .13;
    rod(scrap, m.alloy, .117, [x, 2.06, -.46], [x, 2.06, 1.67], 12);
    rod(scrap, m.dark, .09, [x, 2.06, 1.67], [x, 2.06, 1.68], 12);
    box(scrap, m.rust, .22, 2.06, .6 + s * .54, .52, .244, .065);
  }
  const battery = group(body);
  box(battery, m.dark, .31, 1.11, 1.7, .54, .31, .36);
  box(battery, m.red, .31, 1.265, 1.7, .56, .055, .38);
  box(battery, m.rim, .31, 1.12, 1.888, .34, .12, .01);
  const coil = (x: number, colour: T.Material, radius: number) => {
    const bundle = group(body);
    for (let j = 0; j < 5; j++) mesh(bundle, new T.TorusGeometry(radius, .024, 6, 18), colour, x, .98 + radius, 1.68 + j * .05);
    box(bundle, m.rope, x, .98 + 2 * radius, 1.78, .066, .07, .27);
    return bundle;
  };
  const wire = coil(-.48, m.cargo, .19);
  const springs = coil(-.13, m.alloy, .115);
  const items = { wood, scrap, wire, springs, battery };
  for (const item of Object.values(items)) bake(item);
  function load(loot?: Cost) {
    for (const resource of Object.keys(items) as (keyof Cost)[]) {
      items[resource].visible = (loot?.[resource] ?? 0) > 0;
    }
  }
  return { wood, scrap, load };
}
