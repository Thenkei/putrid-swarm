import './scale-board.css';
import type { Rng } from '../core/rng';
import type { ScaleGoods } from '../core/scavenge';
import { SCALE_FUMBLE, Weighing, type ScaleShape } from '../core/weighing';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { move, painted, setting, view } from './scene-parts';
import type { SearchDesk } from './search-desk';
import { cssProp, type PropName } from './search-props';

/** Barn scales: a beam hung from the rafters, a tray on ropes at either end. */
const PIVOT = { x: 240, y: 32 } as const;
/** From the pivot to each hook, and from a hook down to the middle of its tray. */
const ARM = 128;
const DROP = 82;
/** Degrees the beam leans with an empty tray, and the least it leans when anything at all is missing. */
const LEAN = 9.5;
const LEAST = 2;

/** What there is to weigh, with the width each has in the room seen behind (search-rooms.ts), and its height for one of width. */
interface Good {
  readonly art: PropName;
  readonly width: number;
  readonly tall: number;
}
const good = (art: PropName, width: number, tall: number): Good => ({ art, width, tall });
/** The storeroom's, from what anyone would call light to what nobody lifts alone. */
const PARTS = [
  good('alternator', 32, 0.95), good('muffler', 46, 0.63), good('rim', 42, 1.03), good('battery', 30, 0.92), good('jerrycan', 34, 1.24), good('tyres', 61, 0.92), good('crate', 58, 0.52),
] as const;
/** Left on the shelf when there are fewer things to choose from. */
const SPARE: readonly PropName[] = ['muffler', 'crate'];
/** Two of a kind differ by how full they are. */
const filled = ({ art, width, tall }: Good, share: number): Good => good(art, width * (0.6 + 0.4 * share), tall);
const CRATE = good('apples', 62, 0.81), SACK = good('sack', 58, 0.92);

/** What each thing on the shelf looks like: what looks heavier weighs more, so that a first guess can be made by eye. */
function looksOf(kind: ScaleGoods, { goods, ranks }: Weighing, heaviest: number): readonly Good[] {
  if (kind !== 'parts') return goods.map(weight => filled(kind === 'apples' ? CRATE : SACK, weight / heaviest));
  const spare = SPARE.slice(0, PARTS.length - goods.length);
  const shelf = PARTS.filter(({ art }) => !spare.includes(art));
  return ranks.map(rank => shelf[rank]!);
}
const SOUNDS: Readonly<Record<ScaleGoods, Sfx>> = { parts: 'tin', apples: 'crate', sacks: 'thud' };
/**
 * The width of each on the shelf, in heights of the shelf: the tallest just fits. Unlike things differ by the root of
 * their size only, for a battery must still be told from an alternator; two of a kind by all of it, for that is their weight.
 */
function shelved(looks: readonly Good[], alike: boolean): readonly number[] {
  const highest = Math.max(...looks.map(({ width, tall }) => width * tall));
  return looks.map(({ width, tall }) => {
    const share = width * tall / highest;
    return (alike ? share : Math.sqrt(share)) / tall;
  });
}

/** Stood on the middle of the tray, side by side. */
function laden(goods: readonly Good[]): readonly SVGElement[] {
  let x = -goods.reduce((sum, { width }) => sum + width, 0) / 2;
  return goods.map(({ art, width, tall }) => {
    const node = painted(art, x, DROP + 4 - width * tall, width, width * tall);
    x += width;
    return node;
  });
}

/** A tray of planks on its four ropes, hung from the origin: two pass behind what it carries, two in front. */
const tray = (load: SVGElement): SVGElement => svg('g', {}, [
  svg('path', { class: 'scale-cord scale-far', d: `M0 0L-50 ${DROP - 5}M0 0L50 ${DROP - 5}` }),
  painted('pan', -64, DROP - 7, 128, 26), load,
  svg('path', { class: 'scale-cord', d: `M0 0L-57 ${DROP + 7}M0 0L57 ${DROP + 7}` }),
  svg('circle', { class: 'scale-iron', r: 4 }),
]);

