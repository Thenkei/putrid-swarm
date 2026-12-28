import { MIGRATION_NIGHT } from '../core/data/waves';
import { checkMix, hallAction, hallOpen, HALL_HOURS, MIX, remember, remembers, type HallAction, type Levels } from '../core/band';
import { BOSS_NIGHT, LOCATIONS } from '../core/data/locations';
import { danceStage, readDance, takeDance } from '../core/last-dance';
import { clockLabel, returnMargin, searchStop } from '../core/game';
import { FAILED_ATTEMPT_NOISE } from '../core/street-noise';
import type { App } from '../engine/app';
import { hush } from '../engine/voice';
import { audio } from '../engine/audio';
import { el, keepTab } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { bandButton, bandDialog, illustration, speakIn } from './band-memories';
import { danceTicket } from './dance-ticket';
import type { PlaceThings } from './place-things';
import hall from '../assets/band-hall.webp';
import drums from '../assets/band-kit.mp3';
import bass from '../assets/band-bass.mp3';
import guitar from '../assets/band-guitar.mp3';

import './dance-hall.css';
import './dance-ticket.css';

type RepairWarning = (remaining: number) => string;

export function hallDoor(app: App, things: PlaceThings, refresh: () => void, repairWarning: RepairWarning) {
  const state = app.state!;
  const title = L('Salle des fêtes', 'Village hall');
  const label = hallOpen(state) ? L('Pousser la porte', 'Open the door') : state.encounter
    ? L('La dispute bloque le passage.', 'The argument blocks the doorway.')
    : searchStop(state, LOCATIONS.townhall) ? S().streetNoise.tooLoud
    : L('Larsen · Salle fermée pour la journée', 'Feedback · Hall closed for the day');
  const door = el('button', { class: 'spot', data: { hall:'door' }, disabled: !hallOpen(state),
    onClick: () => openHall(app, title, refresh, repairWarning) }, [
    el('span', { class:'tag' }, [title, el('small', { text:label })]),
    el('b', { class:'band-sign', text:L('BAL', 'DANCE') }),
  ]);
  door.setAttribute('aria-label', title + ' · ' + label);
  things.dress(door, 'dance', false, [[384,82],[505,45],[505,280],[384,310]]);
  return door;
}

