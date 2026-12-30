import { GardenEscort, GARDENS, GATEPOST, roundAt } from '../core/garden-escort';
import { el } from '../engine/dom';
import { audio } from '../engine/audio';
import { drawGarden, gardenReady } from '../render/garden-feed';
import { line as L } from '../engine/i18n';
import './garden-escort.css';

const gardenNames = () => [
  L('La haie du facteur', 'The postman’s hedge'),
  L('Le fil à linge', 'The washing line'),
  L('La serre du voisin', 'The neighbour’s greenhouse'),
];

/** One footfall of his run, in metres, as the feed draws it. */
const STRIDE = .74;
/** After the second time he is heard, the camera stays on the garden this long before the window that stays dark. */
const AFTERMATH_SECONDS = 1.6;

/** What the neighbour is doing, including the time between a gesture and his response. */
function situationOf(game: GardenEscort) {
  if (game.outcome === 'fled') return L('Il renonce', 'He turns back');
  if (game.mode === 'gate') return game.garden === GARDENS.length - 1 ? L('À sa porte', 'At his door') : L('Au portillon', 'At the wicket');
  if (game.mode === 'bolt') return L('Repéré · Il se replie', 'Spotted · Falling back');
  if (game.heard) return L('Ils entendent ses pas', 'They hear his steps');
  if (game.found) return L('Ils sont sur lui', 'They are on him');
  if (game.backing) return L('Il recule', 'Backing away');
  if (game.closingIn) return L('Ils se rapprochent', 'They are closing in');
  if (game.walking !== game.advance) return game.advance
    ? L('Il guette ton signal', 'Watching for your signal')
    : L('Il finit sa foulée', 'Taking his last stride');
  if (game.hidden) {
    if (game.pinned) return L('À couvert · Attends', 'In cover · Wait');
    if (game.position <= GATEPOST) return L('Il attend au portillon', 'Waiting at the wicket');
    return L('À couvert', 'In cover');
  }
  if (game.pinned) return L('Il retient son souffle', 'Holding his breath');
  return game.walking ? L('Il avance', 'Moving') : L('À découvert', 'In the open');
}

