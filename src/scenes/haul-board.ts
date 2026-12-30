import { calmMotion } from '../engine/motion';
import './haul-board.css';
import type { Rng } from '../core/rng';
import { Haul, HAUL_FUMBLE, SNAG_WIDTH, type HaulEvent, type HaulShape, type Snag, type Stroke } from '../core/haul';
import type { HaulLoad } from '../core/scavenge';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { WEIGHT_SECONDS, weightDrops } from './catch-falls';
import { holdable, showHeld } from './hold';
import { move, painted, setting, shade, view, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';

/** Strain at which the line starts to shake. The sound warns of a dangerous pull. */
const CREAK = 0.78;
const CREAK_SOUND: Readonly<Record<HaulLoad, Sfx>> = { wire: 'spring_snap', reel: 'spring_snap', string: 'yank', copper: 'rail_creak', parcel: 'yank', crate: 'chain' };
const SNAP_SOUND: Readonly<Record<HaulLoad, Sfx>> = { wire: 'chain_snap', reel: 'chain_snap', string: 'fling', copper: 'chain_snap', parcel: 'fling', crate: 'chain_snap' };

/**
 * What a scene is told each frame. `drawn` follows the rules' position smoothly when a snag slips back, and goes on past
 * 1 once the haul is home, until the last of it has left the picture.
 */
interface HaulView {
  readonly drawn: number;
  readonly strain: number;
  readonly passed: number;
  /** Null while the line holds. Then how far its two ends have fallen, from 0 to 1 and a little past it as they swing. */
  readonly fallen: number | null;
  /** How far what the line was holding up has come down since it gave way, from 0 to 1. */
  readonly down: number;
  /** Pixels a line about to give shakes by, up or down. */
  readonly shiver: number;
}
interface HaulScene {
  readonly root: SVGElement;
  /** How far past home `drawn` has to go for nothing to be left of the haul in the picture. */
  readonly leaves: number;
  draw(view: HaulView): void;
}
/** Ink, colour, then the lay of the strands: the same three strokes the paintings draw a rope with. */
function cord(): { readonly root: SVGElement; along(d: string, drawn?: number): void } {
  const strokes = ['ink', 'body', 'lay'].map(layer => svg('path', { class: `haul-${layer}` }));
  return {
    root: svg('g', { class: 'haul-line' }, strokes),
    /** `drawn` is how much of it has gone by its first end, in pixels: its strands are seen travelling that way. */
    along: (d, drawn = 0) => {
      for (const stroke of strokes) setSvg(stroke, { d });
      setSvg(strokes[2]!, { 'stroke-dashoffset': drawn.toFixed(1) });
    },
  };
}

/** A length of line between two points: it hangs when slack, and straightens as it strains. */
interface Run {
  readonly from: Point;
  readonly to: Point;
  /** How far below straight its middle is. */
  readonly drop: number;
}
const run = (from: Point, to: Point, { strain, shiver }: HaulView, hang: number): Run => ({ from, to, drop: hang * (1 - strain) + shiver });
/** The curve itself, to go on from wherever a path has got to. */
const along = ({ from, to, drop }: Run): string => `Q${(from.x + to.x) / 2} ${((from.y + to.y) / 2 + 2 * drop).toFixed(2)} ${to.x} ${to.y}`;
const heightAt = ({ from, to, drop }: Run, x: number): number => {
  // Its end has come all the way: there is no line left to be on.
  if (to.x === from.x) return from.y;
  const t = (x - from.x) / (to.x - from.x);
  return from.y + (to.y - from.y) * t + 4 * drop * t * (1 - t);
};
/** One short pull above the loose end. The parcel's line and chalk are
 * mirrored together. Near home there may be too little rope to mark. */
function pullMark() {
  const mark = svg('path', { class: 'haul-rub', d: 'M-12 -7L-21 -1L-14 6M-17 1L-9 1M-19 -1Q-8 -2 6 0M11 0L17 0M22 -1L23 -1' });
  return {
    mark,
    place: (line: Run, centre: number) => {
      const x = Math.min(centre, line.to.x / 2);
      setSvg(mark, { visibility: x < 24 ? 'hidden' : 'visible', transform: move({ x, y: heightAt(line, x) - 14 }) });
    },
  };
}
/** Where a loose end has got to on its way from one point to another, dipping by so much as it flies. */
const flung = (from: Point, to: Point, share: number, dip: number): Point =>
  ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share + dip * Math.sin(Math.PI * share) });
/** Broken, both ends fall. */
function broken({ from, to }: Run, hang: number): string {
  const half = (to.x - from.x) / 2;
  return `M${from.x} ${from.y}q${half * 0.45} 4 ${half * 0.5} ${hang * 1.7}M${to.x} ${to.y}q${-half * 0.4} 6 ${-half * 0.45} ${hang * 1.4}`;
}

/** Whoever pulls stands to the left, out of the picture. */
const PULLED_TO = -12;

