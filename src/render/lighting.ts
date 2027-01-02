// Light and air over a view that has just been drawn: the hour of the day, the night and its
// pools of lamplight, what a cheap camera does to the picture, and what drifts across the lot
// (cloud shadow by day, ground mist by night).
//
// Everything is a function of the time it is handed, never of a clock of its own: the four
// cameras show the same mist in the same place, and a paused night stands still.

import { daylightAt, moonPhase } from './sky';
import { HOUSE_CENTER } from '../core/map';
import { calmMotion } from '../engine/motion';
import { hash2, periodicFbm, seeded, smoothstep, valueNoise } from './noise';
import { TH, TW, groundMatrix, project, viewBounds, type Point, type Rot, type View } from './projection';

export interface Light {
  readonly gx: number;
  readonly gy: number;
  /** Radius on the ground, in cells. */
  readonly radius: number;
  readonly color: string;
  /** 0..1: how much light the source emits at this instant. */
  readonly intensity?: number;
  /** Screen-space lift, for lights that hang above the ground (lanterns). */
  readonly lift?: number;
  /** Screen-space shift to the right, in stage units at zoom 1, for lamps fixed to a sprite. */
  readonly dx?: number;
  /** 0..1: how much the light wavers, as a flame behind glass does. */
  readonly flicker?: number;
  /** 0..1: a source one can see (a window, a lamp): it gets a small halo over the finished picture. */
  readonly glow?: number;
  /** Fraction of daylight spent where the source begins to glow and reaches full output. */
  readonly twilight?: readonly [start: number, full: number];
  /** Hangs in the air instead of lying on the ground: drawn round, not flattened into a pool. */
  readonly round?: boolean;
}

export { calmMotion };

/** 0..1, wandering smoothly: how bright a flame is at a given moment. Each `seed` wanders on its own. */
export const waver = (time: number, seed: number): number => valueNoise(time * 5.5, seed * 7.31, 5) * 0.65 + valueNoise(time * 13, seed * 3.17, 6) * 0.35;

function lightPoint(view: View, light: Light): { x: number; y: number } {
  const p = project(view, light.gx, light.gy);
  return { x: p.x + (light.dx ?? 0) * view.zoom, y: p.y - (light.lift ?? 0) * view.zoom };
}

// A cold lamp on a tired battery catches, drops out and catches again before it holds.
const FLOODLIGHT_DROPOUTS: readonly (readonly [number, number])[] = [[.06, .11], [.17, .21]];

export function floodlightOutput(age: number) {
  const still = calmMotion();
  const rise = still ? 1 : smoothstep(0, .42, age);
  const out = !still && FLOODLIGHT_DROPOUTS.some(([from, to]) => age >= from && age < to);
  return { intensity: (.38 + .62 * rise) * (out ? .12 : 1), color: `rgb(255,${Math.round(171 + 73 * rise)},${Math.round(103 + 111 * rise)})` };
}

// ───────────────────────────── Night ─────────────────────────────

// The desk alternates between the main monitor and a thumbnail every frame. Each size keeps
// its backing store so switching feeds doesn't clear and reallocate the other monitor's surface.
const lightMaps = new Map<string, HTMLCanvasElement>();
const dawnLight = { x: HOUSE_CENTER.x + 7, y: HOUSE_CENTER.y - 11 };
const sunsetLight = { x: HOUSE_CENTER.x - 6, y: HOUSE_CENTER.y + 11 };
const brightSky = { x: HOUSE_CENTER.x - 12, y: HOUSE_CENTER.y - 4 };
const darkSky = { x: HOUSE_CENTER.x + 12, y: HOUSE_CENTER.y + 4 };

