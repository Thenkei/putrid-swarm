import './circuit-board.css';
import { circuitCheck, instrumentFor, liveContact, planCircuit, refit, setContact, type CircuitCheck } from '../core/circuit-plan';
import type { Rng } from '../core/rng';
import { CIRCUIT_FUMBLE, circuitFreeTurns, circuitStep, circuitTiles, circuitTurnMinutes, PORTS, turnTile, type CircuitShape } from '../core/scavenge';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import { pressed } from './hold';
import type { MissEnding, SearchDesk } from './search-desk';
import { roomBackground } from './search-rooms';

const ARROWS: Readonly<Record<string, number>> = { ArrowUp: 1, ArrowRight: 2, ArrowDown: 4, ArrowLeft: 8 };

/** The current of a test runs along the line at so many tiles a second, then jumps for a while where the line stops (seconds, tiles). */
const TEST = { pace: 15, slowest: .34, jumps: .42, flicker: .045, reach: [.2, .46] } as const;
/** Seven broken rays round a contact, never twice the same. */
const jump = (): string => Array.from({ length: 7 }, (_, i) => {
  const angle = (i + Math.random() * .8) / 7 * 2 * Math.PI, bend = angle + (Math.random() - .5) * .7;
  const [near, far] = TEST.reach, long = near + (far - near) * Math.random();
  const at = (a: number, r: number): string => `${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`;
  return `M${at(angle, .09)}L${at(bend, long * .55)}L${at(angle, long)}`;
}).join('');

