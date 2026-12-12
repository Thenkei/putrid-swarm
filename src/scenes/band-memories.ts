import { calls, remember, remembers, type Memory } from '../core/band';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { hush, say, type VoiceId } from '../engine/voice';
import type { PlaceThings } from './place-things';
import desk from '../assets/band-desk.webp';
import album from '../assets/band-album.webp';
import './band.css';

export function print(index: number, caption: string) {
  const img = el('div', { class: 'band-print-image', style: {
    backgroundImage: 'url("' + album + '")',
    backgroundPosition: (index % 3 * 50) + '% ' + (Math.floor(index / 3) * 50) + '%',
  } });
  return el('figure', { class: 'band-print' }, [img, el('figcaption', { text: caption })]);
}

export function bandDialog(app: App, title: string, done: () => void) {
  const dialog = el('dialog', { class: 'band-room' });
  const body = el('div', { class: 'band-body' });
  const leave = el('button', { class: 'band-exit', text: L('‹ Retour', '‹ Back'), onClick: () => dialog.close() });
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
  return { dialog, body };
}

export function speakIn(owner: HTMLElement, id: VoiceId) {
  hush();
  void audio.prepareSample(id).then(() => {
    if (owner.isConnected && owner.closest('dialog[open]')) say(id, { interrupt: true, subtitle: false });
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
function recordings() {
  const cook = L('Le Cuistot', 'The Cook');
  return {
    message: { title: L('Samedi dernier · 18 h 42', 'Last Saturday · 6:42 pm'), lines: [[cook, 'vo_band_msg'], ['Hugo', 'vo_band_oops']] },
    thanks: { title: L('Mardi soir · La fenêtre', 'Tuesday night · The window'), lines: [[cook, 'vo_band_thanks'], ['Hugo', 'vo_band_idiot'], [cook, 'vo_band_saturday'], ['Hugo', 'vo_band_laugh']] },
    dance: { title: L('Samedi · Un appel d’en face', 'Saturday · Across the street'), lines: [[cook, 'vo_band_bad'], ['Hugo', 'vo_band_what'], [cook, 'vo_band_dance'], [cook, 'vo_band_here']] },
    convoy: { title: L('Vendredi · Bande CB', 'Friday · CB recording'), lines: [[L('Le Radioamateur', 'The Ham'), 'vo_band_convoy'], [L('La Brocanteuse', 'The Dealer'), 'vo_band_bridge']] },
  } satisfies Record<string, { title: string; lines: Line[] }>;
}

type Recording = keyof ReturnType<typeof recordings>;

function playCall(app: App, body: HTMLElement, key: Recording, back: () => void) {
  const record = recordings()[key];
  const next = (index: number) => {
    const [speaker, id] = record.lines[index]!;
    const last = index === record.lines.length - 1;
    const words = el('blockquote', { text: S().voice[id] });
    const button = bandButton(last ? L('Raccrocher', 'Hang up') : L('Écouter', 'Listen'), () => {
      if (last) { hush(); back(); } else next(index + 1);
    });
    const photo = key === 'convoy' ? illustration(assetUrl('plate_radio_set') ?? desk, record.title) : print(0, L('Devant le snack', 'Outside the snack bar'));
    body.replaceChildren(photo, el('article', {}, [
      el('small', { text: record.title }), el('h3', { text: speaker }), words,
      last && key === 'convoy' ? el('p', { text: L('J’ai attendu sur le canal. Aucun des deux n’a confirmé.', 'I waited on the channel. Neither confirmed it.') }) : null,
      button,
    ]));
    button.focus({ preventScroll: true });
    speakIn(words, id);
    if (last) archive(app, key);
  };
  next(0);
}

export function cookCall(app: App) {
  const { dialog, body } = bandDialog(app, L('La cuisine d’en face', 'The kitchen across the street'), () => {});
  playCall(app, body, 'thanks', () => dialog.close());
}

function deskScene(app: App, done: () => void) {
  const { body } = bandDialog(app, L('Chez Hugo', 'Hugo’s place'), done);
  const view = illustration(desk, L('Sur le bureau, un répondeur et une photo retournée.', 'An answering machine and a face-down photo.'));
  view.classList.add('band-phone');
  const pane = el('article');
  function open() {
    hush();
    const day = app.state!.day;
    const unread = calls(app.state!).some(k => !remembers(app.state!, k));
    view.classList.toggle('has-mail', unread);
    body.replaceChildren(view, pane);
    const menu = recordings();
    pane.replaceChildren(
      el('small', { text: L('Chemin du Lavoir', 'Chemin du Lavoir') }),
      el('h3', { text: L('Les affaires d’Hugo', 'Hugo’s things') }),
      ...calls(app.state!).map(k => {
        const label = (remembers(app.state!, k) ? '' : '● ') + menu[k].title;
        return bandButton(label, () => playCall(app, body, k, open));
      }),
      ...(['box','date','car', ...(day >= 5 ? ['bike'] as const : [])] as const).map(key =>
        bandButton(labels[key], () => inspect(key))),
    );
    pane.querySelector('button')?.focus({ preventScroll: true });
  }
  const labels = {
    box: L('Le carton', 'Moving box'), date: L('Le samedi entouré', 'Circled Saturday'),
    car: L('Retourner la photo', 'Turn the photo over'), bike: L('Le sac à pain', 'The bread bag'),
  };
  function inspect(key: keyof typeof labels) {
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
    body.replaceChildren(key === 'bike' ? print(3, L('Au fournil', 'At the bakery')) : key === 'car' ? print(0, L('Les deux qui restent', 'The two who stayed')) : view, pane);
    pane.replaceChildren(el('h3', { text: labels[key] }), el('p', { text: text[key] }), words, back);
    back.focus({ preventScroll: true });
    if (id) speakIn(words, id);
    archive(app, key);
  }
  const spots = [
    [46,65,48,35,L('Répondeur', 'Answering machine'), () => {
      const state = app.state!;
      const inbox = calls(state);
      playCall(app, body, inbox.find(k => !remembers(state, k)) ?? inbox[0]!, open);
    }],
    [57,32,31,22,labels.box, () => inspect('box')],
    [87,21,21,37,labels.date, () => inspect('date')],
    [84,83,22,21,labels.car, () => inspect('car')],
  ] as const;
  for (const [x,y,w,h,title,onClick] of spots) {
    const point = el('button', { class:'band-point', title, onClick, style: { left:x+'%', top:y+'%', width:w+'%', height:h+'%' } });
    point.setAttribute('aria-label', title);
    view.append(point);
  }
  open();
}

export function deskButton(app: App) {
  const button = el('button', { class: 'band-desk', onClick: () => deskScene(app, update) });
  function update() {
    const unread = calls(app.state!).some(k => !remembers(app.state!, k));
    button.classList.toggle('has-mail', unread);
    button.textContent = unread ? L('Répondeur', 'Messages') : L('Bureau', 'Desk');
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
      const back = bandButton(L('Reposer', 'Put it back'), () => dialog.close());
      body.replaceChildren(el('div', {class:'band-back', text: garage ?
        L('Vous me devez toujours une rallonge de 25 mètres.\nGérard', 'You still owe me an extension lead. 25 metres.\nGérard') :
        L('43 entrées.\n68 bières.\n1 plainte.', '43 tickets.\n68 beers.\n1 complaint.') }),
        el('article', {}, [words, back]));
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
