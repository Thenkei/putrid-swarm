import { canPostDance, canSeeDanceTrace, postDance, seeDanceTrace } from '../core/last-dance';
import { neighborsStopped } from '../core/game';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el, keepTab } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { calmMotion } from '../engine/motion';
import { danceAnswer, danceTicket } from './dance-ticket';
import { leaveScene, livedScene } from './lived-scene';
import { paintedRoom } from './painted-room';
import type { PlaceThings } from './place-things';
import paper from '../assets/hall-ticket.webp';
import scrap from '../assets/letterbox-corner.webp';
import shut from '../assets/letterbox-flap.webp';
import raised from '../assets/letterbox-flap-up.webp';
import view from '../assets/letterbox-view.webp';
import './dance-letterbox.css';
import './dance-ticket.css';

/** The picture (tools/dance-letterbox.py). What is laid on it is placed in its pixels. */
const VIEW = { width: 1680, height: 714 };

/** A piece of the picture where it lies on it: left, top, width, height. */
function piece(url: string, name: string, [left, top, width, height]: readonly [number, number, number, number]) {
  const image = el('img', { class: name, style: {
    left: left / VIEW.width * 100 + '%', top: top / VIEW.height * 100 + '%', width: width / VIEW.width * 100 + '%', height: height / VIEW.height * 100 + '%',
  } });
  image.src = url;
  image.alt = '';
  return image;
}

