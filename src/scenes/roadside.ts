import { wagonCondition } from '../core/wagon-condition';
import { shouldPlayCrossing } from '../core/crossing';
import { DAY_HOURS, LOCATIONS } from '../core/data/locations';
import { journey, roadMotion } from '../core/journey';
import { turnBack } from '../core/outbound';
import { clockLabel, routeBudget, travelTo } from '../core/game';
import { hearTip, passBy } from '../core/roadside';
import type { GameState, LocationId } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { hush, say, type VoiceId } from '../engine/voice';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { countryRoad } from '../render/country-road';
import { drawPlate, oneArmed } from './common';
import { confirmConvoy } from './day-choices';
import { goOutbound, goLocation, goMap } from './flow';
import './roadside.css';

/** A fork before travelTo commits a destination. Both branches share the same departure and RNG. */
export class RoadsideScene implements Scene {
  constructor(private readonly app: App, private departure: GameState, private readonly planned: LocationId, private readonly stop: 'mail' | 'camper', private windscreen?: HTMLCanvasElement, private readonly yardMinutes?: number) {}

  enter(): void {
    hush();
    audio.setAmbience('day');
    const speaker = this.stop;
    if (!this.windscreen) this.windscreen = this.parkedView();
    const reply = this.departure.outbound?.reply;
    if (reply) return this.routes(speaker, reply === 'window');
    const mail = speaker === 'mail';
    this.show(mail ? S().enemy.mail : L('Le Campeur', 'The Camper'),
      mail ? 'por_mail_alive' : 'por_rival_camper', null,
      mail ? L('Son vélo est dans le fossé. La roue tourne encore. Elle court sur le bas-côté, la sacoche ouverte.', 'Her bike lies in the ditch. The wheel is still spinning. She runs along the verge, her satchel open.')
        : L('Il brandit un papier plié en quatre. De l’autre main, il montre deux doigts.', 'He waves a folded sheet of paper. With his other hand he holds up two fingers.'),
      [this.button(L('S’arrêter', 'Pull over'), () => this.listen(speaker, false)),
       this.button(L('Ralentir et baisser la vitre', 'Slow down and wind down the window'), () => this.listen(speaker, true)),
       this.button(L('Continuer sans s’arrêter', 'Drive on'), () => {
         this.departure = passBy(this.departure, speaker);
         this.drive(this.planned);
       })]);
  }

  private listen(speaker: 'mail' | 'camper', windowOnly: boolean) {
    const pending = this.departure.outbound;
    if (!pending || pending.reply) return;
    this.app.state = { ...hearTip(this.departure, speaker),
      outbound: { ...pending, reply: windowOnly ? 'window' : 'stop' } };
    this.app.save();
    this.departure = this.app.state;
    this.routes(speaker, windowOnly);
  }