function openHall(app: App, title: string, refresh: () => void, repairWarning: RepairWarning) {
  if (!hallOpen(app.state!)) return;
  let stop = () => {};
  const { body, dialog, leave } = bandDialog(app, title, () => {
    stop();
    refresh();
    const door = app.ui.querySelector<HTMLButtonElement>('[data-hall]');
    const row = door && app.ui.querySelector<HTMLButtonElement>('.place-list-item[data-line="' + door.dataset.line + '"]');
    const target = row?.offsetWidth ? row : door;
    (target?.disabled ? app.ui.querySelector<HTMLButtonElement>('.loc-leave button') : target)?.focus({ preventScroll: true });
  });
  const image = illustration(hall, L('Sous les lampions, trois aiguilles tremblent encore sur la console.', 'Under the lanterns three needles still flicker at the desk.'));
  const pane = el('article');
  dialog.classList.add('hall-room');
  const heading = dialog.querySelector('h2')!;
  const clock = el('strong', { class: 'hall-clock' });
  const warning = el('small', { class: 'hall-warning' });
  const budget = el('div', { class: 'hall-budget' }, [clock, warning]);
  budget.setAttribute('role', 'status');
  heading.after(budget);
  const scene = el('div', { class: 'hall-scene' }, [image]);
  body.append(scene, pane);
  const lights = L('Les projecteurs', 'Stage lights');
  const board = L('La table de mixage', 'Mixing desk');
  const flyer = L('Lire l’affiche', 'Read the poster');
  const complaint = L('La dernière danse', 'The last dance');
  const name = (t: string) => el('h3', { text:t });
  const note = (t: string) => el('p', { text:t });
  const color = [L('Rouge','Red'), L('Vert','Green'), L('Jaune','Yellow'), L('Bleu','Blue')] as const;
  const order = [2,0,3,1] as const;
  // Centres of the four lenses in the hall painting, in the same order as the switches.
  const lenses = [
    [73.4, 54.0, '#ff4832'], [79.2, 55.0, '#69e386'],
    [72.7, 66.5, '#ffc836'], [78.5, 68.2, '#57aaff'],
  ] as const;
  const spill = el('div', { class: 'band-spill' });
  spill.setAttribute('aria-hidden', 'true');
  image.append(spill);
  const targets = el('div', { class: 'hall-targets' });
  image.append(targets);
  const levels: Levels = remembers(app.state!, 'mix') ? [...MIX] : [0, 0, 0];
  let count = 0;
  let section = 'overview';
  const returnToRoom = () => {
    if (section === 'overview' || section === 'feedback') dialog.close();
    else overview();
  };
  leave.onclick = returnToRoom;
  dialog.addEventListener('keydown', event => {
    keepTab(dialog, event);
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) returnToRoom();
    }
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    returnToRoom();
  });
  // Project the same debit as the actual action, including the reserved drive.
  // A missed personal target is a warning, not a reason to block the player.
  function forecast(action?: HallAction) {
    const state = app.state!;
    const after = action ? hallAction(state, action) : state;
    const blocked = !!action && after === state;
    const trip = LOCATIONS.townhall.travelHours;
    const arrival = (hours: number) => clockLabel(Math.max(0, hours - trip));
    const margin = returnMargin(state, after.hoursLeft);
    clock.textContent = L('Retour ', 'Home ') + arrival(state.hoursLeft)
      + (after !== state ? ' → ' + arrival(after.hoursLeft) : '');
    const late = margin !== null && margin < 0 ? L('Retard ', 'Late by ') + durationLabel(-margin / 60) : '';
    warning.textContent = blocked && action
      ? L('Il manque ', 'Short by ') + durationLabel(Math.max(1 / 60, trip + HALL_HOURS[action] - state.hoursLeft))
      : [late, repairWarning(after.hoursLeft)].filter(Boolean).join(' · ');
    return !blocked;
  }
  function commit(action: HallAction) {
    const next = hallAction(app.state!, action);
    if (next === app.state) return false;
    app.state = next;
    app.save();
    return true;
  }
  function page(id: string, label: string, ...nodes: HTMLElement[]) {
    hush();
    stop();
    stop = () => {};
    spill.replaceChildren();
    targets.replaceChildren();
    scene.querySelector('.dance-paper')?.remove();
    section = body.dataset.section = id;
    body.classList.toggle('hall-cleared', remembers(app.state!, 'lights'));
    leave.textContent = id === 'overview' || id === 'feedback' ? L('‹ Mairie', '‹ Town hall') : L('‹ Salle', '‹ Hall');
    heading.textContent = label;
    pane.replaceChildren(...nodes);
    pane.scrollTop = 0;
    forecast();
    pane.querySelector<HTMLElement>('button:enabled,input')?.focus({ preventScroll: true });
  }
  function overview() {
    const current = section;
    const tape = remembers(app.state!, 'mix');
    const packed = remembers(app.state!, 'lights');
    const today = app.state!.day === 7;
    const options = [
      ['mix', board, consoleView, tape ? L('Réécouter', 'Replay') : durationLabel(HALL_HOURS.mix), 20,77,39,43],
      ['poster', flyer, poster, danceStage(app.state!) === 'hidden' ? L('Un coin rose', 'Pink corner') : L('Ordre du test', 'Test order'), 92,23,10,20],
      ['rack', lights, rack, packed ? L('Chargés', 'Loaded') : durationLabel(HALL_HOURS.lights), 76,68,19,40],
    ] as const;
    const buttons = options.map(([key,text,action,price]) => {
      const button = bandButton(text, action);
      button.append(el('small', { text: price }));
      button.dataset.station = key;
      return button;
    });
    page('overview', title, el('small', { text: today ? L('Samedi · Jour du bal', 'Saturday · Dance night') : L('Samedi prochain · 21 h', 'Saturday · 9 pm') }),
      note(today ? L('Une seule chaise a été dépliée face à la scène. Sur le dossier, ma veste de 2009.', 'A single chair faces the stage. My old jacket from 2009 hangs on the back.')
        : L('La dernière fois, il y avait une scène plus grande. Ou alors on était plus petits.', 'Last time the stage was bigger. Or maybe we were smaller.')),
      ...buttons);
    if (!packed) targets.append(el('span', { class:'band-poster', text:L('BAL','DANCE') }));
    for (const [key,label,action,,x,y,w,h] of options) {
      // After loading, only the mixing desk is in the shot facing the stage.
      if (packed && key !== 'mix') continue;
      const spot = el('button', { class:'band-point', title:label, onClick:action, style:{
        left:'clamp(22px, '+x+'%, 100% - 22px)', top:y+'%', width:w+'%', height:h+'%',
      } });
      spot.setAttribute('aria-label',label);
      targets.append(spot);
    }
    const selected = current === 'take' ? 'mix' : current === 'packed' ? 'rack' : current === 'dance' ? 'poster' : current;
    buttons.find(button => button.dataset.station === selected)?.focus({ preventScroll: true });
  }
  function poster() {
    const state = app.state!;
    app.state = remember(state, 'poster');
    if (app.state !== state) app.save();
    audio.play('letter_fold');
    const sequence = el('ol', { class:'hall-sequence' }, order.map(i => {
      const item = el('li', { text: color[i] });
      item.style.setProperty('--bulb', lenses[i]![2]);
      return item;
    }));
    const slip = bandButton(danceStage(state) === 'hidden' ? L('Le coin rose', 'Pink corner') : L('La plainte', 'Complaint'), unfold);
    slip.dataset.dance = 'unfold';
    const rackButton = bandButton(lights, rack);
    page('poster', flyer, el('div', { class: 'band-flyer' }, [
      el('small', {text:L('COMITÉ DES FÊTES','VILLAGE COMMITTEE')}),
      el('h3', {text:L('Grand bal','Village dance')}),
      el('b', {text:L('Samedi · 21 h','Saturday · 9 pm')}),
      note(L('« Les quatre d’avant. Enfin, les deux qui restent. »','“All four of us. Well, both of us.”')),
    ]), note(L('Au dos, le test des spots de Gérard.', 'On the back, Gérard’s lighting test.')),
      sequence, el('div', { class:'poster-actions' }, [rackButton, slip]));
    targets.append(el('span', { class:'band-poster', text:L('BAL','DANCE') }));
  }
  function unfold() {
    const state = app.state!;
    const next = readDance(state);
    if (state !== next) { app.state = next; app.save(); }
    audio.play('letter_fold', .7);
    const found = remembers(next, 'fair');
    const stillHere = danceStage(next) === 'read';
    const sheet = el('div', { class:'dance-paper' }, [
      el('div', { class:'fair-complaint' }, [
        el('b', { text:L('Saint-Jean · 2009', 'Midsummer · 2009') }),
        el('span', { text:L('Réclamation n° 1', 'Complaint no. 1') }),
        el('em', { text:L('… Vous avez débranché.', '… You pulled the plug.') }),
        el('em', { class:'fair-name', text:L('Votre voisin', 'Your neighbour') }),
        el('div', { class:'fair-count' }, Array.from({length:14}, () => el('i'))),
        el('strong', { text:L('Sans suite', 'No action taken') }),
        stillHere ? el('div', { class:'stub-corner' }) : null,
      ]),
    ]);
    const back = bandButton(L('Revoir l’affiche','Back to the poster'), poster);
    const turn = bandButton(L('Déplier le billet rose','Unfold the pink ticket'), ticket);
    turn.dataset.dance = 'turn';
    page('dance', complaint,
      note(found ? L('La seule plainte du bal de 2009. Elle était punaisée derrière l’affiche.', 'The one complaint from the 2009 dance. Pinned behind the poster.')
        : L('Derrière l’affiche de samedi, une réclamation pliée en quatre. Saint-Jean 2009.', 'A complaint folded into quarters behind Saturday’s poster. Midsummer 2009.')),
      el('blockquote', {text:L('« J’ai mis toute la soirée à inviter la fille à la marguerite. Elle m’a tendu la main. Vous avez débranché. »',
        '“It took me all evening to ask the girl with the daisy to dance. She held out her hand. You pulled the plug.”')}),
      note(L('Signé « Votre voisin ». Quatorze petits traits sous la signature.', 'Signed “Your neighbour”. Fourteen little strokes beneath the signature.')),
      stillHere ? turn : back);
    scene.append(sheet);
  }
  function ticket() {
    const live = app.state!.day <= BOSS_NIGHT.mail;
    const take = bandButton(L('Le porter à la poste', 'Take it to the post office'), () => {
      const state = app.state!;
      const next = takeDance(state);
      if (next === state) return;
      app.state = next;
      app.save();
      audio.play('letter_fold', .65);
      page('dance', complaint,
        note(L('Le billet dépasse de ta poche. Tu le pousses du pouce pour ne pas froisser la fleur.',
          'The ticket sticks out of your pocket. You tuck it in with your thumb, careful of the petals.')),
        note(L('Passe voir la Factrice à la poste avant jeudi soir.', 'Catch the Mail Carrier at the post office before Thursday night.')),
        bandButton(L('Revenir dans la salle', 'Back to the hall'), overview));
    });
    take.dataset.dance = 'take';
    audio.play('letter_fold', .48);
    page('dance', complaint,
      note(L('Un mot au crayon daté de dimanche matin. « Hugo, vous lui donnerez ? La dame à la marguerite, tournée B. » Le Tondeur écrit ses B à l’envers.',
        'A pencil note dated Sunday morning. “Hugo, will you give her this? The lady with the daisy, Round B.” The Mower writes his Bs backwards.')),
      note(live ? L('Il reste une place au dos pour sa réponse.', 'There’s room on the back for her answer.')
        : L('J’aurais pu passer à la poste jeudi. À cette heure-ci, il n’y a plus personne au guichet.', 'I could have gone to the post office on Thursday. There’s nobody behind the counter now.')),
      ...(live ? [take] : []), bandButton(L('Le laisser sous la punaise', 'Leave it under the pin'), overview));
    scene.append(el('div', { class:'dance-paper' }, [danceTicket()]));
  }
  function rack() {
    if (remembers(app.state!, 'lights')) {
      page('packed', lights, note(L('Les quatre spots sont dans le break.', 'All four lamps are in the wagon.')),
        bandButton(L('Reculer', 'Step back'), overview));
      return;
    }
    const status = note('');
    status.setAttribute('role','status');
    const bulbs = el('div', { class: 'band-lamps' });
    const pack = bandButton(L('Charger le portique', 'Load the rig')+' · '+durationLabel(HALL_HOURS.lights), () => {
      if (count === order.length && commit('lights')) {
        audio.play('door');
        rack();
      }
    });
    const clue = bandButton(remembers(app.state!, 'poster') ? L('Revoir l’ordre', 'Check the order') : flyer, poster);
    page('rack', lights, status, bulbs, clue, pack);
    const enough = forecast('lights');
    const switches = color.map((text, i) => {
      const [x,y,tint] = lenses[i]!;
      const press = () => {
        if (count === order.length) return;
        const correct = order[count] === i;
        count = correct ? count + 1 : 0;
        audio.play(correct ? 'click' : 'deny');
        draw(!correct);
      };
      const lens = el('button', { class:'hall-lens', title:text, onClick:press, style:{left:x+'%',top:y+'%'} });
      lens.setAttribute('aria-label', text);
      const bulb = bandButton(text, press);
      for (const button of [lens,bulb]) button.style.setProperty('--bulb', tint);
      targets.append(lens);
      bulbs.append(bulb);
      return { lens, bulb };
    });
    function draw(tripped = false) {
      spill.replaceChildren();
      switches.forEach(({lens,bulb}, i) => {
        const step = order.findIndex(index => index === i);
        const lit = step < count;
        for (const button of [lens,bulb]) {
          button.classList.toggle('lit', lit);
          button.setAttribute('aria-pressed', String(lit));
          button.setAttribute('aria-disabled', String(count === order.length));
        }
        lens.textContent = lit ? String(step + 1) : '';
        if (!lit) return;
        const [x,y,tint] = lenses[i]!;
        spill.append(el('span', {style:{left:x+'%', top:y+'%', color:tint}}));
      });
      pack.disabled = count < order.length || !enough;
      status.textContent = count + '/' + order.length + ' · ' + (tripped
        ? L('Le relais saute. Reprends au début.', 'Relay tripped. Start again.')
        : count < order.length ? L('Ordre de test au dos de l’affiche.', 'Test order on the back of the poster.')
        : enough ? L('Ça rentre tout juste dans le break.', 'Just enough room in the wagon.')
        : L('Trop tard pour charger.', 'Too late to load.'));
      status.classList.toggle('hot', tripped);
    }
    draw();
    switches[order[count - 1] ?? 0]?.bulb.focus({preventScroll:true});
  }
  function consoleView() {
    const replay = remembers(app.state!, 'mix');
    const strips = el('div', { class:'band-strips' });
    const meter = note('');
    meter.setAttribute('role','status');
    const normalLabel = replay ? L('Réécouter la bande', 'Play the tape again')
      : L('Enregistrer', 'Record') + ' · ' + durationLabel(HALL_HOURS.mix);
    const check = bandButton(normalLabel, () => {
      const result = checkMix(levels);
      if (result === 'unbalanced') {
        meter.textContent = L('Prise manquée. Aucun temps perdu.', 'Off the marks. No time lost.');
        return;
      }
      if (result === 'feedback') {
        if (!commit('feedback')) return;
        audio.play('groan');
        image.classList.add('dark');
        page('feedback', L('Larsen', 'Feedback'), name(L('La porte du fond tremble', 'The back door shakes')),
          note(L('Une demi-heure sous la scène. Ils campent encore à la porte. La salle est perdue pour aujourd’hui.',
            'Half an hour under the stage. They’re still at the door. The hall is off limits for today.')),
          bandButton(L('Filer','Get out'),()=>dialog.close()));
        return;
      }
      if (replay || commit('mix')) {
        // Leave the three stems running under the count-in, until he steps away.
        const words = el('blockquote',{text: S().voice.vo_band_rehearse});
        const back = bandButton(L('Reculer', 'Step back'), overview);
        section = body.dataset.section = 'take';
        heading.textContent = L('Prise 4 · 2009', 'Take 4 · 2009');
        pane.replaceChildren(words, note(L('J’avais oublié sa voix sur la bande. Je la garde.', 'I’d forgotten his voice was on the tape. I’ll keep it.')), back);
        forecast();
        speakIn(words,'vo_band_rehearse');
        back.focus({preventScroll:true});
      }
    });
    function adjust() {
      const hot = checkMix(levels) === 'feedback';
      check.disabled = !forecast(hot ? 'feedback' : replay ? undefined : 'mix');
      check.textContent = hot ? L('Forcer la prise', 'Record anyway') + ' · ' + durationLabel(HALL_HOURS.feedback) : normalLabel;
      meter.textContent = check.disabled ? L('Garde le temps du retour.', 'Save time for the drive home.')
        : hot ? L('Larsen · Bruit +', 'Feedback · Noise +') + FAILED_ATTEMPT_NOISE + L(' · Salle fermée pour la journée', ' · Hall closes for today')
        : L('Aligne les curseurs sur les traits de crayon.', 'Line up the faders with the pencil marks.');
      meter.classList.toggle('hot', hot);
      strips.classList.toggle('hot', hot);
    }
    const names = [L('Batterie','Drums'),L('Basse','Bass'),L('Guitare','Guitar')];
    names.forEach((label,i)=>{
      const slider = el('input');
      slider.type='range'; slider.min='0'; slider.max='5'; slider.value=String(levels[i]);
      slider.setAttribute('aria-label', label);
      const marked = MIX[i]!;
      const value = el('output');
      const strip = el('label', {}, [el('span', {}, [label, el('i')]), slider, value]);
      function displayLevel() {
        const match = levels[i] === marked;
        slider.setAttribute('aria-valuetext', slider.value + (match ? L(' au trait',' at the mark') : ''));
        strip.style.setProperty('--level', (Number(slider.value) * 20) + '%');
        strip.classList.toggle('over', slider.value === slider.max);
        strip.classList.toggle('at-mark', match);
        value.value = slider.value;
      }
      displayLevel();
      slider.oninput = () => {
        levels[i]=Number(slider.value);
        displayLevel();
        adjust();
        sound.mix(levels);
      };
      strip.style.setProperty('--mark', (marked*20)+'%');
      strips.append(strip);
    });
    page('mix', board, meter, strips, check);
    adjust();
    audio.setMusic('none');
    const sound = audio.rehearsal([drums,bass,guitar]);
    sound.mix(levels);
    stop = () => {
      sound.stop();
      audio.setMusic(app.state!.day === MIGRATION_NIGHT ? 'none' : 'day');
    };
  }
  overview();
}
