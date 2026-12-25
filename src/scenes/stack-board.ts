import './stack-board.css';
import type { Rng } from '../core/rng';
import type { StackPieceSkin } from '../core/scavenge';
import { Stack, STACK_FLOOR, STACK_FUMBLE, STACK_MARK, STACK_WANTED, stackCut, type StackPiece, type StackShape } from '../core/stack';
import { audio, type Sfx } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, S } from '../engine/i18n';
import type { SearchDesk } from './search-desk';
import { cssProp } from './search-props';
import { roomBackground } from './search-rooms';

/** Pictures each skin has to share out between the pieces (stack-board.css). */
const LOOKS = 6;
const LIFT_SOUND: Readonly<Record<StackPieceSkin, Sfx>> = { plank: 'loot_wood', board: 'loot_wood', barrier: 'crate', wrench: 'tin' };
const FALL_SOUND: Readonly<Record<StackPieceSkin, Sfx>> = { plank: 'crate', board: 'crate', barrier: 'chain_snap', wrench: 'chain' };
/** Every shadow falls the same way across the floor, whichever way the piece that throws it is turned. */
const LIGHT = { x: 0.5, y: 1 } as const;

function place(button: HTMLElement, piece: StackPiece, index: number): void {
  const lean = piece.angle * Math.PI / 180;
  const vars: Readonly<Record<string, number>> = {
    x: piece.x, y: piece.y, length: piece.length, angle: piece.angle, look: index % LOOKS,
    'shade-x': LIGHT.x * Math.cos(lean) + LIGHT.y * Math.sin(lean),
    'shade-y': LIGHT.y * Math.cos(lean) - LIGHT.x * Math.sin(lean),
    // It leaves by the side it is nearer to.
    out: (piece.x < STACK_FLOOR.width / 2 ? -1 : 1) * (Math.cos(lean) < 0 ? -1 : 1),
  };
  for (const [name, value] of Object.entries(vars)) button.style.setProperty(`--${name}`, value.toFixed(3));
  button.style.zIndex = String(index + 1);
}

/** The pile: what lies on what is drawn, and a piece comes away only when nothing is left on it. */
export function stackBoard(desk: SearchDesk, spot: string, skin: StackPieceSkin, shape: StackShape, rng: Rng): void {
  const s = S().scavenge.pile;
  const pile = new Stack(rng, shape, stackCut(spot));
  desk.hint(s.hint, fmt(s.allowance, { free: pile.free, duration: durationLabel(STACK_FUMBLE.minutesPerPiece / 60) }));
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
    const count = lost > 0
      ? fmt(s.fumbled, { n: pile.moved, duration: durationLabel(lost / 60) })
      : fmt(s.moved, { n: pile.moved, free: pile.free });
    desk.status(`${count} · ${fmt(s.found, { n: pile.found, total: STACK_WANTED })}`, lost > 0);
  };

  const buttons = pile.pieces.map((piece, index) => {
    const button = desk.button('', () => {
      const pinning = pile.resting(index);
      const focused = document.activeElement === button;
      const result = pile.lift(index);
      if (result === 'fell') {
        for (const i of pinning) buttons[i]!.classList.add('pinning');
        button.classList.add('missed-choice');
        audio.play(FALL_SOUND[skin], 0.8);
        audio.play('thud', 0.7);
        return desk.miss(fmt(s.fell, { n: pinning.length }), floor);
      }
      audio.play(LIFT_SOUND[skin], 0.6);
      if (pile.lastMinutes > 0) lost += desk.fumble(pile.lastMinutes);
      paint();
      if (result === 'done') return desk.succeed();
      desk.progress({ kind: 'stack', lifted: pile.lifted });
      // The piece just taken can no longer hold the focus: the keyboard goes on from the top of what is left.
      if (focused) topDown.find(other => !other.disabled)?.focus({ preventScroll: true });
    });
    button.className = 'stack-piece';
    button.dataset.piece = String(index);
    place(button, piece, index);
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
}
