import './catch-board.css';
import { Catch, CATCH_FUMBLE, CATCHES } from '../core/catch';
import type { Rng } from '../core/rng';
import { CATCH_MOTION, type CatchScene } from '../core/scavenge';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { holdable } from './hold';
import { floor, move, painted, shade, view, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';
import type { PropName } from './search-props';

/** Where a thing is, and how far round it is turned, in degrees. */
interface Placed extends Point {
  readonly turn: number;
}

interface Stage {
  readonly behind: readonly SVGElement[];
  /** What the things pass behind. The hand stays in front of it all. */
  readonly over: readonly SVGElement[];
  /** Each of them, drawn around the point the hand closes on. */
  readonly things: readonly [SVGElement, SVGElement];
  /** Where the nth of them has got to, from 0 to 1 across the swing or round the turn. */
  at(position: number, nth: number): Placed;
  /** How far off the middle of the arc the hand waits, where it hides the least. */
  readonly waits: Point;
  /** Moves what carries them. */
  draw(position: number): void;
  /** Where it brushes against something on every turn. What swings is heard at both ends instead. */
  readonly brushes?: (nth: number) => number;
}

type Cue = readonly [sound: Sfx, volume: number, rate: number];
/** What it sounds like as it comes round, over and over, so kept low; then what the hand came away with. */
const SOUNDS: Readonly<Record<CatchScene, { readonly round: Cue; readonly taken: Cue }>> = {
  tools: { round: ['rail_creak', 0.1, 1.25], taken: ['tin', 0.5, 0.8] },
  chairs: { round: ['wagon_spring', 0.12, 1.1], taken: ['bolt_seat', 0.35, 1.5] },
  letters: { round: ['probe_feel', 0.5, 1.3], taken: ['probe_feel', 1, 0.8] },
  nuts: { round: ['knob', 0.3, 1.5], taken: ['tin', 0.4, 1.5] },
};

/** From a point of something that is turned to where that point is in the picture. */
function on({ x, y, turn }: Placed, across: number, down: number): Point {
  const angle = turn * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return { x: x + across * cos - down * sin, y: y + across * sin + down * cos };
}
const turned = (at: Placed): string => `${move(at)} rotate(${at.turn.toFixed(2)})`;

/** Degrees either side of three o'clock that a band may face: the hand comes from the right, clear of the hub. */
const FACING = 62;
/** Things going round with a wheel, each brought past the hand's side of it. */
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

const STAGES: Readonly<Record<CatchScene, (catching: Catch, ground: PropName) => Stage>> = {
  tools: () => {
    const nail = { x: 240, y: 7 };
    const board = svg('g', {}, [painted('tool-plank', -78, -5, 156, 39), svg('circle', { class: 'catch-nail', r: 3.4 })]);
    /** The end of each handle, under the nail. */
    const ends = [{ x: 47, y: 112 }, { x: -21, y: 113 }];
    const hanging = (position: number): Placed => ({ ...nail, turn: 36 * (1 - 2 * position) });
    return {
      behind: [painted('tool-wall', 0, 0, 480, 168), svg('g', { class: 'catch-rig' }, [board])],
      things: [
        svg('g', {}, [painted('held-wrench', -10, -96, 20, 103), svg('circle', { class: 'catch-nail', cx: 1, cy: -84, r: 2.6 })]),
        svg('g', {}, [painted('held-shears', -31.5, -99, 36, 103)]),
      ],
      over: [],
      at: (position, nth) => {
        const from = hanging(position), end = ends[nth]!;
        return { ...on(from, end.x, end.y), turn: from.turn };
      },
      waits: { x: 25, y: 4 },
      draw: position => setSvg(board, { transform: turned(hanging(position)) }),
    };
  },
  chairs: (_, ground) => {
    const chairs = Array.from({ length: 5 }, () => svg('g', {}, [painted('held-chair', -31, -85, 62, 85)]));
    const last = chairs.length - 1;
    const standing = (i: number, position: number): Placed => {
      const lean = 2 * position - 1, up = i / last;
      return { x: 226 + 82 * lean * up, y: 165 - 17 * i * (1 - 0.12 * Math.abs(lean)), turn: 17 * lean * up };
    };
    const pin = (): SVGElement => svg('g', {}, [painted('held-pin', -31, -10, 42, 20)]);
    return {
      behind: [...floor(ground), svg('g', { transform: 'translate(226 160)' }, [shade(52, 7)]), svg('g', { class: 'catch-rig' }, chairs)],
      things: [pin(), pin()],
      over: [],
      // By the ring, off the corner of the seat: the top chair's, then the next one's.
      at: (position, nth) => {
        const chair = standing(last - nth, position);
        return { ...on(chair, 45, -44), turn: chair.turn };
      },
      // Low enough to leave the top of the pile in sight.
      waits: { x: 36, y: 46 },
      draw: position => chairs.forEach((chair, i) => setSvg(chair, { transform: turned(standing(i, position)) })),
    };
  },
  letters: catching => {
    const hub = { x: 245, y: 92 };
    const wheel = svg('g', {}, [painted('wheel', -64, -64, 128, 128)]);
    const ride = riding(catching, hub, 41);
    // Across the spokes, each a little askew.
    const letter = (askew: number): SVGElement => svg('g', {}, [svg('g', { transform: `rotate(${askew})` }, [painted('held-letter', -19, -12.5, 38, 25)])]);
    return {
      behind: [painted('bike-room', 0, 0, 480, 168)],
      things: [letter(78), letter(104)],
      over: [wheel, painted('bike-fork', 0, 0, 480, 168)],
      at: ride,
      waits: { x: 23, y: 14 },
      draw: position => setSvg(wheel, { transform: turned({ ...hub, turn: 360 * position }) }),
      brushes: pastFork(catching),
    };
  },
  nuts: (catching, ground) => {
    const hub = { x: 250, y: 88 };
    const wheel = svg('g', {}, [painted('caster', -61, -61, 122, 122)]);
    const nut = (): SVGElement => svg('g', {}, [svg('g', { transform: 'rotate(90)' }, [painted('held-nut', -17, -14, 34, 22)])]);
    return {
      behind: [...floor(ground), svg('g', { transform: 'translate(252 150)' }, [shade(74, 10)]), wheel],
      things: [nut(), nut()],
      over: [painted('caster-mount', 0, 0, 280, 168)],
      at: riding(catching, hub, 37),
      waits: { x: 23, y: 14 },
      draw: position => setSvg(wheel, { transform: turned({ ...hub, turn: 360 * position }) }),
      brushes: pastFork(catching),
    };
  },
};

/** The hand goes away down to the right. */
const GONE: Point = { x: 180, y: 130 };
const SECONDS = {
  /** Shut on something and gone with it, then back for the next one. */
  away: 0.34, back: 0.24,
  /** Shut on nothing. A second tap in that time closes nothing more: the hand is already shut. */
  shut: 0.24,
  /** How long the ring stays where the thing was. */
  ring: 1.4,
} as const;

/** Half as wide as the arc is across: the dot goes through it with room to spare. */
const ARC_HALF = 6.5;
/** The stretch of its path where the hand can close on a thing, as one outline. */
function chalked(stage: Stage, from: number, width: number, nth: number): string {
  const points = Array.from({ length: 17 }, (_, i) => stage.at(from + width * i / 16, nth));
  const edge = (side: number): string[] => points.map(({ x, y }, i) => {
    const before = points[Math.max(0, i - 1)]!, after = points[Math.min(16, i + 1)]!;
    const long = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    return `${(x - side * (after.y - before.y) / long).toFixed(1)} ${(y + side * (after.x - before.x) / long).toFixed(1)}`;
  });
  return `M${[...edge(ARC_HALF), ...edge(-ARC_HALF).reverse()].join('L')}Z`;
}

/** The catch: something swings or turns past a hand that waits for it, and the hand closes the moment the player presses. */
export function catchBoard(desk: SearchDesk, action: string, scene: CatchScene, width: number, rng: Rng): void {
  const s = S().scavenge.catch;
  const catching = new Catch(rng, width, CATCH_MOTION[scene]);
  desk.hint(s.hint, fmt(s.allowance, { duration: durationLabel(CATCH_FUMBLE.minutesPerGrab / 60) }));
  if (desk.resume?.kind === 'timing') catching.resume(desk.resume.caught, desk.resume.empty);
  let lost = desk.lostBefore;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stage = STAGES[scene](catching, desk.floor);
  const hand = { open: painted('hand-open', -14, -30, 224, 158), shut: painted('hand-shut', -14, -30, 224, 158) };
  const arm = svg('g', {}, [hand.open, hand.shut]);
  const things = svg('g', { class: 'catch-things' }, stage.things);
  const carried = svg('g');
  const arc = svg('g', { class: 'catch-arc' }, [svg('path'), svg('path')]);
  const dot = svg('circle', { class: 'catch-dot', r: 4.4 });
  const ring = svg('circle', { class: 'catch-ring', r: 7.5, display: 'none' });
  const picture = view(`catch-scene catch-${scene}`, [svg('g', {}, [...stage.behind, things, ...stage.over, carried, arm, arc, ring, dot])]);
  const button = el('button', { class: 'salvage-piece', text: action });
  const bench = el('div', { class: 'scene-bench' }, [button]);
  bench.prepend(picture);

  /** The last time the hand closed: where, on which of them if any, and how long ago. */
  let closed: { readonly at: Placed; readonly holding: number | null; since: number } | null = null;
  let ringFor = 0;
  const middle = (nth: number): Placed => stage.at(catching.bands[nth]! + width / 2, nth);

  const count = (verdict = ''): void => desk.status([
    verdict, fmt(s.caught, { n: catching.caught, total: CATCHES }),
    catching.empty ? fmt(s.empty, { n: catching.empty, total: CATCH_FUMBLE.last }) : '',
    lost > 0 ? fmt(s.lost, { duration: durationLabel(lost / 60) }) : '',
  ].filter(Boolean).join(' · '), lost > 0);
  const aim = (): void => {
    const nth = catching.caught;
    for (const path of arc.children) setSvg(path as SVGElement, { d: chalked(stage, catching.bands[nth]!, width, nth) });
  };

  const drawHand = (): void => {
    const holding = closed?.holding ?? null;
    const shut = closed !== null && closed.since < (holding === null ? SECONDS.shut : SECONDS.away);
    setSvg(hand.open, { display: shut ? 'none' : 'inline' });
    setSvg(hand.shut, { display: shut ? 'inline' : 'none' });
    setSvg(carried, { display: shut ? 'inline' : 'none' });
    if (shut && closed) {
      const gone = holding === null || still ? 0 : (closed.since / SECONDS.away) ** 2;
      const at = { x: closed.at.x + GONE.x * gone, y: closed.at.y + GONE.y * gone, turn: closed.at.turn };
      setSvg(arm, { transform: move(at) });
      if (holding !== null) setSvg(stage.things[holding]!, { transform: turned(at) });
      return;
    }
    setSvg(arm, { display: catching.done ? 'none' : 'inline' });
    if (catching.done) return;
    const { x, y } = middle(catching.caught);
    const left = closed && holding !== null && !still ? Math.max(0, 1 - (closed.since - SECONDS.away) / SECONDS.back) ** 2 : 0;
    setSvg(arm, { transform: move({ x: x + stage.waits.x + GONE.x * left, y: y + stage.waits.y + GONE.y * left }) });
  };
  const draw = (): void => {
    const { position } = catching;
    stage.draw(position);
    stage.things.forEach((thing, i) => { if (i >= catching.caught) setSvg(thing, { transform: turned(stage.at(position, i)) }); });
    for (const mark of [arc, dot]) setSvg(mark, { display: catching.done ? 'none' : 'inline' });
    if (!catching.done) setSvg(dot, { transform: move(stage.at(position, catching.caught)) });
    setSvg(ring, { display: ringFor > 0 ? 'inline' : 'none', opacity: Math.min(1, ringFor / SECONDS.ring * 2).toFixed(2) });
    drawHand();
  };

  const cue = ([sound, volume, rate]: Cue): void => audio.play(sound, volume, rate);
  const take = (): void => {
    if (closed && closed.since < SECONDS.shut || !desk.gesture()) return;
    const nth = catching.caught;
    const at = stage.at(catching.position, nth);
    const result = catching.grab();
    if (result === 'caught') {
      closed = { at, holding: nth, since: 0 };
      ringFor = 0;
      carried.replaceChildren(stage.things[nth]!);
      audio.play('hand', 0.9, 1.15);
      cue(SOUNDS[scene].taken);
      count();
      if (catching.done) {
        draw();
        return desk.succeed();
      }
      aim();
    } else {
      closed = { at: middle(nth), holding: null, since: 0 };
      ringFor = SECONDS.ring;
      setSvg(ring, { transform: move(at) });
      audio.play('hand', 0.7, 0.8);
      if (catching.over) {
        draw();
        return desk.miss(`${s[result]}. ${s.over[scene]}`, bench);
      }
      if (catching.toll) lost += desk.fumble(catching.toll);
      count(s[result]);
    }
    desk.progress({ kind: 'timing', caught: catching.caught, empty: catching.empty });
    draw();
  };
  // Nothing goes on being held: the hand closes, once, as soon as it is told to.
  holdable(button, picture, { held: () => false, take, letGo: () => {} });

  desk.everyFrame(dt => {
    if (closed) closed.since += dt;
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
  if (!catching.done) aim();
  // Whatever an earlier visit took is no longer there.
  for (const thing of stage.things.slice(0, catching.caught)) thing.remove();
  draw();
  count();
  desk.board.append(bench);
}
