import { shouldPlayCrossing } from '../core/crossing';
import { LOCATIONS } from '../core/data/locations';
import { driveThroughYard } from '../core/driveway';
import { clockLabel, travelTo, type TravelOutcome } from '../core/game';
import { mechanicAtBench } from '../core/mechanic-hours';
import { hearTip, passBy, honkTwice, type RoadStop } from '../core/roadside';
import type { GameState, LocationId } from '../core/types';
import type { App, Scene } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { rememberEnding } from '../engine/progress';
import { hush, say, type VoiceId } from '../engine/voice';
import { calmMotion } from '../render/lighting';
import { drawWindscreen } from '../render/windscreen';
import { drawPlate, oneArmed } from './common';
import { goCrossing, goEnd, goLocation, goMap } from './flow';
import './roadside.css';

/** A fork before travelTo commits a destination. Both branches share the same departure and RNG. */
export class RoadsideScene implements Scene {
  private atGarage = false;
  private signal = -1;
  private first = false;
  private delivery: TravelOutcome | null = null;

  constructor(private readonly app: App, private departure: GameState, private readonly planned: LocationId, private readonly stop: RoadStop, private readonly windscreen?: HTMLCanvasElement, private readonly yardMinutes?: number) {}

  enter(): void {
    hush();
    audio.setAmbience('day');
    if (this.stop !== 'mail') {
      for (const id of ['horn', 'broken', 'vo_road_invoice', 'vo_road_absent']) void audio.prepareSample(id);
    }
    if (this.stop === 'shutter') return this.drive('garage');
    const speaker = this.stop;
    const mail = speaker === 'mail';
    this.show(mail ? S().enemy.mail : L('Le Campeur', 'The Camper'),
      mail ? 'por_mail_alive' : 'por_rival_camper', null,
      mail ? L('Elle court sur le bas-côté, le sac ouvert. Une enveloppe s’envole.', 'She runs along the verge, her bag open. A letter blows away.')
        : L('Il brandit un papier plié en quatre. Il a reconnu le break.', 'He waves a folded sheet of paper. He recognised the wagon.'),
      [this.button(L('S’arrêter', 'Pull over'), () => this.listen(speaker, false)),
       this.button(L('Ralentir et baisser la vitre', 'Slow down and wind down the window'), () => this.listen(speaker, true)),
       this.button(L('Continuer sans s’arrêter', 'Drive on'), () => {
         this.departure = passBy(this.departure, speaker);
         this.drive(this.planned);
       })]);
  }

  private listen(speaker: 'mail' | 'camper', windowOnly: boolean) {
    const mail = speaker === 'mail';
    this.departure = hearTip(this.departure, speaker);
    const suggested = mail ? 'grocery' : 'garage';
    const route = (id: LocationId, verb: string) => this.button(
      verb + ' · ' + S().location[id].name + ' · ' + clockLabel(this.departure.hoursLeft - LOCATIONS[id].travelHours),
      () => this.drive(id),
    );
    this.show(mail ? S().enemy.mail : L('Le Campeur', 'The Camper'),
      mail ? 'por_mail_alive' : 'por_rival_camper', windowOnly ? null : mail ? 'vo_road_mail' : 'vo_road_camper',
      windowOnly ? mail
        ? L('« Hugo ! Le bois derrière chez vous… Le dessin du cuistot ! À l’épicerie ! »', '“Hugo! The woods behind your place… The cook’s drawing! At the grocer’s!”')
        : L('« Une batterie chez Gérard ! Deux coups de klaxon derrière le garage ! »', '“A battery at Gérard’s! Honk twice behind the garage!”')
      : mail ? L('Elle a laissé son vélo dans le fossé. La roue tourne encore.', 'Her bike lies in the ditch. The wheel is still spinning.')
        : this.departure.people.camper?.standing === 'grudge'
          ? L('Il a reconnu le break de loin. La dernière fois, il m’avait promis de me le faire payer.', 'He spotted the wagon a mile off. Last time he promised I’d pay for it.')
          : this.departure.people.camper?.standing === 'owes'
            ? L('Il me devait un service. Il a même dessiné le chemin au dos de la facture.', 'He owed me a favour. He’s even sketched the way on the back of the invoice.')
            : L('Au dos d’une facture, il dessine le chemin jusqu’au rideau de fer.', 'He sketches the way to the shutter on the back of an invoice.'),
      [route(this.planned, L('Continuer', 'Keep going')), ...(this.planned === suggested ? [] : [route(suggested, L('Bifurquer', 'Turn off'))])]);
  }

  private button(text: string, onClick: () => void): HTMLButtonElement {
    return el('button', { class: 'btn', text, onClick });
  }

  private show(name: string, portrait: string | null, voice: VoiceId | null, detail: string, actions: HTMLElement[]): void {
    const url = portrait && assetUrl(portrait);
    const image = el('img');
    image.alt = '';
    if (url) image.src = url;
    const card = el('section', { class: this.windscreen && !this.atGarage ? 'road-talk at-stop' : 'road-talk' }, [
      el('div', { class: 'road-speaker' }, [
        url ? image : null,
        el('h2', { text: name }), el('p', { text: detail }),
      ]),
      el('div', { class: 'road-reply' }, [
        voice && el('blockquote', { text: S().voice[voice] }),
        el('div', { class: 'road-choices' }, actions),
      ]),
    ]);
    this.app.ui.replaceChildren(card);
    actions[0]?.focus({ preventScroll: true });
    if (voice) void audio.prepareSample(voice).then(() => {
      if (card.isConnected && !this.app.ui.inert) say(voice, { subtitle: false, interrupt: true });
    });
  }

