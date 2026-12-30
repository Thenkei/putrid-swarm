import { wagonCondition } from '../core/wagon-condition';
import { shouldPlayCrossing } from '../core/crossing';
import { DAY_HOURS, LOCATIONS } from '../core/data/locations';
import { journey, roadMotion, type ParkedView } from '../core/journey';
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
import { wagonTurn } from '../render/car-departure';
import { countryRoad } from '../render/country-road';
import { TO_WINDOW } from '../render/roadside-people';
import { drawPlate, oneArmed } from './common';
import { confirmConvoy } from './day-choices';
import { goOutbound, goLocation, goMap } from './flow';
import { toldSheet, turnSheet } from './sheet-turn';
import './roadside.css';

const linesOf = (card: HTMLElement): Iterable<Element> => card.querySelectorAll('h2, p, blockquote, .road-choices > *');

/** A fork before travelTo commits a destination. Both branches share the same departure and RNG. */
export class RoadsideScene implements Scene {
  /** Seconds this scene has been up: whoever waits on the verge, the trees and the fallen wheel go on living. */
  private clock = 0;
  /** When, on that clock, Hugo stopped for the letter carrier and she set off for his window. */
  private calledAt?: number;
  /** When, on that clock, whoever waits there was answered. */
  private heardAt?: number;
  /** What is about to be said, once whoever says it is there. */
  private speech: { readonly from: number; readonly start: () => void } | undefined;
  /** Where the drive left the wagon, or the end of the same drive when an older save does not say. */
  private readonly place: ParkedView;
  private readonly onRoad: boolean;

  constructor(private readonly app: App, private departure: GameState, private readonly planned: LocationId, private readonly stop: 'mail' | 'camper', private readonly yardMinutes?: number) {
    const parked = departure.outbound?.parked;
    const seconds = parked?.seconds ?? (calmMotion() ? 0 : journey(departure, true, stop).seconds);
    this.place = { seconds, metres: parked?.metres ?? roadMotion(seconds, true).remaining };
    this.onRoad = wagonTurn(oneArmed(departure)) !== null;
  }

  enter(): void {
    hush();
    audio.setAmbience('day');
    const speaker = this.stop;
    const reply = this.departure.outbound?.reply;
    if (reply) {
      this.heardAt = -Infinity;
      // A save taken while she talks finds her at the window already.
      if (speaker === 'mail' && reply === 'stop') this.calledAt = -Infinity;
      return this.routes(speaker, reply === 'window');
    }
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
    this.heardAt = this.clock;
    if (speaker === 'mail' && !windowOnly) {
      this.calledAt = this.clock;
      void audio.prepareSample('window_knock');
    }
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
        ? L('« Hugo\u00a0! Ils se regroupent dans le bois derrière chez vous\u00a0! Le dessin du cuistot, au snack de l’épicerie\u00a0! »', '“Hugo! They’re gathering in the woods behind your house! The cook’s drawing, at the grocery snack counter!”')
        : L('« Ma batterie, chez Gérard\u00a0! Deux coups de klaxon derrière le garage\u00a0! Dites-lui qu’on est quittes\u00a0! »', '“My battery’s at Gérard’s! Honk twice behind the garage! Tell him we’re even!”')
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
    const card = el('section', { class: this.onRoad ? 'road-talk at-stop' : 'road-talk' }, [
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
    const before = this.app.ui.querySelector<HTMLElement>(':scope > .road-talk');
    const told = before && toldSheet(before, linesOf);
    this.app.ui.replaceChildren(card);
    if (told) {
      card.dataset['told'] = '';
      turnSheet(told, card, linesOf);
    }
    actions[0]?.focus({ preventScroll: true });
    this.speech = undefined;
    if (!voice) return;
    const ready = audio.prepareSample(voice);
    // She speaks once she has knocked.
    const wait = this.calledAt === this.clock ? TO_WINDOW.knocks[1] + .35 : 0;
    this.speech = { from: this.clock + wait, start: () => void ready.then(() => {
      if (card.isConnected && !this.app.ui.inert) say(voice, { subtitle: false, interrupt: true });
    }) };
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

  update(dt: number): void {
    const before = this.clock;
    this.clock += dt;
    if (this.calledAt !== undefined) {
      const first = TO_WINDOW.knocks[0] - .02;
      if (before < this.calledAt + first && this.clock >= this.calledAt + first) audio.play('window_knock');
    }
    if (this.speech && this.clock >= this.speech.from) {
      const { start } = this.speech;
      this.speech = undefined;
      start();
    }
  }

  exit(): void { hush(); }

  /** The road where the drive left it, or where the save says it did, with whoever waits there. */
  private paintStop(ctx: CanvasRenderingContext2D): boolean {
    const state = this.departure;
    const still = calmMotion();
    const time = still ? 0 : this.place.seconds + this.clock;
    const dusk = 1 - state.hoursLeft / DAY_HOURS;
    const since = (at: number | undefined) => at === undefined ? undefined : still ? Infinity : this.clock - at;
    if (!countryRoad(ctx, state.seed + state.day * 17, this.place.metres, 0, 0, true, this.stop, time, dusk,
      oneArmed(state), { ...wagonCondition(state), load: 0 }, { left: 0, called: since(this.calledAt), heard: since(this.heardAt) })) return false;
    applyDayGrade(ctx, { x: 0, y: 0, w: STAGE_W, h: STAGE_H }, dusk);
    return true;
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.onRoad && this.paintStop(ctx)) return;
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
