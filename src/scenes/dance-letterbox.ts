import { canPostDance, canSeeDanceTrace, postDance, seeDanceTrace } from '../core/last-dance';
import { neighborsStopped } from '../core/game';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el, keepTab } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { bandButton, bandDialog } from './band-memories';
import { danceAnswer, danceTicket } from './dance-ticket';
import type { PlaceThings } from './place-things';
import './dance-ticket.css';

/** Roadside of the Mower's shed. The window looks out on his letterbox. */
export function danceLetterbox(app: App, things: PlaceThings, refresh: () => void) {
  const trace = canSeeDanceTrace(app.state!);
  if (!trace && !canPostDance(app.state!)) return null;
  const name = L('Arrêt 12 · La boîte du Tondeur', 'Stop 12 · The Mower’s letterbox');
  const label = trace ? L('Un bout de papier rose', 'A scrap of pink paper') : L('Regarder sous la fenêtre', 'Look below the window');
  const open = () => {
    if (!(trace ? canSeeDanceTrace(app.state!) : canPostDance(app.state!))) return;
    const { dialog, body, leave } = bandDialog(app, name, () => {
      if (canPostDance(app.state!)) return;
      refresh();
      app.ui.querySelector<HTMLButtonElement>('.loc-leave button')?.focus({ preventScroll: true });
    });
    dialog.classList.add('letterbox-room');
    dialog.addEventListener('keydown', e => keepTab(dialog, e));
    const mouth = el('div', {class:'box-mouth'});
    const box = el('div', { class:'letterbox-front' }, [
      el('div', {class:'box-flap'}),
      el('div', {class:'box-plate'}, [el('b', {text:'12'}), el('i')]),
      el('div', {class:'box-chalk', text:L('Pied gauche', 'Left foot')}),
      el('div', {class:'box-lock'}),
      mouth,
    ]);
    box.querySelector('.box-chalk')!.setAttribute('aria-hidden', 'true');
    const panel = el('article');
    const done = bandButton(L('Revenir au cabanon', 'Back to the shed'), () => dialog.close());
    body.append(el('div', { class:'letterbox-view' }, [box]), panel);
    if (trace) {
      app.state = seeDanceTrace(app.state!);
      app.save();
      audio.play('hedge_leaves', .45);
      body.classList.add('box-trace');
      const scrap = danceTicket(true);
      scrap.setAttribute('aria-hidden', 'true');
      mouth.append(scrap);
      panel.append(
        el('p', {text:L('Un coin du billet s’est déchiré sur la tôle. Tu soulèves le clapet.', 'A corner of the ticket caught on the metal and tore off. You lift the flap.')}),
        el('blockquote', {text:L('La boîte est vide.', 'The letterbox is empty.')}),
        el('p', {text:L('Une bande d’herbe fraîchement tondue va jusqu’à l’arrêt du car. Sur la vitre de l’abribus, une empreinte de main toute verte. À hauteur d’épaule.',
          'A strip of freshly cut grass leads to the bus stop. On the glass of the shelter, a green handprint. At shoulder height.')}),
        done);
      done.focus({ preventScroll:true });
      return;
    }
    const send = L('Glisser le billet', 'Post the ticket');
    leave.textContent = L('‹ Le garder', '‹ Keep it');
    const handle = el('button', { class:'ticket-to-post', onClick:post }, [danceTicket(true)]);
    handle.setAttribute('aria-label', send);
    mouth.append(handle);
    const choice = bandButton(send, post);
    choice.dataset.dance = 'post';
    panel.append(
      el('p', {text:L('Il a repeint sa boîte sans enlever son nom. Sous le vert, tu devines encore les lettres en relief.',
        'He painted over his own name. You can still make out the raised letters under the green paint.')}),
      el('blockquote', {text:danceAnswer()}),
      el('p', {text:neighborsStopped(app.state!).includes('mower')
        ? L('Je sais qu’il ne viendra pas le chercher. Je lui ai promis à elle.', 'I know he won’t come for it. I promised her.')
        : L('D’ici, tu vois ta boîte. Arrêt 13. Plus qu’une maison après celle-ci.', 'You can see your own letterbox from here. Stop 13. Just one house after this one.')}),
      choice,
    );
    choice.focus({ preventScroll:true });
    function post() {
      const state = app.state!;
      const next = postDance(state);
      if (state === next) return;
      app.state = next;
      app.save();
      audio.play('letter_fold', .72);
      handle.disabled = true;
      body.classList.add('sent');
      leave.textContent = L('‹ Retour', '‹ Back');
      panel.replaceChildren(el('p', {text:L('Le clapet retombe. Le billet cachait deux mots tracés à la craie.', 'The flap drops shut. The ticket was covering two words in chalk.')}),
        el('blockquote', {text:L('« Pied gauche. »', '“Left foot.”')}),
        el('p', {text:L('Sur les dalles, deux paires de chaussures dessinées à la craie. Il s’est entraîné jusqu’à effacer les siennes.',
          'Two pairs of shoes outlined in chalk on the paving stones. He practised until he wore his own away.')}),
        done);
      done.focus({ preventScroll:true });
    }
  };
  const mark = el('button', { class:'spot', data:{dance:'box'}, onClick:open }, [
    el('span', {class:'tag'}, [name, el('small', {text:label})]),
  ]);
  mark.setAttribute('aria-label', name + ' · ' + label);
  const row = things.dress(mark, 'dance-box', false, [[86,137],[222,91],[219,233],[179,252],[128,226],[83,247]]);
  row.dataset.dance = 'box-list';
  return mark;
}
