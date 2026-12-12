import { MIGRATION_NIGHT } from '../core/data/waves';
import { epicFlag, markEpic } from '../core/epics';
import { camperWarning, spareOffered, tradeHours, tradeSpare, type Trade } from '../core/stove';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { hush, say, type VoiceId } from '../engine/voice';
import type { PlaceThings } from './place-things';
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
  const close = () => dialog.close();
  function show(person: 'camper' | 'dealer' | 'hero', id: VoiceId, detail: string, actions: HTMLElement[]) {
    const name = person === 'hero' ? 'Hugo' : person === 'camper' ? L('Le Campeur', 'The Camper') : L('La Brocanteuse', 'The Dealer');
    const url = person === 'hero' ? null : assetUrl('por_rival_' + person);
    const portrait = el('img');
    if (url) portrait.src = url;
    portrait.alt = '';
    const words = el('blockquote', { text: S().voice[id] });
    dialog.setAttribute('aria-label', name);
    dialog.replaceChildren(el('section', {}, [url ? portrait : null, el('div', {}, [
      el('h2', { text: name }), words, detail ? el('p', { text: detail }) : null,
      el('div', { class: 'migration-choices' }, actions),
    ])]));
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    hush();
    void audio.prepareSample(id).then(() => {
      if (dialog.open && words.isConnected) say(id, { subtitle: false, interrupt: true });
    });
  }
  return { show, close };
}

export function grillVisit(app: App): void {
  const state = app.state!;
  if (!camperWarning(state)) return;
  const { show, close } = conversation(app, () => {
    if (!app.state || !camperWarning(app.state)) return;
    app.state = markEpic(app.state, 'grillTalk', state.day);
    app.save();
  });
  const left = MIGRATION_NIGHT - state.day;
  const forecast = left === 0 ? 'vo_fifth_now' : left === 1 ? 'vo_fifth_one' : 'vo_fifth_two';
  const lines: VoiceId[] = ['vo_fifth_grill', 'vo_fifth_woods', forecast, 'vo_fifth_darn'];
  const advance = (index: number) => {
    const last = index === lines.length - 1;
    const hint = L('Il se retourne en partant. « Au fait, la Brocanteuse en garde une à l’épicerie. Pour le bal, qu’elle dit. »',
      'He looks back as he leaves. “By the way, the dealer’s keeping one at the grocery. For the dance, she says.”');
    show(last ? 'hero' : 'camper', lines[index]!, last ? hint : '', [
      el('button', { class: 'btn', text: last ? L('Le regarder repartir', 'Watch him go') : L('Écouter', 'Listen'),
        onClick: last ? close : () => advance(index + 1) }),
    ]);
  };
  advance(0);
}

const onFloor = (s: GameState) => s.where === 'grocery' && !epicFlag(s, 'spare');
const x = 550, y = 376;

export function drawSpare(ctx: CanvasRenderingContext2D, state: GameState): void {
  if (!onFloor(state)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#34180880';
  ctx.beginPath();
  ctx.ellipse(-10, 36, 34, 10, -.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#41251c';
  ctx.lineWidth = 3;
  const enamel = ctx.createLinearGradient(-24, 0, 24, 0);
  ['#352e24', '#466761', '#759689', '#b6bf98', '#486759'].forEach((color, i) => enamel.addColorStop(i / 4, color));
  ctx.fillStyle = enamel;
  ctx.beginPath();
  ctx.roundRect(-22, -29, 44, 66, [18, 18, 9, 9]);
  ctx.fill();
  ctx.stroke();
  ctx.strokeRect(-11, -38, 22, 10);
  ctx.fillStyle = '#bd8140';
  ctx.fillRect(-6, -34, 12, 6);
  ctx.fillStyle = '#432a20';
  ctx.fillRect(-22, 21, 44, 3);
  ctx.rotate(-.16);
  ctx.fillStyle = '#e6c183';
  ctx.fillRect(-13, -9, 30, 18);
  ctx.fillStyle = '#592c16';
  ctx.font = 'bold 12px Georgia';
  ctx.fillText(L('BAL', 'BALL'), -11, 5, 25);
  ctx.restore();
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
      option('wire', L('Donner 1 fil du coffre', 'Give 1 wire from the trunk')),
      option('work', L('Rentrer les cageots', 'Carry the crates')), leave,
    ]);
  }
  const button = el('button', { class: 'spot', data: { spare: 'bal' }, onClick: examine },
    [el('span', { class: 'tag' }, [name, el('small', { text: label })])]);
  button.setAttribute('aria-label', name + ' · ' + label);
  things.dress(button, 'spare', false, [[x - 26, y - 28], [x, y - 46], [x + 26, y - 28], [x + 26, y + 40], [x - 26, y + 40]]);
  return button;
}
