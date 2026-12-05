import { discover } from './scene-evidence';
import { notebookButton } from './field-notebook';
import { epicFlag, markEpic } from '../core/epics';
import { kitchenPicture, type KitchenPicture } from '../core/pictures';
import { reserveStove } from '../core/stove';
import { audio } from '../engine/audio';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import kitchenDay from '../assets/epic-kitchen-day.webp';
import kitchenStoveAtDoor from '../assets/epic-kitchen-stove-door.webp';
import neighbourWindow from '../assets/epic-neighbour.webp';
import { lightRoomWindow, paintedRoom, type Detail } from './painted-room';

type Keepsake = 'stove' | 'lamp';
interface Room {
  art: string;
  ratio: number;
  opening: string;
  points: (Detail & { action?: string | undefined })[];
}

// The kitchen at midday, whole: daylight at the window, the lamp off, nobody at the glass of the door.
const KITCHEN: Readonly<Record<KitchenPicture, string>> = { day: kitchenDay, stoveAtDoor: kitchenStoveAtDoor };
// The dial is on the stove, which is against the left wall until it is pulled across to the door.
const DIAL: Readonly<Record<KitchenPicture, { readonly x: number; readonly y: number }>> = { day: { x: 13, y: 61 }, stoveAtDoor: { x: 80, y: 55 } };

function kitchenRoom(reserved: boolean, drawing: boolean): Room {
  const opening = reserved
    ? L('La gazinière est débranchée, tirée jusqu’à la porte. Ce soir, elle sort.', 'The stove is disconnected and dragged over to the door. Tonight it goes out.')
    : drawing
      ? L('« Tiens. Il se souvient de ma gazinière. » Le dessin dépasse de ta poche.', '“Huh. He remembers my stove.” The drawing peeks out of your pocket.')
      : L('Plus que deux raviolis. Le couvercle du four est encore tiède.', 'Two ravioli left. The oven lid is still warm.');
  const offer = drawing && !reserved;
  const picture = kitchenPicture(reserved ? 'reserved' : 'usual') ?? 'day';
  return {
    art: KITCHEN[picture], ratio: 1280 / 540, opening, points: [
      { x: 53, y: 66, label: L('Examiner la table', 'Inspect the table'), read: drawing ? L('Les assiettes sont bien trop larges pour le rond dessiné sur le menu.', 'The plates are much wider than the circle on the menu.') : L('Deux assiettes, un seul couvert.', 'Two plates, one place setting.') },
      {
        ...DIAL[picture], label: L('Examiner le bouton', 'Inspect the dial'),
        read: offer ? L('L’encoche tombe juste. Pour l’emmener sur le perron ce soir, il faudra condamner le four. Demain, tu mangeras froid.', 'The notches match. Taking the stove onto the porch tonight means giving up the oven. Tomorrow’s dinner will be cold.') : opening,
        action: offer ? L('Réserver la gazinière pour le perron', 'Set the stove aside for the porch') : undefined
      },
    ]
  };
}

/** Day 3, when the reserved stove never went out: the oven was given up for a trip that did not happen. */
export function stoveWaiting(): HTMLDetailsElement {
  const photo = el('img');
  photo.src = KITCHEN[kitchenPicture('waiting') ?? 'stoveAtDoor'];
  photo.alt = L('La gazinière, restée à l’intérieur.', 'The stove, still indoors.');
  return el('details', { class: 'epic-object stove-morning' }, [
    el('summary', { text: L('Gazinière', 'Stove') }),
    el('div', { class: 'stove-morning-photo' }, [photo]),
    el('p', { text: L('Elle attend toujours près de la porte. Tu as mangé froid pour rien.', 'It is still waiting by the door. You ate cold for nothing.') }),
  ]);
}

function windowView(done: boolean): Room {
  const opening = done
    ? L('La lampe éclaire le cendrier. De chez lui, il la verra.', 'The lamp lights the ashtray. From his place, he will see it.')
    : L('« Même la petite brûlure sur le bord… » Tu reconnais ton cendrier sur le tirage.', '“Even the little burn on the rim…” You recognise the ashtray in the print.');
  return {
    art: neighbourWindow, ratio: 1280 / 540, opening, points: [
      // The plectrum in the ash is drawn over the painting (painted-room.css): the only thing in the house that says he plays.
      { x: 16, y: 90, label: L('Examiner le cendrier', 'Inspect the ashtray'), finding: 'plectrum', read: L('L’éclat est du côté de la rue. Sur la photo aussi. C’est bien ce rebord-là qu’on aperçoit d’en face. Dans la cendre, un médiator.', 'The chip faces the street. In the photo, too. This is the sill they can see from across the road. In the ash, a plectrum.') },
      {
        x: 9, y: 57, closeup: { y: 85, scale: 1.34 }, label: L('Examiner la lampe', 'Inspect the lamp'), read: done ? opening : L('La vitre renvoie un reflet de l’abat-jour juste au-dessus de la brûlure.', 'The shade reflects in the pane just above the burn mark.'),
        action: done ? undefined : L('Poser la lampe à la fenêtre', 'Set the lamp in the window')
      },
    ]
  };
}

export function refugeRoom(app: App, key: Keepsake) {
  const stove = key === 'stove';
  const title = stove ? L('Gazinière', 'Stove') : L('Cendrier et lampe', 'Ashtray and lamp');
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

    function commit(refresh: () => void) {
      if (epicFlag(app.state!, key)) return;
      app.state = stove ? reserveStove(app.state!) : markEpic(app.state!, key);
      app.save();
      audio.play(stove ? 'crate' : 'bulb', .5);
      refresh();
      leave.focus();
    }

    function show() {
      const done = Boolean(epicFlag(app.state!, key));
      const view = stove ? kitchenRoom(done, Boolean(epicFlag(app.state!, 'menu'))) : windowView(done);
      const room = paintedRoom(view.art, view.ratio, view.opening, view.points, index => {
        const current = !stove && epicFlag(app.state!, key) ? windowView(true) : view;
        const point = index === null ? undefined : current.points[index];
        if (index !== null) discover(app, stove ? (index === 0 ? 'table' : 'dial') : index === 0 ? 'ashtray' : 'shade');
        note.textContent = point?.read ?? current.opening;
        actions.replaceChildren(room.back, leave);
        if (point?.action) actions.insertBefore(el('button', { class: 'btn', text: point.action, onClick: () => commit(stove ? show : () => {
          const lit = windowView(true).opening;
          lightRoomWindow(room.image, true);
          room.image.alt = lit;
          note.textContent = lit;
          actions.replaceChildren(room.back, leave);
        }) }), leave);
      });
      if (!stove) lightRoomWindow(room.image, done);
      frame.style.setProperty('--room-ratio', String(view.ratio));
      frame.replaceChildren(room.host);
      actions.replaceChildren(room.back, leave);
      note.textContent = view.opening;
    }

    show();
    app.ui.append(dialog);
    dialog.showModal();
  }
  return entry;
}
