import plate from '../assets/garage-shutter.webp';
import { clockLabel } from '../core/game';
import { mechanicAtBench } from '../core/mechanic-hours';
import { honkTwice, shutterMeeting, walkRound } from '../core/roadside';
import type { GameState } from '../core/types';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el, putAway } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { rememberEnding } from '../engine/progress';
import { hush, say, type VoiceId } from '../engine/voice';
import { calmMotion } from '../render/lighting';
import { drawWindscreen } from '../render/windscreen';
import { goEnd, goLocation } from './flow';
import './garage-shutter.css';

/** The visit, its gift and any looting are already saved. Looking under the
 * shutter costs no time. The only irreversible action here is the signal. */
export class GarageShutter implements Scene {
  private readonly root = el('section', { class: 'shutter' });
  private readonly view = el('button', { class: 'shutter-window', onClick: () => this.inspect(!this.close) });
  private readonly caption = el('span', { class: 'shutter-inspect' });
  private readonly note = el('p', { class: 'shutter-detail' });
  private readonly desk = el('div', { class: 'shutter-desk' });
  private readonly present: boolean;
  private close = false;
  private signal = -1;
  private first = false;

  constructor(private readonly app: App, private readonly arrival: GameState) {
    this.present = mechanicAtBench(arrival);
  }

  enter(): void {
    hush();
    audio.setAmbience('day');
    for (const id of ['horn', 'broken', 'vo_road_invoice', 'letter_fold']) void audio.prepareSample(id);
    const art = el('img');
    art.src = plate;
    art.alt = '';
    art.draggable = false;
    this.view.append(art, this.caption);
    this.root.dataset.side = this.present ? 'in' : 'out';
    this.root.append(this.view, this.desk);
    this.note.setAttribute('aria-live', 'polite');
    this.app.ui.replaceChildren(this.root);
    if (this.arrival.flags['road:battery']) return this.receipt();
    this.inspect(false);
    this.desk.append(
      el('small', { text: L('Derrière le garage', 'Behind the garage') + ' · ' + clockLabel(this.arrival.hoursLeft) }),
      el('h2', { text: L('Le signal du Campeur', 'The camper’s signal') }),
      this.note,
    );
    if (!this.present) this.speech('vo_road_absent');
    this.desk.append(
      el('button', { class: 'btn shutter-walk', text: L('Rejoindre l’atelier à pied', 'Walk round to the workshop'), onClick: () => this.enterShop() }),
      el('button', { class: 'btn shutter-horn', text: L('Klaxonner deux fois', 'Honk twice'), onClick: () => this.honk() }),
    );
    this.view.focus({ preventScroll: true });
    audio.play(this.present ? 'tin' : 'groan', .46);
  }

  private speech(voice: VoiceId) {
    const quote = el('blockquote', { text: S().voice[voice] });
    this.desk.append(quote);
    void audio.prepareSample(voice).then(() => {
      if (quote.isConnected && !this.app.ui.inert) say(voice, { subtitle: false, interrupt: true });
    });
  }

  private inspect(close: boolean) {
    this.close = close;
    this.view.setAttribute('aria-pressed', String(close));
    this.caption.textContent = close ? L('Reculer', 'Step back') : L('Regarder sous le rideau', 'Look under the shutter');
    this.note.textContent = this.present
      ? close ? L('Les grosses chaussures de Gérard. Entre les deux, une goutte tombe. Puis une autre. À droite, la batterie bleue.', 'Gérard’s big boots. A drop lands between them. Then another. The blue battery is on the right.')
        : L('La dépanneuse est là. Gérard tousse derrière le rideau. « Une seconde, je finis ma colonne ! »', 'The tow truck is here. Gérard coughs behind the shutter. “One second, just adding this up!”')
      : close ? L('Pas de chaussures. Des doigts gris crochètent le gravier. Une deuxième main se glisse sous la tôle.', 'No boots. Grey fingers claw at the gravel. A second hand slips under the steel.')
        : this.arrival.flags['road:asked']
          ? L('« Avant deux heures. » Gérard m’avait prévenu. Maintenant, ça gratte sur toute la largeur du rideau.', '“Before two.” Gérard warned me. Now the scratching runs the whole width of the shutter.')
          : L('Deux traces fraîches de pneus. Quelque chose racle le gravier derrière le rideau.', 'Fresh tyre tracks. Something scrapes the gravel behind the shutter.');
  }

  onKeyDown(code: string): void {
    if (code === 'Escape' && this.close && this.signal < 0 && this.view.isConnected) this.inspect(false);
  }

  private enterShop() {
    this.app.state = walkRound(this.app.state!);
    this.app.save();
    goLocation(this.app, 'garage', shutterMeeting(this.arrival));
  }

  private honk() {
    hush();
    const state = honkTwice(this.arrival);
    this.app.state = state;
    this.app.save();
    if (state.fate === 'horn') this.first = rememberEnding('town.horn');
    this.signal = 0;
    this.view.disabled = true;
    this.desk.replaceChildren(el('strong', { class: 'shutter-beats', text: L('Un coup…', 'One honk…') }));
    this.caption.hidden = true;
    audio.play('horn', .8);
  }

  private receipt() {
    this.signal = -1;
    const slip = el('div', { class: 'shutter-slip' }, [
      el('small', { text: L('Gérard · Dépannage', 'Gérard · Repairs') }),
      el('h2', { text: L('Double client', 'Customer copy') }),
      el('p', { text: 'Hugo · ' + clockLabel(this.arrival.hoursLeft) }),
      el('strong', { text: L('Batterie du Campeur', 'Camper’s battery') + ' × 1' }),
      el('em', { text: L('À crédit', 'On account') }),
    ]);
    // Laid over the shutter it was pushed under, which stays until it is covered.
    this.view.after(el('div', { class: 'shutter-receipt' }, [slip]));
    putAway(this.view);
    this.desk.replaceChildren(el('small', { text: L('Dans le coffre · +1 batterie', 'In the boot · +1 battery') }),
      el('h2', { text: S().enemy.mechanic }));
    this.speech('vo_road_invoice');
    const enter = el('button', { class: 'btn shutter-enter', text: L('Entrer dans l’atelier', 'Enter the workshop'), onClick: () => this.enterShop() });
    this.desk.append(enter);
    enter.focus({ preventScroll: true });
    audio.play('letter_fold', .65);
  }

  update(dt: number): void {
    if (this.signal < 0) return;
    const was = this.signal;
    this.signal += dt;
    const at = (t: number) => was < t && this.signal >= t;
    if (at(.23) || at(.74)) audio.fadeOut('horn', .05);
    if (at(.49)) {
      audio.play('horn', .8);
      this.desk.firstElementChild!.textContent = L('Deux coups.', 'Two honks.');
    }
    if (at(1)) {
      if (this.present) return this.receipt();
      this.root.remove();
      audio.play('broken');
    }
    if (at(1.45)) audio.play('horn', .72, .9);
    if (at(3.2)) goEnd(this.app, { firstTime: this.first });
  }

  exit(): void { hush(); }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.signal >= 1 && !this.present) drawWindscreen(ctx, calmMotion() ? 1 : Math.min(1, this.signal - 1));
  }
}
