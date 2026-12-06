import { discover, type FindingId } from './scene-evidence';
import { notebookButton } from './field-notebook';
import { epicFlag, markEpic } from '../core/epics';
import { kitchenPicture, type KitchenPicture } from '../core/pictures';
import { canReserveStove, canRig, hasStoveIdea, kitchenStage, reserveStove, rig, rigDone, stoveReserved } from '../core/stove';
import type { GameState } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import kitchenDay from '../assets/epic-kitchen-day.webp';
import kitchenStoveAtDoor from '../assets/epic-kitchen-stove-door.webp';
import kitchenBottle from '../assets/epic-kitchen-rig-bottle.webp';
import kitchenLance from '../assets/epic-kitchen-rig-lance.webp';
import kitchenEmpty from '../assets/epic-kitchen-empty.webp';
import neighbourWindow from '../assets/epic-neighbour.webp';
import { lightRoomWindow, paintedRoom, type Detail } from './painted-room';

type Keepsake = 'stove' | 'lamp';
/** A point of a room: what is read there, and what Hugo may do about it. */
interface Point extends Detail {
  /** What looking here writes in the notebook. (`finding` is the painted-room's own mark on the picture.) */
  evidence?: FindingId;
  action?: string | undefined;
  /** What the gesture changes; a point without it only has the room's own keepsake to commit. */
  apply?: (state: GameState) => GameState;
  /** What the room says once the gesture is made. */
  done?: string;
  /** The sound of the gesture, when it is not the room's usual one. */
  sound?: Sfx;
  /** What Hugo says aloud once the gesture is made; it is written under the picture too. */
  says?: 'vo_stove_rig';
}
interface Room {
  art: string;
  ratio: number;
  opening: string;
  points: Point[];
}

// The kitchen at midday, one painting per state of the work.
const KITCHEN: Readonly<Record<KitchenPicture, string>> = {
  day: kitchenDay, stoveAtDoor: kitchenStoveAtDoor, bottleOnStove: kitchenBottle, lanceOnStove: kitchenLance, stoveGone: kitchenEmpty,
};
// Where things are on those paintings (percent): the stove at its wall, the stove at the door, the window, the table.
const AT_WALL = { x: 13, y: 61 } as const;
const AT_DOOR = { x: 80.5, y: 70 } as const;
const HOB = { x: 77, y: 50 } as const;
const DIAL = { x: 80, y: 54.5 } as const;
const WINDOW = { x: 36.5, y: 30 } as const;
const TABLE: Point = { x: 53, y: 66, evidence: 'table', label: L('Examiner la table', 'Inspect the table'), read: L('Deux assiettes, un seul couvert.', 'Two plates, one place setting.') };

/**
 * Day 2. Without the two papers of the snack the kitchen is only a kitchen. With them it is taken apart for
 * the three things of the magazine page, one gesture at a time, and each gesture changes the painting: the
 * stove is pulled to the door, the bottle strapped on it, the curtain rod and a burner made into a lance,
 * and the whole thing pushed out on the porch. What is left is a room without a stove.
 */
