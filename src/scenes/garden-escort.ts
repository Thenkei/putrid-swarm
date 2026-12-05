import { GardenEscort, GARDENS, GATEPOST, roundAt } from '../core/garden-escort';
import { el } from '../engine/dom';
import { audio } from '../engine/audio';
import { drawGarden } from '../render/garden-feed';
import { line as L } from '../engine/i18n';

const gardenNames = () => [
  L('La haie du facteur', 'The postman’s hedge'),
  L('Le fil à linge', 'The washing line'),
  L('La serre du voisin', 'The neighbour’s greenhouse'),
];

/** One footfall of his run, in metres, as the feed draws it. */
const STRIDE = .74;
/** After the second time he is heard, the camera stays on the garden this long before the window that stays dark. */
const AFTERMATH_SECONDS = 1.6;

/** What the line under the feed says of the instant, most pressing first. */
function situationOf(game: GardenEscort) {
  if (game.mode === 'gate') return game.garden === GARDENS.length - 1 ? L('À sa porte', 'At his door') : L('Au portillon', 'At the wicket');
  if (game.mode === 'bolt' || game.outcome === 'fled') return L('Il se replie', 'He falls back');
  if (game.heard) return L('Ils écoutent le sentier', 'They are listening to the path');
  if (game.found) return L('Ils sont sur lui', 'They are on him');
  if (game.backing) return L('Il recule', 'He backs away');
  if (game.closingIn) return L('Ils se rapprochent', 'They are closing in');
  if (game.hidden) return game.pinned ? L('À couvert, ils sont près', 'In cover, they are near') : L('À couvert', 'In cover');
  // In the open with one of them too near to set off: the line never calls that a clear path.
  if (game.pinned) return L('Il retient son souffle', 'He holds his breath');
  return L('Passage libre', 'Path clear');
}

