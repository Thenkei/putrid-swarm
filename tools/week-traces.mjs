#!/usr/bin/env node
// Takes out of a painting what a later night leaves in it, and hands each trace back as a picture laid over.
//
//   node tools/week-traces.mjs --piece    # art/raw/morning_*_crop.png, the pieces given to the retouches
//   node tools/week-traces.mjs            # art/raw/<base>.png and art/raw/<layer>.png for every painting below
//   node tools/process-art.mjs --only <the ids it prints>
//
// The morning garden, the control-room door giving way and the overrun garden were each painted once, with the
// whole week in them: the Mower's strip and his mower, la Maire's lectern, the three neighbours in the doorway.
// A retouch takes a trace out, but an image edit repaints the whole picture a little. So only the trace is taken
// from the retouch, through a soft mask, and everything else stays the painting to the pixel: that is the base.
// What was taken out is kept as a layer, the painting's own pixels cut to the same mask, which the game lays back
// over the base once the night it belongs to has been played (src/core/pictures.ts says when).
// The one-armed twin of the morning is a layer too, so every trace sits the same on both.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raw = (id) => join(ROOT, 'art', 'raw', `${id}.png`);

// How far around a zone the retouch is compared with the painting, and how far a slipped retouch is looked for.
const RING = 28;
const SEARCH = 3;
// A layer that gives the painting back is whole wherever the base is not the painting any more.
const RESTORE = 4;

