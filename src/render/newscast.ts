// The special bulletin of Télé Vallée: what is on the air at each second of it. Zero is the newsreader's first word, in her
// recording (tools/news-lips.py); the title comes before it and the silence after her last word. Each picture and each
// headline waits for the word it goes with. Everything here is a function of that second: no state, no clock, no chance.

import { sprite, type Sprite } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import type { Strings } from '../i18n/fr';
import { ON_AIR, STANDING_BY, drawAnchor } from './news-anchor';
import {
  HEADLINE, TV, drawBands, drawCorners, drawHeadline, drawHouse, drawSignal, drawTitle, drawValley, drawWindow,
} from './news-graphics';
import { drawReport, type Frame } from './news-report';
import VOICE from './newscast-voice.json';
import { smoothstep } from './noise';

export { TV };
export type NewsWords = Strings['intro'];

export const NEWS_ART = ['news_anchor', 'news_report', 'news_studio'] as const;
/** Seconds before her first word: the length of the title. */
export const TITLE_SECONDS = 2.5;
/** How long her recording lasts. */
export const VOICE_SECONDS = VOICE.seconds;
/** When each of her sentences begins and ends. */
export const SENTENCES = VOICE.sentences as unknown as readonly (readonly [from: number, to: number])[];

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** In seconds of the broadcast: where one picture gives way to the next. */
const CUT = {
  /** On the three notes of the jingle: bands cover the picture that was there, the channel's name, the special bulletin. */
  bands: -TITLE_SECONDS, name: .35 - TITLE_SECONDS, special: .6 - TITLE_SECONDS,
  /** Bands again, and she is there. */
  studio: -.95,
  /** She makes room for the window: the report, then the map over it, then the report all over the screen. */
  window: 2.38, map: 5.78, full: 7.44,
  home: 13.76, card: 14.5,
  close: 17.94, closer: 19.92,
  /** The signal begins to go. */
  lost: VOICE.seconds + .1,
} as const;

/** The point of her painting at the middle of the screen, and how large she is. */
interface Framing { readonly x: number; readonly y: number; readonly k: number }
const ALONE: Framing = { x: 470, y: 364, k: 1 };
const BESIDE: Framing = { x: 766, y: 436, k: .8 };
const CLOSE: Framing = { x: 474, y: 338, k: 1.34 };
const CLOSER: Framing = { x: 476, y: 326, k: 1.66 };
/** Where the window beside her is. */
const WINDOW: Frame = { x: 566, y: 124, w: 494, h: 372 };
/** All of the screen that the headline leaves. */
const WHOLE: Frame = { x: 0, y: 0, w: TV.w, h: HEADLINE + 6 };

const between = (a: Framing, b: Framing, t: number): Framing => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), k: mix(a.k, b.k, t) });

function framing(t: number): Framing {
  const still = calmMotion();
  const creep = (from: number, rate: number): number => (still ? 1 : 1 + Math.max(0, t - from) * rate);
  const at = t < CUT.home ? between(ALONE, BESIDE, still ? Number(t >= CUT.window) : smoothstep(CUT.window, CUT.window + .8, t))
    : t < CUT.close ? BESIDE : t < CUT.closer ? CLOSE : CLOSER;
  const k = at.k * (t < CUT.window ? creep(CUT.studio, .006) : t < CUT.close ? 1 : t < CUT.closer ? creep(CUT.close, .022) : creep(CUT.closer, .03));
  return { ...at, k };
}

interface Art { readonly anchor: Sprite; readonly report: Sprite; readonly studio: Sprite }

function art(): Art | null {
  const [anchor, report, studio] = NEWS_ART.map(key => sprite(key));
  return anchor && report && studio ? { anchor, report, studio } : null;
}

/** Without the pieces she is made of, the old painting of the newscast holds the screen, as it did. */
function drawStill(ctx: CanvasRenderingContext2D): void {
  const plate = sprite('plate_news');
  ctx.fillStyle = '#1d2a4a';
  ctx.fillRect(0, 0, TV.w, TV.h);
  if (!plate) return;
  const k = Math.max(TV.w / plate.w, TV.h / plate.h);
  ctx.drawImage(plate.img, (TV.w - plate.w * k) / 2, (TV.h - plate.h * k) / 2, plate.w * k, plate.h * k);
}

/** The valley behind her. It moves less than she does, and never stops. */
function drawStudio(ctx: CanvasRenderingContext2D, studio: Sprite, at: Framing, t: number): void {
  const k = 1.02 + (at.k - .8) * .22;
  const drift = calmMotion() ? 0 : Math.sin(t * .21) * 7;
  const slack = (studio.w * k - TV.w) / 2;
  const dx = Math.min(slack, Math.max(-slack, (ALONE.x - at.x) * .15 + drift));
  ctx.drawImage(studio.img, TV.w / 2 - studio.w * k / 2 + dx, TV.h / 2 - studio.h * k / 2, studio.w * k, studio.h * k);
}

function drawHer(ctx: CanvasRenderingContext2D, anchor: Sprite, at: Framing, t: number, acting = ON_AIR): void {
  ctx.save();
  // For her lines alone. Without a graphics card it is the dearest part of a picture, and nothing behind her is so sharp.
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(TV.w / 2, TV.h / 2);
  ctx.scale(at.k, at.k);
  ctx.translate(-at.x, -at.y);
  drawAnchor(ctx, anchor, t, acting);
  ctx.restore();
}

