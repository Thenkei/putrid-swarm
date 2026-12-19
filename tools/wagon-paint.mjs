// Orthographic reference renderer for tools/wagon-guide.mjs. The original
// road mesh supplies the volumes. All paint and tyre projection live here.
import { wagon } from '../src/render/road/wagon.ts';
import sweep from './wagon-guide.json';

const sz = (w, h) => {
  const a = document.createElement('canvas');
  a.width = w;
  a.height = h;
  return a.getContext('2d', { willReadFrequently: true });
};
const W = sweep.width,
  H = sweep.height,
  [CX, CY] = sweep.pivot;
const pitch = sweep.slope,
  up = Math.sqrt(1 - pitch * pitch);
const model = wagon();
model.load();
const { root, finishes: m, driver, driverDoor } = model;
const [roadArt, driverArt, tyres, rims, celArt, materialArt, cabinArt] = await Promise.all(
  [
    'car_turn_road',
    'car_driver',
    'car_tyre',
    'car_wheel_faces',
    'wagon_painted',
    'wagon_materials',
    'wagon_cabin',
  ].map(async (name) => {
    const img = new Image();
    img.src = name.startsWith('wagon_') ? '/art/raw/' + name + '.png' : '/assets/sprites/' + name + '.webp';
    await img.decode();
    return { img, w: img.width, h: img.height };
  }),
);
const palette = new Map(
  Object.entries({
    yellow: [222, 160, 79],
    gold: [217, 155, 73],
    red: [168, 60, 44],
    rubber: [64, 47, 38],
    tread: [80, 59, 48],
    rim: [209, 169, 121],
    alloy: [173, 140, 110],
    rust: [111, 66, 47],
    dark: [49, 37, 35],
    steering: [52, 39, 31],
    seat: [107, 74, 57],
    glass: [112, 97, 96],
    tag: [145, 112, 84],
    cargo: [146, 97, 68],
    rope: [210, 175, 134],
    lamp: [248, 223, 174],
    amber: [214, 115, 41],
    tail: [171, 52, 29],
  }).map(([name, value]) => [m[name], { name, base: value }]),
);