  private routes(speaker: 'mail' | 'camper', windowOnly: boolean) {
    const mail = speaker === 'mail';
    const suggested = mail ? 'grocery' : 'garage';
    const route = (id: LocationId, verb: string) => {
      const plan = routeBudget(this.departure, id, this.yardMinutes);
      const arrival = clockLabel(this.departure.hoursLeft - LOCATIONS[id].travelHours);
      const name = S().location[id].name;
      const button = this.button(verb + ' · ' + name + ' · ' + arrival, () => this.drive(id));
      button.dataset.destination = id;
      const target = this.yardMinutes;
      const count = fmt(L('{n} {n:fouille|fouilles}', '{n} {n:search|searches}'), { n: plan.searches });
      const tip = target === undefined || plan.late
        ? L('Retour au plus tôt ', 'Earliest return ') + clockLabel(plan.earliest)
        : count + L(' · retour visé ', ' · home by ') + clockLabel(target / 60);
      button.append(el('small', { class: 'road-return', text: tip }));
      if (plan.late && target !== undefined) {
        button.classList.add('road-late');
        button.append(el('small', { text: L('Objectif dépassé · ', 'Misses target · ') + clockLabel(target / 60) }));
      }
      if (shouldPlayCrossing(this.departure, id)) {
        button.append(el('small', { text: L('Traces de sabots sur la route', 'Hoofprints on the road') }));
      }
      return button;
    };
    this.show(mail ? S().enemy.mail : L('Le Campeur', 'The Camper'),
      mail ? 'por_mail_alive' : 'por_rival_camper', windowOnly ? null : mail ? 'vo_road_mail' : 'vo_road_camper',
      windowOnly ? mail
        ? L('« Hugo ! Ils se regroupent dans le bois derrière chez vous ! Le dessin du cuistot, au snack de l’épicerie ! »', '“Hugo! They’re gathering in the woods behind your house! The cook’s drawing, at the grocery snack counter!”')
        : L('« Ma batterie, chez Gérard ! Deux coups de klaxon derrière le garage ! Dites-lui qu’on est quittes ! »', '“My battery’s at Gérard’s! Honk twice behind the garage! Tell him we’re even!”')
      : mail ? L('Elle frappe deux coups sur ma vitre. À la lisière du bois, les têtes se tournent toutes ensemble.', 'She taps twice on my window. At the edge of the woods the heads all turn at once.')
        : this.departure.people.camper?.standing === 'grudge'
          ? L('Il me tend le papier à bout de bras. Dès que je touche à la portière, il recule.', 'He holds the paper out at arm’s length. As soon as I touch the door, he steps back.')
          : this.departure.people.camper?.standing === 'owes'
            ? L('Il me doit un service. Sur son plan, il a même dessiné les deux énormes godasses de Gérard sous le rideau.', 'He owes me a favour. On his map he’s even drawn Gérard’s two enormous boots under the shutter.')
            : L('Au dos d’une facture, il dessine le rideau de fer. En dessous, deux chaussures.', 'He draws the steel shutter on the back of an invoice. Under it, a pair of boots.'),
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
    const card = el('section', { class: this.windscreen ? 'road-talk at-stop' : 'road-talk' }, [
      el('div', { class: 'road-speaker' }, [
        url ? image : null,
        el('h2', { text: name }), el('p', { text: detail }),
      ]),
      el('div', { class: 'road-reply' }, [
        voice && el('blockquote', { text: S().voice[voice] }),
        el('div', { class: 'road-choices' }, actions),
      ]),
    ]);
    card.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.repeat && (event.key === 'Enter' || event.code === 'Space')) event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const at = actions.findIndex(button => button === document.activeElement);
      actions[(at + step + actions.length) % actions.length]?.focus();
    });
    this.app.ui.replaceChildren(card);
    actions[0]?.focus({ preventScroll: true });
    if (voice) void audio.prepareSample(voice).then(() => {
      if (card.isConnected && !this.app.ui.inert) say(voice, { subtitle: false, interrupt: true });
    });
  }

  private drive(id: LocationId, confirmed = false): void {
    hush();
    const state = this.departure;
    if (state.outbound && shouldPlayCrossing(state, id)) {
      const { selected, searches } = state.outbound;
      this.app.state = { ...state, outbound: { selected, searches, destination: id, stop: 'herd' } };
      this.app.save();
      goOutbound(this.app);
      return;
    }
    if (!confirmed && !confirmConvoy(state, routeBudget(state,id).earliest, () => this.drive(id, true))) return;
    const trip = travelTo(state, id, this.yardMinutes);
    if (!trip.ok) {
      const back = turnBack(state);
      this.app.state = back.state;
      this.app.save();
      return goMap(this.app, back.draft);
    }
    const { state: arrived, meeting } = trip.value;
    const outing = arrived.outing && { ...arrived.outing, quiet: false };
    this.app.state = { ...arrived, outing };
    this.app.save();
    goLocation(this.app, id, meeting);
  }

  update(): void {}

  exit(): void { hush(); }

  /** Rebuild the illustrated stop after reload without replaying boarding or the radio. */
  private parkedView(): HTMLCanvasElement | undefined {
    const state = this.departure;
    const frame = document.createElement('canvas');
    frame.width = STAGE_W;
    frame.height = STAGE_H;
    const ctx = frame.getContext('2d')!;
    const parked = state.outbound?.parked;
    const time = parked?.seconds ?? (calmMotion() ? 0 : journey(state, true, this.stop).seconds);
    const metres = parked?.metres ?? roadMotion(time, true).remaining;
    const dusk = 1 - state.hoursLeft / DAY_HOURS;
    if (!countryRoad(ctx, state.seed + state.day * 17, metres, 0, 0, true, this.stop, time, dusk,
      oneArmed(state), { ...wagonCondition(state), load: 0 })) return;
    applyDayGrade(ctx, { x: 0, y: 0, w: STAGE_W, h: STAGE_H }, dusk);
    return frame;
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.windscreen) {
      ctx.drawImage(this.windscreen, 0, 0);
      return;
    }
    drawPlate(ctx, 'plate_drive_road', { oneArmed: oneArmed(this.departure), focusY: .64 });
    if (this.departure.day !== 4) return;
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
