// What Télé Vallée lays over its pictures: the title of the bulletin, the channel's corner, the headline and the line of
// small news under it, the two cards (the valley, the house to be shut), and what the signal does to all of it.
// Coordinates are those of the television picture (TV), twice the size of the tube on the desk.

import { calmMotion } from '../engine/motion';
import { clamp01 } from '../core/math';
import { HUD_FACE } from './hud-face';
import type { Frame } from './news-report';
import { hash2, smoothstep } from './noise';

export const TV = { w: 1106, h: 798 } as const;
/** Top of the headline, top of the line of small news. The newsreader is cut flat behind them. */
export const HEADLINE = 628;
const SMALL = 722;
/** The desk's sticky note hangs over the top left corner of the glass: nothing is written under it. */
const NOTE_CLEAR = 104;
const RED = '#a50f14', DARK_RED = '#690609', CREAM = '#f4ead6', INK = '#100e12';

const ease = (t: number): number => 1 - (1 - clamp01(t)) ** 3;

const face = (size: number, weight = 700): string => `${weight} ${size}px ${HUD_FACE}`;

/** Sets the largest size of the face, up to `size`, that holds `text` in `room`: every machine has its own condensed face. */
function fit(ctx: CanvasRenderingContext2D, text: string, size: number, room: number, weight = 700): void {
  ctx.font = face(size, weight);
  const wide = ctx.measureText(text).width;
  if (wide > room) ctx.font = face(Math.floor(size * room / wide), weight);
}

// ───────────────────────────── The channel ─────────────────────────────

/** The channel's sign: two slopes, and what rises between them. */
function emblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = RED;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = size * .15;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(x + size * .14, y + size * .26);
  ctx.lineTo(x + size * .5, y + size * .8);
  ctx.lineTo(x + size * .86, y + size * .26);
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.arc(x + size * .5, y + size * .27, size * .1, 0, Math.PI * 2);
  ctx.fill();
}

