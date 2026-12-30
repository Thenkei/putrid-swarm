import { calmMotion } from '../engine/motion';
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
const DRAG = { slack: 6, travel: 112, braced: 184 } as const;
/** A sideways feel should not become a paid push just from a wandering thumb. */
const ENGAGE = 20;
const FINE_STEP = 1 / 16;
/** Pins stand this far apart, or as far as the window lets the most of them. */
const APART = 52;
/** Where the wire comes from, out of the picture, and where it goes in. */
const OUTSIDE: Point = { x: 494, y: 112 };
const MOUTH: Point = { x: 346, y: 151 };
/** Tape wound round the long arm of the pick travels twice as far as the hidden tip. */
const WRAP = { x: 416, travel: TRAVEL * 2 } as const;
/**
 * The wire breaks under the pin: how long the pin stays up before its spring drives it down (seconds), what the end left
 * in the lock measures, and where the arm comes to rest once it has done quivering.
 */
const BREAK = { holds: .1, drops: .09, hook: 30, rest: { wrap: 126, x: MOUTH.x - 12, y: MOUTH.y - 8 } } as const;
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
    // The last few millimetres are polished where the missing key dragged past.
    svg('path', { class: 'pin-scuff', d: `M-7 ${TIP - 11}l5 1 4 -1m-8 4 3 1 5 -1m-7 3 5 1` }),
    svg('path', { class: 'pin-contact', d: `M-13 ${TIP - 8}l6 4m15 -1 5 -4m-15 6 3 1 3 -2` }),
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
  const still = calmMotion();

  const apart = Math.min(APART, (WINDOW.right - WINDOW.left - 24) / shape.pins);
  const columns = lock.cuts.map((cut, pin) => pinView(WINDOW.middle + (pin - (shape.pins - 1) / 2) * apart, cut, shape.play));
  const shackle = svg('g', {}, [painted('pin-shackle', 4, 24, 90, 120)]);
  const strandPaths = () => ['pin-wire-ink', 'pin-wire', 'pin-wire-glint'].map(name => svg('path', { class: name }));
  const wire = strandPaths();
  const broken = strandPaths();
  const tape = svg('g', { class: 'pin-wrap' }, [
    svg('path', { class: 'pin-wrap-back', d: 'M-14 -5L-7 -6 15 -5 14 5 -11 6 -14 4Z' }),
    svg('path', { class: 'pin-wrap-fold', d: 'M-9 -5l4 10M-2 -5l4 10M6 -5l4 10' }),
    svg('path', { class: 'pin-wrap-glint', d: 'M-12 -3h7m3 -.5h8m2 0h5' }),
    svg('path', { class: 'pin-sweep', d: 'M-23 0l6 -6m-6 6 6 6M-32 0l6 -6m-6 6 6 6' }),
  ]);
  // Show the sweep from the taped end across the full width of the
  // barrel, independent of how many pins it has or which one binds.
  const sweepMark = svg('path', {
    class: 'pin-rub', transform: move({ x: WRAP.x, y: OUTSIDE.y }),
    d: 'M-11 -9Q0 -13 12 -9M-6 12Q-16 13 -26 24M-31 29Q-47 47 -74 48M-85 49L-107 50M-120 50L-150 49M-166 50L-189 50M-207 49L-228 50M-243 49L-267 49M-277 50L-302 49M-294 44L-305 49L-296 53M-300 50L-284 51',
  });
  const witness = svg('g', { class: 'pin-witness', transform: move({ x: WRAP.x, y: EDGE }) }, [
    svg('rect', { x: -40, y: -shape.play * WRAP.travel, width: 80, height: shape.play * WRAP.travel }),
    svg('path', { d: 'M-43 0h26M17 0h24m-76 -4l5 4 -5 4M35 -4l-5 4 5 4' }),
  ]);
  const picture = view('pin-scene', [svg('g', {}, [
    ...setting(desk.room, desk.floor), svg('g', { transform: 'translate(190 164)' }, [shade(180, 8)]), shackle, painted(PIN_BODIES[spot]!, 72, 2, 268, 164),
    svg('rect', { class: 'pin-band pin-band-shell', x: WINDOW.left, y: EDGE - shape.play * TRAVEL, width: WINDOW.right - WINDOW.left, height: shape.play * TRAVEL }),
    svg('path', { class: 'pin-line', d: `M${WINDOW.left} ${EDGE}H${WINDOW.right}` }),
    ...columns.map(({ root }) => root), witness, ...broken, ...wire, tape, sweepMark,
  ])]);

  const buttons = columns.map((_, pin) => el('button', { class: 'salvage-piece', text: String(pin + 1) }));
  const row = el('div', { class: 'pin-row' }, [el('span', { text: s.push }), ...buttons]);
  const bench = el('div', { class: 'scene-bench' }, [row]);
  bench.prepend(picture);

  const save = (): void => {
    const next = lock.pinched;
    if (next !== undefined) desk.progress({ kind: 'pins', held: lock.held, height: lock.heights[next]!, pushes: lock.pushes });
  };
  let braced = false;
  let probe: number | null = null;
  let sweep: { id: number; y: number } | null = null;
  const tell = (): void => {
    buttons.forEach((button, pin) => {
      const holds = lock.holds(pin);
      button.classList.toggle('pin-feeling', pin === probe);
      button.classList.toggle('pin-set', holds);
      button.setAttribute('aria-disabled', String(holds));
      // What the eye reads off the picture: which one stands higher than the others, and which are done with.
      button.setAttribute('aria-label', fmt(holds ? s.placed : pin === lock.pinched ? s.pinched : s.pin, { n: pin + 1 }));
    });
    if (probe !== null) {
      const feel = lock.contact(probe);
      const caught = sweep ? s.catches : s.keyCatch;
      return desk.status(fmt(feel === 'binding' ? caught : feel === 'loose' ? s.spring : s.placed, { n: probe + 1 }), false);
    }
    if (sweep) return desk.status(s.feel, false);
    if (!lock.pushes) return desk.status(s.start, false);
    if (lock.pushing !== null) {
      if (lock.pushing !== lock.pinched) return desk.status(fmt(s.loose, { n: lock.pushing + 1 }), false);
      if (lock.heights[lock.pushing]! >= lock.cuts[lock.pushing]!) return desk.status(fmt(s.release, { n: lock.pushing + 1 }), false);
      if (braced) return desk.status(s.braced, false);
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
  /** Seconds since the wire broke, or null while it holds. */
  let broke: number | null = null;
  /** How high the tape stood on the last frame drawn before that. */
  let wrapped: number = OUTSIDE.y;
  /** The hook can rock a loose pin through a short stroke without lifting its neighbour. */
  const give = (pin: number) => pin === probe && lock.contact(pin) === 'loose' ? Math.min(9, (1 - ups[pin]!) * TRAVEL) : 0;
  let tip: Point = { x: columns[last]!.x, y: TIP + 5 };
  const strand = (lines: readonly SVGElement[], d: string): void => { for (const line of lines) setSvg(line, { d }); };
  const draw = (): void => {
    const sunk = broke === null ? 0 : Math.min(1, Math.max(0, broke - BREAK.holds) / BREAK.drops);
    columns.forEach((column, pin) => {
      const height = lock.heights[pin]! * (pin === last ? 1 - sunk : 1);
      const into = sinceShut % SHIVER.every;
      const shivers = probe === null && pin === lock.pinched && lock.pushing !== pin && into < SHIVER.seconds;
      const lift = give(pin);
      column.draw((broke !== null && pin === last ? height : ups[pin]!) + lift / TRAVEL, EDGE + (lock.cuts[pin]! - height) * TRAVEL - lift, shivers && !still ? 1.6 * (1 - into / SHIVER.seconds) * Math.sin(time * 85) : 0);
      column.root.classList.toggle('pin-feeling', pin === probe);
      column.root.classList.toggle('pin-caught', pin === probe && pin === lock.pinched);
      column.root.classList.toggle('pin-shivers', shivers);
      column.root.classList.toggle('pin-held', lock.holds(pin));
      column.root.classList.toggle('pin-pressed', pin === lock.pushing);
      column.root.classList.toggle('pin-level', height >= lock.cuts[pin]! && (pin === lock.pinched || lock.holds(pin)));
    });
    const { x } = tip, y = tip.y + sunk * ups[last]! * TRAVEL;
    const hook = `L${(x + 13).toFixed(1)} ${(y + 5).toFixed(1)}Q${(x + 2).toFixed(1)} ${(y + 7).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    // The chalk on the bench and the wrap stay visible even when a thumb covers the cut.
    const binding = lock.pushing === lock.pinched;
    const gap = lock.cuts[last]! - lock.heights[last]!;
    const recoil = broke === null ? 0 : 1 - Math.exp(-15 * broke), quiver = broke === null ? 0 : 12 * Math.exp(-5 * broke) * Math.sin(44 * broke);
    const wrap = broke !== null ? wrapped + (BREAK.rest.wrap - wrapped) * recoil + quiver * .4 : binding ? EDGE + gap * WRAP.travel : OUTSIDE.y;
    setSvg(witness, { display: binding ? 'inline' : 'none' });
    tape.classList.toggle('pin-aligned', binding && gap <= 0);
    tape.classList.toggle('pin-braced', braced);
    tape.classList.toggle('pin-idle', !sweep && probe === null && lock.pushing === null && !opened && broke === null);
    setSvg(tape, { transform: move({ x: WRAP.x, y: wrap }) });
    const mouth = MOUTH.y + (BREAK.rest.y - MOUTH.y) * recoil + quiver * .6;
    const arm = `M${OUTSIDE.x} ${(wrap - 7).toFixed(1)}L${WRAP.x} ${wrap.toFixed(1)}C${WRAP.x - 32} ${wrap.toFixed(1)} ${MOUTH.x + 36} ${mouth.toFixed(1)} ${MOUTH.x} ${mouth.toFixed(1)}`;
    if (broke === null) {
      wrapped = wrap;
      strand(wire, arm + hook);
    } else {
      const from = { x: x + BREAK.hook + 10, y: y + 10 };
      strand(broken, `M${(x + BREAK.hook).toFixed(1)} ${(y + 9).toFixed(1)}${hook}`);
      strand(wire, `${arm}L${(from.x + (BREAK.rest.x - from.x) * recoil).toFixed(1)} ${(from.y + (BREAK.rest.y - from.y) * recoil + quiver).toFixed(1)}`);
    }
    // The lock lies on its side: open, the shackle springs out to the left.
    setSvg(shackle, { transform: move({ x: -15 * Math.min(1, open * 1.6), y: 0 }) });
  };

  let drag: { id: number; y: number; start: number } | null = null;
  const feel = (pin: number | null): void => {
    if (pin === probe) return;
    probe = pin;
    if (pin !== null) {
      last = pin;
      const contact = lock.contact(pin);
      if (contact === 'binding') audio.play('bolt_seat', .36, .86);
      if (contact === 'loose') audio.play('relay_spring', .17, 1.4);
    }
    tell();
  };
  const take = (pin: number): void => {
    if (sweep || lock.pushing !== null || lock.holds(pin) || !desk.gesture()) return;
    probe = null;
    lock.push(pin);
    last = pin;
    if (lock.toll > 0) lost += desk.fumble(lock.toll);
    showHeld(buttons[pin]!, true);
    audio.play('knob', 0.35, 1.3);
    save();
    tell();
  };
  const brace = (): void => {
    if (braced || !lock.brace()) return;
    braced = true;
    audio.play('knob', 0.26, 0.8);
    tell();
  };
  const letGo = (): void => {
    drag = null;
    if (sweep || probe !== null) {
      sweep = null;
      probe = null;
      tell();
    }
    braced = false;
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
    button.addEventListener('blur', () => { if (!sweep && probe === pin) feel(null); });
    button.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight');
    button.addEventListener('keydown', event => {
      if (!sweep && lock.pushing === null && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        const next = (pin + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next]!.focus({ preventScroll: true });
        feel(next);
        return;
      }
      if (lock.pushing !== pin || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === 'ArrowDown') brace();
      else advance(0, lock.lift(FINE_STEP));
    });
  });
  const nearest = (x: number): number => columns.reduce((best, column, pin) =>
    Math.abs(column.x - x) < Math.abs(columns[best]!.x - x) ? pin : best, 0);
  holdInPicture(picture, event => {
    if (lock.pushing !== null) return;
    const { x } = pointIn(picture, event);
    if (x >= MOUTH.x) {
      if (opened || broke !== null) return;
      sweep = { id: event.pointerId, y: event.clientY };
      probe = null;
      tell();
      return;
    }
    take(nearest(x));
    if (lock.pushing !== null) drag = { id: event.pointerId, y: event.clientY, start: lock.heights[lock.pushing]! };
  }, () => { if (drag || sweep) letGo(); });
  picture.addEventListener('pointermove', event => {
    const pointer = event as PointerEvent;
    if (sweep && pointer.pointerId === sweep.id) {
      const { x } = pointIn(picture, pointer);
      const pin = x >= WINDOW.left && x <= WINDOW.right ? nearest(x) : null;
      // Only a lift made after arriving under the chosen pin is a push.
      if (pin !== probe) sweep.y = pointer.clientY;
      feel(pin);
      sweep.y = Math.max(sweep.y, pointer.clientY);
      if (pin === null || lock.holds(pin) || sweep.y - pointer.clientY < ENGAGE) return;
      sweep = null;
      take(pin);
      if (lock.pushing !== null) {
        brace();
        drag = { id: pointer.pointerId, y: pointer.clientY, start: lock.heights[pin]! };
      }
      return;
    }
    if (!drag || pointer.pointerId !== drag.id || lock.pushing === null) return;
    // Ease down to rest against the barrel at the height already reached. From
    // here the longer stroke lets a shaky hand work up to the edge in stages.
    if (pointer.clientY > drag.y + (braced ? 0 : DRAG.slack)) {
      brace();
      if (braced) {
        drag.y = pointer.clientY;
        drag.start = lock.heights[lock.pushing]!;
      }
      return;
    }
    const aim = drag.start + (drag.y - pointer.clientY - DRAG.slack) / (braced ? DRAG.braced : DRAG.travel);
    const lift = aim - lock.heights[lock.pushing]!;
    if (lift > 0) advance(0, lock.lift(lift));
  });
  desk.onPause(letGo);

  const advance = (dt: number, events: readonly PinEvent[]): void => {
    time += dt;
    sinceShut += dt;
    if (opened) open = Math.min(1, open + dt / 0.3);
    lock.heights.forEach((height, pin) => { ups[pin] = lock.holds(pin) ? Math.max(0, ups[pin]! - dt * 5) : height; });
    const target = { x: columns[last]!.x, y: TIP - ups[last]! * TRAVEL - give(last) + (probe !== null || lock.pushing === last || broke !== null ? 1 : 6) };
    const near = still || dt === 0 ? 1 : 1 - Math.exp(-dt * 26);
    tip = { x: tip.x + (target.x - tip.x) * near, y: tip.y + (target.y - tip.y) * near };
    for (const event of events) {
      if (event === 'level') {
        audio.play('bolt_seat', 0.4, 1.7);
        tell();
      } else if (event === 'top') audio.play('relay_spring', 0.35, 1.2);
      else if (event === 'snapped') {
        // Turned down, the arm is already where it comes to rest.
        broke = still ? 9 : 0;
        showHeld(buttons[last]!, false);
        // « Lâchez ! » has nothing left to say.
        tell();
        draw();
        audio.play('chain_snap', 0.6, 1.3);
        return desk.miss(fmt(s.snapped, { n: last + 1 }), bench, {
          after: dt => {
            if (broke! < BREAK.holds && broke! + dt >= BREAK.holds) audio.play('relay_spring', 0.4, 1.1);
            broke! += dt;
            draw();
          },
          before: () => { broke = 0; draw(); },
        });
      }
    }
    draw();
  };
  desk.everyFrame(dt => advance(dt, lock.update(dt)));
  tell();
  draw();
  desk.board.append(bench);
}
