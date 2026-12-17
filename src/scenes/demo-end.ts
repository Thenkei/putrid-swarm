import type { App, Scene } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import { readReplay } from '../engine/replays';
import { goTitle, replayChapter } from './flow';
import './demo-end.css';

/** The third morning remains a real save. Continue and rewind both work,
 * and a replay can revisit the orchard without replacing that save. */
export class DemoEnd implements Scene {
  constructor(private readonly app: App) {}

  enter() {
    const state = this.app.state!;
    const orchard = readReplay('orchard');
    const picture = assetUrl('plate_orchard');
    const back = el('button', { class: 'btn btn-primary', text: S().end.menu, onClick: () => goTitle(this.app) });
    const news = state.orchard === 'maimed'
      ? line('Hugo est rentré du verger avec une manche vide. Au bout du chemin, la boîte aux lettres claque déjà.',
        'Hugo came back from the orchard with one empty sleeve. The letterbox is already rattling at the end of the lane.')
      : line('Le lapin s’est sauvé. Hugo a fermé le portail derrière lui. Au bout du chemin, la boîte aux lettres claque déjà.',
        'The rabbit got away. Hugo shut the gate behind it. The letterbox is already rattling at the end of the lane.');
    audio.setMusic('none');
    audio.setAmbience('none');
    audio.play('letter_fold');
    this.app.ui.append(el('div', { class: 'demo-end', style: { backgroundImage: picture ? 'url("' + picture + '")' : '' } }, [
      el('article', {}, [
        el('header', { text: line('Le Courrier de la Vallée', 'The Valley Gazette') }),
        el('small', { text: line('ÉDITION DU MARDI    /    FIN DE LA DÉMO','TUESDAY EDITION    /    END OF DEMO') }),
        el('h1', { text: line('La maison tient toujours', 'The house still stands') }),
        el('p', { text: news }),
        el('strong', { text: line('2 nuits tenues','2 nights survived') + '   ·   ' +
          state.totals.kills + line(' éliminés',' kills') + '   ·   ' + state.totals.triggers + line(' déclenchements',' activations') }),
        el('p', { text: line('Merci d’avoir joué. La semaine complète dure sept nuits.',
          'Thanks for playing. The full week lasts seven nights.') }),
        el('footer', {}, [
          back,
          orchard && orchard.seed === state.seed && el('button', { class: 'btn',
            text: line('Rejouer le verger','Replay the orchard'), onClick: () => replayChapter(this.app,'orchard',orchard) }),
        ]),
      ]),
    ]));
    back.focus();
  }

  update() {}
  onKeyDown(code: string) { if (code === 'Escape') goTitle(this.app); }
  render(ctx: CanvasRenderingContext2D) { ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height); }
}
