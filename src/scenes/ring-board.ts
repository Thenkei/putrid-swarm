import './ring-board.css';
import { RING_CODES, RING_DIGITS, RING_FUMBLE, RING_RISE, RINGS, RingLock, type RingShape, type RingWear } from '../core/ring-lock';
import type { Rng } from '../core/rng';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { move, painted, setting, shade, view, within } from './scene-parts';
import type { SearchDesk } from './search-desk';
import { RING_BODIES } from './search-props';

const MOST = RINGS * RING_RISE;
/** How much of the shackle comes out of the lock for one mark of play: the strokes painted on its leg. */
const RISE = 2;
/** The windows the rings show through, and the size of a ring: painted into the lock (tools/search_locks.py). */
const WINDOWS = [47, 131, 215] as const;
const RING = { top: 83, width: 80, height: 72, radius: 40 } as const;
const DIGIT_TURN = 2 * Math.PI / RING_DIGITS;
/** The strokes milled into both edges of a ring, over a full turn. */
const MILLING = 48;
/** The leg that stays in the lock, and that it swings round on once open. */
const LONG_LEG = 41;
/** The lock is painted for a frame it would fill less: how much larger it stands, and how far from the left to be in the middle. */
const SCALE = 1.1;
const LEFT = 61;
const FRAME = { width: 480, height: 168 } as const;
/** Pixels a press may wander and still be a tap. */
const TAP_SLACK = 5;
/** A deliberate sideways wipe. Once it starts, no amount of slipping up or down can buy a click. */
const RUB = 18;
/** A tug short of this many screen pixels only tests the play in each wheel. */
const TUG = 34;
/** Wheel travel that makes one click. */
const WHEEL_STEP = 60;

interface RingView {
  readonly root: SVGElement;
  test(digit: number, rise: number, previous: boolean, next: boolean): void;
  rub(digit: number, previous: RingWear, next: RingWear): void;
  clear(): void;
  /** Draws it with that digit on the mark, anywhere between two of them. */
  turn(digit: number): void;
}