/** Kinks in wire are loops, a knot in string is a ball with its two ends out, and copper tube has kept its bends. */
const KINK = (r: number): readonly string[] =>
  [`M${-r * 1.5} 0C${-r} ${-r * 1.5} ${r * 1.5} ${-r} ${r * 0.4} ${r * 0.5}S${-r * 1.4} ${r * 0.2} ${-r * 0.2} ${-r * 0.5}S${r * 1.2} ${r * 0.9} ${r * 1.5} 0`];
const SNAGS: Readonly<Record<ReelLoad, (r: number) => readonly string[]>> = {
  wire: KINK, reel: KINK,
  string: r => [
    `M${-r * 0.3} ${r * 0.4}q${-r * 0.6} ${r * 0.4} ${-r * 0.4} ${r}M${r * 0.2} ${-r * 0.5}q${r * 0.6} ${-r * 0.2} ${r * 0.5} ${-r * 0.9}`,
    `M${-r * 0.7} ${-r * 0.2}Q0 ${-r * 1.1} ${r * 0.6} ${-r * 0.2}T${-r * 0.4} ${r * 0.5}T${r * 0.7} ${r * 0.25}M${-r * 0.6} ${r * 0.2}Q0 ${-r * 0.5} ${r * 0.5} ${r * 0.5}`,
  ],
  copper: r => {
    const turn = r * 0.62;
    return [`M${-r * 1.5} 0Q${-r} ${-turn * 2} 0 ${-turn * 2}H${r * 0.4}a${turn} ${turn} 0 0 1 0 ${turn * 2}H${-r * 0.4}a${turn} ${turn} 0 0 0 0 ${turn * 2}H0Q${r} ${turn * 2} ${r * 1.5} 0`];
  },
};
/** The bigger the bite, the bigger the drawing. */
function snagMark(load: ReelLoad, { bite }: Snag): SVGElement {
  const r = 4 + bite * 12;
  const paths = SNAGS[load](r);
  return svg('g', { class: 'haul-snag' }, [
    ...(load === 'string' ? [svg('ellipse', { class: 'haul-ball', rx: r * 0.85, ry: r * 0.7 })] : []),
    ...['ink', 'body'].flatMap(layer => paths.map(d => svg('path', { class: `haul-${layer}`, d }))),
  ]);
}

/** Chalk directly above the eye or the front of the load. The arc fills in
 * the direction of travel. A cross means the hand needs to let go. */
function crossing(haul: Haul) {
  const arch = { d: 'M19 -18Q10 -38 -3 -36Q-15 -35 -21 -18', pathLength: 100 };
  const swept = svg('path', { class: 'haul-swept', ...arch });
  const root = svg('g', { class: 'haul-crossing' }, [
    svg('path', { class: 'haul-arch', ...arch }), swept,
    svg('path', { class: 'haul-tick', d: 'M22 -21l-6 4m-9 -21l-1 5m-17 -4l2 5m-9 16l-7 -5' }),
    svg('path', { class: 'haul-brush', d: 'M10 -21L-10 -21L-3 -28M-10 -21L-4 -15M-7 -23L6 -22' }),
    svg('path', { class: 'haul-stop', d: 'M-7 -28L8 -14M6 -30L-6 -13M-4 -27L7 -17' }),
  ]);
  return {
    root,
    place: (point: Point) => {
      const progress = haul.biting ? (haul.position - haul.biting.at) / SNAG_WIDTH : 0;
      setSvg(root, { transform: move(point) });
      setSvg(swept, { 'stroke-dashoffset': (100 * (1 - progress)).toFixed(1) });
    },
  };
}

/** Chalk on the sling or beside the handles. The red release cue always takes precedence. */
function strokeMark(haul: Haul) {
  const arrow = svg('path', { class: 'haul-stroke', d: 'M-9 -2L0 -12L9 -2M0 -10L-1 12M2 5L2 -7' });
  return {
    arrow,
    place: (x: number, y: number) => {
      setSvg(arrow, { display: haul.next && !haul.helped ? 'inline' : 'none',
        transform: `${move({ x, y })} scale(1 ${haul.stroke(haul.passed) === 'up' ? 1 : -1})` });
    },
  };
}

