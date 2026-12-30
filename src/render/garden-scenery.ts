import camerasUrl from './garden-cameras.webp';
import windowUrl from './garden-window.webp';
import laundryUrl from './garden-striped-sheet.webp';
import shutterUrl from './window-shutter.webp';
import { sprite } from '../engine/assets';
import { gateSheet } from './garden-gates';
import { calmMotion } from './lighting';

let cameras: HTMLImageElement | undefined;
let kitchen: HTMLImageElement | undefined;
let laundry: HTMLImageElement | undefined;
let shutter: HTMLImageElement | undefined;

function loadSheet(url: string) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image;
}

/** The invitation to guide the neighbour starts these downloads. */
export function warmGardenArt(): readonly HTMLImageElement[] {
  return [
    cameras ??= loadSheet(camerasUrl),
    kitchen ??= loadSheet(windowUrl),
    laundry ??= loadSheet(laundryUrl),
    shutter ??= loadSheet(shutterUrl),
    gateSheet(),
  ];
}

/** The camera sees the reverse of the signal window on the greenhouse side. */
const windows = [[95, 104, 37, 66], [98, 84, 34, 70], [684, 94, 54, 67]] as const;

export function windowIsRight(garden: number, feet: number) {
  const [x, , width] = windows[garden]!;
  return feet < x + width / 2;
}

export function signalWindow(ctx: CanvasRenderingContext2D, garden: number, lamp: boolean, amount: number) {
  const [x, y, width, height] = windows[garden]!;
  ctx.save();
  ctx.globalAlpha *= amount;
  ctx.globalCompositeOperation = 'screen';
  const spill = ctx.createRadialGradient(x + width / 2, y + height * .67, 3, x + width / 2, y + height * .67, height * .88);
  spill.addColorStop(0, lamp ? '#ecac5970' : '#ede1b23b');
  spill.addColorStop(1, '#ffba6d00');
  ctx.fillStyle = spill;
  ctx.fillRect(x - height, y - height, width + height * 2, height * 3);
  // The curtain parts from one edge. The lamp light grows inside both panes.
  ctx.fillStyle = lamp ? '#ffcb8054' : '#e8dfbb39';
  for (let pane = 0; pane < 2; pane++) {
    const paneWidth = (width / 2 - 4) * (lamp ? 1 : .15 + amount * .45);
    ctx.fillRect(x + pane * width / 2 + 2, y + 2, paneWidth, height / 2 - 4);
    ctx.fillRect(x + pane * width / 2 + 2, y + height / 2 + 2, paneWidth, height / 2 - 4);
  }
  ctx.restore();
}

const LINE_LEFT = 443 * 900 / 1080;
const LINE_WIDTH = 114 * 900 / 1080;

/** The washing a crouched man disappears behind, in feed pixels. */
export function sheetSpan(): readonly [number, number] {
  return [LINE_LEFT, LINE_LEFT + LINE_WIDTH];
}

export function sheetContact(handX: number) {
  return Math.max(0, Math.min(1, (handX - LINE_LEFT) / 13, (LINE_LEFT + LINE_WIDTH - handX) / 13));
}

/** Red hem from the painted washing-line plate, first glimpsed behind the hedge. */
export function gardenLaundry(ctx: CanvasRenderingContext2D, garden: number, handX: number, handY: number, carrying: boolean, time: number) {
  if (!laundry?.complete || !laundry.naturalWidth) return;
  ctx.save();
  if (garden === 0) {
    // The hedge hides the lower corner. The line follows the two existing posts.
    ctx.strokeStyle = '#796b58';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(410, 144);
    ctx.quadraticCurveTo(483, 157, 554, 145);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(439, 135); ctx.lineTo(525, 135); ctx.lineTo(525, 192);
    ctx.quadraticCurveTo(486, 185, 439, 190); ctx.closePath(); ctx.clip();
    ctx.globalAlpha = .87;
    ctx.drawImage(laundry, 453, 146, 61, 48);
  } else if (garden === 1) {
    // Keep the two pegs fixed. Only the cloth around his upturned palm gathers.
    const contact = carrying ? sheetContact(handX) : 0;
    const strips = 57;
    for (let i = 0; i < strips; i++) {
      const u = (i + .5) / strips;
      const x = LINE_LEFT + u * LINE_WIDTH;
      const breeze = time ? Math.sin(time * 1.8 + 3 * u) * 1.4 : 0;
      const distance = Math.min(1, Math.abs(x - handX) / 39);
      const fall = (1 + Math.cos(distance * Math.PI)) / 2;
      const bottom = 249 + breeze - (249 - handY - 2) * contact * fall;
      ctx.drawImage(laundry, i * 2, 0, 2, 100, LINE_LEFT + i * LINE_WIDTH / strips, 98, LINE_WIDTH / strips + .35, bottom - 98);
    }
  } else {
    // The reflection lives in three separate panes. Keep every greenhouse bar in front.
    ctx.beginPath();
    for (const [left, right] of [[269, 287], [290, 313], [317, 343]]) {
      ctx.rect(left!, 129, right! - left!, 38);
      ctx.rect(left!, 171, right! - left!, 30);
    }
    ctx.clip();
    ctx.translate(345, 131);
    ctx.scale(-1, 1);
    ctx.globalAlpha = .57;
    ctx.drawImage(laundry, 0, 0, 79, 58);
  }
  ctx.restore();
}