const PAINTINGS = [
  {
    // The garden behind the morning report, 1536x1024.
    painting: join(ROOT, 'art', 'concepts', '17-morning-after.png'),
    base: 'plate_morning_base',
    retouches: {
      // The whole picture with the strip, the mower, the lectern and the megaphone gone.
      cleared: { id: 'plate_morning_first' },
      // The foot of the steps without the mower, the strip running up to them.
      machineGone: { id: 'morning_machine_gone', crop: 'morning_machine_crop', piece: { left: 900, top: 400, width: 360, height: 240 } },
      // The path of the side gate without its paw prints.
      pawsGone: { id: 'morning_paws_gone', crop: 'morning_paws_crop', piece: { left: 1116, top: 426, width: 420, height: 280 } },
      // The whole picture with his left sleeve empty and knotted.
      oneArm: { id: 'plate_morning_one_arm' },
    },
    zones: {
      // The mown band from the foot of the steps to the bottom edge, and the lawn the mower stands on.
      lawn: {
        feather: 5,
        outlines: [[[984, 486], [1000, 490], [1060, 495], [1098, 500], [1130, 510], [1128, 578], [1098, 598], [1030, 596], [936, 700], [846, 800], [772, 900], [716, 990],
          [686, 1044], [514, 1044], [551, 990], [626, 890], [711, 790], [796, 690], [883, 590]]],
      },
      // The push reel mower, from its handle across the steps to its wheels and their shadow.
      machine: { feather: 3, outlines: [[[1070, 444], [1134, 448], [1134, 500], [1130, 586], [1110, 614], [1040, 618], [998, 606], [1002, 580], [1020, 538], [1046, 508], [1062, 470]]] },
      // The paw prints: along the path from the lean-to through the side gate, and the smudged ones toward the steps.
      paws: {
        feather: 3,
        outlines: [
          [[1258, 464], [1290, 470], [1310, 500], [1345, 522], [1372, 536], [1412, 552], [1420, 580], [1412, 606], [1432, 616], [1450, 640], [1500, 660], [1552, 668],
            [1552, 702], [1440, 692], [1404, 652], [1380, 626], [1384, 590], [1376, 575], [1340, 566], [1300, 545], [1270, 520], [1252, 496]],
          [[1132, 470], [1256, 467], [1258, 489], [1132, 491]],
        ],
      },
      // The lectern with its cockade, the megaphone lying against its foot.
      lectern: {
        feather: 4,
        outlines: [[[1222, 676], [1262, 656], [1338, 648], [1372, 670], [1372, 702], [1348, 714], [1366, 790], [1364, 814], [1316, 844], [1226, 824], [1196, 820], [1168, 802],
          [1168, 762], [1190, 750], [1226, 766], [1226, 702]]],
      },
      // The man in the doorway, up to the porch post on his left and down to his soles: the twin has the mower's handle just below.
      man: { feather: 2, outlines: [[[1030, 262], [1100, 262], [1111, 300], [1112, 372], [1108, 447], [1040, 447], [1036, 372], [1022, 340], [1022, 310], [1040, 300]]] },
    },
    // What the base takes from which retouch; a later line wins where two zones overlap.
    removed: [['machine', 'machineGone'], ['lawn', 'cleared'], ['lectern', 'cleared'], ['paws', 'pawsGone']],
    layers: {
      // The strip he mowed, without the mower: where it stood, the retouch.
      morning_strip: { zones: ['lawn'], from: 'painting', except: [['machine', 'machineGone']] },
      morning_machine: { zones: ['machine'], from: 'painting' },
      morning_paws: { zones: ['paws'], from: 'painting' },
      morning_lectern: { zones: ['lectern'], from: 'painting' },
      morning_one_arm: { zones: ['man'], from: 'oneArm' },
    },
  },
  {
    // The door of the control room giving way, 1536x1024, painted with three neighbours among those who come through.
    painting: raw('plate_finale_desk'),
    base: 'plate_finale_desk_base',
    retouches: {
      // The whole picture with the three of them repainted as people nobody knows, each in the same pose.
      nobody: { id: 'plate_finale_desk_early' },
    },
    zones: {
      // The Mower on the left, from his hair to his shoe and to both gloves. The three zones meet along shared lines.
      mower: {
        feather: 2.5,
        outlines: [[[330, 238], [430, 232], [490, 262], [520, 300], [575, 318], [604, 335], [624, 380], [624, 418], [642, 450], [648, 483], [692, 499], [700, 560], [688, 582],
          [600, 585], [590, 640], [575, 720], [570, 812], [410, 816], [395, 760], [330, 745], [300, 722], [240, 708], [160, 700], [150, 620], [170, 540], [200, 440], [270, 340]]],
      },
      // Gérard in the middle: his head, his overalls with the spanner in the bib, both arms, his legs down to the fallen door.
      mechanic: {
        feather: 2.5,
        outlines: [[[745, 150], [840, 145], [880, 190], [900, 240], [962, 268], [1000, 292], [1011, 300], [1013, 345], [1000, 366], [965, 385], [920, 392], [870, 385], [840, 395],
          [800, 430], [775, 470], [760, 520], [735, 600], [688, 582], [700, 560], [692, 499], [648, 483], [642, 450], [624, 418], [624, 380], [604, 335], [640, 300], [690, 250],
          [730, 200]]],
      },
      // La Factrice on the right: her cap and its badge, her uniform, the strap of the satchel, both hands.
      mail: {
        feather: 2.5,
        outlines: [[[1016, 222], [1060, 205], [1130, 208], [1168, 235], [1180, 280], [1215, 330], [1260, 380], [1300, 395], [1305, 470], [1250, 500], [1240, 540], [1140, 545],
          [1090, 520], [1068, 470], [1040, 420], [1012, 392], [1000, 366], [1013, 345], [1011, 300]]],
      },
    },
    removed: [['mower', 'nobody'], ['mechanic', 'nobody'], ['mail', 'nobody']],
    layers: {
      finale_desk_mower: { zones: ['mower'], from: 'painting' },
      finale_desk_mechanic: { zones: ['mechanic'], from: 'painting' },
      finale_desk_mail: { zones: ['mail'], from: 'painting' },
    },
  },
  {
    // The overrun garden behind the end screen of a fallen house, 1536x1024.
    painting: raw('plate_gameover'),
    base: 'plate_gameover_base',
    retouches: {
      // The whole picture with the mower, the lectern and the megaphone gone. It also lost the horn cart, which is
      // Hugo's own and stays: nothing is taken from the retouch on that side of the garden.
      cleared: { id: 'plate_gameover_early' },
    },
    zones: {
      // The push mower left standing in front of the porch.
      machine: { feather: 2.5, outlines: [[[1100, 576], [1160, 580], [1162, 612], [1128, 690], [1140, 704], [1138, 736], [1094, 750], [1028, 738], [1012, 712], [1014, 690], [1042, 676], [1064, 636], [1090, 590]]] },
      // The lectern with its cockade, the megaphone lying against its foot.
      lectern: {
        feather: 3,
        outlines: [[[1212, 762], [1255, 742], [1326, 722], [1344, 726], [1358, 770], [1344, 796], [1362, 888], [1356, 900], [1310, 924], [1216, 898], [1196, 902], [1166, 892], [1150, 872],
          [1150, 836], [1170, 822], [1212, 836], [1214, 800]]],
      },
    },
    removed: [['machine', 'cleared'], ['lectern', 'cleared']],
    layers: {
      gameover_machine: { zones: ['machine'], from: 'painting' },
      gameover_lectern: { zones: ['lectern'], from: 'painting' },
    },
  },
];

