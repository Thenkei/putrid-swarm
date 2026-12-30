import gatesUrl from './garden-gates.webp';

/**
 * The two wickets and the neighbour's own door, cut out of the cameras' paintings with what is behind them
 * (tools/garden-gates.mjs). A gate that is shut is the painting itself; for the beat the escort spends at it, the leaf
 * is laid back on the same pixels and swings away on its hinge, he goes in, and it comes home behind him.
 */

/** A cell of the sheet, in pixels of a camera's painting: a leaf, then its opening, camera after camera. */
export const CELL = { w: 88, h: 190 } as const;
/** Where the cells lie on their painting, the line each leaf hangs from, its jambs and lintel, and where he stands once he is in. */
export const GATES = [
  { x: 950, y: 186, hinge: 1024, jambs: [956.4, 1026], lintel: 0, inside: [987, 291] },
  { x: 950, y: 160, hinge: 1036, jambs: [956.6, 1036.5], lintel: 0, inside: [991, 279] },
  { x: 984, y: 88, hinge: 1054, jambs: [994.6, 1054], lintel: 97, inside: [1015, 268] },
] as const;
/** The painting's perspective: its middle column, the height of its horizon, and how far off a gate stands, a metre being a leaf's width. */
const VIEW = { middle: 540, eye: 112, far: 1500 } as const;
/** How far a leaf opens: almost edge on to the camera. */
const WIDE = 98 * Math.PI / 180;
/** The scrap a leaf is turned on is finer than the painting: it holds this many pixels of its own to each of them. */
const FINE = 2;

/** The painting as the feed lays it down (paintGardenPlate). */
export const feedX = (x: number) => x * 900 / 1080;
export const feedY = (y: number) => 16 + (y - 2) * 328 / 390;

const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** When, in the beat, the leaf leaves its post and is wide open; when he goes in and is in; when it leaves the wall and is home. */
const BEAT = { opens: [.02, .32], goes: [.46, .69], shuts: [.63, .86] } as const;
/** Reduced motion: the open gate comes up under his raised hand, and goes with him. */
const STILL = { comes: [0, .12], goes: [.5, .68] } as const;

export interface GateBeat {
  /** 0 shut, 1 wide open. */
  open: number;
  /** 0 on the lane, 1 in the garden. */
  through: number;
  /** He is past the posts: they and the leaf stand between him and the camera. */
  inside: boolean;
  /** How much of the open gate shows over the painting, where it is shut, and how much of him. */
  shown: number;
  him: number;
}

/** The gate and the man `age` seconds after he put his hand to it. */
export function gateBeat(age: number, still: boolean): GateBeat {
  const share = ([from, to]: readonly [number, number]) => smooth((age - from) / (to - from));
  if (still) {
    const him = 1 - share(STILL.goes);
    return { open: 1, through: 0, inside: false, shown: Math.min(share(STILL.comes), him), him };
  }
  const open = Math.min(share(BEAT.opens), 1 - share(BEAT.shuts)), through = share(BEAT.goes), inside = through > .62;
  // The painting has its own garden between the pickets: ours takes over with the leaf's first inch and gives way with its last.
  const shown = Math.min(1, open * 12);
  return { open, through, inside, shown, him: inside ? shown : 1 };
}

let sheet: HTMLImageElement | undefined;
let scrap: HTMLCanvasElement | undefined;

export function gateSheet() {
  if (!sheet) {
    sheet = new Image();
    sheet.decoding = 'async';
    sheet.src = gatesUrl;
  }
  return sheet;
}

/** Where he stands at a moment of his way in, in feed pixels, and how much smaller the distance makes him. */
export function gateStand(garden: number, from: readonly [number, number], through: number) {
  const [x, y] = GATES[garden]!.inside;
  return { x: from[0] + (feedX(x) - from[0]) * through, y: from[1] + (feedY(y) - from[1]) * through, scale: 1 - .05 * through };
}

/** Between the posts, and under the lintel of the door: all of him that shows once he is in. */
export function clipGate(ctx: CanvasRenderingContext2D, garden: number) {
  const { jambs: [left, right], lintel } = GATES[garden]!;
  ctx.beginPath();
  ctx.rect(feedX(left), feedY(lintel), feedX(right) - feedX(left), 400);
  ctx.clip();
}

function cell(ctx: CanvasRenderingContext2D, art: CanvasImageSource, garden: number, column: number, fine: number) {
  const { x, y } = GATES[garden]!;
  ctx.drawImage(art, column * CELL.w * fine, 0, CELL.w * fine, CELL.h * fine, feedX(x), feedY(y), feedX(CELL.w), feedY(y + CELL.h) - feedY(y));
}

/** What the open leaf leaves to see. */
export function paintOpening(ctx: CanvasRenderingContext2D, garden: number, { shown }: GateBeat) {
  const art = gateSheet();
  if (!art.naturalWidth || shown <= 0) return;
  ctx.save();
  ctx.globalAlpha *= shown;
  cell(ctx, art, garden, garden * 2 + 1, 1);
  ctx.restore();
}

/** The leaf on its hinge, a column at a time, each as tall as it is near. `shade` is laid over it and nothing else. */
export function paintLeaf(ctx: CanvasRenderingContext2D, garden: number, { open, shown }: GateBeat, shade?: string) {
  const art = gateSheet();
  if (!art.naturalWidth || shown <= 0) return;
  scrap ??= document.createElement('canvas');
  if (scrap.width !== CELL.w * FINE) { scrap.width = CELL.w * FINE; scrap.height = CELL.h * FINE; }
  const ink = scrap.getContext('2d');
  if (!ink) return;
  const gate = GATES[garden]!, angle = open * WIDE, sin = Math.sin(angle), cos = Math.cos(angle);
  ink.globalCompositeOperation = 'source-over';
  ink.clearRect(0, 0, scrap.width, scrap.height);
  let before = 0;
  for (let i = Math.ceil((gate.hinge - gate.x) * FINE) - 1; i >= 0; i--) {
    const x = gate.x + (i + .5) / FINE, slant = (x - VIEW.middle) / VIEW.far;
    // How far from the hinge along the leaf this column of the picture falls, and how near that is.
    const along = (gate.hinge - x) / (cos + slant * sin);
    if (along < 0 || along > gate.hinge - gate.x) break;
    const near = VIEW.far / (VIEW.far + along * sin), wide = Math.max(1 / FINE, along - before);
    before = along;
    ink.drawImage(art, garden * 2 * CELL.w + gate.hinge - gate.x - along - wide / 2, 0, wide, CELL.h, i, (VIEW.eye + (gate.y - VIEW.eye) * near - gate.y) * FINE, 1, CELL.h * near * FINE);
  }
  ink.globalCompositeOperation = 'source-atop';
  // It turns out of the light of the lane.
  for (const tone of [`rgba(8, 11, 16, ${.34 * open})`, shade]) if (tone) { ink.fillStyle = tone; ink.fillRect(0, 0, scrap.width, scrap.height); }
  ctx.save();
  ctx.globalAlpha *= shown;
  cell(ctx, scrap, garden, 0, FINE);
  ctx.restore();
}