export function paintGardenPlate(ctx: CanvasRenderingContext2D, garden: number) {
  warmGardenArt();
  const sheet = cameras!;
  if (sheet.complete && sheet.naturalWidth) {
    const height = sheet.naturalHeight / 3;
    // Inset two rows: the image filter must never sample the adjoining camera.
    ctx.drawImage(sheet, 0, garden * height + 2, sheet.naturalWidth, height - 4, 0, 16, 900, 328);
  } else {
    const fallback = sprite('plate_orchard');
    if (fallback) ctx.drawImage(fallback.img, 0, 16, 900, 328);
  }
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/**
 * Both outcomes use the same camera and the same cottage as the final crossing. With `reveal` the feed's last picture
 * gives way to the still: at once to the kitchen lighting up, after a held moment to the window that stays dark.
 */
export function gardenAftermath(canvas: HTMLCanvasElement, home: boolean, reveal = false) {
  warmGardenArt();
  const sheet = kitchen!;
  const calm = calmMotion();
  const duration = 1.15;
  const hold = home ? 0 : .5, fade = home ? .4 : 1.2;
  let age = reveal && !calm ? 0 : Infinity;
  let last: HTMLCanvasElement | undefined;
  if (age === 0) {
    last = document.createElement('canvas');
    last.width = canvas.width;
    last.height = canvas.height;
    last.getContext('2d')?.drawImage(canvas, 0, 0);
  }
  const paint = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx || !sheet.naturalWidth) return;
    const height = sheet.naturalHeight / 2;
    const crop = sheet.naturalWidth * canvas.height / canvas.width;
    const y = (home ? 0 : height) + (height - crop) / 2;
    ctx.drawImage(sheet, 0, y, sheet.naturalWidth, crop, 0, 0, canvas.width, canvas.height);
    const w = canvas.width, h = canvas.height;
    const lit = age - hold;
    if (home && lit < duration) {
      const t = Math.max(0, (lit - .12) / (duration - .12));
      const strength = (1 - t) ** 2;
      // Keep the distant town and its lamps fixed. Only the cottage and its reflection warm up.
      for (const [x, yy, radius] of [[.33, .39, .32], [.848, .45, .16]] as const) {
        const shade = ctx.createRadialGradient(x * w, yy * h, 5, x * w, yy * h, radius * w);
        shade.addColorStop(0, `rgba(8, 15, 23, ${.86 * strength})`);
        shade.addColorStop(.46, `rgba(8, 15, 23, ${.68 * strength})`);
        shade.addColorStop(1, 'transparent');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, w, h);
      }
    }
    const left = last ? 1 - clamp01((age - hold) / fade) : 0;
    if (last && left > 0) {
      ctx.save();
      ctx.globalAlpha = left;
      ctx.drawImage(last, 0, 0);
      ctx.restore();
    }
  };
  if (sheet.complete && sheet.naturalWidth) paint();
  else {
    // A fast loss or a slow connection can reach the still before it has decoded.
    if (!last) {
      const ctx = canvas.getContext('2d');
      if (ctx) paintGardenPlate(ctx, 2);
    }
    void sheet.decode().then(paint).catch(() => {});
  }
  const end = hold + Math.max(fade, duration);
  return (dt: number) => {
    if (age >= end) return;
    age = calmMotion() ? end : Math.min(end, age + dt);
    paint();
  };
}

/**
 * The window of his study, as it is painted (src/assets/epic-neighbour.webp): the size of the painting, how high he
 * looks from, and where the lines of the frame run to, far off on the left. That is all a camera needs to hang
 * something true to the frame. The unit is a pixel of the painting at the jamb the first leaf hangs from.
 */