/** Roadside of the Mower's shed. The window looks out on his letterbox. */
export function danceLetterbox(app: App, things: PlaceThings, refresh: () => void) {
  const trace = canSeeDanceTrace(app.state!);
  if (!trace && !canPostDance(app.state!)) return null;
  const name = L('Arrêt 12 · La boîte du Tondeur', 'Stop 12 · The Mower’s letterbox');
  const label = trace ? L('Un bout de papier rose', 'A scrap of pink paper') : L('Regarder sous la fenêtre', 'Look below the window');
  const open = () => {
    if (!(trace ? canSeeDanceTrace(app.state!) : canPostDance(app.state!))) return;
    const back = L('Retour', 'Back');
    const scene = livedScene({ name: 'letterbox-room', title: name, leave: trace ? back : L('Le garder', 'Keep it'),
      // The first move brings the ticket up to the slot, whose flap it lifts: the second lets go of it.
      onProgress: moves => dialog.classList.toggle('box-open', moves > 0) });
    const { dialog, frame, said, choices } = scene;
    const heading = dialog.querySelector('h2')!;
    heading.tabIndex = -1;
    const more = el('p', { class: 'lived-note' });
    said.after(more);
    dialog.addEventListener('keydown', event => keepTab(dialog, event), true);
    // On a phone held upright the picture is wider than the screen, and slides in it: the box comes to the middle.
    const centred = new ResizeObserver(() => scene.lookAt(room.board, 41));
    dialog.addEventListener('close', () => {
      centred.disconnect();
      if (canPostDance(app.state!)) return;
      refresh();
      app.ui.querySelector<HTMLButtonElement>('.loc-leave button')?.focus({ preventScroll: true });
    }, { once: true });

    const room = paintedRoom(view, VIEW.width / VIEW.height, name, [], () => {});
    frame.style.setProperty('--room-ratio', String(room.ratio));
    frame.prepend(room.host);
    centred.observe(frame);
    const words = el('div', { class: 'box-chalk' }, [el('span', { text: L('Pied gauche', 'Left foot') })]);
    words.setAttribute('aria-hidden', 'true');
    const flap = piece(shut, 'box-shut', [416, 226, 564, 118]);
    room.image.after(words, flap, piece(raised, 'box-raised', [400, 226, 612, 138]));

    /** A moment of the scene: what is told of it, with what is read or found on a line of its own, and what is done next. */
    function tell(told: string, found: string, then: string, next: HTMLButtonElement, x: number, y: number) {
      scene.narrate(told);
      said.textContent = found;
      said.hidden = false;
      more.textContent = then;
      choices.replaceChildren(next);
      scene.hold(room.board, { x, y });
      heading.focus({ preventScroll: true });
    }
    const home = () => el('button', { class: 'btn btn-primary', text: L('Revenir au cabanon', 'Back to the shed'), onClick: () => leaveScene(dialog), data: { keys: 'down' } });

    if (trace) {
      app.state = seeDanceTrace(app.state!);
      app.save();
      audio.play('hedge_leaves', .45);
      dialog.classList.add('box-trace');
      flap.before(piece(scrap, 'box-scrap', [800, 262, 172, 158]));
      tell(L('Un coin du billet s’est déchiré sur la tôle. Tu soulèves le clapet.', 'A corner of the ticket caught on the metal and tore off. You lift the flap.'),
        L('La boîte est vide.', 'The letterbox is empty.'),
        L('Une bande d’herbe fraîchement tondue va jusqu’à l’arrêt du car. Sur la vitre de l’abribus, une empreinte de main toute verte. À hauteur d’épaule.',
          'A strip of freshly cut grass leads to the bus stop. On the glass of the shelter, a green handprint. At shoulder height.'),
        home(), 41, 62);
    } else {
      const send = L('Glisser le billet', 'Post the ticket');
      const choice = el('button', { class: 'btn btn-primary', text: send, onClick: post, data: { dance: 'post', keys: 'up up' } });
      // A press on the ticket itself is the next move of the gesture, as one on its line is.
      const ticket = el('button', { class: 'ticket-to-post', onClick: () => choice.click() }, [danceTicket(true)]);
      ticket.setAttribute('aria-label', send);
      flap.before(el('div', { class: 'box-mouth' }, [ticket]));
      tell(L('Il a repeint sa boîte sans enlever son nom. Sous le vert, tu devines encore les lettres en relief.',
        'He painted over his own name. You can still make out the raised letters under the green paint.'),
        danceAnswer(),
        neighborsStopped(app.state!).includes('mower')
          ? L('Je sais qu’il ne viendra pas le chercher. Je lui ai promis à elle.', 'I know he won’t come for it. I promised her.')
          : L('D’ici, tu vois ta boîte. Arrêt 13. Plus qu’une maison après celle-ci.', 'You can see your own letterbox from here. Stop 13. Just one house after this one.'),
        choice, 53.5, 60);
      function post() {
        const state = app.state!;
        const next = postDance(state);
        if (state === next) return;
        app.state = next;
        app.save();
        audio.play('letter_fold', .72);
        ticket.disabled = true;
        dialog.classList.add('sent');
        // The flap falls back behind it (`box-falls`, dance-letterbox.css), and is heard as it meets its frame.
        const clack = () => audio.play('shed_latch', .6, .82);
        if (calmMotion()) clack();
        else flap.addEventListener('animationend', clack, { once: true });
        scene.leave.textContent = back;
        tell(L('Le clapet retombe. Le billet cachait deux mots tracés à la craie.', 'The flap drops shut. The ticket was covering two words in chalk.'),
          L('« Pied gauche. »', '“Left foot.”'),
          L('Sur les dalles, deux paires de chaussures dessinées à la craie. Il s’est entraîné jusqu’à effacer les siennes.',
            'Two pairs of shoes outlined in chalk on the paving stones. He practised until he wore his own away.'),
          home(), 55, 62);
      }
    }
    scene.open(app.ui);
    heading.focus({ preventScroll: true });
  };
  // Pressed as soon as he is there, the box comes whole.
  for (const url of [view, shut, raised, trace ? scrap : paper]) new Image().src = url;
  const mark = el('button', { class:'spot', data:{dance:'box'}, onClick:open }, [
    el('span', {class:'tag'}, [name, el('small', {text:label})]),
  ]);
  mark.setAttribute('aria-label', name + ' · ' + label);
  // The window over the box, down to the hydrangeas and the lavender on its sill.
  const row = things.dress(mark, 'dance-box', false, [
    [108,131],[226,93],[226,201],[215,191],[201,188],[192,196],[180,201],[177,220],[173,226],[176,237],[181,245],[181,251],
    [172,253],[171,238],[167,228],[162,220],[157,216],[149,215],[144,217],[140,210],[134,206],[126,203],[118,205],[108,211],
  ]);
  row.dataset.dance = 'box-list';
  return mark;
}