type ReelLoad = 'wire' | 'reel' | 'string' | 'copper';
interface Reel {
  /** Laid over the same thing in the painting of its place (search-rooms.ts), to lean after the line. */
  readonly art: () => SVGElement;
  /** Where the line leaves it: one point of a roll, or a whole coil seen unrolling, the end that goes first in front. */
  readonly from: readonly [Point, ...Point[]];
  /** Where the line comes into sight, with whatever is caught in it. */
  readonly mouth: number;
  /** How far it leans after the line, in pixels. */
  readonly gives: number;
  /** What the line is drawn through, too narrow for a snag: an eye screwed into an upright of the room, or a staple standing on `foot`. */
  readonly eye: Point & { readonly foot?: number };
  /** Where what came through piles up, if the picture shows anything for it to lie on. */
  readonly heap?: Point;
}
/** The tube behind the fridge: five runs back and forth, the way its side leans, joined by half turns. */
const COIL = [0, 1, 2, 3, 4].flatMap(row => {
  const left = { x: 348, y: 73 + row * 9.8 }, right = { x: 371, y: 80 + row * 9.8 };
  const [start, end, out] = row % 2 ? [right, left, -1] : [left, right, 1];
  const run = [0, 0.25, 0.5, 0.75, 1].map(t => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }));
  const turn = [0.25, 0.5, 0.75].map(t => ({ x: end.x + out * 4.9 * Math.sin(t * Math.PI), y: end.y + 4.9 * (1 - Math.cos(t * Math.PI)) }));
  return row < 4 ? [...run, ...turn] : run;
}) as [Point, ...Point[]];
const REELS: Readonly<Record<ReelLoad, Reel>> = {
  wire: { art: () => painted('rolls', 326, 22.7, 178, 108), from: [{ x: 338, y: 79 }], mouth: 335, gives: 3, eye: { x: 149, y: 76 }, heap: { x: 40, y: 152 } },
  reel: { art: () => painted('reel', 380, 38, 84, 105), from: [{ x: 391, y: 84 }], mouth: 388, gives: 2, eye: { x: 201, y: 84 } },
  string: { art: () => painted('spools', 336, 34, 156, 105), from: [{ x: 352, y: 92 }], mouth: 349, gives: 3, eye: { x: 122, y: 82, foot: 138 }, heap: { x: 40, y: 154 } },
  copper: { art: () => painted('fridge', 338, -40, 148, 201), from: COIL, mouth: 334, gives: 0, eye: { x: 187, y: 82 } },
};
/** What is left of a coil once this share of it has gone. */
function leftOf(coil: Reel['from'], share: number): Reel['from'] {
  const gone = (coil.length - 1) * Math.min(1, share), i = Math.floor(gone);
  const start = coil[i]!, next = coil[i + 1] ?? start;
  return [{ x: start.x + (next.x - start.x) * (gone - i), y: start.y + (next.y - start.y) * (gone - i) }, ...coil.slice(i + 1)];
}

/** The iron the line goes through, as what is seen behind the line and what is seen in front of it. */
function ironEye({ x, y, foot }: Reel['eye']): readonly [behind: SVGElement, front: SVGElement] {
  if (foot === undefined) return [
    svg('g', {}, [
      svg('circle', { class: 'haul-plate', cx: x + 5, cy: y, r: 6.5 }),
      svg('path', { class: 'haul-iron', d: `M${x} ${y - 10}a5.5 10 0 0 1 0 20` }),
    ]),
    svg('path', { class: 'haul-iron', d: `M${x} ${y - 10}a5.5 10 0 0 0 0 20` }),
  ];
  return [
    svg('g', {}, [
      svg('g', { transform: move({ x, y: foot }) }, [shade(14, 4)]),
      svg('path', { class: 'haul-iron', d: `M${x + 5} ${foot - 4}V${y - 6}` }),
    ]),
    svg('path', { class: 'haul-iron', d: `M${x + 5} ${y - 6}q-1 -11 -6 -10t-6 12V${foot}` }),
  ];
}

/** The shopkeeper left his pliers on the wire. As the jaws close, the handles lever
 *  the loop against the rusty eye. Each half pivots on the same beaten rivet. */
function pliers(haul: Haul, eye: Point) {
  const jaw = () => svg('g', { class: 'haul-jaw' }, [
    svg('path', { fill: '#776653', d: 'M-65 -12Q-25 -14 -7 -5L-2 -8L7 -7L12 1L25 1L24 6L14 8L7 6L0 8L-11 0Q-41 -8 -63 -5Z' }),
    svg('path', { fill: '#ae4926', d: 'M-62 -15Q-40 -16 -18 -11L-20 -2Q-39 -6 -61 -3L-67 -6L-66 -12Z' }),
    svg('path', { class: 'haul-score', d: 'M-63 -11L-47 -12L-33 -11M-25 -10L-22 -10M-12 -5L-6 -3M11 3L22 3' }),
    svg('path', { class: 'haul-rust', d: 'M-64 -7L-58 -7M-27 -6L-20 -5M10 6L15 7M19 5L22 4' }),
  ]);
  const upper = jaw(), lower = jaw(), mark = strokeMark(haul);
  const tool = svg('g', { class: 'haul-pliers' }, [
    lower, upper,
    svg('circle', { class: 'haul-rivet', r: 5.5 }),
    svg('path', { class: 'haul-score', d: 'M-4 -1L-2 -4L2 -4M-2 2L2 -1' }),
  ]);
  const eyeWear = svg('g', { transform: move(eye) }, [
    svg('path', { class: 'haul-rust', d: 'M-2 -10L-5 -7L-6 -1M-5 5L-3 9L1 10M6 -5L9 -4' }),
    svg('path', { class: 'haul-score', d: 'M-4 -8L-2 -10L1 -10M-6 2L-5 4M-3 8L0 9' }),
  ]);
  return {
    root: svg('g', {}, [eyeWear, tool, mark.arrow]),
    draw: (snapped: boolean) => {
      const tilt = haul.stroke(haul.passed) === 'up' ? 1 : -1;
      const bend = haul.helped ? tilt * 16 : 0;
      const gape = haul.helped ? 0 : 7;
      setSvg(tool, { transform: `translate(${eye.x - 31} ${eye.y + 2}) rotate(${bend} 24 0)` });
      setSvg(upper, { transform: `rotate(${gape})` });
      setSvg(lower, { transform: `scale(1 -1) rotate(${gape})` });
      mark.place(eye.x - 119, eye.y + 7);
      setSvg(tool, { display: snapped ? 'none' : 'inline' });
      return bend;
    },
  };
}

