import './ring-board.css';
import { RING_CODES, RING_DIGITS, RING_FUMBLE, RING_RISE, RINGS, RingLock, type RingShape } from '../core/ring-lock';
import type { Rng } from '../core/rng';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { floor, move, painted, shade, view, within } from './scene-parts';
import type { SearchDesk } from './search-desk';
import { RING_BODIES } from './search-props';

const MOST = RINGS * RING_RISE;
/** How much of the shackle comes out of the lock for one mark of play: the strokes painted on its leg. */
const RISE = 2;
/** The windows the rings show through, and the size of a ring: painted into the lock (tools/search_locks.py). */
const WINDOWS = [47, 131, 215] as const;
const RING = { top: 84, width: 80, height: 72, radius: 38 } as const;
const DIGIT_TURN = 2 * Math.PI / RING_DIGITS;
/** The strokes milled into both edges of a ring, over a full turn. */
const MILLING = 48;
/** Where the hand has hold of the shackle, and how the arm comes in over it. */
const GRIP = { x: 250, y: 48 } as const;
const ARM_TURN = -18;
/** The leg that stays in the lock, and that it swings round on once open. */
const LONG_LEG = 41;
/** The lock is painted for a frame it would fill less: how much larger it stands, and how far from the left. */
const SCALE = 1.1;
const LEFT = 14;
const FRAME = { width: 480, height: 168 } as const;
/** Pixels a press may wander and still be a tap. */
const TAP_SLACK = 5;
/** Wheel travel that makes one click. */
const WHEEL_STEP = 60;

interface RingView {
  readonly root: SVGElement;
  /** Draws it with that digit on the mark, anywhere between two of them. */
  turn(digit: number): void;
}

function ringView(at: number): RingView {
  const digits = Array.from({ length: RING_DIGITS }, (_, digit) => {
    const text = svg('text', { class: 'ring-digit' });
    text.textContent = String(digit);
    return text;
  });
  const milling = svg('path', { class: 'ring-milling' });
  const middle = { x: at + RING.width / 2, y: RING.top + RING.height / 2 };
  const root = svg('g', {}, [
    within(at, RING.top, RING.width, RING.height, [painted('ring-part', at, RING.top, RING.width, RING.height), milling, ...digits]),
    svg('rect', { class: 'ring-fault', x: at + 1.5, y: RING.top + 1.5, width: RING.width - 3, height: RING.height - 3, rx: 3 }),
  ]);
  return {
    root,
    turn(shown) {
      digits.forEach((node, digit) => {
        const angle = (digit - shown) * DIGIT_TURN;
        const facing = Math.cos(angle);
        setSvg(node, {
          display: facing > 0.12 ? 'inline' : 'none', opacity: 0.3 + 0.7 * Math.max(0, facing) ** 2,
          transform: `translate(${middle.x} ${(middle.y + RING.radius * Math.sin(angle)).toFixed(2)}) scale(1 ${Math.max(0.01, facing).toFixed(3)})`,
        });
      });
      const strokes: string[] = [];
      for (let i = 0; i < MILLING; i++) {
        const angle = (i / MILLING * RING_DIGITS - shown) * DIGIT_TURN;
        if (Math.cos(angle) < 0.1) continue;
        const y = (middle.y + RING.height / 2 * Math.sin(angle)).toFixed(2);
        strokes.push(`M${at + 1.5} ${y}h6M${at + RING.width - 7.5} ${y}h6`);
      }
      setSvg(milling, { d: strokes.join('') });
    },
  };
}

/** What can be done to a ring: a click either way, and how far a finger leans it between two of them. */
interface Rolling {
  /** Whether the search has begun. Until then a wheel over a ring only scrolls the page: it must not pay for it. */
  readonly begun: () => boolean;
  readonly roll: (by: 1 | -1) => void;
  readonly lean: (part: number) => void;
}

