import { clockLabel } from '../core/game';
import { canRigRattle, RATTLE_COST, RATTLE_HOURS, rigRattle, unrigRattle, WIRE_HEIGHTS, wireForNight } from '../core/rattle';
import { SECTOR_IDS, type GameState, type SectorId, type WireHeight } from '../core/types';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, fmt, line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import { costLine } from './common';
import { livedScene } from './lived-scene';
import { paintedRoom, type Detail, type Outline } from './painted-room';
import './wire-scene.css';

/** The yard as the scene needs it: a still of it, and its word on what a gesture changed. */
export interface WireYard {
  /**
   * The yard as it stands, seen from above: the picture's address, its shape, and where each hedge is on it (percent),
   * with the outline of the stretch of ground the wire would cross there.
   */
  still(): { url: string; ratio: number; hedges: Readonly<Record<SectorId, { x: number; y: number; shape: Outline }>> };
  /** A gesture was made: the yard keeps the new state and draws itself again behind the scene. */
  commit(next: GameState): void;
  /** Hugo is back in the yard, the hedge he last stood at in front of him. */
  left(at: SectorId | null): void;
}

/**
 * « The tins », lived on the yard itself (scenes/lived-scene.ts): the four hedges are pressed where they stand, each
 * says what Hugo reads there, and the height and the gesture are offered on that hedge. Nothing is written on the
 * yard: the stretch of ground the wire would cross lights up under the pointer, and its name comes under the story. Strung, the wire is the one
 * thing left to press, and what is offered on it takes everything back until dark. With `idea` this is the moment
 * he thinks of it: his line is said as the scene opens, and written under the story.
 */
