import { calls, remember, remembers, type Memory } from '../core/band';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el, keepTab } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { hush, say, type VoiceId } from '../engine/voice';
import { calmMotion } from '../engine/motion';
import { closeSoftly } from '../engine/shade';
import type { PlaceThings } from './place-things';
import { firstHudCue } from './hud-cues';
import desk from '../assets/band-desk.webp';
import album from '../assets/band-album.webp';
import './band.css';
import './answerphone.css';

export function printImage(index: number) {
  return el('div', { class: 'band-print-image', style: {
    backgroundImage: 'url("' + album + '")',
    backgroundPosition: (index % 3 * 50) + '% ' + (Math.floor(index / 3) * 50) + '%',
  } });
}

export function print(index: number, caption: string) {
  return el('figure', { class: 'band-print' }, [printImage(index), el('figcaption', { text: caption })]);
}

/** Before the photograph turns over by itself: the time to see who is on it (milliseconds). */
const LOOKED_AT = 1100;

/** A photograph held in the hand: its picture, then what somebody wrote on its back. A press turns it over again. */
function printInHand(index: number, written: string, gesture: string) {
  const still = calmMotion();
  const photo = el('figure', { class: 'band-print band-in-hand', data: { side: still ? 'back' : 'front' } });
  const turnOver = () => {
    window.clearTimeout(byItself);
    audio.play('letter_fold', .5);
    photo.dataset.side = photo.dataset.side === 'back' ? 'front' : 'back';
  };
  const turn = el('button', { class: 'band-turn', onClick: turnOver });
  turn.setAttribute('aria-label', gesture);
  photo.append(el('div', { class: 'band-leaf' }, [el('div', {}, [printImage(index)]), el('div', {}, [el('p', { text: written })])]), turn);
  const byItself = still ? undefined : window.setTimeout(() => { if (photo.isConnected) turnOver(); }, LOOKED_AT);
  return photo;
}

export function bandDialog(app: App, title: string, done: () => void) {
  const dialog = el('dialog', { class: 'band-room' });
  const body = el('div', { class: 'band-body' });
  const leave = el('button', { class: 'band-exit', text: L('‹ Retour', '‹ Back') });
  leave.onclick = () => closeSoftly(dialog);
  dialog.setAttribute('aria-label', title);
  dialog.append(el('header', {}, [leave, el('h2', { text: title })]), body);
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => {
    dialog.remove();
    hush();
    done();
  }, { once: true });
  app.ui.append(dialog);
  dialog.showModal();
  return { dialog, body, leave };
}

export function speakIn(owner: HTMLElement, id: VoiceId, started?: (seconds: number) => void) {
  hush();
  void audio.prepareSample(id).then(() => {
    if (!owner.isConnected || !owner.closest('dialog[open]')) return;
    const duration = say(id, { interrupt: true, subtitle: false });
    if (audio.speaking) started?.(duration);
  });
}

function archive(app: App, key: Memory) {
  const state = app.state!;
  const next = remember(state, key);
  if (next !== state) {
    app.state = next;
    app.save();
  }
}

export function bandButton(text: string, onClick: () => void) {
  return el('button', { class: 'btn', text, onClick });
}

export function illustration(url: string, alt: string) {
  const img = el('img');
  img.alt = alt;
  img.src = url;
  return el('div', { class: 'band-view' }, [img]);
}

type Line = [string, VoiceId];
export function convoyTape(): { title: string; lines: Line[] } {
  return {
    title: L('Vendredi · 6 h 55 · Bande CB', 'Friday · 6:55 am · CB tape'),
    lines: [[L('Le Radioamateur', 'The Ham'), 'vo_band_convoy'], [L('La Brocanteuse', 'The Dealer'), 'vo_band_bridge']],
  };
}