function kitchenRoom(state: GameState): Room {
  const stage = kitchenStage(state);
  const room = (opening: string, points: Point[]): Room => ({ art: KITCHEN[kitchenPicture(stage)], ratio: 1280 / 540, opening, points });
  if (stage === 'gone') {
    return room(L('Plus de gazinière. Un rectangle clair au mur, deux rayures jusqu’à la porte, des vis partout. Elle attend sur le perron, la bouteille sanglée dessus. Ce soir, elle crache dehors.', 'No stove left. A pale rectangle on the wall, two scrapes all the way to the door, screws everywhere. It waits on the porch with the bottle strapped on top. Tonight it spits outside.'), [
      { ...AT_WALL, label: L('Regarder le mur', 'Look at the wall'), read: L('Un rectangle de plâtre propre, la grille du four posée dessous. La cuisine a l’air plus grande. Et plus bête.', 'A rectangle of clean plaster, the oven rack propped under it. The kitchen looks bigger. And sillier.') },
      TABLE,
    ]);
  }
  if (!hasStoveIdea(state)) {
    // Nothing to do here yet, but two things to notice: where last night's fries came from, and what the stove does.
    return room(L('Plus que deux raviolis. Le couvercle du four est encore tiède.', 'Two ravioli left. The oven lid is still warm.'), [
      {
        ...TABLE, evidence: 'cone',
        read: L('Deux assiettes, un seul couvert. Sous celle du dessus, aplati, un cornet du snack : une page de vieux magazine, grasse. Un reportage. Des bottes dans l’herbe, un tuyau qui traîne. En bas : « suite page 14 ». La suite est restée là-bas.', 'Two plates, one place setting. Flattened under the top one, a fry cone from the snack: a page of an old magazine, greasy. A news report. Boots in the grass, a hose trailing. At the bottom: “continued on page 14”. The rest stayed over there.'),
      },
      {
        ...AT_WALL, evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial'),
        read: L('Entre 0 et 1, elle crache une flamme longue comme l’avant-bras. C’est le cuistot du snack qui te l’a montée. Il devait repasser la régler.', 'Between 0 and 1 it spits a flame as long as your forearm. The cook from the snack fitted it for you. He was meant to come back and adjust it.'),
      },
    ]);
  }
  if (stage === 'untouched') {
    return room(L('La page et le dessin sont sur la table. Un réservoir, un tuyau, une lance. Tout est dans cette cuisine, mais rien n’est au bon endroit.', 'The page and the drawing are on the table. A tank, a hose, a lance. It is all in this kitchen, but none of it is in the right place.'), [
      {
        ...AT_WALL, label: L('Regarder la gazinière', 'Look at the stove'),
        read: L('Elle n’a pas bougé de son mur depuis que le cuistot l’a montée. Dehors, c’est par la porte.', 'It has not left its wall since the cook fitted it. Outside is through the door.'),
        action: L('Tirer la gazinière jusqu’à la porte', 'Drag the stove over to the door'), apply: s => rig(s, 'pull'), sound: 'crate',
        done: L('Deux rayures sur le carrelage et, au mur, un rectangle plus clair. Elle est devant la porte. Il lui faut son réservoir.', 'Two scrapes on the tiles and a paler rectangle on the wall. It stands at the door. It needs its tank.'),
      },
      TABLE,
    ]);
  }
  if (stage === 'pulled') {
    return room(L('La gazinière est devant la porte. Il lui faut son réservoir.', 'The stove stands at the door. It needs its tank.'), [
      {
        ...AT_DOOR, evidence: 'bottle', label: L('Ouvrir le flanc de la gazinière', 'Open the side of the stove'),
        read: L('La bouteille de butane est dans son compartiment. Tu la soupèses : un fond. De quoi cracher huit fois, pas neuf.', 'The butane bottle sits in its compartment. You weigh it in your hands: the dregs. Enough to spit eight times, not nine.'),
        action: L('Sangler la bouteille sur le dessus', 'Strap the bottle on top'), apply: s => rig(s, 'bottle'),
        done: L('Ta ceinture, deux tours de fil de fer, une cale. La bouteille tient sur la gazinière. Ton pantalon, moins. Reste la lance : un tube, et de quoi cracher au bout.', 'Your belt, two turns of wire, a wedge. The bottle holds on the stove. Your trousers, less so. That leaves the lance: a tube, and something to spit at the end of it.'),
      },
      TABLE,
    ]);
  }
  if (stage === 'bottle') {
    const rod = rigDone(state, 'rod');
    return room(L('La bouteille est sanglée sur la gazinière. Reste la lance : un tube, et de quoi cracher au bout.', 'The bottle is strapped on the stove. That leaves the lance: a tube, and something to spit at the end of it.'), [
      rod
        ? { ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'), read: L('Deux crochets vides. La tringle est sur la gazinière, le rideau sur la chaise.', 'Two empty brackets. The rod is on the stove, the curtain on the chair.') }
        : {
          ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'),
          read: L('Le brise-bise tient sur une tringle en fer. Un tube creux, long comme le bras.', 'The half-curtain hangs on an iron rod. A hollow tube, as long as your arm.'),
          action: L('Décrocher la tringle', 'Take the rod down'), apply: s => rig(s, 'rod'), sound: 'click',
          done: L('Le rideau finit sur la chaise. La tringle est creuse d’un bout à l’autre. Il lui faut un brûleur.', 'The curtain ends up on the chair. The rod is hollow from end to end. It needs a burner.'),
        },
      {
        ...HOB, label: L('Soulever le couvercle', 'Lift the lid'),
        ...(canRig(state, 'burner')
          ? {
            read: L('Quatre brûleurs. Celui de devant se dévisse à la main. Au bout de la tringle, le tuyau enfilé de l’autre côté, ça fait une lance.', 'Four burners. The front one unscrews by hand. At the end of the rod, with the hose pushed on the other end, it makes a lance.'),
            action: L('Monter un brûleur au bout de la tringle', 'Fit a burner to the end of the rod'), apply: (s: GameState) => rig(s, 'burner'),
            done: L('Le brûleur est ligaturé au bout de la tringle, le tuyau enfilé à l’autre bout. Ça ressemble à la photo. En plus laid. Reste le bouton du four.', 'The burner is wired to the end of the rod, the hose pushed on the other end. It looks like the photograph. Uglier. That leaves the oven dial.'),
          }
          : { read: L('Quatre brûleurs. Un brûleur, ça se dévisse. Mais au bout de quoi ? Il te faut un tube en fer.', 'Four burners. A burner unscrews. But onto the end of what? You need an iron tube.') }),
      },
    ]);
  }
  return room(L('La lance est posée en travers de la gazinière. Reste le bouton du four.', 'The lance lies across the stove. That leaves the oven dial.'), [
    {
      ...DIAL, evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial'),
      read: L('L’encoche du dessin tombe juste : entre 0 et 1, elle crache.', 'The notch in the drawing matches: between 0 and 1, it spits.')
        + (canReserveStove(state) ? L(' Tout y est. Mais le four est en morceaux, et ce fond de bouteille partira ce soir sur le perron. Demain, tu mangeras froid.', ' It is all here. But the oven is in pieces, and the dregs of that bottle go out on the porch tonight. Tomorrow you eat cold.') : ''),
      action: L('Sortir la gazinière sur le perron', 'Push the stove out on the porch'), apply: reserveStove, sound: 'door', says: 'vo_stove_rig',
    },
    { ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'), read: L('Deux crochets vides. On voit mieux la cour sans le rideau.', 'Two empty brackets. You see the yard better without the curtain.') },
  ]);
}

/** Day 3, when the stove on the porch was never fired up: the oven was given up for a trip that did not happen. */
export function stoveWaiting(): HTMLDetailsElement {
  const photo = el('img');
  photo.src = kitchenEmpty;
  photo.alt = L('La cuisine sans sa gazinière.', 'The kitchen without its stove.');
  return el('details', { class: 'epic-object stove-morning' }, [
    el('summary', { text: L('Gazinière', 'Stove') }),
    el('div', { class: 'stove-morning-photo' }, [photo]),
    el('p', { text: L('Elle a passé la nuit sur le perron, la bouteille pleine de son fond. Tu as démonté ta cuisine pour rien, et mangé froid quand même.', 'It spent the night on the porch, the bottle still holding its dregs. You took your kitchen apart for nothing, and ate cold all the same.') }),
  ]);
}

function windowView(done: boolean): Room {
  const opening = done
    ? L('La lampe éclaire le cendrier. De chez lui, il la verra.', 'The lamp lights the ashtray. From his place, he will see it.')
    : L('« Même la petite brûlure sur le bord… » Tu reconnais ton cendrier sur le tirage.', '“Even the little burn on the rim…” You recognise the ashtray in the print.');
  return {
    art: neighbourWindow, ratio: 1280 / 540, opening, points: [
      // The plectrum in the ash is drawn over the painting (painted-room.css): the only thing in the house that says he plays.
      { x: 16, y: 90, evidence: 'ashtray', label: L('Examiner le cendrier', 'Inspect the ashtray'), finding: 'plectrum', read: L('L’éclat est du côté de la rue. Sur la photo aussi. C’est bien ce rebord-là qu’on aperçoit d’en face. Dans la cendre, un médiator.', 'The chip faces the street. In the photo, too. This is the sill they can see from across the road. In the ash, a plectrum.') },
      {
        x: 9, y: 57, evidence: 'shade', closeup: { y: 85, scale: 1.34 }, label: L('Examiner la lampe', 'Inspect the lamp'), read: done ? opening : L('La vitre renvoie un reflet de l’abat-jour juste au-dessus de la brûlure.', 'The shade reflects in the pane just above the burn mark.'),
        action: done ? undefined : L('Poser la lampe à la fenêtre', 'Set the lamp in the window')
      },
    ]
  };
}

/** What the plaque on the house says under the room's name: what is waiting in there. */
function roomHint(state: GameState, stove: boolean): string {
  if (!stove) return epicFlag(state, 'lamp') ? '' : L('Le tirage est sur le bureau', 'The print is on the desk');
  if (stoveReserved(state)) return L('La gazinière est sur le perron', 'The stove is out on the porch');
  // Before the idea the kitchen only holds last night's dinner, and what was eaten it out of.
  if (!hasStoveIdea(state)) return epicFlag(state, 'found.cone') ? '' : L('Les restes d’hier soir', 'Last night’s leftovers');
  return kitchenStage(state) === 'untouched' ? L('La page est sur la table', 'The page is on the table') : L('La gazinière est en morceaux', 'The stove is in pieces');
}

/**
 * A room of the house, entered from the yard by its plaque on the house itself (day.ts sets it on the roof):
 * one press opens the room. The plaque calls for attention while something is left to do inside.
 */
export function refugeRoom(app: App, key: Keepsake) {
  const stove = key === 'stove';
  const title = stove ? L('Cuisine', 'Kitchen') : L('Cendrier et lampe', 'Ashtray and lamp');
  const hint = el('small');
  const trigger = el('button', { class: 'house-room', onClick: open }, [el('strong', { text: title }), hint]);
  const label = () => {
    const state = app.state!;
    hint.textContent = roomHint(state, stove);
    hint.hidden = !hint.textContent;
    trigger.classList.toggle('house-room-calls', stove ? hasStoveIdea(state) && !stoveReserved(state) : !epicFlag(state, 'lamp'));
    trigger.setAttribute('aria-label', (stove ? L('Entrer dans la cuisine', 'Step into the kitchen') : L('Regarder par la fenêtre', 'Look out of the window')) + (hint.textContent ? ' · ' + hint.textContent : ''));
  };
  label();
  trigger.setAttribute('aria-haspopup', 'dialog');

  function open() {
    const note = el('p');
    note.setAttribute('role', 'status');
    // What Hugo says over the work is written under it: the subtitle band is behind the dialog.
    const said = el('p', { class: 'find-said' });
    said.hidden = true;
    const actions = el('div', { class: 'find-actions' });
    const frame = el('div', { class: 'room-frame' });
    const leave = el('button', { class: 'btn', text: L('Revenir à la cour', 'Back to the yard'), onClick: () => dialog.close() });
    const dialog = el('dialog', { class: 'garage-key-dialog refuge-room' }, [el('header', { class: 'find-heading' }, [el('h2', { text: title }), notebookButton(app, stove ? 'menu' : 'photo')]), frame, note, said, actions]);
    dialog.setAttribute('aria-label', title);
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => {
      dialog.remove();
      label();
      trigger.focus({ preventScroll: true });
    }, { once: true });

    /** One gesture: the state it changes, its sound, then the room as it now is. */
    function commit(apply: (state: GameState) => GameState, refresh: () => void, sound: Sfx = stove ? 'crate' : 'bulb') {
      const next = apply(app.state!);
      if (next === app.state) return;
      app.state = next;
      app.save();
      audio.play(sound, .5);
      refresh();
      label();
    }

    function show(done?: Point) {
      const lit = Boolean(epicFlag(app.state!, key));
      const view = stove ? kitchenRoom(app.state!) : windowView(lit);
      const room = paintedRoom(view.art, view.ratio, view.opening, view.points, index => {
        const current = !stove && epicFlag(app.state!, key) ? windowView(true) : view;
        const point = index === null ? undefined : current.points[index];
        if (point?.evidence) discover(app, point.evidence);
        note.textContent = point?.read ?? current.opening;
        said.hidden = true;
        actions.replaceChildren(room.back, leave);
        if (!point?.action) return;
        const act = stove
          // The kitchen is painted again after each gesture: the room and the points it offers have changed.
          ? () => commit(point.apply ?? reserveStove, () => show(point), point.sound)
          : () => commit(state => epicFlag(state, key) ? state : markEpic(state, key), () => {
            const text = windowView(true).opening;
            lightRoomWindow(room.image, true);
            room.image.alt = text;
            note.textContent = text;
            actions.replaceChildren(room.back, leave);
          });
        const go = el('button', { class: 'btn btn-primary', text: point.action, onClick: act });
        actions.insertBefore(go, leave);
      });
      if (!stove) lightRoomWindow(room.image, lit);
      frame.style.setProperty('--room-ratio', String(view.ratio));
      // The new state of the room comes in over the old one: the work is seen being done.
      room.host.classList.add('room-arrives');
      frame.replaceChildren(room.host);
      actions.replaceChildren(room.back, leave);
      note.textContent = done?.done ?? view.opening;
      said.hidden = !done?.says;
      if (done?.says) {
        said.textContent = L('« ', '“') + S().voice[done.says] + L(' »', '”');
        say(done.says, { interrupt: true, subtitle: false });
      }
      // The next gesture swaps the painting: have every later one decoded before it is asked for.
      if (stove) for (const url of Object.values(KITCHEN)) new Image().src = url;
      (frame.querySelector<HTMLElement>('.room-point') ?? leave).focus({ preventScroll: true });
    }

    if (stove) void audio.prepareSample('vo_stove_rig');
    show();
    app.ui.append(dialog);
    dialog.showModal();
  }
  return trigger;
}