function ringView(at: number): RingView {
  const digits = Array.from({ length: RING_DIGITS }, (_, digit) => {
    const text = svg('text', { class: 'ring-digit' });
    text.textContent = String(digit);
    // Two short cuts travel with the number and line up with the pointers on the case.
    // Two uneven cuts, picked out by a thin bright lip on the polished side.
    const scar = (d: string) => svg('g', { class: 'ring-scar' }, [
      svg('path', { class: 'ring-groove', d }), svg('path', { class: 'ring-lip', d, transform: 'translate(0 1.2)' }),
    ]);
    return svg('g', {}, [
      svg('path', { class: 'ring-index', d: 'M-28 0h11M17 0h11' }),
      scar('M-28 7L-26 -2L-22 -8M17 7L20 -2L21 -7'),
      scar('M-20 6L-18 2L-15 -8M24 7L27 -1L28 -7'), text,
    ]);
  });
  const milling = svg('path', { class: 'ring-milling' });
  const middle = { x: at + RING.width / 2, y: RING.top + RING.height / 2 };
  let last: number | undefined;
  const marks = Array.from({ length: RING_RISE }, (_, i) =>
    svg('rect', { x: middle.x + [-29, -21, 15, 23][i]!, y: middle.y - 5, width: 6, height: 10, rx: 1.5 }));
  const root = svg('g', {}, [
    within(at, RING.top, RING.width, RING.height, [painted('ring-part', at, RING.top, RING.width, RING.height), milling, ...digits]),
    svg('g', { class: 'ring-marks' }, marks),
    svg('rect', { class: 'ring-fault', x: at + 1.5, y: RING.top + 1.5, width: RING.width - 3, height: RING.height - 3, rx: 3 }),
  ]);
  return {
    root,
    rub(digit, previous, next) {
      root.classList.add('ring-rubbed');
      digits.forEach((node, i) => {
        const distance = (i - digit + RING_DIGITS) % RING_DIGITS;
        const wear = distance === RING_DIGITS - 1 ? previous : distance === 1 ? next : 'plain';
        node.classList.toggle('ring-single', wear === 'single');
        node.classList.toggle('ring-paired', wear === 'paired');
      });
    },
    clear() { root.classList.remove('ring-rubbed'); },
    test(digit, rise, previous, next) {
      marks.forEach((mark, i) => mark.classList.toggle('ring-gives', i < rise));
      digits.forEach((node, i) => {
        const distance = (i - digit + RING_DIGITS) % RING_DIGITS;
        node.classList.toggle('ring-near', (distance === RING_DIGITS - 1 && previous) || (distance === 1 && next));
      });
    },
    turn(shown) {
      if (shown === last) return;
      last = shown;
      digits.forEach((node, digit) => {
        const angle = (digit - shown) * DIGIT_TURN;
        const facing = Math.cos(angle);
        setSvg(node, {
          // Foreshorten the neighbours so their ink never runs into the selected digit.
          display: facing > 0.35 ? 'inline' : 'none', opacity: Math.max(0, facing) ** 3,
          transform: `translate(${middle.x} ${(middle.y + RING.radius * Math.sin(angle)).toFixed(2)}) scale(1 ${(facing ** 2).toFixed(3)})`,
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
  readonly tension: () => boolean;
  readonly rub: () => void;
  readonly roll: (by: 1 | -1, shift: boolean) => void;
  readonly lean: (part: number) => void;
}

/** Tapped above or below the mark, dragged, wheeled, or rolled with the up and down keys. */
function rollable(button: HTMLButtonElement, { begun, tension, roll, lean, rub }: Rolling): void {
  // The button reaches a little past the ring, which is a third of a turn tall.
  const pitch = (): number => button.getBoundingClientRect().height / 4;
  let start = 0;
  let from: number | null = null;
  let pointer: number | null = null;
  let dragged = false;
  let across = false, rubbed = false, startX = 0;
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointer !== null || (!event.isPrimary && !tension())) return;
    button.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    start = from = event.clientY;
    startX = event.clientX;
    dragged = across = rubbed = false;
  });
  button.addEventListener('pointermove', event => {
    if (from === null || pointer !== event.pointerId) return;
    const dx = Math.abs(event.clientX - startX), dy = Math.abs(event.clientY - start);
    if (!dragged && Math.max(dx, dy) > TAP_SLACK) {
      dragged = true;
      across = dx > dy;
    }
    if (!dragged) return;
    if (across) {
      if (!rubbed && dx >= RUB) {
        rubbed = true;
        rub();
      }
      return;
    }
    // It clicks over once it is past half way: pushed up, the next digit follows the finger.
    for (let off = from - event.clientY; Math.abs(off) > pitch() / 2; off = from - event.clientY) {
      const by = off > 0 ? 1 : -1;
      from -= by * pitch();
      roll(by, event.shiftKey);
    }
    lean((from - event.clientY) / pitch());
  });
  const tap = (event: MouseEvent): void => {
    const { top, height } = button.getBoundingClientRect();
    roll(event.clientY > top + height / 2 ? 1 : -1, event.shiftKey);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(type, event => {
    if (pointer !== event.pointerId) return;
    // A second finger can turn a ring while the first holds the shackle. It gets no native click.
    if (type === 'pointerup' && !event.isPrimary && !dragged) tap(event);
    pointer = null;
    from = null;
    lean(0);
  });
  button.addEventListener('click', event => {
    if (event.detail === 0) roll(1, event.shiftKey);
    else if (!dragged) tap(event);
  });
  let wheeled = 0;
  button.addEventListener('wheel', event => {
    if (!begun()) return;
    event.preventDefault();
    wheeled += (event.deltaY || (event.shiftKey ? event.deltaX : 0)) * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1);
    for (; Math.abs(wheeled) >= WHEEL_STEP; wheeled -= Math.sign(wheeled) * WHEEL_STEP) roll(wheeled > 0 ? 1 : -1, event.shiftKey);
  }, { passive: false });
  button.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'r' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (!event.repeat) rub();
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    // Every click counts, so a key left down does not go on rolling.
    if (!event.repeat) roll(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey);
  });
}

/** The ring padlock: roll the rings, watch how far the shackle comes, and pull once all three let it go. */
export function ringBoard(desk: SearchDesk, spot: string, shape: RingShape, rng: Rng): void {
  const s = S().scavenge.rings;
  const lock = new RingLock(rng, shape, RING_CODES[spot]);
  const clue = s.tally[spot as keyof typeof s.tally];
  desk.hint(clue ? fmt(clue, { n: lock.tally }) + ' ' + s.hint : s.hint,
    fmt(s.allowance, { free: lock.free, duration: durationLabel(RING_FUMBLE.minutesPerClick / 60) }));
  if (desk.resume?.kind === 'rings') lock.resume(desk.resume.digits, desk.resume.clicks);
  let lost = desk.lostBefore;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const views = WINDOWS.map(ringView);
  const shackle = svg('g', { class: 'ring-shackle' }, [
    painted('ring-shackle', 28, 34, 262, 112),
    svg('path', { class: 'ring-grip', d: 'M145 48l6 -4 6 4m3 0 6 -4 6 4' }),
    // The highest of these old file marks starts just behind the case.
    ...Array.from({ length: RINGS }, (_, index) => svg('path', {
      class: 'ring-file', d: 'M35 0l11 -1m225 0l10 1M37 3l6 -1m232 1l4 1',
      transform: `translate(0 ${72 + index * RISE * RING_RISE})`,
    })),
  ]);
  const picture = view('ring-picture', [
    ...setting(desk.room, desk.floor),
    svg('g', { transform: `${move({ x: LEFT, y: FRAME.height * (1 - SCALE) })} scale(${SCALE})` }, [
      svg('g', { transform: 'translate(164 163)' }, [shade(170, 8)]), shackle, painted(RING_BODIES[spot]!, 4, 68, 318, 100), ...views.map(({ root }) => root),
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
  let testing = false;
  let travel = 0;
  let tug: { id: number; y: number; wasTesting: boolean; clicks: number } | null = null;
  const wear = lock.digits.map(() => '');

  const rolls = lock.digits.map((_, ring) => {
    const button = el('button', { class: 'ring-roll' });
    button.setAttribute('role', 'spinbutton');
    button.setAttribute('aria-label', fmt(s.ring, { n: ring + 1 }));
    button.setAttribute('aria-valuemin', '0');
    button.setAttribute('aria-valuemax', String(RING_DIGITS - 1));
    button.setAttribute('aria-keyshortcuts', 'R');
    button.style.left = `${(LEFT + WINDOWS[ring]! * SCALE) / FRAME.width * 100}%`;
    button.style.width = `${RING.width * SCALE / FRAME.width * 100}%`;
    rollable(button, {
      begun: () => lock.clicks > 0,
      tension: () => tug !== null,
      rub: () => {
        if (open || button.disabled) return;
        const digit = lock.digits[ring]!, previous = lock.wear(ring, -1), next = lock.wear(ring, 1);
        views[ring]!.rub(digit, previous, next);
        wear[ring] = [
          previous !== 'plain' && fmt(s[previous], { n: (digit + RING_DIGITS - 1) % RING_DIGITS }),
          next !== 'plain' && fmt(s[next], { n: (digit + 1) % RING_DIGITS }),
        ].filter(Boolean).join(' · ') || s.plain;
        testing = true;
        audio.play('knob', .24, .65);
        tell();
        desk.status(wear[ring]!, false);
      },
      roll: (by, shift) => {
        if (!desk.gesture()) return;
        wear[ring] = '';
        views[ring]!.clear();
        const before = lock.riseOf(ring);
        lock.roll(ring, by);
        testing = shift || tug !== null;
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
  const grip = el('button', { class: 'ring-test', title: s.test });
  grip.setAttribute('aria-label', s.test);
  const stage = el('div', { class: 'ring-stage' }, [el('div', { class: 'ring-scene' }, [...rolls, grip])]);
  stage.firstElementChild!.prepend(picture);
  stage.addEventListener('keydown', neighbours);

  const pull = desk.button(s.pull, () => {
    settle();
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
    grip.setAttribute('aria-pressed', String(testing));
    stage.classList.toggle('ring-testing', testing);
    if (testing) settle();
    rolls.forEach((button, ring) => {
      button.setAttribute('aria-valuenow', String(lock.digits[ring]));
      if (testing) {
        const digit = lock.digits[ring]!, rise = lock.riseOf(ring);
        const previous = lock.yields(ring, -1), next = lock.yields(ring, 1);
        views[ring]!.test(digit, rise, previous, next);
        const cue = previous && next ? s.both : previous || next ?
          fmt(s.higher, { n: (digit + (next ? 1 : -1) + RING_DIGITS) % RING_DIGITS }) : '';
        button.setAttribute('aria-valuetext', [digit, fmt(s.rise, { n: rise, total: RING_RISE }), wear[ring] || cue].filter(part => part !== '').join(' · '));
      } else button.removeAttribute('aria-valuetext');
    });
    gauge.setAttribute('aria-valuenow', String(lock.rise));
    bar.style.width = `${lock.rise / MOST * 100}%`;
    // Nothing to pull on while a ring still holds fast: a stray press must not cost the search.
    pull.disabled = !lock.gives;
    if (!testing && !lock.clicks) return desk.status(s.start, false);
    const clicks = lost > 0 ? fmt(s.fumbled, { n: lock.clicks, duration: durationLabel(lost / 60) }) : fmt(s.clicks, { n: lock.clicks, free: lock.free });
    const reading = testing ? rolls.map((_, ring) => `${lock.riseOf(ring)}/${RING_RISE}`).join(' · ') :
      fmt(s.rise, { n: lock.rise, total: MOST });
    desk.status(`${clicks} · ${reading}`, lost > 0);
  };
  // Feel each wheel's contribution without spending a click. A deliberate full pull uses
  // the same button action (and carries the same risk of a jam) as the keyboard.
  const cancelTug = () => {
    tug = null;
    travel = 0;
    pull.classList.remove('held');
  };
  desk.onPause(cancelTug);
  grip.addEventListener('pointerdown', event => {
    if (grip.disabled || open || event.button !== 0 || !event.isPrimary) return;
    grip.setPointerCapture(event.pointerId);
    tug = { id: event.pointerId, y: event.clientY, wasTesting: testing, clicks: lock.clicks };
    testing = true;
    tell();
  });
  grip.addEventListener('pointermove', event => {
    if (tug?.id !== event.pointerId) return;
    travel = Math.max(0, Math.min(1, (tug.y - event.clientY) / TUG));
    pull.classList.toggle('held', travel === 1 && lock.gives);
  });
  grip.addEventListener('pointerup', event => {
    if (tug?.id !== event.pointerId) return;
    const commit = tug.y - event.clientY >= TUG && lock.gives;
    if (tug.wasTesting && tug.clicks === lock.clicks && Math.abs(tug.y - event.clientY) < TAP_SLACK) testing = false;
    cancelTug();
    tell();
    if (commit) pull.click();
  });
  grip.addEventListener('lostpointercapture', event => { if (tug?.id === event.pointerId) cancelTug(); });
  grip.addEventListener('contextmenu', event => event.preventDefault());
  grip.addEventListener('click', event => {
    if (event.detail === 0) {
      testing = !testing;
      tell();
    }
  });
  const draw = (): void => {
    turned.forEach(({ at }, ring) => views[ring]!.turn(at));
    // Free, it jumps up and swings round on its long leg.
    const swung = 1 - 0.62 * opening;
    const lifted = RISE * up + (open ? 9 * Math.min(1, opening * 3) : travel * 6);
    setSvg(shackle, { transform: `${move({ x: LONG_LEG * (1 - swung), y: -lifted })} scale(${swung.toFixed(3)} 1)` });
  };
  // The shackle catches the wheels on their marks even if the last one is still turning.
  const settle = (): void => {
    for (const ring of turned) ring.at = ring.to;
    up = lock.rise;
    draw();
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