function recordings() {
  const cook = L('Le Cuistot', 'The Cook');
  return {
    message: { title: L('Samedi dernier · 18 h 42', 'Last Saturday · 6:42 pm'), lines: [[cook, 'vo_band_msg'], ['Hugo', 'vo_band_oops']] },
    pane: { title: L('Mardi · 6 h 12', 'Tuesday · 6:12 am'), lines: [[cook, 'vo_band_pane'], [cook, 'vo_band_fourth'], ['Hugo', 'vo_band_alibi']] },
    thanks: { title: L('Mardi soir · La fenêtre', 'Tuesday night · The window'), lines: [[cook, 'vo_band_thanks'], ['Hugo', 'vo_band_idiot'], [cook, 'vo_band_saturday'], ['Hugo', 'vo_band_laugh'], [cook, 'vo_band_flour']] },
    dance: { title: L('Samedi · Un appel d’en face', 'Saturday · Across the street'), lines: [[cook, 'vo_band_bad'], ['Hugo', 'vo_band_what'], [cook, 'vo_band_dance'], [cook, 'vo_band_here']] },
    convoy: convoyTape(),
  } satisfies Record<string, { title: string; lines: Line[] }>;
}

type Recording = keyof ReturnType<typeof recordings>;

function playCall(app: App, body: HTMLElement, key: Recording, back: () => void) {
  const record = recordings()[key];
  const photo = key === 'convoy' ? illustration(assetUrl('plate_radio_set') ?? desk, record.title) : print(0, L('Devant le snack', 'Outside the snack bar'));
  const speaker = el('h3');
  const count = el('small', { class: 'tape-count' });
  const line = el('div', { class: 'tape-line' });
  const transcript = el('div', { class: 'tape-transcript' }, [
    el('div', { class: 'tape-speaker' }, [speaker, count]), line,
  ]);
  transcript.setAttribute('aria-live', 'polite');
  transcript.setAttribute('aria-atomic', 'true');
  let index = 0;
  const previous = bandButton('◀◀', () => play(index - 1));
  const replay = bandButton('↻', () => play(index));
  const forward = bandButton('', () => {
    if (index + 1 < record.lines.length) play(index + 1);
    else { hush(); back(); }
  });
  replay.disabled = !audio.enabled || audio.volume === 0;
  const labels = [L('Réplique précédente', 'Previous line'), replay.disabled
    ? L('Réécoute indisponible · Son coupé', 'Replay unavailable · Sound off') : L('Réécouter', 'Replay line')];
  for (const [i, button] of [previous, replay].entries()) {
    button.title = labels[i]!;
    button.setAttribute('aria-label', button.title);
  }
  previous.setAttribute('aria-keyshortcuts', 'ArrowLeft');
  if (!replay.disabled) {
    replay.setAttribute('aria-keyshortcuts', 'R');
    replay.title += ' (R)';
  }
  forward.setAttribute('aria-keyshortcuts', 'ArrowRight');
  const controls = el('div', { class: 'tape-controls' }, [previous, replay, forward]);
  controls.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.repeat && (event.key === 'Enter' || event.code === 'Space')) event.preventDefault();
    if (event.code === 'KeyR') {
      event.preventDefault();
      if (!event.repeat) replay.click();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (!event.repeat) (event.key === 'ArrowLeft' ? previous : forward).click();
  };
  const progress = el('div', { class: 'tape-progress' });
  progress.setAttribute('aria-hidden', 'true');
  body.replaceChildren(photo, el('article', { class: 'tape-player', data: { recording: key } }, [
    el('small', { text: record.title }), transcript, el('div', {}, [progress, controls]),
  ]));
  function play(position: number) {
    index = position;
    const [name, id] = record.lines[index]!;
    const last = index === record.lines.length - 1;
    speaker.textContent = name;
    count.textContent = (index + 1) + ' / ' + record.lines.length;
    const words = el('blockquote', { text: S().voice[id] });
    // Retire the old subtitle so a late audio load cannot interrupt the current line.
    line.replaceChildren(words);
    if (last && key === 'message') line.append(el('p', { text: L('Sous le numéro, notre vieux code. Trois coups de lui. Le quatrième, c’est moi.', 'Under his number, our old signal. Three knocks from him. The fourth is mine.') }));
    if (last && key === 'pane') {
      audio.play('hedge_chimes', .45);
      line.append(el('p', { text: L('Au bout de la bande, le grelot de la porte du snack.', 'At the very end of the tape, the little bell over the snack bar door.') }));
    }
    if (last && key === 'convoy') line.append(el('p', { text: L('J’ai attendu sur le canal. Aucun des deux n’a confirmé.', 'I waited on the channel. Neither confirmed it.') }));
    transcript.scrollTop = 0;
    if (index === 0 && document.activeElement === previous) forward.focus({ preventScroll: true });
    previous.disabled = index === 0;
    forward.textContent = last ? L('Raccrocher', 'Hang up') : L('Suite', 'Next');
    const marks = record.lines.map((_, i) => el('span', { class: i < index ? 'past' : i === index ? 'now' : '' }));
    progress.replaceChildren(...marks);
    speakIn(words, id, duration => marks[index]!.style.setProperty('--playing', duration + 's'));
    if (last) archive(app, key);
  }
  play(0);
  forward.focus({ preventScroll: true });
}

