import { calmMotion } from '../engine/motion';
import './reach-board.css';
import { FREE_TRIPS, Reach, REACH, REACH_FUMBLE, REACH_THINGS, type ReachShape } from '../core/reach';
import type { Rng } from '../core/rng';
import type { ReachTrap } from '../core/scavenge';
import type { ResourceId } from '../core/types';
import { assetUrl } from '../engine/assets';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { holdable, pressed, showHeld } from './hold';
import { floor, inChalk, move, painted, picture, shade, view, within, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';
import { prop, type PropName } from './search-props';

/** What there is to bring out: the kinds of loot the spot holds, the same ones its results will name. */
export type ReachFind = ResourceId | 'shells';

type Cue = readonly [sound: Sfx, volume: number, rate: number];
/** Heard over and over, so kept low: the start it gives, then the blow. */
const BEAT: Readonly<Record<ReachTrap, { readonly warning: Cue; readonly blow: Cue }>> = {
  stamp: { warning: ['knob', 0.5, 0.9], blow: ['stamp', 1, 1] },
  vice: { warning: ['relay_spring', 0.3, 0.8], blow: ['bolt_seat', 0.5, 0.8] },
  lid: { warning: ['relay_spring', 0.25, 1.3], blow: ['tin', 0.4, 0.85] },
  till: { warning: ['knob', 0.5, 1.2], blow: ['bolt_seat', 0.45, 1.3] },
  bunk: { warning: ['chain', 0.22, 1.1], blow: ['bolt_seat', 0.55, 0.62] },
};

/**
 * Everything here is drawn to one scale, 3.4 to the centimetre: a bed 70 cm wide, a hand of 19 cm, a moped's battery.
 * It is the hand that is at stake, so it is the one search it is seen in: too large or too small, it would spoil that.
 */
const HAND = 0.88;
/** Turned about the pinch, in degrees, for the end of the sleeve to stay under the picture's edge. */
const ARM_TURN = 9;
/** Where the fingers close: drawn back, at the lip, and on the nearer thing then the farther one. */
const PINCH = { y: 106, back: 340, lip: 289, things: [220, 174] } as const;
const THING = { width: 62, height: 46 } as const;
/** Something held clears whatever it was lying in. */
const LIFTED = 12;
/** What is safe waits up here, drawn in chalk until then. */
const SAFE: readonly Point[] = [{ x: 358, y: 14 }, { x: 430, y: 14 }];
const FLIGHT_SECONDS = 0.28;
// How much of the wrist's lift each load takes up. It changes the drawing,
// never the time the player has to get clear of the jaws.
const HEFT: Record<ReachFind, number> = { wood: .55, scrap: .8, battery: 1, springs: .36, wire: .5, shells: .25 };

const pinchAt = (depth: number, goal: number): number => depth <= REACH.lip
  ? PINCH.back + (PINCH.lip - PINCH.back) * depth / REACH.lip
  : PINCH.lip + (goal - PINCH.lip) * (depth - REACH.lip) / (1 - REACH.lip);

/** What comes down, and where the things lie in it. */
interface TrapView {
  readonly behind: readonly SVGElement[];
  /** Over the hand: this is what catches it. */
  readonly over: readonly SVGElement[];
  /** How much higher than on a bed the things lie: a drawer's side would hide them. */
  readonly raised?: number;
  /** How far up a hand stops it, from fingertips just under it (0) to the hand all the way in (1). */
  stopped(under: number): number;
  /** 0 is all the way down, 1 all the way up. */
  draw(open: number): void;
}

const TRAPS: Readonly<Record<ReachTrap, (things: SVGElement, ground: PropName) => TrapView>> = {
  stamp: things => press(things, 'ground-counter', painted('trap-stamp', 14, -8, 280, 170), painted('trap-stamp-head', 146, -62, 140, 168)),
  vice: things => press(things, 'ground-bench', painted('trap-vice', -2, -8, 296, 170), painted('trap-vice-jaw', 144, -62, 144, 168)),
  lid: (things, ground) => {
    const lid = svg('g', {}, [painted('trap-bin-lid', 56, 74, 242, 34)]);
    // The riveted strap on the bin continues up the back to the fixed hinge.
    const hinge = within(60, 94, 16, 44, [painted('trap-bin', 53, 89, 252, 54)]);
    return {
      behind: [
        ...floor(ground), svg('g', { transform: 'translate(176 166)' }, [shade(150, 16)]),
        svg('path', { class: 'reach-hollow', d: 'M60 138L72 121H282L290 138z' }), hinge, things, painted('trap-bin', 48, 132, 252, 54),
      ],
      over: [lid],
      stopped: under => 0.05 * under,
      draw: open => setSvg(lid, { transform: `rotate(${(-22 * open).toFixed(2)} 68 95)` }),
    };
  },
  till: things => {
    const drawer = svg('g', {}, [things, painted('trap-till-drawer', 64, 106, 234, 48)]);
    return {
      behind: [...floor('ground-counter'), svg('g', { transform: 'translate(150 158)' }, [shade(160, 12)]), painted('trap-till', 8, 2, 176, 160), within(172, 0, 308, 168, [drawer])],
      over: [],
      raised: 10,
      stopped: () => 0.42,
      draw: open => setSvg(drawer, { transform: move({ x: -112 * (1 - open), y: 0 }) }),
    };
  },
  bunk: (things, ground) => {
    const slab = svg('g', {}, [painted('trap-bunk', 56, 58, 240, 60)]);
    const chain = svg('g', { class: 'reach-chain' }, ['ink', 'link'].map(layer => svg('path', { class: `reach-${layer}`, d: 'M0 0V-120' })));
    return {
      behind: [...floor(ground), painted('trap-bunk-wall', 0, 0, 72, 168), svg('g', { transform: 'translate(176 146)' }, [shade(120, 14)]), things],
      over: [chain, slab],
      stopped: under => 0.03 * under,
      draw: open => {
        const turn = -12 * open * Math.PI / 180;
        setSvg(slab, { transform: `rotate(${(-12 * open).toFixed(2)} 66 95)` });
        setSvg(chain, { transform: move({ x: 66 + 218 * Math.cos(turn), y: 92 + 218 * Math.sin(turn) }) });
      },
    };
  },
};

/** A frame standing over its bed, and a head sliding down out of it. */
function press(things: SVGElement, ground: PropName, frame: SVGElement, head: SVGElement): TrapView {
  const moving = svg('g', {}, [head]);
  return {
    behind: [...floor(ground), svg('g', { transform: 'translate(162 158)' }, [shade(160, 11)]), frame, things],
    over: [within(0, 23, 480, 145, [moving])],
    stopped: under => 0.1 * under,
    draw: open => setSvg(moving, { transform: move({ x: 0, y: -36 * open }) }),
  };
}

function drawing(find: ReachFind): SVGElement {
  const href = find === 'shells' ? prop('box-cartons') : assetUrl(`icons_${find}`);
  // Hung by the middle of its upper edge, where the fingers take it.
  const image = href ? picture(href, -THING.width / 2, -5, THING.width, THING.height) : svg('rect', { class: 'reach-blank', x: -16, y: -5, width: 32, height: 26 });
  if (href) setSvg(image, { preserveAspectRatio: 'xMidYMin meet' });
  return svg('g', {}, [image]);
}

/** How far up it stands: it hops up after each blow, sags and shakes while it warns, and is down in the last instant. */
const MOTION = { rise: 0.15, fall: 0.07, sag: 0.18 } as const;

/** Seconds of the beat the strip under the picture keeps in sight: at least one whole round, and part of the next. */
const HEARD_SECONDS = 10;
/** Caught, the hand pulls to get free, twice, and stays where it is. The trap has bounced on it first. */
const CAUGHT = { bounce: .06, tug: 7, from: .14, each: .24, tugs: 2 } as const;
/** Time to distinguish listening from a tap, and a deliberate leftward movement in screen pixels. */
const LISTEN_AFTER = 0.32;
const SLIDE = 22;

/** The reach: hold to slide a hand in, let go to draw it back, and be out from under before the next blow. */
export function reachBoard(desk: SearchDesk, trap: ReachTrap, finds: readonly ReachFind[], reachShape: ReachShape, rng: Rng): void {
  const s = S().scavenge.reach;
  const reach = new Reach(rng, reachShape);
  desk.hint(s.hint, fmt(s.allowance, { free: FREE_TRIPS, duration: durationLabel(REACH_FUMBLE.minutesPerTrip / 60) }));
  if (desk.resume?.kind === 'reach') reach.resume(desk.resume.brought, desk.resume.trips);
  let lost = desk.lostBefore;
  const still = calmMotion();

  const lying = svg('g');
  const scene = TRAPS[trap](lying, desk.floor);
  const raised = scene.raised ?? 0;
  // Each thing is drawn twice: in chalk, up where it will be safe, and as itself wherever it has got to.
  const things = finds.map((find, i) => ({ body: drawing(find), heft: HEFT[find],
    wanted: inChalk(drawing(find), move(SAFE[i]!)), flight: 1 }));
  const [open, shut] = (['hand-open', 'hand-shut'] as const).map(name => painted(name, -14 * HAND, -30 * HAND, 224 * HAND, 158 * HAND)) as [SVGElement, SVGElement];
  const arm = svg('g', { class: 'reach-arm' }, [svg('g', { transform: `rotate(${ARM_TURN})` }, [open, shut])]);
  const carried = svg('g', { class: 'reach-carried' });
  // Two chalk ticks mark the safe edge. A last shudder above it warns of the falling trap.
  const edge = svg('g', { class: 'reach-edge', transform: `translate(${PINCH.lip} ${PINCH.y})` }, [
    // The safe rest, rubbed into the wood beneath the hand. It stays put
    // through every beat and never points the player into the jaws.
    svg('path', { class: 'reach-rest', d: 'M0 -14L-1 -5M0 -1V6M0 10L1 15M0 19V26M3 -12L7 -15M3 -7L9 -12M3 23L8 19M3 27L6 25' }),
    svg('path', { d: 'M-4 -24L0 -18L4 -24M-4 36L0 30L4 36' }),
    svg('path', { class: 'reach-alarm', d: 'M-4 -43L-3 -57M3 -39L12 -51M9 -33L23 -38' }),
  ]);
  // Two chalk cuts meet when the fingers close. A hand withdrawn empty
  // leaves its last cut in place for one glance at how far short it fell.
  const cut = svg('path', { class: 'reach-cut' });
  const gap = svg('path', { class: 'reach-distance' });
  const contact = svg('g', { class: 'reach-contact' }, [gap, cut]);
  const pictureOf = view(`reach-scene reach-${trap}`, [svg('g', {}, [...scene.behind, ...things.map(({ wanted }) => wanted), edge, carried, arm, ...scene.over, contact])]);

  const trace = el('b', { class: 'reach-trace' });
  const track = el('div', { class: 'scene-track' }, [trace]);
  const strip = el('div', { class: 'scene-gauge reach-beat' }, [el('span', { text: s.beat }), track]);
  // The beat is there to be heard: a reader gains nothing from its marks.
  strip.setAttribute('aria-hidden', 'true');
  const hold = el('button', { class: 'salvage-piece', text: s.hold });
  const wait = el('button', { class: 'salvage-piece reach-wait', text: s.wait, title: s.listen });
  wait.setAttribute('aria-description', s.listen);
  wait.setAttribute('aria-keyshortcuts', 'ArrowLeft');
  let grip: { owner: number | string; age: number; x: number; phase: 'tap' | 'listen' | 'reach' } | null = null;
  let restoreWait = false;
  const bench = el('div', { class: 'scene-bench' }, [strip, el('div', { class: 'scene-actions' }, [hold, wait])]);
  bench.prepend(pictureOf);

  const save = (): void => desk.progress({ kind: 'reach', brought: reach.brought, trips: reach.trips });
  const count = (): void => {
    if (!reach.trips && !reach.reaching) return desk.status(s.start, false);
    const trips = lost > 0 ? fmt(s.fumbled, { n: reach.trips, duration: durationLabel(lost / 60) }) : fmt(s.trips, { n: reach.trips, free: FREE_TRIPS });
    desk.status(`${trips} · ${fmt(s.brought, { n: reach.brought, total: REACH_THINGS })}`, lost > 0);
  };

  const marks: { readonly node: HTMLElement; age: number }[] = [];
  let blows = 0;
  const mark = (): void => {
    const node = el('i');
    // The full gap is only drawn once it has actually been heard.
    const previous = marks.at(-1);
    if (previous && previous.age > REACH.short[1] + REACH.down + .25) {
      previous.node.classList.add('reach-gap');
      previous.node.style.setProperty('--gap', `${(previous.age / REACH.down - 1) * 100}%`);
    }
    track.append(node);
    marks.push({ node, age: 0 });
    // The tours of tools/ count the blows here, as a player does by ear (tools/reach-hand.mjs).
    track.dataset.blows = String(++blows);
  };
  let time = 0;
  let sinceLift: number = MOTION.rise;
  // Under the beat, a chalk line records the last trip past the lip. The notch is the release.
  let trip: { start: number; release?: number; end?: number } | null = null;
  let short: { depth: number; until: number } | null = null;
  let from: Point = { x: PINCH.back, y: PINCH.y };
  let grabbedAt = 0;
  const underBy = (): number => Math.max(0, (reach.depth - REACH.lip) / (1 - REACH.lip));
  /** Seconds since the trap closed on the hand. */
  let caughtFor = 0;
  const tugged = (): number => {
    const along = (caughtFor - CAUGHT.from) / CAUGHT.each;
    if (still || along <= 0 || along >= CAUGHT.tugs) return 0;
    return CAUGHT.tug * Math.sin(along % 1 * Math.PI) ** 2 * (1 - .4 * Math.floor(along));
  };
  const openness = (): number => {
    if (reach.caught) return scene.stopped(underBy()) + (still ? 0 : CAUGHT.bounce * Math.abs(Math.sin(caughtFor * 32)) * Math.exp(-13 * caughtFor));
    if (reach.down) return 0;
    const left = reach.untilBlow;
    const warned = left <= reachShape.warning ? Math.min(1, (reachShape.warning - left) / 0.08) : 0;
    const up = Math.min(1, sinceLift / MOTION.rise) * Math.min(1, left / MOTION.fall);
    return up * (1 - warned * (MOTION.sag + (still ? 0 : 0.035 * Math.sin(time * 75))));
  };
  const draw = (): void => {
    scene.draw(openness());
    const danger = reach.warning || !!reach.caught;
    bench.classList.toggle('reach-warning', danger);
    bench.classList.toggle('reach-urgent', reach.lastChance);
    bench.classList.toggle('reach-opening', reach.opening);
    bench.classList.toggle('reach-laden', reach.laden);
    const sliding = grip?.phase === 'reach';
    const listening = grip?.phase === 'listen';
    bench.classList.toggle('reach-listening', reach.listening);
    const signal = typeof grip?.owner === 'number' ? s.slide : s.key;
    const withdraw = reach.reaching && (reach.laden || (danger && reach.depth > REACH.lip));
    const label = sliding ? (withdraw ? s.back : s.reaching)
      : listening ? (reach.opening ? signal : reach.listening ? s.listening : s.parked)
      : reach.waiting ? s.withdraw : s.wait;
    if (wait.textContent !== label) wait.textContent = label;
    wait.disabled = !!reach.caught || reach.brought === REACH_THINGS || (!sliding && (reach.reaching || reach.depth > REACH.lip));
    // Disabling Wait on the way out blurs it. Continue from the same
    // control unless the player chose to put the focus elsewhere.
    if (restoreWait && !wait.disabled) {
      restoreWait = false;
      if (document.activeElement === document.body && document.hasFocus()) wait.focus({ preventScroll: true });
    }
    wait.setAttribute('aria-pressed', String(reach.waiting || sliding));
    hold.disabled = sliding;
    const action = reach.caught ? s.miss[reach.caught] : withdraw && !sliding ? s.back : reach.opening ? s.now : s.hold;
    if (hold.textContent !== action) {
      if (reach.opening) audio.play('hand', 0.4, 1.3);
      hold.textContent = action;
    }
    const fetching = Math.min(reach.brought, REACH_THINGS - 1);
    const weight = things[fetching]!.heft;
    const retreat = 1 - underBy();
    const settling = still ? 0 : Math.min(1, (time - grabbedAt) / .16);
    const lifted = reach.laden ? LIFTED * Math.min(1, Math.max((1 - reach.depth) / .12, settling * .5)) : 0;
    // At full reach the fingers dip over the object. On the way back the wrist
    // takes its weight and the load trails behind, turning about the same pinch.
    const swing = !still && reach.laden ? Math.sin(retreat * Math.PI) : 0;
    const press = still || reach.laden ? 0 : Math.sin(underBy() * Math.PI);
    const tug = tugged();
    const hand = { x: pinchAt(reach.depth, PINCH.things[fetching]!) + tug, y: PINCH.y - lifted - raised * underBy() + 5 * swing * weight - 5 * press + tug * .3 };
    const wrist = 4 * press - 6 * swing * weight - tug * .7;
    setSvg(arm, { transform: `${move(hand)} rotate(${wrist.toFixed(1)})` });
    const marking = !reach.caught && (short !== null || (reach.reaching && reach.depth > REACH.lip));
    setSvg(contact, { display: marking ? 'inline' : 'none' });
    if (marking) {
      const x = PINCH.things[fetching]!;
      const distance = pinchAt(short?.depth ?? reach.depth, x) - x;
      const end = distance.toFixed(1);
      contact.classList.toggle('reach-short', !!short);
      setSvg(contact, { transform: move({ x, y: PINCH.y - raised + 43 }) });
      setSvg(gap, { d: `M0 0H${end}` });
      setSvg(cut, { d: reach.laden
        ? 'M-5 0L-1 4L6 -6M12 -1L29 -1L22 -7M29 -1L22 5'
        : `M-5 -6L0 -1L5 -6M${end} 1l-5 5m5 -5l5 5` });
    }
    pictureOf.dataset.hand = reach.laden ? 'laden' : 'empty';
    setSvg(open, { display: reach.laden ? 'none' : 'inline' });
    setSvg(shut, { display: reach.laden ? 'inline' : 'none' });
    things.forEach(({ body, wanted, flight, heft }, i) => {
      const safe = i < reach.brought;
      const held = reach.laden && i === fetching;
      body.classList.toggle('reach-next', i === fetching && !held && !safe);
      body.classList.toggle('reach-held', held);
      const home = safe || held ? carried : lying;
      if (body.parentNode !== home) home.append(body);
      const along = still ? 1 : flight;
      const goal = SAFE[i]!;
      const at = held ? hand : safe
        ? { x: from.x + (goal.x - from.x) * along, y: from.y + (goal.y - from.y) * along - (30 - 14 * heft) * 4 * along * (1 - along) }
        : { x: PINCH.things[i]!, y: PINCH.y - raised };
      const tip = held ? (9 + 9 * heft) * swing : safe ? -12 * Math.sin(along * Math.PI * 2) : 0;
      setSvg(body, { transform: `${move(at)} rotate(${tip.toFixed(1)})` });
      setSvg(wanted, { display: safe ? 'none' : 'inline' });
    });
    for (const { node, age } of marks) node.style.right = `${(age / HEARD_SECONDS * 100).toFixed(2)}%`;
    if (trip) {
      if (reach.depth <= REACH.lip) trip.end ??= time;
      const end = trip.end ?? time;
      trace.style.right = `${(time - end) / HEARD_SECONDS * 100}%`;
      trace.style.width = `${(end - trip.start) / HEARD_SECONDS * 100}%`;
      if (trip.release !== undefined && end > trip.start) {
        trace.classList.add('released');
        trace.style.setProperty('--release', `${(trip.release - trip.start) / (end - trip.start) * 100}%`);
      }
      if (time - end > HEARD_SECONDS) trip = null;
    }
  };

  const take = (): void => {
    if ((grip && grip.phase !== 'reach') || reach.reaching || !desk.gesture()) return;
    short = null;
    restoreWait = false;
    reach.reach();
    showHeld(hold, grip?.phase !== 'reach');
    save();
    count();
  };
  const letGo = (): void => {
    if (!reach.reaching) return;
    if (trip && reach.depth > REACH.lip) {
      trip.release = time;
      if (!reach.laden) {
        short = { depth: reach.depth, until: time + 1.4 };
        desk.status(s.early, false);
      }
    }
    reach.release();
    showHeld(hold, false);
  };
  showHeld(hold, false);
  holdable(hold, pictureOf, { held: () => reach.reaching && !grip, take, letGo: () => { if (!grip) letGo(); } });

  const park = (listen: boolean): void => {
    if (wait.disabled || !desk.gesture()) return;
    short = null;
    if (listen) reach.listen();
    else if (reach.waiting) reach.release();
    else reach.waitAtEdge();
    audio.play('click');
    if (listen) desk.status(s.listen, false);
    else count();
    save();
    draw();
  };
  // A single finger can move straight from the signal to the reach. It
  // must slide after the signal. Drifting left while listening does nothing.
  const start = (owner: string | number, x = 0): void => {
    if (!grip && !wait.disabled) grip = { owner, age: 0, x, phase: 'tap' };
  };
  const slide = (): void => {
    if (!grip || grip.phase === 'reach' || !reach.opening) return;
    grip.phase = 'reach';
    take();
    draw();
  };
  const end = (tap: boolean): void => {
    const phase = grip?.phase;
    grip = null;
    if (phase === 'reach') {
      restoreWait = document.activeElement === wait;
      letGo();
    } else if (phase === 'listen') {
      reach.stopListening();
      count();
    }
    else if (phase === 'tap' && tap) park(false);
  };
  pressed(wait, event => start(event.pointerId, event.clientX), event => {
    if (grip?.owner !== event.pointerId) return;
    const box = wait.getBoundingClientRect();
    end(event.type === 'pointerup' && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom);
  });
  wait.addEventListener('pointermove', event => {
    if (!grip || grip.owner !== event.pointerId) return;
    if (!reach.opening) grip.x = event.clientX;
    if (grip.x - event.clientX >= SLIDE) slide();
  });
  wait.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (event.repeat || !reach.opening) return;
      // A parked hand may take the signal directly. An arrow held before
      // the signal never dives under on keyboard repeat.
      if (!grip) start(event.key);
      slide();
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) start(event.key);
    }
  });
  wait.addEventListener('keyup', event => { if (grip?.owner === event.key) end(true); });
  wait.addEventListener('blur', () => end(false));
  wait.addEventListener('click', event => { if (!grip && event.detail === 0) park(false); });
  desk.onPause(() => {
    end(false);
    if (reach.waiting) reach.release();
    else letGo();
  });

  const cue = ([sound, volume, rate]: Cue): void => audio.play(sound, volume, rate);
  desk.everyFrame(dt => {
    if (grip?.phase === 'tap' && (grip.age += dt) >= LISTEN_AFTER) {
      grip.phase = 'listen';
      park(true);
    }
    const events = reach.update(dt);
    time += reach.elapsed;
    if (short && time >= short.until) {
      short = null;
      count();
    }
    sinceLift += reach.elapsed;
    for (const each of marks) each.age += reach.elapsed;
    for (const thing of things) thing.flight = Math.min(1, thing.flight + dt / (FLIGHT_SECONDS * (.8 + .35 * thing.heft)));
    while (marks[0] && marks[0].age > HEARD_SECONDS + 1) marks.shift()!.node.remove();
    for (const event of events) {
      switch (event) {
        case 'warning': cue(BEAT[trap].warning); break;
        case 'blow': cue(BEAT[trap].blow); mark(); break;
        case 'lift': sinceLift = 0; break;
        case 'under':
          trip = { start: time };
          trace.classList.remove('released');
          if (reach.toll > 0) lost += desk.fumble(reach.toll);
          audio.play('hand', 0.6);
          save();
          count();
          break;
        case 'grab':
          grabbedAt = time;
          audio.play('hand', 0.9, 1.25 - .35 * things[reach.brought]!.heft);
          break;
        case 'out': {
          const thing = reach.brought - 1;
          from = { x: pinchAt(REACH.lip, 0), y: PINCH.y - LIFTED };
          things[thing]!.flight = 0;
          const find = finds[thing]!;
          audio.play(find === 'shells' ? 'loot' : `loot_${find}`, 0.5);
          count();
          if (reach.brought === REACH_THINGS) {
            draw();
            return desk.succeed();
          }
          save();
          break;
        }
        case 'caught':
          draw();
          return desk.miss(`${s.caught[trap]} ${s.miss[reach.caught!]}.`, bench, { after: dt => { caughtFor += dt; draw(); } });
      }
    }
    draw();
  });
  if (reach.down) mark();
  draw();
  count();
  desk.board.append(bench);
}