function geometry(theta, occupied, onlyDoor, oneArm = false) {
  model.move({ oneArm });
  const triangles = [];
  const grains = new Map();
  driver.visible = occupied;
  driverDoor.rotation.y = (-theta * Math.PI) / 180;
  root.updateMatrixWorld(true);
  const doorMeshes = new Set(driverDoor.children);
  model.body.traverseVisible((obj) => {
    if (!obj.isMesh || obj.material.isMeshBasicMaterial) return;
    const isDoor = doorMeshes.has(obj);
    const occupant = obj.parent === driver || obj.parent.parent === driver;
    if (onlyDoor && !isDoor) return;
    const mat = obj.material;
    const { name, base } = palette.get(mat) ?? { name: 'skin', base: [199, 143, 97] };
    const geo = obj.geometry;
    const p = geo.attributes.position,
      uv = geo.attributes.uv,
      idx = geo.index;
    const tm = obj.matrixWorld.elements;
    const pos = (i) => {
      const a = p.getX(i),
        b = p.getY(i),
        c = p.getZ(i);
      const x = -79.3 * (a * tm[0] + b * tm[4] + c * tm[8] + tm[12]),
        y = -67.1 * (a * tm[2] + b * tm[6] + c * tm[10] + tm[14]) - 1;

      const height = a * tm[1] + b * tm[5] + c * tm[9] + tm[13];
      const z = height * 95 - Math.max(0, height - 1) * 25;
      // Adjust the form in model space, before projection. The same
      // stations are used at every angle, including both rear views.
      const nose = Math.min(1, Math.max(0, (y - 101) / 47));
      const taper = Math.max(0, Math.abs(y) - 145) * 0.22;
      const across =
        x * (1.035 + 0.032 * nose) - Math.sign(x) * Math.max(0, Math.min(1, (Math.abs(x) - 44) / 22)) * taper;
      const cabin = Math.min(1, Math.max(0, (y + 102) / 61)) * Math.min(1, Math.max(0, (109 - y) / 43));
      const rack = Math.min(1, Math.max(0, (z - 136) / 7));
      const alongOffset = (1 - rack) * cabin * 15 - rack * 3;
      const lift = -rack * Math.max(0, z - 144) * 0.13 + nose * Math.max(0, Math.min(1, (85 - z) / 38)) * 13;
      const along = isDoor ? 66.1 - 67.1 * c : y;
      // Bring the seat forward under the raked windscreen. Keep both
      // hands at the wheel as the shoulders move with the seat.
      const seat = occupant ? Math.min(1, Math.max(0, (37 - y) / 22)) : 0;
      const hands = name === 'steering' ? 1 : occupant ? 1 - seat : 0;
      return {
        x: across,
        y: y - alongOffset + 5 * seat + 3 * hands,
        z: z + lift - 10 * seat - 4 * hands,
        tx: x,
        ty: y,
        tz: z,
        u: uv.getX(i),
        v: uv.getY(i),
        along,
      };
    };
    if (mat.map && !grains.has(mat)) {
      const tex = mat.map.image,
        w = tex.width,
        h = tex.height;
      grains.set(mat, { w, h, pix: tex.getContext('2d').getImageData(0, 0, w, h).data });
    }
    const buf = grains.get(mat);
    for (let i = 0; i < (idx ? idx.count : p.count); i += 3) {
      const a = pos(idx ? idx.getX(i) : i),
        b = pos(idx ? idx.getX(i + 1) : i + 1),
        c = pos(idx ? idx.getX(i + 2) : i + 2);
      const e = b.x - a.x,
        f = b.y - a.y,
        g = b.z - a.z,
        h = c.x - a.x,
        j = c.y - a.y,
        k = c.z - a.z;
      let nx = f * k - g * j,
        ny = g * h - e * k,
        nz = e * j - f * h;
      const mag = Math.hypot(nx, ny, nz);
      if (mag < 0.0001) continue;
      nx /= mag;
      ny /= mag;
      nz /= mag;
      triangles.push({
        a,
        b,
        c,
        base,
        name,
        nx,
        ny,
        nz,
        buf,
        occupant,
        pane: obj.userData.pane,
        open: isDoor ? Math.sin((theta * Math.PI) / 180) : 0,
        driver: obj.parent === driver,
      });
    }
  });
  triangles.sort((p, q) => (p.name === 'glass') - (q.name === 'glass'));
  return triangles;
}
function noise(x, y, z) {
  let a = Math.imul(x | 0, 73332977) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791);
  a = Math.imul(a ^ (a >>> 13), 1274126177);
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}
function swatch({ img, w, h }, scale = 1) {
  w = Math.round(w * scale);
  h = Math.round(h * scale);
  const ctx = sz(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  return (x, y) => {
    const i = (Math.round(y) * w + Math.round(x)) * 4;
    return [pixels[i], pixels[i + 1], pixels[i + 2]];
  };
}

const front = swatch(roadArt),
  side = swatch(driverArt),
  painted = swatch(celArt);

// The six flat material paintings share one atlas. Downsample once to
// prefilter the pen strokes, keeping an inset along all six boundaries.
if (materialArt.w !== 1536 || materialArt.h !== 1024 || celArt.w !== 1774 || celArt.h !== 887)
  throw new Error('Review wagon UV coordinates after resizing the materials or painted views.');
const atlas = swatch(materialArt, 0.5);
const cabin = swatch(cabinArt, 0.25);
const cabinW = Math.round(cabinArt.w / 4) - 1,
  cabinH = Math.round(cabinArt.h / 4) - 1;
const clamp = (x) => Math.min(1, Math.max(0, x));
function material(col, row) {
  return (u, v) => atlas(col * 384 + 3 + 377 * clamp(u), (row * 512) / 3 + 3 + 164 * clamp(v));
}
const bonnet = material(0, 0),
  flank = material(1, 0);
const replacement = material(0, 1),
  roof = material(1, 1);
const timber = material(0, 2),
  chrome = material(1, 2);

// Four corners of each pane in the flat, full-resolution drawing. The
// order follows the UVs in wagon.ts, independent of camera or door angle.
const panes = {
  door: [
    [526, 473],
    [633, 451],
    [610, 356],
    [562, 380],
  ],
  passenger: [
    [651, 429],
    [743, 387],
    [718, 306],
    [634, 345],
  ],
  quarter: [
    [764, 371],
    [856, 329],
    [815, 258],
    [745, 294],
  ],
  hatch: [
    [1025, 350],
    [1224, 414],
    [1197, 537],
    [950, 455],
  ],
  farDoor: [
    [1594, 341],
    [1503, 392],
    [1478, 309],
    [1531, 283],
  ],
  farPassenger: [
    [1476, 412],
    [1393, 457],
    [1370, 364],
    [1450, 319],
  ],
  farQuarter: [
    [1362, 474],
    [1253, 531],
    [1272, 414],
    [1345, 381],
  ],
};

function paneColour(pane, u, v, angle) {
  // Look through a stable painted interior. The opposing view supplies
  // the other side of the seats on the two rear-facing cameras.
  const reverse = Math.cos(angle) < 0;
  const rear = reverse && { door: 'farDoor', passenger: 'farPassenger', quarter: 'farQuarter' }[pane];
  let colour;
  if (pane === 'windshield') {
    // The cockpit cel has no driver or steering wheel. It moves behind
    // the pillars as our eye crosses the windscreen, keeping both edges
    // fixed and preventing foldover even at the tightest angle.
    const facing = Math.sin(angle);
    const q = 1 - u + 0.63 * facing * u * (1 - u);
    const depth = clamp((0.939 - v) / 0.872);
    colour = cabin(q * cabinW, depth * cabinH);
    const edge = clamp((Math.abs(u - 0.5) - 0.28) * 5);
    const streak = u - 0.13 * v + 0.04 * facing;
    const sky = Math.exp(-(((streak - 0.76) / 0.046) ** 2)) + 0.38 * Math.exp(-(((streak - 0.69) / 0.018) ** 2));
    const haze = 0.32 + 0.26 * edge;
    colour = colour.map((c, i) => c * (1 - haze) + [104, 122, 142][i] * haze + 54 * sky);
  } else {
    const [a, b, c, d] = panes[rear || pane];
    const coord = (j) => (1 - v) * ((1 - u) * a[j] + u * b[j]) + v * ((1 - u) * d[j] + u * c[j]);
    colour = painted(coord(0), coord(1));
  }
  // Rounded rubber seals with a fine metal lip on the inboard edge.
  const aspect = pane === 'windshield' || pane === 'hatch' ? 2.45 : 1.32;
  const inset = pane === 'hatch' ? 0.104 : 0.048;
  const dx = Math.min(u, 1 - u) * aspect,
    dy = Math.min(v, 1 - v);
  const edge = Math.min(dx, dy, 0.13 - Math.hypot(Math.max(0, 0.13 - dx), Math.max(0, 0.13 - dy)));
  if (edge < inset * 0.86) return [35, 24, 21, 1];
  if (edge < inset) return [73, 56, 47, 1];
  if (edge < inset + 0.018) return [223, 195, 154, 1];
  const gleam = Math.exp(-(((u - 0.26 * v + 0.09 * Math.sin(angle) - 0.61) / 0.041) ** 2));
  return colour.map((value) => value * 1.03 + 13 * gleam);
}

function ink(t, x, y, z, u, v, light, along, viewAngle) {
  let [r, g, b] = t.base;
  const n = t.name;
  if (t.buf) {
    const { w, h, pix } = t.buf,
      i =
        4 *
        (Math.min(w - 1, Math.max(0, Math.floor(u * w))) +
          Math.min(h - 1, Math.max(0, Math.floor((1 - v) * h))) * w);
    if (n === 'tag') {
      r = pix[i];
      g = pix[i + 1];
      b = pix[i + 2];
    } else if (n !== 'glass') {
      const f = 0.23 + (0.77 * pix[i]) / (n === 'red' ? 187 : 230);
      r *= f;
      g *= f;
      b *= f;
    }
  }
  if (!t.occupant && (n === 'cargo' || n === 'seat')) {
    const grain = Math.sin(x * 0.09 + y * 2.7 + 0.7 * Math.sin(x * 0.18)) * 0.15 + 1;
    r *= grain;
    g *= grain;
    b *= grain;
  }
  if (t.pane) return paneColour(t.pane, u, v, viewAngle);
  const ax = Math.abs(x);
  let sample,
    amount = 0;
  if (n === 'yellow' && z >= 82 && y > 65 && Math.abs(t.nz) > 0.6) {
    // The intake slots sit just forward of the wipers. Project across
    // the whole bonnet so its two stamped ribs continue over the bevel.
    sample = bonnet(0.5 + x / 134, (y - 76) / 75);
    amount = 0.86;
  } else if (n === 'yellow' && z > 126) {
    sample = roof((34 - y) / 165, 0.5 + x / 122);
    amount = 0.82;
  } else if (n === 'yellow' && y < -146 && z < 92 && Math.abs(t.ny) > 0.6) {
    sample = flank(0.5 - x / 122, (90 - z) / 51);
    amount = 0.92;
  } else if (n === 'yellow' && ax > 59 && z < 88) {
    // Continuous paint from the front wing to the tail, with a second
    // swatch starting on the door seam. Rust collects above the sill.
    const q = y < -3 ? (-y - 3) / 150 : (150 - y) / 153;
    sample = flank(x > 0 ? q : 1 - q, (89 - z) / 57);
    amount = 0.94;
  } else if (n === 'red' && ax > 58 && z < 89) {
    // Local distance from the hinge follows the red panel as it swings.
    sample = replacement(0.18 + (66 - along) / 108, (89 - z) / 55);
    amount = 0.9;
  } else if (z > 147 && (n === 'cargo' || n === 'seat')) {
    const plank = Math.round(x / 22.2 + 1.5);
    const dx = x - (plank - 1.5) * 22.2;
    // Each board has its own strip of wood, grain running lengthwise.
    sample = timber((21 - y) / 124, 0.5 + x / 89);
    amount = 0.78;
    light *= (plank % 2 ? 0.92 : 1) * (Math.abs(dx) > 9.3 ? (dx < 0 ? 1.17 : 0.6) : 1);
    const nail = Math.hypot(dx - 2, Math.abs(y + 42) - 50);
    if (nail < 1.6) light *= nail < 0.72 ? 1.38 : 0.32;
  } else if (n === 'rope' && z > 148) {
    sample = painted(475 + x * 1.22, 234 + x * 0.44);
    amount = 0.3;
    const seam = Math.min(Math.abs(y + 5), Math.abs(y + 76.15));
    if (seam > 5.2) light *= 0.46;
    else if (seam > 4 && Math.floor(x * 0.5) % 2 === 0) light *= 1.23;
    if (Math.abs(x + 24) < 10 && seam < 1 && Math.abs((x + 24) % 6) < 1.4) light *= 0.36;
  } else if (n === 'lamp') {
    // Map each fluted lens separately, including the painted reflector.
    const q = clamp((ax - 36) / 22);
    sample = painted(256 + 43 * q, 630 + 11 * q + 1.9 * (77 - z));
    amount = 0.97;
    light = 1.15;
  } else if (n === 'amber' && y > 148) {
    sample = painted(318 + (ax - 60) * 1.6, 646 + 1.81 * (77 - z));
    amount = 0.92;
  } else if (n === 'tail' && y < -148) {
    sample = painted(1186 + 23 * clamp((ax - 55) / 12), z < 60 ? 664 + (56 - z) : 607 + 1.35 * (82 - z));
    amount = 0.82;
  } else if (n === 'alloy' && y > 153 && z > 52 && ax < 34) {
    // Pale grille slats over a deep recess, as in the two-dimensional cel.
    light *= 1.42;
  } else if (n === 'dark' && y > 152 && z > 52 && ax < 34) {
    light *= 0.46;
  } else if (z < 95 && y > 148 && ax < 33 && n === 'rim') {
    sample = front(860 + x, 312 - (z - 72));
    amount = 0.83;
  } else if (n === 'alloy' && z < 54 && Math.abs(y) > 143) {
    sample = chrome(0.5 + (Math.sign(y) * x) / 148, (50 - z) / 18);
    amount = 0.91;
  } else if (t.occupant && n === 'cargo' && (!t.driver || z < 102)) {
    // Keep the drawn wheel out of the jacket. The folded sleeves and
    // hands meet the actual rim, even when only one arm is present.
    sample = front(881 + (Math.floor(y * 0.6) % 7), 177 + (Math.floor(z * 0.9) % 9));
    amount = 0.78;
    light = 0.81 + 0.31 * Math.abs(t.nz) + 0.09 * Math.cos(1.34 * y + z * 0.4);
  } else if (t.driver && z > 91) {
    // Blend adjacent painted portraits on the seated figure as the cabin turns.
    const c = Math.cos(viewAngle),
      s = Math.sin(viewAngle);
    const sx = c * (x - 41) + s * (y - 7),
      sy = Math.min(9, pitch * (c * (y - 7) - s * (x - 41)) - up * (z - 109));
    const views = [
      () => side(425 + 1.75 * sx, 197 + 1.85 * sy),
      () => front(326 + 1.16 * sx, 168 + 1.24 * sy),
      () => front(903 + 1.15 * sx, 162 + 1.29 * sy),
      () => front(340 + 1.14 * sx, 537 + 1.28 * sy),
      () => front(922 + 1.14 * sx, 535 + 1.3 * sy),
    ];
    const view = Math.max(0, Math.min(4, 2 + (viewAngle * 8) / Math.PI));
    const p = Math.min(3, Math.floor(view));
    const left = views[p](),
      right = views[p + 1]();
    sample = left.map((value, i) => value + (right[i] - value) * (view - p));
    amount = 1;
    light = 1.18;
  } else if (n === 'seat' && z < 115) {
    sample = side(516 + x * 0.35, 174 - z * 0.12);
    amount = 0.49;
  } else if (n === 'rubber' && z < 67 && ax >= 53) {
    sample = side(318 + Math.sin(x * 0.66) * 5, 372 + Math.sin(y * 0.45) * 5);
    amount = 0.44;
  }
  if (sample) {
    r = r * (1 - amount) + sample[0] * amount;
    g = g * (1 - amount) + sample[1] * amount;
    b = b * (1 - amount) + sample[2] * amount;
  }
  // Keep wear, flecks and glints locked to the actual panels as the car turns.
  if ((n === 'yellow' || n === 'red') && ax > 65 && z > 85.5 && z < 86.8) {
    r = 255;
    g = 224;
    b = 164;
  }
  if (n === 'gold' || n === 'yellow' || n === 'red') {
    // Thin sunlit edges follow the hood, belt line and rain gutters.
    if (n === 'yellow') {
      b += 18;
      if ((y > 70 && z > 83 && ax > 63 && ax < 64.2) || (z > 84 && z < 85 && ax > 65)) light *= 1.21;
    }
    if (n === 'red') {
      g += 6;
      b += 6;
    }
    if (z > 80 && z < 90 && ax > 63 && Math.abs(z - 84) < 0.65) light *= 1.23;
    if (z < 48 && ax > 62) light *= 0.91;
    if (ax < 56 && z < 91 && y < -145) light *= 0.94;
    if (ax > 58 && z < 92) light *= 1.04;
    if (n === 'gold' && ax > 70 && z < 90) light *= 0.95;
  }
  if (n === 'alloy' && y > 149 && z > 53) light *= 0.78;
  if (n === 'dark' && z > 125) light *= 1.31;
  const fleck = 16 * (noise(x, y, z) - 0.5);
  return [r * light + fleck, g * light + fleck, b * (light * 0.93 + 0.07) + fleck];
}
function raster(t, project, w, h, write) {
  const a = project(t.a),
    b = project(t.b),
    c = project(t.c);
  const x1 = b[0] - a[0],
    x2 = c[0] - a[0],
    y1 = b[1] - a[1],
    y2 = c[1] - a[1];
  const det = x1 * y2 - x2 * y1;
  if (Math.abs(det) < 0.001) return;
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
    maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
    maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++) {
      const i = ((x + 0.5 - a[0]) * y2 - (y + 0.5 - a[1]) * x2) / det,
        j = ((y + 0.5 - a[1]) * x1 - (x + 0.5 - a[0]) * y1) / det;
      if (i < -1e-6 || j < -1e-6 || i + j > 1.000001) continue;
      write(y * w + x, i, j, 1 - i - j, a[2] * (1 - i - j) + b[2] * i + c[2] * j);
    }
}
// The far wheels are a little smaller in the drawing. Match the arch cut
// and the rubber exactly at every heading.
function wagonWheelScale(along, cosine) {
  const t = clamp(-along * cosine / 80);
  return 1 - 0.1 * t * t * (3 - 2 * t);
}

