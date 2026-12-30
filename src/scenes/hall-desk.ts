import { MIX, type Levels } from '../core/band';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { calmMotion } from '../engine/motion';
import { onPointed, pointedAt, reached } from '../engine/pointing';
import { svg } from '../engine/svg';
import fader from '../assets/hall-fader.webp';

/** The mixing desk from near (tools/dance-hall.py). Everything below is in pixels of that picture. */
export const DESK_SIZE = { width: 1680, height: 714 };

type Point = readonly [number, number];

/** The three slots: where a cap stands at level 0 and at level 5, how much smaller it is painted than the nearest one, and the tape its name is on. */
const SLOTS: readonly { low: Point; high: Point; size: number; tape: Point }[] = [
  { low: [542, 606], high: [434, 492], size: 1, tape: [377, 434] },
  { low: [744, 540], high: [633, 438], size: .9, tape: [577, 388] },
  { low: [953, 488], high: [849, 390], size: .87, tape: [793, 340] },
];
/** The cap in its own picture: its side, the point of it that is over the slot, its outline. */
const CAP = { side: 100, at: [48, 59] as Point, shape: 'M10 36 16 21 51 9 58 17 67 34 85 52 85 70 48 83 27 63Z' };
/** The three dials: the hub of the needle, where its tip is at rest, halfway and in the red, and the lit window it moves behind. */
const DIALS: readonly { hub: Point; tips: readonly [Point, Point, Point]; pane: string }[] = [
  { hub: [334, 164], tips: [[272, 128], [328, 107], [374, 117]], pane: '240,82 388,68 408,152 262,170' },
  { hub: [517, 139], tips: [[466, 107], [508, 87], [556, 98]], pane: '436,63 566,49 586,128 456,146' },
  { hub: [682, 117], tips: [[632, 87], [668, 70], [711, 80]], pane: '605,46 716,33 738,108 626,123' },
];
const TOP = 5;

/** Where the tip of a needle is, from 0 (at rest) to 1 (the end of the red). */
export function needleTip(i: number, turn: number): Point {
  const [a, b, c] = DIALS[i]!.tips;
  const at = (k: 0 | 1) => a[k] * (1 - turn) * (1 - 2 * turn) + b[k] * 4 * turn * (1 - turn) + c[k] * turn * (2 * turn - 1);
  return [at(0), at(1)];
}

/** The level a point of the picture stands at along a slot, unrounded: 0 at its near end, 5 at its far one. */
export function levelAt(i: number, x: number, y: number): number {
  const { low, high } = SLOTS[i]!;
  const dx = high[0] - low[0], dy = high[1] - low[1];
  return ((x - low[0]) * dx + (y - low[1]) * dy) / (dx * dx + dy * dy) * TOP;
}

interface DeskOptions {
  levels: Levels;
  /** A fader has moved, by the hand or by the keys. */
  moved: () => void;
  /** The fader under the pointer or the keyboard's focus. */
  over: (strip: number | null) => void;
  /** How strongly a stem is playing at this instant (`audio.rehearsal`). */
  heard: (strip: number) => number;
}

/**
 * The desk is its painting: the three red caps slide in their painted slots, by hand along the slot or with the arrow
 * keys, the pencil strokes of the last sound check are on the panel, and the needles follow what each strip lets through.
 */
