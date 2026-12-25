import './haul-board.css';
import type { Rng } from '../core/rng';
import { Haul, HAUL_FUMBLE, slackFor, SNAG_WIDTH, type HaulShape, type Snag } from '../core/haul';
import type { HaulLoad } from '../core/scavenge';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import type { SearchDesk } from './search-desk';
import { prop, type PropName } from './search-props';

const VIEW = { width: 480, height: 168 } as const;
/** Strain at which the line is heard to complain, once a pull, and is seen to shake. */
const CREAK = 0.78;
const CREAK_SOUND: Readonly<Record<HaulLoad, Sfx>> = { wire: 'spring_snap', string: 'yank', parcel: 'yank', crate: 'chain' };
const SNAP_SOUND: Readonly<Record<HaulLoad, Sfx>> = { wire: 'chain_snap', string: 'fling', parcel: 'fling', crate: 'chain_snap' };

/** What a scene is told each frame. `drawn` follows the rules' position smoothly when a snag slips back. */
interface HaulView {
  readonly drawn: number;
  readonly strain: number;
  readonly passed: number;
  readonly snapped: boolean;
  /** Pixels a line about to give shakes by, up or down. */
  readonly shiver: number;
}
interface HaulScene {
  readonly root: SVGElement;
  draw(view: HaulView): void;
}
interface Point {
  readonly x: number;
  readonly y: number;
}

const move = ({ x, y }: Point): string => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
const painted = (name: PropName, x: number, y: number, width: number, height: number): SVGElement =>
  svg('image', { href: prop(name), x, y, width, height, preserveAspectRatio: 'none' });
/** The floor of the place, darker towards the edges so that what is played with stands out. */
const floor = (ground: PropName): readonly SVGElement[] => [
  svg('image', { href: prop(ground), width: VIEW.width, height: VIEW.height, preserveAspectRatio: 'xMidYMid slice' }),
  svg('rect', { class: 'haul-dusk', width: VIEW.width, height: VIEW.height }),
];
const shade = (rx: number, ry: number): SVGElement => svg('ellipse', { class: 'haul-shade', rx, ry });

/** Ink, colour, then the lay of the strands: the same three strokes the paintings draw a rope with. */
function cord(): { readonly root: SVGElement; along(d: string): void } {
  const strokes = ['ink', 'body', 'lay'].map(layer => svg('path', { class: `haul-${layer}` }));
  return { root: svg('g', { class: 'haul-line' }, strokes), along: d => { for (const stroke of strokes) setSvg(stroke, { d }); } };
}

/** A line between two points that hangs when slack and straightens as it strains; broken, both ends drop. */
function linePath(from: Point, to: Point, { strain, snapped, shiver }: HaulView, hang: number): string {
  const middle = (from.x + to.x) / 2;
  if (snapped) {
    return `M${from.x} ${from.y}q${(middle - from.x) * 0.45} 4 ${(middle - from.x) * 0.5} ${hang * 1.7}` +
      `M${to.x} ${to.y}q${(middle - to.x) * 0.4} 6 ${(middle - to.x) * 0.45} ${hang * 1.4}`;
  }
  return `M${from.x} ${from.y}Q${middle} ${(from.y + to.y) / 2 + hang * 2 * (1 - strain) + shiver * 2} ${to.x} ${to.y}`;
}

/**
 * Hugo's hand on the line, from the left. It draws back as the line comes and reaches forward again for the next
 * length, `lengths` times over the whole haul.
 */
function hand(near: number, far: number, y: number, lengths: number): { readonly root: SVGElement; at(view: HaulView): Point } {
  // The fist closes 160 by 17 into a picture 188 wide.
  const root = svg('g', {}, [painted('hand', -160, -17, 188, 108)]);
  return {
    root,
    at(view) {
      const beat = view.drawn * lengths % 1;
      const back = beat < 0.8 ? beat / 0.8 : (1 - beat) / 0.2;
      const point = { x: far - (far - near) * back - view.strain * 3, y: y + view.shiver * 0.6 + (beat > 0.8 ? -4 * Math.sin((beat - 0.8) / 0.2 * Math.PI) : 0) };
      setSvg(root, { transform: move(point) });
      return point;
    },
  };
}

