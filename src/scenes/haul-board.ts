import './haul-board.css';
import type { Rng } from '../core/rng';
import { Haul, HAUL_FUMBLE, slackFor, SNAG_WIDTH, type HaulShape, type Snag } from '../core/haul';
import type { HaulLoad } from '../core/scavenge';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import type { SearchDesk } from './search-desk';

const SVG = 'http://www.w3.org/2000/svg';
const VIEW = { width: 480, height: 168 } as const;
/** Strain at which the line is heard to complain, once a pull. */
const CREAK = 0.78;
const CREAK_SOUND: Readonly<Record<HaulLoad, Sfx>> = { wire: 'spring_snap', string: 'yank', parcel: 'yank', crate: 'chain' };
const SNAP_SOUND: Readonly<Record<HaulLoad, Sfx>> = { wire: 'chain_snap', string: 'fling', parcel: 'fling', crate: 'chain_snap' };

type Attrs = Readonly<Record<string, string | number>>;
function set(node: SVGElement, attrs: Attrs): void {
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, typeof value === 'number' ? value.toFixed(2) : value);
}
function shape(tag: string, attrs: Attrs, children: readonly SVGElement[] = []): SVGElement {
  const node = document.createElementNS(SVG, tag);
  set(node, attrs);
  node.append(...children);
  return node;
}

/** What a scene is told each frame. `drawn` follows the rules' position smoothly when a snag slips back. */
interface HaulView {
  readonly drawn: number;
  readonly strain: number;
  readonly passed: number;
  readonly snapped: boolean;
}
interface HaulScene {
  readonly root: SVGElement;
  draw(view: HaulView): void;
}

/** A line between two points that hangs when slack and straightens as it strains; broken, both ends drop. */
function linePath(x1: number, y1: number, x2: number, y2: number, { strain, snapped }: HaulView, hang: number): string {
  const middle = (x1 + x2) / 2;
  if (snapped) {
    return `M${x1} ${y1}q${(middle - x1) * 0.45} 4 ${(middle - x1) * 0.5} ${hang * 1.7}` +
      `M${x2} ${y2}q${(middle - x2) * 0.4} 6 ${(middle - x2) * 0.45} ${hang * 1.4}`;
  }
  return `M${x1} ${y1}Q${middle} ${(y1 + y2) / 2 + hang * 2 * (1 - strain)} ${x2} ${y2}`;
}

/** Kinks in wire are loops, a knot in string is a ball with its two ends out. The bigger the bite, the bigger the drawing. */
function snagMark(load: 'wire' | 'string', { bite }: Snag): SVGElement {
  const r = 4 + bite * 15;
  const loops = load === 'wire'
    ? [shape('ellipse', { rx: r * 1.15, ry: r * 0.62, transform: 'rotate(38)' }), shape('ellipse', { rx: r * 1.05, ry: r * 0.5, transform: 'rotate(-47)' }),
      shape('ellipse', { rx: r * 0.6, ry: r * 0.85, transform: 'rotate(8)' })]
    : [shape('ellipse', { class: 'haul-ball', rx: r * 0.86, ry: r * 0.68 }), shape('path', { d: `M${-r * 0.7} ${-r * 0.3}Q0 ${-r * 0.1} ${r * 0.6} ${r * 0.45}M${-r * 0.5} ${r * 0.42}Q0 ${r * 0.1} ${r * 0.72} ${-r * 0.22}` }),
      shape('path', { d: `M${-r * 0.3} ${r * 0.5}q${-r * 0.5} ${r * 0.4} ${-r * 0.35} ${r * 0.95}M${r * 0.2} ${-r * 0.55}q${r * 0.55} ${-r * 0.2} ${r * 0.5} ${-r * 0.85}` })];
  return shape('g', { class: 'haul-snag' }, loops);
}

