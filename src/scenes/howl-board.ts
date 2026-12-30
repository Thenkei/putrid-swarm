import { calmMotion } from '../engine/motion';
import './howl-board.css';
import { Howl, HOWL, HOWL_FUMBLE, type HowlShape } from '../core/howl';
import type { Rng } from '../core/rng';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { holdInPicture, pressed, showHeld } from './hold';
import { move, painted, pointIn, shade, view, within, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';

/** Where the room the mic is moved in starts in the picture, on the speaker's side. */
const CORNER: Point = { x: 160, y: 76 };
const SPEAKER: Point = { x: 84, y: 106 };
/** Those in the street stand over the wall in cells this size, one every `step`. */
const STREET = { x: 174, y: 1, step: 60, width: 62, height: 49 } as const;
const TURN_SECONDS = 0.26;
/** Found: they come to the wall one after the other, lean over it, and the howl dies with nobody left to hear it. */
const COMING = { each: .07, seconds: .42, larger: .34, over: 5 } as const;

/** The mic hangs back from its head by this much, in degrees, and swings a little farther behind a quick move. */
const MIC = { lean: -32, swing: 16, length: 52 } as const;
/** Where its lead goes in, on the amplifier's panel, and the floor its slack lies on. */
const SOCKET: Point = { x: 106, y: 66 };
const FLOOR = 166;

/** Hertz of each note when it is almost gone: every one is lower than the one before. All of them rise as they swell. */
const NOTES = [500, 405, 330] as const;
const WAVES = [0, 1, 2, 3, 4] as const;
const WAVE = { first: 38, last: 350, halfAngle: 0.62, perSecond: 0.85 } as const;

/** Units a second the arrows move the mic at. A key has no light touch of its own: the lower the howl, the slower it goes. */
const arrowSpeed = (level: number): number => 180 * Math.min(1, 0.3 + 1.1 * level);
const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

/** One of them, seen from behind until the howl makes them turn. */
function passerBy(i: number, still: boolean): { readonly root: SVGElement; turn(turned: boolean): void; update(dt: number): void } {
  const { x, y, step, width, height } = STREET;
  const left = x + i * step, middle = left + width / 2;
  const [away, turned] = (['street-away', 'street-turned'] as const).map(name =>
    svg('g', {}, [within(left, y, width, height, [painted(name, left - i * width, y, width * HOWL.heads, height)])])) as [SVGElement, SVGElement];
  const pose = svg('g', {}, [away, turned]);
  const root = svg('g', { class: 'howl-listener' }, [pose]);
  let goal = 0, at = 0;
  const show = (): void => {
    // Edge on halfway round, which is where one drawing takes over from the other.
    setSvg(pose, { transform: `translate(${middle} 0) scale(${Math.max(0.05, Math.abs(1 - 2 * at)).toFixed(3)} 1) translate(${-middle} 0)` });
    setSvg(away, { display: at < 0.5 ? 'inline' : 'none' });
    setSvg(turned, { display: at < 0.5 ? 'none' : 'inline' });
  };
  show();
  return {
    root,
    turn: on => {
      goal = Number(on);
      if (still) at = goal;
      show();
    },
    update: dt => {
      if (at === goal) return;
      at += Math.sign(goal - at) * Math.min(Math.abs(goal - at), dt / TURN_SECONDS);
      show();
    },
  };
}

/** The howl: move a live mic about until its speaker goes quiet, and keep it there until the note has died. */
export function howlBoard(desk: SearchDesk, howlShape: HowlShape, rng: Rng): void {
  const s = S().scavenge.howl;
  const howl = new Howl(rng, howlShape);
  desk.hint(s.hint, fmt(s.allowance, { free: HOWL_FUMBLE.freeHeads, duration: durationLabel(HOWL_FUMBLE.minutesPerHead / 60) }));
  if (desk.resume?.kind === 'howl') howl.resume(desk.resume.dead, desk.resume.heads);
  let lost = desk.lostBefore;
  const still = calmMotion();

  const street = Array.from({ length: HOWL.heads }, (_, i) => passerBy(i, still));
  // The nearest to the speaker hears it first.
  const listen = (): void => street.forEach((one, i) => one.turn(i < howl.heads));
  const waves = WAVES.map(() => svg('path', { class: 'howl-wave' }));
  // A line on the coping tracks how close the next listener is to turning.
  const alert = svg('path', { class: 'howl-alert', d: 'M-24 0H24', pathLength: 1 });
  const warning = svg('g', { class: 'howl-warning' }, [
    svg('path', { class: 'howl-alert-track', d: 'M-24 0H24' }), alert,
    svg('path', { class: 'howl-startle', d: 'M-25 -37l-4 -5m9 2 -1 -7m-6 15 -5 -1' }),
  ]);
  const amp = svg('g', {}, [painted('amp', 10, 36, 107, 128)]);
  // A soft patch on the floor moves with the note. The solid timer stays on the mic.
  const pocket = svg('circle', { class: 'howl-pocket', r: howlShape.quiet, pathLength: 100 });
  const tether = svg('line', { class: 'howl-tether' });
  const target = svg('path', { class: 'howl-destination', d: 'M0 -7L7 0 0 7 -7 0Z' });
  const sweep = svg('g', { class: 'howl-sweep' }, [tether, target]);
  const hush = svg('circle', { class: 'howl-hush', r: 23, pathLength: 1, transform: 'rotate(-90)' });
  // The middle of its grille, 11 across and 9.5 down in the picture, is what listens.
  const body = svg('g', {}, [
    painted('mic', -11, -9.5, 22, 60),
    svg('path', { class: 'howl-pencil', d: 'M-17 8Q-24 -12 -8 -18M8 -18Q24 -10 17 8M-31 0H-17L-23 -5M31 0H17L23 5' }),
  ]);
  // The brass guard cups the head. Its point faces the weaker echo when there is one.
  const guard = svg('path', { class: 'howl-guard', d: 'M-8 12A15 15 0 1 1 8 12' });
  const echo = svg('circle', { class: 'howl-echo', pathLength: 100 });
  const reflected = svg('path', { class: 'howl-reflected', d: 'M-4 -14Q8 0 -4 14 M-9 -9Q-2 0 -9 9' });
  const cue = svg('path', { class: 'howl-cue', d: 'M18 -6L29 0 18 6 20 0Z' });
  const mic = svg('g', {}, [body, guard, echo, cue, hush]);
  const lead = ['ink', 'rubber', 'shine'].map(layer => svg('path', { class: `howl-lead howl-lead-${layer}` }));
  const picture = view('howl-scene', [svg('g', {}, [
    painted('howl-room', 0, 0, 480, 168), ...street.map(({ root }) => root),
    svg('g', { transform: 'translate(72 160)' }, [shade(66, 9)]), amp, ...waves, pocket, ...lead, sweep, warning, reflected, mic,
  ])]);

  const swell = el('i', { class: 'howl-level' });
  const gauge = el('div', { class: 'scene-gauge howl-gauge' }, [el('span', { text: s.gauge }), el('div', { class: 'scene-track' }, [swell])]);
  gauge.setAttribute('role', 'meter');
  gauge.setAttribute('aria-label', s.gauge);
  gauge.setAttribute('aria-valuemin', '0');
  gauge.setAttribute('aria-valuemax', '100');
  /** The keyboard's hold on the mic, and what to do with it in a few words. */
  const grip = el('button', { class: 'salvage-piece howl-grip' });
  grip.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight Space Shift');
  grip.setAttribute('aria-live', 'polite');
  const bench = el('div', { class: 'scene-bench' }, [gauge, grip]);
  bench.prepend(picture);

  /** From the moment it is picked up the mic is live, held or not, until the player looks away. */
  let live = false;
  let pushing: number | null = null;
  let steeringOnly = false;
  const save = (): void => desk.progress({ kind: 'howl', dead: howl.dead, heads: howl.heads });
  const count = (): void => {
    const told = [fmt(s.notes, { n: howl.dead, total: howlShape.notes }), fmt(s.heads, { n: howl.heads, total: HOWL.heads })];
    if (lost > 0) told.push(fmt(s.lost, { duration: durationLabel(lost / 60) }));
    desk.status(told.join(' · '), lost > 0);
  };

  let time = 0;
  let level = howl.level;
  let origin = howl.mic;
  let returning = false;
  /** How far behind it swings, and where it was a frame ago. */
  let swung = 0;
  let before = howl.mic.x;
  const swing = (dt: number): void => {
    const speed = (howl.mic.x - before) / Math.max(dt, 1e-3);
    before = howl.mic.x;
    const goal = still ? 0 : Math.max(-MIC.swing, Math.min(MIC.swing, speed * 0.09));
    swung += (goal - swung) * (1 - Math.exp(-dt * 9));
  };
  const prompt = (quieter: Point | null): string => {
    if (howl.heads === HOWL.heads) return s.caught;
    if (!live) return s.take;
    if (howl.level === 0) return pushing !== null && howl.cupped && sweeping() ? s.brake : s.keep;
    if (returning) return s.cast;
    if (howl.distraction > 0) return s.away;
    if (howl.dipped) return howl.canEcho ? s.bait : s.drops;
    if (!howl.cupped) return s.seek;
    if (!quieter) return s.sweep;
    return quieter.x > 0 ? s.right : quieter.x < 0 ? s.left : quieter.y < 0 ? s.up : s.down;
  };
  /** Seconds since the last head turned. */
  let coming = 0;
  const sweeping = (): boolean => Math.hypot(howl.destination.x - howl.mic.x, howl.destination.y - howl.mic.y) > 26;
  const draw = (): void => {
    const shake = live && !still ? level : 0;
    const lean = MIC.lean + swung, angle = lean * Math.PI / 180;
    setSvg(body, { transform: `rotate(${lean.toFixed(1)})` });
    // Out of the end of the mic the way it points, down to the floor, and back up to the amplifier.
    const tail = { x: CORNER.x + howl.mic.x - MIC.length * Math.sin(angle), y: CORNER.y + howl.mic.y + MIC.length * Math.cos(angle) };
    const d = `M${tail.x.toFixed(1)} ${tail.y.toFixed(1)}C${(tail.x - 34 * Math.sin(angle)).toFixed(1)} ${FLOOR + 14} ${SOCKET.x + 70} ${FLOOR + 6} ${SOCKET.x + 34} ${FLOOR - 14}S${SOCKET.x + 26} ${SOCKET.y} ${SOCKET.x} ${SOCKET.y}`;
    for (const layer of lead) setSvg(layer, { d });
    setSvg(amp, { transform: move({ x: shake * 1.1 * Math.sin(time * 97), y: shake * 0.7 * Math.sin(time * 83) }) });
    setSvg(mic, { transform: move({ x: CORNER.x + howl.mic.x + shake * Math.sin(time * 91), y: CORNER.y + howl.mic.y + shake * Math.cos(time * 79) }) });
    // At the foot of the picture, raise the ring so a complete circle is still visible.
    setSvg(hush, {
      transform: `translate(0 ${Math.min(0, 168 - 25 - CORNER.y - howl.mic.y).toFixed(1)}) rotate(-90)`,
      'stroke-dasharray': `${howl.dying.toFixed(3)} 1`, opacity: howl.dying > 0 ? 1 : 0,
    });
    const centre = howl.pocket;
    // Show only the player's own destination. The mic can trail well
    // behind a fingertip while its grille is covered.
    if (live && sweeping()) {
      const { x, y } = howl.destination;
      setSvg(sweep, { opacity: 1, transform: move({ x: CORNER.x + x, y: CORNER.y + y }) });
      setSvg(tether, { x2: howl.mic.x - x, y2: howl.mic.y - y });
    } else setSvg(sweep, { opacity: 0 });
    setSvg(pocket, centre ? {
      cx: CORNER.x + centre.x, cy: CORNER.y + centre.y, opacity: Math.min(1, howl.dying * 9),
    } : { opacity: 0 });
    const quieter = live && howl.cupped ? howl.quieter : null;
    setSvg(guard, { opacity: howl.cupped ? 1 : 0, transform: `rotate(${lean.toFixed(1)})` });
    setSvg(cue, { opacity: quieter ? 1 : 0, transform: quieter ? `rotate(${Math.atan2(quieter.y, quieter.x) * 180 / Math.PI})` : '' });
    // The echo closes on the grille. Uncover as it arrives to send it over
    // the wall. A listener leans in toward the mic, or away after the throw.
    const ring = live ? howl.echo : null;
    if (ring === 1 && !returning) audio.play('radio_knob', .26, 1.25);
    returning = ring === 1;
    const relief = live ? howl.distraction : 0;
    setSvg(echo, ring === null ? { opacity: 0 } : {
      r: still ? 19 : 17 + 15 * (1 - ring), opacity: Math.min(1, ring * 3),
      'stroke-dasharray': `${100 * ring} 100`, transform: 'rotate(-90)',
    });
    bench.classList.toggle('howl-returning', returning);
    bench.classList.toggle('howl-diverted', relief > 0);
    const listener = { x: STREET.x + STREET.step * howl.heads + STREET.width / 2, y: STREET.y + STREET.height + 4 };
    if (!still) {
      const lean = live ? relief > 0 ? 9 * Math.sin(Math.PI * relief) : -6 * howl.attention : 0;
      street.forEach(({ root }, i) => {
        if (i === howl.heads) setSvg(root, { transform: `rotate(${lean.toFixed(2)} ${listener.x} ${listener.y})` });
        else if (coming > 0) {
          const along = Math.min(1, Math.max(0, (coming - i * COMING.each) / COMING.seconds)), near = 1 - (1 - along) ** 3;
          const middle = STREET.x + STREET.step * i + STREET.width / 2, sway = 2.5 * Math.sin(coming * 9 + i * 2) * near;
          setSvg(root, { transform: `translate(${middle} ${STREET.y + STREET.height + COMING.over * near}) rotate(${sway.toFixed(2)}) scale(${(1 + COMING.larger * near).toFixed(3)}) translate(${-middle} ${-STREET.y - STREET.height})` });
        } else root.removeAttribute('transform');
      });
      const along = Math.min(1, (1 - relief) * 2.8);
      if (along < 1) {
        const x = CORNER.x + origin.x, y = CORNER.y + origin.y;
        const dx = listener.x - x, dy = listener.y - y;
        setSvg(reflected, {
          opacity: Math.min(1, (1 - along) * 4),
          transform: move({ x: x + along * dx, y: y + along * dy }) + ` rotate(${Math.atan2(dy, dx) * 180 / Math.PI})`,
        });
      } else setSvg(reflected, { opacity: 0 });
    } else setSvg(reflected, { opacity: 0 });
    const urgent = relief === 0 && howl.attention >= 0.65 && howl.level > 0;
    warning.classList.toggle('urgent', urgent);
    setSvg(warning, {
      opacity: live ? 1 : 0,
      transform: move(listener),
    });
    setSvg(alert, { 'stroke-dasharray': `${howl.attention.toFixed(3)} 1` });
    waves.forEach((wave, i) => {
      const along = (i + (still ? 0.5 : time * WAVE.perSecond % 1)) / WAVES.length;
      const r = WAVE.first + (WAVE.last - WAVE.first) * along;
      const x = SPEAKER.x + r * Math.cos(WAVE.halfAngle), up = r * Math.sin(WAVE.halfAngle);
      setSvg(wave, {
        d: `M${x.toFixed(1)} ${(SPEAKER.y - up).toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x.toFixed(1)} ${(SPEAKER.y + up).toFixed(1)}`,
        stroke: `hsl(${(44 - 30 * level).toFixed(0)} 95% ${(84 - 24 * level).toFixed(0)}%)`,
        'stroke-width': (1 + 4.5 * level).toFixed(2),
        opacity: (Math.min(1, level * 2.2) * (1 - along) ** 0.7).toFixed(3),
      });
    });
    swell.style.width = `${(level * 100).toFixed(1)}%`;
    gauge.classList.toggle('loud', level > 0.66);
    // A reader is told in steps it can follow, and of silence only when it is one.
    gauge.setAttribute('aria-valuenow', String(Math.ceil(howl.heard * 10) * 10));
    const told = prompt(quieter);
    const warn = live && urgent && !returning;
    grip.classList.toggle('urgent', warn);
    const message = warn ? `${s.warn} · ${told}` : told;
    if (grip.textContent !== message) grip.textContent = message;
  };
  const sing = (): void => {
    const note = NOTES[Math.min(howl.dead, NOTES.length - 1)]!;
    // It never quite holds its pitch.
    audio.hum('pa_howl', live && howl.level > 0 ? 0.1 + 0.9 * level : 0, note * (1 + 0.34 * howl.level - .12 * howl.distraction) * (1 + 0.008 * Math.sin(time * 33)));
  };
  const quiet = (): void => {
    live = false;
    pushing = null;
    howl.uncover(false);
    cupping.clear();
    held.clear();
    showHeld(grip, false);
    sing();
    draw();
  };

  const held = new Set<string>();
  const cupping = new Set<string>();
  const cover = (key: string): void => {
    cupping.add(key);
    if (pushing !== null) steeringOnly = true;
  };
  const covered = (): boolean => cupping.size > 0 || (pushing !== null && !steeringOnly);
  const uncover = (intentional: boolean): void => {
    if (!live || covered()) return;
    if (howl.uncover(intentional)) {
      origin = howl.mic;
      audio.play('radio_squelch', .28, .85);
    }
    draw();
  };
  const take = (): boolean => {
    if (live) return true;
    if (!desk.gesture()) return false;
    live = true;
    showHeld(grip, true);
    audio.play('hand', 0.6);
    save();
    count();
    return true;
  };
  showHeld(grip, false);
  grip.addEventListener('click', take);
  // With two fingers, the one on the grille can throw an echo while
  // the other keeps steering. Take a new drag to cup it one-handed.
  pressed(grip, () => { if (take()) cover('pointer'); }, event => {
    cupping.delete('pointer');
    uncover(event.type === 'pointerup');
  }, { twoHanded: true });
  grip.addEventListener('keydown', event => {
    // Shift can be the first half of the hint shortcut. Releasing it then must not cast an echo.
    if (event.key === '?' && cupping.delete('Shift')) uncover(false);
    if (event.key === 'Shift' || event.key === ' ') {
      if (event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) take();
      }
      if (live) cover(event.key);
      return;
    }
    if (!(event.key in ARROWS)) return;
    event.preventDefault();
    if (live) held.add(event.key);
  });
  grip.addEventListener('keyup', event => {
    held.delete(event.key);
    if (cupping.delete(event.key)) uncover(true);
  });
  grip.addEventListener('blur', () => { held.clear(); cupping.clear(); uncover(false); });

  /** From the pointer to the mic: a finger pushes it from wherever it lies, so as not to cover it; a mouse has it in hand. */
  let from: Point = { x: 0, y: 0 };
  const follow = (event: PointerEvent): void => {
    const { x, y } = pointIn(picture, event);
    howl.carry({ x: x + from.x, y: y + from.y });
  };
  let lifted = false;
  picture.addEventListener('pointerup', event => { lifted = (event as PointerEvent).pointerId === pushing; });
  holdInPicture(picture, event => {
    if (!take()) return;
    const { x, y } = pointIn(picture, event);
    pushing = event.pointerId;
    steeringOnly = cupping.size > 0;
    from = event.pointerType === 'mouse' ? { x: -CORNER.x, y: -CORNER.y } : { x: howl.mic.x - x, y: howl.mic.y - y };
    follow(event);
  }, () => {
    pushing = null;
    if (cupping.size) howl.releaseSweep(lifted);
    else uncover(lifted);
    lifted = false;
  }, { twoHanded: true });
  picture.addEventListener('pointermove', event => {
    const pointer = event as PointerEvent;
    if (!live || (pushing === null ? pointer.pointerType !== 'mouse' : pointer.pointerId !== pushing)) return;
    if (pointer.pointerType === 'mouse') from = { x: -CORNER.x, y: -CORNER.y };
    follow(pointer);
  });
  desk.onPause(quiet);

  desk.everyFrame(dt => {
    for (const one of street) one.update(dt);
    if (!live) return;
    time += dt;
    howl.cupped = covered();
    swing(dt);
    if (held.size) {
      const way = [...held].reduce((sum, key) => ({ x: sum.x + ARROWS[key]!.x, y: sum.y + ARROWS[key]!.y }), { x: 0, y: 0 });
      const far = arrowSpeed(howl.level) * (howl.cupped ? 0.45 : 1) * dt / Math.max(1, Math.hypot(way.x, way.y));
      howl.carry({ x: howl.mic.x + way.x * far, y: howl.mic.y + way.y * far });
    }
    const events = howl.update(dt);
    level += (howl.heard - level) * (1 - Math.exp(-dt * 24));
    for (const event of events) {
      switch (event) {
        case 'died':
          audio.play('knob', 0.5, 0.8);
          save();
          count();
          break;
        case 'turned':
          if (howl.toll > 0) lost += desk.fumble(howl.toll);
          audio.play('groan', 0.32);
          listen();
          save();
          count();
          break;
        case 'silence':
          count();
          level = 0;
          quiet();
          audio.play('knob', 0.8, 0.7);
          // They forget what they had turned for.
          for (const one of street) one.turn(false);
          return desk.succeed();
        case 'found':
          listen();
          for (const one of street) one.update(TURN_SECONDS);
          count();
          quiet();
          const heard = level;
          return desk.miss(s.found, bench, {
            after: dt => {
              if (!coming) audio.play('groan', .55);
              coming += dt;
              time += dt;
              level *= Math.exp(-dt * 6);
              draw();
            },
            before: () => { coming = 0; level = heard; draw(); },
          });
      }
    }
    sing();
    draw();
  });
  listen();
  draw();
  count();
  desk.board.append(bench);
}