/** Line off a roll: the snags ride on it to an eye too small for them, and what came through is coiled below. */
function reelScene(haul: Haul, load: ReelLoad, behind: readonly SVGElement[]): HaulScene {
  const { art, from, mouth, gives, eye, heap: lies } = REELS[load];
  /** Pixels the whole haul would cover: two or three snags are in sight at a time. */
  const SPAN = 400;
  const HANG = 16;
  const line = cord(), tail = cord(), left = cord();
  const marks = haul.snags.map(snag => snagMark(load, snag));
  // What came through, at the feet of whoever pulls.
  const heap = svg('g', { class: 'haul-line' }, [0, 1, 2, 3, 4].map(i => svg('g', {}, ['ink', 'body', 'lay'].map(layer =>
    svg('ellipse', { class: `haul-${layer}`, cx: (i % 2) * 3, cy: -i * 4.5, rx: 38 - i * 2, ry: 9 })))));
  const [behindLine, beforeLine] = ironEye(eye);
  const grips = load === 'reel' ? pliers(haul, eye) : null;
  const guide = crossing(haul);
  const pull = pullMark();
  const roll = art();
  const last = from.at(-1)!, hand = { x: PULLED_TO, y: 90 };
  /** From the roll to the eye, then from there to whoever pulls. */
  const stretch = [Math.hypot(last.x - eye.x, last.y - eye.y), Math.hypot(eye.x - hand.x, eye.y - hand.y)] as const;
  return {
    leaves: (stretch[0] + stretch[1]) / SPAN,
    root: svg('g', {}, [
      ...behind, svg('g', lies ? { transform: move(lies) } : { display: 'none' }, [svg('g', { transform: 'translate(0 3)' }, [shade(46, 9)]), heap]),
      behindLine, ...(from.length > 1 ? [roll, left.root, line.root] : [line.root, roll]), ...marks, beforeLine,
      tail.root, ...(grips ? [grips.root] : []), guide.root, pull.mark,
    ]),
    draw(view) {
      const drawn = view.drawn * SPAN;
      const share = Math.min(1, view.drawn), loose = Math.max(0, drawn - SPAN);
      const coiled = leftOf(from, share), [reel] = coiled;
      left.along(`M${coiled.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`, drawn);
      const bend = grips?.draw(view.fallen !== null) ?? 0;
      guide.place(eye);
      // Off the roll, the end of the line runs to the eye, through it, and away.
      const rolled = Math.min(1, loose / stretch[0]), through = Math.min(1, Math.max(0, loose - stretch[0]) / stretch[1]);
      const held = { x: hand.x, y: hand.y - bend * 2 };
      const near = run(held, flung(eye, held, through, 22), view, HANG * 0.6 * (1 - through)), far = run(eye, flung(reel, eye, rolled, 26), view, HANG * (1 - rolled));
      pull.place(near, grips ? 40 : 72);
      line.along(view.fallen !== null ? broken(near, HANG * view.fallen) + broken(far, HANG * view.fallen)
        : `M${near.from.x} ${near.from.y}${along(near)}${through > 0 ? '' : along(far)}`, drawn);
      if (lies) tail.along(`M${PULLED_TO} 112C6 122 ${lies.x + 18} ${lies.y - 26 - share * 14} ${lies.x + 26} ${lies.y - 2 - share * 18}`, -drawn);
      setSvg(roll, { transform: `translate(${(-view.strain * gives).toFixed(1)} ${(view.shiver * gives / 6).toFixed(1)})` });
      heap.childNodes.forEach((ring, i) => setSvg(ring as SVGElement, { opacity: Math.max(0, Math.min(1, view.drawn * 5.5 - i)) }));
      marks.forEach((mark, i) => {
        const x = eye.x + (haul.snags[i]!.at + SNAG_WIDTH / 2 - view.drawn) * SPAN;
        // Not merely hidden: what is still on the roll would widen the drawing past the sheet.
        const visible = view.fallen === null && x > near.from.x && x < mouth;
        const straight = i < view.passed || (i === view.passed && haul.helped);
        const kink = grips ? ` scale(1 ${(haul.stroke(i) === 'up' ? 1 : -1) * (straight ? 0.28 : 1)})` : '';
        setSvg(mark, { display: visible ? 'inline' : 'none', transform: move({ x, y: heightAt(x > eye.x ? far : near, x) }) + kink });
        mark.classList.toggle('haul-next', i === view.passed);
      });
    },
  };
}

