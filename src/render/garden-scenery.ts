import camerasUrl from './garden-cameras.webp';
import windowUrl from './garden-window.webp';
import gestureUrl from './garden-neighbour-gestures.webp';
import laundryUrl from './garden-striped-sheet.webp';
import wicketUrl from '../assets/epic-neighbour.webp';
import { sprite } from '../engine/assets';
import { NEIGHBOUR_CELS } from './neighbour-cels';
import { calmMotion } from './lighting';

let cameras: HTMLImageElement | undefined;
let kitchen: HTMLImageElement | undefined;
let laundry: HTMLImageElement | undefined;
let gestures: HTMLImageElement | undefined;
let wicket: HTMLImageElement | undefined;

function loadSheet(url: string) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image;
}

/** The invitation to guide the neighbour starts these downloads. */
export function warmGardenArt() {
  cameras ??= loadSheet(camerasUrl);
  kitchen ??= loadSheet(windowUrl);
  laundry ??= loadSheet(laundryUrl);
  gestures ??= loadSheet(gestureUrl);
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

export function drawGardenGesture(ctx: CanvasRenderingContext2D, frame: number, feetX: number, feetY: number, faceWindowRight: boolean, stride: number) {
  if (!gestures?.complete || !gestures.naturalWidth) return false;
  const { cel, anchor, feet, scale } = NEIGHBOUR_CELS;
  ctx.save();
  ctx.translate(feetX, feetY);
  // He stands on the anchor column, so turning him to the other window leaves his boots where they were.
  if (faceWindowRight && frame !== 2) ctx.scale(-1, 1);
  ctx.scale(scale, scale);
  ctx.translate(-anchor, -feet);
  if (frame !== 2 || stride === 0) {
    ctx.drawImage(gestures, frame * cel, 0, cel, cel, 0, 0, cel, cel);
  } else {
    // His palm stays on the hem while his boots take turns clearing the path. Each leg swings about the
    // measured row under the crotch, either side of the column of clear air between the two trouser legs.
    const [gap, knee] = NEIGHBOUR_CELS.gestures.split as [number, number];
    const shin = feet - knee;
    for (const side of [-1, 1]) {
      const left = side < 0 ? 0 : gap, width = side < 0 ? gap : cel - gap;
      const shift = 22 * Math.sin(stride) * side;
      const lift = -6 * Math.max(0, Math.cos(stride) * side);
      ctx.save();
      ctx.translate(0, knee);
      ctx.transform(1, 0, shift / shin, 1 + lift / shin, 0, 0);
      ctx.drawImage(gestures, 2 * cel + left, knee, width, cel - knee, left, 0, width, cel - knee);
      ctx.restore();
    }
    ctx.drawImage(gestures, 2 * cel, 0, cel, knee + 1, 0, 0, cel, knee + 1);
  }
  ctx.restore();
  return true;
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

const SHUTTER_SECONDS = 3;
/** What is left open between the two leaves, in feed pixels: the swing, the look that lasts, the push home. */
const SHUTTER_GAP = [[0, 900], [.75, 150], [2.1, 96], [3, 16]] as const;

function shutterGap(age: number) {
  for (let i = 1; i < SHUTTER_GAP.length; i++) {
    const [from, wide] = SHUTTER_GAP[i - 1]!, [to, narrow] = SHUTTER_GAP[i]!;
    if (age > to) continue;
    const t = clamp01((age - from) / (to - from));
    return wide + (narrow - wide) * t * t * (3 - 2 * t);
  }
  return SHUTTER_GAP.at(-1)![1];
}

/**
 * Hugo pulls his own shutter to on the man at the wicket: two leaves swing in over the window painting, hold on a
 * hand's width with him in it, and leave a slit. Refusing has a picture of its own, as the two ends of a crossing do.
 */
export function gardenShutter(canvas: HTMLCanvasElement) {
  wicket ??= loadSheet(wicketUrl);
  const view = wicket;
  let age = calmMotion() ? SHUTTER_SECONDS : 0;
  const paint = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width, h = canvas.height;
    const gap = shutterGap(age);
    const closed = 1 - gap / w;
    ctx.fillStyle = '#0b0c0a';
    ctx.fillRect(0, 0, w, h);
    if (view.complete && view.naturalWidth) {
      // The eye goes where the gap is going: the picture closes in on the white jacket as the leaves do.
      const zoom = 1 + .5 * closed;
      const sw = view.naturalHeight * w / h / zoom, sh = view.naturalHeight / zoom;
      const sx = (view.naturalWidth - sw) / 2 + (.532 * view.naturalWidth - view.naturalWidth / 2) * closed;
      const sy = (view.naturalHeight - sh) * (.5 + .34 * closed);
      ctx.drawImage(view, Math.max(0, Math.min(view.naturalWidth - sw, sx)), sy, sw, sh, 0, 0, w, h);
    }
    // With the lamp behind the leaves, the room stops lighting the sill.
    ctx.fillStyle = `rgba(6, 9, 12, ${.12 + .2 * closed})`;
    ctx.fillRect(0, 0, w, h);
    const leaf = (w - gap) / 2;
    for (const side of [-1, 1]) {
      const edge = side < 0 ? leaf : w - leaf;
      const from = side < 0 ? 0 : edge;
      // The inside of the leaves, in what light the room has left.
      const wood = ctx.createLinearGradient(edge, 0, edge - side * 420, 0);
      wood.addColorStop(0, '#30281b');
      wood.addColorStop(1, '#181510');
      ctx.fillStyle = wood;
      ctx.fillRect(from, 0, leaf, h);
      // Planks, the two battens that hold them, and the worn edge that meets the other leaf.
      ctx.fillStyle = '#0f0d09';
      for (let plank = 58; plank < leaf; plank += 58) ctx.fillRect(side < 0 ? edge - plank : edge + plank - 2, 0, 2, h);
      ctx.fillStyle = '#3a3021';
      for (const batten of [.2, .76]) {
        ctx.fillRect(from, h * batten, leaf, 16);
        ctx.fillStyle = '#0f0d09';
        ctx.fillRect(from, h * batten + 16, leaf, 2);
        ctx.fillStyle = '#3a3021';
      }
      ctx.fillStyle = '#6a5a3d';
      ctx.fillRect(side < 0 ? edge - 2 : edge, 0, 2, h);
    }
    // The night he is left in darkens at the edges of what can still be seen of it.
    const shade = ctx.createLinearGradient(leaf, 0, w - leaf, 0);
    shade.addColorStop(0, 'rgba(5, 8, 10, .55)');
    shade.addColorStop(.5, 'transparent');
    shade.addColorStop(1, 'rgba(5, 8, 10, .55)');
    ctx.fillStyle = shade;
    ctx.fillRect(leaf, 0, gap, h);
  };
  if (view.complete && view.naturalWidth) paint();
  else void view.decode().then(paint).catch(() => {});
  return (dt: number) => {
    if (age >= SHUTTER_SECONDS) return;
    age = calmMotion() ? SHUTTER_SECONDS : Math.min(SHUTTER_SECONDS, age + dt);
    paint();
  };
}