/** Line off a roll: the snags ride on the line towards a fixed eye, and what came through is coiled at its foot. */
function reelScene(haul: Haul, load: 'wire' | 'string'): HaulScene {
  const EYE = { x: 104, y: 78 };
  const REEL = { x: 414, y: 84 };
  /** Pixels the whole haul would cover: about two snags are in sight at a time. */
  const SPAN = 620;
  const line = shape('path', { class: 'haul-line' });
  const tail = shape('path', { class: 'haul-line' });
  const wound = shape('circle', { class: 'haul-wound', r: 46 });
  const turns = shape('g', {}, [
    shape('circle', { class: 'haul-reel', r: 56 }), wound,
    ...[0, 60, 120].map(angle => shape('path', { class: 'haul-spoke', d: 'M-54 0H54', transform: `rotate(${angle})` })),
    shape('circle', { class: 'haul-hub', r: 9 }),
  ]);
  const reel = shape('g', { transform: `translate(${REEL.x} ${REEL.y})` }, [turns]);
  const marks = haul.snags.map(snag => snagMark(load, snag));
  const coil = shape('g', { class: 'haul-coil' }, [0, 1, 2, 3, 4].map(i =>
    shape('ellipse', { cx: 42 + (i % 2) * 3, cy: 141 - i * 5, rx: 31 - i * 1.5, ry: 8.5 })));
  return {
    root: shape('g', {}, [
      shape('path', { class: 'haul-ground', d: `M0 152H${VIEW.width}` }), coil, reel, line, ...marks, tail,
      shape('path', { class: 'haul-post', d: `M${EYE.x - 13} 152V${EYE.y - 22}h20V152z` }),
      shape('circle', { class: 'haul-eye', cx: EYE.x - 3, cy: EYE.y, r: 7.5 }),
    ]),
    draw(view) {
      const from = { x: EYE.x, y: EYE.y }, to = { x: REEL.x - 49, y: REEL.y - 26 };
      const hang = 21;
      set(line, { d: linePath(from.x, from.y, to.x, to.y, view, hang) });
      set(tail, { d: `M${EYE.x - 6} ${EYE.y}Q${58} ${EYE.y + 6 + 40 * (1 - view.strain)} 44 ${124 - view.drawn * 10}` });
      set(turns, { transform: `rotate(${-view.drawn * 900})` });
      set(wound, { r: 48 - view.drawn * 26 });
      coil.childNodes.forEach((ring, i) => set(ring as SVGElement, { opacity: Math.max(0, Math.min(1, view.drawn * 5.5 - i)) }));
      marks.forEach((mark, i) => {
        const x = EYE.x + (haul.snags[i]!.at + SNAG_WIDTH / 2 - view.drawn) * SPAN;
        const t = (x - from.x) / (to.x - from.x);
        const visible = !view.snapped && x > EYE.x - 10 && t < 1;
        const y = from.y + (to.y - from.y) * t + hang * 4 * (1 - view.strain) * t * (1 - t);
        // Not merely hidden: what is still on the reel would widen the drawing past the sheet.
        set(mark, { display: visible ? 'inline' : 'none', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
      });
    },
  };
}

/** A load drawn out over the ground: the snags are in its way, and what stands over it leans down as the line strains. */
function groundScene(haul: Haul, load: 'parcel' | 'crate'): HaulScene {
  const GROUND = 140;
  const START = 404;
  const SPAN = 316;
  const size = load === 'parcel' ? { w: 58, h: 38 } : { w: 70, h: 42 };
  const line = shape('path', { class: 'haul-line' });
  const box = shape('g', { class: `haul-${load}` }, load === 'parcel'
    ? [shape('rect', { width: size.w, height: size.h, rx: 2 }), shape('path', { class: 'haul-tie', d: `M0 ${size.h * 0.52}H${size.w}M${size.w * 0.45} 0V${size.h}` }),
      shape('path', { class: 'haul-tie', d: `M${size.w * 0.45} 0q-9 -9 -12 -1q5 5 12 1q9 -9 12 -1q-5 5 -12 1` })]
    // Two crates, tied one on top of the other.
    : [shape('rect', { width: size.w, height: size.h / 2 }), shape('rect', { y: size.h / 2, width: size.w, height: size.h / 2 }),
      shape('path', { class: 'haul-slats', d: `M0 ${size.h * 0.25}H${size.w}M0 ${size.h * 0.75}H${size.w}` }),
      shape('path', { class: 'haul-tie', d: `M${size.w * 0.3} 0V${size.h}M${size.w * 0.74} 0V${size.h}` })]);
  const over = load === 'parcel'
    ? shape('g', { class: 'haul-over' }, [
      shape('path', { class: 'haul-butt', d: 'M316 -70H478L468 82Q396 94 326 82z' }),
      shape('path', { class: 'haul-hoop', d: 'M317 26Q397 38 477 26M322 66Q397 78 472 66' }),
    ])
    : shape('g', { class: 'haul-over' }, [
      shape('path', { class: 'haul-car', d: 'M196 -70H490V74H452Q438 40 408 40T364 74H300Q286 62 270 62H214Q196 50 196 20z' }),
      shape('path', { class: 'haul-sill', d: 'M216 62H268M300 74H364M452 74H480' }),
      shape('circle', { class: 'haul-wheel', cx: 408, cy: 62, r: 30 }), shape('circle', { class: 'haul-hub', cx: 408, cy: 62, r: 11 }),
    ]);
  const ridges = haul.snags.map(({ at, bite }) => {
    const x = START - (at + SNAG_WIDTH / 2) * SPAN, h = 4 + bite * 14, w = 9 + bite * 7;
    return shape('path', { class: 'haul-ridge', d: `M${x - w} ${GROUND + 2}Q${x - w * 0.8} ${GROUND - h} ${x} ${GROUND - h}T${x + w} ${GROUND + 2}z` });
  });
  return {
    root: shape('g', {}, [
      shape('path', { class: 'haul-ground haul-fill', d: `M0 ${GROUND}H${VIEW.width}V${VIEW.height}H0z` }), box, line, ...ridges, over,
    ]),
    draw(view) {
      const snag = haul.snags[view.passed];
      const inside = snag ? Math.max(0, Math.min(1, (view.drawn - snag.at) / SNAG_WIDTH)) : 0;
      const climb = snag ? Math.sin(inside * Math.PI / 2) * (4 + snag.bite * 14) * (1 - inside * 0.35) : 0;
      const x = START - view.drawn * SPAN, y = GROUND - size.h - climb;
      set(box, { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(climb * 0.45).toFixed(1)} ${size.w} ${size.h})` });
      set(line, { d: linePath(0, 104, x, y + size.h * 0.55, view, 17) });
      // It has come down a finger with every snag already through, and gives a little more under strain.
      set(over, { transform: `translate(0 ${(view.snapped ? 34 : view.passed * 2.5 + view.strain * 5).toFixed(1)})` });
    },
  };
}

/** The haul: hold to draw it in, let go to slacken, and take each snag through in one pull. */
export function haulBoard(desk: SearchDesk, load: HaulLoad, haulShape: HaulShape, rng: Rng): void {
  const s = S().scavenge.pull;
  const haul = new Haul(rng, haulShape);
  desk.hint(s.hint, fmt(s.allowance, { free: haul.free, duration: durationLabel(HAUL_FUMBLE.minutesPerPull / 60) }));
  if (desk.resume?.kind === 'haul') haul.resume(desk.resume.position, desk.resume.pulls);
  let lost = desk.lostBefore;
  let creaked = false;

  const scene = load === 'wire' || load === 'string' ? reelScene(haul, load) : groundScene(haul, load);
  const picture = shape('svg', { class: `haul-scene haul-load-${load}`, viewBox: `0 0 ${VIEW.width} ${VIEW.height}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' }, [scene.root]);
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
  let drawn = haul.position;
  const draw = (snapped = false): void => {
    scene.draw({ drawn, strain: haul.strain, passed: haul.passed, snapped });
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
  hold.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    hold.setPointerCapture(event.pointerId);
    grip();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) hold.addEventListener(type, release);
  hold.addEventListener('contextmenu', event => event.preventDefault());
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
