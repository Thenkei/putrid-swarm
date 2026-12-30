import './stack-board.css';
import type { Rng } from '../core/rng';
import type { StackPieceSkin } from '../core/scavenge';
import { Stack, STACK_FLOOR, STACK_FUMBLE, STACK_MARK, STACK_WANTED, pointOnPiece, rubbing, stackCut, type StackPiece, type StackShape } from '../core/stack';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import { pressed } from './hold';
import type { SearchDesk } from './search-desk';
import { cssProp } from './search-props';
import { roomBackground } from './search-rooms';
import { collapse, wayOut } from './stack-collapse';

/** Pictures each skin has to share out between the pieces (stack-board.css). */
const LOOKS = 6;
const LIFT_SOUND: Readonly<Record<StackPieceSkin, Sfx>> = { plank: 'loot_wood', board: 'loot_wood', barrier: 'crate', wrench: 'tin' };
const FALL_SOUND: Readonly<Record<StackPieceSkin, Sfx>> = { plank: 'crate', board: 'crate', barrier: 'chain_snap', wrench: 'chain' };
/** Every shadow falls the same way across the floor, whichever way the piece that throws it is turned. */
const LIGHT = { x: 0.5, y: 1 } as const;
/** The pile hits the floor once what held it has gone (`stack-falls` in stack-board.css). */
const LANDS = 0.34;
/** A deliberate hold tests the weight. From then on only a pull can lift the piece. */
const FEEL = 0.3;

/** Lift the dust from the long edges of the moving piece. Even the last chips
 * fall back onto the same spot on the floor, with a much smaller second bounce. */
function scatter(floor: HTMLElement, piece: StackPiece, fallen: boolean): void {
  if (calmMotion()) return;
  const count = fallen ? 24 : 12;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const at = pointOnPiece(piece, ((i + .5) / count - .5) * piece.length, side * piece.width / 2);
    const fleck = el('i', { class: 'stack-fleck', style: { left: `${at.x}cqw`, top: `${at.y}cqw` } });
    floor.append(fleck);
    const drift = side * (2 + i % 5);
    const height = (fallen ? 8 : 3) + i * 7 % 4;
    const path = Array.from({ length: 13 }, (_, j) => {
      const t = j / 9;
      const rise = t < 1 ? t * (1 - t) : (t - 1) * (4 / 3 - t);
      return {
        transform: `translate(${drift * t}cqw, ${-4 * height * rise}cqw) rotate(${side * t * 280}deg)`,
        opacity: Math.min(.95, (12 - j) / 5),
      };
    });
    const flight = fleck.animate(path, { duration: 340 + height * 21, delay: i * 17 % 70, fill: 'both' });
    flight.onfinish = () => fleck.remove();
  }
}

function place(button: HTMLElement, piece: StackPiece, index: number): void {
  const lean = piece.angle * Math.PI / 180;
  const vars: Readonly<Record<string, number>> = {
    x: piece.x, y: piece.y, length: piece.length, angle: piece.angle, look: index % LOOKS,
    'shade-x': LIGHT.x * Math.cos(lean) + LIGHT.y * Math.sin(lean),
    'shade-y': LIGHT.y * Math.cos(lean) - LIGHT.x * Math.sin(lean),
    // It leaves by the side it is nearer to.
    out: wayOut(piece),
  };
  for (const [name, value] of Object.entries(vars)) button.style.setProperty(`--${name}`, value.toFixed(3));
  button.style.zIndex = String(index + 1);
}