/** Kinks in wire are loops, a knot in string is a ball with its two ends out. The bigger the bite, the bigger the drawing. */
function snagMark(load: 'wire' | 'string', { bite }: Snag): SVGElement {
  const r = 4 + bite * 12;
  const paths = load === 'wire'
    ? [`M${-r * 1.5} 0C${-r} ${-r * 1.5} ${r * 1.5} ${-r} ${r * 0.4} ${r * 0.5}S${-r * 1.4} ${r * 0.2} ${-r * 0.2} ${-r * 0.5}S${r * 1.2} ${r * 0.9} ${r * 1.5} 0`]
    : [`M${-r * 0.3} ${r * 0.4}q${-r * 0.6} ${r * 0.4} ${-r * 0.4} ${r}M${r * 0.2} ${-r * 0.5}q${r * 0.6} ${-r * 0.2} ${r * 0.5} ${-r * 0.9}`,
      `M${-r * 0.7} ${-r * 0.2}Q0 ${-r * 1.1} ${r * 0.6} ${-r * 0.2}T${-r * 0.4} ${r * 0.5}T${r * 0.7} ${r * 0.25}M${-r * 0.6} ${r * 0.2}Q0 ${-r * 0.5} ${r * 0.5} ${r * 0.5}`];
  return svg('g', { class: 'haul-snag' }, [
    ...(load === 'string' ? [svg('ellipse', { class: 'haul-ball', rx: r * 0.85, ry: r * 0.7 })] : []),
    ...['ink', 'body'].flatMap(layer => paths.map(d => svg('path', { class: `haul-${layer}`, d }))),
  ]);
}

