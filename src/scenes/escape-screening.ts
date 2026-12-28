import type { WagonCondition } from '../core/wagon-condition';
import { BUS_RIDERS, type Route } from '../core/escape';
import { audio, type Sfx } from '../engine/audio';
import { watched, markWatched } from '../engine/replays';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { paintFilm, seconds, type Shot } from '../render/escape-film';
import { calmMotion } from '../render/lighting';
import duo from '../assets/band-duo.mp3';
import solo from '../assets/band-solo.mp3';
import drums from '../assets/band-kit.mp3';
import bass from '../assets/band-bass.mp3';
import guitar from '../assets/band-guitar.mp3';

type Cue = [number, Sfx, number?];
const cues: Record<Shot, Cue[]> = {
  farewell: [[.45,'stick_tap'],[.93,'stick_tap'],[1.41,'stick_tap'],[3.5,'rummage']],
  forest: [[.35,'step_grass'],[.74,'step_grass',.35],[1.04,'step_grass',.45]],
  cold: [[.26,'marcel_cough'],[1.5,'heartbeat'],[2.6,'scuffle'],[3.24,'snarl'],[3.86,'broken'],[4.4,'washer']],
  bus: [[.4,'shed_door'],[1.6,'step_gravel'],[7,'car_door']],
  detour: [[.25,'car_latch'],[1.35,'engine_stop'],[3.65,'hedge_twig']],
  survivors: [[.22,'dawn'],[1.6,'radio_squelch',.2]],
  ridge: [[.12,'radio_ptt'],[.65,'stick_tap'],[1.12,'stick_tap'],[1.59,'stick_tap']],
  sunday: [[.05,'radio_ptt'],[.45,'stick_tap'],[.82,'engine_depart'],[3.55,'stick_tap'],[4.02,'stick_tap'],[4.49,'stick_tap'],[4.96,'stick_tap']],
};

function caption(shot: Shot, drummer: boolean) {
  switch (shot) {
    case 'farewell': return drummer ? L('Toc. Toc. Toc.', 'Tap. Tap. Tap.') : L('La fenêtre est noire.', 'The window is dark.');
    case 'cold': return L('Samedi, à la nuit tombée · Marcel ?','Saturday at nightfall · Marcel?');
    case 'detour': return L('Je devais la redresser dimanche.', 'I was going to straighten it on Sunday.');
    case 'bus': return L('Prochain arrêt… le cimetière.', 'Next stop… the cemetery.');
    case 'survivors': return L('Dimanche · De l’autre côté du col', 'Sunday · Beyond the ridge');
    case 'sunday': return L('Un coup en réponse. Puis le décompte.', 'One tap in reply. Then the count-in.');
    case 'ridge': return L('Dimanche · Sur la CB, trois coups de baguette.', 'Sunday · Three taps of a drumstick on the CB.');
    case 'forest': return '';
  }
}

// The decision is saved before the film starts. Skip, replay and reduced motion never commit a move.
export class Screening {
  private age = 0;
  private running = false;
  private readonly strip = el('div', { class: 'escape-strip' });
  private readonly skip = el('button', { class: 'escape-skip', text: L('Passer', 'Skip'), onClick: () => this.finish() });
  private music: ReturnType<typeof audio.carSong>;
  private rehearsal: ReturnType<typeof audio.rehearsal> | undefined;

  constructor(private readonly shot: Shot, private readonly route: Route,
    private readonly panel: HTMLElement, private readonly heading: HTMLElement, private readonly wagon?: WagonCondition) {
    if (shot === 'forest') return;
    this.strip.append(el('span', { text: caption(shot, !!route.week?.drummer) }), this.skip);
    panel.after(this.strip);
    if (!calmMotion()) {
      panel.append(el('button', { class: 'escape-back escape-replay', text: L('Revoir la scène', 'Replay scene'), onClick: () => this.play() }));
      if (watched('skip') && watched(this.film)) this.finish();
      else this.play();
    } else this.finish();
  }

  private get film() {
    return this.shot + (this.shot === 'farewell' && this.route.week?.drummer ? '.knocks' : '');
  }

  private play() {
    this.stop();
    this.age = 0;
    this.running = true;
    this.panel.hidden = true;
    this.strip.hidden = false;
    this.skip.focus({ preventScroll: true });
    if (this.shot === 'survivors') {
      this.music = audio.carSong(this.route.week?.drummer ? duo : solo);
      this.music?.level(.32);
    }
  }

  private finish() {
    this.running = false;
    this.age = seconds[this.shot];
    this.strip.hidden = true;
    this.panel.hidden = false;
    this.heading.focus({ preventScroll: true });
    if (this.shot === 'ridge' && !this.rehearsal) this.startBand(false);
    if (this.shot === 'sunday' && !this.rehearsal) this.startBand(true);
  }

  private startBand(join: boolean) {
    this.rehearsal = audio.rehearsal([drums,bass,guitar]);
    this.rehearsal.mix([1,1,join ? 1.5 : 0]);
  }

  tick(dt: number) {
    if (!this.running && this.shot !== 'forest') return;
    if (calmMotion()) {
      if (this.running) this.finish();
      return;
    }
    const before = this.age;
    this.age += dt;
    const crossed = (at: number) => before < at && this.age >= at;
    const { week } = this.route;
    if (this.shot === 'forest' && !week?.wolves) return;
    for (const [at, sound, volume] of cues[this.shot]) {
      if (this.shot === 'farewell' && sound === 'stick_tap' && !week?.drummer) continue;
      if (crossed(at)) audio.play(sound, volume ?? .62);
    }
    if (this.shot === 'bus') BUS_RIDERS.forEach((who,i) => {
      if ((!week || week.bus.includes(who)) && crossed(2.94 + i * 1.72)) audio.play('radio_knob', .62);
    });
    if (this.shot === 'ridge' && crossed(2)) this.startBand(false);
    if (this.shot === 'sunday' && crossed(5.43)) this.startBand(true);
    if (this.running && this.age >= seconds[this.shot]) { markWatched(this.film); this.finish(); }
  }

  draw(ctx: CanvasRenderingContext2D) {
    const still = this.shot === 'forest' ? 4 : this.shot === 'cold' ? 3.52 : seconds[this.shot];
    paintFilm(ctx,this.shot,calmMotion() ? still : this.age,this.route.week,this.wagon);
  }

  stop() {
    this.music?.stop();
    this.music = undefined;
    this.rehearsal?.stop();
    this.rehearsal = undefined;
  }
}