function setText(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

/** The caller owns the simulation clock, so pausing or leaving night also stops the patrol. */
export function escortFeed(field: HTMLElement, note: HTMLElement, signal: HTMLButtonElement, lamp: boolean, seed: number, shelter: (id: 'hedge' | 'laundry' | 'greenhouse') => void, finish: (home: boolean, canvas: HTMLCanvasElement) => void) {
  const game = new GardenEscort(lamp, seed);
  const names = gardenNames();
  const canvas = el('canvas', { class: 'garden-feed' });
  canvas.width = 900;
  canvas.height = 390;
  canvas.setAttribute('aria-hidden', 'true');
  field.replaceChildren(canvas);
  const title = el('span', { class: 'garden-title' });
  const strikes = el('span', { class: 'garden-strikes' });
  const situation = el('span', { class: 'garden-situation' });
  const hint = el('span', { class: 'garden-hint' });
  note.replaceChildren(title, strikes, situation, hint);
  const action = el('strong');
  const gesture = el('span');
  signal.classList.add('garden-signal');
  const shortcut = el('kbd', { text: '→' });
  shortcut.setAttribute('aria-hidden', 'true');
  signal.append(action, gesture, shortcut);
  signal.setAttribute('aria-keyshortcuts', 'ArrowRight Enter Space');
  const shelters = [L('la haie', 'the hedge'), L('le linge', 'the washing'), L('la serre', 'the greenhouse')];
  let lastShelter = -1;
  let strides = 0;
  let pulse = 0;
  let wasWatched = false;
  let turned: boolean[] = [];
  let aftermath = -1;
  let done = false;
  const show = lamp ? L('Montrer la lampe', 'Show the lamp') : L('Écarter le rideau', 'Part the curtain');
  const hide = lamp ? L('Cacher la lampe', 'Hide the lamp') : L('Tirer le rideau', 'Draw the curtain');
  const sync = () => {
    const playing = game.outcome === 'playing' && game.mode === 'path';
    const at = game.stopPosition;
    const [near, far] = game.layout.cover;
    const stopInCover = game.walking && at >= near && at <= far;
    const atGate = at >= game.layout.length;
    const caution = game.watched || game.closingIn || game.mode === 'bolt';
    setText(title, (game.garden + 1) + '/' + GARDENS.length + ' · ' + names[game.garden]);
    setText(strikes, L('Alertes ', 'Alerts ') + game.strikes + '/2');
    strikes.classList.toggle('warn', game.strikes > 0);
    setText(situation, situationOf(game));
    situation.classList.toggle('warn', caution);
    // He can still be heard on the way to his stopping point. Only call him safe once still.
    let cue = '';
    if (game.mode === 'bolt') cue = game.strikes === 1
      ? L('Au prochain bruit, il renonce.', 'One more alert and he gives up.')
      : L('Retour à l’abri', 'Back to shelter');
    else if (game.outcome === 'fled') cue = L('Il reste à l’abri', 'He stays in shelter');
    else if (game.mode === 'gate') cue = game.garden === GARDENS.length - 1
      ? L('Il rentre chez lui', 'He goes inside') : L('Il passe la grille', 'Through the gate');
    else if (game.walking) cue = atGate
      ? L('Le portillon est à portée', 'Gate within reach')
      : stopInCover ? L('Arrêt à couvert', 'Stop in cover')
      : L('Arrêt à découvert', 'Stop in the open');
    else if (game.pinned) cue = L('Laisse-les passer', 'Let them pass');
    else if (game.hidden && game.position > GATEPOST) cue = game.garden === GARDENS.length - 1
      ? L('Dernière ligne droite', 'Home stretch') : L('Prochain arrêt · portillon', 'Next stop · wicket');
    else cue = L('Abri · ', 'Cover · ') + shelters[game.garden];
    setText(hint, cue);
    hint.classList.toggle('shelter', stopInCover || atGate);
    setText(action, !playing ? L('Attendre', 'Wait') : game.advance ? L('Arrêter', 'Stop') : L('Avancer', 'Go'));
    setText(gesture, !playing ? L('Signal coupé', 'Signal off') : game.advance ? hide : show);
    // Keep focus while the neighbour bolts or goes through a wicket.
    if (signal.getAttribute('aria-disabled') !== String(!playing)) signal.setAttribute('aria-disabled', String(!playing));
    if (signal.getAttribute('aria-pressed') !== String(game.advance)) signal.setAttribute('aria-pressed', String(game.advance));
    signal.classList.toggle('shelter', stopInCover && game.advance);
    drawGarden(canvas, game);
  };
  signal.onclick = () => {
    if (game.outcome !== 'playing' || game.mode !== 'path') return;
    game.signal();
    audio.play(lamp ? 'bulb' : 'rope_take', 0.32);
    sync();
  };
  // A held key repeats: one press is one signal.
  signal.onkeydown = event => {
    if (event.repeat && (event.key === 'Enter' || event.code === 'Space')) event.preventDefault();
  };
  sync();
  const sound = (event: string) => {
    if (event === 'caught') {
      audio.play('scuffle', 0.55);
      audio.play('snarl', 0.34);
    }
    if (event === 'wicket') {
      audio.play('car_latch', 0.33, 1.15);
      // Hugo, at his window, lets his own breath go.
      if (game.garden < GARDENS.length - 1) audio.play('relief_breath', 0.2, 1 - game.garden * .06);
    }
    if (event === 'next') {
      audio.play('camera', 0.4);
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
    // On a slow line the camera has no picture yet, and nobody walks where he cannot be seen.
    if (done || !gardenReady()) return;
    // A missed frame may span an entire hearing. Always integrate the walk in small steps.
    for (let remain = dt; remain > 1e-7; remain -= 1 / 60) {
      const tick = Math.min(remain, 1 / 60);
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
          drawGarden(canvas, game);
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
