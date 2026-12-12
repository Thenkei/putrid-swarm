import { albumPrints } from '../core/band';
import type { GameState } from '../core/types';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { hush, say } from '../engine/voice';
import { bandButton, print } from './band-memories';

export class BandCredits implements Scene {
  private readonly photos: number[];
  private readonly page = el('div', { class: 'band-page' });
  private index = 0;
  private elapsed = 0;
  private paused = false;
  private left = false;

  constructor(private readonly app: App, state: GameState, private readonly done: () => void) {
    this.photos = albumPrints(state);
  }

  enter() {
    hush();
    audio.setAmbience('none');
    audio.setMusic('credits');
    void audio.prepareSample('vo_band_again');
    const pause = bandButton('Pause', () => {
      this.paused = !this.paused;
      pause.textContent = this.paused ? L('Reprendre', 'Resume') : 'Pause';
    });
    this.app.ui.append(el('div', { class: 'band-roll' }, [this.page,
      el('nav', {}, [
        bandButton(L('‹ Avant', '‹ Back'), () => this.show(this.index - 1)),
        pause,
        bandButton(L('Après ›', 'Next ›'), () => this.show(this.index + 1)),
        bandButton(L('Passer', 'Skip'), () => this.leave()),
      ]),
    ]));
    this.show(0);
  }

  private show(index: number) {
    if (this.left || index < 0) return;
    if (index >= this.photos.length) return this.leave();
    this.index = index;
    this.elapsed = 0;
    hush();
    const id = this.photos[index]!;
    const captions = [
      L('Les deux qui restent', 'The two who stayed'),
      L('Chez Gérard, le jour de l’ouverture', 'Gérard’s opening day'),
      L('Avant qu’on lui donne la mobylette', 'Before they gave her the moped'),
      L('Les premiers debout', 'First ones up'),
      L('Prix du plus beau jardin, trois ans de suite', 'Best garden, three years running'),
      L('Il a fini par la remettre à l’eau.', 'He did let it go in the end.'),
      L('Inauguration de la salle des fêtes', 'Opening day at the village hall'),
      L('Saint-Jean 2009 · Une seule plainte', 'Midsummer 2009 · Only one complaint'),
      L('Putrid Swarm · Tous les quatre', 'Putrid Swarm · All four of us'),
    ];
    const { roll, thanks, disclaimer } = S().credits;
    const final = id === 8;
    const split = Math.ceil(this.photos.length / 2);
    const roles = index < split ? roll.slice(0, 2) : roll.slice(2);
    this.page.replaceChildren(print(id, captions[id]!), el('article', {}, [
      ...roles.map(entry => el('section', {}, [el('small', { text: entry.role }), ...entry.names.map(text => el('b', { text }))])),
      el('p', { text: final ? thanks : disclaimer }),
      final ? el('blockquote', { text: S().voice.vo_band_again }) : null,
    ]));
    if (final) say('vo_band_again', { interrupt: true, subtitle: false });
  }

  private leave() {
    if (this.left) return;
    this.left = true;
    this.done();
  }

  onKeyDown(code: string, event: KeyboardEvent) {
    if (event.repeat) return;
    if (code === 'Escape') this.leave();
    if (code === 'ArrowLeft') this.show(this.index - 1);
    if (code === 'ArrowRight') this.show(this.index + 1);
  }

  update(dt: number) {
    if (this.paused || this.left) return;
    this.elapsed += dt;
    if (this.elapsed >= 5.5) this.show(this.index + 1);
  }

  exit() {
    hush();
    audio.setMusic('none');
  }

  render(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#100a08';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
}
