import { calmMotion } from '../engine/motion';
import './rummage-board.css';
import { PUZZLE_CURVE, type PuzzleLevel } from '../core/difficulty';
import { Rummage, RUMMAGE, relatedMarks, rummageLimit } from '../core/rummage';
import type { Rng } from '../core/rng';
import type { ProbeSound, Puzzle } from '../core/scavenge';
import { rummageNoise } from '../core/street-noise';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';
import { pressed } from './hold';
import type { SearchDesk } from './search-desk';
import { CONTAINER_SIZES, CONTAINERS, cssProp } from './search-props';
import { Shake } from './shake';

/** Who is within earshot of a rummage. */
export interface Earshot {
  /** The street has just heard this much of it. */
  readonly street: (noise: number) => void;
  /** Leave with one good box and give up the other. */
  readonly takeBox: (() => void) | undefined;
  readonly boxContents?: (() => HTMLElement) | undefined;
  /** The Mower's own bench: he is told of when it opens, then again from the first box shaken on. */
  readonly bench?: {
    readonly rev: () => number | undefined;
    readonly tell: (shaken: boolean) => void;
    readonly update: (dt: number) => void;
  };
}

/** The gesture, then what answers from inside. Something soft, or nothing at all, does not answer. */
type Heard = readonly [gesture: Sfx, answer?: Sfx];
/** What a test sounds like: with the find inside, then with each kind of junk its spot names. The words say the same. */
const HEARD: Readonly<Record<string, readonly [find: Heard, ...junk: [Heard, Heard]]>> = {
  bench: [['probe_shake', 'loot_springs'], ['probe_shake', 'flour'], ['probe_weigh']],
  shelves: [['probe_weigh', 'loot_scrap'], ['probe_weigh', 'letter_fold'], ['probe_weigh']],
  parcels: [['probe_shake', 'loot_springs'], ['probe_weigh', 'letter_fold'], ['probe_weigh']],
  locker: [['probe_feel', 'loot_scrap'], ['probe_feel'], ['probe_feel', 'letter_fold']],
  leaflets: [['probe_weigh', 'loot_wood'], ['probe_weigh', 'letter_fold'], ['probe_weigh', 'letter_fold']],
};
/** Seconds between the two. */
const ANSWERS_AFTER = 0.15;

const COLUMNS = 3;
/** Pixels a press may wander and still be a press. */
const PRESS_SLACK = 6;
/** How far it has to go one way for it to count as shaking, as a share of the scene's width. */
const STROKE = 0.032;
/** How far a container in hand stands out of its row, in pixels. */
const LIFT = 7;
/** How far over the edge of the scene one may be lifted, as a share of its height: never out of sight. */
const HEADROOM = 0.09;
/** Seconds a test takes when it is asked for rather than done by shaking. */
const TESTING = 0.42;
/** The wrong one: over the bag, turned out, thrown back. When it is upside down, when it lands, and the whole of it (seconds). */
const TURNED_OUT = { over: 0.24, back: 0.68, all: 0.78 } as const;
/** A deliberate pause at the top of a lift, or pressing down to feel through a packet. */
const STEADY = 0.55;

/** Loud part of the engine sound, followed by a little slack for the reaction. */
const ENGINE_COVER = [0.34, 0.88] as const;

interface Pose {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly squash: number;
}
const AT_REST: Pose = { x: 0, y: 0, turn: 0, squash: 0 };
/** How one is moved about to test it, from 0 to 1. */
const TESTS: Readonly<Record<ProbeSound, (t: number) => Pose>> = {
  shake: t => ({ x: 13 * Math.sin(t * Math.PI * 5) * (1 - t), y: 0, turn: 9 * Math.sin(t * Math.PI * 5 + 0.7) * (1 - t), squash: 0 }),
  weigh: t => ({ x: 0, y: -15 * Math.abs(Math.sin(t * Math.PI * 2)) * (1 - 0.6 * t), turn: -3 * Math.sin(t * Math.PI), squash: 0 }),
  feel: t => ({ x: 3 * Math.sin(t * Math.PI * 4), y: 0, turn: 0, squash: 0.2 * Math.sin(t * Math.PI * 3) ** 2 }),
};

