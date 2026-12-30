import { calmMotion } from '../engine/motion';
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
/** Too much for the tray: it goes down until it hits the ground, bounces there, and its load goes over the edge (seconds). */
const GROUND = LEAN * 1.5;
const FALL = { down: .19, bounce: .34, tip: .24 } as const;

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
  const still = calmMotion();
  const duration = durationLabel(SCALE_FUMBLE.minutesPerWeighing / 60);
  desk.hint(s.hint, fmt(s.allowance, { free: scales.free, duration }));
  if (desk.resume?.kind === 'scale') scales.resume(desk.resume.pan, desk.resume.known, desk.resume.weighings);
  let lost = desk.lostBefore;

  const carried = svg('g');
  const target = svg('ellipse', { class: 'scale-landing', cx: 0, cy: DROP + 1, rx: 61, ry: 10 });
  const drop = svg('path', { class: 'scale-drop', d: 'M-12 29Q4 38 1 65 M-9 54L1 66 12 54' });
  const left = tray(painted('weight', -33, DROP - 44, 66, 49)), right = tray(svg('g', {}, [target, carried, drop]));
  const trial = svg('path', { class: 'scale-trial', d: 'M-61 -6v6H61v-6' });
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
    left, right, beam, trial, caption, prediction,
  ]);
  const lay = (degrees: number, sway: number): void => {
    const a = degrees * Math.PI / 180, dx = Math.cos(a) * ARM, dy = Math.sin(a) * ARM;
    setSvg(beam, { transform: `translate(${PIVOT.x} ${PIVOT.y}) rotate(${degrees.toFixed(2)})` });
    setSvg(left, { transform: move({ x: PIVOT.x - dx, y: PIVOT.y - dy }) + ` rotate(${(-sway * .35).toFixed(2)})` });
    setSvg(right, { transform: move({ x: PIVOT.x + dx, y: PIVOT.y + dy }) + ` rotate(${sway.toFixed(2)})` });
  };
  /** Counterclockwise while something is missing: the counterweight's side hangs lower. */
  const leaning = (missing = scales.missing): number => {
    const { target } = scales;
    return missing === 0 ? 0 : -Math.sign(missing) * (LEAST + (LEAN - LEAST) * Math.min(1, Math.abs(missing) / target));
  };

  const reading = el('b');
  let replacing: number | undefined;
  const swap = desk.button(s.swap, () => {
    if (grip) release();
    replacing = replacing === undefined ? scales.on.at(-1) : undefined;
    paint();
  });
  swap.classList.add('scale-swap');
  const dial = el('div', { class: 'salvage-readout scale-readout' }, [
    el('span', {}, [gauge, el('b', { class: 'scale-target', text: `${scales.target} ${unit}` })]), swap, el('span', {}, [s.missing, reading]),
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
  const show = (index?: number, outgoing = replacing): void => {
    const followed = index ?? (scales.on.length === 1 ? scales.on[0] : undefined);
    const tag = followed === undefined ? null : scales.tags[followed];
    const removing = index !== undefined && scales.on.includes(index);
    const swapping = outgoing !== undefined && !removing;
    buttons.forEach((button, i) => {
      button.classList.toggle('scale-twin', tag?.other === i);
      button.classList.toggle('scale-pair', !!tag && (i === followed || i === tag.other));
      button.classList.toggle('scale-in', swapping && i === index);
      button.classList.toggle('scale-out', i === outgoing);
    });
    carried.childNodes.forEach((node, slot) => (node as SVGElement).classList.toggle('scale-out', scales.on[slot] === outgoing));
    // Choosing which weight to lift in swap mode doesn't remove it yet.
    const current = index === undefined || (removing ? outgoing !== undefined : !swapping && scales.on.length === PAN_ROOM);
    const load = current ? scales.load : scales.preview(index, true, swapping ? outgoing : undefined);
    // At the predicted height of the planks, chalk a line only for a known load.
    const angle = leaning(scales.target - (load ?? 0)) * Math.PI / 180;
    setSvg(trial, current || load === null ? { display: 'none' } : {
      display: 'inline', transform: move({ x: PIVOT.x + ARM * Math.cos(angle), y: PIVOT.y + ARM * Math.sin(angle) + DROP + 16 }),
    });
    if (load === null) {
      const base = scales.load - (outgoing === undefined ? 0 : scales.goods[outgoing]!);
      caption.textContent = base ? s.risk : s.unknown;
      prediction.textContent = base ? `${base} + ?` : '?';
      scene.dataset.forecast = 'unknown';
      return;
    }
    const label = current ? s.load : removing ? s.afterTaking : swapping ? s.afterSwap : s.afterAdding;
    caption.textContent = load > scales.target ? s.over : load === scales.target ? s.level : label;
    prediction.textContent = `${load} ${unit}`;
    scene.dataset.forecast = load > scales.target ? 'heavy' : load === scales.target ? 'level' : 'light';
  };

  // The hand that has just let go of a load is still over it, and is not pointing at it: what the scales read comes
  // first, and « without this one » only once it has gone away and come back.
  let dropped: { readonly x: number; readonly y: number } | null = null;
  /** Level, or tipped over: nothing is forecast any more. */
  let over = false;
  // A tap on either image operates its shelf button. A drag only counts on the opposite surface.
  let grip: { pointer: number; index: number; x: number; y: number; moved: boolean } | null = null;
  const release = (): void => {
    grip = null;
    ghost.hidden = true;
    ghost.classList.remove('exchanging');
    shelf.classList.remove('landing', 'over');
    target.classList.remove('landing', 'over');
    bench.querySelector('.carrying')?.classList.remove('carrying');
    show();
  };
  desk.onPause(release);
  desk.onEscape(() => {
    if (!grip && replacing === undefined) return false;
    if (grip) release();
    if (replacing !== undefined) {
      replacing = undefined;
      paint();
      swap.focus({ preventScroll: true });
    }
    return true;
  });
  const above = (event: PointerEvent, fromPan: boolean): boolean => {
    const rect = (fromPan ? shelf : scene).getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return false;
    if (fromPan) return true;
    const { x, y } = pointIn(right, event);
    return Math.abs(x) <= 76 && y >= DROP - 68 && y <= DROP + 36;
  };
  const exchangeAt = ({ clientX, clientY }: PointerEvent): number => {
    const under = document.elementFromPoint(clientX, clientY)?.closest('button');
    return buttons.findIndex((button, i) => button === under && !scales.on.includes(i));
  };
  const handle = (node: HTMLElement | SVGElement, index: number, fromPan: boolean): void => {
    pressed(node, event => {
      if (grip || buttons[index]!.disabled) return;
      grip = { pointer: event.pointerId, index, x: event.clientX, y: event.clientY, moved: false };
      show(index);
    }, event => {
      if (grip?.pointer !== event.pointerId || grip.index !== index) return;
      const commit = event.type === 'pointerup' && (!grip.moved || (!ghost.hidden && above(event, fromPan)));
      const other = commit && fromPan && grip.moved ? exchangeAt(event) : -1;
      dropped = commit && grip.moved ? { x: event.clientX, y: event.clientY } : null;
      release();
      if (other >= 0) {
        replacing = index;
        buttons[other]!.click();
      } else if (commit) buttons[index]!.click();
    });
    node.addEventListener('pointermove', raw => {
      const event = raw as PointerEvent;
      if (grip?.pointer !== event.pointerId || grip.index !== index) return;
      if (!grip.moved) {
        if (Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < 7) return;
        grip.moved = true;
        if (scales.on.includes(index) !== fromPan) return;
        const held = looks[index]!;
        ghost.style.backgroundImage = cssProp(held.art);
        ghost.style.width = `${Math.max(9, 100 * held.width / 480)}%`;
        ghost.style.aspectRatio = String(1 / held.tall);
        ghost.hidden = false;
        node.classList.add('carrying');
        (fromPan ? shelf : target).classList.add('landing');
      }
      if (ghost.hidden) return;
      const rect = bench.getBoundingClientRect();
      ghost.style.left = `${100 * (event.clientX - rect.x) / rect.width}%`;
      ghost.style.top = `${100 * (event.clientY - rect.y) / rect.height}%`;
      (fromPan ? shelf : target).classList.toggle('over', above(event, fromPan));
      if (fromPan) {
        const other = exchangeAt(event);
        ghost.classList.toggle('exchanging', other >= 0);
        if (other >= 0) show(other, index);
        else show(index);
      }
    });
    node.addEventListener('pointerenter', raw => {
      const { clientX, clientY, pointerType } = raw as PointerEvent;
      const stays = dropped !== null && Math.hypot(clientX - dropped.x, clientY - dropped.y) < 7;
      dropped = null;
      if (!grip && !over && !stays && pointerType !== 'touch') show(index);
    });
    node.addEventListener('pointerleave', () => { if (!grip && !over) show(); });
  };
  // The pointer was handled above. Keep native activation for keyboard and assistive technology.
  shelf.addEventListener('click', event => { if (event.detail > 0) event.stopPropagation(); }, true);

  const paint = (): void => {
    swap.disabled = !scales.on.length;
    swap.setAttribute('aria-pressed', String(replacing !== undefined));
    swap.textContent = replacing === undefined ? s.swap : s.cancel;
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
      const forecast = scales.preview(index, true, on ? undefined : replacing);
      const remaining = scales.on.length - Number(replacing !== undefined);
      const caution = forecast === null ? (!on && remaining === 1 ? s.risk : '')
        : forecast === scales.target ? s.level : forecast > scales.target ? s.over : '';
      const lot = tag && fmt(s.lot, { letter: tag.letter, n: tag.total, unit });
      const state = replacing === index ? s.leaving : on ? s.onPan : replacing !== undefined && s.swap;
      button.setAttribute('aria-label', [name, lot, inferred !== null && s.deduced, weight === null ? s.unknown : label, state, caution].filter(Boolean).join(' · '));
    });
    const count = lost > 0 ? fmt(s.fumbled, { n: scales.weighings, duration: durationLabel(lost / 60) }) : fmt(s.weighings, { n: scales.weighings, free: scales.free });
    const one = scales.on.length === 1 ? scales.on[0] : undefined;
    const tag = one === undefined ? null : scales.tags[one];
    const inferred = tag ? scales.inferred(tag.other) : null;
    const next = scales.weighings >= scales.free;
    const note = next ? fmt(s.next, { duration }) : replacing !== undefined ? fmt(s.replace, { n: scales.goods[replacing]!, unit }) : tag && inferred !== null
      ? `${tag.letter} · ${tag.total} − ${scales.load} = ${inferred} ${unit}` : '';
    desk.status([count, note].filter(Boolean).join(' · '), lost > 0 || next);
  };

  // The two goods cross in front of the beam. Keep this purely visual: their
  // new positions, the chalk and the save all change on the same release.
  const transfer = (index: number, from: DOMRect, to: Element, outward: boolean): void => {
    const box = bench.getBoundingClientRect(), end = to.getBoundingClientRect();
    const item = el('i', { class: 'scale-transfer', style: { backgroundImage: cssProp(looks[index]!.art) } });
    // The stage scales with the desktop window. Animate in the bench’s
    // own pixels, or a load will jump past the pan on a large display.
    const scale = bench.clientWidth / box.width;
    const size = outward ? from : end;
    item.style.width = `${size.width * scale}px`;
    item.style.height = `${size.height * scale}px`;
    const point = (rect: DOMRect) => ({ x: (rect.x + rect.width / 2 - box.x) * scale, y: (rect.y + rect.height / 2 - box.y) * scale });
    const a = point(from), b = point(end);
    const at = (x: number, y: number) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)` });
    bench.append(item);
    const flight = item.animate([at(a.x, a.y), at((a.x + b.x) / 2 + (outward ? 17 : -17), (a.y + b.y) / 2 - 20), at(b.x, b.y)],
      { duration: 250, easing: 'ease-out' });
    to.animate([{ opacity: 0 }, { opacity: 0, offset: .8 }, { opacity: 1 }], 250);
    flight.onfinish = () => item.remove();
  };
  const cargo = (index: number) => carried.children[scales.on.indexOf(index)]!.querySelector('image')!;
  const buttons = scales.goods.map((_, index) => {
    const button = desk.button('', () => {
      if (grip) release();
      if (replacing !== undefined && scales.on.includes(index)) {
        replacing = replacing === index ? undefined : index;
        paint();
        return;
      }
      const old = replacing;
      const before = !still && old !== undefined ? cargo(old).getBoundingClientRect() : null;
      const was = scales.load;
      const result = scales.move(index, old);
      replacing = undefined;
      if (result === 'full') {
        audio.play('deny', 0.4);
        return desk.status(s.full, false);
      }
      over = result === 'level' || result === 'heavy';
      if (scales.lastMinutes > 0) lost += desk.fumble(scales.lastMinutes);
      const weight = scales.goods[index]! / shape.heaviest;
      audio.play(result === 'off' ? 'click' : SOUNDS[goods], .35 + .25 * weight, 1.24 - .46 * weight);
      if (!still) {
        speed += 25 * (scales.load - was) / scales.target;
        swaySpeed += (12 + 19 * weight) * (index < scales.goods.length / 2 ? -1 : 1);
      }
      paint();
      if (before && old !== undefined && result !== 'heavy') {
        transfer(old, before, buttons[old]!.querySelector('i')!, true);
        transfer(index, icon.getBoundingClientRect(), cargo(index), false);
      }
      if (result === 'level') {
        audio.play('bolt_seat', 0.5);
        return desk.succeed();
      }
      if (result === 'heavy') {
        const excess = -scales.missing, from = angle, swung = sway;
        let since = 0, landed = false;
        const fall = (dt: number): void => {
          since += dt;
          const after = since - FALL.down, down = Math.min(1, since / FALL.down);
          const bounce = Math.min(1, Math.max(0, after / FALL.bounce)), tip = Math.min(1, Math.max(0, after / FALL.tip));
          angle = from + (GROUND - from) * down * down - 2.6 * Math.sin(bounce * Math.PI) * (1 - bounce);
          sway = swung * (1 - down);
          lay(angle, sway);
          const slid = 1 - (1 - tip) ** 2;
          setSvg(carried, { transform: `translate(${(16 * slid).toFixed(2)} ${(14 * slid).toFixed(2)}) rotate(${(26 * slid).toFixed(2)} 0 ${DROP})` });
          if (landed || after < 0) return;
          landed = true;
          audio.play('crate', 0.8);
          audio.play('thud', 0.6);
        };
        if (still) fall(1);
        button.classList.add('missed-choice');
        return desk.miss(fmt(s.dropped, { n: excess, unit }), bench, { after: fall });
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
    button.addEventListener('keydown', event => {
      if (grip || event.altKey || event.ctrlKey || event.metaKey) return;
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      buttons[(index + step + buttons.length) % buttons.length]!.focus({ preventScroll: true });
    });
    button.addEventListener('focus', () => { if (!grip && button.matches(':focus-visible')) show(index); });
    button.addEventListener('blur', () => { if (!grip) show(); });
    return button;
  });

  // The beam rocks with the change in load. Independently, the hanging pan
  // swings on its ropes from the side the hand came in on.
  let angle = leaning(), speed = 0, sway = 0, swaySpeed = 0;
  const settle = (now: boolean, at = leaning()): void => {
    if (now || still) {
      angle = at;
      speed = sway = swaySpeed = 0;
    }
    lay(angle, sway);
  };
  desk.everyFrame(dt => {
    const rest = leaning();
    for (let left = dt; !still && left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      speed += ((rest - angle) * 114 - speed * 10) * step;
      angle += speed * step;
      swaySpeed -= (sway * 95 + swaySpeed * 6) * step;
      sway += swaySpeed * step;
    }
    settle(false, rest);
  });

  ghost.hidden = true;
  paint();
  settle(true);
  shelf.append(...buttons);
  desk.board.append(bench);
}