export function mixingDesk(layer: HTMLElement, { levels, moved, over, heard }: DeskOptions) {
  const names = [L('Batterie', 'Drums'), L('Basse', 'Bass'), L('Guitare', 'Guitar')];
  const picture = svg('svg', { class: 'hall-desk', viewBox: `0 0 ${DESK_SIZE.width} ${DESK_SIZE.height}`, 'aria-hidden': 'true' });
  const dials = DIALS.map(({ hub, pane }) => {
    const peak = svg('polygon', { class: 'hall-peak', points: pane });
    const needle = svg('line', { class: 'hall-needle', x1: hub[0], y1: hub[1] });
    const shadow = svg('line', { class: 'hall-needle-shadow', x1: hub[0] + 3, y1: hub[1] + 2 });
    picture.append(peak, shadow, needle);
    return { peak, needle, shadow };
  });
  const strips = SLOTS.map(({ low, high, size, tape }, i) => {
    const name = svg('text', { class: 'hall-tape', transform: `matrix(.977 -.213 .1 .99 ${tape[0]} ${tape[1]})` });
    name.textContent = names[i]!;
    // The whole slot takes the hand, a thumb wide on either side.
    const along: Point = [(high[0] - low[0]) * .34, (high[1] - low[1]) * .34];
    const grip = svg('path', { class: 'hall-grip', d: `M${low[0] - along[0]} ${low[1] - along[1] - 14}L${high[0] + along[0]} ${high[1] + along[1] - 14}` });
    const outline = svg('path', { class: 'room-shape', d: CAP.shape });
    const cap = svg('g', { class: 'hall-cap' }, [
      svg('g', { transform: `scale(${size}) translate(${-CAP.at[0]} ${-CAP.at[1]})` }, [
        svg('image', { href: fader, width: CAP.side, height: CAP.side }), outline])]);
    picture.append(name, grip, cap);
    const input = el('input', { class: 'hall-range', data: { fader: String(i) } });
    Object.assign(input, { type: 'range', min: '0', max: String(TOP), value: String(levels[i]) });
    input.setAttribute('aria-label', names[i]!);
    const place = () => {
      const x = low[0] + (high[0] - low[0]) * levels[i]! / TOP, y = low[1] + (high[1] - low[1]) * levels[i]! / TOP;
      cap.style.transform = `translate(${x}px,${y}px)`;
      Object.assign(input.style, { left: x / DESK_SIZE.width * 100 + '%', top: y / DESK_SIZE.height * 100 + '%' });
      const marked = levels[i] === MIX[i];
      input.classList.toggle('at-mark', marked);
      input.setAttribute('aria-valuetext', levels[i] + (marked ? L(' au trait', ' at the mark') : ''));
    };
    const set = (level: number) => {
      const next = Math.max(0, Math.min(TOP, Math.round(level)));
      if (next === levels[i]) return;
      levels[i] = next;
      input.value = String(next);
      place();
      moved();
    };
    input.addEventListener('input', () => set(Number(input.value)));
    const lit = () => {
      const hand = pointedAt(grip) || held !== null, keys = reached(input);
      outline.classList.toggle('is-on', hand || keys);
      outline.classList.toggle('is-focus', keys && !hand);
      over(hand || keys ? i : null);
    };
    // On the cap the hand takes it where it stands; further along the slot the cap comes to the hand.
    let held: number | null = null;
    const point = (event: PointerEvent) => {
      const box = picture.getBoundingClientRect(), unit = DESK_SIZE.width / box.width;
      return levelAt(i, (event.clientX - box.left) * unit, (event.clientY - box.top) * unit);
    };
    grip.addEventListener('pointerdown', event => {
      if (event.button || input.disabled) return;
      event.preventDefault();
      const at = point(event);
      held = Math.abs(at - levels[i]!) < 1.3 ? levels[i]! - at : 0;
      grip.setPointerCapture(event.pointerId);
      input.focus({ preventScroll: true });
      set(at + held);
      lit();
    });
    grip.addEventListener('pointermove', event => { if (held !== null) set(point(event) + held); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) grip.addEventListener(type, () => { held = null; lit(); });
    for (const node of [grip, input]) onPointed(node, lit);
    place();
    layer.append(input);
    return { input, grip };
  });
  layer.append(picture);

  // --- The needles ---
  /** Where each needle is, and the loudest its stem has been of late: a quiet stem moves its needle as far as a loud one. */
  const turned = [0, 0, 0], loudest = [.02, .02, .02];
  const swing = (now: number) => dials.forEach((dial, i) => {
    const hot = levels[i]! >= TOP, sound = heard(i);
    loudest[i] = Math.max(loudest[i]! * .998, sound, .02);
    const beat = calmMotion() ? 0 : sound / loudest[i]!;
    // Without a sound the needle only shows its fader; with one it breathes under it, and hits its stop in the red.
    const wanted = hot ? 1.02 + (calmMotion() ? 0 : .018 * Math.sin(now / 23 + i)) : levels[i]! / TOP * (beat ? .7 + .32 * beat : .92);
    turned[i] = turned[i]! + (wanted - turned[i]!) * (calmMotion() ? 1 : wanted > turned[i]! ? .3 : .12);
    const [x, y] = needleTip(i, turned[i]!);
    for (const [line, dx, dy] of [[dial.needle, 0, 0], [dial.shadow, 3, 2]] as const) {
      line.setAttribute('x2', String(x + dx));
      line.setAttribute('y2', String(y + dy));
    }
    dial.peak.classList.toggle('is-hot', hot);
  });
  swing(0);
  const run = (now: number) => {
    if (!layer.isConnected) return;
    swing(now);
    requestAnimationFrame(run);
  };
  return {
    names,
    /** Start the needles, once the desk is on the page: they stop with it. */
    start: () => { requestAnimationFrame(run); },
    /** The take is on the tape: the faders stay where they are. */
    lock() {
      for (const { input, grip } of strips) {
        input.disabled = true;
        grip.classList.add('is-locked');
      }
    },
  };
}