/** Line off a roll: the snags ride on it to a staple too small for them, and what came through is coiled below. */
function reelScene(haul: Haul, load: 'wire' | 'string', ground: PropName): HaulScene {
  const STAPLE = { x: 196, y: 82 };
  const ROLL = load === 'wire' ? { x: 338, y: 88 } : { x: 352, y: 92 };
  /** Pixels the whole haul would cover: about two snags are in sight at a time. */
  const SPAN = 400;
  const LENGTHS = 8;
  const line = cord(), tail = cord();
  const fist = hand(72, 132, 88, LENGTHS);
  const marks = haul.snags.map(snag => snagMark(load, snag));
  const coil = svg('g', { class: 'haul-line' }, [0, 1, 2, 3, 4].map(i => svg('g', {}, ['ink', 'body', 'lay'].map(layer =>
    svg('ellipse', { class: `haul-${layer}`, cx: 206 + (i % 2) * 3, cy: 150 - i * 4.5, rx: 34 - i * 2, ry: 9 })))));
  const roll = load === 'wire' ? painted('rolls', 326, 32, 178, 108) : painted('spools', 336, 34, 156, 105);
  return {
    root: svg('g', {}, [
      ...floor(ground), svg('g', { transform: 'translate(414 136)' }, [shade(82, 12)]), svg('g', { transform: 'translate(206 153)' }, [shade(40, 9)]), coil,
      // The leg of the staple behind the line, then the line, then the leg in front.
      svg('path', { class: 'haul-iron', d: `M${STAPLE.x + 5} 134V${STAPLE.y - 6}` }),
      line.root, roll, ...marks,
      svg('path', { class: 'haul-iron', d: `M${STAPLE.x + 5} ${STAPLE.y - 6}q-1 -11 -6 -10t-6 12V138` }),
      tail.root, fist.root,
    ]),
    draw(view) {
      const grip = fist.at(view);
      const hang = 16;
      const beyond = linePath(STAPLE, ROLL, view, hang);
      line.along(view.snapped ? beyond : `M${grip.x} ${grip.y}L${STAPLE.x} ${STAPLE.y}${beyond.slice(beyond.indexOf('Q'))}`);
      tail.along(`M${grip.x - 18} ${grip.y + 3}C${grip.x - 30} ${grip.y + 40} ${grip.x + 34} ${grip.y + 74} 178 ${152 - view.drawn * 8}`);
      setSvg(roll, { transform: `translate(${(-view.strain * 3).toFixed(1)} ${(view.shiver * 0.5).toFixed(1)})` });
      coil.childNodes.forEach((ring, i) => setSvg(ring as SVGElement, { opacity: Math.max(0, Math.min(1, view.drawn * 5.5 - i)) }));
      marks.forEach((mark, i) => {
        const x = STAPLE.x + (haul.snags[i]!.at + SNAG_WIDTH / 2 - view.drawn) * SPAN;
        const t = (x - STAPLE.x) / (ROLL.x - STAPLE.x);
        // Past the staple it goes on to the hand, which closes over it.
        const visible = !view.snapped && x > grip.x + 14 && t < 0.98;
        const y = t > 0 ? STAPLE.y + (ROLL.y - STAPLE.y) * t + hang * 4 * (1 - view.strain) * t * (1 - t) : STAPLE.y + (grip.y - STAPLE.y) * (x - STAPLE.x) / (grip.x - STAPLE.x);
        // Not merely hidden: what is still on the roll would widen the drawing past the sheet.
        setSvg(mark, { display: visible ? 'inline' : 'none', transform: move({ x, y }) });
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
  readonly over: SVGElement;
  /** How far what stands over the load has come down. */
  readonly drop: (view: HaulView) => number;
}
const GROUND = 148;

function parcelLoad(ground: PropName): GroundLoad {
  const block = (x: number): SVGElement => svg('g', { class: 'haul-stone', transform: `translate(${x} 0)` }, [
    svg('path', { d: 'M-2 92L30 88L38 92V141L30 147H-1z' }), svg('path', { class: 'haul-stone-face', d: 'M0 95L29 92V143H1z' }),
    svg('path', { class: 'haul-stone-crack', d: 'M5 108l9 5l-3 9M20 98l4 8M9 134l11-4' }),
  ]);
  return {
    line: 104, start: 372, span: 262, box: { w: 60, h: 50 },
    behind: [...floor(ground), svg('g', { transform: 'translate(402 142)' }, [shade(88, 14)]), svg('rect', { class: 'haul-gap', x: 352, y: 86, width: 100, height: 54 })],
    pieces: [painted('parcel', 0, 0, 60, 50)],
    over: svg('g', {}, [block(330), block(444), painted('butt', 336, -108, 132, 209)]),
    drop: ({ strain, passed, snapped }) => snapped ? 5 : passed + strain * 1.5,
  };
}

/** Played in the painting the car comes down in (render/lift-ending.ts): the same posts, the same car, the same crates. */
function wreckLoad(): GroundLoad {
  return {
    line: 118, start: 252, span: 146, box: { w: 84, h: 45 },
    behind: [painted('wreck-room', 0, -22.5, 480, 190.5)],
    // Two crates, tied one behind the other.
    pieces: [painted('crate', 58, -13, 84, 45), svg('path', { class: 'haul-tie', d: 'M80 14L64 12' }), painted('crate', 0, 0, 84, 45)],
    over: painted('wreck-car', 101, -22, 301, 100),
    // A finger with every snag already through, and a little more while the ratchet strains.
    drop: ({ strain, passed, snapped }) => snapped ? 46 : passed * 5 + strain * 4,
  };
}

/** A load drawn out over the ground: the snags are in its way, and what stands over it leans down as the line strains. */
function groundScene(haul: Haul, load: GroundLoad): HaulScene {
  const line = cord();
  const fist = hand(34, 78, load.line, 6);
  const box = svg('g', {}, load.pieces);
  const under = svg('g', {}, [shade(load.box.w * 0.6, 7)]);
  const ridges = haul.snags.map(({ at, bite }) => {
    const x = load.start - (at + SNAG_WIDTH / 2) * load.span, h = 4 + bite * 11, w = 7 + bite * 7;
    return svg('g', { class: 'haul-stone' }, [
      svg('path', { d: `M${x - w} ${GROUND + 3}Q${x - w} ${GROUND - h * 0.8} ${x - w * 0.3} ${GROUND - h}T${x + w} ${GROUND + 3}Q${x} ${GROUND + 7} ${x - w} ${GROUND + 3}z` }),
      svg('path', { class: 'haul-stone-face', d: `M${x - w * 0.62} ${GROUND - h * 0.35}Q${x - w * 0.5} ${GROUND - h * 0.75} ${x} ${GROUND - h * 0.72}` }),
    ]);
  });
  const over = svg('g', {}, [load.over]);
  return {
    root: svg('g', {}, [...load.behind, under, ...ridges, box, over, line.root, fist.root]),
    draw(view) {
      const snag = haul.snags[view.passed];
      const inside = snag ? Math.max(0, Math.min(1, (view.drawn - snag.at) / SNAG_WIDTH)) : 0;
      const climb = snag ? Math.sin(inside * Math.PI / 2) * (3 + snag.bite * 10) * (1 - inside * 0.35) : 0;
      const x = load.start - view.drawn * load.span, y = GROUND - load.box.h - climb;
      setSvg(box, { transform: `${move({ x, y })} rotate(${(climb * 0.5).toFixed(1)} ${load.box.w} ${load.box.h})` });
      setSvg(under, { transform: move({ x: x + load.box.w * 0.55, y: GROUND - 1 }) });
      line.along(linePath(fist.at(view), { x: x + 4, y: y + load.box.h * 0.5 }, view, 15));
      setSvg(over, { transform: move({ x: 0, y: load.drop(view) + view.shiver * 0.4 }) });
    },
  };
}

function sceneFor(haul: Haul, load: HaulLoad, ground: PropName): HaulScene {
  switch (load) {
    case 'wire': case 'string': return reelScene(haul, load, ground);
    case 'parcel': return groundScene(haul, parcelLoad(ground));
    case 'crate': return groundScene(haul, wreckLoad());
  }
}

/** The haul: hold to draw it in, let go to slacken, and take each snag through in one pull. */
export function haulBoard(desk: SearchDesk, load: HaulLoad, haulShape: HaulShape, rng: Rng): void {
  const s = S().scavenge.pull;
  const haul = new Haul(rng, haulShape);
  desk.hint(s.hint, fmt(s.allowance, { free: haul.free, duration: durationLabel(HAUL_FUMBLE.minutesPerPull / 60) }));
  if (desk.resume?.kind === 'haul') haul.resume(desk.resume.position, desk.resume.pulls);
  let lost = desk.lostBefore;
  let creaked = false;

  const scene = sceneFor(haul, load, desk.floor);
  const picture = svg('svg', { class: `haul-scene haul-load-${load}`, viewBox: `0 0 ${VIEW.width} ${VIEW.height}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' }, [scene.root]);
  const strain = el('i', { class: 'haul-strain' });
  const limit = el('i', { class: 'haul-limit' });
  const gauge = el('div', { class: 'haul-gauge' }, [el('span', { text: s.gauge[load] }), el('div', { class: 'haul-track' }, [limit, strain])]);
  gauge.setAttribute('role', 'meter');
  gauge.setAttribute('aria-label', s.gauge[load]);
  gauge.setAttribute('aria-valuemin', '0');
  gauge.setAttribute('aria-valuemax', '100');
  const hold = el('button', { class: 'salvage-piece haul-hold', text: s.hold });
  const bench = el('div', { class: 'haul-bench' }, [gauge, hold]);
  bench.prepend(picture);

  const save = (): void => desk.progress({ kind: 'haul', position: haul.position, pulls: haul.pulls });
  const count = (): void => {
    const pulls = lost > 0 ? fmt(s.fumbled, { n: haul.pulls, duration: durationLabel(lost / 60) }) : fmt(s.pulls, { n: haul.pulls, free: haul.free });
    desk.status(`${pulls} · ${fmt(s.passed, { n: haul.passed, total: haul.snags.length })}`, lost > 0);
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let drawn = haul.position;
  let time = 0;
  const draw = (snapped = false): void => {
    const tight = haul.pulling && !still ? Math.max(0, haul.strain - CREAK) / (1 - CREAK) : 0;
    scene.draw({ drawn, strain: haul.strain, passed: haul.passed, snapped, shiver: tight * 1.8 * Math.sin(time * 70) });
    picture.classList.toggle('tight', haul.strain >= CREAK);
    const tension = Math.round(haul.strain * 100);
    strain.style.width = `${(haul.strain * 100).toFixed(1)}%`;
    gauge.classList.toggle('tight', haul.strain >= CREAK);
    // A reader is told in steps it can follow.
    gauge.setAttribute('aria-valuenow', String(Math.round(tension / 10) * 10));
    const next = haul.next;
    limit.hidden = !next;
    if (next) limit.style.left = `${(slackFor(next) * 100).toFixed(1)}%`;
    limit.classList.toggle('biting', haul.biting !== null);
  };

  const grip = (): void => {
    if (haul.pulling || !desk.gesture()) return;
    const minutes = haul.grip();
    if (minutes > 0) lost += desk.fumble(minutes);
    creaked = false;
    hold.classList.add('pulling');
    hold.setAttribute('aria-pressed', 'true');
    audio.play('rope_take', 0.4);
    save();
    count();
  };
  const release = (): void => {
    if (!haul.pulling) return;
    const slips = haul.biting !== null;
    haul.release();
    hold.classList.remove('pulling');
    hold.setAttribute('aria-pressed', 'false');
    if (slips) audio.play('yank', 0.3, 0.8);
    save();
  };
  hold.setAttribute('aria-pressed', 'false');
  // The line is held where it is seen as well as by its button.
  for (const handle of [hold, picture] as readonly (HTMLElement | SVGElement)[]) {
    handle.addEventListener('pointerdown', event => {
      if ((event as PointerEvent).button !== 0) return;
      handle.setPointerCapture((event as PointerEvent).pointerId);
      grip();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, release);
    handle.addEventListener('contextmenu', event => event.preventDefault());
  }
  // Pressing the picture must neither take the focus from the button, which would let go, nor drag a painting away.
  picture.addEventListener('mousedown', event => event.preventDefault());
  hold.addEventListener('blur', release);
  hold.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) grip();
  });
  hold.addEventListener('keyup', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    release();
  });
  // A press that comes without a pointer or a key is a screen reader's: it cannot be held, so it takes hold, then lets go.
  hold.addEventListener('click', event => {
    if (event.detail === 0) (haul.pulling ? release : grip)();
  });
  desk.onPause(release);

  desk.everyFrame(dt => {
    const events = haul.update(dt);
    time += dt;
    drawn += (haul.position - drawn) * (1 - Math.exp(-dt * 22));
    if (haul.pulling && !creaked && haul.strain >= CREAK) {
      creaked = true;
      audio.play(CREAK_SOUND[load], 0.2);
    }
    if (events.includes('through')) {
      audio.play('bolt_seat', 0.42, 1.1);
      count();
    }
    if (!haul.pulling) hold.classList.remove('pulling');
    if (events.includes('snapped')) {
      draw(true);
      audio.play(SNAP_SOUND[load], 0.7);
      return desk.miss(s.snapped[load], bench);
    }
    draw();
    if (events.includes('home')) return desk.succeed();
    if (events.includes('through')) save();
  });
  draw();
  count();
  desk.board.append(bench);
}