const STUDY = { width: 1280, height: 540, eye: 177, vanish: -1422, jamb: 218.5 } as const;
const FAR = 1000;
const SLANT = Math.atan(FAR / (STUDY.width / 2 - STUDY.vanish));
const ALONG = [Math.cos(SLANT), -Math.sin(SLANT)] as const, OUTWARD = [Math.sin(SLANT), Math.cos(SLANT)] as const;
/** The two leaves in window-shutter.webp (tools/window-shutter.mjs), its scale, and the height their foot hangs at. */
const LEAVES = [{ left: 0, width: 640 }, { left: 640, width: 548 }] as const;
const LEAF_SCALE = 1.31, LEAF_FOOT = 262, LEAF_THICK = 22;
/** How far along the wall each leaf hangs, and its width: the second hangs from the other jamb, out of the picture. */
const HUNG = [{ at: 0, wide: 488 }, { at: 998, wide: 506 }] as const;
const SHUTTER_SECONDS = 3;
/** How far open each leaf stands, in degrees: the first comes home, the second stops on a hand's width, looks, and is pushed to a slit. */
const SWING = [[[0, 142], [.78, 0]], [[.16, 104], [1.02, 27], [2.1, 21], [SHUTTER_SECONDS, 8.5]]] as const;

function opening(swing: readonly (readonly [number, number])[], age: number) {
  for (let i = 1; i < swing.length; i++) {
    const [from, wide] = swing[i - 1]!, [to, narrow] = swing[i]!;
    if (age > to) continue;
    const t = clamp01((age - from) / (to - from));
    return (wide + (narrow - wide) * t * t * (3 - 2 * t)) * Math.PI / 180;
  }
  return swing.at(-1)![1] * Math.PI / 180;
}

/**
 * What is seen through the window: the panes over the rail, its brass knob left out of them, then the open sash down
 * to the sill. Where the painting ends the glass goes on: only the frame has an edge.
 */
const PANES = [
  [[218.5, -40], [218.5, 56.4], [514.5, 40.5], [514.5, -40]],
  [[546, -40], [546, 38], [651, 32.3], [664, 31.5], [679, 28], [678.5, 17], [682, 13.5], [688, 14.5], [692, 10], [696, 6.3], [707, 6.3], [711, 9.5], [715, 12.5], [720, 11], [725, 14], [726, 21], [724, 27], [736, 27.6], [926, 16.5], [926, -40]],
  [[962, -40], [962, 15.3], [1195, 5.5], [1330, -.5], [1330, -40]],
  [[218.5, 88.2], [590, 68.4], [980, 47.8], [1330, 27.6], [1330, 572], [1111, 540], [1042, 529.6], [987, 521], [920, 512], [855, 502.6], [785, 492.6], [715, 481], [667, 472.4], [590, 463.4], [535, 455.6], [492, 449.8], [432, 440], [382, 432.4], [332, 424.8], [236, 413], [218.5, 415.4]],
] as const;

/** One leaf hung in the window, a column at a time, each as tall as it is near. */
function hangLeaf(ctx: CanvasRenderingContext2D, art: HTMLImageElement, side: 0 | 1, open: number) {
  const { at, wide } = HUNG[side], { left, width } = LEAVES[side], way = side ? -1 : 1;
  const middle = STUDY.width / 2, tall = art.naturalHeight / LEAF_SCALE;
  const hinge = [STUDY.jamb - middle + at * ALONG[0], FAR + at * ALONG[1]] as const;
  const turn = (a: number, b: number) => [way * a * ALONG[0] + b * OUTWARD[0], way * a * ALONG[1] + b * OUTWARD[1]] as const;
  const run = turn(Math.cos(open), Math.sin(open)), out = turn(-Math.sin(open), Math.cos(open));
  /** Draws what of the plane from `from`, going along `dir`, falls on each column of the picture. */
  const plane = (from: readonly [number, number], dir: readonly [number, number], length: number, column: (along: number) => number) => {
    const seen = (along: number) => middle + FAR * (from[0] + along * dir[0]) / (from[1] + along * dir[1]);
    const a = seen(0), b = seen(length), last = Math.min(STUDY.width, Math.max(a, b));
    for (let x = Math.max(0, Math.floor(Math.min(a, b))); x < last; x++) {
      const t = (x + .5 - middle) / FAR;
      const along = Math.max(0, Math.min(length, (t * from[1] - from[0]) / (dir[0] - t * dir[1])));
      const near = FAR / (from[1] + along * dir[1]);
      // The edge falls between two columns: it covers its share of the last one.
      ctx.globalAlpha = Math.min(1, last - x);
      ctx.drawImage(art, column(along), 0, 1, art.naturalHeight, x, STUDY.eye + (LEAF_FOOT - tall) * near, 1, tall * near);
    }
    ctx.globalAlpha = 1;
    return [a, b] as const;
  };
  const edge = [hinge[0] + wide * run[0], hinge[1] + wide * run[1]] as const;
  plane(hinge, run, wide, along => left + Math.max(0, Math.min(width - 1, side ? (wide - along) * LEAF_SCALE : along * LEAF_SCALE)));
  if (side) return;
  // The window is seen from its right: the thickness of the first leaf shows, in the last of the day.
  const [from, to] = plane(edge, out, LEAF_THICK, along => left + width - 3 - along);
  if (to <= from) return;
  ctx.fillStyle = 'rgba(16, 19, 28, .5)';
  ctx.fillRect(from, 0, to - from, STUDY.height);
}