/** Turn pieces one at a time or chalk a route from either end. Clockwise turns cost the same daylight. */
export function circuitBoard(desk: SearchDesk, shape: CircuitShape, rng: Rng, key: string): void {
  const board = circuitTiles(rng, shape);
  const { tiles, side } = board;
  const start = board.inlet * side;
  const goal = board.outlet * side + side - 1;
  const s = S().scavenge, p = s.circuitPlan;
  const grid = el('div', { class: 'wire-grid' });
  const cable = el('i', { class: 'wire-start' });
  const lamp = el('i', { class: 'wire-finish' });
  cable.setAttribute('aria-hidden', 'true');
  lamp.setAttribute('aria-hidden', 'true');
  // Two pencil brackets sit on the same fittings used to start a trace.
  const bracket = (d: string) => svg('svg', { class: 'wire-bracket', viewBox: '0 0 40 40' }, [svg('path', { d })]);
  cable.append(bracket('M4 13Q5 7 11 7L31 6Q36 6 36 11 M6 28Q6 33 12 33L33 32Q36 32 37 28'));
  lamp.append(bracket('M6 11C11 1 27 -1 34 9 M5 28C11 39 27 41 35 29'));
  const casing = el('div', { class: 'wire-casing' }, [grid]);
  casing.style.setProperty('--side', String(side));
  casing.style.setProperty('--inlet-row', String(board.inlet));
  casing.style.setProperty('--outlet-row', String(board.outlet));
  if (desk.room) desk.board.style.setProperty('--ground', roomBackground(desk.room, 0.6));
  const free = circuitFreeTurns(board);
  const ends = fmt(s.circuitEnds, { a: s.rows[side][board.inlet]!, b: s.rows[side][board.outlet]! });
  const allowance = fmt(s.circuitAllowance, { free, duration: durationLabel(CIRCUIT_FUMBLE.minutesPerTurn / 60) });
  desk.hint(s.circuit, `${ends} ${allowance}`);

  const saved = desk.resume?.kind === 'circuit' ? desk.resume : null;
  // A retry can be saved as 'start' before a tile moves. Only actual old
  // rotations identify a board already being played without the live check.
  const instrument = saved && !saved.contacts ? null : instrumentFor(key, side);
  let contacts: readonly number[] = saved?.contacts ?? [];
  let check: CircuitCheck | null = null;
  let tested = false;
  const rotations = tiles.map((_, i) => saved?.rotations[i] ?? 0);
  refit(board, rotations);
  let turns = saved?.turns ?? 0;
  let fumbled = desk.lostBefore;
  const save = (): void => desk.progress({
    kind: 'circuit', turns, rotations: [...rotations], ...(instrument && { contacts }),
  });
  const count = (): void => {
    if (check) return;
    desk.status(fumbled > 0 ? fmt(s.circuitFumbled, { n: turns, duration: durationLabel(fumbled / 60) })
      : fmt(s.circuitTurns, { n: turns, free }), fumbled > 0);
  };

  const layer = (name: string, parts: SVGElement[]) => svg('svg', {
    class: name, viewBox: `0 0 ${side} ${side}`, 'aria-hidden': 'true',
  }, parts);
  const center = (i: number) => `${i % side + .5},${Math.floor(i / side) + .5}`;
  const pulse = svg('polyline');
  const fault = svg('g', { class: 'wire-break' }, [
    svg('circle', { r: .13 }), svg('path', { d: 'M-.05,-.05 L.05,.05 M.05,-.05 L-.05,.05' }),
  ]);
  const signal = layer('wire-signal', [pulse, fault]);
  /** The current goes as far as the line does, `route`, and jumps at the bad contact, `at`: that is where it blows. */
  const blows = (at: string, route = ''): MissEnding => {
    const run = svg('polyline', { class: 'wire-run', points: route, pathLength: 1 });
    const flash = svg('circle', { fill: 'url(#wire-flash)' }), rays = svg('path', { class: 'wire-rays' });
    const spark = svg('g', { transform: `translate(${at})`, display: 'none' }, [
      svg('radialGradient', { id: 'wire-flash' }, [['0', '#fffdf0', '1'], ['.3', '#ffe39a', '.85'], ['1', '#ff8a2a', '0']].map(([offset, color, opacity]) =>
        svg('stop', { offset: offset!, 'stop-color': color!, 'stop-opacity': opacity! }))),
      flash, rays,
    ]);
    const arrives = route ? Math.min(TEST.slowest, route.split(' ').length / TEST.pace) : 0;
    signal.append(run, spark);
    let since = 0, flicker = 0;
    return {
      after: dt => {
        const was = since;
        since += dt;
        setSvg(run, { 'stroke-dashoffset': (.18 - 1.18 * Math.min(1, since / (arrives || 1))).toFixed(3), display: since < arrives ? 'inline' : 'none' });
        const jumping = (since - arrives) / TEST.jumps;
        if (jumping < 0) return;
        if (was < arrives || !was) {
          audio.play('fuse_pop', .75);
          grid.classList.add('wire-blown');
        }
        const left = Math.max(0, 1 - jumping);
        setSvg(spark, { display: left ? 'inline' : 'none' });
        setSvg(flash, { r: (.3 + .5 * left).toFixed(3), opacity: (left * left).toFixed(3) });
        if (since < flicker) return;
        flicker = since + TEST.flicker;
        setSvg(rays, { d: jump(), opacity: (.35 + .65 * left).toFixed(3) });
      },
      before: () => {
        run.remove();
        spark.remove();
        grid.classList.remove('wire-blown');
      },
    };
  };
  /** How far the current gets: its route as points, and where it stops. */
  const line = () => {
    const contact = liveContact(board), { cells, end, port } = contact;
    const x = end % side + (port === 8 ? 0 : port === 2 ? 1 : .5);
    const y = Math.floor(end / side) + (port === 1 ? 0 : port === 4 ? 1 : .5);
    return { ...contact, stops: `${x},${y}`, route: [`-.12,${board.inlet + .5}`, ...cells.map(center), `${x},${y}`].join(' ') };
  };
  // The line is complete. These contacts are fixed to the actual path,
  // including when a player found a different way round the board.
  const checks = s.circuitCheck;
  const selection = (part: CircuitCheck): void => {
    const ready = contacts.length === part.answer.length;
    for (const cell of part.pads) {
      const button = buttons[cell]!;
      const clip = contacts.indexOf(cell);
      button.setAttribute('aria-pressed', String(clip >= 0));
      button.dataset.clip = clip < 0 || part.kind !== 'radios' ? '' : clip ? '−' : '+';
      if (part.kind === 'radios' && clip >= 0) button.setAttribute('aria-description', clip ? checks.minus : checks.plus);
      else button.removeAttribute('aria-description');
    }
    test.disabled = !ready;
    test.textContent = ready ? checks[part.kind].test : contacts.length ? checks.minus : checks[part.kind].select;
    const rule = fmt(checks[part.kind].rule, { n: part.steps ?? 0 });
    test.title = rule;
    test.setAttribute('aria-description', rule);
    desk.status(rule, false);
  };
  const inspect = (part: CircuitCheck, cells: readonly number[]): void => {
    grid.dataset.instrument = part.kind;
    const last = part.cut ?? cells.length - 1;
    const current = cells.slice(0, last + 1);
    if (part.cut !== undefined) {
      const a = cells[last]!, b = cells[last + 1]!;
      const x = (a % side + b % side + 1) / 2, y = (Math.floor(a / side) + Math.floor(b / side) + 1) / 2;
      setSvg(pulse, { points: [`-.12,${board.inlet + .5}`, ...current.map(center), `${x},${y}`].join(' ') });
      setSvg(fault, { transform: `translate(${x},${y})` });
    }
    // The stamped arrows stay legible even with the animated pulse turned off.
    for (const [i, a] of current.slice(0, -1).entries()) {
      const b = current[i + 1]!;
      const angle = b === a + 1 ? 0 : b === a - 1 ? 180 : b > a ? 90 : -90;
      signal.append(svg('path', { class: 'wire-arrow', d: 'M.43 -.085L.56 0 .43 .085Z', transform: `translate(${center(a)}) rotate(${angle})` }));
    }
    buttons.forEach((button, i) => {
      const pad = part.pads.includes(i);
      const live = current.includes(i);
      const horn = part.kind === 'siren' && i === goal;
      const label = [button.getAttribute('aria-label')];
      if (cells.includes(i)) label.push(live ? fmt(checks.live, { n: cells.indexOf(i) + 1 }) : checks.cold);
      if (pad) label.push(checks[part.kind].pad);
      if (horn) {
        label.push(checks.horn);
        button.append(svg('svg', { class: 'wire-horn', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
          svg('path', { d: 'M3 9H8L15 4V20L8 15H3ZM18 8Q22 12 18 16' }),
        ]));
      }
      button.classList.toggle('connected', live);
      button.tabIndex = pad ? 0 : -1;
      if (!pad) button.setAttribute('aria-disabled', 'true');
      button.setAttribute('aria-label', label.join(' · '));
      button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowRight ArrowDown ArrowLeft Home End Enter Space');
    });
    desk.hint(checks[part.kind].hint, checks.edit);
    selection(part);
  };
  const draw = (changes?: readonly number[]): void => {
    const { cells, complete, end, blocked, stops, route } = line();
    setSvg(pulse, { points: route });
    setSvg(fault, { transform: `translate(${stops})` });
    grid.classList.toggle('complete', complete);
    grid.classList.toggle('grounded', !complete && blocked === null);
    const diagnostic = complete ? p.lit : blocked === null ? fmt(p.frame, { n: end + 1 })
      : fmt(p.contact, { n: blocked + 1 });
    test.title = diagnostic;
    test.setAttribute('aria-description', diagnostic);
    test.textContent = complete ? p.lit : s.routeTest;
    buttons.forEach((button, i) => {
      if (!changes || changes[i]) {
        const ends = PORTS.filter(port => tiles[i]! & port);
        const rotor = el('span', { class: 'wire-rotor' }, ends.map(port => el('i', { class: `lead lead-${port}` })));
        if (changes) {
          rotor.classList.add('turned');
          rotor.style.setProperty('--turns', String(changes[i]));
        }
        rotor.setAttribute('aria-hidden', 'true');
        button.querySelector('.wire-rotor')?.remove();
        button.prepend(rotor);
        const sides = ends.map(port => s.directions[PORTS.indexOf(port)]).join(' / ');
        button.setAttribute('aria-label', [fmt(s.tile, { n: i + 1 }), sides, i === start ? p.cable : i === goal ? p.lamp : ''].filter(Boolean).join(' · '));
      }
      button.classList.toggle('connected', cells.includes(i));
      button.classList.toggle('wire-end', !complete && i === cells.at(-1));
      button.classList.toggle('wire-open', i === blocked);
      if (i === blocked || (!complete && blocked === null && i === end)) button.setAttribute('aria-description', diagnostic);
      else button.removeAttribute('aria-description');
    });
    if (instrument && complete) {
      check = circuitCheck(instrument, cells);
      inspect(check, cells);
    }
  };

  const commit = (changes: readonly number[]): void => {
    let minutes = 0;
    changes.forEach((n, i) => {
      for (let j = 0; j < n; j++) {
        tiles[i] = turnTile(tiles[i]!);
        minutes += circuitTurnMinutes(board, ++turns);
      }
      rotations[i] = (rotations[i]! + n) % 4;
    });
    if (minutes) fumbled += desk.fumble(minutes);
    save();
    draw(changes);
    count();
  };

  const path: number[] = [];
  const chalk = svg('polyline');
  // Point the stub at the rejected contact. Keep the cross upright even
  // when the player tried to jump diagonally across the board.
  const cross = svg('path', { d: 'M.44 -.06L.56 .06 M.56 -.06L.44 .06' });
  const stop = svg('g', { class: 'wire-stop' }, [
    svg('path', { d: 'M.08 0H.37' }), svg('circle', { cx: .5, r: .14 }), cross,
  ]);
  const sketch = layer('wire-sketch', [chalk, stop]);
  const test = desk.button(s.routeTest, () => {
    tested = true;
    test.disabled = true;
    if (check) {
      const { answer } = check;
      const wrong = contacts.find((cell, i) => cell !== answer[i]);
      if (wrong === undefined) return desk.succeed();
      buttons[wrong]!.classList.add('missed-choice');
      return desk.miss(fmt(checks[check.kind].miss, { n: check.steps ?? 0 }), grid, { ...blows(center(wrong)), advice: checks[check.kind].hint });
    }
    const { blocked, end, complete, cells, stops, route } = line();
    if (complete) return desk.succeed();
    const index = blocked ?? end;
    buttons[index]!.classList.add('missed-choice');
    desk.miss(cells.length ? test.title : s.inletBlocked, grid, blows(stops, route));
  });
  const clear = el('button', { class: 'salvage-piece', text: p.clear, onClick: () => cancelDraft() });
  const apply = el('button', { class: 'salvage-piece wire-fit', text: p.fit, onClick: () => {
    const plan = planCircuit(board, path, turns);
    if (plan.state !== 'complete') return;
    reset();
    if (plan.turns && desk.gesture()) {
      commit(plan.rotations);
      audio.play('bolt_seat', .65);
    }
    const first = check ? buttons[Math.min(...check.pads)]! : test;
    first.focus({ preventScroll: true });
  } });
  const actions = el('div', { class: 'wire-actions' }, [clear, apply]);

  // Reject only the stroke, not the draft. The next click or arrow still
  // starts from the last good contact. Even its loose rotor stays put.
  let rejected: number | undefined;
  const preview = (next?: number): void => {
    const plan = planCircuit(board, next === undefined ? path : [...path, next], turns);
    rejected = undefined;
    if (next !== undefined) {
      if (plan.errorAt === undefined) path.push(next);
      else rejected = next;
    }
    const active = path.length > 0;
    const tip = path.at(-1);
    const drawn = rejected === undefined ? plan : planCircuit(board, path, turns);
    if (rejected !== undefined && tip !== undefined) {
      const dx = rejected % side - tip % side;
      const dy = Math.floor(rejected / side) - Math.floor(tip / side);
      const degrees = Math.atan2(dy, dx) * 180 / Math.PI;
      setSvg(stop, { transform: `translate(${center(tip)}) rotate(${degrees})` });
      setSvg(cross, { transform: `rotate(${-degrees} .5 0)` });
    } else stop.removeAttribute('transform');
    if (active && test.parentNode) {
      test.replaceWith(actions);
      // Changing the preview must not replay old rotations when the pencil lifts.
      grid.querySelectorAll('.turned').forEach(rotor => rotor.classList.remove('turned'));
    } else if (!active) actions.replaceWith(test);
    apply.disabled = plan.state !== 'complete';
    grid.classList.toggle('planning', active);
    buttons.forEach((button, i) => {
      button.classList.toggle('planned', path.includes(i));
      button.classList.toggle('tip', tip === i);
      button.classList.toggle('snag', active && plan.errorAt === i);
      const n = drawn.rotations[i]!;
      button.style.setProperty('--twist', String(n));
      if (n) {
        button.dataset.twist = String(n);
        button.setAttribute('aria-description', n === 1 ? p.one : fmt(p.many, { n }));
      } else {
        delete button.dataset.twist;
        button.removeAttribute('aria-description');
      }
    });
    if (tip === undefined) { draw([]); return count(); }
    const reverse = path[0] === goal;
    const left = `0,${board.inlet + .5}`, right = `${side},${board.outlet + .5}`;
    const points = [reverse ? right : left, ...path.map(center)];
    if (plan.state === 'complete') points.push(reverse ? left : right);
    chalk.setAttribute('points', points.join(' '));
    if (plan.errorAt !== undefined) {
      let message = p[plan.state];
      if (plan.errorAt === (reverse ? start : goal)) {
        if (plan.state === 'straight') message = reverse ? p.cableStraight : p.lampStraight;
        if (plan.state === 'elbow') message = p.lampElbow;
      }
      const reason = fmt(message, { n: plan.errorAt + 1 });
      buttons[tip]!.setAttribute('aria-description', reason);
      desk.status(reason, true);
      audio.play('deny', .35);
      return;
    }
    if (path.length > 1) audio.play(plan.state === 'complete' ? 'relay_spring' : 'click', .28, .96 + path.length * .025);
    const price = `${p[plan.state]} · ${plan.turns === 1 ? p.one : fmt(p.many, { n: plan.turns })}`;
    // The drive home is protected and may cap what the day can still lose.
    const loss = plan.minutes ? fmt(p.loss, { duration: durationLabel(plan.minutes / 60) }) : '';
    desk.status(loss ? `${price} · ${loss}` : price, plan.minutes > 0);
  };
  const reset = (): void => {
    if (!path.length) return;
    path.length = 0;
    preview();
  };
  const cancelDraft = (): boolean => {
    if (!path.length) return false;
    const origin = path[0]!;
    grip = null;
    reset();
    buttons[origin]!.focus({ preventScroll: true });
    return true;
  };
  desk.onEscape(cancelDraft);
  const visit = (cell: number): void => {
    if (cell === (rejected ?? path.at(-1))) return;
    const prior = path.indexOf(cell);
    if (prior >= 0) {
      path.length = prior + 1;
      preview();
    } else if (!path.length || planCircuit(board, path, turns).state === 'open') {
      preview(cell);
    }
  };
  const buttons = tiles.map((_, index) => {
    // Once the pencil is down, lifting a finger to see under it and tapping
    // the next contact must never erase the line or pay for a rotation.
    const button = el('button', { onClick: () => {
      if (tested) return;
      if (check) {
        if (!check.pads.includes(index)) return;
        contacts = setContact(check, contacts, index);
        save();
        selection(check);
        audio.play('bolt_seat', .46);
        return;
      }
      if (path.length) {
        visit(index);
        buttons[path.at(-1)!]!.focus({ preventScroll: true });
        return;
      }
      if (!desk.gesture()) return;
      audio.play('click');
      commit(tiles.map((_, i) => Number(i === index)));
    } });
    button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowRight ArrowDown ArrowLeft Home End Backspace Enter Escape');
    if (index === start || index === goal) button.classList.add('wire-inlet');
    return button;
  });

  // Arrows default to the cable. Home and End put the pencil on a chosen terminal.
  grid.addEventListener('keydown', event => {
    if (tested || event.altKey || event.ctrlKey || event.metaKey) return;
    if (check) {
      const cell = buttons.indexOf(event.target as HTMLButtonElement);
      if (cell < 0) return;
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
      const port = ARROWS[event.key];
      if (!port && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const next = port ? circuitStep(cell, port, side) : event.key === 'Home' ? start : goal;
      if (next !== null) buttons[next]!.focus({ preventScroll: true });
      return;
    }
    if (event.key === 'Enter' && path.length) {
      event.preventDefault();
      if (!event.repeat) apply.click();
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      path.length = 0;
      preview(event.key === 'Home' ? start : goal);
    } else if (event.key === 'Backspace' && path.length) {
      event.preventDefault();
      if (path.length === 1 && rejected === undefined) { cancelDraft(); return; }
      if (rejected === undefined) path.pop();
      preview();
    } else {
      const port = ARROWS[event.key];
      if (!port) return;
      event.preventDefault();
      if (event.repeat) return;
      if (!path.length) visit(start);
      const next = circuitStep(path.at(-1)!, port, side);
      if (next !== null) visit(next);
    }
    buttons[path.at(-1) ?? start]!.focus({ preventScroll: true });
  });

  let grip: { pointer: number; from: number; tracing: boolean } | null = null;
  const at = (event: PointerEvent): number | undefined => {
    const rect = grid.getBoundingClientRect();
    const x = Math.floor(side * (event.clientX - rect.x) / rect.width);
    const y = Math.floor(side * (event.clientY - rect.y) / rect.height);
    if (x >= 0 && x < side && y >= 0 && y < side) return y * side + x;
  };
  // A fast swipe can skip a pointer sample. Fill in crossed cells on a straight line only.
  const drag = (event: PointerEvent): void => {
    if (check || grip?.pointer !== event.pointerId) return;
    const cell = at(event);
    if (cell === undefined) return;
    if (!grip.tracing) {
      if (cell === grip.from) return;
      if (!path.length && grip.from !== start && grip.from !== goal) {
        grip = null;
        desk.status(p.begin, false);
        return;
      }
      grip.tracing = true;
      visit(grip.from);
    }
    const last = path.at(-1);
    if (last === undefined || cell === (rejected ?? last)) return;
    if (last === cell) return visit(cell);
    const stride = Math.floor(cell / side) === Math.floor(last / side) ? 1 : cell % side === last % side ? side : 0;
    if (stride) {
      const step = stride * Math.sign(cell - last);
      for (let i = last + step; i !== cell; i += step) {
        visit(i);
        if (rejected !== undefined) return;
      }
    }
    visit(cell);
  };
  pressed(grid, event => {
    if (grip || tested) return;
    const tracing = event.target === cable || event.target === lamp;
    if (check && tracing) return;
    const from = event.target === lamp ? goal : event.target === cable ? start : at(event);
    if (from !== undefined) {
      grip = { pointer: event.pointerId, from, tracing };
      if (tracing) {
        path.length = 0;
        preview(from);
      }
    }
  }, event => {
    if (grip?.pointer !== event.pointerId) return;
    if (event.type === 'pointerup') drag(event);
    if (!grip) return;
    const { from, tracing } = grip;
    grip = null;
    if (event.type !== 'pointerup') return;
    if (tracing && path.length) buttons[path.at(-1)!]!.focus({ preventScroll: true });
    if (!tracing && at(event) === from) buttons[from]!.click();
  });
  grid.addEventListener('pointermove', event => {
    if (grip?.pointer !== event.pointerId) return;
    for (const sample of event.getCoalescedEvents?.() ?? []) drag(sample);
    drag(event);
  });
  // Pointer taps were delivered on release. Keep synthetic clicks for keyboard and assistive input.
  grid.addEventListener('click', event => { if (event.detail > 0) event.stopPropagation(); }, true);
  test.addEventListener('keydown', event => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); });
  desk.onPause(() => { grip = null; });
  draw();
  count();
  grid.append(...buttons, signal, sketch, cable, lamp);
  desk.board.append(casing, test);
}
