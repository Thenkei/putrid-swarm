// The orchard's painted cels (tools/orchard-cels.py): the rabbit turning, leaping, bounding, tumbling and chewing,
// and Hugo's hands clapping, reaching and tying. Each set is one atlas of equal cells; its registration is in
// orchard-cels.json, measured by the bake. The scene picks a cel by time; nothing here moves a painting about.

import { sprite } from '../engine/assets';
import LAYOUT from './orchard-cels.json';

export type CelSet = keyof typeof LAYOUT;

interface Layout {
  readonly sprite: string;
  readonly columns: number;
  readonly frames: number;
  readonly cellW: number;
  readonly cellH: number;
  /** Rabbit on the ground: the point under its feet in the cell, and cell pixels per plate unit. */
  readonly footX?: number;
  readonly footY?: number;
  readonly unit?: number;
  /** A figure in the air: the cell's centre, and the height of the figure it holds. */
  readonly centreX?: number;
  readonly centreY?: number;
  readonly height?: number;
}

export const CELS = LAYOUT as unknown as Readonly<Record<CelSet, Layout>>;

/** The tumble's first cel is the rabbit cut off the guard arm: where it sits on that arm, in guard sprite pixels. */
export const TUMBLE_ON_ARM = LAYOUT.tumble as unknown as {
  readonly guardBox: readonly [number, number, number, number];
  readonly cellScale: number;
  readonly cellLeft: number;
  readonly cellTop: number;
};

/** The clap's painted moments, in seconds since the clap started. */
export const CLAP_KEYS: readonly number[] = LAYOUT.clap.keys;

export const celCount = (set: CelSet): number => CELS[set].frames;

/** Whether a set's atlas is loaded; without it the scene keeps its older paintings. */
export const hasCels = (set: CelSet): boolean => !!sprite(CELS[set].sprite);

/** Draws cel `frame` of a set with the cell's own top-left at (0, 0) scaled by `scale`, after the caller's transform. */
export function drawCelAt(ctx: CanvasRenderingContext2D, set: CelSet, frame: number, x: number, y: number, scale: number, alpha = 1): boolean {
  const layout = CELS[set];
  const art = sprite(layout.sprite);
  if (!art) return false;
  const i = Math.max(0, Math.min(layout.frames - 1, Math.floor(frame)));
  const sx = (i % layout.columns) * layout.cellW;
  const sy = Math.floor(i / layout.columns) * layout.cellH;
  if (alpha < 1) {
    ctx.save();
    ctx.globalAlpha *= alpha;
  }
  ctx.drawImage(art.img, sx, sy, layout.cellW, layout.cellH, x, y, layout.cellW * scale, layout.cellH * scale);
  if (alpha < 1) ctx.restore();
  return true;
}

/**
 * A rabbit cel standing on the ground point (x, y) of the plate, `height` plate units being how tall the bake
 * laid the older painting the set was registered on (so 1 is the size the scene always drew it at).
 */
export function drawRabbitCel(ctx: CanvasRenderingContext2D, set: 'turn' | 'chew' | 'bound', frame: number, x: number, y: number, size = 1, alpha = 1): boolean {
  const layout = CELS[set];
  const scale = size / (layout.unit ?? 1);
  return drawCelAt(ctx, set, frame, x - (layout.footX ?? 0) * scale, y - (layout.footY ?? 0) * scale, scale, alpha);
}

/** A cel of a figure in the air, centred on (x, y), its figure `height` pixels tall. */
export function drawFlyingCel(ctx: CanvasRenderingContext2D, set: 'leap' | 'tumble', frame: number, x: number, y: number, height: number, alpha = 1): boolean {
  const layout = CELS[set];
  const scale = height / (layout.height ?? layout.cellH);
  return drawCelAt(ctx, set, frame, x - (layout.centreX ?? 0) * scale, y - (layout.centreY ?? 0) * scale, scale, alpha);
}

const pieces = new Map<string, { img: HTMLCanvasElement; w: number; h: number }>();

/** One cel on a canvas of its own, for code that draws a whole picture (drawArm, the bitten arm's layer). */
export function celArt(set: CelSet, frame: number): { img: HTMLCanvasElement; w: number; h: number } | undefined {
  const layout = CELS[set];
  const art = sprite(layout.sprite);
  if (!art || !art.img.complete) return undefined;
  const i = Math.max(0, Math.min(layout.frames - 1, Math.floor(frame)));
  const key = `${set}:${i}`;
  let piece = pieces.get(key);
  if (!piece) {
    const canvas = document.createElement('canvas');
    canvas.width = layout.cellW;
    canvas.height = layout.cellH;
    const g = canvas.getContext('2d');
    if (!g) return undefined;
    g.drawImage(art.img, (i % layout.columns) * layout.cellW, Math.floor(i / layout.columns) * layout.cellH, layout.cellW, layout.cellH, 0, 0, layout.cellW, layout.cellH);
    piece = { img: canvas, w: layout.cellW, h: layout.cellH };
    pieces.set(key, piece);
  }
  return piece;
}