/** Multiplies a light map over a view that has just been drawn: blue night, warm pools of light, then the lamps themselves. */
export function applyNight(ctx: CanvasRenderingContext2D, view: View, lights: readonly Light[], time = 0, sunrise = 0, day = 1, progress = 0): void {
  const scale = 0.5;
  const w = Math.ceil(view.w * scale);
  const h = Math.ceil(view.h * scale);
  const key = `${w}x${h}`;
  let lightCanvas = lightMaps.get(key);
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = w;
    lightCanvas.height = h;
    lightMaps.set(key, lightCanvas);
  }
  const lctx = lightCanvas.getContext('2d') as CanvasRenderingContext2D;
  lctx.globalCompositeOperation = 'source-over';
  lctx.globalAlpha = 1;
  // Both sides of the house see the same skylight and sunrise over the same ground.
  const groundGradient = (from: Point, to: Point) => {
    const a = project(view, from.x, from.y);
    const b = project(view, to.x, to.y);
    return lctx.createLinearGradient((a.x - view.x) * scale, (a.y - view.y) * scale,
      (b.x - view.x) * scale, (b.y - view.y) * scale);
  };
  const sky = groundGradient(brightSky, darkSky);
  // The moon climbs until the middle of the watch, then loses out to the eastern sky.
  const moon = moonPhase(day).lit;
  const high = Math.sin(Math.PI * progress);
  const silver = moon * (.65 + .35 * high);
  const early = 1 - smoothstep(0, .24, progress);
  const late = smoothstep(.83, 1, progress);
  const tone = (r: number, g: number, b: number, gain: number) =>
    `rgb(${Math.round(r + gain * silver + 16 * early + 21 * late)},${Math.round(g + gain * silver + 13 * late)},${Math.round(b + .82 * gain * silver + 8 * high)})`;
  sky.addColorStop(0, tone(124, 152, 195, 59));
  sky.addColorStop(.58, tone(101, 129, 175, 43));
  sky.addColorStop(1, tone(84, 105, 149, 38));
  lctx.fillStyle = sky;
  lctx.fillRect(0, 0, w, h);
  // Strips of silver through the trees travel across the lot, in the same space as the lamps.
  if (moon > .3 && sunrise < 1) {
    const sweep = groundGradient(dawnLight, sunsetLight);
    const middle = .26 + .52 * Math.min(1, Math.max(0, progress));
    const strength = (moon - .3) * (.58 + .42 * high);
    sweep.addColorStop(0, '#588bff00');
    for (const [offset, alpha] of [[-.23, 0],[-.12,.39],[-.08,.12],[0, .85],[.07,.15],[.19,0]] as const) {
      sweep.addColorStop(middle + offset, `rgba(52,104,161,${strength * alpha})`);
    }
    sweep.addColorStop(1, '#588bff00');
    lctx.globalCompositeOperation = 'lighter';
    lctx.fillStyle = sweep;
    lctx.fillRect(0, 0, w, h);
    lctx.globalCompositeOperation = 'source-over';
  }
  if (sunrise > 0) {
    const firstLight = groundGradient(dawnLight, sunsetLight);
    firstLight.addColorStop(0, '#ffe6ba');
    firstLight.addColorStop(.50, '#f9d9b6');
    firstLight.addColorStop(1, '#c4b9bb');
    lctx.globalAlpha = sunrise;
    lctx.fillStyle = firstLight;
    lctx.fillRect(0, 0, w, h);
    lctx.globalAlpha = 1;
  }
  lctx.globalCompositeOperation = 'lighter';
  const still = calmMotion();
  for (const light of lights) {
    const p = lightPoint(view, light);
    const x = (p.x - view.x) * scale;
    const y = (p.y - view.y) * scale;
    const dip = light.flicker && !still ? light.flicker * waver(time, light.gx * 3.1 + light.gy * 5.7 + (light.dx ?? 0)) : 0;
    const rx = light.radius * Math.SQRT2 * (TW / 2) * view.zoom * scale * (1 - dip * 0.12);
    if (x < -rx || y < -rx || x > w + rx || y > h + rx) continue;
    lctx.save();
    lctx.globalAlpha = (light.intensity ?? 1) * (1 - dip * 0.45) * (1 - sunrise * .92);
    lctx.translate(x, y);
    lctx.scale(1, light.round ? 0.9 : TH / TW);
    const gradient = lctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    gradient.addColorStop(0, light.color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = gradient;
    lctx.beginPath();
    lctx.arc(0, 0, rx, 0, Math.PI * 2);
    lctx.fill();
    lctx.restore();
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(lightCanvas, view.x, view.y, view.w, view.h);
  drawGlows(ctx, view, lights, time, undefined, 1 - sunrise * .92);
  ctx.restore();
}

/** The lamps themselves: a small bright halo on each visible source. */
const DEFAULT_TWILIGHT = [0.55, 0.95] as const;

export function drawLampHalo(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, peak: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
  halo.addColorStop(0, `rgba(255, 214, 150, ${peak})`);
  halo.addColorStop(0.4, `rgba(255, 170, 90, ${peak * 0.38})`);
  halo.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawGlows(ctx: CanvasRenderingContext2D, view: View, lights: readonly Light[], time: number, dusk?: number, lampVisibility = 1): void {
  const still = calmMotion();
  for (const light of lights) {
    if (!light.glow) continue;
    const strength = dusk === undefined ? 1 : smoothstep(...(light.twilight ?? DEFAULT_TWILIGHT), dusk);
    if (strength <= 0) continue;
    const p = lightPoint(view, light);
    const dip = light.flicker && !still ? light.flicker * waver(time, light.gx * 3.1 + light.gy * 5.7 + (light.dx ?? 0)) : 0;
    const r = (9 + (light.twilight ? 37 : 26) * light.glow) * view.zoom;
    if (p.x < view.x - r || p.y < view.y - r || p.x > view.x + view.w + r || p.y > view.y + view.h + r) continue;
    const peak = (0.2 + (light.twilight ? .47 : .36) * light.glow) * strength * (light.intensity ?? 1) * (1 - dip * 0.5) * lampVisibility;
    drawLampHalo(ctx, p.x, p.y, r, peak);
  }
}

// ───────────────────────────── Day ─────────────────────────────

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The color of the outdoor light, shared by the yard and illustrations drawn in daylight. */
export function applyDayGrade(ctx: CanvasRenderingContext2D, frame: Pick<View, 'x' | 'y' | 'w' | 'h'>, dusk: number): void {
  const blue = smoothstep(0.88, 1, dusk);
  ctx.save();
  // The colour of the light, multiplied in: white at noon, amber late, slate at the very end.
  const gold = smoothstep(0.3, 0.86, dusk);
  const r = mix(mix(255, 255, gold), 164, blue);
  const g = mix(mix(251, 204, gold), 152, blue);
  const b = mix(mix(243, 150, gold), 190, blue);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  ctx.fillRect(frame.x, frame.y, frame.w, frame.h);

  // The setting sun comes from the opposite side of the yard to the dawn.
  const sun = gold * (1 - blue);
  if (sun > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    const source = frame;
    const farSide = { x: frame.x + frame.w * 0.75, y: frame.y + frame.h };
    const rake = ctx.createLinearGradient(source.x, source.y, farSide.x, farSide.y);
    rake.addColorStop(0, `rgba(255, 150, 60, ${0.2 * sun})`);
    rake.addColorStop(0.55, `rgba(255, 120, 50, ${0.05 * sun})`);
    rake.addColorStop(1, 'rgba(255, 110, 40, 0)');
    ctx.fillStyle = rake;
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
  }
  ctx.restore();
}

/**
 * The early hours on the road the convoy leaves by, over a view that has had its day grade. The sun is low ahead of the
 * wagon, on the right; the mist lies on the ground and goes by with it. Both are gone by ten, as they are in the yard.
 * `travelled` is how far the ground has gone by, in cells.
 */
export function applyMorning(ctx: CanvasRenderingContext2D, view: View, progress: number, travelled: number, time: number): void {
  const { dawn } = daylightAt(progress);
  if (dawn <= 0) return;
  ctx.save();
  const across = () => ctx.createLinearGradient(view.x, view.y + view.h * .8, view.x + view.w, view.y + view.h * .12);
  // The same two colours as over the yard at that hour: cool where the sun does not reach, warm where it does.
  const light = across();
  light.addColorStop(0, `rgb(${255 - 50 * dawn},${255 - 38 * dawn},${255 - 14 * dawn})`);
  light.addColorStop(1, `rgb(255,${255 - 10 * dawn},${255 - 38 * dawn})`);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = light;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  const pattern = driftPattern(ctx, '236, 214, 184', 127, .5);
  if (pattern) {
    ctx.globalCompositeOperation = 'source-over';
    const t = calmMotion() ? 0 : time;
    layDrift(ctx, view, pattern, 13, -travelled + t * .16, t * .09, .25 * dawn);
    layDrift(ctx, view, pattern, 7, 5.3 - travelled, 2.1 + t * .2, .13 * dawn);
  }
  const rake = across();
  rake.addColorStop(0, 'rgba(255,166,90,0)');
  rake.addColorStop(.45, `rgba(255,176,100,${.07 * dawn})`);
  rake.addColorStop(1, `rgba(255,198,124,${.42 * dawn})`);
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = rake;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  ctx.restore();
}

/**
 * The hour of the day over the yard. `dusk` runs from 0 (morning) to 1 (the last of the light):
 * the picture warms through the afternoon, goes gold, then blue, and the lamps of the house
 * come on before it is dark.
 */
export function applyDaylight(ctx: CanvasRenderingContext2D, view: View, dusk: number, lamps: readonly Light[], time = 0): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();

  const { dawn, sunset, twilight } = daylightAt(dusk);
  const evening = sunset * (1 - twilight);
  const east = project(view, dawnLight.x, dawnLight.y);
  const west = project(view, sunsetLight.x, sunsetLight.y);
  const light = ctx.createLinearGradient(west.x, west.y, east.x, east.y);
  const color = (r: number, g: number, b: number) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  // Cool shadows at dawn, neutral midday, amber dusk and the first blue hour.
  light.addColorStop(0, color(255 - 54*dawn - 116*twilight, 253 - 42*dawn - 24*evening - 112*twilight, 247 - 16*dawn - 59*evening - 50*twilight));
  light.addColorStop(1, color(255 - 45*evening - 151*twilight, 255 - 15*dawn - 63*evening - 130*twilight, 252 - 34*dawn - 50*evening - 71*twilight));
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = light;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  if (dawn > 0 || evening > 0) {
    ctx.globalCompositeOperation = 'screen';
    const rake = ctx.createLinearGradient(west.x, west.y, east.x, east.y);
    rake.addColorStop(0, `rgba(255,131,43,${.19 * evening})`);
    rake.addColorStop(.47, `rgba(255,166,90,${.035 * (evening + dawn)})`);
    rake.addColorStop(1, `rgba(255,196,121,${.18 * dawn})`);
    ctx.fillStyle = rake;
    ctx.fillRect(view.x, view.y, view.w, view.h);
    if (dawn > 0) {
      ctx.save();
      ctx.globalAlpha = .27 * dawn;
      drawMist(ctx, view, time);
      ctx.restore();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  drawGlows(ctx, view, lamps, time, Math.max(dusk, .58 * dawn));

  // The corners fall off a little, as they do through any lens.
  ctx.globalCompositeOperation = 'source-over';
  const vignette = ctx.createRadialGradient(view.x + view.w / 2, view.y + view.h / 2, view.h * 0.45, view.x + view.w / 2, view.y + view.h / 2, view.w * 0.74);
  vignette.addColorStop(0, 'rgba(20, 12, 6, 0)');
  vignette.addColorStop(1, `rgba(20, 12, 6, ${0.2 + 0.12 * twilight})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  ctx.restore();
}

// ───────────────────────────── What drifts across the lot ─────────────────────────────

const DRIFT_SIZE = 160;
const drifts = new Map<string, CanvasPattern | null>();

/**
 * A repeating picture of soft patches in one colour, to lay on the ground plane and slide along.
 * `cover` is how much of it is patch rather than gap.
 */
function driftPattern(ctx: CanvasRenderingContext2D, rgb: string, seed: number, cover: number): CanvasPattern | null {
  const id = `${rgb}:${seed}:${cover}`;
  const known = drifts.get(id);
  if (known !== undefined) return known;
  const canvas = document.createElement('canvas');
  canvas.width = DRIFT_SIZE;
  canvas.height = DRIFT_SIZE;
  const dctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const [red = 0, green = 0, blue = 0] = rgb.split(',').map(Number);
  const image = dctx.createImageData(DRIFT_SIZE, DRIFT_SIZE);
  const period = 4;
  for (let y = 0; y < DRIFT_SIZE; y++) {
    for (let x = 0; x < DRIFT_SIZE; x++) {
      const n = periodicFbm((x / DRIFT_SIZE) * period, (y / DRIFT_SIZE) * period, period, seed, 4);
      const o = (y * DRIFT_SIZE + x) * 4;
      image.data[o] = red;
      image.data[o + 1] = green;
      image.data[o + 2] = blue;
      image.data[o + 3] = Math.round(smoothstep(1 - cover - 0.14, 1 - cover + 0.2, n) * 255);
    }
  }
  dctx.putImageData(image, 0, 0);
  const pattern = ctx.createPattern(canvas, 'repeat');
  drifts.set(id, pattern);
  return pattern;
}

/** Lays a drift pattern on the ground plane of a view: one tile every `cells` cells, slid by (ox, oy) cells. */
function layDrift(ctx: CanvasRenderingContext2D, view: View, pattern: CanvasPattern, cells: number, ox: number, oy: number, alpha: number): void {
  const bounds = viewBounds(view);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.transform(...groundMatrix(view));
  pattern.setTransform(new DOMMatrix().translate(ox, oy).scale(cells / DRIFT_SIZE));
  ctx.fillStyle = pattern;
  ctx.globalAlpha *= alpha;
  ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
  ctx.restore();
}

/** By day: the shadow of clouds sliding over the lot, slow enough to be felt more than seen. */
export function drawCloudShadows(ctx: CanvasRenderingContext2D, view: View, time: number): void {
  const pattern = driftPattern(ctx, '26, 22, 34', 311, 0.42);
  if (!pattern) return;
  const t = calmMotion() ? 0 : time;
  layDrift(ctx, view, pattern, 30, t * 0.42, t * -0.16, 0.15);
}

/** By night: mist lying on the ground, in two sheets that slide at different speeds. */
export function drawMist(ctx: CanvasRenderingContext2D, view: View, time: number): void {
  const pattern = driftPattern(ctx, '196, 214, 226', 127, 0.5);
  if (!pattern) return;
  const t = calmMotion() ? 0 : time;
  layDrift(ctx, view, pattern, 19, t * 0.22, t * 0.09, 0.13);
  layDrift(ctx, view, pattern, 11, 5.3 - t * 0.13, 2.1 + t * 0.2, 0.07);
}

// ───────────────────────────── CCTV ─────────────────────────────

let scanlines: CanvasPattern | null = null;
let grain: CanvasPattern | null = null;

function grainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (grain) return grain;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const gctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const image = gctx.createImageData(size, size);
  const noise = seeded(2461);
  for (let i = 0; i < size * size; i++) {
    const light = noise() < 0.5 ? 255 : 0;
    image.data[i * 4] = light;
    image.data[i * 4 + 1] = light;
    image.data[i * 4 + 2] = light;
    image.data[i * 4 + 3] = noise() * noise() * 150;
  }
  gctx.putImageData(image, 0, 0);
  grain = ctx.createPattern(canvas, 'repeat');
  return grain;
}

/** Sensor grain, scanlines, a little roll and a vignette over the graded night feed. */
export function applyCctv(ctx: CanvasRenderingContext2D, view: Pick<View, 'x' | 'y' | 'w' | 'h'>, time: number, strength = 1): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();

  // Sample the sensor at 12 Hz, independently of display refresh and how often a feed is drawn.
  const still = calmMotion();
  const exposure = still ? 0 : Math.floor(time * 12);
  const noise = grainPattern(ctx);
  if (noise) {
    noise.setTransform(new DOMMatrix().translate(view.x + (exposure * 47) % 128, view.y + (exposure * 71) % 128));
    ctx.fillStyle = noise;
    ctx.globalAlpha = 0.075 * strength;
    ctx.fillRect(view.x, view.y, view.w, view.h);
    ctx.globalAlpha = 1;
  }

  if (!scanlines) {
    const tile = document.createElement('canvas');
    tile.width = 4;
    tile.height = 3;
    const tctx = tile.getContext('2d') as CanvasRenderingContext2D;
    tctx.fillStyle = 'rgba(4,12,18,0.1)';
    tctx.fillRect(0, 2, 4, 1);
    scanlines = ctx.createPattern(tile, 'repeat');
  }
  if (scanlines) {
    ctx.fillStyle = scanlines;
    ctx.globalAlpha = strength;
    ctx.fillRect(view.x, view.y, view.w, view.h);
    ctx.globalAlpha = 1;
  }

  // A slow bright band rolling down the tube.
  const band = view.y + view.h * (1.24 * (((still ? 0 : time) * .075) % 1) - .12);
  const halfBand = view.h * .08;
  const roll = ctx.createLinearGradient(0, band - halfBand, 0, band + halfBand);
  roll.addColorStop(0, 'rgba(255,255,255,0)');
  roll.addColorStop(0.5, `rgba(255,255,255,${0.045 * strength})`);
  roll.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = roll;
  ctx.fillRect(view.x, band - halfBand, view.w, 2 * halfBand);

  const vignette = ctx.createRadialGradient(view.x + view.w / 2, view.y + view.h / 2, view.h * 0.35, view.x + view.w / 2, view.y + view.h / 2, view.w * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, `rgba(4,10,16,${0.37 * strength})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  ctx.restore();
}

export const SIGNAL_BREAKUP_SECONDS = .30;

/** Hold the last picture in displaced strips as the receiver loses horizontal sync. */
function breakUpSignal(ctx: CanvasRenderingContext2D, view: Pick<View, 'x' | 'y' | 'w' | 'h'>, picture: HTMLCanvasElement, age: number): void {
  const { x, y, w, h } = view;
  const field = Math.floor(age * 24);
  const loss = smoothstep(0, SIGNAL_BREAKUP_SECONDS, age);
  const height = w * picture.height / picture.width;
  const top = y + (h - height) / 2;
  let start = 0;
  const inherited = ctx.globalAlpha;
  for (const [strip, end] of [.22, .45, .57, .81, 1].entries()) {
    const skew = 2 * hash2(field, strip, 4291) - 1;
    const shift = Math.round(w * (.013 + loss * .051) * skew);
    // The lower scan bands lose their picture first, while the top field drags sideways.
    const fade = 1 - smoothstep(.18 + .26 * (1 - start), 1, loss);
    ctx.globalAlpha = inherited * fade * (1 - .2 * hash2(field, strip, 689));
    ctx.drawImage(picture, 0, start * picture.height, picture.width, (end - start) * picture.height,
      x + shift, top + start * height, w, (end - start) * height);
    start = end;
  }
  ctx.globalAlpha = inherited;
}

/** The receiver loses sync once, then holds a readable outage label over its own raster. */
export function drawNoSignal(ctx: CanvasRenderingContext2D, view: Pick<View, 'x' | 'y' | 'w' | 'h'>, time: number,
  label: string, fontPx: number, lossAge: number, picture?: HTMLCanvasElement, retuneAge = Infinity): void {
  const { x, y, w, h } = view;
  const still = calmMotion();
  const field = still ? 0 : Math.floor(time * 12);
  const collapse = still ? 0 : 1 - smoothstep(0, .58, lossAge);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#091116';
  ctx.fillRect(x, y, w, h);
  if (!still && picture && lossAge >= 0 && lossAge < SIGNAL_BREAKUP_SECONDS) breakUpSignal(ctx, view, picture, lossAge);

  const snow = grainPattern(ctx);
  if (snow) {
    snow.setTransform(new DOMMatrix().translate(x + (field * 47) % 128, y + (field * 71) % 128).scale(2.8, 1.15));
    ctx.fillStyle = snow;
    ctx.globalAlpha = .32 + .22 * collapse;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  }

  if (!still) {
    const height = h * .17;
    const yBar = y + Math.round((time * h * .23) % (h + height)) - height;
    const bar = ctx.createLinearGradient(0, yBar, 0, yBar + height);
    bar.addColorStop(0, 'transparent');
    bar.addColorStop(.55, '#a2c9bd26');
    bar.addColorStop(1, 'transparent');
    ctx.fillStyle = bar;
    ctx.fillRect(x, yBar, w, height);
  }
  if (collapse > 0) {
    const seam = y + Math.round(h * (.22 + (1 - collapse) * .67));
    ctx.fillStyle = `rgba(2, 8, 12, ${.66 * collapse})`;
    ctx.fillRect(x, seam - 5, w, 10);
    ctx.fillStyle = `rgba(181, 220, 207, ${.38 * collapse})`;
    ctx.fillRect(x, seam, w, 2);
  }
  drawRetune(ctx, view, retuneAge);

  ctx.font = `700 ${fontPx}px 'Courier New', monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = x + w / 2;
  const cy = y + h / 2;
  const width = ctx.measureText(label).width + fontPx * 1.2;
  ctx.fillStyle = '#070d10e6';
  ctx.fillRect(cx - width / 2, cy - fontPx * .9, width, fontPx * 1.8);
  ctx.fillStyle = '#d9e9e2';
  ctx.fillText(label, cx, cy + 1);
  ctx.restore();
}

export const MONITOR_RETUNE_SECONDS = 0.2;

/** Slip a few scanlines of the current feed, never the controls or a neighbouring feed. */
function slipLines(ctx: CanvasRenderingContext2D, view: Pick<View, 'x' | 'y' | 'w' | 'h'>, y: number, height: number, shift: number): void {
  if (y < view.y || y + height > view.y + view.h || !shift) return;
  const x = view.x + Math.max(0, -shift);
  const width = view.w - Math.abs(shift);
  const scale = ctx.getTransform().a;
  ctx.drawImage(ctx.canvas, x * scale, y * scale, width * scale, height * scale, x + shift, y, width, height);
}

export function drawSignalKnock(ctx: CanvasRenderingContext2D, view: View, age: number): void {
  if (age < 0 || age > .17 || calmMotion()) return;
  const decay = 1 - age / .17;
  const offset = Math.round(7 * decay * Math.cos(age * 64));
  const y = view.y + view.h * (.57 + age * .28);
  slipLines(ctx, view, y, 4, offset);
  slipLines(ctx, view, y + 9, 2, -offset);
}

/** One roll as the monitor locks onto the new feed. The picture underneath is already live. */
export function drawRetune(ctx: CanvasRenderingContext2D, view: Pick<View, 'x' | 'y' | 'w' | 'h'>, age: number): void {
  const duration = MONITOR_RETUNE_SECONDS;
  if (age < 0 || age >= duration || calmMotion()) return;
  const thickness = view.h * .116;
  const y = view.y - thickness + (view.h + thickness * 2) * age / duration;
  const top = Math.max(view.y, y - thickness);
  const bottom = Math.min(view.y + view.h, y + thickness);
  if (bottom <= top) return;
  slipLines(ctx, view, y - 6, 8, 6);
  slipLines(ctx, view, y + 3, 3, -4);
  const band = ctx.createLinearGradient(0, y - thickness, 0, y + thickness);
  band.addColorStop(0, 'transparent');
  band.addColorStop(0.47, 'rgba(7,15,20,0.42)');
  band.addColorStop(0.52, 'rgba(135,168,166,0.26)');
  band.addColorStop(0.61, 'rgba(7,15,20,0.36)');
  band.addColorStop(1, 'transparent');
  ctx.save();
  ctx.fillStyle = band;
  ctx.fillRect(view.x, top, view.w, bottom - top);
  ctx.restore();
}

/** A single direction on the lot, shared by openings in the canopy and the
 * figures crossing them. The back camera sees the same ray reversed. */
export function moonRay(view: Pick<View, 'rot'>, day: number, progress: number, darkness: number) {
  const high = Math.sin(progress * Math.PI);
  const a = .16 + progress * .86;
  const length = (view.rot ? -1 : 1) * (1.62 - .42 * high);
  const silver = moonPhase(day).lit * (.66 + .34 * high) * darkness;
  return { reach: { x: length * Math.cos(a), y: .5 * length * Math.sin(a) }, alpha: .09 * darkness + .32 * silver, silver };
}

type NightRay = ReturnType<typeof moonRay>;
type Lamp = Point & { radius: number; intensity: number };
export type ActorLight = ReturnType<typeof actorLight>;

/** Crossfade independent shadows as a walker steps into a pool of light.
 * Overlapping pools share the opacity. */
export function actorLight(rot: Rot, moon: NightRay, lamps: readonly Lamp[], feet: Point) {
  const casts: { reach: Point; alpha: number }[] = [];
  let total = 0;
  for (const lamp of lamps) {
    const dx = feet.x - lamp.x, dy = feet.y - lamp.y;
    const distance = Math.hypot(dx, dy);
    const weight = lamp.intensity * smoothstep(.1, .6, distance) * (1 - smoothstep(1.7, lamp.radius, distance));
    if (weight <= 0) continue;
    const k = (rot ? -1 : 1) * Math.min(.49, 1 / distance);
    casts.push({ reach: { x: (dx - dy) * k, y: (dx + dy) * .5 * k }, alpha: .51 * weight });
    total += weight;
  }
  if (total > 1) for (const cast of casts) cast.alpha /= total;
  casts.push({ reach: moon.reach, alpha: moon.alpha * (1 - .8 * Math.min(1, total)) });
  return { casts, rim: (.28 + .43 * moon.silver) * Math.min(1, moon.alpha * 10) };
}

/** Light through gaps between the fruit trees. Break each broad patch into
 * narrow streaks that share its axis, anchored in the yard across both views. */
export function moonPatches(ctx: CanvasRenderingContext2D, view: View, light: NightRay, time: number) {
  if (light.silver < .04) return;
  const angle = Math.atan2(light.reach.y, light.reach.x);
  const t = calmMotion() ? 0 : time;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [x, y, size] of [[5, 6, 1], [6, 14, .75], [9, 20, 1.1], [15, 17, .9], [19, 9, 1], [12, 4, .85], [18, 4, .7]] as const) {
    const p = project(view, x, y);
    const s = size * view.zoom;
    if (p.x < view.x - 230 * s || p.y < view.y - 210 * s || p.x > view.x + view.w + 230 * s || p.y > view.y + view.h + 210 * s) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.scale(s, s);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, '#a7ceff');
    glow.addColorStop(.55, '#86bcff88');
    glow.addColorStop(1, '#729fff00');
    ctx.fillStyle = glow;
    for (const [offset, width, opacity] of [[0, 48, .16], [-26, 6, .16], [-11, 10, .2], [12, 3, .11], [23, 8, .14]] as const) {
      ctx.save();
      ctx.translate(offset * 1.5, offset + 3 * Math.sin(y + offset + t * .39));
      ctx.scale(148 + 28 * Math.sin(x + offset), width);
      ctx.globalAlpha = opacity * light.silver;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Wisps crossing the base of a working lamp, moving on the simulation clock. */
export function litMist(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, power: number, time: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(zoom, zoom);
  ctx.globalCompositeOperation = 'screen';
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, '#fff1be');
  glow.addColorStop(1, '#ffe2bd00');
  ctx.fillStyle = glow;
  for (let i = 0; i < 5; i++) {
    const phase = i * 2.4 + (calmMotion() ? 0 : time * (.29 + i * .025));
    ctx.save();
    ctx.translate(53 * Math.sin(phase), 7 * i - 34 + Math.sin(phase * 2) * 5);
    ctx.rotate(.1 * Math.cos(phase));
    ctx.scale(67 + 18 * Math.sin(i), 6 + i);
    ctx.globalAlpha = power * (.09 + .085 * Math.cos(phase));
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  ctx.restore();
}