// The guides freeze the roll at zero. The first tread mark is invisible at that phase.
function drawRollingWheels(ctx, angle, steer) {
  const { cell, columns, radius, halfWidth } = sweep.tyre;
  const co = Math.cos(angle), si = Math.sin(angle), near = si < 0 ? 0 : 1;
  for (const side of [1 - near, near]) for (const axle of [1, 0]) {
    const sign = side ? -1 : 1;
    const across = sign * sweep.halfTrack, along = sweep.axles[axle];
    const tangent = axle === 0 ? Math.tan(steer) : 0;
    const turn = angle + Math.atan2(tangent, 1 - across / (sweep.axles[0] - sweep.axles[1]) * tangent);
    const s = Math.sin(turn), c = Math.cos(turn);
    const tile = Math.round(Math.atan2(Math.abs(s), Math.abs(c)) * 180 / Math.PI / sweep.stepDegrees);
    ctx.save();
    ctx.translate(CX + across * co + along * si, CY + pitch * (along * co - across * si) - radius);
    if (side === near) {
      ctx.save();
      const arch = radius + 7;
      ctx.transform(arch * si, pitch * arch * co, 0, -arch, sign * halfWidth * co, 3 - sign * halfWidth * pitch * si);
      ctx.fillStyle = '#2f231b';
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.rect(-cell / 2, -radius * .48, cell, cell);
      ctx.clip();
    }
    const scale = wagonWheelScale(along, co);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.scale(s * c < 0 ? -1 : 1, 1);
    ctx.drawImage(tyres.img, tile % columns * cell, Math.floor(tile / columns) * cell, cell, cell,
      -cell / 2, -cell / 2, cell, cell);
    ctx.restore();
    const t = clamp((Math.abs(s) - .15) / .37);
    if (t < 1) for (const cycle of [1 / 3, 2 / 3]) {
      const arc = .35 + .92 * cycle, d = Math.cos(arc) * radius * Math.sign(c);
      ctx.save();
      ctx.transform(c, -pitch * s, 0, 1, d * s, radius * Math.sin(arc) + pitch * d * c);
      ctx.fillStyle = '#b09778';
      ctx.globalAlpha *= .42 * (1 - t * t * (3 - 2 * t)) * Math.sin(Math.PI * cycle);
      ctx.fillRect(-6, 0, 5, 1);
      ctx.fillRect(1, .7, 5, 1);
      ctx.restore();
    }
    if (-sign * s > .001) {
      const r = radius - 4, disc = rims.h, index = side * 2 + axle;
      ctx.transform(s * r, pitch * c * r, 0, -r, sign * halfWidth * c, -sign * halfWidth * pitch * s);
      ctx.drawImage(rims.img, (4 + index) * disc, 0, disc, disc, -1, -1, 2, 2);
      ctx.drawImage(rims.img, index * disc, 0, disc, disc, -.68, -.68, 1.36, 1.36);
    }
    ctx.restore();
  }
}

