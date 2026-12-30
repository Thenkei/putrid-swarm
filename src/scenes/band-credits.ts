import { albumPrints } from '../core/band';
import { epicFlag } from '../core/epics';
import { DANCE } from '../core/last-dance';
import type { GameState } from '../core/types';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { calmMotion } from '../engine/motion';
import { hush } from '../engine/voice';
import { closeSoftly } from '../engine/shade';
import { bandButton, print, printImage, speakIn } from './band-memories';
import { CreditsScene } from './credits';

const photosLabel = () => L('Photos du groupe', 'Band photos');

export function bandPhotosButton(app: App, state: GameState) {
  const button = bandButton(photosLabel(), () => openAlbum(app, state));
  button.classList.add('band-revisit');
  return button;
}

// Only the first showing runs on a clock. Revisiting from the score keeps the
// recap underneath, including its record, focus and scroll position.
function openAlbum(app: App, state: GameState, credits?: () => void) {
  const photos = albumPrints(state);
  void audio.prepareSample('vo_band_again');
  const captions = [
    L('Les deux qui restent', 'The two who stayed'),
    L('Chez Gérard, le jour de l’ouverture', 'Gérard’s opening day'),
    state.flags[DANCE.answered] ? L('Elle m’a appris deux pas au guichet.', 'She taught me two steps at the counter.') : L('Avant qu’on lui donne la mobylette', 'Before they gave her the moped'),
    epicFlag(state, 'fourthKnock') ? L('Il nous laissait répéter derrière le fournil.', 'He let us rehearse behind the bakery.') : L('Les premiers debout', 'First ones up'),
    state.flags[DANCE.posted] ? L('Pied gauche d’abord.', 'Left foot first.') : L('Prix du plus beau jardin, trois ans de suite', 'Best garden, three years running'),
    L('Il a fini par la remettre à l’eau.', 'He did let it go in the end.'),
    L('Inauguration de la salle des fêtes', 'Opening day at the village hall'),
    state.flags[DANCE.read] ? L('2009 · On aurait dû en jouer une de plus.', '2009 · We should have played one more.') : L('Saint-Jean 2009 · Une seule plainte', 'Midsummer 2009 · Only one complaint'),
    L('Putrid Swarm · Tous les quatre', 'Putrid Swarm · All four of us'),
  ];
  const dialog = el('dialog', { class: 'band-roll' });
  dialog.setAttribute('aria-label', photosLabel());
  const page = el('div', { class: 'band-page' });
  page.setAttribute('aria-live', 'polite');
  const count = el('span', { class: 'band-position' });
  const exit = bandButton(credits ? S().credits.menu : L('‹ Bilan', '‹ Recap'), () => closeSoftly(dialog));
  const previous = bandButton('‹', () => select(index - 1));
  const next = bandButton('›', () => select(index + 1));
  previous.setAttribute('aria-label', L('Photo précédente', 'Previous photo'));
  next.setAttribute('aria-label', L('Photo suivante', 'Next photo'));
  const play = bandButton('Pause', () => pause(!paused));
  const progress = el('i');
  const strip = el('div', { class: 'band-strip' }, photos.map((id, i) => {
    const button = el('button', { onClick: () => select(i) }, [printImage(id)]);
    button.setAttribute('aria-label', (i + 1) + ' · ' + captions[id]);
    return button;
  }));
  const title = el('h2', { text: photosLabel() });
  title.tabIndex = -1;
  title.autofocus = true;
  dialog.append(el('header', {}, [title, exit]), page, strip,
    el('nav', {}, [previous, count, credits && play, next]));
  if (credits) dialog.append(el('div', { class: 'band-time' }, [progress]));

  let index = 0;
  let elapsed = 0;
  let paused = !credits;
  function pause(value = true) {
    paused = value;
    play.textContent = paused ? L('Reprendre', 'Resume') : 'Pause';
  }

  function show(i: number) {
    index = i;
    elapsed = 0;
    progress.style.transform = 'scaleX(0)';
    previous.disabled = i === 0;
    next.disabled = i === photos.length - 1;
    count.textContent = (i + 1) + ' / ' + photos.length;
    const id = photos[i]!;
    hush();
    // Each print is laid on the ones before it, taken away once they are covered.
    const covered = [...page.querySelectorAll('.band-print')];
    const clear = () => covered.forEach(node => node.remove());
    const photo = print(id, captions[id]!);
    page.querySelector('blockquote')?.remove();
    page.append(photo);
    if (calmMotion()) clear();
    else photo.addEventListener('animationend', clear, { once: true });
    if (id === 8) {
      const words = el('blockquote', { text: S().voice.vo_band_again });
      page.append(words);
      speakIn(words, 'vo_band_again');
    }
    const current = strip.children[i] as HTMLElement;
    strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
    current.setAttribute('aria-current', 'true');
    strip.scrollLeft = current.offsetLeft + (current.offsetWidth - strip.clientWidth) / 2;
  }

  function select(i: number) {
    pause();
    if (i !== index && i >= 0 && i < photos.length) show(i);
  }

  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'ArrowLeft') select(index - 1);
    else if (event.code === 'ArrowRight') select(index + 1);
    else if (event.code === 'Home') select(0);
    else if (event.code === 'End') select(photos.length - 1);
    else if (event.code === 'Space' && credits && !(event.target instanceof HTMLButtonElement)) {
      if (!event.repeat) pause(!paused);
    } else return;
    event.preventDefault();
  });
  let startX = 0;
  page.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    pause();
    startX = e.clientX;
    page.setPointerCapture(e.pointerId);
  };
  page.onpointerup = e => {
    if (!page.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) >= 36) select(index - Math.sign(dx));
  };
  strip.onpointerdown = () => pause();
  strip.addEventListener('focusin', () => pause());
  dialog.onclose = () => {
    dialog.remove();
    hush();
    credits?.();
  };
  app.ui.append(dialog);
  dialog.showModal();
  show(0);
  return {
    pause,
    update(dt: number) {
      // Once it is on its way out it is left alone: a window asked twice to close does so there and then.
      if (paused || !dialog.open || dialog.inert) return;
      elapsed += dt;
      const duration = next.disabled ? 5.5 : 3.2;
      if (elapsed < duration) progress.style.transform = 'scaleX(' + elapsed / duration + ')';
      else if (next.disabled) closeSoftly(dialog);
      else show(index + 1);
    },
  };
}

export class BandCredits implements Scene {
  private album!: ReturnType<typeof openAlbum>;

  constructor(private readonly app: App, private readonly state: GameState, private readonly done: () => void) {}

  enter() {
    // Save the full credits theme for the creators' story, timed to its last chord.
    audio.setAmbience('day');
    audio.setMusic('won');
    this.album = openAlbum(this.app, this.state, () => this.app.go(() => new CreditsScene(this.app, this.done)));
  }

  onBlur() {
    this.album.pause();
  }

  update(dt: number) {
    this.album.update(dt);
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
