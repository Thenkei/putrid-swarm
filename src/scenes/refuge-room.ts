import { discover, type FindingId } from './scene-evidence';
import { notebookButton } from './field-notebook';
import { epicFlag, markEpic } from '../core/epics';
import { kitchenPicture, type KitchenPicture } from '../core/pictures';
import { canReserveStove, hasLancePart, hasStoveIdea, missingLanceParts, reserveStove, stoveReserved, takeLancePart, type LancePart } from '../core/stove';
import type { GameState } from '../core/types';
import { audio } from '../engine/audio';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import kitchenDay from '../assets/epic-kitchen-day.webp';
import kitchenStoveAtDoor from '../assets/epic-kitchen-stove-door.webp';
import stoveCloseup from '../assets/epic-kitchen-stove-closeup.webp';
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
}
interface Room {
  art: string;
  ratio: number;
  opening: string;
  points: Point[];
}

// The kitchen at midday, whole: daylight at the window, the lamp off, nobody at the glass of the door.
const KITCHEN: Readonly<Record<KitchenPicture, string>> = { day: kitchenDay, stoveAtDoor: kitchenStoveAtDoor };
// The dial is on the stove, which is against the left wall until it is pulled across to the door.
const DIAL: Readonly<Record<KitchenPicture, { readonly x: number; readonly y: number }>> = { day: { x: 13, y: 61 }, stoveAtDoor: { x: 80, y: 55 } };
// The same dial, on the close-up of the stove.
const KNOB = { x: 36, y: 52.5 } as const;
const TABLE: Point = { x: 53, y: 66, evidence: 'table', label: L('Examiner la table', 'Inspect the table'), read: L('Deux assiettes, un seul couvert.', 'Two plates, one place setting.') };

const MISSING: Readonly<Record<LancePart, string>> = { hose: L('le tuyau', 'the hose'), rail: L('la lance', 'the lance') };

/**
 * Day 2. Without the two papers of the snack counter the kitchen is only a kitchen. With them Hugo stands
 * in front of the stove, cut from the same painting so that its four points are a thumb apart on a phone,
 * and it holds the three things of the magazine page: the bottle in its flank, the hose and the oven's
 * burner rail. The dial comes last, with the price said again: the oven is in pieces and the bottle goes
 * out tonight.
 */