// Cut out the tyres using a depth test against a pair of solid cylindrical
// proxies. The outer fender still hides the top of each wheel, as it should.
function wheelMask(co, si, scale, depth, data) {
  const w = W * scale;
  for (const sign of [-1, 1])
    for (const along of sweep.axles) {
      const across = sign * sweep.halfTrack;
      const factor = wagonWheelScale(along, co),
        radius = sweep.tyre.radius * factor,
        halfWidth = 6 * factor;
      const hx = CX + across * co + along * si,
        hy = CY + pitch * (along * co - across * si) - sweep.tyre.radius;
      const centre = up * (along * co - across * si) + (pitch * sweep.tyre.radius) / up;
      for (let j = Math.max(0, Math.floor((hy - 42) * scale)); j < Math.min((hy + 42) * scale, H * scale); j++) {
        for (let i = Math.floor((hx - 44) * scale); i < (hx + 44) * scale; i++) {
          const index = j * w + i;
          if (depth[index] < -900) continue;
          const x = (i + 0.5) / scale - hx,
            y = (j + 0.5) / scale - hy;
          const k = co * co + pitch ** 2,
            b = x * si * co - y * pitch;
          const disc = b * b - k * ((x * si) ** 2 + y * y - radius ** 2);
          if (disc <= 0) continue;
          let lo = (-b - Math.sqrt(disc)) / k,
            hi = (-b + Math.sqrt(disc)) / k;
          if (Math.abs(si) > 0.00001) {
            const e = (x * co - halfWidth) / si,
              f = (x * co + halfWidth) / si;
            lo = Math.max(lo, Math.min(e, f));
            hi = Math.min(hi, Math.max(e, f));
          } else if (Math.abs(x) > halfWidth) continue;
          if (hi > lo && centre + up * hi + (pitch * (pitch * hi - y)) / up > depth[index]) {
            depth[index] = -999;
            data[index * 4 + 3] = 0;
          }
        }
      }
    }
}
function solid(triangles, rad, onlyDoor) {
  const co = Math.cos(rad),
    si = Math.sin(rad);
  const s = 3,
    w = s * W,
    h = s * H;
  // A single orthographic camera for panels, glazing, wheels and cargo.
  // Its depth buffer uses the same rotation as its two screen axes.
  const project = (p) => [
    (CX + p.x * co + p.y * si) * s,
    (CY + pitch * (p.y * co - p.x * si) - up * p.z) * s,
    up * (p.y * co - p.x * si) + pitch * p.z,
  ];
  const lightP = (p) => [
    (p.x * co + p.y * si + 0.64 * p.z + 220) * 2,
    (p.y * co - p.x * si - 0.43 * p.z + 305) * 2,
    p.z,
  ];
  // The roof shades the interior. Hugo's sleeve must never project a
  // second silhouette through the closed door onto the outer wing.
  const shadow = new Float32Array(1100 * 1030).fill(-999);
  for (const t of triangles)
    if (t.name !== 'glass' && !t.occupant)
      raster(t, lightP, 1100, 1030, (idx, i, j, k, d) => {
        if (d > shadow[idx]) shadow[idx] = d;
      });
  const ctx = sz(w, h),
    image = ctx.createImageData(w, h),
    data = image.data;
  const cockpit = new Uint8Array(w * h);
  const depth = new Float32Array(w * h).fill(-999),
    edge = new Float32Array(w * h);
  for (const t of triangles) {
    let nx = t.nx * co + t.ny * si,
      ny = t.ny * co - t.nx * si,
      nz = t.nz;
    if (ny * up + nz * pitch < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const direct = Math.max(0, (-0.64 * nx + 0.43 * ny + nz) / 1.26);
    const brightness = 0.995 + 0.025 * nz + 0.135 * direct;
    const { a, b, c } = t;
    const glass = t.name === 'glass';
    raster(t, project, w, h, (idx, i, j, k, d) => {
      if (depth[idx] > d + 0.0001) return;
      if (glass && Math.abs(depth[idx] - d) < 0.015) return;
      depth[idx] = d;
      edge[idx] = 0.47 * nx + 0.23 * ny + 0.3 * nz;
      const x = a.x * k + b.x * i + c.x * j,
        y = a.y * k + b.y * i + c.y * j,
        z = a.z * k + b.z * i + c.z * j;
      const u = a.u * k + b.u * i + c.u * j,
        v = a.v * k + b.v * i + c.v * j;
      const p = lightP({ x, y, z }),
        id = Math.floor(p[0]) + Math.floor(p[1]) * 1100;
      let sh = 0;
      for (const di of [0, 2, -2, 2200, -2200]) if (shadow[id + di] > z + 2) sh++;
      let light = brightness * (1 - 0.053 * sh) * (0.9 + 0.1 * Math.min(1, z / 60));
      // Recesses behind the arch lips and the cabin-facing side of the
      // scuttle are shadowed, even when seen through the far window.
      if (t.name === 'yellow' && z < 79 && Math.abs(x) < 70 && Math.abs(y) > 68 && Math.abs(y) < 136) light *= 0.28;
      // Inner faces of the doors are lined in dark fabric.
      if (Math.abs(x) > 62 && z < 93 && Math.abs(y) < 75 && x * (nx * co - ny * si) < 0 && Math.abs(t.nx) > 0.9)
        light *= 0.45;
      if (t.name === 'lamp') light = 1.05;
      const rgb = ink(
          t,
          a.tx * k + b.tx * i + c.tx * j,
          a.ty * k + b.ty * i + c.ty * j,
          a.tz * k + b.tz * i + c.tz * j,
          u,
          v,
          light,
          a.along * k + b.along * i + c.along * j,
          rad,
        ),
        o = idx * 4;
      // Resolve the nearest pane once. See Hugo and the steering wheel
      // through it, never stray body panels or glass on the other side.
      if (!glass) cockpit[idx] = Number(t.occupant || t.name === 'steering');
      const seal = glass && rgb[3];
      const alpha = seal ? 1 : glass && cockpit[idx] ? 0.09 : glass && !onlyDoor ? 1 - 0.72 * t.open : 1;
      for (let ch = 0; ch < 3; ch++) data[o + ch] = alpha * rgb[ch] + (1 - alpha) * data[o + ch];
      data[o + 3] = glass && !seal && onlyDoor ? 90 : 255;
    });
  }
  if (!onlyDoor) wheelMask(co, si, s, depth, data);
  for (let idx = 0; idx < depth.length; idx++) {
    if (depth[idx] < -900) continue;
    let line = 0,
      occ = 0;
    for (const di of [2, -2, w * 2, -w * 2]) {
      const dz = depth[idx] - depth[idx + di];
      if (dz > 6) line = Math.max(line, dz > 800 ? 0.94 : 0.6);
      else if (dz > 0.45 && Math.abs(edge[idx] - edge[idx + di]) > 0.25) line = Math.max(line, 0.34);
      const dif = depth[idx + di * 5] - depth[idx];
      if (dif > 8 && dif < 67) occ += 0.09;
    }
    const mult = (1 - line) * (1 - occ * 0.82),
      o = idx * 4;
    for (let i = 0; i < 3; i++) data[o + i] = data[o + i] * mult + [28, 17, 15][i] * (1 - mult);
  }
  ctx.putImageData(image, 0, 0);
  const out = sz(W * sweep.resolution, H * sweep.resolution);
  out.drawImage(ctx.canvas, 0, 0, out.canvas.width, out.canvas.height);
  return out.canvas;
}

export function still(degrees, theta = 0, seated = false, doorOnly = false, oneArm = false) {
  const shape = geometry(theta, seated, doorOnly, oneArm);
  const body = solid(shape, (degrees * Math.PI) / 180, doorOnly);
  const ctx = sz(480, 363);
  const scale = 363 / sweep.unit;
  ctx.translate(240, 0.76 * 363);
  ctx.scale(scale, scale);
  ctx.translate(-CX, -CY);
  if (!doorOnly) drawRollingWheels(ctx, degrees * Math.PI / 180, 0);
  ctx.drawImage(body, 0, 0, W, H);
  return ctx.canvas.toDataURL();
}
const moving = geometry(0, true, false);

export function pose(ctx, x, y, height, frame, steer) {
  const angle = (frame * sweep.stepDegrees - 45) * Math.PI / 180;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(height / sweep.unit, height / sweep.unit);
  ctx.translate(-CX, -CY);
  drawRollingWheels(ctx, angle, steer);
  ctx.drawImage(solid(moving, angle, false), 0, 0, W, H);
  ctx.restore();
}
