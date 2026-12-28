import { BOSS_NIGHT } from '../core/data/locations';
import { flowerAction, FLOWERS, tendFlowers, type FlowerAction } from '../core/flowers';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { daisies } from '../render/village-week';
import type { PlaceThings } from './place-things';

export function flowerWords(action: FlowerAction): string {
  switch (action) {
    case 'seen': return L('Treize marguerites à la place de la tondeuse. Un bout de bordereau sur la ficelle. « Tournée B ». Au bout, une quatorzième boucle. Vide.',
      'Thirteen daisies where the mower stood. A scrap of delivery slip on the string. “Round B.” At the end, a fourteenth loop. Empty.');
    case 'asked': return L('« Chaque jeudi, il m’en laissait une sur sa boîte. Pour ma boutonnière. Alors j’en ai cueilli une par bande. » Elle compte sur ses doigts. À treize, elle ouvre sa sacoche. « Vous pourriez lui porter la dernière avant jeudi soir ? »',
      '“Every Thursday he left one for my buttonhole on his letterbox. So I picked one for each stripe.” She counts on her fingers. At thirteen she opens her satchel. “Could you take him the last one by Thursday evening?”');
    case 'laid': return L('La tige a glissé dans la boucle vide. J’ai refait toute la rangée. Quatorze, bien droites. En repartant, j’ai fait attention à la bordure.',
      'The stem slipped through the empty loop. I straightened the whole row. Fourteen, all in line. Minded the edging on my way out.');
  }
}

// On the shed painting, clear of the tracks that show up on Friday.
export function drawFlowers(ctx: CanvasRenderingContext2D, state: GameState) {
  if (state.where === 'shed' && state.day > BOSS_NIGHT.mower)
    daisies(ctx, 708, 456, 1, !!state.flags[FLOWERS.laid], state.day > BOSS_NIGHT.mail && !state.flags[FLOWERS.laid]);
}

/** Her satchel stays on the bicycle after the greeting, including when a visit resumes from a save. */
export function flowerSpot(app: App, things: PlaceThings, refresh: () => void): HTMLButtonElement | null {
  const state = app.state!;
  const action = flowerAction(state);
  if (!action || state.where !== (action === 'asked' ? 'post' : 'shed')) return null;
  const ask = action === 'asked';
  const name = ask ? L('La sacoche de la Factrice', 'The Mail Carrier’s satchel') : L('Les marguerites', 'The daisies');
  const label = ask ? L('Demander pour les fleurs', 'Ask about the flowers') : action === 'seen'
    ? L('Lire l’étiquette', 'Read the tag') : L('Aligner la dernière · 15 min', 'Line up the last one · 15 min');
  const short = tendFlowers(state, action) === state;
  const button = el('button', { class: 'spot flower-spot', disabled: short, data: { flowers: action }, onClick: () => {
    const next = tendFlowers(app.state!, action);
    if (next === app.state) return;
    app.state = next;
    app.save();
    audio.play(ask ? 'click' : 'letter_fold', .45);
    refresh();
    const portrait = el('img', { class: state.day === BOSS_NIGHT.mail ? 'portrait pale' : 'portrait' });
    const url = ask ? assetUrl('por_mail_alive') : null;
    if (url) portrait.src = url;
    portrait.alt = '';
    const close = el('button', { class: 'btn btn-primary', text: ask ? L('Prendre la marguerite', 'Take the daisy') : L('Se relever', 'Stand up'), onClick: () => dialog.close() });
    const dialog = el('dialog', { class: 'flower-scene' }, [
      el('div', { class: 'modal met' }, [
        el('div', { class: 'card dialogue met' }, [
          url ? portrait : null,
          el('div', { class: 'body' }, [
            el('h2', { text: ask ? S().enemy.mail : name }),
            el('p', { text: flowerWords(action) }),
            el('div', { class: 'actions' }, [close]),
          ]),
        ]),
      ]),
    ]);
    dialog.setAttribute('aria-label', name);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('close', () => {
      dialog.remove();
      app.ui.querySelector<HTMLElement>('.topbar .label-strong')?.focus({ preventScroll: true });
    }, { once: true });
    app.ui.append(dialog);
    dialog.showModal();
  } }, [el('span', { class: 'tag' }, [name, el('small', { text: short ? S().loc.noTime : label })])]);
  button.setAttribute('aria-label', name + ' · ' + (short ? S().loc.noTime : label));
  things.dress(button, 'flowers', false, ask
    ? [[215, 511], [237, 484], [315, 498], [337, 519], [312, 608], [226, 601], [205, 563]]
    : [[606, 468], [764, 418], [799, 442], [773, 471], [621, 514]]);
  return button;
}