/** A zone as a soft mask of the painting's size: 255 inside its outlines, fading out over the feather. */
async function softMask(zone, width, height) {
  const polygons = zone.outlines.map((outline) => `<polygon points="${outline.map((p) => p.join(',')).join(' ')}" fill="white"/>`).join('');
  return sharp(Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${polygons}</svg>`)).greyscale().blur(zone.feather).raw().toBuffer();
}

/** A retouch as RGB of the painting's size: a retouched piece is put back where it was cut, the rest is left empty. */
async function loadRetouch(retouch, width, height) {
  if (!retouch.piece) return { data: await sharp(raw(retouch.id)).removeAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer(), piece: { left: 0, top: 0, width, height } };
  const { piece } = retouch;
  const small = await sharp(raw(retouch.id)).removeAlpha().resize(piece.width, piece.height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < piece.height; y++) small.copy(data, ((y + piece.top) * width + piece.left) * 3, y * piece.width * 3, (y + 1) * piece.width * 3);
  return { data, piece };
}

function boundsOf(zone, width, height, margin) {
  const xs = zone.outlines.flat().map((p) => p[0]);
  const ys = zone.outlines.flat().map((p) => p[1]);
  return {
    x0: Math.max(0, Math.floor(Math.min(...xs) - margin)), y0: Math.max(0, Math.floor(Math.min(...ys) - margin)),
    x1: Math.min(width, Math.ceil(Math.max(...xs) + margin)), y1: Math.min(height, Math.ceil(Math.max(...ys) + margin)),
  };
}

if (process.argv.includes('--piece')) {
  for (const { painting, retouches } of PAINTINGS) {
    for (const { crop, piece } of Object.values(retouches)) {
      if (!piece) continue;
      await sharp(painting).extract(piece).resize(1536, 1024, { fit: 'fill', kernel: 'lanczos3' }).png().toFile(raw(crop));
      console.log(`✓ ${crop}: ${piece.width}x${piece.height} of the painting at ${piece.left},${piece.top}, enlarged to 1536x1024`);
    }
  }
  process.exit(0);
}

const written = [];
for (const { painting, base, retouches, zones, removed, layers } of PAINTINGS) {
  const source = await sharp(painting).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = source.info;
  const masks = {};
  for (const [name, zone] of Object.entries(zones)) masks[name] = await softMask(zone, width, height);
  // Everything any retouch changes: outside it, two pictures of the same garden should be the same garden.
  const anyZone = Buffer.alloc(width * height);
  for (const mask of Object.values(masks)) for (let i = 0; i < mask.length; i++) if (mask[i] > anyZone[i]) anyZone[i] = mask[i];
  const pictures = { painting: { data: source.data, piece: { left: 0, top: 0, width, height } } };
  for (const [name, retouch] of Object.entries(retouches)) pictures[name] = await loadRetouch(retouch, width, height);

  // An image edit also shifts the palette of what it repaints. Each retouch is brought back to the painting's own
  // light and contrast, channel by channel, measured where the two pictures show the same thing.
  const matched = [];
  for (const [name, { data, piece }] of Object.entries(pictures)) {
    if (name === 'painting') continue;
    const stats = [0, 1, 2].map(() => ({ n: 0, a: 0, aa: 0, b: 0, bb: 0 }));
    for (let y = piece.top; y < piece.top + piece.height; y++) {
      for (let x = piece.left; x < piece.left + piece.width; x++) {
        const i = y * width + x;
        if (anyZone[i]) continue;
        for (let c = 0; c < 3; c++) {
          const a = source.data[i * 3 + c], b = data[i * 3 + c], s = stats[c];
          s.n++; s.a += a; s.aa += a * a; s.b += b; s.bb += b * b;
        }
      }
    }
    const fit = stats.map((s) => {
      const meanA = s.a / s.n, meanB = s.b / s.n;
      const gain = Math.sqrt((s.aa / s.n - meanA * meanA) / (s.bb / s.n - meanB * meanB));
      return { gain, offset: meanA - gain * meanB };
    });
    for (let y = piece.top; y < piece.top + piece.height; y++) {
      for (let x = piece.left; x < piece.left + piece.width; x++) {
        const i = (y * width + x) * 3;
        for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round(data[i + c] * fit[c].gain + fit[c].offset)));
      }
    }
    matched.push(`${name} ×${fit.map((f) => f.gain.toFixed(2)).join('/')} ${fit.map((f) => (f.offset < 0 ? '' : '+') + f.offset.toFixed(0)).join('/')}`);
  }

  /** Mean difference between the painting and a retouch on the ring around a zone, with the retouch slid by (dx, dy). */
  function mismatch(zoneName, retouchName, dx, dy) {
    const { data, piece } = pictures[retouchName];
    const ring = boundsOf(zones[zoneName], width, height, RING);
    const x0 = Math.max(ring.x0, piece.left + SEARCH), y0 = Math.max(ring.y0, piece.top + SEARCH);
    const x1 = Math.min(ring.x1, piece.left + piece.width - SEARCH), y1 = Math.min(ring.y1, piece.top + piece.height - SEARCH);
    let sum = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (anyZone[y * width + x]) continue;
        sum += Math.abs(source.data[(y * width + x) * 3 + 1] - data[((y + dy) * width + x + dx) * 3 + 1]);
        count++;
      }
    }
    return count ? sum / count : 0;
  }

  // A retouch that slid would break every line that crosses the rim of its zone: refuse it.
  const uses = [...removed, ...Object.values(layers).flatMap((layer) => [...(layer.except ?? []), ...(layer.from === 'painting' ? [] : layer.zones.map((zone) => [zone, layer.from]))])];
  const checked = [];
  for (const [zoneName, retouchName] of uses) {
    const { piece } = pictures[retouchName];
    const inside = boundsOf(zones[zoneName], width, height, 0);
    if (inside.x0 < piece.left || inside.y0 < piece.top || inside.x1 > piece.left + piece.width || inside.y1 > piece.top + piece.height) {
      console.error(`The zone "${zoneName}" reaches outside the piece of "${retouchName}": cut a wider piece.`);
      process.exit(1);
    }
    let best = { dx: 0, dy: 0, value: mismatch(zoneName, retouchName, 0, 0) };
    for (let dy = -SEARCH; dy <= SEARCH; dy++) {
      for (let dx = -SEARCH; dx <= SEARCH; dx++) {
        const value = mismatch(zoneName, retouchName, dx, dy);
        if (value < best.value) best = { dx, dy, value };
      }
    }
    if (best.dx || best.dy) {
      console.error(`The retouch "${retouchName}" sits ${best.dx},${best.dy} px off the painting around "${zoneName}". Paint it again; nothing was written.`);
      process.exit(1);
    }
    checked.push(`${zoneName}←${retouchName} ${best.value.toFixed(1)}`);
  }

  /** Lays `from` over `onto` through a zone's mask. */
  const through = (onto, from, mask) => {
    for (let i = 0; i < mask.length; i++) {
      const m = mask[i] / 255;
      if (!m) continue;
      for (let c = 0; c < 3; c++) onto[i * 3 + c] = Math.round(onto[i * 3 + c] + (from[i * 3 + c] - onto[i * 3 + c]) * m);
    }
  };

  const cleared = Buffer.from(source.data);
  for (const [zoneName, retouchName] of removed) through(cleared, pictures[retouchName].data, masks[zoneName]);
  await sharp(cleared, { raw: { width, height, channels: 3 } }).png().toFile(raw(base));
  written.push(base);

  for (const [id, layer] of Object.entries(layers)) {
    const rgb = Buffer.from(pictures[layer.from].data);
    for (const [zoneName, retouchName] of layer.except ?? []) through(rgb, pictures[retouchName].data, masks[zoneName]);
    const out = Buffer.alloc(width * height * 4);
    let touched = 0;
    for (let i = 0; i < width * height; i++) {
      let m = 0;
      for (const zoneName of layer.zones) m = Math.max(m, masks[zoneName][i]);
      if (!m) continue;
      touched++;
      out[i * 4] = rgb[i * 3];
      out[i * 4 + 1] = rgb[i * 3 + 1];
      out[i * 4 + 2] = rgb[i * 3 + 2];
      out[i * 4 + 3] = layer.from === 'painting' ? Math.min(255, m * RESTORE) : m;
    }
    await sharp(out, { raw: { width, height, channels: 4 } }).png().toFile(raw(id));
    written.push(id);
    console.log(`✓ ${id}: ${touched} pixels`);
  }
  console.log(`✓ ${base}: in register (mean difference around each zone: ${checked.join(', ')})`);
  console.log(`  palette brought back to the painting's (gain and offset of red/green/blue): ${matched.join('; ')}`);
}
console.log(`\nnode tools/process-art.mjs --only ${written.join(',')}`);