/** The channel's sign in one corner, and in the other that this is live. */
export function drawCorners(ctx: CanvasRenderingContext2D, live: string, t: number): void {
  ctx.save();
  ctx.globalAlpha *= .92;
  emblem(ctx, NOTE_CLEAR, 32, 44);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = face(30);
  const wide = ctx.measureText(live).width;
  const right = TV.w - 46, left = right - wide - 54;
  ctx.fillStyle = '#c4161b';
  ctx.fillRect(left, 31, right - left, 42);
  ctx.fillStyle = '#fff';
  ctx.fillText(live, left + 38, 54);
  // Once a second and a half, slowly: a lamp, not a flash.
  ctx.globalAlpha *= calmMotion() ? 1 : .45 + .55 * (.5 + .5 * Math.cos(t * Math.PI * 2 / 1.5));
  ctx.beginPath();
  ctx.arc(left + 21, 52, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ───────────────────────────── The headline and the small news ─────────────────────────────

/** A headline and the second it comes up. */
export type Headline = readonly [from: number, text: string];

/** How far in from the right the small news is at second 0: it runs already as the headline comes up. */
const RUN_IN = 470;
/** From the end of one piece of news to the square that parts it from the next, and from there to the next. */
const TO_SQUARE = 34, TO_NEXT = 45;

/** `shown` runs from 0, out of the picture, to 1. The last of the small news has come on by the second `readBy`. */
export function drawHeadline(ctx: CanvasRenderingContext2D, channel: string, headlines: readonly Headline[], news: readonly string[], t: number, shown: number, readBy: number): void {
  if (shown <= 0) return;
  ctx.save();
  ctx.translate(0, (1 - ease(shown)) * (TV.h - HEADLINE + 6));
  const band = ctx.createLinearGradient(0, HEADLINE, 0, SMALL);
  band.addColorStop(0, RED);
  band.addColorStop(1, DARK_RED);
  ctx.fillStyle = band;
  ctx.fillRect(0, HEADLINE, TV.w, SMALL - HEADLINE);
  ctx.fillStyle = '#e9b9a4';
  ctx.fillRect(0, HEADLINE, TV.w, 3);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, HEADLINE + 4, TV.w, SMALL - HEADLINE - 4);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let current = -1;
  headlines.forEach(([from], i) => { if (t >= from) current = i; });
  const up = calmMotion() ? 1 : ease((t - (headlines[current]?.[0] ?? t)) / .42);
  const middle = (HEADLINE + SMALL) / 2 + 3, far = SMALL - HEADLINE;
  for (const [i, y] of [[current - 1, middle - up * far], [current, middle + (1 - up) * far]] as const) {
    const text = headlines[i]?.[1];
    if (!text || (i < current && up === 1)) continue;
    fit(ctx, text, 62, TV.w - 120);
    ctx.fillStyle = 'rgba(30, 0, 2, .6)';
    ctx.fillText(text, TV.w / 2, y + 4);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, TV.w / 2, y);
  }
  ctx.restore();

  ctx.fillStyle = INK;
  ctx.fillRect(0, SMALL, TV.w, TV.h - SMALL);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  // The news comes out from behind the channel's name.
  const y = SMALL + 35;
  fit(ctx, channel, 31, 330);
  const plate = channel ? 54 + ctx.measureText(channel).width + 26 : 0;
  if (plate) {
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, SMALL, plate, TV.h - SMALL);
    ctx.fillStyle = DARK_RED;
    ctx.fillText(channel, 54, y);
  }
  ctx.beginPath();
  ctx.rect(plate, SMALL, TV.w - plate, TV.h - SMALL);
  ctx.clip();
  ctx.font = face(34, 600);
  ctx.fillStyle = '#ece5d6';
  if (calmMotion()) {
    // Nothing runs across the screen: one line at a time, each in its turn.
    const line = news[Math.min(news.length - 1, Math.max(0, Math.floor(t / readBy * news.length)))] ?? '';
    fit(ctx, line, 34, TV.w - plate - 80, 600);
    ctx.fillText(line, plate + 30, y);
  } else {
    // At the pace it takes, which is not the same on every machine: nor is the face.
    const wide = news.map(line => ctx.measureText(line).width);
    const long = wide.reduce((sum, w) => sum + w + TO_SQUARE + TO_NEXT, -TO_SQUARE - TO_NEXT);
    let x = TV.w - RUN_IN - (long - RUN_IN) * t / readBy;
    for (const [i, line] of news.entries()) {
      if (x < TV.w && x + wide[i]! > 0) ctx.fillText(line, x, y);
      x += wide[i]! + TO_SQUARE;
      if (x > -20 && x < TV.w) {
        ctx.fillStyle = '#cf3a30';
        ctx.fillRect(x, y - 7, 11, 11);
        ctx.fillStyle = '#ece5d6';
      }
      x += TO_NEXT;
    }
  }
  ctx.restore();
}

// ───────────────────────────── The title of the bulletin ─────────────────────────────

/** Slanted bands that run across the picture. `u` up to 1 covers it, from 1 to 2 uncovers it. */
export function drawBands(ctx: CanvasRenderingContext2D, u: number): void {
  if (u <= 0 || u >= 2) return;
  const slant = 190;
  const edge = (late: number, from: number): number => -slant + (TV.w + slant * 2) * ease((u - from - late) / (1 - .34));
  for (const [late, color] of [[0, CREAM], [.07, '#c8201f'], [.17, DARK_RED]] as const) {
    // The cream is ahead on the way in, and last to leave.
    const front = u < 1 ? edge(late, 0) : TV.w + slant;
    const back = u < 1 ? -slant : edge(.24 - late, 1);
    if (front <= back) continue;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(back + slant, 0);
    ctx.lineTo(front + slant, 0);
    ctx.lineTo(front - slant, TV.h);
    ctx.lineTo(back - slant, TV.h);
    ctx.fill();
  }
}

