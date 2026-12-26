import './scale-board.css';
import type { Rng } from '../core/rng';
import type { ScaleGoods } from '../core/scavenge';
import { PAN_ROOM, SCALE_FUMBLE, Weighing, type ScaleShape } from '../core/weighing';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { pressed } from './hold';
import { move, painted, pointIn, setting, view } from './scene-parts';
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
// The outline shows the same three sizes that screen readers name. Within one
// size, use the actual weight for the width, both on the shelf and on the pan.
const SIZES = {
  apples: [good('apples-light', 62, .67), good('apples', 62, .81), good('apples-full', 62, 1.05)],
  sacks: [good('sack-light', 58, .58), good('sack', 58, .92), good('sack-full', 58, 1.1)],
} as const;
const sizeOf = (share: number) => share < 0.4 ? 0 : share < 0.75 ? 1 : 2;

/** What each thing on the shelf looks like: what looks heavier weighs more, so that a first guess can be made by eye. */
function looksOf(kind: ScaleGoods, { goods, ranks }: Weighing, heaviest: number): readonly Good[] {
  if (kind !== 'parts') return goods.map(weight => filled(SIZES[kind][sizeOf(weight / heaviest)], weight / heaviest));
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

/** A tray of planks on its four ropes, hung from the origin: two pass behind what it carries, two in front. */
const tray = (load: SVGElement): SVGElement => svg('g', {}, [
  svg('path', { class: 'scale-cord scale-far', d: `M0 0L-50 ${DROP - 5}M0 0L50 ${DROP - 5}` }),
  painted('pan', -64, DROP - 7, 128, 26), load,
  svg('path', { class: 'scale-cord', d: `M0 0L-57 ${DROP + 7}M0 0L57 ${DROP + 7}` }),
]);

/** The scales: weigh one half of a lot to read the other. Find the two goods that bring the beam level. */
export function scaleBoard(desk: SearchDesk, goods: ScaleGoods, unit: string, gauge: string, shape: ScaleShape, rng: Rng): void {
  const s = S().scavenge.scales;
  const scales = new Weighing(rng, shape);
  const looks = looksOf(goods, scales, shape.heaviest);
  const duration = durationLabel(SCALE_FUMBLE.minutesPerWeighing / 60);
  desk.hint(s.hint, fmt(s.allowance, { free: scales.free, duration }));
  if (desk.resume?.kind === 'scale') scales.resume(desk.resume.pan, desk.resume.known, desk.resume.weighings);
  let lost = desk.lostBefore;

  const carried = svg('g');
  const target = svg('ellipse', { class: 'scale-landing', cx: 0, cy: DROP + 1, rx: 61, ry: 10 });
  const left = tray(painted('weight', -33, DROP - 44, 66, 49)), right = tray(svg('g', {}, [target, carried]));
  const prediction = svg('text', { x: 240, y: 145, class: 'scale-sum', 'text-anchor': 'middle' });
  const caption = svg('text', { x: 240, y: 124, class: 'scale-caption', 'text-anchor': 'middle' });
  const beam = svg('g', {}, [
    svg('path', { class: 'scale-hand', d: 'M-3 4L0 62L3 4z' }),
    // Both suspension straps sit 43% of the painted span from the pivot.
    painted('scale-beam', -149, -8.5, 298, 17),
  ]);
  const scene = view('scale-scene', [
    ...setting(desk.room, desk.floor),
    // The iron it hangs by, down to the dial the hand swings over: its mark is where the beam lies level.
    svg('path', { class: 'scale-strap', d: `M240 -4V${PIVOT.y - 12}M225 86V${PIVOT.y}Q225 ${PIVOT.y - 14} 240 ${PIVOT.y - 14}T255 ${PIVOT.y}V86` }),
    painted('scale-dial', 204, 76, 72, 28),
    svg('path', { class: 'scale-ticks', d: 'M220 85l-3 8M230 88l-1 9M250 88l1 9M260 85l3 8' }), svg('path', { class: 'scale-level', d: 'M240 88V101' }),
    left, right, beam, caption, prediction,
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
  const ghost = el('i', { class: 'scale-held' });
  bench.prepend(scene);
  bench.append(ghost);
  reading.setAttribute('aria-live', 'polite');

  // Follow matching labels across the shelf. With a finger, the link stays while the first item is on the pan.
  const show = (index?: number): void => {
    const followed = index ?? (scales.on.length === 1 ? scales.on[0] : undefined);
    const tag = followed === undefined ? null : scales.tags[followed];
    buttons.forEach((button, i) => button.classList.toggle('scale-twin', tag?.other === i));
    const removing = index !== undefined && scales.on.includes(index);
    const current = index === undefined || (!removing && scales.on.length === PAN_ROOM);
    const load = current ? scales.load : scales.preview(index, true);
    if (load === null) {
      caption.textContent = scales.on.length ? s.risk : s.unknown;
      prediction.textContent = scales.on.length ? `${scales.load} + ?` : '?';
      scene.dataset.forecast = 'unknown';
      return;
    }
    const label = current ? s.load : removing ? s.afterTaking : s.afterAdding;
    caption.textContent = load > scales.target ? s.over : load === scales.target ? s.level : label;
    prediction.textContent = `${load} ${unit}`;
    scene.dataset.forecast = load > scales.target ? 'heavy' : load === scales.target ? 'level' : 'light';
  };

  // A tap on either image operates its shelf button. A drag only counts on the opposite surface.
  let grip: { pointer: number; index: number; x: number; y: number; moved: boolean } | null = null;
  const release = (): void => {
    grip = null;
    ghost.hidden = true;
    shelf.classList.remove('landing', 'over');
    target.classList.remove('landing', 'over');
    bench.querySelector('.carrying')?.classList.remove('carrying');
    show();
  };
  desk.onPause(release);
  const over = (event: PointerEvent, fromPan: boolean): boolean => {
    const rect = (fromPan ? shelf : scene).getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return false;
    if (fromPan) return true;
    const { x, y } = pointIn(right, event);
    return Math.abs(x) <= 76 && y >= DROP - 68 && y <= DROP + 36;
  };
  const handle = (node: HTMLElement | SVGElement, index: number, fromPan: boolean): void => {
    pressed(node, event => {
      if (grip || buttons[index]!.disabled) return;
      grip = { pointer: event.pointerId, index, x: event.clientX, y: event.clientY, moved: false };
      show(index);
    }, event => {
      if (grip?.pointer !== event.pointerId || grip.index !== index) return;
      const commit = event.type === 'pointerup' && (!grip.moved || (!ghost.hidden && over(event, fromPan)));
      release();
      if (commit) buttons[index]!.click();
    });
    node.addEventListener('pointermove', raw => {
      const event = raw as PointerEvent;
      if (grip?.pointer !== event.pointerId || grip.index !== index) return;
      if (!grip.moved) {
        if (Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < 7) return;
        grip.moved = true;
        if (scales.on.includes(index) !== fromPan) return;
        ghost.style.backgroundImage = cssProp(looks[index]!.art);
        ghost.hidden = false;
        node.classList.add('carrying');
        (fromPan ? shelf : target).classList.add('landing');
      }
      if (ghost.hidden) return;
      const rect = bench.getBoundingClientRect();
      ghost.style.left = `${100 * (event.clientX - rect.x) / rect.width}%`;
      ghost.style.top = `${100 * (event.clientY - rect.y) / rect.height}%`;
      (fromPan ? shelf : target).classList.toggle('over', over(event, fromPan));
    });
    node.addEventListener('pointerenter', event => { if (!grip && (event as PointerEvent).pointerType !== 'touch') show(index); });
    node.addEventListener('pointerleave', () => { if (!grip) show(); });
  };
  // The pointer was handled above. Keep native activation for keyboard and assistive technology.
  shelf.addEventListener('click', event => { if (event.detail > 0) event.stopPropagation(); }, true);

  const paint = (): void => {
    let x = -scales.on.reduce((sum, index) => sum + looks[index]!.width, 0) / 2;
    carried.replaceChildren(...scales.on.map((index, at) => {
      const { art, width, tall } = looks[index]!;
      // Extend the small parts' touch surface to the edge of the tray, never across their neighbour.
      const start = at === 0 ? -62 : x, end = at === scales.on.length - 1 ? 62 : x + width;
      const goods = svg('g', { class: 'scale-cargo' }, [
        painted(art, x, DROP + 4 - width * tall, width, width * tall),
        svg('rect', { x: start, y: DROP - 50, width: end - start, height: 62, fill: 'transparent' }),
      ]);
      handle(goods, index, true);
      x += width;
      return goods;
    }));
    show();
    reading.textContent = `${Math.max(0, scales.missing)} ${unit}`;
    buttons.forEach((button, index) => {
      const known = scales.known.has(index), on = scales.on.includes(index);
      const tag = scales.tags[index], inferred = scales.inferred(index);
      const weight = known ? scales.goods[index]! : inferred;
      button.classList.toggle('weighed', known);
      button.classList.toggle('deduced', inferred !== null);
      button.setAttribute('aria-pressed', String(on));
      // The tours of tools/ read the chalk here, as a player does.
      button.dataset.known = known ? String(scales.goods[index]) : '';
      const label = weight === null ? '?' : `${weight} ${unit}`;
      button.querySelector('b')!.textContent = label;
      const share = scales.goods[index]! / shape.heaviest;
      const name = goods === 'parts' ? s.parts[looks[index]!.art as keyof typeof s.parts]
        : fmt(s[goods === 'apples' ? 'apple' : 'sack'], { n: index + 1, size: s.sizes[sizeOf(share)]! });
      const forecast = scales.preview(index, true);
      const caution = forecast === null ? (!on && scales.on.length === 1 ? s.risk : '')
        : forecast === scales.target ? s.level : forecast > scales.target ? s.over : '';
      const lot = tag && fmt(s.lot, { letter: tag.letter, n: tag.total, unit });
      button.setAttribute('aria-label', [name, lot, inferred !== null && s.deduced, weight === null ? s.unknown : label, on && s.onPan, caution].filter(Boolean).join(' · '));
    });
    const count = lost > 0 ? fmt(s.fumbled, { n: scales.weighings, duration: durationLabel(lost / 60) }) : fmt(s.weighings, { n: scales.weighings, free: scales.free });
    const one = scales.on.length === 1 ? scales.on[0] : undefined;
    const tag = one === undefined ? null : scales.tags[one];
    const inferred = tag ? scales.inferred(tag.other) : null;
    const next = scales.weighings >= scales.free && scales.on.length < PAN_ROOM;
    const note = next ? fmt(s.next, { duration }) : tag && inferred !== null
      ? `${tag.letter} · ${tag.total} − ${scales.load} = ${inferred} ${unit}` : '';
    desk.status([count, note].filter(Boolean).join(' · '), lost > 0 || next);
  };

  const buttons = scales.goods.map((_, index) => {
    const button = desk.button('', () => {
      if (grip) release();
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
    const tag = scales.tags[index];
    const ticket = el('span', { class: 'scale-tag' });
    if (tag) {
      button.dataset.lot = tag.letter;
      ticket.append(el('strong', { text: tag.letter }), String(tag.total));
    }
    button.append(ticket, icon, el('b'));
    handle(button, index, false);
    button.addEventListener('focus', () => { if (!grip && button.matches(':focus-visible')) show(index); });
    button.addEventListener('blur', () => { if (!grip) show(); });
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

  ghost.hidden = true;
  paint();
  settle(true);
  shelf.append(...buttons);
  desk.board.append(bench);
}
