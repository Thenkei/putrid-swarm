import cels from './chief-cels.json';
import { smoothstep } from './noise';

const pocketCels = cels.pocket;

type Point = readonly [x: number, y: number];
type Face = readonly [a: number, b: number, c: number];

// Both panels are measured on the same 600 × 300 grid. The outer edge stays pinned.
// Interior points register the cloth seam, brass mouth and barrel, thumb, and sleeve.
const WIDTH = 600;
const HEIGHT = 300;
const COLUMNS = 6;
const lifted: readonly Point[] = [
  [0, 0], [126, 0], [225, 0], [308, 0], [462, 0], [600, 0],
  [0, 82], [128, 79], [225, 86], [299, 67], [457, 64], [600, 82],
  [0, 161], [135, 148], [225, 176], [300, 137], [461, 151], [600, 161],
  [0, 220], [129, 208], [225, 215], [320, 212], [459, 218], [600, 220],
  [0, 300], [126, 300], [225, 300], [308, 300], [462, 300], [600, 300],
];
const tucked: readonly Point[] = [
  [0, 0], [126, 0], [225, 0], [308, 0], [462, 0], [600, 0],
  [0, 82], [125, 80], [223, 92], [302, 70], [454, 69], [600, 82],
  [0, 161], [174, 178], [242, 197], [289, 173], [457, 171], [600, 161],
  [0, 220], [129, 210], [224, 221], [319, 219], [459, 228], [600, 220],
  [0, 300], [126, 300], [225, 300], [308, 300], [462, 300], [600, 300],
];

const faces: Face[] = [];
for (let top = 0; top < lifted.length - COLUMNS; top += COLUMNS) {
  for (let column = 0; column < COLUMNS - 1; column++) {
    const left = top + column;
    faces.push([left, left + 1, left + COLUMNS], [left + 1, left + COLUMNS + 1, left + COLUMNS]);
  }
}

function paintPanel(ctx: CanvasRenderingContext2D, art: HTMLImageElement, panel: 0 | 1, w: number, h: number): void {
  const sh = art.naturalHeight / 2;
  ctx.drawImage(art, 0, panel * sh, art.naturalWidth, sh, 0, 0, w, h);
}

/** Sample each source patch through the same intermediate landmarks before blending the two poses. */
function warpPanel(ctx: CanvasRenderingContext2D, art: HTMLImageElement, panel: 0 | 1,
  from: readonly Point[], to: readonly Point[], w: number, h: number): void {
  ctx.save();
  ctx.scale(w / WIDTH, h / HEIGHT);
  paintPanel(ctx, art, panel, WIDTH, HEIGHT);
  for (const [i, j, k] of faces) {
    const [x0, y0] = from[i]!, [x1, y1] = from[j]!, [x2, y2] = from[k]!;
    const p0 = to[i]!, p1 = to[j]!, p2 = to[k]!;
    const ux = x1 - x0, uy = y1 - y0, vx = x2 - x0, vy = y2 - y0;
    const area = ux * vy - uy * vx;
    const dx1 = p1[0] - p0[0], dx2 = p2[0] - p0[0];
    const dy1 = p1[1] - p0[1], dy2 = p2[1] - p0[1];
    const a = (dx1 * vy - dx2 * uy) / area, c = (ux * dx2 - vx * dx1) / area;
    const b = (dy1 * vy - dy2 * uy) / area, d = (ux * dy2 - vx * dy1) / area;

    // Let adjacent masks overlap at their seams so the fabric never shows a bright grid.
    const cx = (p0[0] + p1[0] + p2[0]) / 3, cy = (p0[1] + p1[1] + p2[1]) / 3;
    const spread = 1.014;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + (p0[0] - cx) * spread, cy + (p0[1] - cy) * spread);
    ctx.lineTo(cx + (p1[0] - cx) * spread, cy + (p1[1] - cy) * spread);
    ctx.lineTo(cx + (p2[0] - cx) * spread, cy + (p2[1] - cy) * spread);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, d, p0[0] - a * x0 - c * y0, p0[1] - b * x0 - d * y0);
    paintPanel(ctx, art, panel, WIDTH, HEIGHT);
    ctx.restore();
  }
  ctx.restore();
}

/** Which frame of the painted pocket cels shows at `t` (0 to 1 through the movement), and how far toward the next. */
export function pocketFrame(t: number): { frame: number; toward: number } {
  const at = Math.min(1, Math.max(0, t)) * (pocketCels.frames - 1);
  const frame = Math.min(pocketCels.frames - 2, Math.floor(at));
  return { frame, toward: at - frame };
}

function paintCel(ctx: CanvasRenderingContext2D, cels: HTMLImageElement, frame: number, w: number, h: number): void {
  const { columns, cellW, cellH } = pocketCels;
  ctx.drawImage(cels, frame % columns * cellW, Math.floor(frame / columns) * cellH, cellW, cellH, 0, 0, w, h);
}

/**
 * The whistle going into the pocket. With its painted cels (tools/chief-cels.py: five drawings between the two
 * panels, and the frames between them drawn along their optical flow) the hand plays through them; without them the two panels are warped into each other. Both start on the lifted
 * panel and end on the tucked one, and reduced motion cuts from one to the other.
 */
export function drawWhistlePocket(ctx: CanvasRenderingContext2D, blendLayer: CanvasRenderingContext2D | null,
  art: HTMLImageElement, age: number, duration: number, still: boolean, cels?: HTMLImageElement | null): void {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const t = smoothstep(.07, duration * .88, age);
  if (still || t <= 0 || t >= 1 || (!blendLayer && !cels?.naturalWidth)) {
    paintPanel(ctx, art, (still ? age >= duration : t >= 1) ? 1 : 0, w, h);
    return;
  }
  if (cels?.naturalWidth) {
    // Each frame is held, as drawn animation is: dissolving one into the next would draw the brass twice where
    // a frame hands over from one painted key to the next.
    const { frame, toward } = pocketFrame(t);
    paintCel(ctx, cels, frame + Math.round(toward), w, h);
    return;
  }
  if (!blendLayer) return;
  const points = lifted.map(([x, y], i): Point => {
    const [nx, ny] = tucked[i]!;
    return [x + (nx - x) * t, y + (ny - y) * t];
  });
  warpPanel(ctx, art, 0, lifted, points, w, h);
  warpPanel(blendLayer, art, 1, tucked, points, w, h);
  ctx.save();
  ctx.globalAlpha = t;
  ctx.drawImage(blendLayer.canvas, 0, 0);
  ctx.restore();
}