function phoneDialog(app: App, title: string, done: () => void) {
  const room = bandDialog(app, title, done);
  room.dialog.classList.add('phone-room');
  room.dialog.addEventListener('keydown', event => keepTab(room.dialog, event));
  return room;
}

export function cookCall(app: App) {
  const { dialog, body } = phoneDialog(app, L('La cuisine d’en face', 'The kitchen across the street'), () => {});
  playCall(app, body, 'thanks', () => closeSoftly(dialog));
}

function deskScene(app: App, done: () => void) {
  // The prints are cut out of one large sheet. Decoded only as the first message showed one, it came some pictures late.
  const prints = new Image();
  prints.src = album;
  void prints.decode().catch(() => undefined);
  const { dialog, body, leave } = phoneDialog(app, L('Bureau d’Hugo', 'Hugo’s desk'), done);
  const view = illustration(desk, L('Sur le bureau, un répondeur et une photo retournée.', 'An answering machine and a face-down photo.'));
  view.classList.add('band-phone');
  const pane = el('article');
  const menu = recordings();
  const inbox = calls(app.state!);
  const items = ['box','date','car', ...(app.state!.day >= 5 ? ['bike'] as const : [])] as const;
  type Item = typeof items[number];
  const unheard = () => inbox.filter(key => !remembers(app.state!, key));
  // One step back from a recording or a keepsake returns to the same drawer.
  let reading = false;
  let messages = true;
  let selected: Item | Recording | undefined;
  const back = () => reading ? open() : closeSoftly(dialog);
  leave.onclick = back;
  dialog.addEventListener('cancel', event => {
    if (reading) { event.preventDefault(); open(); }
  });
  function take(key: Item | Recording, recording: boolean) {
    reading = true;
    selected = key;
    messages = recording;
    leave.textContent = L('‹ Bureau', '‹ Desk');
  }
  function listen(key: Recording) {
    take(key, true);
    playCall(app, body, key, open);
  }
  // The tabs and the keys act on the same drawer. A visit never starts a
  // tape or marks it heard just by moving focus between the labels.
  pane.onkeydown = event => {
    if (reading || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const tab = pane.querySelector<HTMLButtonElement>(event.key === 'ArrowLeft' ? '.tape-tabs button:first-child' : '.tape-tabs button:last-child');
      if (tab?.getAttribute('aria-pressed') === 'false') tab.click();
      pane.querySelector<HTMLButtonElement>('.tape-list button')?.focus();
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...pane.querySelectorAll<HTMLButtonElement>('.tape-list button')];
    const active = buttons.findIndex(btn => btn === document.activeElement);
    const last = buttons.length - 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowUp' ? active < 0 ? last : Math.max(0, active - 1) : Math.min(active + 1, last);
    event.preventDefault();
    buttons[next]?.focus();
  };
  function open() {
    hush();
    reading = false;
    leave.textContent = L('‹ La cour', '‹ Yard');
    const pending = unheard();
    view.classList.toggle('has-mail', pending.length > 0);
    for (const point of view.querySelectorAll<HTMLElement>('[data-item]')) {
      point.classList.toggle('seen', remembers(app.state!, point.dataset.item as Item));
    }
    body.replaceChildren(view, pane);
    pane.className = 'tape-menu';
    const list = el('div', { class: 'tape-list' });
    const tabs = [L('Messages', 'Messages'), L('Souvenirs', 'Keepsakes')].map((label, index) => {
      const tab = bandButton(label, () => {
        messages = index === 0;
        fill();
      });
      tab.setAttribute('aria-keyshortcuts', index === 0 ? 'ArrowLeft' : 'ArrowRight');
      tab.title = label + (index === 0 ? ' (←)' : ' (→)');
      if (index === 0 && pending.length) tab.append(el('span', { class: 'tape-unread', text: String(pending.length) }));
      return tab;
    });
    function fill() {
      tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(messages === (i === 0))));
      list.classList.toggle('tape-objects', !messages);
      list.replaceChildren();
      if (messages) {
        for (const key of inbox) {
          const { title, lines } = menu[key];
          const sender = lines[0]![0];
          const button = bandButton('', () => listen(key));
          button.dataset.memory = key;
          const fresh = !remembers(app.state!, key);
          button.classList.toggle('unheard', fresh);
          button.setAttribute('aria-label', (fresh ? L('Nouveau message · ', 'New message · ') : '') + title + ' · ' + sender);
          button.append(el('span', { class: 'tape-label' }, [title, el('small', { text: sender })]), el('i', { class: 'tape-reels' }));
          list.append(button);
        }
      } else {
        for (const key of items) {
          const button = bandButton('', () => inspect(key));
          button.dataset.memory = key;
          const seen = remembers(app.state!, key);
          const picture = seen && (key === 'car' || key === 'bike') ? printImage(key === 'bike' ? 3 : 0)
            : el('span', { class: 'tape-thumbnail' });
          picture.setAttribute('aria-hidden', 'true');
          button.append(picture, labels[key]);
          if (seen) {
            button.classList.add('seen');
            button.setAttribute('aria-label', labels[key] + L(' · déjà vu', ' · seen'));
          }
          list.append(button);
        }
      }
    }
    pane.replaceChildren(el('div', { class: 'tape-tabs' }, tabs), list);
    fill();
    const target = selected ?? pending[0] ?? inbox[0];
    list.querySelector<HTMLButtonElement>('[data-memory="' + target + '"]')?.focus({ preventScroll: true });
  }
  const labels = {
    box: L('Le carton', 'Moving box'), date: L('Le samedi entouré', 'Circled Saturday'),
    car: L('Retourner la photo', 'Turn the photo over'), bike: L('Le sac à pain', 'The bread bag'),
  };
  function inspect(key: Item) {
    take(key, false);
    hush();
    const text = {
      box: L('« Chambre du gamin. À vider avant avril. » L’écriture de maman. La trentaine et je dors à nouveau dans ma chambre chez mes parents. Mes affaires sont dans l’armoire. Les leurs, dans le carton.',
        '“Kid’s room. Empty by April.” Mum’s handwriting. In my thirties, back in my room at my parents’ house. My things are in the wardrobe. Theirs are in the box.'),
      date: L('« SAMEDI · 21 h · BAL. Salle des fêtes, entrée par la mairie. » J’ai barré les trois répètes. Lui, il a entouré samedi trois fois.',
        '“SATURDAY · 9 pm · DANCE. Village hall, through the town hall.” I crossed out all three rehearsals. He circled Saturday three times.'),
      car: L('On est potes depuis le CP. Sa première batterie, c’était les boîtes de conserve de sa mère. Et mon premier break. Toujours le même. Au dos, il a écrit « Les deux qui restent ». Notre bassiste et notre chanteuse sont partis en ville.',
        'My best mate since first grade. He used to play drums on his mum’s tin cans. And my first wagon. Still the same one. He wrote “The two who stayed” on the back. Our bassist and our singer moved to the city.'),
      bike: L('Une vieille photo au fond du sac. Sa femme avait lâché le porte-bagages dix mètres avant qu’il me le dise.',
        'An old picture in the bag. His wife let go of my bike ten yards before he told me.'),
    };
    const id = key === 'date' ? null : key === 'box' ? 'vo_band_box' : key === 'bike' ? 'vo_band_bike' : 'vo_band_car';
    const words = el('blockquote', { text: id ? S().voice[id] : app.state!.day === 7 ? L('C’était aujourd’hui.', 'That was today.') : L('Il a même réservé la salle.', 'He even booked the hall.') });
    const back = bandButton(L('Reposer', 'Put it back'), open);
    const picture = key === 'bike' ? print(3, L('Au fournil', 'At the bakery'))
      : key === 'car' ? printInHand(0, L('Les deux qui restent', 'The two who stayed'), labels.car) : illustration(desk, labels[key]);
    picture.dataset.item = key;
    body.replaceChildren(picture, pane);
    pane.className = 'tape-keepsake';
    pane.replaceChildren(el('div', { class: 'tape-copy' }, [
      el('h3', { text: labels[key] }), el('p', { text: text[key] }), words,
    ]), back);
    back.focus({ preventScroll: true });
    if (id) speakIn(words, id);
    archive(app, key);
  }
  const spots = [
    [46,65,48,35,L('Répondeur', 'Answering machine'), undefined, () => {
      listen(unheard()[0] ?? inbox[0]!);
    }],
    [57,32,31,22,labels.box, 'box', () => inspect('box')],
    [87,21,21,37,labels.date, 'date', () => inspect('date')],
    [84,83,22,21,labels.car, 'car', () => inspect('car')],
  ] as const;
  for (const [x,y,w,h,title,item,onClick] of spots) {
    const point = el('button', { class:'band-point', onClick, style: { left:x+'%', top:y+'%', width:w+'%', height:h+'%' } });
    if (item) point.dataset.item = item;
    point.setAttribute('aria-label', title);
    view.append(point);
  }
  open();
}