/** Tapped above or below the mark, dragged, wheeled, or rolled with the up and down keys. */
function rollable(button: HTMLButtonElement, { begun, roll, lean }: Rolling): void {
  // The button reaches a little past the ring, which is a third of a turn tall.
  const pitch = (): number => button.getBoundingClientRect().height / 4;
  let start = 0;
  let from: number | null = null;
  let dragged = false;
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    start = from = event.clientY;
    dragged = false;
  });
  button.addEventListener('pointermove', event => {
    if (from === null) return;
    dragged ||= Math.abs(event.clientY - start) > TAP_SLACK;
    if (!dragged) return;
    // It clicks over once it is past half way: pushed up, the next digit follows the finger.
    for (let off = from - event.clientY; Math.abs(off) > pitch() / 2; off = from - event.clientY) {
      const by = off > 0 ? 1 : -1;
      from -= by * pitch();
      roll(by);
    }
    lean((from - event.clientY) / pitch());
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(type, () => {
    from = null;
    lean(0);
  });
  button.addEventListener('click', event => {
    if (dragged && event.detail > 0) return;
    const { top, height } = button.getBoundingClientRect();
    roll(event.detail === 0 || event.clientY > top + height / 2 ? 1 : -1);
  });
  let wheeled = 0;
  button.addEventListener('wheel', event => {
    if (!begun()) return;
    event.preventDefault();
    wheeled += event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1);
    for (; Math.abs(wheeled) >= WHEEL_STEP; wheeled -= Math.sign(wheeled) * WHEEL_STEP) roll(wheeled > 0 ? 1 : -1);
  }, { passive: false });
  button.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    // Every click counts, so a key left down does not go on rolling.
    if (!event.repeat) roll(event.key === 'ArrowUp' ? 1 : -1);
  });
}