/** In the corner of the title screen: on the air already, and nobody can hear her. `time` may be any clock. */
export function drawStandingBy(ctx: CanvasRenderingContext2D, time: number): void {
  const pieces = art();
  ctx.imageSmoothingQuality = 'medium';
  if (!pieces) return drawStill(ctx);
  drawStudio(ctx, pieces.studio, BESIDE, time);
  drawWindow(ctx, WINDOW, () => drawReport(ctx, pieces.report, WINDOW, -60 + time % 50));
  drawHer(ctx, pieces.anchor, BESIDE, time, STANDING_BY);
  drawHeadline(ctx, '', [], [], 0, 1, 1);
}

/** What fills the screen under the words. */
function drawPictures(ctx: CanvasRenderingContext2D, { anchor, report, studio }: Art, t: number): void {
  // The report takes the whole screen from the window it was in.
  const grown = t >= CUT.home ? 0 : calmMotion() ? Number(t >= CUT.full) : smoothstep(CUT.full, CUT.full + .5, t);
  if (grown === 1) return drawReport(ctx, report, WHOLE, t);
  const at = framing(t);
  drawStudio(ctx, studio, at, t);

  const opens = t < CUT.home ? CUT.window : CUT.card;
  const open = t >= CUT.close ? 0 : calmMotion() ? Number(t >= opens) : smoothstep(opens, opens + .55, t);
  // It comes in from the side she looks to, behind her shoulder.
  const aside = { ...WINDOW, x: WINDOW.x + (1 - open) * (TV.w - WINDOW.x + 30) };
  const frame = { x: mix(aside.x, 0, grown), y: mix(aside.y, 0, grown), w: mix(aside.w, WHOLE.w, grown), h: mix(aside.h, WHOLE.h, grown) };
  const window = (): void => drawWindow(ctx, frame, () => {
    if (t >= CUT.home) return drawHouse(ctx, frame, t - VOICE.cues.doors, t - VOICE.cues.shutters);
    drawReport(ctx, report, frame, t);
    const map = calmMotion() ? Number(t >= CUT.map && t < CUT.full) : smoothstep(CUT.map, CUT.map + .3, t) * (1 - smoothstep(CUT.full - .12, CUT.full + .12, t));
    if (map === 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(frame.x, frame.y + (1 - map) * frame.h, frame.w, frame.h * map);
    ctx.clip();
    drawValley(ctx, frame, t - VOICE.cues.towns);
    ctx.restore();
  });
  if (open > 0 && grown === 0) window();
  drawHer(ctx, anchor, at, t);
  if (open > 0 && grown > 0) window();
}

/** How much of the picture the signal loses, 0 to 1: a slip when the lobby goes dark, another as she looks off, then for good. */
export function signalLost(t: number): number {
  if (calmMotion()) return 0;
  const slip = (at: number, lasts: number, depth: number): number => (t >= at && t < at + lasts ? depth : 0);
  return Math.max(
    slip(VOICE.cues.zero - .06, .1, .16), slip(VOICE.cues.zero + 1.4, .14, .22), slip(CUT.closer - .06, .12, .3),
    smoothstep(CUT.lost, CUT.lost + 1.3, t) * (.35 + .65 * Math.abs(Math.sin(t * 9))) * .9,
  );
}

/** The newscast at second `t`. Until its title has covered the screen, the picture the corner of the menu showed at `before`. */
export function drawNewscast(ctx: CanvasRenderingContext2D, t: number, words: NewsWords, before = 0): void {
  ctx.save();
  ctx.imageSmoothingQuality = 'medium';
  const pieces = art();
  const calm = calmMotion();
  const onAir = calm ? t >= CUT.studio : t >= CUT.studio + .2;
  if (!onAir) {
    const covered = calm || t >= CUT.bands + .32;
    if (!covered) drawStandingBy(ctx, before);
    else {
      if (pieces) drawStudio(ctx, pieces.studio, ALONE, t);
      else drawStill(ctx);
      drawTitle(ctx, words.channel, words.special, t - CUT.name, t - CUT.special);
    }
  } else {
    if (pieces) drawPictures(ctx, pieces, t);
    else drawStill(ctx);
    const shown = smoothstep(.86, 1.3, t) * (1 - smoothstep(CUT.close - .06, CUT.close + .3, t));
    drawHeadline(ctx, words.channel, [
      [.8, words.special], [SENTENCES[2]![0] + .1, words.towns], [VOICE.cues.first, words.headline], [CUT.card + .15, words.home],
    ], words.ticker, t, pieces ? shown : 1, CUT.close - 1);
    drawCorners(ctx, words.live, t);
  }
  if (!calm) {
    drawBands(ctx, (t - CUT.bands) / .32);
    drawBands(ctx, (t - CUT.studio) / .2 > 1 ? 1 + (t - CUT.studio - .2) / .42 : (t - CUT.studio) / .2);
  }
  drawSignal(ctx, t, signalLost(t));
  ctx.restore();
}

/** Her words, one caption at a time. Each language has as many of them as she says sentences. */
export const sentencesOf = (broadcast: string): readonly string[] => broadcast.match(/\S[^.!?]*[.!?]+|\S[^.!?]*$/g) ?? [];

/** The sentence she is saying, or has just said. */
export function sentenceAt(t: number): number {
  let now = 0;
  // The words are read a moment before they are heard.
  SENTENCES.forEach(([from], i) => { if (t >= from - .08) now = i; });
  return now;
}

/** What the screen throws on the room: a colour, and how strongly. */
export function newsLight(t: number): { readonly color: readonly [number, number, number]; readonly level: number } {
  const lost = signalLost(t);
  if (t < CUT.studio) return { color: [120, 104, 150], level: .8 };
  if (t >= CUT.full + .3 && t < CUT.home) return { color: [196, 138, 104], level: t > VOICE.cues.zero && t < VOICE.cues.zero + 1.4 ? .55 : .9 };
  return { color: [104, 128, 196], level: (t >= CUT.close ? .7 : .85) + lost * .3 };
}