export function deskButton(app: App) {
  const button = el('button', { class: 'band-desk', onClick: () => deskScene(app, update) });
  function update() {
    const state = app.state!;
    const pending = calls(state).filter(k => !remembers(state, k));
    const count = pending.length;
    button.classList.toggle('has-mail', count > 0);
    button.textContent = count ? L('Répondeur', 'Messages') : L('Bureau', 'Desk');
    button.removeAttribute('aria-description');
    if (!count) return;
    const badge = el('span', { class: 'tape-unread', text: String(count) });
    const yesterday = state.day > 1 ? calls({ ...state, day: state.day - 1 }) : [];
    const fresh = pending.find(key => !yesterday.includes(key));
    if (fresh && firstHudCue(state.seed, `call.${fresh}`)) {
      badge.classList.add('just-recorded');
      button.setAttribute('aria-description', L('Nouveau message · ', 'New message · ') + recordings()[fresh].title);
    }
    button.append(badge);
  }
  update();
  return button;
}

export function bandPhoto(app: App, things: PlaceThings) {
  const garage = app.state!.where === 'garage';
  const key = garage ? 'bill' : 'fair';
  const label = garage ? L('La rallonge de Gérard', 'Gérard’s extension lead') : L('Photo du snack', 'Snack bar photo');
  const caption = garage ? L('Ouverture du garage', 'Opening day') : L('Saint-Jean · 2009', 'Midsummer · 2009');
  const read = () => {
    const { dialog, body } = bandDialog(app, label, () => {});
    const flip = () => {
      archive(app, key);
      audio.play('letter_fold');
      const id = garage ? 'vo_band_bill' : 'vo_band_fair';
      const words = el('blockquote', { text: S().voice[id] });
      const back = bandButton(L('Reposer', 'Put it back'), () => closeSoftly(dialog));
      body.replaceChildren(el('div', {class:'band-back', text: garage ?
        L('Vous me devez toujours une rallonge de 25 mètres.\nGérard', 'You still owe me an extension lead. 25 metres.\nGérard') :
        L('43 entrées.\n68 bières.\n1 plainte.', '43 tickets.\n68 beers.\n1 complaint.') }),
        el('article', {}, [words, garage ? null : el('p', { text:L(
          'Sous le « 1 », un ajout au crayon. « Hugo, regarde derrière l’affiche de samedi. »',
          'Pencilled in under the “1”. “Hugo, look behind Saturday’s poster.”') }), back]));
      back.focus();
      speakIn(words, id);
    };
    const turn = bandButton(L('Retourner', 'Turn over'), flip);
    body.append(print(garage ? 1 : 7, caption), el('article', {}, [
      el('p', { text: garage ? L('Coincé dans le cadre, un bout de notre vieille affiche.', 'A piece of our old poster tucked into the frame.') :
        L('Trois bars, deux fêtes de village et un mariage. On n’a jamais été rappelés pour un mariage.', 'Three bars, two village dances and a wedding. Never got asked back for a wedding.') }), turn]));
    turn.focus();
  };
  const button = el('button', { class:'spot', data:{ memory:key }, onClick:read }, [el('span', { class:'tag', text:label })]);
  button.setAttribute('aria-label', label);
  const x = garage ? 385 : 236, y = garage ? 75 : 136;
  things.dress(button, 'photo-' + key, false, [[x-38,y-26],[x+38,y-26],[x+38,y+26],[x-38,y+26]]);
  button.append(print(garage ? 1 : 7, ''));
  return button;
}