/** The channel's name, then the red of a special bulletin: `name` and `special` are the seconds since each came on. */
export function drawTitle(ctx: CanvasRenderingContext2D, channel: string, words: string, name: number, special: number): void {
  const station = channel.split('·')[0]!.trim();
  const calm = calmMotion();
  const arrive = calm ? 1 : ease(name / .5);
  const middle = TV.w / 2;
  ctx.save();
  ctx.globalAlpha *= arrive;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // It goes on coming nearer, hardly, for as long as it is up.
  const near = calm ? 1 : .94 + .06 * arrive + Math.max(0, name) * .012;
  ctx.translate(middle, 330);
  ctx.scale(near, near);
  emblem(ctx, -46, -196, 92);
  fit(ctx, station, 148, TV.w - 190, 800);
  ctx.fillStyle = 'rgba(6, 9, 20, .6)';
  ctx.fillText(station, 0, 8);
  ctx.fillStyle = CREAM;
  ctx.fillText(station, 0, 0);
  ctx.restore();

  const slam = calm ? 1 : ease(special / .24);
  if (special <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 434);
  ctx.lineTo(TV.w * slam + 70, 434);
  ctx.lineTo(TV.w * slam + 10, 534);
  ctx.lineTo(0, 534);
  ctx.clip();
  const band = ctx.createLinearGradient(0, 434, 0, 534);
  band.addColorStop(0, '#c4161b');
  band.addColorStop(1, '#8c0b10');
  ctx.fillStyle = band;
  ctx.fillRect(0, 434, TV.w, 100);
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 434, TV.w, 4);
  ctx.fillRect(0, 530, TV.w, 4);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fit(ctx, words, 68, TV.w - 150);
  ctx.fillText(words, middle + (1 - slam) * -160, 486);
  ctx.restore();
}

// ───────────────────────────── The valley ─────────────────────────────

/** The places of the map, without a name: where they lie, 0 to 1, and how large they are. */
const TOWNS = [[.53, .44, 1], [.3, .28, .8], [.69, .27, .7], [.42, .68, .85], [.76, .57, .75], [.21, .55, .65], [.6, .83, .7]] as const;
const HILLS = [[.1, .14, .24, 3], [.9, .1, .22, 5], [.93, .8, .25, 8], [.13, .92, .27, 11], [.5, .1, .1, 14]] as const;