/**
 * Hugo pulls his own shutter to on the man at the wicket. The painting of his window stays where it is, and the two
 * leaves come in behind its frame: the first is pulled home, the second holds on a hand's width with him in it, and
 * leaves a slit. Refusing has a picture of its own, as the two ends of a crossing do. `lamp`: whether his is lit.
 */
export function gardenShutter(canvas: HTMLCanvasElement, lamp: boolean) {
  warmGardenArt();
  const art = shutter!;
  const { width, height } = STUDY;
  const wood = document.createElement('canvas');
  for (const sheet of [canvas, wood]) { sheet.width = width; sheet.height = height; }
  const panes = new Path2D();
  for (const pane of PANES) {
    pane.forEach(([x, y], i) => { if (i) panes.lineTo(x, y); else panes.moveTo(x, y); });
    panes.closePath();
  }
  const room = new Path2D(panes);
  room.rect(0, 0, width, height);
  let age = calmMotion() ? SHUTTER_SECONDS : 0;
  const paint = () => {
    const ctx = canvas.getContext('2d'), ink = wood.getContext('2d');
    if (!ctx || !ink) return;
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, width, height);
    // The second leaf shuts against the first.
    hangLeaf(ink, art, 1, opening(SWING[1], age));
    hangLeaf(ink, art, 0, opening(SWING[0], age));
    ink.globalCompositeOperation = 'source-atop';
    // The lamp stands against the first jamb, its shade turned down on the sill: the light it leaves on the boards.
    const light = ink.createRadialGradient(230, 372, 10, 230, 372, lamp ? 900 : 1100);
    for (const [at, tone] of lamp
      ? [[0, 'rgba(120, 48, 8, .2)'], [.1, 'rgba(86, 32, 8, .34)'], [.26, 'rgba(40, 17, 7, .58)'], [.5, 'rgba(16, 9, 7, .7)'], [1, 'rgba(6, 5, 7, .8)']] as const
      : [[0, 'rgba(6, 7, 12, .8)'], [.5, 'rgba(7, 8, 14, .74)'], [1, 'rgba(5, 6, 10, .82)']] as const) light.addColorStop(at, tone);
    ink.fillStyle = light;
    ink.fillRect(0, 0, width, height);
    // Set back behind the frame, they are in its shade along it.
    ink.strokeStyle = 'rgba(6, 5, 7, .045)';
    for (let lineWidth = 3; lineWidth <= 48; lineWidth += 3) { ink.lineWidth = lineWidth; ink.stroke(panes); }

    const shut = clamp01(age / SWING[1][1]![0]);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.clip(panes);
    // Out there it is night.
    ctx.fillStyle = `rgba(6, 9, 14, ${.2 * shut})`;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(wood, 0, 0);
    ctx.restore();
    // The room had what was left of the day: it goes as they shut, but round the lamp.
    ctx.save();
    ctx.clip(room, 'evenodd');
    const dusk = ctx.createRadialGradient(130, 380, 120, 130, 380, 900);
    dusk.addColorStop(0, `rgba(7, 6, 9, ${(lamp ? 0 : .4) * shut})`);
    dusk.addColorStop(1, `rgba(7, 6, 9, ${(lamp ? .62 : .58) * shut})`);
    ctx.fillStyle = dusk;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  };
  if (art.complete && art.naturalWidth) paint();
  else void art.decode().then(paint).catch(() => {});
  return (dt: number) => {
    if (age >= SHUTTER_SECONDS || !art.naturalWidth) return;
    age = calmMotion() ? SHUTTER_SECONDS : Math.min(SHUTTER_SECONDS, age + dt);
    paint();
  };
}