/** What differs between the two loads drawn out over the ground. */
interface GroundLoad {
  readonly line: number;
  readonly start: number;
  readonly span: number;
  readonly box: { readonly w: number; readonly h: number };
  readonly behind: readonly SVGElement[];
  readonly pieces: readonly SVGElement[];
  /** One crate can shift against its mate as the tie takes the load. */
  readonly shift?: (inside: number, climb: number) => void;
  readonly over: SVGElement;
  /** How far what stands over the load has come down. */
  readonly drop: (view: HaulView) => number;
  /** Drawn out to the right instead: everything above but `behind` and `over` is then measured from that side. */
  readonly rightwards?: true;
}
const GROUND = 148;
/** The strain goes, and the last of the haul leaves the picture (seconds). */
const HOME = { slackens: .22, leaves: .46 } as const;
const lowered = (view: HaulView, held: number, down: number): number => held + (down - held) * view.down;

function parcelLoad(behind: readonly SVGElement[]): GroundLoad {
  const block = (x: number): SVGElement => painted('haul-block', x - 2, 88, 40, 60);
  return {
    line: 104, start: 364, span: 318, box: { w: 60, h: 50 }, rightwards: true,
    behind: [...behind, svg('g', { transform: 'translate(90 142)' }, [shade(88, 14)]), svg('rect', { class: 'haul-gap', x: 36, y: 86, width: 100, height: 54 })],
    pieces: [painted('parcel', 0, 0, 60, 50)],
    over: svg('g', { class: 'haul-stone' }, [block(14), block(128), painted('butt', 20, -108, 132, 209)]),
    drop: view => lowered(view, view.passed + view.strain * 1.5, 5),
  };
}

/** Played in the painting the car comes down in (render/lift-ending.ts): the same posts, the same car, the same crates. */
function wreckLoad(haul: Haul): GroundLoad {
  const rear = painted('crate', 58, -13, 84, 45);
  const tie = svg('path', { class: 'haul-tie' });
  const mark = strokeMark(haul);
  const sling = svg('g', { class: 'haul-sling' }, [
    svg('path', { fill: '#8a4726', d: 'M20 5L28 5L26 42L19 42L21 23L19 21Z' }),
    svg('path', { class: 'haul-score', d: 'M22 6L22 13M21 32L21 40M26 9L25 14' }),
    svg('path', { class: 'haul-rivet', d: 'M18 18L29 17L29 26L18 27ZM21 21V24L26 23V20Z', 'fill-rule': 'evenodd' }),
    svg('path', { class: 'haul-score', d: 'M18 23V18L24 18M26 26L28 25' }),
  ]);
  return {
    line: 118, start: 252, span: 236, box: { w: 84, h: 45 },
    behind: [painted('wreck-room', 0, -22.5, 480, 190.5)],
    // Two crates, tied one behind the other.
    pieces: [rear, tie, painted('crate', 0, 0, 84, 45), sling, mark.arrow],
    shift: (inside, climb) => {
      // The leading crate pulls ahead. Halfway over the stone the tie snaps taut
      // and the second one catches up. Lifting the sling keeps them together.
      const gap = Math.min(inside, 1 - inside) * (haul.helped ? 5 : 28);
      setSvg(rear, { transform: `translate(${gap} ${climb - gap / 4}) rotate(${-gap * 0.6} 63 29)` });
      setSvg(tie, { d: `M70 18Q82 ${haul.helped ? 8 : 24 - gap} ${94 + gap} ${3 + climb}` });
      mark.place(24, 21);
    },
    over: painted('wreck-car', 101, -3, 301, 100),
    // A finger with every snag already through, and a little more while the ratchet strains.
    drop: view => lowered(view, view.passed * 5 + view.strain * 4, 46),
  };
}

/** A load drawn out over the ground: the snags are in its way, and what stands over it leans down as the line strains. */
function groundScene(haul: Haul, load: GroundLoad): HaulScene {
  const line = cord();
  const box = svg('g', {}, load.pieces);
  const under = svg('g', {}, [shade(load.box.w * 0.6, 7)]);
  const rocks = ['haul-rock-amber', 'haul-rock-grey', 'haul-rock-rust'] as const;
  const ridges = haul.snags.map(({ at, bite }, i) => {
    const x = load.start - (at + SNAG_WIDTH / 2) * load.span, h = 4 + bite * 11, w = 7 + bite * 7;
    return svg('g', { class: 'haul-stone' }, [
      painted(rocks[i % rocks.length]!, x - w, GROUND - h, w * 2, h + 4),
    ]);
  });
  // The rock disappears under the box, so show the effort where the line pulls on the box.
  const guide = crossing(haul);
  const pull = pullMark();
  const over = svg('g', {}, [load.over]);
  const outwards = (...drawn: readonly SVGElement[]): SVGElement => svg('g', load.rightwards ? { transform: 'matrix(-1 0 0 1 480 0)' } : {}, drawn);
  return {
    leaves: (load.start - load.span + load.box.w * 2) / load.span,
    root: svg('g', {}, [...load.behind, outwards(under, ...ridges, box), over, outwards(line.root, guide.root, pull.mark)]),
    draw(view) {
      const snag = haul.snags[view.passed];
      ridges.forEach((rock, index) => rock.classList.toggle('haul-next', index === view.passed));
      const inside = snag ? Math.max(0, Math.min(1, (view.drawn - snag.at) / SNAG_WIDTH)) : 0;
      const lifted = load.shift && haul.helped;
      const climb = (snag ? Math.sin(inside * Math.PI / 2) * (3 + snag.bite * 10) * (1 - inside * 0.35) : 0) + (lifted ? 5 : 0);
      load.shift?.(inside, climb);
      const x = load.start - view.drawn * load.span, y = GROUND - load.box.h - climb;
      setSvg(box, { transform: `${move({ x, y })} rotate(${(climb * 0.5).toFixed(1)} ${load.box.w} ${load.box.h})` });
      setSvg(under, { transform: move({ x: x + load.box.w * 0.55, y: GROUND - 1 }) });
      const pulled = run({ x: PULLED_TO, y: load.line - (lifted ? 31 : 0) }, { x: x + 4, y: y + load.box.h * 0.5 }, view, lifted ? 3 : 15);
      guide.place({ x: Math.max(26, pulled.to.x), y: pulled.to.y });
      pull.place(pulled, 104);
      line.along(view.fallen !== null ? broken(pulled, 15 * view.fallen) : `M${pulled.from.x} ${pulled.from.y}${along(pulled)}`, view.drawn * load.span);
      setSvg(over, { transform: move({ x: 0, y: load.drop(view) + view.shiver * 0.4 }) });
    },
  };
}

