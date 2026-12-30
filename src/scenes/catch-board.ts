import { calmMotion } from '../engine/motion';
import './catch-board.css';
import { Catch, catchGap, CATCH_FUMBLE, CATCHES, NEEDLE_PACE } from '../core/catch';
import type { Rng } from '../core/rng';
import { CATCH_MOTION, type CatchScene } from '../core/scavenge';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { nailGives, PILE_SECONDS, stackGoes, type Placed } from './catch-falls';
import { holdable, holdByButton, pressed, showHeld } from './hold';
import { floor, inChalk, move, painted, setting, shade, view, within, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';

interface Stage {
  readonly behind: readonly SVGElement[];
  /** What the things pass behind. */
  readonly over: readonly SVGElement[];
  /** Each of them, drawn around the point to take it by. */
  readonly things: readonly [SVGElement, SVGElement];
  /** Where each of them is put down once it is taken. */
  readonly kept: readonly [Placed, Placed];
  /** Where a hand can steady the moving load without touching the prize. */
  readonly support: Point;
  /** Where the nth of them has got to, from 0 to 1 across the swing or round the turn. */
  at(position: number, nth: number): Placed;
  /** Moves what carries them. */
  draw(position: number): void;
  /**
   * The last grab at nothing brings it all down: moves what carries them to where that has got to `since` seconds later,
   * and tells where each of them is by then. A wheel does not come down, it goes on turning.
   */
  readonly falls?: (position: number, since: number) => (nth: number) => Placed;
  /** Where it brushes against something on every turn. What swings is heard at both ends instead. */
  readonly brushes?: (nth: number) => number;
}

type Cue = readonly [sound: Sfx, volume: number, rate: number];
/** What it sounds like as it comes round, over and over, so kept low; as it is put down; then as it all comes down, and when. */
const SOUNDS: Readonly<Record<CatchScene, { readonly round: Cue; readonly taken: Cue; readonly down?: { readonly at: number; readonly cue: Cue } }>> = {
  tools: { round: ['rail_creak', 0.1, 1.25], taken: ['tin', 0.5, 0.8], down: { at: 0.46, cue: ['board_falls', 0.75, 1] } },
  chairs: { round: ['wagon_spring', 0.12, 1.1], taken: ['loot_wood', 0.5, 0.9], down: { at: PILE_SECONDS.first - .06, cue: ['chairs_fall', 0.8, 1] } },
  letters: { round: ['probe_feel', 0.5, 1.3], taken: ['probe_feel', 1, 0.8] },
  nuts: { round: ['knob', 0.3, 1.5], taken: ['tin', 0.4, 1.5] },
};

/** Where the top of the workbench starts, under the tools. */
const BENCH = 137;
/** Where the chairs are stacked. */
const STACK = 206;

/** What hangs on that wall goes down behind the bench, never in front of it. */
const behindBench = (children: readonly SVGElement[]): SVGElement => within(0, -60, 480, BENCH + 60, children);

/** From a point of something that is turned to where that point is in the picture. */
function on({ x, y, turn }: Placed, across: number, down: number): Point {
  const angle = turn * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return { x: x + across * cos - down * sin, y: y + across * sin + down * cos };
}
const turned = (at: Placed): string => `${move(at)} rotate(${at.turn.toFixed(2)})`;

/** Degrees either side of three o'clock that a band may face: clear of whatever holds the hub. */
const FACING = 62;
/** Things going round with a wheel, each brought past that side of it. */
function riding({ bands, width }: Catch, hub: Point, radius: number): (position: number, nth: number) => Placed {
  return (position, nth) => {
    const middle = bands[nth]! + width / 2;
    const turn = 360 * (position - middle) + FACING * (2 * middle - 1);
    return { ...on({ ...hub, turn }, radius, 0), turn };
  };
}
/** Where on the turn each of them goes past nine o'clock, where the fork is. */
const pastFork = ({ bands, width }: Catch) => (nth: number): number => {
  const middle = bands[nth]! + width / 2;
  return (middle + (180 - FACING * (2 * middle - 1)) / 360) % 1;
};

const STAGES: Readonly<Record<CatchScene, (catching: Catch, desk: SearchDesk) => Stage>> = {
  tools: () => {
    const nail = { x: 240, y: 7 };
    const board = svg('g', {}, [painted('tool-plank', -78, -5, 156, 39), svg('circle', { class: 'catch-nail', r: 3.4 })]);
    /** The end of each handle, under the nail. */
    const ends = [{ x: 47, y: 112 }, { x: -21, y: 113 }];
    const hanging = (position: number): Placed => ({ ...nail, turn: 36 * (1 - 2 * position) });
    return {
      behind: [
        painted('tool-wall', 0, 0, 480, 168),
        // The workbench under it, where they are put down.
        within(0, BENCH, 480, 168 - BENCH, [painted('ground-bench', 0, BENCH - 60, 480, 168)]), svg('path', { class: 'catch-edge', d: `M0 ${BENCH}H480` }),
        behindBench([board]),
      ],
      things: [
        svg('g', {}, [painted('held-wrench', -10, -96, 20, 103), svg('circle', { class: 'catch-nail', cx: 1, cy: -84, r: 2.6 })]),
        svg('g', {}, [painted('held-shears', -31.5, -99, 36, 103)]),
      ],
      over: [],
      support: nail,
      at: (position, nth) => {
        const from = hanging(position), end = ends[nth]!;
        return { ...on(from, end.x, end.y), turn: from.turn };
      },
      kept: [{ x: 352, y: 153, turn: 90 }, { x: 118, y: 136, turn: -90 }],
      draw: position => setSvg(board, { transform: turned(hanging(position)) }),
      falls: (position, since) => {
        const from = nailGives(hanging(position), since);
        setSvg(board, { transform: turned(from) });
        return nth => ({ ...on(from, ends[nth]!.x, ends[nth]!.y), turn: from.turn });
      },
    };
  },
  chairs: (_, desk) => {
    /** A chair is taken by the middle of its back: that far from where it stands. */
    const back = { x: -15, y: -86 };
    const chair = ({ x, y }: Point): SVGElement => svg('g', {}, [painted('held-chair', -39 - x, -107 - y, 78, 107)]);
    // Two that stay, and the two on top.
    const under = [chair({ x: 0, y: 0 }), chair({ x: 0, y: 0 })];
    const last = under.length + 1;
    const standing = (i: number, position: number): Placed => {
      const lean = 2 * position - 1, up = i / last;
      return { x: STACK + 74 * lean * up, y: 163 - 16 * i * (1 - 0.12 * Math.abs(lean)), turn: 17 * lean * up };
    };
    const byTheBack = (at: Placed): Placed => ({ ...on(at, back.x, back.y), turn: at.turn });
    return {
      behind: [
        ...setting(desk.room, desk.floor),
        ...[STACK, 372, 438].map((x, i) => svg('g', { transform: `translate(${x} 160)` }, [shade(i ? 34 : 46, 6)])), ...under,
      ],
      things: [chair(back), chair(back)],
      over: [],
      support: { x: STACK + 7, y: 158 },
      // The top one, then the next.
      at: (position, nth) => byTheBack(standing(last - nth, position)),
      kept: [byTheBack({ x: 372, y: 160, turn: 0 }), byTheBack({ x: 438, y: 163, turn: 0 })],
      draw: position => under.forEach((each, i) => setSvg(each, { transform: turned(standing(i, position)) })),
      falls: (position, since) => {
        const fallen = (i: number): Placed => stackGoes(standing(i, position), i, position < 0.5 ? -1 : 1, STACK, since);
        under.forEach((each, i) => setSvg(each, { transform: turned(fallen(i)) }));
        return nth => byTheBack(fallen(last - nth));
      },
    };
  },
  letters: catching => {
    const hub = { x: 245, y: 92 };
    const wheel = svg('g', {}, [painted('wheel', -64, -64, 128, 128)]);
    const ride = riding(catching, hub, 41);
    // Across the spokes, each a little askew.
    const letter = (askew: number): SVGElement => svg('g', {}, [svg('g', { transform: `rotate(${askew})` }, [painted('held-letter', -19, -12.5, 38, 25)])]);
    return {
      behind: [painted('bike-room', 0, 0, 480, 168), svg('g', { transform: 'translate(245 153)' }, [shade(48, 5)])],
      things: [letter(78), letter(104)],
      over: [wheel, painted('bike-fork', 0, 0, 480, 168)],
      support: { x: hub.x - 41, y: hub.y },
      at: ride,
      // Back in the postwoman's bag.
      kept: [{ x: 34, y: 17, turn: -14 }, { x: 58, y: 24, turn: 9 }],
      draw: position => setSvg(wheel, { transform: turned({ ...hub, turn: 360 * position }) }),
      brushes: pastFork(catching),
    };
  },
  nuts: (catching, desk) => {
    const hub = { x: 250, y: 88 };
    const wheel = svg('g', {}, [painted('caster', -61, -61, 122, 122)]);
    const nut = (): SVGElement => svg('g', {}, [svg('g', { transform: 'rotate(90)' }, [painted('held-nut', -17, -14, 34, 22)])]);
    return {
      behind: [...floor(desk.floor), svg('g', { transform: 'translate(252 150)' }, [shade(74, 10)]), wheel],
      things: [nut(), nut()],
      over: [painted('caster-mount', 0, 0, 280, 168)],
      support: { x: hub.x - 37, y: hub.y },
      at: riding(catching, hub, 37),
      kept: [{ x: 366, y: 134, turn: -20 }, { x: 410, y: 141, turn: 24 }],
      draw: position => setSvg(wheel, { transform: turned({ ...hub, turn: 360 * position }) }),
      brushes: pastFork(catching),
    };
  },
};

const SECONDS = {
  /** From where it was taken to where it is put down. */
  hop: 0.32,
  /** The arc stays lit this long after a press. A second tap in that time takes nothing more. */
  shut: 0.24,
  /** How long the ring stays where the thing was. */
  ring: 1.4,
} as const;
/** Lift, rebound and flutter differ for a sheet of paper, a steel nut and a whole chair. */
const FLIGHT = {
  tools: { lift: 13, bounce: 3, twist: 4, floor: 91 },
  chairs: { lift: 6, bounce: 2, twist: 1.5, floor: 25 },
  nuts: { lift: 24, bounce: 6, twist: 13, floor: 19 },
  letters: { lift: 18, bounce: 0, twist: 21, floor: 22 },
} as const;

/** Half as wide as the arc is across: the dot goes through it with room to spare. */
const ARC_HALF = 6.5;
/** The stretch of its path where a thing can be taken, as one outline. */
function chalked(stage: Stage, from: number, width: number, nth: number): string {
  const points = Array.from({ length: 17 }, (_, i) => stage.at(from + width * i / 16, nth));
  const edge = (side: number): string[] => points.map(({ x, y }, i) => {
    const before = points[Math.max(0, i - 1)]!, after = points[Math.min(16, i + 1)]!;
    const long = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    return `${(x - side * (after.y - before.y) / long).toFixed(1)} ${(y + side * (after.x - before.x) / long).toFixed(1)}`;
  });
  return `M${[...edge(ARC_HALF), ...edge(-ARC_HALF).reverse()].join('L')}Z`;
}

/** Place a chalk stroke across the actual track, including on the way back
 * from the end of a swing. On wheels at() also works across a full turn. */
function onTrack(stage: Stage, position: number, nth: number, direction = 1): string {
  const here = stage.at(position, nth);
  const next = stage.at(position + .001 * direction, nth);
  return `${move(here)} rotate(${Math.atan2(next.y - here.y, next.x - here.x) * 180 / Math.PI})`;
}

/** The catch: something swings or turns past, over and over, and is taken by a press as it goes through the arc. */
export function catchBoard(desk: SearchDesk, action: string, scene: CatchScene, width: number, rng: Rng): void {
  const s = S().scavenge.catch;
  const catching = new Catch(rng, width, CATCH_MOTION[scene]);
  desk.hint(fmt(s.hint, { part: s.part[scene] }), fmt(s.allowance, { duration: durationLabel(CATCH_FUMBLE.minutesPerGrab / 60) }));
  if (desk.resume?.kind === 'timing') catching.resume(desk.resume.caught, desk.resume.empty);
  let lost = desk.lostBefore;
  const still = calmMotion();

  const stage = STAGES[scene](catching, desk);
  const clack = (): number => stage.brushes?.(catching.caught) ?? 0;
  const support = svg('g', { class: 'catch-support', transform: move(stage.support) }, [
    svg('circle', { r: 24, fill: 'transparent' }),
    // Keep the chalk below the nail, above the foot and on the fork side of a wheel.
    svg('g', { transform: `rotate(${scene === 'chairs' ? 180 : scene === 'tools' ? 0 : 90})` }, [
      // The jaws of the chalk pinch stay entirely inside the existing hit area.
      svg('path', { class: 'catch-pinch', d: 'M-22 -2L-15 3L-22 8M-20 1L-17 3M22 -2L15 3L21 8M20 5L17 4' }),
      svg('path', { class: 'catch-brake', d: 'M-10 2A10 10 0 0 0 10 2' }),
      svg('path', { class: 'catch-clack', d: 'M-10 12l-4 5M0 16v6M10 12l4 5' }),
    ]),
  ]);
  // The first to be taken is the last drawn: it is the one on top.
  const hung = svg('g', { class: 'catch-things' }, [...stage.things].reverse());
  const things = scene === 'tools' ? behindBench([hung]) : hung;
  // Each is drawn where it will be put down as well, in chalk until it is there.
  const wanted = stage.things.map((thing, i) => inChalk(thing.cloneNode(true) as SVGElement, turned(stage.kept[i]!)));
  const kept = svg('g', { class: 'catch-kept' });
  const arc = svg('g', { class: 'catch-arc' }, [svg('path'), svg('path')]);
  const entry = { start: svg('path', { class: 'catch-entry' }), end: svg('path', { class: 'catch-entry' }) };
  const dot = svg('circle', { class: 'catch-dot', r: 4.4 });
  const breath = svg('circle', { class: 'catch-breath', r: 9, pathLength: 1, 'stroke-dasharray': 1 });
  const ring = svg('circle', { class: 'catch-ring', r: 7.5 });
  const trail = svg('path', { class: 'catch-trail' });
  // Keep the travel direction and the edge distinct even on a miss so
  // close that the dotted trail vanishes underneath the player's ring.
  const direction = svg('path', { class: 'catch-heading', d: 'M-19 0L-10 0M-14 -4L-9 0L-14 4' });
  const edgeMark = svg('path', { class: 'catch-edge-mark', d: 'M0 -10L0 -5M0 5L0 10' });
  const miss = svg('g', { class: 'catch-miss' }, [trail, ring, direction, edgeMark]);
  // Keep the dot pinned between the fingers during the short flash.
  const grip = svg('g', { class: 'catch-grip' }, [
    svg('path', { d: 'M-4 -11L0 -7L4 -11M-4 11L0 7L4 11' }),
    svg('circle', { r: 3.8 }),
  ]);
  const picture = view(`catch-scene catch-${scene}`, [svg('g', {}, [
    ...stage.behind, ...wanted, things, ...stage.over, kept, arc, entry.start, entry.end, miss, grip, breath, dot, support,
  ])]);
  const button = el('button', { class: 'salvage-piece catch-take', text: action });
  const aimButton = el('button', { class: 'salvage-piece catch-aim', text: s.aim });
  const bench = el('div', { class: 'scene-bench' }, [el('div', { class: 'scene-actions' }, [button, aimButton])]);
  bench.prepend(picture);

  // A secondary mouse grip owns the captured pointer until it lets go.
  let aiming: 'button' | 'support' | number | null = null;
  let sincePress = Infinity;
  /** Which of them the arc is drawn for: it stays where one was taken until its light goes out. */
  let aimed = -1;
  /** The last one taken, on its way: where from, and for how long. */
  let hopping: { readonly nth: number; readonly from: Placed; since: number } | null = null;
  let ringFor = 0;

  const count = (verdict = ''): void => desk.status([
    verdict, fmt(s.caught, { n: catching.caught, total: CATCHES }),
    catching.empty ? fmt(s.empty, { n: catching.empty, total: CATCH_FUMBLE.last }) : '',
    lost > 0 ? fmt(s.lost, { duration: durationLabel(lost / 60) }) : '',
  ].filter(Boolean).join(' · '), lost > 0);
  const aim = (nth: number): void => {
    aimed = nth;
    stage.things.forEach((thing, i) => thing.classList.toggle('catch-target', nth === i));
    const start = catching.bands[nth]!;
    const d = chalked(stage, start, width, nth);
    for (const path of arc.children) setSvg(path as SVGElement, { d });
    setSvg(entry.start, { d: chalked(stage, start, width / 5, nth) });
    setSvg(entry.end, { d: chalked(stage, start + width * 4 / 5, width / 5, nth) });
  };

  /** Puts the nth where it goes, or on its way there. */
  const putDown = (nth: number, from: Placed | null, share: number): void => {
    const to = stage.kept[nth]!;
    // The short way round: a wheel has turned it any number of times.
    const turn = from ? ((from.turn - to.turn + 180) % 360 + 360) % 360 - 180 : 0;
    const { lift, bounce, twist, floor } = FLIGHT[scene];
    let at = to;
    if (from && share < 1) {
      const flight = Math.min(1, share / .76), hop = Math.sin(Math.max(0, share - .76) / .24 * Math.PI);
      const y = from.y + (to.y - from.y) * flight;
      const rise = Math.min(Math.max(0, y - floor), lift * 4 * flight * (1 - flight));
      const angle = to.turn + turn * (1 - flight) + twist * (scene === 'letters' ? Math.sin(4 * Math.PI * flight) : hop);
      at = { x: from.x + (to.x - from.x) * flight, y: y - rise - bounce * hop, turn: angle };
    }
    setSvg(stage.things[nth]!, { transform: turned(at) });
    setSvg(wanted[nth]!, { display: 'none' });
  };
  const draw = (): void => {
    const { position } = catching;
    stage.draw(position);
    stage.things.forEach((thing, i) => { if (i >= catching.caught) setSvg(thing, { transform: turned(stage.at(position, i)) }); });
    const lit = sincePress < SECONDS.shut;
    if (!lit && !catching.done && aimed !== catching.caught) aim(catching.caught);
    const sought = !catching.done && aimed === catching.caught;
    const ready = sought && !lit && catching.withinReach;
    const held = aiming !== null;
    const opportunity = sought && !lit && !held && catching.canBrace(clack());
    bench.classList.toggle('catch-braceable', opportunity);
    bench.classList.toggle('catch-braced', catching.braced);
    const label = held ? ready ? s.now : catching.braced ? s.braking : s.release : opportunity ? s.brace : s.aim;
    if (aimButton.textContent !== label) {
      if (held && ready) audio.play('probe_feel', 0.4, 1.3);
      aimButton.textContent = label;
    }
    bench.classList.toggle('catch-ready', ready);
    arc.classList.toggle('catch-shut', lit);
    arc.classList.toggle('catch-missed', lit && ringFor > 0);
    setSvg(grip, { display: lit && ringFor === 0 ? 'inline' : 'none' });
    const edge = sought && !lit ? catching.entering : null;
    setSvg(entry.start, { display: edge === 'start' ? 'inline' : 'none' });
    setSvg(entry.end, { display: edge === 'end' ? 'inline' : 'none' });
    setSvg(arc, { display: lit || sought ? 'inline' : 'none' });
    const at = sought ? move(stage.at(position, aimed)) : '';
    setSvg(dot, { display: sought ? 'inline' : 'none', ...(sought ? { transform: at } : {}) });
    setSvg(breath, held && catching.breathLeft > 0
      ? { display: 'inline', transform: `${at} rotate(-90)`, 'stroke-dashoffset': (1 - catching.breathLeft).toFixed(3) }
      : { display: 'none' });
    setSvg(miss, { display: ringFor > 0 ? 'inline' : 'none', opacity: Math.min(1, ringFor / SECONDS.ring * 2).toFixed(2) });
    if (hopping) putDown(hopping.nth, hopping.from, hopping.since / SECONDS.hop);
  };

  const cue = ([sound, volume, rate]: Cue): void => audio.play(sound, volume, rate);
  /** Lost at `position`: what was hanging or stacked comes down, and a wheel goes on turning. */
  const comesDown = (position: number): ((dt: number) => void) => {
    let since = 0;
    const { round, down } = SOUNDS[scene];
    return dt => {
      const was = since;
      since += dt;
      const past = (at: number): number => position + at * NEEDLE_PACE;
      const place = stage.falls?.(position, since) ?? (nth => stage.at(past(since), nth));
      if (!stage.falls) stage.draw(past(since));
      for (let nth = catching.caught; nth < CATCHES; nth++) setSvg(stage.things[nth]!, { transform: turned(place(nth)) });
      if (hopping) putDown(hopping.nth, hopping.from, (hopping.since += dt) / SECONDS.hop);
      const passes = (at: number): number => Math.floor(past(at) - clack());
      if (down ? was < down.at && since >= down.at : passes(since) > passes(was)) cue(down?.cue ?? round);
    };
  };
  const take = (): void => {
    if (aiming !== null || sincePress < SECONDS.shut || !desk.gesture()) return;
    const nth = catching.caught;
    const at = stage.at(catching.position, nth);
    const result = catching.grab();
    sincePress = 0;
    if (result === 'caught') {
      setSvg(grip, { transform: onTrack(stage, catching.position, nth) });
      if (hopping) putDown(hopping.nth, null, 1);
      hopping = { nth, from: at, since: still ? SECONDS.hop : 0 };
      ringFor = 0;
      stage.things[nth]!.classList.remove('catch-target');
      kept.append(stage.things[nth]!);
      audio.play('hand', 0.9, 1.15);
      if (still) cue(SOUNDS[scene].taken);
      count();
      if (catching.done) {
        draw();
        return desk.succeed();
      }
    } else {
      ringFor = SECONDS.ring;
      // Join the missed grip to the actual edge along the swing or the wheel, never through its hub.
      const gap = catchGap(catching.position, catching.bands[nth]!, width, catching.motion);
      const trace = Array.from({ length: 17 }, (_, i) => {
        const { x, y } = stage.at(catching.position + gap * i / 16, nth);
        return `${x.toFixed(1)} ${y.toFixed(1)}`;
      });
      setSvg(trail, { d: `M${trace.join('L')}` });
      setSvg(ring, { transform: move(at) });
      setSvg(direction, { transform: onTrack(stage, catching.position, nth, Math.sign(gap) * (result === 'early' ? 1 : -1)) });
      setSvg(edgeMark, { transform: onTrack(stage, catching.position + gap, nth) });
      const verdict = Math.abs(gap) <= width / 3 ? s.close[result] : s[result];
      audio.play('hand', 0.7, 0.8);
      if (catching.over) {
        draw();
        return desk.miss(`${verdict}. ${s.over[scene]}`, bench, { after: comesDown(catching.position), before: draw });
      }
      if (catching.toll) lost += desk.fumble(catching.toll);
      count(verdict);
    }
    desk.progress({ kind: 'timing', caught: catching.caught, empty: catching.empty });
    draw();
  };
  // The support and Aim share the same brake. A press elsewhere still takes instantly.
  holdable(button, picture, { held: () => false, take, letGo: () => {} });
  const startAiming = (source: NonNullable<typeof aiming>): void => {
    if (aiming !== null || sincePress < SECONDS.shut || !desk.gesture()) return;
    aiming = source;
    catching.steady(clack());
    if (catching.braced) audio.play('rope_take', .5, .82);
    showHeld(aimButton, true);
    draw();
  };
  const stopAiming = (): void => {
    aiming = null;
    catching.relax();
    showHeld(aimButton, false);
    draw();
  };
  // Aim without moving the mouse away from the chalk. The same brake and
  // the same release window apply as when holding the support or button.
  picture.addEventListener('pointerdown', event => {
    const down = event as PointerEvent;
    if (down.pointerType !== 'mouse' || down.button !== 2 || !down.isPrimary || down.shiftKey || down.ctrlKey) return;
    down.preventDefault();
    startAiming(down.pointerId);
    if (aiming === down.pointerId) picture.setPointerCapture(down.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) picture.addEventListener(type, event => {
    const up = event as PointerEvent;
    if (aiming !== up.pointerId) return;
    stopAiming();
    if (type === 'pointerup' && up.button === 2) take();
  });
  pressed(support, event => {
    event.stopPropagation();
    startAiming('support');
  }, event => {
    if (aiming !== 'support') return;
    stopAiming();
    if (event.type === 'pointerup') take();
  });
  const dropButton = (): void => { if (aiming === 'button') stopAiming(); };
  aimButton.addEventListener('pointercancel', dropButton);
  aimButton.addEventListener('lostpointercapture', dropButton);
  aimButton.addEventListener('blur', dropButton);
  desk.onPause(stopAiming);
  desk.onEscape(() => {
    if (aiming === null) return false;
    stopAiming();
    return true;
  });
  showHeld(aimButton, false);
  holdByButton(aimButton, {
    held: () => aiming === 'button',
    take: () => startAiming('button'),
    letGo: () => {
      stopAiming();
      take();
    },
  });

  desk.everyFrame(dt => {
    sincePress += dt;
    if (hopping) {
      const lands = SECONDS.hop * .76;
      if (hopping.since < lands && hopping.since + dt >= lands) cue(SOUNDS[scene].taken);
      hopping.since += dt;
    }
    ringFor = Math.max(0, ringFor - dt);
    const before = catching.position;
    const round = catching.update(dt);
    if (!catching.done) {
      const brush = stage.brushes?.(catching.caught);
      const passed = brush === undefined ? round : (brush - before + 1) % 1 < (catching.position - before + 1) % 1;
      if (passed) cue(SOUNDS[scene].round);
    }
    draw();
  });
  // Whatever an earlier visit took is where it put it.
  for (let nth = 0; nth < catching.caught; nth++) {
    kept.append(stage.things[nth]!);
    putDown(nth, null, 1);
  }
  draw();
  count();
  desk.board.append(bench);
}