/** The scales: what a thing weighs is learnt by putting it on, and two of them must bring the beam level. */
export function scaleBoard(desk: SearchDesk, goods: ScaleGoods, unit: string, gauge: string, shape: ScaleShape, rng: Rng): void {
  const s = S().scavenge.scales;
  const scales = new Weighing(rng, shape);
  const looks = looksOf(goods, scales, shape.heaviest);
  desk.hint(s.hint, fmt(s.allowance, { free: scales.free, duration: durationLabel(SCALE_FUMBLE.minutesPerWeighing / 60) }));
  if (desk.resume?.kind === 'scale') scales.resume(desk.resume.pan, desk.resume.known, desk.resume.weighings);
  let lost = desk.lostBefore;

  const carried = svg('g');
  const left = tray(painted('weight', -33, DROP - 44, 66, 49)), right = tray(carried);
  const beam = svg('g', {}, [
    svg('path', { class: 'scale-beam', d: `M${-ARM - 13} -4L-14 -8H14L${ARM + 13} -4V5L14 8H-14L${-ARM - 13} 5z` }),
    svg('path', { class: 'scale-grain', d: `M${-ARM - 4} -1.5L-18 -3M18 -2.5L${ARM + 2} -1M${-ARM + 18} 2.6L-30 4M34 4.2L${ARM - 26} 2.8` }),
    ...[-ARM, ARM].map(x => svg('rect', { class: 'scale-iron', x: x - 5, y: -6, width: 10, height: 13, rx: 1 })),
    svg('rect', { class: 'scale-iron', x: -11, y: -9.5, width: 22, height: 19, rx: 1 }),
    svg('path', { class: 'scale-hand', d: 'M-3 8L0 61L3 8z' }),
  ]);
  const scene = view('scale-scene', [
    ...setting(desk.room, desk.floor),
    // The iron it hangs by, down to the dial the hand swings over: its mark is where the beam lies level.
    svg('path', { class: 'scale-strap', d: `M240 -4V${PIVOT.y - 12}M225 86V${PIVOT.y}Q225 ${PIVOT.y - 14} 240 ${PIVOT.y - 14}T255 ${PIVOT.y}V86` }),
    svg('path', { class: 'scale-dial', d: 'M214 80Q240 92 266 80L271 96Q240 110 209 96z' }),
    svg('path', { class: 'scale-ticks', d: 'M220 85l-3 8M230 88l-1 9M250 88l1 9M260 85l3 8' }), svg('path', { class: 'scale-level', d: 'M240 88V101' }),
    left, right, beam, svg('circle', { class: 'scale-pin', cx: PIVOT.x, cy: PIVOT.y, r: 5 }),
  ]);
  const lay = (degrees: number): void => {
    const a = degrees * Math.PI / 180, dx = Math.cos(a) * ARM, dy = Math.sin(a) * ARM;
    setSvg(beam, { transform: `translate(${PIVOT.x} ${PIVOT.y}) rotate(${degrees.toFixed(2)})` });
    setSvg(left, { transform: move({ x: PIVOT.x - dx, y: PIVOT.y - dy }) });
    setSvg(right, { transform: move({ x: PIVOT.x + dx, y: PIVOT.y + dy }) });
  };
  /** Counterclockwise while something is missing: the counterweight's side hangs lower. */
  const leaning = (): number => {
    const { missing, target } = scales;
    return missing === 0 ? 0 : -Math.sign(missing) * (LEAST + (LEAN - LEAST) * Math.min(1, Math.abs(missing) / target));
  };

  const reading = el('b');
  const dial = el('div', { class: 'salvage-readout scale-readout' }, [
    el('span', {}, [gauge, el('b', { class: 'scale-target', text: `${scales.target} ${unit}` })]), el('span', {}, [s.missing, reading]),
  ]);
  const shelf = el('div', { class: 'scale-goods' });
  const widths = shelved(looks, goods !== 'parts'), widest = Math.max(...widths);
  shelf.style.setProperty('--goods', String(scales.goods.length));
  shelf.style.setProperty('--widest', widest.toFixed(3));
  const bench = el('div', { class: 'scale-bench' }, [dial, shelf]);
  bench.prepend(scene);

  const paint = (): void => {
    carried.replaceChildren(...laden(scales.on.map(index => looks[index]!)));
    reading.textContent = `${Math.max(0, scales.missing)} ${unit}`;
    buttons.forEach((button, index) => {
      const known = scales.known.has(index), on = scales.on.includes(index);
      button.classList.toggle('weighed', known);
      button.setAttribute('aria-pressed', String(on));
      // The tours of tools/ read the chalk here, as a player does.
      button.dataset.known = known ? String(scales.goods[index]) : '';
      const label = known ? `${scales.goods[index]} ${unit}` : '?';
      button.querySelector('b')!.textContent = label;
      const share = scales.goods[index]! / shape.heaviest;
      const name = goods === 'parts' ? s.parts[looks[index]!.art as keyof typeof s.parts]
        : fmt(s[goods === 'apples' ? 'apple' : 'sack'], { n: index + 1, size: s.sizes[share < 0.4 ? 0 : share < 0.75 ? 1 : 2]! });
      button.setAttribute('aria-label', [name, known ? label : s.unknown, on && s.onPan].filter(Boolean).join(' · '));
    });
    const count = lost > 0 ? fmt(s.fumbled, { n: scales.weighings, duration: durationLabel(lost / 60) }) : fmt(s.weighings, { n: scales.weighings, free: scales.free });
    desk.status(count, lost > 0);
  };

  const buttons = scales.goods.map((_, index) => {
    const button = desk.button('', () => {
      const result = scales.move(index);
      if (result === 'full') {
        audio.play('deny', 0.4);
        return desk.status(s.full, false);
      }
      if (scales.lastMinutes > 0) lost += desk.fumble(scales.lastMinutes);
      audio.play(result === 'off' ? 'click' : SOUNDS[goods], 0.5);
      paint();
      if (result === 'level') {
        audio.play('bolt_seat', 0.5);
        return desk.succeed();
      }
      if (result === 'heavy') {
        const over = -scales.missing;
        settle(true, LEAN * 1.5);
        // Too much for the tray: it hits the ground and what it carried goes over the edge.
        setSvg(carried, { transform: `translate(16 14) rotate(26 0 ${DROP})` });
        button.classList.add('missed-choice');
        audio.play('crate', 0.8);
        audio.play('thud', 0.6);
        return desk.miss(fmt(s.dropped, { n: over, unit }), bench);
      }
      desk.progress({ kind: 'scale', pan: [...scales.on], known: [...scales.known], weighings: scales.weighings });
    });
    const icon = el('i', { style: { backgroundImage: cssProp(looks[index]!.art) } });
    icon.style.setProperty('--share', (widths[index]! / widest).toFixed(3));
    button.append(icon, el('b'));
    return button;
  });

  // The beam has some weight to it: it swings past where it will lie and comes back.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let angle = leaning(), speed = 0;
  const settle = (now: boolean, at = leaning()): void => {
    if (now || still) {
      angle = at;
      speed = 0;
    }
    lay(angle);
  };
  desk.everyFrame(dt => {
    const step = Math.min(dt, 1 / 30), rest = leaning();
    speed += ((rest - angle) * 90 - speed * 7) * step;
    angle += speed * step;
    settle(false, rest);
  });

  paint();
  settle(true);
  shelf.append(...buttons);
  desk.board.append(bench);
}
