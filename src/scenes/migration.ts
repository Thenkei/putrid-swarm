import { MIGRATION_NIGHT } from '../core/data/waves';
import { epicFlag, markEpic } from '../core/epics';
import { camperWarning, spareOffered, tradeHours, tradeSpare, type Trade } from '../core/stove';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el, magnified } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { animate } from '../engine/moving-picture';
import { hush, say, type VoiceId } from '../engine/voice';
import { closeSoftly } from '../engine/shade';
import { SAID } from './meeting-gestures';
import type { PlaceThings } from './place-things';
import { Portrait } from '../render/portraits';
import { drawBottle, spareOutline } from '../render/spare-bottle';
import { Speech } from '../render/talking';
import './migration.css';

export function migrationClue(day: number): string | null {
  switch (day) {
    case 3: return L('Les oiseaux ont quitté le bois d’un coup. Depuis, on entend des branches casser.',
      'Every bird left the woods at once. Now all I hear is branches snapping.');
    case 4: return L('Du virage, on voit une file noire traverser les champs. Elle n’en finit pas.',
      'From the bend I can see a dark line crossing the fields. It just keeps coming.');
    case MIGRATION_NIGHT: return L('Pas un oiseau. Même le chien du camping s’est tu.', 'Not a bird. Even the campsite dog has gone quiet.');
    default: return null;
  }
}

function conversation(app: App, done?: () => void) {
  const dialog = el('dialog', { class: 'migration-talk' });
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => {
    hush();
    dialog.remove();
    done?.();
  }, { once: true });
  app.ui.append(dialog);
  const close = () => closeSoftly(dialog);
  const speaker = new Portrait(() => Math.min(2, magnified(dialog) * (window.devicePixelRatio || 1))), speech = new Speech();
  animate(dialog, (_, dt) => {
    if (speech.saying) speech.step(dt, audio.voiceTime(speech.saying));
    speaker.says(speech.saying ? speech.mouth : '', speech.lean);
    speaker.update(dt);
  });
  function show(person: 'camper' | 'dealer' | 'hero', id: VoiceId, detail: string, actions: HTMLElement[]) {
    const name = person === 'hero' ? 'Hugo' : person === 'camper' ? L('Le Campeur', 'The Camper') : L('La Brocanteuse', 'The Dealer');
    const url = person === 'hero' ? null : assetUrl('por_rival_' + person);
    const portrait = el('img');
    if (url) portrait.src = url;
    portrait.alt = '';
    const words = el('blockquote', { text: S().voice[id] });
    dialog.setAttribute('aria-label', name);
    // Their canvas is wider than their picture: it must not give the window something to scroll to.
    dialog.replaceChildren(el('section', { style: { position: 'relative', overflow: 'clip' } }, [url ? portrait : null, el('div', {}, [
      el('h2', { text: name }), words, detail ? el('p', { text: detail }) : null,
      el('div', { class: 'migration-choices' }, actions),
    ])]));
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    hush();
    speech.end();
    if (person !== 'hero') speaker.over(portrait, person, {});
    void audio.prepareSample(id).then(() => {
      if (!dialog.open || !words.isConnected) return;
      speech.begin(id, say(id, { subtitle: false, interrupt: true }));
      const act = SAID[id];
      if (act) speaker.does({ [person]: act });
    });
  }
  return { show, close };
}

export function grillVisit(app: App, after?: () => void): void {
  const state = app.state!;
  if (!camperWarning(state)) return after?.();
  const { show, close } = conversation(app, () => {
    if (!app.state || !camperWarning(app.state)) return;
    app.state = markEpic(app.state, 'grillTalk', state.day);
    app.save();
    after?.();
  });
  const left = MIGRATION_NIGHT - state.day;
  const forecast = left === 0 ? 'vo_fifth_now' : left === 1 ? 'vo_fifth_one' : 'vo_fifth_two';
  const lines: VoiceId[] = ['vo_fifth_grill', 'vo_fifth_woods', forecast, 'vo_fifth_darn'];
  const advance = (index: number) => {
    const last = index === lines.length - 1;
    const hint = epicFlag(state, 'spare')
      ? L('Il reconnaît la bouteille du bal et repart en hochant la tête.', 'He recognises the gas bottle from the dance and nods as he leaves.')
      : L('Il se retourne en partant. « Au fait, la Brocanteuse en garde une à l’épicerie. Pour le bal, qu’elle dit. »',
      'He looks back as he leaves. “By the way, the dealer’s keeping one at the grocery. For the dance, she says.”');
    show(last ? 'hero' : 'camper', lines[index]!, last ? hint : '', [
      el('button', { class: 'btn', text: last ? L('Le regarder repartir', 'Watch him go') : L('Écouter', 'Listen'),
        onClick: last ? close : () => advance(index + 1) }),
    ]);
  };
  advance(0);
}

const onFloor = (s: GameState) => s.where === 'grocery' && !epicFlag(s, 'spare');

export function drawSpare(ctx: CanvasRenderingContext2D, state: GameState): void {
  if (onFloor(state)) drawBottle(ctx, L('BAL', 'BALL'));
}

export function spareSpot(app: App, things: PlaceThings, refresh: () => void): HTMLButtonElement | null {
  const state = app.state!;
  if (!onFloor(state)) return null;
  const name = L('Bouteille de gaz', 'Gas bottle');
  const label = spareOffered(state) ? L('Héler la Brocanteuse', 'Call the dealer') : L('Lire l’étiquette', 'Read the tag');
  function examine() {
    const { show, close } = conversation(app);
    const leave = el('button', { class: 'btn', text: L('La laisser là', 'Leave it'), onClick: close });
    if (!spareOffered(state)) {
      show('hero', 'vo_fifth_ticket', L('« Réservée pour le bal. Prière de ne pas toucher. »', '“Reserved for the dance. Please leave it alone.”'), [leave]);
      return;
    }
    const option = (trade: Trade, title: string) => el('button', {
      class: 'btn', disabled: tradeSpare(state, trade) === state, text: title + ' · ' + durationLabel(tradeHours(trade)),
      onClick: () => {
        const next = tradeSpare(app.state!, trade);
        if (next === app.state) return;
        app.state = next;
        app.save();
        close();
        refresh();
        app.toast(L('La bouteille du bal est dans le break.', 'The gas bottle is in the wagon.'), 'good');
      },
    });
    const detail = state.encounter ? L('Elle attend que la dispute se termine.', 'She’s waiting for the argument to end.')
      : tradeSpare(state, 'work') === state && tradeSpare(state, 'wire') === state ? S().loc.noTime
      : L('« Sinon, aide-moi à rentrer les cageots. »', '“Or help me bring the crates in.”');
    show('dealer', 'vo_fifth_deal', detail, [
      option('wire', L('Donner 1 fil du coffre', 'Give 1 wire from the boot')),
      option('work', L('Rentrer les cageots', 'Carry the crates')), leave,
    ]);
  }
  const button = el('button', { class: 'spot', data: { spare: 'bal' }, onClick: examine },
    [el('span', { class: 'tag' }, [name, el('small', { text: label })])]);
  button.setAttribute('aria-label', name + ' · ' + label);
  things.dress(button, 'spare', false, spareOutline);
  return button;
}
