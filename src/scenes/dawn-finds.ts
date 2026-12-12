// Where what the night left lies in the dawn painting (core/pictures.ts `morningPicture`), and how the marks of
// several things share the picture without one covering another. A mark is the spot itself, with nothing written
// on the picture (dawn-finds.css); only under the picture of a phone held upright is it a line with its name. Nothing here touches the page: scenes/morning.ts
// measures the marks, asks where each goes, and moves them.

export interface Point { readonly x: number; readonly y: number }
export interface Box extends Point { readonly w: number; readonly h: number }

/** The side of its place a mark stands on when it cannot stand on it. */
export type Side = 'left' | 'right';

export type DawnPlace = 'mailbox' | 'gate' | 'lane' | 'post' | 'pole' | 'hedge' | 'grass' | 'house' | 'door' | 'shed' | 'path';

/**
 * Each place as a fraction of the painting, and the side its name reads best on.
 *
 * The front door, the shed and the path the pack left by are painted on the right of the picture, where the report
 * stands: their marks keep the height of the place and are pulled back to the corner of the house, the last of it
 * still in view (`layMarks` keeps every mark clear of the report).
 */
export const DAWN_PLACES: Readonly<Record<DawnPlace, Point & { readonly side: Side }>> = {
  /** The leaf of the gate still standing: the box hangs there. */
  mailbox: { x: .146, y: .594, side: 'right' },
  /** The post the other leaf hung from, where somebody left by. */
  gate: { x: .322, y: .612, side: 'right' },
  /** The mud of the lane, among the prints. */
  lane: { x: .2, y: .8, side: 'left' },
  /** The foot of the post that carries the camera. */
  post: { x: .073, y: .514, side: 'right' },
  /** Halfway up the same post. */
  pole: { x: .078, y: .335, side: 'right' },
  /** The overgrown fence under the trees, between the wagon and the house. */
  hedge: { x: .466, y: .17, side: 'right' },
  /** The lawn between the beds and the barrier. */
  grass: { x: .36, y: .52, side: 'right' },
  /** The wall of the house: what was found indoors. */
  house: { x: .6, y: .23, side: 'left' },
  door: { x: .6, y: .42, side: 'left' },
  path: { x: .6, y: .47, side: 'left' },
  shed: { x: .6, y: .5, side: 'left' },
};

/** From the edge of a mark to the middle of its pin. */
export const PIN = 14;
/** How far a mark is moved sideways at a time when its own column is full. */
const SHIFT = 24;

/** Where the dawn holds the painting when it is larger than the stage: by its left edge, halfway up. */
export const DAWN_FOCUS: Point = { x: .1, y: .5 };

/**
 * The painting as the dawn frames it on a stage: covering it, pushed in by `zoom`. `ratio` is the painting's width
 * over its height.
 */
export function dawnFrame(stage: { readonly w: number; readonly h: number }, zoom: number, ratio = 3 / 2): Box {
  const w = Math.max(stage.w, stage.h * ratio) * zoom, h = w / ratio;
  return { x: (stage.w - w) * DAWN_FOCUS.x, y: (stage.h - h) * DAWN_FOCUS.y, w, h };
}

/** Where a fraction of the painting lands on the stage. */
export const onStage = (frame: Box, at: Point): Point => ({ x: frame.x + at.x * frame.w, y: frame.y + at.y * frame.h });

export interface Mark {
  /** Its place, on the stage. */
  readonly at: Point;
  /** Its whole size, pin and name. */
  readonly w: number;
  readonly h: number;
  readonly side: Side;
  /** From the edge of the mark to its place: a pin's lead by default; half its width for a mark that is the spot itself. */
  readonly lead?: number;
}

/** The box a mark ends up in, and the side of its pin its name is written on. */
export interface Laid extends Box { readonly side: Side }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function covers(a: Box, b: Box, gap: number): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

/**
 * The first free spot for a mark, nearest its place: at its own height, else down the picture under the marks
 * already there, else up above them; then the same with its name on the other side of its pin; and, in a picture
 * so full that both columns are taken, as little to one side as will do.
 */
function spotFor(mark: Mark, area: Box, gap: number, taken: readonly Laid[]): Laid {
  const top = area.y, bottom = Math.max(top, area.y + area.h - mark.h);
  const own = clamp(mark.at.y - mark.h / 2, top, bottom);
  // Every height worth trying: its own, and right under or right over each mark laid before it.
  const beside = taken.flatMap(box => [box.y + box.h + gap, box.y - gap - mark.h]).filter(y => y >= top && y <= bottom);
  const rows = [own, ...beside.filter(y => y > own).sort((a, b) => a - b), ...beside.filter(y => y < own).sort((a, b) => b - a)];
  const reach = Math.max(0, area.w - mark.w);
  const lead = mark.lead ?? PIN;
  const column = (side: Side) => clamp(side === 'right' ? mark.at.x - lead : mark.at.x + lead - mark.w, area.x, area.x + reach);
  const free = (spot: Laid) => !taken.some(box => covers(box, spot, gap));
  const other: Side = mark.side === 'right' ? 'left' : 'right';
  for (const side of [mark.side, other]) for (const y of rows) {
    const spot = { x: column(side), y, w: mark.w, h: mark.h, side };
    if (free(spot)) return spot;
  }
  const home = column(mark.side);
  for (let k = 1; k * SHIFT <= reach; k++) for (const way of [-1, 1]) for (const y of rows) {
    const spot = { x: home + way * k * SHIFT, y, w: mark.w, h: mark.h, side: mark.side };
    if (spot.x >= area.x && spot.x <= area.x + reach && free(spot)) return spot;
  }
  // No room at all: it keeps its place, over another, rather than leave the picture.
  return { x: home, y: own, w: mark.w, h: mark.h, side: mark.side };
}

/**
 * Lays the marks inside `area` (the part of the stage nothing else stands on), each as near its place as the
 * others allow and none within `gap` of another. Marks that share a place run down the picture from it in the
 * order given, or up when the foot of the area is in the way.
 */
export function layMarks(marks: readonly Mark[], area: Box, gap = 4): Laid[] {
  const laid = new Array<Laid>(marks.length);
  const order = marks.map((_, i) => i).sort((a, b) => marks[a]!.at.y - marks[b]!.at.y || a - b);
  const taken: Laid[] = [];
  for (const i of order) {
    const spot = spotFor(marks[i]!, area, gap, taken);
    taken.push(spot);
    laid[i] = spot;
  }
  return laid;
}
