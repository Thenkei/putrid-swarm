import './circuit-board.css';
import { planCircuit } from '../core/circuit-plan';
import type { Rng } from '../core/rng';
import { CIRCUIT_FUMBLE, circuitFreeTurns, circuitStep, circuitTiles, circuitTurnMinutes, PORTS, traceCircuit, turnTile, type CircuitShape } from '../core/scavenge';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { svg } from '../engine/svg';
import { pressed } from './hold';
import type { SearchDesk } from './search-desk';
import { roomBackground } from './search-rooms';

const ARROWS: Readonly<Record<string, number>> = { ArrowUp: 1, ArrowRight: 2, ArrowDown: 4, ArrowLeft: 8 };

/** Turn pieces one at a time or chalk a route from the cable. The same clockwise turns cost the same daylight. */
export function circuitBoard(desk: SearchDesk, shape: CircuitShape, rng: Rng): void {
  const board = circuitTiles(rng, shape);
  const { tiles, side } = board;
  const start = board.inlet * side;
  const goal = board.outlet * side + side - 1;
  const s = S().scavenge, p = s.circuitPlan;
  const grid = el('div', { class: 'wire-grid' });
  const cable = el('i', { class: 'wire-start' });
  cable.setAttribute('aria-hidden', 'true');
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
  const rotations = tiles.map((_, i) => saved?.rotations[i] ?? 0);
  rotations.forEach((n, i) => {
    for (let j = 0; j < n; j++) tiles[i] = turnTile(tiles[i]!);
  });
  let turns = saved?.turns ?? 0;
  let fumbled = desk.lostBefore;
  const count = (): void => {
    desk.status(fumbled > 0 ? fmt(s.circuitFumbled, { n: turns, duration: durationLabel(fumbled / 60) })
      : fmt(s.circuitTurns, { n: turns, free }), fumbled > 0);
  };

  let previousRoute: string | null = null;
  const draw = (changes?: readonly number[]): void => {
    const trace = traceCircuit(board);
    const order = [...trace.lit];
    const route = order.map(index => `${index}:${tiles[index]}`).join(',');
    const traceChange = previousRoute !== null && route !== previousRoute;
    previousRoute = route;
    grid.classList.toggle('complete', trace.complete);
    buttons.forEach((button, i) => {
      const step = order.indexOf(i);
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
      if (traceChange) {
        button.querySelector('.route-glint')?.remove();
        if (step >= 0) {
          const glint = el('i', { class: 'route-glint', style: { animationDelay: `${120 + step * 55}ms` } });
          glint.setAttribute('aria-hidden', 'true');
          button.append(glint);
        }
      }
      button.classList.toggle('connected', step >= 0);
      button.classList.toggle('wire-end', !trace.complete && i === order.at(-1));
    });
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
    desk.progress({ kind: 'circuit', turns, rotations: [...rotations] });
    draw(changes);
    count();
  };

  const path: number[] = [];
  const chalk = svg('polyline');
  const sketch = svg('svg', { class: 'wire-sketch', viewBox: `0 0 ${side} ${side}`, 'aria-hidden': 'true' }, [chalk]);
  const test = desk.button(s.routeTest, () => {
    test.disabled = true;
    const trace = traceCircuit(board);
    if (trace.complete) return desk.succeed();
    const last = [...trace.lit].at(-1);
    const index = last ?? start;
    buttons[index]!.classList.add('missed-choice');
    desk.miss(last === undefined ? s.inletBlocked : fmt(s.routeBroken, { n: index + 1 }), grid);
  });
  const clear = el('button', { class: 'salvage-piece', text: p.clear, onClick: () => { reset(); buttons[start]!.focus(); } });
  const apply = el('button', { class: 'salvage-piece wire-fit', text: p.fit, onClick: () => {
    const plan = planCircuit(board, path, turns);
    if (plan.state !== 'complete') return;
    reset();
    if (plan.turns && desk.gesture()) {
      commit(plan.rotations);
      audio.play('bolt_seat', .65);
    }
    test.focus({ preventScroll: true });
  } });
  const actions = el('div', { class: 'wire-actions' }, [clear, apply]);

  // A preview never changes a tile, its ports or a save. Backtracking erases the pencil line.
  const preview = (): void => {
    const active = path.length > 0;
    const plan = planCircuit(board, path, turns);
    if (active && test.parentNode) {
      test.replaceWith(actions);
      // Changing the preview must not replay old rotations when the pencil lifts.
      grid.querySelectorAll('.turned').forEach(rotor => rotor.classList.remove('turned'));
    } else if (!active) actions.replaceWith(test);
    apply.disabled = plan.state !== 'complete';
    grid.classList.toggle('planning', active);
    buttons.forEach((button, i) => {
      button.classList.toggle('planned', path.includes(i));
      button.classList.toggle('tip', path.at(-1) === i);
      button.classList.toggle('snag', active && plan.errorAt === i);
      const n = plan.rotations[i]!;
      button.style.setProperty('--twist', String(n));
      if (n) {
        button.dataset.twist = String(n);
        button.setAttribute('aria-description', n === 1 ? p.one : fmt(p.many, { n }));
      } else {
        delete button.dataset.twist;
        button.removeAttribute('aria-description');
      }
    });
    if (!active) return count();
    const points = [`0,${board.inlet + .5}`, ...path.map(cell => `${cell % side + .5},${Math.floor(cell / side) + .5}`)];
    if (plan.state === 'complete') points.push(`${side},${board.outlet + .5}`);
    chalk.setAttribute('points', points.join(' '));
    if (plan.errorAt !== undefined) {
      const message = plan.errorAt === goal ? (plan.state === 'straight' ? p.lampStraight : p.lampElbow) : p[plan.state];
      desk.status(fmt(message, { n: plan.errorAt + 1 }), true);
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
  const visit = (cell: number): void => {
    if (cell === path.at(-1)) return;
    const prior = path.indexOf(cell);
    if (prior >= 0) path.length = prior + 1;
    else {
      if (path.length && planCircuit(board, path, turns).state !== 'open') return;
      path.push(cell);
    }
    preview();
  };
  const buttons = tiles.map((_, index) => {
    // Once the pencil is down, lifting a finger to see under it and tapping
    // the next contact must never erase the line or pay for a rotation.
    const button = el('button', { onClick: () => {
      if (test.disabled) return;
      if (path.length) return visit(index);
      if (!desk.gesture()) return;
      audio.play('click');
      commit(tiles.map((_, i) => Number(i === index)));
    } });
    button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowRight ArrowDown ArrowLeft Backspace Enter');
    if (index === start) button.classList.add('wire-inlet');
    return button;
  });

  // Keyboard tracing always starts at the cable, whichever tile had focus.
  grid.addEventListener('keydown', event => {
    if (test.disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Enter' && path.length) {
      event.preventDefault();
      if (!event.repeat) apply.click();
      return;
    }
    if (event.key === 'Backspace' && path.length) {
      event.preventDefault();
      path.pop();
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
    if (grip?.pointer !== event.pointerId) return;
    const cell = at(event);
    if (cell === undefined) return;
    if (!grip.tracing) {
      if (cell === grip.from) return;
      if (grip.from !== start && !path.includes(grip.from)) {
        grip = null;
        if (!path.length) desk.status(p.begin, false);
        return;
      }
      grip.tracing = true;
      visit(grip.from);
    }
    const last = path.at(-1);
    if (last === undefined || last === cell) return;
    const stride = Math.floor(cell / side) === Math.floor(last / side) ? 1 : cell % side === last % side ? side : 0;
    if (stride) {
      const step = stride * Math.sign(cell - last);
      for (let i = last + step; i !== cell; i += step) visit(i);
    }
    visit(cell);
  };
  pressed(grid, event => {
    if (grip || test.disabled) return;
    const tracing = event.target === cable;
    const from = tracing ? start : at(event);
    if (from !== undefined) {
      grip = { pointer: event.pointerId, from, tracing };
      if (tracing) visit(start);
    }
  }, event => {
    if (grip?.pointer !== event.pointerId) return;
    if (event.type === 'pointerup') drag(event);
    if (!grip) return;
    const { from, tracing } = grip;
    grip = null;
    if (event.type !== 'pointerup') return;
    if (!tracing && at(event) === from) buttons[from]!.click();
  });
  grid.addEventListener('pointermove', drag);
  // Pointer taps were delivered on release. Keep synthetic clicks for keyboard and assistive input.
  grid.addEventListener('click', event => { if (event.detail > 0) event.stopPropagation(); }, true);
  test.addEventListener('keydown', event => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); });
  desk.onPause(() => { grip = null; });
  draw();
  count();
  grid.append(...buttons, sketch, cable);
  desk.board.append(casing, test);
}