function sceneFor(haul: Haul, load: HaulLoad, { room, floor }: SearchDesk): HaulScene {
  switch (load) {
    case 'wire': case 'reel': case 'string': case 'copper': return reelScene(haul, load, setting(room, floor));
    case 'parcel': return groundScene(haul, parcelLoad(setting(room, floor)));
    case 'crate': return groundScene(haul, wreckLoad(haul));
  }
}

/** The haul: hold to draw it in, let go to slacken, and take each snag through in one pull. */
export function haulBoard(desk: SearchDesk, load: HaulLoad, haulShape: HaulShape, rng: Rng): void {
  const s = S().scavenge.pull;
  const tool = load === 'crate' ? 'sling' : load === 'reel' ? 'pliers' : undefined;
  const haul = new Haul(rng, haulShape, tool);
  const direction = load === 'parcel' ? 1 : -1;
  const arrow = direction === 1 ? '→' : '←';
  const manual = fmt(s.byHand, { arrow });
  const duration = durationLabel(HAUL_FUMBLE.minutesPerPull / 60);
  desk.hint(`${s.hint} ${s[tool ?? 'soften']} ${manual}`, fmt(s.allowance, { arrow, free: haul.free, duration }));
  if (desk.resume?.kind === 'haul') haul.resume(desk.resume.position, desk.resume.pulls);
  let lost = desk.lostBefore;
  let creaked = false;

  const scene = sceneFor(haul, load, desk);
  const picture = view(`haul-scene haul-load-${load}`, [scene.root]);
  const strain = el('i', { class: 'haul-strain' });
  const limit = el('i', { class: 'haul-limit' });
  const forecast = el('i', { class: 'haul-forecast' });
  const gauge = el('div', { class: 'scene-gauge haul-gauge' }, [el('span', { text: s.gauge[load] }), el('div', { class: 'scene-track' }, [limit, forecast, strain])]);
  gauge.setAttribute('role', 'meter');
  gauge.setAttribute('aria-label', s.gauge[load]);
  gauge.setAttribute('aria-valuemin', '0');
  gauge.setAttribute('aria-valuemax', '100');
  const hold = el('button', { class: 'salvage-piece', text: s.hold });
  hold.setAttribute('aria-keyshortcuts', `T ${!tool ? 'ArrowLeft' : tool === 'sling' ? 'ArrowUp' : 'ArrowUp ArrowDown'}`);
  hold.setAttribute('aria-description', `${s[tool ?? 'soften']} ${manual}`);
  hold.setAttribute('aria-live', 'polite');
  // Comparing the two forecasts costs nothing until an actual pull.
  const heave = el('button', { class: 'salvage-piece', text: s.heave, onClick: () => {
    audio.play('click');
    haul.setHeave(!haul.heaving);
    heave.setAttribute('aria-pressed', String(haul.heaving));
    draw();
  } });
  heave.setAttribute('aria-pressed', 'false');
  const bench = el('div', { class: 'scene-bench' }, [gauge, el('div', { class: 'scene-actions' }, [hold, heave])]);
  bench.prepend(picture);

  const save = (): void => desk.progress({ kind: 'haul', position: haul.position, pulls: haul.pulls });
  const count = (): void => {
    const pulls = lost > 0 ? fmt(s.fumbled, { n: haul.pulls, duration: durationLabel(lost / 60) }) : fmt(s.pulls, { n: haul.pulls, free: haul.free });
    desk.status(`${pulls} · ${fmt(s.passed, { n: haul.passed, total: haul.snags.length })}`, lost > 0);
  };
  const still = calmMotion();
  const whySnapped = (): string => haul.biting ? s.breakAtSnag : s.breakOnLine;
  const pullCost = fmt(s.pullCost, { duration }), heaveCost = fmt(s.heaveCost, { duration });
  const prompts = { up: fmt(s.slide, { arrow: '↑' }), down: fmt(s.slide, { arrow: '↓' }) };
  let hand: { pointer: number; x: number; y: number; picture: boolean; stopped: boolean } | null = null;
  let drawn = haul.position;
  let time = 0;
  /** Seconds since it came home. Nothing holds it back any more: the last of it is whipped out of the picture. */
  let home: number | null = null;
  /** Seconds since the line gave way. Its ends fall at once, then swing a little before they hang still. */
  let since: number | null = null;
  const fallen = (): number | null => since === null ? null : still ? 1 : 1 - Math.exp(-7 * since) * Math.cos(15 * since);
  const draw = (): void => {
    const snapped = since !== null;
    const pull = haul.strain * (home === null ? 1 : Math.max(0, 1 - home / HOME.slackens));
    const taut = home === null && haul.strain >= CREAK;
    const tight = haul.pulling && !haul.braced && !still ? Math.max(0, haul.strain - CREAK) / (1 - CREAK) : 0;
    scene.draw({ drawn, strain: pull, passed: haul.passed, fallen: fallen(), shiver: tight * 1.8 * Math.sin(time * 70),
      down: since === null ? 0 : still ? 1 : weightDrops(since) });
    picture.classList.toggle('tight', taut);
    const tension = Math.round(haul.strain * 10) * 10;
    strain.style.width = `${(pull * 100).toFixed(1)}%`;
    gauge.classList.toggle('tight', taut);
    // A reader is told in steps it can follow.
    gauge.setAttribute('aria-valuenow', String(tension));
    const entry = haul.entryStrain;
    limit.hidden = forecast.hidden = entry === null;
    if (entry !== null) {
      limit.style.left = `${(haul.limit * 100).toFixed(1)}%`;
      forecast.style.width = `${(Math.max(0, Math.min(1, entry)) * 100).toFixed(1)}%`;
      forecast.classList.toggle('tight', haul.tightEntry);
      forecast.classList.toggle('over', entry >= haul.limit);
      const readout = fmt(s.forecast, { tension, entry: Math.round(entry * 100), limit: Math.round(haul.limit * 100) });
      if (gauge.getAttribute('aria-valuetext') !== readout) gauge.setAttribute('aria-valuetext', readout);
    } else gauge.removeAttribute('aria-valuetext');
    limit.classList.toggle('biting', haul.biting !== null);
    const biting = haul.pulling && !!haul.biting;
    const ease = haul.pulling && haul.easeOff;
    bench.classList.toggle('haul-biting', biting);
    bench.classList.toggle('haul-release', ease);
    bench.classList.toggle('haul-braced', haul.braced);
    // Borrow the grip button during the pull to teach the
    // hand movement, keeping the hold button itself free for the release cue.
    if (tool) {
      const way = haul.next && !snapped ? haul.stroke(haul.passed) : '';
      if (bench.dataset.stroke !== way) {
        bench.dataset.stroke = way;
        hold.setAttribute('aria-description', way ? `${s[tool]} ${prompts[way]} ${manual}` : manual);
      }
      const showTool = way !== '' && haul.pulling && !ease;
      const caption = !showTool ? s.heave : haul.helped ? `✓ ${tool === 'sling' ? s.braced : s.straight}` : prompts[way];
      if (heave.textContent !== caption) heave.textContent = caption;
      bench.classList.toggle('haul-stroking', showTool);
      bench.classList.toggle('haul-helped', haul.helped);
    } else {
      const sliding = haul.pulling && haul.heaving && !biting && !!haul.next && !ease;
      const caption = sliding ? s.ease : s.heave;
      if (heave.textContent !== caption) heave.textContent = caption;
      bench.classList.toggle('haul-stroking', sliding);
    }
    const advance = !hand ? s.step : hand.stopped ? `${s.reset} ${direction === 1 ? '←' : '→'}` : `${s.draw} ${arrow}`;
    const pulling = ease ? s.release : haul.braced ? advance : biting ? s.keep : haul.heaving ? s.heaving : s.pulling;
    const price = haul.heaving ? heaveCost : pullCost;
    const waiting = home !== null ? s.hold : haul.needsRest ? s.rest : haul.pulls >= haul.free ? price : haul.heaving ? s.fast : s.hold;
    const label = snapped ? whySnapped() : haul.pulling ? pulling : waiting;
    if (hold.textContent !== label) hold.textContent = label;
    heave.disabled = haul.pulling || snapped;
  };

  const grip = (): void => {
    if (haul.pulling || !desk.gesture()) return;
    const minutes = haul.grip();
    if (minutes > 0) lost += desk.fumble(minutes);
    creaked = false;
    showHeld(hold, true);
    audio.play('rope_take', 0.4, haul.heaving ? 1.18 : 1);
    save();
    count();
  };
  const release = (): void => {
    hand = null;
    if (!haul.pulling) return;
    const slips = haul.biting !== null;
    haul.release();
    showHeld(hold, false);
    if (slips) audio.play('yank', 0.3, 0.8);
    save();
    draw();
  };
  showHeld(hold, false);
  holdable(hold, picture, { held: () => haul.pulling, take: grip, letGo: release });
  const stroke = (direction: Stroke | 'left'): void => {
    if (direction === 'left') {
      if (!haul.soften()) return;
      heave.setAttribute('aria-pressed', 'false');
    } else if (!haul.help(direction)) return;
    if (!haul.easeOff) creaked = false;
    audio.play(tool === 'pliers' ? 'bolt_seat' : 'rope_take', .4, .8);
    draw();
  };
  desk.onPause(release);

  const respond = (events: HaulEvent[]): void => {
    if (haul.pulling && !creaked && haul.easeOff) {
      creaked = true;
      audio.play(CREAK_SOUND[load], 0.2);
    }
    if (events.includes('through')) {
      audio.play('bolt_seat', 0.42, haul.heaving ? 0.94 : 1.1);
      count();
    }
    if (!haul.pulling) showHeld(hold, false);
    if (events.includes('snapped')) {
      since = 0;
      draw();
      audio.play(SNAP_SOUND[load], 0.7);
      const message = load === 'crate' ? s.snapped.crate[haul.biting ? 'snag' : 'pull'] : `${s.snapped[load]} ${whySnapped()}.`;
      return desk.miss(message, bench, { after: dt => {
        const before = since!;
        since = before + dt;
        // Half a car, on two crates.
        if (load === 'crate' && before < WEIGHT_SECONDS && since >= WEIGHT_SECONDS) audio.play('thud', 0.7);
        draw();
      } });
    }
    if (events.includes('home')) {
      home = 0;
      audio.play('rope_take', 0.5, 1.3);
    }
    draw();
    if (home !== null) desk.succeed();
    else if (events.includes('through')) save();
  };
  desk.everyFrame(dt => {
    time += dt;
    if (home !== null) {
      home += dt;
      drawn = 1 + scene.leaves * Math.min(1, home / HOME.leaves) ** 2;
      return draw();
    }
    const events = haul.update(dt);
    drawn += (haul.position - drawn) * (1 - Math.exp(-dt * 22));
    respond(events);
  });
  hold.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 't' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (event.repeat || hand) return;
      if (!haul.pulling) grip();
      if (haul.pulling) respond(haul.tug());
      return;
    }
    if (!haul.pulling) return;
    if (tool ? event.key !== 'ArrowUp' && event.key !== 'ArrowDown' : event.key !== 'ArrowLeft') return;
    event.preventDefault();
    if (!event.repeat) stroke(!tool ? 'left' : event.key === 'ArrowUp' ? 'up' : 'down');
  });
  // Only a deliberate pull along the painting switches to short strokes.
  // The button keeps the original timed gestures even if the thumb drifts.
  bench.addEventListener('pointerdown', event => {
    if (hand || !haul.pulling || !event.isPrimary || event.button !== 0) return;
    const inPicture = picture.hasPointerCapture(event.pointerId);
    if (!inPicture && !hold.hasPointerCapture(event.pointerId)) return;
    hand = { pointer: event.pointerId, x: event.clientX, y: event.clientY, picture: inPicture, stopped: false };
  });
  bench.addEventListener('pointermove', event => {
    if (!hand || hand.pointer !== event.pointerId || !haul.pulling) return;
    const dx = event.clientX - hand.x, dy = event.clientY - hand.y;
    if (tool && Math.abs(dy) >= 16 && Math.abs(dy) > Math.abs(dx)) {
      hand.y = event.clientY;
      hand.x = event.clientX;
      if (!haul.helped) stroke(dy < 0 ? 'up' : 'down');
      return;
    }
    // Keep the familiar left stroke for easing a strong grip.
    if (!tool && haul.heaving && !haul.braced && dx <= -24 && !haul.biting) {
      stroke('left');
      if (!hand.picture || direction === 1) return;
    }
    if (!hand.picture) return;
    const along = dx * direction;
    if (along < -6) {
      hand.x = event.clientX;
      hand.stopped = false;
      return;
    }
    if (hand.stopped) {
      // Remember the end of a long swipe. Even a small reversal from
      // there can take a fresh stroke without retracing the entire swipe.
      if (along > 0) hand.x = event.clientX;
      return;
    }
    if (along < (haul.braced ? 13 : 24) || along < Math.abs(dy)) return;
    const steps = Math.floor(along / 13);
    hand.x += steps * 13 * direction;
    hand.y = event.clientY;
    // Sample by distance even when the browser coalesces many movements.
    // A long swipe meets a physical stop as the snag clears or the warning
    // appears. Reaching back deliberately takes another stroke.
    const events: HaulEvent[] = [];
    for (let i = 0; i < steps && haul.pulling && !hand.stopped; i++) {
      events.push(...haul.tug());
      hand.stopped = events.includes('through') || haul.easeOff;
    }
    if (hand.stopped) hand.x = event.clientX;
    respond(events);
  });
  draw();
  count();
  desk.board.append(bench);
}
