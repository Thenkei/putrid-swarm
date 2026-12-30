// What the last pictures lay over their paintings, depending on how the week went.
//
// The garden of the seventh dawn is two paintings (plate_victory, then plate_finale_dawn) with la
// Maire's lectern on its side in both. When she was not stopped on the last night a patch of grass
// takes it out of either, and she is drawn on her cart among the others. Those Hugo helped are laid
// in as well: the baker and the family in the garden, the man across the street at his window
// beyond the shed's fence. On the ride before it, another house stands on the lane where it is turned over. Every position
// is in pixels of the plate as it ships; the plates are never repainted.
// core/finale.ts says who is shown; this only knows where.

import clearedUrl from '../assets/finale-dawn-cleared.webp';
import clearedVictoryUrl from '../assets/finale-dawn-cleared-victory.webp';
import neighbourUrl from '../assets/finale-dawn-neighbour.webp';
import laneHouseUrl from '../assets/finale-lane-house.webp';
import type { Helped, MayorAtDawn } from '../core/finale';
import { sprite } from '../engine/assets';

/** Where a plate was drawn on the stage (what `drawPlate` returns). */
export interface PlateRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The size the garden, shed and lane plates ship at. */
const PLATE = { w: 1280, h: 853 } as const;
/** The grass under the lectern and the megaphone, as tools/finale-dawn-patch.mjs cuts it. */
const PATCH = { x: 792, y: 436, w: 352, h: 200 } as const;

interface Standing {
  readonly key: string;
  /** Where the feet are, and how tall the figure stands. */
  readonly x: number;
  readonly y: number;
  readonly h: number;
}

/** On her cart where the lectern lay, megaphone up, turned to the door like everybody else. */
const MAYOR: Standing = { key: 'boss_mayor_back', x: 1012, y: 612, h: 235 };
/** Furthest back first, so whoever stands nearer is drawn over them. */
const IN_THE_GARDEN: Readonly<Partial<Record<Helped, Standing>>> = {
  // By the gap in the palisade, apart from the others, the open shackle at his foot.
  baker: { key: 'shed_baker_more_stand', x: 1190, y: 514, h: 160 },
  // The back row: the two pairs of ochre trousers, and the boy who looks round.
  family: { key: 'finale_family', x: 728, y: 704, h: 182 },
};

/** The sprites the garden needs, by their key in the art manifest. */
export const DAWN_SPRITES: readonly string[] = [MAYOR.key, ...Object.values(IN_THE_GARDEN).map((who) => who.key)];

/** The corner of his house beyond the fence, behind what grows there, as tools/shed-dawn.py cuts it (`HOUSE`). */
const HOUSE = { x: 0, y: 180, w: 200, h: 285 } as const;

/** The low house of the lane, whole, where its gabled one stands, as tools/finale-lane-house.py cuts it (`BOX`). */
const LANE_HOUSE = { x: 0, y: 105, w: 495, h: 545 } as const;

let art: Record<'cleared' | 'clearedVictory' | 'neighbour' | 'laneHouse', HTMLImageElement> | undefined;

const image = (url: string): HTMLImageElement => {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
};
const ready = (img: HTMLImageElement): boolean => img.complete && img.naturalWidth > 0;

/** Starts loading the pictures that are not in the art manifest. */
export function prepareFinaleDawn(): void {
  art ??= { cleared: image(clearedUrl), clearedVictory: image(clearedVictoryUrl), neighbour: image(neighbourUrl), laneHouse: image(laneHouseUrl) };
}

function stand(ctx: CanvasRenderingContext2D, plate: PlateRect, who: Standing): void {
  const figure = sprite(who.key);
  if (!figure) return;
  const scale = plate.w / PLATE.w;
  const h = who.h * scale;
  const w = (figure.w / figure.h) * h;
  ctx.drawImage(figure.img, plate.x + who.x * scale - w / 2, plate.y + who.y * scale - h, w, h);
}

/**
 * The lectern and the megaphone taken out of the garden: over either painting, wherever it was drawn.
 * `quiet` is how much of plate_victory still shows: its wider patch, which would cover a villager of
 * the other painting, fades out with it.
 */
export function clearLectern(ctx: CanvasRenderingContext2D, plate: PlateRect, quiet = 0): void {
  prepareFinaleDawn();
  if (!art || !ready(art.cleared)) return;
  const scale = plate.w / PLATE.w;
  const at = [plate.x + PATCH.x * scale, plate.y + PATCH.y * scale, PATCH.w * scale, PATCH.h * scale] as const;
  ctx.drawImage(art.cleared, ...at);
  if (quiet <= 0 || !ready(art.clearedVictory)) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, quiet);
  ctx.drawImage(art.clearedVictory, ...at);
  ctx.restore();
}

/** Who stands in the garden with the village, over plate_finale_dawn, as present as that painting is (`alpha`). */
export function drawDawnCrowd(ctx: CanvasRenderingContext2D, plate: PlateRect, mayor: MayorAtDawn | null, helped: readonly Helped[], alpha: number): void {
  if (alpha <= 0) return;
  const standing = [
    ...(Object.keys(IN_THE_GARDEN) as Helped[]).filter((who) => helped.includes(who)).map((who) => IN_THE_GARDEN[who] as Standing),
    ...(mayor === 'standing' ? [MAYOR] : []),
  ].sort((a, b) => a.y - b.y);
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const who of standing) stand(ctx, plate, who);
  ctx.restore();
}

/** His house beyond the garden, to the left of plate_finale_shed: he raises at the window the lamp he kept on the back door all night. */
export function drawWatchingWindow(ctx: CanvasRenderingContext2D, plate: PlateRect): void {
  prepareFinaleDawn();
  if (!art || !ready(art.neighbour)) return;
  const scale = plate.w / PLATE.w;
  ctx.drawImage(art.neighbour, plate.x + HOUSE.x * scale, plate.y + HOUSE.y * scale, HOUSE.w * scale, HOUSE.h * scale);
}

/** The lane is tiled with its own mirror image: the second house stands on that one, or the first would face itself at every other joint. */
export function drawLaneHouse(ctx: CanvasRenderingContext2D, plate: PlateRect): void {
  prepareFinaleDawn();
  if (!art || !ready(art.laneHouse)) return;
  const scale = plate.w / PLATE.w;
  ctx.drawImage(art.laneHouse, plate.x + LANE_HOUSE.x * scale, plate.y + LANE_HOUSE.y * scale, LANE_HOUSE.w * scale, LANE_HOUSE.h * scale);
}