export function openWireScene(app: App, yard: WireYard, idea = false): void {
  const s = S().rattle;
  // The gesture is paid in daylight: the hour is in sight while it is spent.
  const clock = el('span', { class: 'room-clock' });
  const tell = (spent = 0) => {
    const left = app.state!.hoursLeft;
    clock.textContent = (spent > 0 ? '−' + durationLabel(spent) + ' · ' : '') + clockLabel(left) + ' · ' + fmt(S().day.hoursLeft, { duration: durationLabel(left) });
    clock.classList.toggle('room-clock-spent', spent > 0);
  };
  let room: ReturnType<typeof paintedRoom> | undefined;
  let chosen: number | null = null;
  let stood: SectorId | null = null;
  const scene = livedScene({
    name: 'wire-scene', title: s.title, leave: L('Revenir à la cour', 'Back to the yard'), heading: [clock],
    // Escape steps back from a hedge before it leaves the scene.
    onEscape: () => { if (chosen === null || !room) return false; room.back.click(); return true; },
  });
  const { choices, said, frame } = scene;
  // The hedge under the pointer or the focus is named under the story, as the yard names a thing on its bottom line.
  const over = el('p', { class: 'wire-over' });
  over.setAttribute('aria-hidden', 'true');
  over.hidden = true;
  scene.story.append(over);
  // A browser lets a dialog refuse to close only so many times in a row (its `cancel` stops being cancelable): the
  // key is taken here, before it asks the dialog to close, so that stepping back works at every hedge.
  scene.dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || chosen === null || !room) return;
    event.preventDefault();
    room.back.click();
  });
  scene.dialog.addEventListener('close', () => yard.left(stood), { once: true });

  /** The yard as it now stands, and what was just done in it; `at` is the hedge Hugo stays in front of. */
  function show(told?: string, spent = 0, at?: SectorId) {
    const wire = wireForNight(app.state!);
    const picture = yard.still();
    // Strung, the wire is all there is to press: the three other hedges have nothing left to say today.
    const sectors: readonly SectorId[] = wire ? [wire.sector] : SECTOR_IDS;
    const opening = wire ? s.rigged : s.panel;
    const points: Detail[] = sectors.map(id => ({
      ...picture.hedges[id], closeup: { y: picture.hedges[id].y, scale: 1.6 },
      label: wire ? fmt(s.armed, { sector: S().sector[id] }) : S().sector[id], read: wire ? s.rigged : s.hedge[id],
    }));
    let height: WireHeight | null = null;
    let arriving = false;
    chosen = null;
    scene.release();

    /** What can be done at this hedge, on the hedge: the two heights and the gesture, or taking the wire down. */
    function offer(index: number) {
      const sector = sectors[index]!;
      const state = app.state!;
      choices.replaceChildren();
      if (wire) {
        choices.append(el('button', { class: 'btn btn-primary', text: s.unrig, data: { wireAct: 'unrig' }, onClick: () => {
          const next = unrigRattle(app.state!);
          if (!next) return;
          yard.commit(next);
          audio.play('tin', 0.4);
          show(s.unrigged);
        } }));
        scene.narrate(s.rigged);
      } else {
        const heights = el('div', { class: 'wire-heights' }, WIRE_HEIGHTS.map(id => {
          const pick = el('button', { class: 'btn btn-primary', text: s.height[id].label, data: { wireHeight: id }, onClick: () => {
            height = id;
            offer(index);
            choices.querySelector<HTMLButtonElement>(`[data-wire-height="${id}"]`)?.focus({ preventScroll: true });
          } });
          pick.setAttribute('aria-pressed', String(id === height));
          return pick;
        }));
        heights.setAttribute('role', 'group');
        // The gesture has the hedge in its name, and waits for the height.
        const rig = el('button', {
          class: 'btn btn-primary', text: fmt(s.rig, { sector: S().sector[sector], time: durationLabel(RATTLE_HOURS) }),
          disabled: !height || !canRigRattle(state), data: { wireAct: 'rig' },
          onClick: () => {
            const next = height && rigRattle(app.state!, sector, height);
            if (!next) return;
            yard.commit(next);
            audio.play('tin', 0.45);
            show(s.rigged, RATTLE_HOURS, sector);
          },
        });
        choices.append(heights, el('span', { class: 'room-act' }, [rig, el('small', { class: 'wire-price' }, [costLine(RATTLE_COST, state.inventory)])]));
        scene.narrate(s.hedge[sector] + (height ? ' ' + s.height[height].read : ''));
      }
      scene.hold(painted.board, painted.anchor(index));
      scene.lookAt(painted.board, painted.anchor(index).x);
    }

    const painted = paintedRoom(picture.url, picture.ratio, L('La cour vue d’en haut, entre ses quatre haies.', 'The yard from above, between its four hedges.'), points, index => {
      chosen = index;
      said.hidden = true;
      // What the gesture cost stays in sight until he moves on.
      if (!arriving) tell();
      if (index === null) {
        choices.replaceChildren();
        scene.release();
        scene.narrate(opening);
        scene.lookAt(painted.board, 50);
        return;
      }
      stood = sectors[index]!;
      height = null;
      offer(index);
    });
    // In front of a hedge, the way out of the scene is the way back to the whole yard.
    room?.back.remove();
    room = painted;
    scene.leave.after(painted.back);
    // Stepping back is a press anywhere on the picture that is not something to do.
    painted.board.addEventListener('click', event => {
      if (chosen !== null && !(event.target as HTMLElement).closest('button')) painted.back.click();
    });
    frame.style.setProperty('--room-ratio', String(painted.ratio));
    // The yard after the gesture comes in over the yard before it.
    painted.host.classList.add('room-arrives');
    frame.replaceChildren(painted.host);
    scene.narrate(told ?? opening);
    tell(spent);
    if (spent > 0) scene.pass(fmt(L('{duration} plus tard', '{duration} later'), { duration: durationLabel(spent) }));
    const hedges = Array.from(frame.querySelectorAll<HTMLButtonElement>('.room-point'));
    over.hidden = true;
    for (const hedge of hedges) {
      const name = (on: boolean) => () => {
        over.hidden = !on || chosen !== null;
        if (on) over.textContent = hedge.getAttribute('aria-label');
      };
      hedge.addEventListener('pointerenter', name(true));
      hedge.addEventListener('pointerleave', name(false));
      hedge.addEventListener('focus', () => { if (hedge.matches(':focus-visible')) name(true)(); });
      hedge.addEventListener('blur', name(false));
      hedge.addEventListener('click', name(false));
    }
    const stay = at ? hedges[sectors.indexOf(at)] : undefined;
    if (stay) {
      arriving = true;
      stay.click();
      arriving = false;
    } else {
      // The focus goes to the scene's name, not to a hedge: a thing under the keyboard's focus lights up, and none
      // of the four is pointed out before it is looked for. Tab goes on to the first of them.
      const title = scene.dialog.querySelector<HTMLElement>('h2')!;
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      // On a screen narrower than the picture, the house is in the middle and the four hedges around it are in sight.
      scene.lookAt(painted.board, 50);
    }
  }

  scene.open(app.ui);
  // Strung already, he walks straight up to it.
  show(undefined, 0, wireForNight(app.state!)?.sector);
  if (idea) {
    said.textContent = L('«\u00a0', '“') + S().voice.vo_rattle_idea + L('\u00a0»', '”');
    said.hidden = false;
    say('vo_rattle_idea', { interrupt: true, subtitle: false });
  }
}
