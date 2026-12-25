import './scale-board.css';
import type { Rng } from '../core/rng';
import type { ScaleGoods } from '../core/scavenge';
import { SCALE_FUMBLE, Weighing, type ScaleShape } from '../core/weighing';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import type { SearchDesk } from './search-desk';
import { cssProp, prop, type PropName } from './search-props';

const VIEW = { width: 480, height: 172 } as const;
const PIVOT = { x: 240, y: 40 } as const;
/** From the pivot to each hook, and from a hook down to what lies on its pan. */
const ARM = 132;
const DROP = 70;
/** Degrees the beam leans with an empty pan, and the least it leans when anything at all is missing. */
const LEAN = 9.5;
const LEAST = 2;
const GOODS: Readonly<Record<ScaleGoods, { readonly art: readonly PropName[]; readonly sound: Sfx }>> = {
  parts: { art: ['battery', 'tyres', 'alternator', 'jerrycan', 'rim', 'crate', 'muffler'], sound: 'tin' },
  apples: { art: ['apples'], sound: 'crate' },
  sacks: { art: ['sack'], sound: 'thud' },
};

const painted = (name: PropName, x: number, y: number, width: number, height: number): SVGElement =>
  svg('image', { href: prop(name), x, y, width, height, preserveAspectRatio: 'xMidYMax meet' });

/** A brass pan on its three cords, hung from the origin. */
const pan = (load: SVGElement): SVGElement => svg('g', {}, [
  svg('path', { class: 'scale-cord', d: `M0 0L-52 ${DROP - 2}M0 0L52 ${DROP - 2}M0 0L4 ${DROP - 12}` }),
  painted('pan', -64, DROP - 14, 128, 58), load,
  // The near rim passes in front of what stands on it.
  svg('path', { class: 'scale-rim', d: `M-55 ${DROP - 1}Q0 ${DROP + 20} 55 ${DROP - 1}` }),
]);

/** The scales: what a thing weighs is learnt by putting it on, and two of them must bring the beam level. */
export function scaleBoard(desk: SearchDesk, goods: ScaleGoods, unit: string, gauge: string, shape: ScaleShape, rng: Rng): void {
  const s = S().scavenge.scales;
  const scales = new Weighing(rng, shape);
  const { art, sound } = GOODS[goods];
  const picture = (index: number): PropName => art[index % art.length]!;
  desk.hint(s.hint, fmt(s.allowance, { free: scales.free, duration: durationLabel(SCALE_FUMBLE.minutesPerWeighing / 60) }));
  if (desk.resume?.kind === 'scale') scales.resume(desk.resume.pan, desk.resume.known, desk.resume.weighings);
  let lost = desk.lostBefore;

  const carried = svg('g');
  const left = pan(painted('weight', -18, DROP - 46, 36, 54)), right = pan(carried);
  const beam = svg('g', {}, [
    svg('path', { class: 'scale-beam', d: `M${-ARM - 6} 0Q${-ARM / 2} -15 0 -9Q${ARM / 2} -15 ${ARM + 6} 0Q${ARM / 2} -4 0 9Q${-ARM / 2} -4 ${-ARM - 6} 0z` }),
    svg('circle', { class: 'scale-brass', cx: -ARM, r: 4.5 }), svg('circle', { class: 'scale-brass', cx: ARM, r: 4.5 }),
    svg('path', { class: 'scale-hand', d: 'M-3 4L0 62L3 4z' }),
  ]);
  const scene = svg('svg', { class: 'scale-scene', viewBox: `0 0 ${VIEW.width} ${VIEW.height}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' }, [
    svg('ellipse', { class: 'scale-shade', cx: 240, cy: 163, rx: 74, ry: 8 }),
    svg('path', { class: 'scale-brass', d: 'M190 164Q192 152 226 150Q234 146 235 120V46h10V120Q246 146 254 150Q288 152 290 164z' }),
    // The dial the hand hangs over: its mark is where the beam lies level.
    svg('path', { class: 'scale-dial', d: 'M214 84Q240 96 266 84L271 100Q240 114 209 100z' }),
    svg('path', { class: 'scale-ticks', d: 'M220 89l-3 8M230 92l-1 9M250 92l1 9M260 89l3 8' }), svg('path', { class: 'scale-level', d: 'M240 92V105' }),
    left, right, beam, svg('circle', { class: 'scale-brass', cx: PIVOT.x, cy: PIVOT.y, r: 8 }),
  ]);
  const lay = (degrees: number): void => {
    const a = degrees * Math.PI / 180, dx = Math.cos(a) * ARM, dy = Math.sin(a) * ARM;
    setSvg(beam, { transform: `translate(${PIVOT.x} ${PIVOT.y}) rotate(${degrees.toFixed(2)})` });
    setSvg(left, { transform: `translate(${(PIVOT.x - dx).toFixed(1)} ${(PIVOT.y - dy).toFixed(1)})` });
    setSvg(right, { transform: `translate(${(PIVOT.x + dx).toFixed(1)} ${(PIVOT.y + dy).toFixed(1)})` });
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
  shelf.style.setProperty('--goods', String(scales.goods.length));
  const bench = el('div', { class: 'scale-bench' }, [dial, shelf]);
  bench.prepend(scene);

  const paint = (): void => {
    carried.replaceChildren(...scales.on.map((index, place) => {
      const x = scales.on.length === 1 ? -30 : place === 0 ? -53 : -3;
      return painted(picture(index), x, DROP - 46, scales.on.length === 1 ? 60 : 56, 54);
    }));
    reading.textContent = `${Math.max(0, scales.missing)} ${unit}`;
    buttons.forEach((button, index) => {
      const known = scales.known.has(index), on = scales.on.includes(index);
      button.classList.toggle('weighed', known);
      button.setAttribute('aria-pressed', String(on));
      // The tours of tools/ read the chalk here, as a player does.
      button.dataset.known = known ? String(scales.goods[index]) : '';
      const label = known ? `${scales.goods[index]} ${unit}` : '?';
      button.querySelector('b')!.textContent = label;
      const name = art.length > 1 ? s.parts[picture(index) as keyof typeof s.parts] : fmt(s[goods === 'apples' ? 'apple' : 'sack'], { n: index + 1 });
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
      audio.play(result === 'off' ? 'click' : sound, 0.5);
      paint();
      if (result === 'level') {
        settle(true);
        audio.play('bolt_seat', 0.5);
        return desk.succeed();
      }
      if (result === 'heavy') {
        const over = -scales.missing;
        settle(true, LEAN * 1.5);
        // Too much for the pan: it hits the bench and what it carried goes over the rim.
        setSvg(carried, { transform: `translate(16 14) rotate(26 0 ${DROP})` });
        button.classList.add('missed-choice');
        audio.play('crate', 0.8);
        audio.play('thud', 0.6);
        return desk.miss(fmt(s.dropped, { n: over, unit }), bench);
      }
      desk.progress({ kind: 'scale', pan: [...scales.on], known: [...scales.known], weighings: scales.weighings });
    });
    button.append(el('i', { style: { backgroundImage: cssProp(picture(index)) } }), el('b'));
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