/** The caller owns the simulation clock, so pausing or leaving night also stops the patrol. */
export function escortFeed(field: HTMLElement, note: HTMLElement, signal: HTMLButtonElement, lamp: boolean, seed: number, shelter: (id: 'hedge' | 'laundry' | 'greenhouse') => void, finish: (home: boolean, canvas: HTMLCanvasElement) => void) {
  const game = new GardenEscort(lamp, seed);
  const names = gardenNames();
  const canvas = el('canvas', { class: 'garden-feed' });
  canvas.width = 900;
  canvas.height = 390;
  canvas.setAttribute('aria-hidden', 'true');
  const voice = el('span', { class: 'epic-live' });
  voice.setAttribute('role', 'status');
  field.replaceChildren(canvas, voice);
  let lastShelter = -1;
  let last = '';
  let feedback = L('Au portillon. Il attend ton signal.', 'At the wicket. He waits for your signal.');
  let feedbackFor = 6;
  /** The line on show is the wicket's reminder, not the news that he was heard. */
  let reminding = true;
  let strides = 0;
  let pulse = 0;
  let wasWatched = false;
  let turned: boolean[] = [];
  let aftermath = -1;
  let done = false;
  const show = lamp ? L('Montrer la lampe · il avance', 'Show the lamp · he moves') : L('Écarter le rideau · il avance', 'Part the curtain · he moves');
  const hide = lamp ? L('Cacher la lampe · il s’arrête', 'Hide the lamp · he stops') : L('Tirer le rideau · il s’arrête', 'Draw the curtain · he stops');
  const sync = () => {
    const command = game.advance ? hide : show;
    if (signal.textContent !== command) {
      signal.textContent = command;
      signal.setAttribute('aria-pressed', String(game.advance));
    }
    const playing = game.outcome === 'playing' && game.mode === 'path';
    // Not `disabled`: that would drop the keyboard's focus each time he runs back or passes a wicket.
    if (signal.getAttribute('aria-disabled') !== String(!playing)) signal.setAttribute('aria-disabled', String(!playing));
    const situation = situationOf(game);
    // Announce changes in exposure, not every point accumulated by the noise meter.
    const report = names[game.garden] + ' · ' + situation + (feedbackFor > 0 ? ' · ' + feedback : '');
    if (report !== voice.textContent) voice.textContent = report;
    const pending = playing && game.advance !== game.walking ? L(' · Il réagit…', ' · Signal travelling…') : '';
    const heardOnce = game.strikes === 1 && feedbackFor <= 0 ? ' · ' + L('Entendu une fois', 'Heard once') : '';
    const status = names[game.garden] + ' · ' + (game.garden + 1) + '/3 · ' + situation + pending + heardOnce + (feedbackFor > 0 ? ' · ' + feedback : '');
    if (status !== last) { note.textContent = status; last = status; }
    drawGarden(canvas, game, names[game.garden]!);
  };
  signal.onclick = () => {
    if (game.outcome !== 'playing' || game.mode !== 'path') return;
    game.signal();
    audio.play(lamp ? 'bulb' : 'rope_take', 0.32);
    // A signal has been given: the reminder at the wicket has done its work.
    if (reminding) feedbackFor = Math.min(feedbackFor, 0);
    sync();
  };
  // A held key repeats: one press is one signal.
  signal.onkeydown = event => { if (event.repeat) event.preventDefault(); };
  signal.focus();
  sync();
  const sound = (event: string) => {
    if (event === 'caught') {
      audio.play('scuffle', 0.55);
      audio.play('snarl', 0.34);
      if (game.strikes === 1) {
        feedback = L('Ils l’ont entendu ! Il se replie. Encore une fois et il renonce.', 'They heard him! He falls back. Once more and he gives up.');
        feedbackFor = 4.5;
        reminding = false;
      }
    }
    if (event === 'wicket') {
      audio.play('car_latch', 0.33, 1.15);
      // Hugo, at his window, lets his own breath go.
      if (game.garden < GARDENS.length - 1) audio.play('exhale', 0.2, 1 - game.garden * .06);
    }
    if (event === 'next') {
      audio.play('camera', 0.4);
      feedback = L('Au portillon. Il attend ton signal.', 'At the wicket. He waits for your signal.');
      feedbackFor = 3;
      reminding = true;
      turned = [];
    }
    // The footfalls of his run, and of his flight.
    const strode = Math.floor(game.position / STRIDE);
    if (strode !== strides && (game.walking || game.mode === 'bolt')) audio.play('step_grass', game.mode === 'bolt' ? .26 : .15, game.mode === 'bolt' ? 1.16 : 1);
    strides = strode;
    // One of them catching his steps says so before it turns.
    const watched = game.watched;
    if (watched && !wasWatched) audio.play('groan', 0.4);
    wasWatched = watched;
    // At an end of its round it swings back with a low noise of its own: the tell before it comes this way again.
    for (const [i, prowler] of game.layout.prowlers.entries()) {
      const round = roundAt(prowler, game.beat);
      const turning = round.heading === 0 && round.rest >= .55;
      if (turning && !turned[i] && !game.listening && game.outcome === 'playing') audio.play('groan', 0.13, 1.12);
      turned[i] = turning;
    }
  };
  return (dt: number) => {
    if (done) return;
    // A missed frame may span an entire hearing. Always integrate the walk in small steps.
    for (let remain = dt; remain > 1e-7; remain -= 1 / 60) {
      const tick = Math.min(remain, 1 / 60);
      feedbackFor -= tick;
      const event = game.step(tick);
      if (event === 'home') {
        done = true;
        finish(true, canvas);
        return;
      }
      if (event === 'fled') {
        if (aftermath < 0) aftermath = 0;
        aftermath += tick;
        if (aftermath >= AFTERMATH_SECONDS) {
          done = true;
          // The last picture of the garden is what the still fades from.
          drawGarden(canvas, game, names[game.garden]!);
          finish(false, canvas);
          return;
        }
        continue;
      }
      sound(event);
      // His pulse while one of them is within hearing: slow while he holds still, quick once they have him.
      pulse -= tick;
      const tense = game.mode === 'path' && (game.watched || (game.inEarshot && !game.walking));
      if (tense && pulse <= 0) {
        audio.play('heartbeat', game.watched ? .5 : .3);
        pulse = game.watched ? .5 : .95;
      }
    }
    if (game.hidden && game.position > GATEPOST && game.garden !== lastShelter) {
      lastShelter = game.garden;
      shelter((['hedge', 'laundry', 'greenhouse'] as const)[game.garden]!);
    }
    sync();
  };
}
