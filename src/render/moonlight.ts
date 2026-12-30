import { clamp01, smoothstep } from '../core/math';
import { sprite } from '../engine/assets';

// The villagers were painted by day. In the hollow wood each of their cels is painted over once, the first time it is
// asked for: colours drained and cooled, darks kept deep, and the edges that face the sky caught by the moon.

/** A cel in that light, cut to its ink, and where its corner falls in the cell it comes from. */
export interface MoonlitCel { readonly img: HTMLCanvasElement; readonly left: number; readonly top: number }
/** Where a cel is on its sheet, `ground` being the row it lies on, for one that shows a body lying there, and `fine` how
 * many times finer than the villagers' other sheets it is painted. */
export interface SheetCel {
  readonly sheet: string;
  readonly index: number;
  readonly w: number;
  readonly h: number;
  readonly ground?: number | undefined;
  readonly fine?: number | undefined;
}

/** Red, green and blue: how much of each this moon gives back, and its colour on an edge. */
const MOON = [[0, 167, 184], [1, 188, 214], [2, 209, 245]] as const;
/** Room round a body on the ground for the shadow it presses into the mud, in the pixels of the common sheets. */
const SHADOW_ROOM = 10;
/** Where its silhouette is laid down to make that shadow, on two rings flat on the ground, all of them lower than itself.
 * (The first blur asked of a canvas holds the picture on screen while the graphics card gets ready for it.) */
const SHADOW = Array.from({ length: 16 }, (_, i) => {
  const reach = i < 6 ? 3 : 7, turn = 2 * Math.PI * (i < 6 ? i / 6 : (i - 6) / 10);
  return [reach * Math.cos(turn), 4.5 + reach * Math.sin(turn) / 2] as const;
});

function board(w: number, h: number, readBack = false): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas.getContext('2d', { willReadFrequently: readBack });
}

/** Paints over the pixels of a cel, and gives the rectangle its ink is in. */
function underMoon(px: Uint8ClampedArray, { w, ground, fine = 1 }: SheetCel): [left: number, top: number, right: number, bottom: number] {
  const ink = new Uint8ClampedArray(px.length / 4), near = 2 * w - 1, far = Math.round(2 * fine) * w - Math.round(fine);
  for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4 + 3]!;
  let left = w, top = ink.length / w, right = 0, bottom = 0;
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const x = i % w, y = (i - x) / w, at = i * 4;
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = y + 1;
    // An edge faces the sky where the same drawing, set two rows lower, would leave it bare. On a finer painting that
    // light is as deep, and fades inwards.
    const edge = .55 * Math.max(0, ink[i]! - ((ink[i - near] ?? 0) + (ink[i - far] ?? 0)) / 2) / 255;
    // What lies on the ground turns its underside away from it.
    const shade = ground === undefined ? 1 : 1 - .5 * smoothstep(ground - 30 * fine, ground, y);
    const grey = .213 * px[at]! + .715 * px[at + 1]! + .072 * px[at + 2]!;
    for (const [c, tint, rim] of MOON) {
      const lit = clamp01((grey + (px[at + c]! - grey) * .4 - 127.5) * 1.15 / 255 + .5) * tint * shade;
      px[at + c] = lit * (1 - edge) + rim * edge;
    }
  }
  return [left, top, right, bottom];
}

const cels = new Map<string, MoonlitCel>();

export function moonlit(cel: SheetCel): MoonlitCel | undefined {
  const { sheet, index, w, h, ground, fine = 1 } = cel;
  const key = `${sheet} ${index}`, held = cels.get(key), atlas = held ? undefined : sprite(sheet);
  if (held || !atlas) return held;
  // Read back on a canvas the processor holds, shown from one the graphics card can.
  const desk = board(w, h, true);
  if (!desk) return undefined;
  const columns = Math.floor(atlas.img.width / w);
  desk.drawImage(atlas.img, index % columns * w, Math.floor(index / columns) * h, w, h, 0, 0, w, h);
  const pixels = desk.getImageData(0, 0, w, h);
  const [left, top, right, bottom] = underMoon(pixels.data, cel);
  if (right <= left) return undefined;
  desk.putImageData(pixels, 0, 0);
  const room = ground === undefined ? 0 : SHADOW_ROOM * fine;
  const shown = board(right - left + 2 * room, bottom - top + 2 * room);
  if (!shown) return undefined;
  if (room) {
    shown.globalAlpha = .14;
    for (const [across, down] of SHADOW) shown.drawImage(desk.canvas, room - left + across * fine, room - top + down * fine);
    shown.globalAlpha = 1; shown.globalCompositeOperation = 'source-atop';
    shown.fillStyle = '#000'; shown.fillRect(0, 0, shown.canvas.width, shown.canvas.height);
    shown.globalCompositeOperation = 'source-over';
  }
  shown.drawImage(desk.canvas, room - left, room - top);
  const painted = { img: shown.canvas, left: left - room, top: top - room };
  cels.set(key, painted);
  return painted;
}