/** The ring padlock: roll the rings, watch how far the shackle comes, and pull once all three let it go. */
export function ringBoard(desk: SearchDesk, spot: string, shape: RingShape, rng: Rng): void {
  const s = S().scavenge.rings;
  const lock = new RingLock(rng, shape, RING_CODES[spot]);
  desk.hint(s.hint, fmt(s.allowance, { free: lock.free, duration: durationLabel(RING_FUMBLE.minutesPerClick / 60) }));
  if (desk.resume?.kind === 'rings') lock.resume(desk.resume.digits, desk.resume.clicks);
  let lost = desk.lostBefore;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const views = WINDOWS.map(ringView);
  const shackle = svg('g', {}, [painted('ring-shackle', 28, 34, 262, 112)]);
  const hand = svg('g', {}, [svg('g', { transform: `rotate(${ARM_TURN})` }, [painted('hand-shut', -14, -30, 224, 158)])]);
  const picture = view('ring-picture', [
    ...floor(desk.floor),
    svg('g', { transform: `${move({ x: LEFT, y: FRAME.height * (1 - SCALE) })} scale(${SCALE})` }, [
      svg('g', { transform: 'translate(164 163)' }, [shade(170, 8)]), shackle, hand, painted(RING_BODIES[spot]!, 4, 68, 318, 100), ...views.map(({ root }) => root),
    ]),
  ]);

  const save = (): void => desk.progress({ kind: 'rings', digits: [...lock.digits], clicks: lock.clicks });
  const bar = el('i');
  const track = el('div', { class: 'scene-track' }, [bar]);
  const gauge = el('div', { class: 'scene-gauge ring-gauge' }, [el('span', { text: s.gauge }), track]);
  gauge.setAttribute('role', 'meter');
  gauge.setAttribute('aria-label', s.gauge);
  gauge.setAttribute('aria-valuemin', '0');
  gauge.setAttribute('aria-valuemax', String(MOST));

  // A turn always goes the way the ring was rolled, past 9 and past 0 alike: these are never brought back to 0–9.
  const turned = lock.digits.map(digit => ({ to: digit, at: digit, lean: 0 }));
  let up = lock.rise;
  let opening = 0;
  let open = false;

  const rolls = lock.digits.map((_, ring) => {
    const button = el('button', { class: 'ring-roll' });
    button.setAttribute('role', 'spinbutton');
    button.setAttribute('aria-label', fmt(s.ring, { n: ring + 1 }));
    button.setAttribute('aria-valuemin', '0');
    button.setAttribute('aria-valuemax', String(RING_DIGITS - 1));
    button.style.left = `${(LEFT + WINDOWS[ring]! * SCALE) / FRAME.width * 100}%`;
    button.style.width = `${RING.width * SCALE / FRAME.width * 100}%`;
    rollable(button, {
      begun: () => lock.clicks > 0,
      roll: by => {
        if (!desk.gesture()) return;
        const before = lock.riseOf(ring);
        lock.roll(ring, by);
        turned[ring]!.to += by;
        if (lock.toll > 0) lost += desk.fumble(lock.toll);
        const now = lock.riseOf(ring);
        audio.play('knob', 0.55, 1.2 - 0.05 * now);
        // The deeper the notch, the lower the sound of the shackle coming up into it.
        if (now > before) audio.play('bolt_seat', 0.12 + 0.07 * now, 1.5 - 0.16 * now);
        save();
        tell();
      },
      lean: part => { turned[ring]!.lean = part; },
    });
    return button;
  });
  const neighbours = (event: KeyboardEvent): void => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const from = rolls.indexOf(document.activeElement as HTMLButtonElement);
    if (!step || from < 0) return;
    event.preventDefault();
    rolls[(from + step + RINGS) % RINGS]!.focus();
  };
  const stage = el('div', { class: 'ring-stage' }, [el('div', { class: 'ring-scene' }, rolls)]);
  stage.firstElementChild!.prepend(picture);
  stage.addEventListener('keydown', neighbours);

  const pull = desk.button(s.pull, () => {
    const { jammed } = lock;
    if (!jammed.length) {
      audio.play('unlock');
      open = true;
      return desk.succeed();
    }
    for (const ring of jammed) views[ring]!.root.classList.add('ring-jammed');
    audio.play('bolt_seat', 0.6, 0.6);
    const names = jammed.map(ring => String(ring + 1));
    const last = names.pop()!;
    desk.miss(fmt(s.jammed, { n: jammed.length, list: names.length ? `${names.join(', ')} ${s.and} ${last}` : last }), bench);
  });
  const bench = el('div', { class: 'scene-bench' }, [stage, gauge, pull]);

  const tell = (): void => {
    rolls.forEach((button, ring) => button.setAttribute('aria-valuenow', String(lock.digits[ring])));
    gauge.setAttribute('aria-valuenow', String(lock.rise));
    bar.style.width = `${lock.rise / MOST * 100}%`;
    // Nothing to pull on while a ring still holds fast: a stray press must not cost the search.
    pull.disabled = !lock.gives;
    const clicks = lost > 0 ? fmt(s.fumbled, { n: lock.clicks, duration: durationLabel(lost / 60) }) : fmt(s.clicks, { n: lock.clicks, free: lock.free });
    desk.status(`${clicks} · ${fmt(s.rise, { n: lock.rise, total: MOST })}`, lost > 0);
  };
  const draw = (): void => {
    turned.forEach(({ at }, ring) => views[ring]!.turn(at));
    // Free, it jumps clear of the hand and swings round on its long leg.
    const swung = 1 - 0.62 * opening;
    const lifted = RISE * up + 9 * Math.min(1, opening * 3);
    setSvg(shackle, { transform: `${move({ x: LONG_LEG * (1 - swung), y: -lifted })} scale(${swung.toFixed(3)} 1)` });
    setSvg(hand, { transform: move({ x: GRIP.x, y: GRIP.y - lifted }) });
  };
  desk.everyFrame(dt => {
    const settled = still ? 1 : 1 - Math.exp(-dt * 22);
    for (const ring of turned) ring.at += (ring.to + ring.lean - ring.at) * settled;
    up += (lock.rise - up) * settled;
    if (open) opening = Math.min(1, opening + dt / 0.4);
    draw();
  });
  tell();
  draw();
  desk.board.append(bench);
}