/** The pile: what lies on what is drawn, and a piece comes away only when nothing is left on it. */
export function stackBoard(desk: SearchDesk, spot: string, skin: StackPieceSkin, shape: StackShape, rng: Rng): void {
  const s = S().scavenge.pile;
  const pile = new Stack(rng, shape, stackCut(spot));
  const marks = Array.from({ length: STACK_WANTED }, () => el('i'));
  const found = el('b');
  found.setAttribute('role', 'status');
  const allowance = fmt(s.allowance, { free: pile.free, duration: durationLabel(STACK_FUMBLE.minutesPerPiece / 60) });
  desk.hint(s.hint, el('span', { class: 'stack-goal' }, [
    el('strong', {}, [...marks, found]), allowance,
  ]));
  if (desk.resume?.kind === 'stack') for (const piece of desk.resume.lifted) pile.lift(piece);
  let lost = desk.lostBefore;

  const floor = el('div', { class: `stack-floor stack-${skin}` });
  // The wrenches lie in their drawer.
  floor.style.setProperty('--ground', skin === 'wrench' || !desk.room
    ? `center / cover ${cssProp(skin === 'wrench' ? 'ground-drawer' : desk.floor)}` : roomBackground(desk.room, STACK_FLOOR.height / STACK_FLOOR.width));
  const sizes = {
    'floor-width': STACK_FLOOR.width, 'floor-height': STACK_FLOOR.height, thickness: pile.cut.width, 'mark-length': STACK_MARK.length, 'mark-width': STACK_MARK.width,
  };
  for (const [name, size] of Object.entries(sizes)) floor.style.setProperty(`--${name}`, String(size));

  const count = (): void => {
    const spent = lost > 0
      ? fmt(s.fumbled, { n: pile.moved, duration: durationLabel(lost / 60) })
      : fmt(s.moved, { n: pile.moved, free: pile.free });
    marks.forEach((mark, i) => mark.classList.toggle('taken', i < pile.found));
    found.textContent = fmt(s.found, { n: pile.found, total: STACK_WANTED });
    desk.status(spent, lost > 0);
  };
  // Only keep the path the player actually checked. A faint rubbing at each
  // earlier joint leads back to the cross, without revealing other branches.
  const trail: number[] = [];
  const parentOf = (index: number): number | undefined => {
    const parent = trail.at(trail.at(-1) === index ? -2 : -1);
    return parent !== undefined && pile.resting(parent).includes(index) ? parent : undefined;
  };
  const chalk = (): void => {
    floor.querySelectorAll('.stack-rubbing, .stack-trace').forEach(mark => mark.remove());
    const rub = (lower: number, upper: number, name: string): void => {
      const corners = rubbing(pile.pieces[lower]!, pile.pieces[upper]!);
      const points = corners.map(p => `${100 * p.x}% ${100 * p.y}%`).join(',');
      buttons[upper]!.append(el('i', { class: name, style: { clipPath: `polygon(${points})` } }));
    };
    const checked = trail.at(-1);
    buttons.forEach((button, i) => {
      button.classList.toggle('traced', trail.includes(i) && i !== checked);
      button.classList.toggle('freed', i === checked && !pile.resting(i).length);
    });
    if (checked === undefined) return;
    for (let i = 1; i < trail.length; i++) rub(trail[i - 1]!, trail[i]!, 'stack-trace');
    for (const i of pile.resting(checked)) rub(checked, i, 'stack-rubbing');
  };
  const check = (index: number): void => {
    const back = trail.indexOf(index);
    if (back >= 0) trail.length = back + 1;
    else {
      if (parentOf(index) === undefined) trail.length = 0;
      trail.push(index);
    }
    chalk();
  };
  const paint = (): void => {
    buttons.forEach((button, piece) => {
      const lifted = pile.isLifted(piece);
      const under = lifted ? [] : pile.resting(piece);
      button.classList.toggle('lifted', lifted);
      button.disabled = lifted;
      // The tours of tools/ read the pile here, as a player reads it on the picture (tools/timber.mjs).
      button.dataset.under = under.join(' ');
      button.setAttribute('aria-label', [
        fmt(s.piece, { n: piece + 1 }), pile.wanted.has(piece) && s.marked,
        under.length ? fmt(s.under, { list: under.map(i => i + 1).join(', ') }) : s.bare,
      ].filter(Boolean).join(' · '));
    });
    chalk();
    count();
  };

  let grip: { index: number; pointer: number | null; x: number; y: number; elapsed: number; feeling: boolean; pulled: boolean } | null = null;
  const feel = (index: number): void => {
    if (!grip || grip.feeling) return;
    grip.feeling = true;
    const above = pile.resting(index);
    if (above.length) check(index);
    const parent = parentOf(index);
    if (parent !== undefined) buttons[parent]!.classList.add('previous');
    floor.classList.add('testing');
    buttons[index]!.classList.add(above.length ? 'wedged' : 'loose');
    for (const piece of above) buttons[piece]!.classList.add('bearing');
    const cue = above.length ? fmt(s.snag, { n: above.length }) : s.loose;
    desk.status(parent === undefined ? cue : `${cue} · ${s.back}`, false);
    audio.play(above.length ? 'rail_creak' : 'hand', .32);
  };
  const release = (): void => {
    if (!grip) return;
    if (grip.feeling) {
      floor.classList.remove('testing');
      buttons[grip.index]!.style.removeProperty('--tug-x');
      buttons[grip.index]!.style.removeProperty('--tug-y');
      buttons[grip.index]!.style.removeProperty('--tug');
      for (const button of buttons) button.classList.remove('wedged', 'loose', 'bearing', 'previous', 'taking');
      count();
    }
    grip = null;
  };
  // Moving back one piece is free, too. Pointer capture stays on the first
  // piece, so a slide up and down the pile still ends in just one release.
  const follow = (index: number, x: number, y: number): void => {
    if (!grip || !buttons[index]?.matches('.bearing, .previous')) return;
    const pointer = grip.pointer;
    release();
    grip = { index, pointer, x, y, elapsed: FEEL, feeling: false, pulled: false };
    if (pointer === null) buttons[index]!.focus({ preventScroll: true });
    feel(index);
  };
  desk.everyFrame(dt => {
    if (grip && !grip.feeling && (grip.elapsed += dt) >= FEEL) feel(grip.index);
  });
  desk.onPause(release);
  desk.onEscape(() => {
    if (!grip) return false;
    release();
    return true;
  });
  // Pointer releases below activate once, including taps on touch screens. Native keyboard clicks still work.
  floor.addEventListener('click', event => { if (event.detail > 0) event.stopPropagation(); }, true);
  const buttons = pile.pieces.map((piece, index) => {
    const button = desk.button('', () => {
      release();
      const pinning = pile.resting(index);
      const focused = document.activeElement === button;
      const parent = parentOf(index);
      const result = pile.lift(index);
      scatter(floor, piece, result === 'fell');
      if (result === 'fell') {
        check(index);
        for (const i of pinning) buttons[i]!.classList.add('pinning');
        button.classList.add('missed-choice');
        collapse(pile.pieces, index, i => pile.resting(i)).forEach((slip, i) => {
          for (const [name, value] of Object.entries(slip)) buttons[i]!.style.setProperty(`--slip-${name}`, value.toFixed(3));
        });
        audio.play(FALL_SOUND[skin], 0.8);
        let falling = LANDS;
        const after = (dt: number): void => { if (falling > 0 && (falling -= dt) <= 0) audio.play('thud', 0.7); };
        if (calmMotion()) after(LANDS);
        return desk.miss(fmt(s.fell, { n: pinning.length }), floor, { after });
      }
      audio.play(LIFT_SOUND[skin], 0.6);
      if (pile.lastMinutes > 0) lost += desk.fumble(pile.lastMinutes);
      if (trail.at(-1) === index) trail.pop();
      paint();
      if (result === 'done') return desk.succeed();
      desk.progress({ kind: 'stack', lifted: pile.lifted });
      // Go back to the joint just uncovered, even if it is still carrying weight.
      if (parent !== undefined) buttons[parent]!.focus({ preventScroll: true });
      else if (focused) topDown.find(other => !other.disabled)?.focus({ preventScroll: true });
    });
    button.className = 'stack-piece';
    button.dataset.piece = String(index);
    place(button, piece, index);
    pressed(button, event => {
      if (grip || button.disabled) return;
      grip = { index, pointer: event.pointerId, x: event.clientX, y: event.clientY, elapsed: 0, feeling: false, pulled: false };
    }, event => {
      if (grip?.pointer !== event.pointerId) return;
      const lift = event.type === 'pointerup' && (!grip.feeling || grip.pulled);
      const target = buttons[grip.index]!;
      release();
      if (lift) target.click();
    });
    button.addEventListener('pointermove', event => {
      if (grip?.pointer !== event.pointerId) return;
      const dx = event.clientX - grip.x, dy = event.clientY - grip.y;
      const distance = Math.hypot(dx, dy);
      if (!grip.feeling && distance < 7) return;
      feel(grip.index);
      const target = buttons[grip.index]!;
      const loose = target.classList.contains('loose');
      const other = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('.stack-piece:is(.bearing, .previous)');
      if (other && distance >= 7 && floor.contains(other)) return follow(Number(other.dataset.piece), event.clientX, event.clientY);
      const width = floor.getBoundingClientRect().width;
      if (loose) {
        const tug = Math.min(1, distance / (width * .09));
        target.style.setProperty('--tug', `${tug * 100}%`);
        if (grip.pulled !== (tug === 1)) {
          grip.pulled = tug === 1;
          target.classList.toggle('taking', grip.pulled);
          const extra = grip.pulled && pile.moved >= pile.free;
          const cue = extra ? fmt(s.liftCost, { duration: durationLabel(STACK_FUMBLE.minutesPerPiece / 60) }) : s.lifting;
          desk.status(grip.pulled ? cue : s.loose, extra);
        }
      }
      const limit = loose ? 6 : .4;
      const ratio = Math.min(100 / width, limit / Math.max(1, distance));
      target.style.setProperty('--tug-x', `${dx * ratio}cqw`);
      target.style.setProperty('--tug-y', `${dy * ratio}cqw`);
    });
    button.addEventListener('keydown', event => {
      if (grip && (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Enter')) {
        event.preventDefault();
        if (event.repeat || grip.pointer !== null || grip.index !== index) return;
        feel(index);
        const above = pile.resting(index).at(-1);
        const below = parentOf(index);
        if (event.key === 'ArrowUp' && above !== undefined) follow(above, 0, 0);
        if (event.key === 'ArrowDown' && below !== undefined) follow(below, 0, 0);
        if (event.key === 'Enter' && above === undefined) button.click();
        return;
      }
      if (event.key !== ' ') return;
      event.preventDefault();
      if (event.repeat || grip) return;
      grip = { index, pointer: null, x: 0, y: 0, elapsed: 0, feeling: false, pulled: false };
    });
    button.addEventListener('keyup', event => {
      if (event.key !== ' ' || grip?.pointer !== null || grip.index !== index) return;
      event.preventDefault();
      const lift = !grip.feeling;
      release();
      if (lift) button.click();
    });
    button.addEventListener('blur', () => { if (grip?.pointer === null && grip.index === index) release(); });
    button.setAttribute('aria-keyshortcuts', 'Space ArrowUp ArrowDown Enter');
    if (pile.wanted.has(index)) {
      button.classList.add('marked');
      button.append(el('i', { class: 'stack-chalk', style: { left: `${(pile.bareAt(index) * 100).toFixed(1)}%` } }));
    }
    return button;
  });
  // Read out, and gone through with Tab, from the top of the pile down.
  const topDown = [...buttons].reverse();

  paint();
  floor.append(...topDown);
  desk.board.append(floor);
  desk.board.after(el('div', { class: 'stack-tip', text: s.tip }));
}