  private drive(id: LocationId): void {
    hush();
    const state = this.departure;
    if (shouldPlayCrossing(state, id)) {
      this.app.state = { ...state, yard: driveThroughYard(state.yard) };
      this.app.save();
      goCrossing(this.app, id, this.yardMinutes);
      return;
    }
    const trip = travelTo(state, id, this.yardMinutes);
    if (!trip.ok) return goMap(this.app);
    const { state: arrived, meeting } = trip.value;
    const outing = arrived.outing && { ...arrived.outing, quiet: false };
    const arrival = { state: { ...arrived, outing }, meeting };
    if (id !== 'garage' || this.stop === 'mail' || state.flags['fm:passed:camper']) return this.enterShop(id, arrival);
    this.atGarage = true;
    const home = mechanicAtBench(arrival.state);
    audio.play(home ? 'tin' : 'groan', .46);
    this.show(L('Derrière le garage', 'Behind the garage') + ' · ' + clockLabel(arrival.state.hoursLeft),
      null, home ? null : 'vo_road_absent',
      home ? L('La dépanneuse est là. Gérard tousse derrière le rideau. « Une seconde, je finis ma colonne ! »', 'The tow truck is here. Gérard coughs behind the shutter. “One second, just adding this up!”')
        : L('Deux traces fraîches de pneus. Sous le rideau, des doigts gris raclent le gravier. Puis d’autres.', 'Fresh tyre tracks. Grey fingers scrape the gravel under the shutter. Then more fingers.'),
      [this.button(L('Rejoindre l’atelier à pied', 'Walk round to the workshop'), () => this.enterShop(id, arrival)),
       this.button(L('Klaxonner deux fois', 'Honk twice'), () => this.honk(arrival))]);
  }

  private enterShop(id: LocationId, arrival: TravelOutcome): void {
    this.app.state = arrival.state;
    this.app.save();
    goLocation(this.app, id, arrival.meeting);
  }

  private honk(arrival: TravelOutcome): void {
    hush();
    this.app.ui.replaceChildren();
    const state = honkTwice(arrival.state);
    this.app.state = state;
    this.app.save();
    if (state.fate === 'horn') this.first = rememberEnding('town.horn');
    else this.delivery = { ...arrival, state };
    this.signal = 0;
    audio.play('horn', .8);
  }

  update(dt: number): void {
    if (this.signal < 0) return;
    const was = this.signal;
    this.signal += dt;
    const at = (t: number) => was < t && this.signal >= t;
    if (at(.23) || at(.74)) audio.fadeOut('horn', .05);
    if (at(.49)) audio.play('horn', .8);
    const trip = this.delivery;
    if (trip && at(1)) {
      this.signal = -1;
      this.show(S().enemy.mechanic, 'por_mechanic_alive', 'vo_road_invoice',
        L('Il cale la batterie dans le coffre et me tend le double rose.', 'He wedges the battery into the boot and hands me the pink copy.'),
        [this.button(L('Entrer dans l’atelier', 'Enter the workshop'), () => this.enterShop('garage', trip))]);
      return;
    }
    if (at(1)) audio.play('broken');
    if (at(1.45)) audio.play('horn', .72, .9);
    if (at(3.2)) goEnd(this.app, { firstTime: this.first });
  }

  exit(): void { hush(); }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.signal >= 1 && !this.delivery) return drawWindscreen(ctx, calmMotion() ? 1 : Math.min(1, this.signal - 1));
    if (!this.atGarage && this.windscreen) {
      ctx.drawImage(this.windscreen, 0, 0);
      return;
    }
    drawPlate(ctx, this.atGarage ? 'plate_town' : 'plate_drive_road', { oneArmed: oneArmed(this.departure), focusY: .64 });
    if (this.atGarage || this.departure.day !== 4) return;
    // The line disappears behind the hedges on either side of the road.
    const t = calmMotion() ? 0 : performance.now() / 1000;
    ctx.save();
    for (let i = 0; i < 54; i++) {
      const along = (i * 13 + Math.sin(i * 3.7) * 9 + t * 5 + 702) % 702;
      const x = 736 + along * .72;
      const y = 130 + along * .097 + 12 * Math.sin(i * 15);
      const h = 9 + i % 4;
      ctx.fillStyle = i % 6 === 0 ? '#713d28' : '#39291ee6';
      ctx.fillRect(x, y - h, 3, 3);
      ctx.fillRect(x - 1, y - h + 3, 5, h - 6);
      ctx.fillRect(x - 1 + Math.sin(t * 3 + i), y - 4, 2, 4);
      ctx.fillRect(x + 2 - Math.sin(t * 3 + i), y - 4, 2, 4);
    }
    ctx.restore();
  }
}
