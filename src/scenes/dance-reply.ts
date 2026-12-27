import { BOSS_NIGHT } from '../core/data/locations';
import { askDance, canAskDance } from '../core/last-dance';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { danceAnswer, danceInvite } from './dance-ticket';
import type { PlaceThings } from './place-things';
import './dance-reply.css';

/** The ticket goes on the counter, leaving her satchel free for the daisies. */
export function danceReplySpot(app: App, things: PlaceThings, reply: (portrait: HTMLImageElement, lines: HTMLElement[]) => void) {
  if (!canAskDance(app.state!)) return null;
  const name = L('Le billet rose', 'The pink ticket');
  const label = L('Le montrer à la Factrice', 'Show it to the Mail Carrier');
  const show = () => {
    const next = askDance(app.state!);
    if (next === app.state) return;
    const portrait = el('img', { class: next.day === BOSS_NIGHT.mail ? 'portrait pale' : 'portrait' });
    const url = assetUrl('por_mail_alive');
    if (url) portrait.src = url;
    portrait.alt = '';
    audio.play('letter_fold', .45);
    reply(portrait, [
      el('p', { class: 'note', text: L(
        'À la vue de la marguerite, ses genoux plient. Je lui tends la main pour la retenir. Elle me fait faire deux pas de danse. Au dos du billet, à l’encre bleue…',
        'Her knees buckle when she sees the daisy. I reach out to steady her. She takes my hand and leads me through two steps. On the back of the ticket, in blue ink…') }),
      el('p', { class: 'dance-reply', text: L('« ' + danceAnswer() + ' »', '“' + danceAnswer() + '”') }),
      el('p', { text: L(
        '« Vous le glissez dans sa boîte, au cabanon ? Arrêt 12. Hugo ? Cette fois, jouez jusqu’au bout. »',
        '“Would you slip it into his letterbox at the shed? Stop 12. Hugo? This time, play the whole song.”') }),
    ]);
    app.state = next;
    app.save();
  };
  const button = el('button', { class: 'spot', data: { dance: 'ask' }, onClick: show }, [
    el('span', { class: 'tag' }, [name, el('small', { text: label }), el('span', { class: 'place-quote', text: danceInvite() })]),
  ]);
  button.setAttribute('aria-label', name + ' · ' + label);
  const row = things.dress(button, 'dance-reply', false, [[628, 393], [660, 372], [735, 391], [705, 416], [636, 405]]);
  row.dataset.dance = 'ask-list';
  return button;
}