interface Box {
  readonly item: number;
  readonly name: string;
  readonly root: HTMLButtonElement;
  readonly art: HTMLElement;
  readonly mark: HTMLElement;
  readonly stamp: HTMLElement | null;
  /** Where it is drawn, counted from its place in the row. */
  at: { x: number; y: number };
}

/** A pointer has hold of the container in hand. */
interface Grip {
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  readonly shake: Shake;
  /** It was in hand before this press: a press that goes nowhere tests it. */
  readonly again: boolean;
  moved: boolean;
  tested: boolean;
  /** Seconds spent holding directly above or below the starting point. Null while carrying. */
  steady: number | null;
}

/**
 * Six containers and a bag. Pressing one takes it in hand; carrying it to and fro, pressing it again or its button tests
 * it, which says what is inside and makes noise; dropping it in the bag keeps it.
 */
export function rummageBoard(desk: SearchDesk, spot: string, puzzle: Extract<Puzzle, { kind: 'rummage' }>, level: PuzzleLevel, rng: Rng, { street, bench, takeBox, boxContents }: Earshot): void {
  const s = S().scavenge;
  const shape = PUZZLE_CURVE[level].rummage;
  const saved = desk.resume?.kind === 'rummage' ? desk.resume : undefined;
  const limit = desk.resume ? saved?.limit : rummageLimit(spot, level);
  const pile = new Rummage(rng, shape, limit);
  const marks = pile.marks(spot);
  if (saved) {
    for (const item of saved.probed) pile.probe(item, item === saved.muffled);
    for (const item of saved.taken) pile.take(item);
  }
  if (bench) bench.tell(pile.noiseUsed > 0);
  else if (marks?.kind === 'label') desk.hint(limit ? s.parcelHint : fmt(s.parcelQuiet, { times: s.rummageTimes[shape.loudCost] }), s.rummageRisk);
  else if (marks?.kind === 'seal') desk.hint(s.sealHint, s.rummageRisk);
  else if (marks?.kind === 'thread' || marks?.kind === 'booth') desk.hint(s[marks.kind], s.rummageRisk);
  else desk.hint(fmt(s.rummage, { times: s.rummageTimes[shape.loudCost] }), s.noiseRisk);
  const still = calmMotion();

  const boxes = pile.order.map((item): Box => {
    const name = puzzle.items[item]!;
    const holds = CONTAINERS[spot]![item]!, share = `${100 * (CONTAINER_SIZES[holds] ?? 1)}%`;
    const art = el('span', { class: 'rummage-art', style: { backgroundImage: cssProp(holds), width: share, height: share } });
    const mark = el('i', { class: 'rummage-mark' });
    const stamp = stampFor(item);
    const root = el('button', { class: pile.cost(item) > 1 ? 'rummage-box loud' : 'rummage-box' }, [art, el('span', { class: 'rummage-name', text: name }), mark, stamp]);
    return { item, name, root, art, mark, stamp, at: { x: 0, y: 0 } };
  });
  function stampFor(item: number): HTMLElement | null {
    if (!marks) return null;
    const code = marks.codes[item]!;
    return el('span', { class: 'rummage-stamp ' + marks.kind, text: code, data: { code } });
  }
  const kept = el('span', { class: 'rummage-kept' });
  const bag = el('div', { class: 'rummage-bag' }, [
    el('i', { style: { backgroundImage: cssProp('bag-back') } }), kept, el('i', { style: { backgroundImage: cssProp('bag-front') } }),
  ]);
  bag.setAttribute('aria-hidden', 'true');
  const scene = el('div', { class: 'rummage-scene' }, [...boxes.map(({ root }) => root), bag]);
  scene.style.setProperty('--ground', cssProp(desk.floor));
  const cost = el('span', { class: 'rummage-noise' });
  const pips = el('span', { class: 'rummage-pips' });
  pips.setAttribute('aria-hidden', 'true');
  const risk = el('span', { class: 'rummage-risk' });
  risk.setAttribute('role', 'status');
  const cue = el('strong');
  const needle = el('i');
  const engine = el('span', { class: 'rummage-engine' }, [needle]);
  engine.style.setProperty('--from', ENGINE_COVER[0] * 100 + '%');
  engine.style.setProperty('--to', ENGINE_COVER[1] * 100 + '%');
  const rev = bench ? el('span', { class: 'rummage-rev' }, [engine, cue]) : null;
  const meter = el('div', { class: 'rummage-meter' }, [cost, pips, rev, risk]);
  const telling = el('p', { class: 'rummage-telling' });
  telling.setAttribute('role', 'status');

  let inHand: Box | null = null;
  /** The last one that went into the bag. */
  let last: Box | null = null;
  let grip: Grip | null = null;
  /** How far that test has got, from 0 to 1. */
  let testing: number | null = null;
  let answer: { left: number; readonly sound: Sfx } | null = null;

  const heard = (): number => rummageNoise(pile.noiseUsed, shape.noise);
  const known = ({ item }: Box): 'taken' | 'good' | 'junk' | 'unknown' =>
    pile.isTaken(item) ? 'taken' : !pile.isProbed(item) ? 'unknown' : pile.reveal(item).good ? 'good' : 'junk';
  const said = ({ item }: Box): string => {
    const inside = pile.reveal(item);
    return inside.good ? puzzle.good : puzzle.junk[inside.found];
  };
  /** One known to be junk is not worth the bag. */
  const wanted = (box: Box | null): box is Box => box !== null && ['good', 'unknown'].includes(known(box));
  const save = (): void => desk.progress({
    kind: 'rummage', probed: pile.checks, taken: pile.order.filter(i => pile.isTaken(i)),
    ...(limit && { limit }),
    ...(pile.muffled !== undefined && { muffled: pile.muffled }),
  });

  /** There is only one first shake. When the Mower has left, use his rag instead. */
  const covered = (): boolean => {
    if (!bench || pile.noiseUsed) return false;
    const turn = bench.rev();
    return turn === undefined || (turn >= ENGINE_COVER[0] && turn <= ENGINE_COVER[1]);
  };

  const pick = (box: Box): void => {
    if (inHand === box) return;
    inHand = box;
    audio.play('hand', 0.4);
    paint();
  };

  /** Tests the one in hand. False when that would be one noise too many. */
  const test = (): boolean => {
    const box = inHand;
    if (!box) return false;
    if (known(box) === 'unknown') {
      if (!pile.canProbe(box.item) || !desk.gesture()) return false;
      const before = heard();
      const first = pile.noiseUsed === 0;
      pile.probe(box.item, covered());
      if (first) bench?.tell(true);
      const louder = heard() - before;
      if (louder > 0) street(louder);
      save();
      paint();
    }
    const inside = pile.reveal(box.item);
    const [gesture, sound] = HEARD[spot]![inside.good ? 0 : inside.found === 0 ? 1 : 2];
    // Louder for a container the game calls loud.
    audio.play(gesture, box.item === pile.muffled ? 0.3 : pile.cost(box.item) > 1 ? 0.7 : 0.5);
    answer = sound ? { left: ANSWERS_AFTER, sound } : null;
    if (!grip && !still) testing = 0;
    return true;
  };

  const take = (): void => {
    const box = inHand;
    if (!wanted(box) || !desk.gesture()) return;
    const result = pile.take(box.item);
    inHand = null;
    testing = null;
    if (result === 'wrong') {
      const from = box.at;
      box.at = { x: 0, y: 0 };
      draw(0);
      box.root.classList.add('missed-choice');
      box.mark.textContent = '✕';
      say(box, said(box), 'junk');
      return desk.miss(fmt(s.rummageWrong, { item: box.name, what: said(box) }), field, { after: still ? undefined : turnOut(box, from) });
    }
    audio.play('ready');
    last = box;
    putIn(box, !still);
    paint();
    if (result === 'done') return desk.succeed();
    save();
    onwards();
  };

  /** From wherever it was let go of, it is turned over above the bag, gives nothing worth having, and is thrown back. */
  const turnOut = (box: Box, from: { x: number; y: number }): ((dt: number) => void) => {
    const thing = box.art.getBoundingClientRect(), mouth = bag.getBoundingClientRect();
    const factor = scene.clientWidth / scene.getBoundingClientRect().width;
    const x = (mouth.x + (mouth.width - thing.width) / 2 - thing.x) * factor, y = (mouth.y + mouth.height * .12 - thing.y) * factor;
    const pose = (offset: number, dx: number, dy: number, turn: number, easing = 'ease-in-out') => ({ offset, translate: `${dx}px ${dy}px`, rotate: `${turn}deg`, easing });
    const { over, back, all } = TURNED_OUT;
    box.root.classList.add('held');
    box.art.animate([
      pose(0, from.x, from.y, 0, 'ease-out'), pose(over / all, x, y, 145),
      pose(.4, x, y - 9, 168), pose(.49, x, y + 5, 158), pose(.58, x, y - 9, 172, 'ease-in'),
      pose(back / all, 0, 0, 368, 'ease-out'), pose((back + .05) / all, 0, -4, 362), pose(1, 0, 0, 360),
    ], { duration: all * 1000 }).onfinish = () => box.root.classList.remove('held');
    const inside = pile.reveal(box.item);
    const [gesture] = HEARD[spot]![!inside.good && inside.found === 0 ? 1 : 2];
    let since = 0;
    return dt => {
      const was = since;
      since += dt;
      if (was < over && since >= over) audio.play(gesture, .6);
      if (was < back && since >= back) audio.play('hand', .7, .7);
    };
  };

  /** Into the bag from wherever it was: up over the rim, then down behind the front. */
  const putIn = (box: Box, seen: boolean): void => {
    const thing = el('span', { style: { backgroundImage: box.art.style.backgroundImage } });
    kept.append(thing);
    // Keep the first number or seal in view for comparison, including after reload.
    const tag = pile.found === 1 && stampFor(box.item);
    if (tag) bag.append(tag);
    if (!seen) return;
    const from = box.art.getBoundingClientRect(), to = thing.getBoundingClientRect();
    if (!to.height) return;
    const factor = scene.clientWidth / scene.getBoundingClientRect().width;
    thing.animate([
      { transform: `translate(${(from.x + from.width / 2 - to.x - to.width / 2) * factor}px, ${(from.bottom - to.bottom) * factor}px) scale(${from.height / to.height})` },
      { transform: `translate(0, ${-0.75 * to.height * factor}px) scale(1.1)`, offset: 0.62, easing: 'ease-in' },
      { transform: 'none' },
    ], { duration: 300, easing: 'ease-out' });
  };

  const probe = desk.button(puzzle.probe, () => { if (test()) onwards(); });
  const keep = desk.button(s.rummageTake, take);
  // A ticket occupies the space the first box left. Don't move either live
  // control under the finger that just put that box away.
  const leave = takeBox ? desk.button(s.rummageLeave, () => {
    if (pile.found === 1 && !grip) takeBox();
  }) : null;
  let quotedNoise = -1;
  if (leave) {
    leave.classList.add('rummage-leave');
    leave.setAttribute('aria-label', s.benchLeave);
    leave.title = s.benchLeave;
    scene.append(leave);
  }
  /** What was pressed has done its work: on to the bag with what is worth it, or to the next container. */
  const onwards = (): void => {
    if (wanted(inHand)) keep.focus({ preventScroll: true });
    else reach(boxes.findIndex(box => known(box) === 'good' || known(box) === 'unknown'));
  };
  /** Only one container at a time is on the way of Tab: the arrows go between them. */
  const reach = (at: number): void => {
    if (at < 0) return;
    boxes.forEach(({ root }, i) => { root.tabIndex = i === at ? 0 : -1; });
    boxes[at]!.root.focus({ preventScroll: true });
  };

  const overBag = (box: Box, { clientX, clientY }: PointerEvent): boolean => {
    const target = bag.getBoundingClientRect(), thing = box.art.getBoundingClientRect();
    const inside = (x: number, y: number): boolean => x > target.left && x < target.right && y > target.top && y < target.bottom;
    return inside(clientX, clientY) || inside(thing.x + thing.width / 2, thing.y + thing.height / 2);
  };
  const putDown = (): void => {
    grip = null;
    bag.classList.remove('over');
    for (const { root } of boxes) {
      root.classList.remove('held', 'steady');
      root.style.removeProperty('--progress');
    }
  };
  const slot = (at: number) => `${1 + Math.floor(at / COLUMNS)} / ${at % COLUMNS + 1}`;
  boxes.forEach((box, at) => {
    const { root } = box;
    root.style.gridArea = slot(at);
    root.tabIndex = at === 0 ? 0 : -1;
    pressed(root, event => {
      if (grip || root.disabled) return;
      grip = {
        pointer: event.pointerId, x: event.clientX, y: event.clientY, shake: new Shake(scene.clientWidth * STROKE), again: inHand === box, moved: false, tested: false, steady: null,
      };
      testing = null;
      root.classList.add('held');
      pick(box);
    }, event => {
      if (grip?.pointer !== event.pointerId) return;
      const { again, moved } = grip;
      const dropped = event.type === 'pointerup' && moved && overBag(box, event);
      putDown();
      if (dropped) take();
      else if (event.type === 'pointerup' && again && !moved) test();
    });
    root.addEventListener('pointermove', event => {
      if (grip?.pointer !== event.pointerId) return;
      const room = scene.getBoundingClientRect(), place = root.getBoundingClientRect();
      const factor = scene.clientWidth / room.width;
      const x = (event.clientX - grip.x) * factor, y = (event.clientY - grip.y) * factor;
      box.at = {
        x: Math.min(Math.max(x, (room.x - place.x) * factor), (room.right - place.right) * factor),
        y: Math.min(Math.max(y, (room.y - place.y - room.height * HEADROOM) * factor), (room.bottom - place.bottom) * factor),
      };
      grip.moved ||= Math.hypot(x, y) > PRESS_SLACK;
      bag.classList.toggle('over', wanted(box) && overBag(box, event));
      if (grip.tested) return;
      // Only a deliberate lift or downward press counts. Travelling sideways towards the bag stays free.
      const push = puzzle.sound === 'weigh' ? -y : puzzle.sound === 'feel' ? y : 0;
      const hold = push >= 18 && Math.abs(x) <= 16 && pile.canProbe(box.item);
      grip.steady = hold ? grip.steady ?? 0 : null;
      root.classList.toggle('steady', hold);
      if (!grip.shake.move(x, y)) return;
      grip.tested = true;
      grip.steady = null;
      root.classList.remove('steady');
      test();
    });
    // Without a pointer, the first press takes it in hand and the next one tests it.
    root.addEventListener('click', event => {
      if (event.detail > 0) return;
      if (inHand !== box) pick(box);
      else if (test()) onwards();
    });
    root.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[event.key];
      if (!step) return;
      event.preventDefault();
      let to = at + step;
      while (boxes[to]?.root.disabled) to += step;
      if (boxes[to]) reach(to);
    });
  });
  bag.addEventListener('click', take);
  desk.onPause(putDown);
  desk.onEscape(() => {
    if (!grip) return false;
    putDown();
    return true;
  });

  const say = (box: Box | null, text: string, state: string): void => {
    telling.dataset.state = state;
    telling.replaceChildren(...(box ? [el('strong', { text: box.name })] : []), text);
  };

  const tagName = (code: string) => fmt(marks?.kind === 'label' ? s.parcelNo : marks?.kind === 'seal' ? s.sealNo
    : marks?.kind === 'thread' ? s.threadNo : s.boothNo, { code });
  const related = (a: Box, b: Box): boolean => {
    if (!marks || a === b) return false;
    const one = marks.codes[a.item]!, other = marks.codes[b.item]!;
    return relatedMarks(marks.kind, one, other);
  };
  const inspect = (box: Box): string => {
    if (!marks) return s.rummageUnknown;
    const code = marks.codes[box.item]!;
    const others = boxes.filter(b => related(box, b));
    if (marks.kind === 'thread') return fmt(s.threadPair, { code });
    if (marks.kind === 'label' || marks.kind === 'booth') {
      const other = others.map(b => marks.codes[b.item]).sort().join(' / ');
      return fmt(marks.kind === 'label' ? s.parcelPair : s.boothPair, { code, other });
    }
    if (others.some(b => known(b) === 'taken' || known(b) === 'good')) return fmt(s.sealFound, { code });
    return fmt(s.sealLeft, { code, n: others.filter(b => known(b) === 'unknown').length + 1 });
  };

  // Refresh only the prices at a change of engine note. Leave live regions alone.
  let discount = false;
  const prices = (): void => {
    discount = covered();
    if (rev) {
      rev.hidden = pile.noiseUsed > 0;
      engine.hidden = bench!.rev() === undefined;
      cue.textContent = engine.hidden ? s.benchWrap : discount ? s.benchNow : s.benchWait;
      rev.classList.toggle('ready', discount);
      scene.classList.toggle('padded', discount);
    }
    for (const { item, mark } of boxes) {
      if (!pile.isProbed(item)) mark.textContent = '●'.repeat(pile.cost(item, discount));
    }
    const amount = inHand && known(inHand) === 'unknown' ? pile.cost(inHand.item, discount) : 0;
    probe.textContent = amount ? puzzle.probe + ' ' + '●'.repeat(amount) : puzzle.probe;
    const used = pile.noiseUsed, after = used + (probe.disabled ? 0 : amount);
    pips.replaceChildren(...Array.from({ length: pile.budget }, (_, i) =>
      el('i', { class: i < used ? 'spent' : i < after ? 'pending' : '' })));
  };

  const paint = (): void => {
    const reference = inHand ?? boxes.find(b => known(b) === 'taken' || known(b) === 'good');
    for (const box of boxes) {
      const state = known(box), told = state === 'good' || state === 'junk';
      box.root.dataset.state = state;
      box.root.disabled = state === 'taken';
      box.root.setAttribute('aria-pressed', String(inHand === box));
      const tag = marks ? tagName(marks.codes[box.item]!) : '';
      box.root.setAttribute('aria-label', [box.name, tag, pile.cost(box.item) > 1 ? s.rummageLoud : '',
        told ? said(box) : state === 'taken' ? s.rummageKept : s.rummageUnknown].filter(Boolean).join(' · '));
      box.stamp?.classList.toggle('related', !!reference && related(reference, box));
      if (told) box.mark.textContent = state === 'good' ? '✓' : '✕';
    }
    const untested = inHand !== null && known(inHand) === 'unknown';
    const canTest = untested && pile.canProbe(inHand!.item);
    probe.disabled = !canTest;
    keep.disabled = !wanted(inHand);
    for (const [button, label] of [[probe, puzzle.probe], [keep, s.rummageTake]] as const) button.setAttribute('aria-label', inHand ? `${label} · ${inHand.name}` : label);
    bag.classList.toggle('ready', wanted(inHand));
    if (inHand) say(inHand, !untested ? said(inHand) : canTest || marks ? inspect(inHand) : s.rummageTooLoud, known(inHand));
    else if (pile.found === 1 && leave) say(null, s.rummageChoice, 'good');
    else if (last) say(last, s.rummageKept, 'good');
    else say(null, s.rummageHow[puzzle.sound], 'unknown');
    if (leave) {
      leave.hidden = pile.found !== 1;
      if (!leave.hidden) {
        leave.style.gridArea = slot(boxes.findIndex(box => pile.isTaken(box.item)));
        if (boxContents && quotedNoise !== heard()) {
          quotedNoise = heard();
          const contents = boxContents();
          leave.replaceChildren(s.rummageLeave, contents);
          const items = [...contents.querySelectorAll<HTMLElement>('.res')].map(chip => chip.title + ' ' + chip.dataset.amount);
          const label = bag.querySelector('.rummage-stamp')?.textContent;
          if (marks && label) items.unshift(tagName(label));
          leave.setAttribute('aria-description', items.join(', ') || '+0');
        }
      }
    }
    prices();
    const used = pile.noiseUsed, after = used + (canTest ? pile.cost(inHand!.item, discount) : 0);
    cost.textContent = fmt(s.rummageNoise, { n: used, max: pile.budget });
    const alert = rummageNoise(after, shape.noise) > heard();
    meter.classList.toggle('alarming', alert);
    risk.textContent = alert ? s.rummageWarn : heard() ? s.rummageHeard :
      pile.muffled !== undefined ? fmt(s.benchSaved, { n: shape.loudCost - 1 }) : '';
    probe.classList.toggle('alarming', alert);
    if (alert) probe.setAttribute('aria-label', `${puzzle.probe} · ${inHand!.name} · ${s.rummageWarn}`);
    const quiet = boxes.every(({ item }) => pile.isTaken(item) || !pile.canProbe(item));
    desk.status(`${fmt(s.rummageFound, { n: pile.found, total: RUMMAGE.wanted })}${quiet ? ` · ${s.rummageQuiet}` : ''}`, false);
  };

  const draw = (dt: number): void => {
    const back = still ? 1 : 1 - Math.exp(-dt * 16);
    for (const box of boxes) {
      const mine = inHand === box;
      if (!(mine && grip)) {
        box.at.x -= box.at.x * back;
        box.at.y += ((mine ? -LIFT : 0) - box.at.y) * back;
      }
      const holding = mine && grip?.steady != null && !still ? grip.steady / STEADY : 0;
      const pose = mine && testing !== null ? TESTS[puzzle.sound](testing) : AT_REST;
      const { x, y, turn } = pose;
      const squash = pose.squash + (puzzle.sound === 'feel' ? holding * .18 : 0);
      box.art.style.translate = box.mark.style.translate = `${(box.at.x + x).toFixed(1)}px ${(box.at.y + y).toFixed(1)}px`;
      if (box.stamp) box.stamp.style.translate = box.art.style.translate;
      box.art.style.transform = `rotate(${turn.toFixed(1)}deg) scale(${(1 + squash * 0.6).toFixed(3)}, ${(1 - squash).toFixed(3)})`;
    }
  };
  desk.everyFrame(dt => {
    bench?.update(dt);
    if (rev && !rev.hidden) {
      const turn = bench!.rev();
      if (turn !== undefined && !still) needle.style.left = turn * 100 + '%';
      if (covered() !== discount) prices();
    }
    if (inHand && grip && grip.steady !== null) {
      grip.steady += dt;
      inHand.root.style.setProperty('--progress', `${100 * grip.steady / STEADY}%`);
      if (grip.steady >= STEADY) {
        grip.steady = null;
        grip.tested = true;
        inHand.root.classList.remove('steady');
        test();
      }
    }
    if (answer && (answer.left -= dt) <= 0) {
      audio.play(answer.sound, 0.4);
      answer = null;
    }
    if (testing !== null && (testing += dt / TESTING) >= 1) testing = null;
    draw(dt);
  });

  const field = el('div', { class: 'scene-bench' }, [meter, scene, telling, el('div', { class: 'rummage-actions' }, [probe, keep])]);
  for (const box of boxes) if (pile.isTaken(box.item)) putIn(box, false);
  paint();
  draw(0);
  desk.board.append(field);
}
