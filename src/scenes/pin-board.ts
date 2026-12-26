import './pin-board.css';
import { PIN_FUMBLE, PinLock, type PinEvent, type PinShape } from '../core/pin-lock';
import type { Rng } from '../core/rng';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { holdByButton, holdInPicture, showHeld } from './hold';
import { move, painted, pointIn, setting, shade, view, within, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';
import { PIN_BODIES } from './search-props';

/** Inside the cutaway, painted into the lock (tools/search_locks.py): the bores, the barrel's edge, the way in for the wire. */
const BORE = { top: 12, foot: 106, width: 22 } as const;
const WINDOW = { left: 98, right: 338, middle: 219 } as const;
const EDGE = 84;
/** How far up a pin goes, and where its tip hangs before that. */
const TRAVEL = 44;
const TIP = 148;
const PIN = { width: 18, longest: 64, driver: 26 } as const;
/** A deliberate upward drag takes over from the timed push. Allow room to feel the edge on small screens. */
const DRAG = { slack: 6, travel: 112 } as const;
const FINE_STEP = 1 / 16;
/** Pins stand this far apart, or as far as the window lets the most of them. */
const APART = 52;
/** Where the wire comes from, out of the picture, and where it goes in. */
const OUTSIDE: Point = { x: 494, y: 112 };
const MOUTH: Point = { x: 346, y: 151 };
/** The barrel shuts on a pin again and again: how often it shivers, and for how long. Whoever watches knows which one. */
const SHIVER = { every: 2.2, seconds: 0.45 } as const;

/** Each half-turn catches the light on the way across and falls into shadow on its return. */
function coil(): { root: SVGElement; compress(foot: number): void } {
  const back = svg('path', { class: 'pin-spring-back' });
  const front = svg('path', { class: 'pin-spring' });
  const glint = svg('path', { class: 'pin-spring-glint', transform: 'translate(0 -.5)' });
  let last = 0;
  return {
    root: svg('g', { class: 'pin-coil' }, [back, front, glint]),
    compress(foot) {
      if (foot === last) return;
      last = foot;
      const turns = 5;
      const half = (foot - BORE.top) / (turns * 2);
      const d = Array.from({ length: turns }, (_, i) => {
        const y = BORE.top + i * 2 * half;
        return `M-7 ${y.toFixed(1)}c0 3 14 ${(half - 3).toFixed(1)} 14 ${half.toFixed(1)}`;
      }).join('');
      setSvg(back, { d, transform: `translate(0 ${half.toFixed(1)}) scale(-1 1)` });
      setSvg(front, { d });
      setSvg(glint, { d });
    },
  };
}

interface PinView {
  readonly root: SVGElement;
  readonly x: number;
  /** `up` is how far up the brass pin stands, `foot` where the steel one above it rests. */
  draw(up: number, foot: number, shiver: number): void;
}

function pinView(x: number, cut: number, play: number): PinView {
  // Every tip hangs level: what differs is how long the pin is, so how far its cut is from the edge.
  const length = TIP - EDGE - cut * TRAVEL;
  const band = play * TRAVEL;
  const key = svg('g', { class: 'pin-body' }, [
    within(-PIN.width / 2, TIP - length, PIN.width, length, [painted('pin-key', -PIN.width / 2, TIP - PIN.longest, PIN.width, PIN.longest)]),
    svg('path', { class: 'pin-cut', d: `M${-PIN.width / 2} ${TIP - length}h${PIN.width}` }),
  ]);
  const driver = painted('pin-driver', -PIN.width / 2, -PIN.driver, PIN.width, PIN.driver);
  const spring = coil();
  const root = svg('g', { class: 'pin-column', transform: move({ x, y: 0 }) }, [
    svg('rect', { class: 'pin-bore', x: -BORE.width / 2, y: BORE.top, width: BORE.width, height: BORE.foot - BORE.top }),
    svg('rect', { class: 'pin-band', x: -BORE.width / 2, y: EDGE - band, width: BORE.width, height: band }),
    spring.root, driver, key,
    svg('path', { class: 'pin-edge', d: `M${-BORE.width / 2} ${EDGE}h${BORE.width}` }),
    svg('path', { class: 'pin-sights', transform: `translate(0 ${EDGE - band / 2})`, d: 'M-19 -5l7 5 -7 5Z M19 -5l-7 5 7 5Z' }),
  ]);
  return {
    root, x,
    draw(up, foot, shiver) {
      setSvg(key, { transform: move({ x: shiver, y: -up * TRAVEL }) });
      setSvg(driver, { transform: move({ x: shiver, y: foot }) });
      spring.compress(foot - PIN.driver);
    },
  };
}

/** The lock and a wire: push up the pin that is pinched, and let go of it with its cut at the edge of the barrel. */
export function pinBoard(desk: SearchDesk, spot: string, shape: PinShape, rng: Rng): void {
  const s = S().scavenge.pins;
  const lock = new PinLock(rng, shape);
  desk.hint(s.hint, fmt(s.allowance, { free: lock.free, duration: durationLabel(PIN_FUMBLE.minutesPerPush / 60) }));
  if (desk.resume?.kind === 'pins') lock.resume(desk.resume.held, desk.resume.height, desk.resume.pushes);
  let lost = desk.lostBefore;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const apart = Math.min(APART, (WINDOW.right - WINDOW.left - 24) / shape.pins);
  const columns = lock.cuts.map((cut, pin) => pinView(WINDOW.middle + (pin - (shape.pins - 1) / 2) * apart, cut, shape.play));
  const shackle = svg('g', {}, [painted('pin-shackle', 4, 24, 90, 120)]);
  const strandPaths = () => ['pin-wire-ink', 'pin-wire', 'pin-wire-glint'].map(name => svg('path', { class: name }));
  const wire = strandPaths();
  const broken = strandPaths();
  const picture = view('pin-scene', [svg('g', {}, [
    ...setting(desk.room, desk.floor), svg('g', { transform: 'translate(190 164)' }, [shade(180, 8)]), shackle, painted(PIN_BODIES[spot]!, 72, 2, 268, 164),
    svg('rect', { class: 'pin-band pin-band-shell', x: WINDOW.left, y: EDGE - shape.play * TRAVEL, width: WINDOW.right - WINDOW.left, height: shape.play * TRAVEL }),
    svg('path', { class: 'pin-line', d: `M${WINDOW.left} ${EDGE}H${WINDOW.right}` }),
    ...columns.map(({ root }) => root), ...broken, ...wire,
  ])]);

  const buttons = columns.map((_, pin) => el('button', { class: 'salvage-piece', text: String(pin + 1) }));
  const row = el('div', { class: 'pin-row' }, [el('span', { text: s.push }), ...buttons]);
  const bench = el('div', { class: 'scene-bench' }, [row]);
  bench.prepend(picture);

  const save = (): void => {
    const next = lock.pinched;
    if (next !== undefined) desk.progress({ kind: 'pins', held: lock.held, height: lock.heights[next]!, pushes: lock.pushes });
  };
  const tell = (): void => {
    buttons.forEach((button, pin) => {
      const holds = lock.holds(pin);
      button.classList.toggle('pin-set', holds);
      button.setAttribute('aria-disabled', String(holds));
      // What the eye reads off the picture: which one stands higher than the others, and which are done with.
      button.setAttribute('aria-label', fmt(holds ? s.placed : pin === lock.pinched ? s.pinched : s.pin, { n: pin + 1 }));
    });
    if (lock.pushing === lock.pinched && lock.heights[lock.pushing]! >= lock.cuts[lock.pushing]!) {
      return desk.status(fmt(s.release, { n: lock.pushing + 1 }), false);
    }
    const pushes = lost > 0 ? fmt(s.fumbled, { n: lock.pushes, duration: durationLabel(lost / 60) }) : fmt(s.pushes, { n: lock.pushes, free: lock.free });
    desk.status(`${pushes} · ${fmt(s.set, { n: lock.held, total: shape.pins })}`, lost > 0);
  };

  /** How far up each brass pin is drawn: one that holds drops back down, and leaves the steel one above the edge. */
  const ups = lock.heights.map((height, pin) => lock.holds(pin) ? 0 : height);
  let sinceShut: number = SHIVER.every - 0.7;
  let time = 0;
  let last = shape.pins - 1;
  let open = 0;
  let opened = false;
  let snapped = false;
  let tip: Point = { x: columns[last]!.x, y: TIP + 5 };
  const strand = (lines: readonly SVGElement[], d: string): void => { for (const line of lines) setSvg(line, { d }); };
  const draw = (): void => {
    columns.forEach((column, pin) => {
      const height = lock.heights[pin]!;
      const into = sinceShut % SHIVER.every;
      const shivers = pin === lock.pinched && lock.pushing !== pin && into < SHIVER.seconds;
      column.draw(ups[pin]!, EDGE + (lock.cuts[pin]! - height) * TRAVEL, shivers && !still ? 1.6 * (1 - into / SHIVER.seconds) * Math.sin(time * 85) : 0);
      column.root.classList.toggle('pin-shivers', shivers);
      column.root.classList.toggle('pin-held', lock.holds(pin));
      column.root.classList.toggle('pin-pressed', pin === lock.pushing);
      column.root.classList.toggle('pin-level', height >= lock.cuts[pin]! && (pin === lock.pinched || lock.holds(pin)));
    });
    const { x, y } = tip;
    const hook = `L${(x + 13).toFixed(1)} ${(y + 5).toFixed(1)}Q${(x + 2).toFixed(1)} ${(y + 7).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    if (snapped) {
      strand(broken, `M${(x + 30).toFixed(1)} ${(y + 9).toFixed(1)}${hook}`);
      strand(wire, `M${OUTSIDE.x} ${OUTSIDE.y}Q${MOUTH.x + 40} ${MOUTH.y - 6} ${MOUTH.x - 12} ${MOUTH.y - 8}`);
    } else strand(wire, `M${OUTSIDE.x} ${OUTSIDE.y}Q${MOUTH.x + 40} ${MOUTH.y} ${MOUTH.x} ${MOUTH.y}${hook}`);
    // The lock lies on its side: open, the shackle springs out to the left.
    setSvg(shackle, { transform: move({ x: -15 * Math.min(1, open * 1.6), y: 0 }) });
  };

  let drag: { id: number; y: number; start: number } | null = null;
  const take = (pin: number): void => {
    if (lock.pushing !== null || lock.holds(pin) || !desk.gesture()) return;
    lock.push(pin);
    last = pin;
    if (lock.toll > 0) lost += desk.fumble(lock.toll);
    showHeld(buttons[pin]!, true);
    audio.play('knob', 0.35, 1.3);
    save();
    tell();
  };
  const letGo = (): void => {
    drag = null;
    const pin = lock.pushing;
    if (pin === null) return;
    showHeld(buttons[pin]!, false);
    const events = lock.release();
    if (events.includes('set')) {
      audio.play('bolt_seat', 0.5, 1.05);
      sinceShut = 0;
    }
    tell();
    if (events.includes('open')) {
      audio.play('unlock');
      opened = true;
      return desk.succeed();
    }
    save();
  };
  buttons.forEach((button, pin) => {
    showHeld(button, false);
    holdByButton(button, { held: () => !drag && lock.pushing === pin, take: () => take(pin), letGo });
    button.addEventListener('keydown', event => {
      if (event.key !== 'ArrowUp' || lock.pushing !== pin) return;
      event.preventDefault();
      if (!event.repeat) advance(0, lock.lift(FINE_STEP));
    });
  });
  holdInPicture(picture, event => {
    if (lock.pushing !== null) return;
    const { x } = pointIn(picture, event);
    take(columns.reduce((nearest, column, pin) => Math.abs(column.x - x) < Math.abs(columns[nearest]!.x - x) ? pin : nearest, 0));
    if (lock.pushing !== null) drag = { id: event.pointerId, y: event.clientY - DRAG.slack, start: lock.heights[lock.pushing]! };
  }, () => { if (drag) letGo(); });
  picture.addEventListener('pointermove', event => {
    const pointer = event as PointerEvent;
    if (!drag || pointer.pointerId !== drag.id || lock.pushing === null) return;
    const aim = drag.start + (drag.y - pointer.clientY) / DRAG.travel;
    const lift = aim - lock.heights[lock.pushing]!;
    if (lift > 0) advance(0, lock.lift(lift));
  });
  desk.onPause(letGo);

  const advance = (dt: number, events: readonly PinEvent[]): void => {
    time += dt;
    sinceShut += dt;
    if (opened) open = Math.min(1, open + dt / 0.3);
    lock.heights.forEach((height, pin) => { ups[pin] = lock.holds(pin) ? Math.max(0, ups[pin]! - dt * 5) : height; });
    const target = { x: columns[last]!.x, y: TIP - ups[last]! * TRAVEL + (lock.pushing === last || snapped ? 1 : 6) };
    const near = still || dt === 0 ? 1 : 1 - Math.exp(-dt * 26);
    tip = { x: tip.x + (target.x - tip.x) * near, y: tip.y + (target.y - tip.y) * near };
    for (const event of events) {
      if (event === 'level') {
        audio.play('bolt_seat', 0.4, 1.7);
        tell();
      } else if (event === 'top') audio.play('relay_spring', 0.35, 1.2);
      else if (event === 'snapped') {
        snapped = true;
        showHeld(buttons[last]!, false);
        draw();
        audio.play('chain_snap', 0.6, 1.3);
        return desk.miss(fmt(s.snapped, { n: last + 1 }), bench);
      }
    }
    draw();
  };
  desk.everyFrame(dt => advance(dt, lock.update(dt)));
  tell();
  draw();
  desk.board.append(bench);
}