/** `spread` is the seconds since the first place was marked. */
export function drawValley(ctx: CanvasRenderingContext2D, frame: Frame, spread: number): void {
  const { x, y, w, h } = frame;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const ground = ctx.createLinearGradient(x, y, x + w * .4, y + h);
  ground.addColorStop(0, '#2c4468');
  ground.addColorStop(1, '#1d2d4b');
  ctx.fillStyle = ground;
  ctx.fillRect(x, y, w, h);
  for (const [hx, hy, size, seed] of HILLS) {
    for (let ring = 0; ring < 4; ring++) {
      const r = size * (1 - ring * .23) * w;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = i / 40 * Math.PI * 2;
        const wave = 1 + .13 * Math.sin(a * 3 + seed) + .08 * Math.sin(a * 5 + seed * 2.3);
        ctx.lineTo(x + hx * w + Math.cos(a) * r * wave, y + hy * h + Math.sin(a) * r * .82 * wave);
      }
      ctx.fillStyle = 'rgba(120, 160, 190, .09)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 188, 214, .34)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  const line = (points: readonly (readonly [number, number])[], color: string, width: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    points.forEach(([px, py], i) => {
      const next = points[i + 1];
      if (i === 0) ctx.moveTo(x + px * w, y + py * h);
      else if (next) ctx.quadraticCurveTo(x + px * w, y + py * h, x + (px + next[0]) / 2 * w, y + (py + next[1]) / 2 * h);
      else ctx.lineTo(x + px * w, y + py * h);
    });
    ctx.stroke();
  };
  line([[-.02, .4], [.12, .48], [.27, .42], [.4, .54], [.56, .53], [.66, .68], [.8, .7], [1.02, .58]], '#14223a', 17);
  line([[-.02, .4], [.12, .48], [.27, .42], [.4, .54], [.56, .53], [.66, .68], [.8, .7], [1.02, .58]], '#6fa9cf', 10);
  for (const road of [
    [[.3, .28], [.4, .4], [.53, .44], [.62, .33], [.69, .27]], [[.53, .44], [.45, .57], [.42, .68], [.52, .78], [.6, .83]],
    [[.53, .44], [.68, .47], [.76, .57]], [[.3, .28], [.2, .4], [.21, .55], [.31, .66], [.42, .68]],
  ] as const) line(road, '#d9c69a', 4);

  TOWNS.forEach(([tx, ty, size], i) => {
    const px = x + tx * w, py = y + ty * h;
    const since = spread - i * .21;
    const hit = since > 0;
    if (hit) {
      for (const ring of calmMotion() ? [.5] : [(since * .8) % 1, (since * .8 + .5) % 1]) {
        ctx.strokeStyle = `rgba(255, 84, 66, ${((1 - ring) * .85).toFixed(3)})`;
        ctx.lineWidth = 5 * (1 - ring) + 1;
        ctx.beginPath();
        ctx.arc(px, py, 12 * size + ring * 44 * size, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const pop = hit && !calmMotion() ? 1 + .9 * (1 - smoothstep(0, .28, since)) : 1;
    ctx.fillStyle = hit ? '#ef3d30' : '#f0e4c6';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(px, py, (hit ? 13 : 9) * size * pop, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

// ───────────────────────────── The house ─────────────────────────────

/** `door` and `shutters` are the seconds since each began to close. */
export function drawHouse(ctx: CanvasRenderingContext2D, frame: Frame, door: number, shutters: number): void {
  const closed = (since: number): number => (calmMotion() ? Number(since > 0) : ease(since / .34));
  const w = 506;
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x, frame.y, frame.w, frame.h);
  ctx.clip();
  ctx.translate(frame.x, frame.y);
  ctx.scale(frame.w / w, frame.w / w);
  const sky = ctx.createLinearGradient(0, 0, 0, 380);
  sky.addColorStop(0, '#182544');
  sky.addColorStop(1, '#31496f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, 400);
  const shut = closed(door);
  // What the open house throws outside.
  const glow = ctx.createRadialGradient(253, 262, 20, 253, 262, 250);
  glow.addColorStop(0, `rgba(255, 205, 100, ${.4 * (1 - .8 * closed(shutters - .1))})`);
  glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, 400);
  ctx.fillStyle = '#16203a';
  ctx.fillRect(0, 334, w, 70);

  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;
  const shape = (color: string, ...points: readonly (readonly [number, number])[]): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [px, py] of points) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  shape('#8d4a36', [330, 52], [366, 52], [366, 110], [330, 110]);
  shape('#cfbd97', [96, 148], [410, 148], [410, 337], [96, 337]);
  shape('#9c3f2c', [66, 156], [120, 66], [386, 66], [440, 156]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(16, 14, 18, .5)';
  for (let row = 1; row < 4; row++) {
    const out = 54 * (1 - row / 4);
    ctx.beginPath();
    ctx.moveTo(66 + out, 156 - row * 22.5);
    ctx.lineTo(440 - out, 156 - row * 22.5);
    ctx.stroke();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;

  shape('#ffd36b', [226, 212], [280, 212], [280, 337], [226, 337]);
  // The door swings to on its hinges, on the left.
  const leaf = 226 + 54 * (.16 + .84 * shut), lean = (1 - shut) * 9;
  shape('#6d2f22', [226, 212], [leaf, 212 + lean], [leaf, 337 + lean * .4], [226, 337]);
  if (shut > .5) {
    ctx.fillStyle = '#e9c66c';
    ctx.beginPath();
    ctx.arc(leaf - 10, 276, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  [134, 308].forEach((left, window) => {
    const wide = 64, half = wide / 2;
    shape('#ffd36b', [left, 190], [left + wide, 190], [left + wide, 262], [left, 262]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left + half, 190); ctx.lineTo(left + half, 262);
    ctx.moveTo(left, 226); ctx.lineTo(left + wide, 226);
    ctx.stroke();
    ctx.lineWidth = 5;
    for (const side of [0, 1]) {
      // From flat on the wall, outside the window, round to flat on the glass.
      const swung = closed(shutters - window * .12 - side * .07);
      const inward = side === 0 ? 1 : -1;
      const hinge = left + side * wide;
      const end = hinge - inward * half * Math.cos(swung * Math.PI);
      const turned = Math.sin(swung * Math.PI) * 7;
      shape('#4d7a78', [hinge, 190], [end, 190 - turned], [end, 262 + turned], [hinge, 262]);
      // A diamond is cut out of each: the light goes on showing through it.
      const middle = (hinge + end) / 2, narrow = Math.abs(end - hinge) / half;
      ctx.fillStyle = swung > .5 ? '#ffd36b' : '#35585a';
      ctx.beginPath();
      ctx.moveTo(middle, 208); ctx.lineTo(middle + 6 * narrow, 217); ctx.lineTo(middle, 226); ctx.lineTo(middle - 6 * narrow, 217);
      ctx.fill();
    }
  });
  ctx.restore();
}

/** The window a picture or a card is shown in, beside her. */
export function drawWindow(ctx: CanvasRenderingContext2D, frame: Frame, picture: () => void): void {
  ctx.fillStyle = 'rgba(5, 7, 16, .5)';
  ctx.fillRect(frame.x + 9, frame.y + 11, frame.w, frame.h);
  picture();
  ctx.strokeStyle = '#e8dfca';
  ctx.lineWidth = 5;
  ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);
}

// ───────────────────────────── The signal ─────────────────────────────

let snow: HTMLCanvasElement | null | undefined;

/** A tile of television snow. */
function snowTile(): HTMLCanvasElement | null {
  if (snow !== undefined) return snow;
  if (typeof document === 'undefined') return (snow = null);
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const ctx = tile.getContext('2d');
  if (!ctx) return (snow = null);
  const pixels = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const level = hash2(i % 256 >> 1, i >> 8, 97) * 255;
    pixels.data.set([level, level, level, 255], i * 4);
  }
  ctx.putImageData(pixels, 0, 0);
  return (snow = tile);
}

/**
 * The picture as it is received: a little snow, a soft bar that climbs, and, as far as `lost` goes from 0 to 1, lines
 * that slip sideways. New snow comes 25 times a second, like the picture of a television.
 */
export function drawSignal(ctx: CanvasRenderingContext2D, t: number, lost: number): void {
  const calm = calmMotion();
  const field = calm ? 0 : Math.floor(t * 25);
  if (lost > 0 && !calm) {
    const density = ctx.canvas.width / TV.w;
    const slices = Math.ceil(lost * 9);
    for (let i = 0; i < slices; i++) {
      const top = hash2(i, field, 71) * (TV.h - 40), high = 6 + hash2(i, field, 73) * (20 + 90 * lost);
      const slip = (hash2(i, field, 79) * 2 - 1) * (14 + 130 * lost);
      const real = Math.min(high, TV.h - top);
      ctx.drawImage(ctx.canvas, 0, top * density, TV.w * density, real * density, slip, top, TV.w, real);
    }
  }
  const tile = snowTile();
  const flakes = tile && ctx.createPattern(tile, 'repeat');
  if (flakes) {
    ctx.save();
    ctx.globalAlpha *= calm ? .05 : Math.min(.85, .055 + lost * lost * .7);
    const dx = hash2(field, 1, 83) * 512, dy = hash2(field, 2, 83) * 512;
    ctx.translate(-dx, -dy);
    ctx.scale(2, 2);
    ctx.fillStyle = flakes;
    ctx.fillRect(0, 0, TV.w / 2 + 256, TV.h / 2 + 256);
    ctx.restore();
  }
  if (calm) return;
  const high = 190, top = TV.h - ((t * 96 + 4000) % (TV.h + high));
  const bar = ctx.createLinearGradient(0, top, 0, top + high);
  bar.addColorStop(0, 'rgba(190, 215, 255, 0)');
  bar.addColorStop(.5, 'rgba(190, 215, 255, .055)');
  bar.addColorStop(1, 'rgba(190, 215, 255, 0)');
  ctx.fillStyle = bar;
  ctx.fillRect(0, top, TV.w, high);
}