function kitchenRoom(state: GameState): Room {
  const reserved = stoveReserved(state);
  const idea = hasStoveIdea(state);
  const picture = kitchenPicture(reserved ? 'reserved' : 'usual') ?? 'day';
  const opening = reserved
    ? L('La gazinière attend contre la porte, la rampe du four au bout de son tuyau. Ce soir, elle crache dehors.', 'The stove waits against the door, the oven’s burner rail at the end of its hose. Tonight it spits outside.')
    : idea
      ? L('La page du cornet dans une main, la gazinière devant toi. Il te faut le réservoir, le tuyau et la lance.', 'The page from the cone in one hand, the stove in front of you. You need the tank, the hose and the lance.')
      : L('Plus que deux raviolis. Le couvercle du four est encore tiède.', 'Two ravioli left. The oven lid is still warm.');
  const room = (points: Point[]): Room => ({ art: KITCHEN[picture], ratio: 1280 / 540, opening, points });
  const dial = { ...DIAL[picture], evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial') } as const;
  if (reserved || !idea) return room([TABLE, { ...dial, read: opening }]);

  const notch = L('L’encoche du dessin tombe juste : entre 0 et 1, elle crache.', 'The notch in the drawing matches: between 0 and 1, it spits.');
  const missing = missingLanceParts(state).map(part => MISSING[part]).join(L(' et ', ' and '));
  const part = (part: LancePart, action: string, done: string): Pick<Point, 'action' | 'apply' | 'done'> =>
    hasLancePart(state, part) ? {} : { action, apply: s => takeLancePart(s, part), done };
  const near = { closeup: { y: 62, scale: 1.3 } } as const;
  const stove = (points: Point[]): Room => ({ art: stoveCloseup, ratio: 564 / 528, opening, points: points.map(point => ({ ...near, ...point })) });
  return stove([
    {
      x: 19, y: 72, evidence: 'bottle', label: L('Ouvrir le compartiment', 'Open the compartment'),
      read: L('La bouteille de butane est dans son compartiment. Tu la soupèses : un fond. De quoi cracher huit fois, pas neuf.', 'The butane bottle sits in its compartment. You weigh it in your hands: the dregs. Enough to spit eight times, not nine.'),
    },
    {
      x: 62.5, y: 70, label: L('Suivre le tuyau', 'Follow the hose'),
      read: L('Le tuyau de gaz. Imprimé dessus : « À remplacer tous les cinq ans. » Il a l’âge de la gazinière. Le cuistot l’avait pris trop long : ce soir, ça t’arrange.', 'The gas hose. Printed along it: “Replace every five years.” It is as old as the stove. The cook bought it too long: tonight, that suits you.'),
      ...part('hose', L('Dégager le tuyau', 'Free the hose'), L('Le tuyau est dégagé, lové sur le lino.', 'The hose is free, coiled on the lino.')),
    },
    {
      x: 43.8, y: 74, label: L('Ouvrir le four', 'Open the oven'),
      read: L('Au fond du four, la rampe : un tube percé de trous, tenu par deux vis. Au bout du tuyau, ça fait une lance.', 'At the back of the oven, the burner rail: a tube drilled with holes, held by two screws. At the end of the hose, it makes a lance.'),
      ...part('rail', L('Dévisser la rampe', 'Unscrew the rail'), L('Deux vis dans ta poche, la rampe dans ta main.', 'Two screws in your pocket, the rail in your hand.')),
    },
    canReserveStove(state)
      ? {
        ...dial, ...KNOB,
        read: notch + L(' Tout y est. Mais le four est en morceaux, et ce fond de bouteille partira ce soir sur le perron. Demain, tu mangeras froid.', ' It is all here. But the oven is in pieces, and the dregs of that bottle go out on the porch tonight. Tomorrow you eat cold.'),
        action: L('Tirer la gazinière jusqu’à la porte', 'Pull the stove over to the door'),
        apply: reserveStove,
      }
      : { ...dial, ...KNOB, read: notch + L(' Il te manque encore ', ' You still need ') + missing + '.' },
  ]);
}

/** Day 3, when the reserved stove never went out: the oven was given up for a trip that did not happen. */
export function stoveWaiting(): HTMLDetailsElement {
  const photo = el('img');
  photo.src = KITCHEN[kitchenPicture('waiting') ?? 'stoveAtDoor'];
  photo.alt = L('La gazinière, restée à l’intérieur.', 'The stove, still indoors.');
  return el('details', { class: 'epic-object stove-morning' }, [
    el('summary', { text: L('Gazinière', 'Stove') }),
    el('div', { class: 'stove-morning-photo' }, [photo]),
    el('p', { text: L('Elle attend toujours contre la porte, la rampe au bout du tuyau. Tu as démonté ton four pour rien, et mangé froid quand même.', 'It is still waiting against the door, the rail at the end of the hose. You took your oven apart for nothing, and ate cold all the same.') }),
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

export function refugeRoom(app: App, key: Keepsake) {
  const stove = key === 'stove';
  // The stove only gets its name once Hugo has a reason to look at it.
  const title = stove
    ? hasStoveIdea(app.state!) || stoveReserved(app.state!) ? L('Gazinière', 'Stove') : L('Cuisine', 'Kitchen')
    : L('Cendrier et lampe', 'Ashtray and lamp');
  const trigger = el('button', { class: 'btn', text: stove ? L('Entrer dans la cuisine', 'Step into the kitchen') : L('Regarder par la fenêtre', 'Look out of the window'), onClick: open });
  const entry = el('details', { class: 'epic-object' }, [el('summary', { text: title }), trigger]);

  function open() {
    const note = el('p');
    note.setAttribute('role', 'status');
    const actions = el('div', { class: 'find-actions' });
    const frame = el('div', { class: 'room-frame' });
    const leave = el('button', { class: 'btn', text: L('Revenir à la cour', 'Back to the yard'), onClick: () => dialog.close() });
    const dialog = el('dialog', { class: 'garage-key-dialog refuge-room' }, [el('header', { class: 'find-heading' }, [el('h2', { text: title }), notebookButton(app, stove ? 'menu' : 'photo')]), frame, note, actions]);
    dialog.setAttribute('aria-label', title);
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => {
      dialog.remove();
      trigger.focus({ preventScroll: true });
    }, { once: true });

    /** One gesture: the state it changes, its sound, then the room as it now is. */
    function commit(apply: (state: GameState) => GameState, refresh: () => void) {
      const next = apply(app.state!);
      if (next === app.state) return;
      app.state = next;
      app.save();
      audio.play(stove ? 'crate' : 'bulb', .5);
      refresh();
      leave.focus();
    }

    function show(said?: string) {
      const done = Boolean(epicFlag(app.state!, key));
      const view = stove ? kitchenRoom(app.state!) : windowView(done);
      const room = paintedRoom(view.art, view.ratio, view.opening, view.points, index => {
        const current = !stove && epicFlag(app.state!, key) ? windowView(true) : view;
        const point = index === null ? undefined : current.points[index];
        if (point?.evidence) discover(app, point.evidence);
        note.textContent = point?.read ?? current.opening;
        actions.replaceChildren(room.back, leave);
        if (!point?.action) return;
        const act = stove
          // The kitchen is painted again after each gesture: the points it offers have changed.
          ? () => commit(point.apply ?? reserveStove, () => show(point.done))
          : () => commit(state => epicFlag(state, key) ? state : markEpic(state, key), () => {
            const lit = windowView(true).opening;
            lightRoomWindow(room.image, true);
            room.image.alt = lit;
            note.textContent = lit;
            actions.replaceChildren(room.back, leave);
          });
        actions.insertBefore(el('button', { class: 'btn', text: point.action, onClick: act }), leave);
      });
      if (!stove) lightRoomWindow(room.image, done);
      frame.style.setProperty('--room-ratio', String(view.ratio));
      frame.replaceChildren(room.host);
      actions.replaceChildren(room.back, leave);
      note.textContent = said ?? view.opening;
    }

    // The last gesture swaps the painting: have the next one decoded before it is asked for.
    if (stove && !stoveReserved(app.state!)) new Image().src = kitchenStoveAtDoor;
    show();
    app.ui.append(dialog);
    dialog.showModal();
  }
  return entry;
}
