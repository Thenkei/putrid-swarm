import { BOSS_NIGHT } from '../core/data/locations';
import { flowerAction, FLOWERS, tendFlowers, type FlowerAction } from '../core/flowers';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl, pictureFor, warmPictures } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import freshUrl from '../assets/shed-daisies.webp';
import fadedUrl from '../assets/shed-daisies-faded.webp';
import wholeUrl from '../assets/shed-daisies-whole.webp';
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

/** Where the row lies on the shed painting, clear of the tracks that show up on Friday: tools/shed-daisies.py paints it for that floor. */
const ROW = { x: 610, y: 436, w: 232, h: 142 } as const;

/** The row as it lies today, then as it will lie if the last daisy joins it during this visit. */
function rowsOf({ where, day, flags }: GameState): string[] {
  if (where !== 'shed' || day <= BOSS_NIGHT.mower) return [];
  return flags[FLOWERS.laid] ? [wholeUrl] : day > BOSS_NIGHT.mail ? [fadedUrl] : [freshUrl, wholeUrl];
}

export const warmFlowers = (state: GameState): Promise<void> => warmPictures(rowsOf(state));

export function drawFlowers(ctx: CanvasRenderingContext2D, state: GameState) {
  const [url] = rowsOf(state);
  const row = url && pictureFor(url);
  if (row && row.naturalWidth) ctx.drawImage(row, ROW.x, ROW.y, ROW.w, ROW.h);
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
    // The whole row is put straight at once.
    if (action === 'laid') app.dissolve();
    app.state = next;
    app.save();
    audio.play(ask ? 'click' : 'letter_fold', .45);
    refresh();
    const portrait = el('img', { class: state.day === BOSS_NIGHT.mail ? 'portrait pale' : 'portrait' });
    const url = ask ? assetUrl('por_mail_alive') : null;
    if (url) portrait.src = url;
    portrait.alt = '';
    const close = el('button', { class: 'btn btn-primary', text: ask ? L('Prendre la marguerite', 'Take the daisy') : L('Se relever', 'Stand up'), onClick: () => closeSoftly(dialog) });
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
    : [[743, 447], [757, 447], [777, 462], [800, 455], [818, 464], [830, 466], [828, 470], [817, 472], [797, 490], [804, 502], [795, 509], [774, 508], [749, 531],
      [739, 532], [723, 550], [697, 553], [690, 542], [665, 533], [651, 535], [642, 529], [646, 520], [678, 496], [692, 492], [710, 480], [714, 470], [737, 456]]);
  return button;
}
