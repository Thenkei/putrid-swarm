// The pictures Télé Vallée sends from the hospital: the painting of the old report (tools/news-desk.py), filmed. The van's
// lamps turn, the tape and the branch move in the wind, leaves come down, people go by behind the glass, and a cameraman
// holds it all at arm's length. Then the lobby loses its light, and somebody is at the glass.
// A function of the second of the broadcast, like the rest of the newscast.

import type { Sprite } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import { place, type Piece } from './news-anchor';
import LAYOUT from './newscast.json';
import VOICE from './newscast-voice.json';
import { hash2, smoothstep } from './noise';

export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const PIECES = LAYOUT.report as unknown as Readonly<Record<string, Piece>>;
const [, , WIDE, HIGH, LEFT, TOP] = PIECES.yard!;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The glass doors, where the cameraman zooms in, and the middle of the whole picture. */
const DOORS = { x: 1243, y: 486 } as const;
const MIDDLE = { x: LEFT + WIDE / 2, y: TOP + HIGH / 2 } as const;

/** In seconds of the broadcast: the zoom onto the doors, the light going, a figure, the same nearer, nobody, the zoom out. */
const IN = VOICE.cues.first + .1;
const OUT = VOICE.cues.zero - .06;
const FAR = OUT + .34;
const NEAR = FAR + .5;
const GONE = NEAR + .68;
const BACK = GONE + .14;
const AWAY = BACK + .5;
/** How long the light is out between the two times he is seen. */
const STUTTER = .09;

export interface Lobby {
  /** How dark it is, 0 to 1. */
  readonly dark: number;
  /** Who stands against the light when it comes back, and how much of him shows. */
  readonly figure: 'far' | 'near' | null;
  readonly shown: number;
  /** The three who waited there before. */
  readonly people: boolean;
}

/** The light of the lobby at second `t`. It stutters as it goes and as it comes back; for who asked for calm it only sinks. */
export function lobbyAt(t: number, calm = calmMotion()): Lobby {
  const people = t < OUT;
  if (calm) {
    const shown = smoothstep(OUT, FAR, t) * (1 - smoothstep(GONE - .3, GONE, t));
    return { dark: .62 * smoothstep(OUT - .5, OUT, t) * (1 - smoothstep(BACK, BACK + .6, t)), figure: shown > 0 ? 'near' : null, shown, people };
  }
  const lobby = (dark: number, figure: Lobby['figure'] = null): Lobby => ({ dark, figure, shown: 1, people });
  if (t < OUT - .2 || t >= BACK + .3) return lobby(0);
  if (t < OUT) return lobby(t < OUT - .13 ? .8 : .1);
  if (t < FAR) return lobby(1);
  if (t < NEAR - STUTTER) return lobby(.3, 'far');
  if (t < NEAR) return lobby(1);
  if (t < GONE) return lobby(.34, 'near');
  return lobby(t < BACK ? 1 : .22);
}

/** One lamp of the van: once round in a little under a second. */
function lamp(t: number, turn: number): number {
  if (calmMotion()) return .55;
  return Math.max(0, Math.sin(Math.PI * 2 * (t * 1.15 + turn))) ** 1.6;
}

function spill(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  if (alpha < .01) return;
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, `rgba(${color}, ${alpha.toFixed(3)})`);
  light.addColorStop(1, `rgba(${color}, 0)`);
  ctx.fillStyle = light;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** The tape between the barriers, drawn over the painted one in slices, each leaning to meet the next. It is held at both ends. */
function tape(ctx: CanvasRenderingContext2D, art: Sprite, t: number): void {
  const [sx, sy, w, h, left, top] = PIECES.tape!;
  const slice = 12;
  const lift = (x: number): number => Math.sin(Math.PI * Math.min(1, x / 318))
    * (Math.sin(t * 5.3 - x * .034) * 2.4 + Math.sin(t * 8.7 - x * .061) * 1.1 - 1.2);
  for (let x = 0; x < w; x += slice) {
    const wide = Math.min(slice, w - x), here = lift(x);
    ctx.save();
    ctx.transform(1, (lift(x + slice) - here) / slice, 0, 1, left + x, top + here);
    ctx.drawImage(art.img, sx + x, sy, Math.min(wide + 1, w - x), h, 0, 0, Math.min(wide + 1, w - x), h);
    ctx.restore();
  }
}

const LEAVES = 9;

function leaves(ctx: CanvasRenderingContext2D, t: number): void {
  for (let i = 0; i < LEAVES; i++) {
    const lasts = 3.4 + hash2(i, 0, 23) * 2.4;
    const turn = t / lasts + hash2(i, 1, 23);
    const round = Math.floor(turn), down = turn - round;
    const x = 742 + hash2(i, round, 29) * 250 + down * (46 + hash2(i, round, 31) * 90) + Math.sin(down * 11 + i) * 9;
    const y = 190 + hash2(i, round, 37) * 110 + down * 380;
    const size = 3.4 + hash2(i, 3, 23) * 2.6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(down * 9 + i * 2);
    ctx.scale(1, .35 + .65 * Math.abs(Math.cos(down * 14 + i)));
    ctx.globalAlpha *= smoothstep(0, .06, down) * (1 - smoothstep(.93, 1, down));
    ctx.fillStyle = hash2(i, round, 41) > .5 ? '#c8702a' : '#d99a35';
    ctx.strokeStyle = '#1a1210';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(-size * .2, -size * .95, size, 0);
    ctx.quadraticCurveTo(-size * .2, size * .95, -size, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** Where the cameraman points and how close he is: 1 shows the whole painting. */
function camera(t: number): { readonly x: number; readonly y: number; readonly zoom: number } {
  if (calmMotion()) return { ...MIDDLE, zoom: 1.02 };
  const close = smoothstep(IN, IN + .95, t) * (1 - smoothstep(AWAY, AWAY + 1.5, t));
  const creep = 1.03 + .012 * Math.max(0, t - 2);
  const hand = mix(1, .62, close);
  return {
    x: mix(MIDDLE.x, DOORS.x, close) + (Math.sin(t * 1.9) * 1.6 + Math.sin(t * 3.7 + 1) * .7) * hand,
    y: mix(MIDDLE.y, DOORS.y, close) + (Math.sin(t * 2.3 + 2) * 1.2 + Math.sin(t * 4.3) * .6) * hand,
    zoom: mix(creep, 2.05 + .05 * Math.max(0, t - IN), close),
  };
}

/** The film at second `t`, filling `frame`. */
export function drawReport(ctx: CanvasRenderingContext2D, art: Sprite, frame: Frame, t: number): void {
  const view = camera(t);
  const scale = Math.max(frame.w / WIDE, frame.h / HIGH) * view.zoom;
  // However far the camera strays, the painting reaches the edges of the frame.
  const halfW = frame.w / scale / 2, halfH = frame.h / scale / 2;
  const x = Math.min(LEFT + WIDE - halfW, Math.max(LEFT + halfW, view.x));
  const y = Math.min(TOP + HIGH - halfH, Math.max(TOP + halfH, view.y));
  const lobby = lobbyAt(t);
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x, frame.y, frame.w, frame.h);
  ctx.clip();
  ctx.translate(frame.x + frame.w / 2, frame.y + frame.h / 2);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);

  place(ctx, art, PIECES.yard);
  if (lobby.people) {
    // The doctor crosses the lobby to the two who wait.
    const walk = smoothstep(2.4, 8.8, t);
    place(ctx, art, PIECES.visitor, 0, 0);
    place(ctx, art, PIECES.doctor, mix(-17, 2, walk), walk > 0 && walk < 1 ? -Math.abs(Math.sin(t * 5.2)) * .9 : 0);
    place(ctx, art, PIECES.patient, Math.sin(t * .9) * .8, 0);
  }
  const alpha = ctx.globalAlpha;
  if (lobby.dark > 0) {
    ctx.globalAlpha = alpha * lobby.dark;
    place(ctx, art, PIECES.dark);
  }
  if (lobby.figure) {
    ctx.globalAlpha = alpha * lobby.shown;
    place(ctx, art, PIECES[lobby.figure]);
  }
  ctx.globalAlpha = alpha;
  place(ctx, art, PIECES.post1263);
  place(ctx, art, PIECES.post1295);
  if (t > AWAY + .55) place(ctx, art, PIECES.window);

  const red = lamp(t, 0), blue = lamp(t, .5);
  ctx.globalAlpha = alpha * red;
  place(ctx, art, PIECES.red);
  ctx.globalAlpha = alpha * blue;
  place(ctx, art, PIECES.blue);
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  spill(ctx, 800, 612, 190, '190, 34, 28', red * .22);
  spill(ctx, 905, 604, 210, '40, 70, 210', blue * .26);
  ctx.globalCompositeOperation = 'source-over';

  if (!calmMotion()) {
    tape(ctx, art, t);
    const [, , , , left, top] = PIECES.branch!;
    ctx.save();
    ctx.translate(left, top + 130);
    ctx.rotate((Math.sin(t * 1.7) * .32 + Math.sin(t * 2.9 + 1) * .16) * Math.PI / 180);
    ctx.translate(-left, -top - 130);
    place(ctx, art, PIECES.branch);
    ctx.restore();
    leaves(ctx, t);
  }
  ctx.restore();
}
