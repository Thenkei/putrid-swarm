import { MIGRATION_NIGHT } from '../core/data/waves';
import { checkMix, hallAction, hallOpen, HALL_HOURS, MIX, remember, remembers, type Levels } from '../core/band';
import type { App } from '../engine/app';
import { hush } from '../engine/voice';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { bandButton, bandDialog, illustration, speakIn } from './band-memories';
import type { PlaceThings } from './place-things';
import hall from '../assets/band-hall.webp';
import drums from '../assets/band-kit.mp3';
import bass from '../assets/band-bass.mp3';
import guitar from '../assets/band-guitar.mp3';

export function hallDoor(app: App, things: PlaceThings, refresh: () => void) {
  const state = app.state!;
  const title = L('Salle des fêtes', 'Village hall');
  const label = hallOpen(state) ? L('Pousser la porte', 'Open the door') : state.encounter
    ? L('La dispute bloque le passage.', 'The argument blocks the doorway.')
    : L('Ils attendent encore devant la porte.', 'They’re still by the door.');
  const door = el('button', { class: 'spot', data: { hall:'door' }, disabled: !hallOpen(state),
    onClick: () => openHall(app, title, refresh) }, [
    el('span', { class:'tag' }, [title, el('small', { text:label })]),
    el('b', { class:'band-sign', text:L('BAL', 'DANCE') }),
  ]);
  door.setAttribute('aria-label', title + ' · ' + label);
  things.dress(door, 'dance', false, [[384,82],[505,45],[505,280],[384,310]]);
  return door;
}

function openHall(app: App, title: string, refresh: () => void) {
  if (!hallOpen(app.state!)) return;
  let stop = () => {};
  const { body, dialog } = bandDialog(app, title, () => {
    stop();
    audio.setMusic(app.state!.day === MIGRATION_NIGHT ? 'none' : 'day');
    refresh();
    app.ui.querySelector<HTMLButtonElement>('[data-hall]')?.focus({ preventScroll:true });
  });
  const image = illustration(hall, L('Sous les lampions, trois aiguilles tremblent encore sur la console.', 'Under the lanterns three needles still flicker at the desk.'));
  const pane = el('article');
  const back = bandButton(L('Reculer', 'Step back'), overview);
  const lights = L('Les projecteurs', 'Stage lights');
  const board = L('La table de mixage', 'Mixing desk');
  const flyer = L('Lire l’affiche', 'Read the poster');
  const name = (t: string) => el('h3', { text:t });
  const note = (t: string) => el('p', { text:t });
  const color = [L('Rouge','Red'), L('Vert','Green'), L('Jaune','Yellow'), L('Bleu','Blue')];
  const order = [2,0,3,1];
  // Centres of the four lenses in the hall painting, in the same order as the switches.
  const lenses = [
    [73.4, 54.0, '#ff4832'], [79.2, 55.0, '#69e386'],
    [72.7, 66.5, '#ffc836'], [78.5, 68.2, '#57aaff'],
  ] as const;
  const spill = el('div', { class: 'band-spill' });
  spill.setAttribute('aria-hidden', 'true');
  image.append(spill);
  function commit(action: 'lights'|'mix'|'feedback') {
    const next = hallAction(app.state!, action);
    if (next === app.state) return false;
    app.state = next;
    app.save();
    return true;
  }
  function page(...nodes: HTMLElement[]) {
    hush();
    stop();
    stop = () => {};
    spill.replaceChildren();
    pane.replaceChildren(...nodes);
    body.scrollTop = 0;
    pane.querySelector<HTMLElement>('button:enabled,input')?.focus({ preventScroll: true });
  }
  function overview() {
    image.classList.toggle('packed', remembers(app.state!, 'lights'));
    const today = app.state!.day === 7;
    page(el('small', { text: today ? L('Samedi · Jour du bal', 'Saturday · Dance night') : L('Samedi prochain · 21 h', 'Saturday · 9 pm') }),
      name(title), note(today ? L('Une seule chaise a été dépliée face à la scène. Sur le dossier, ma veste de 2009.', 'A single chair faces the stage. My old jacket from 2009 hangs on the back.')
        : L('La dernière fois, il y avait une scène plus grande. Ou alors on était plus petits.', 'Last time the stage was bigger. Or maybe we were smaller.')),
      bandButton(board, consoleView), bandButton(flyer, poster), bandButton(lights, rack));
  }
  function poster() {
    app.state = remember(app.state!, 'poster');
    app.save();
    audio.play('letter_fold');
    page(el('div', { class: 'band-flyer' }, [
      el('small', {text:L('COMITÉ DES FÊTES','VILLAGE COMMITTEE')}),
      el('h3', {text:L('Grand bal','Village dance')}),
      el('b', {text:L('Samedi · 21 h','Saturday · 9 pm')}),
      note(L('« Les quatre d’avant. Enfin, les deux qui restent. »','“All four of us. Well, both of us.”')),
    ]), note(L('Au dos, le test des spots de Gérard.','On the back, Gérard’s lighting test.')),
      el('strong',{text:order.map(i=>color[i]).join(' · ')}),back);
  }
  function rack() {
    if (remembers(app.state!, 'lights')) return page(name(lights),note(L('Les quatre spots sont dans le break.', 'All four lamps are in the wagon.')),back);
    const line = note(L('Un papier collé au câble. « Ordre de test au dos de l’affiche. G. »', 'A tag on the cable. “Test sequence on the back of the poster. G.”'));
    const bulbs = el('div', { class: 'band-lamps' });
    const pack = bandButton(L('Charger le portique', 'Load the rig')+' · '+durationLabel(HALL_HOURS.lights), () => {
      if (commit('lights')) { audio.play('door'); overview(); }
    });
    let count = 0;
    pack.disabled = true;
    color.forEach((text, i) => {
      const bulb = bandButton(text, () => {
        if (count === order.length) return;
        if (order[count] !== i) {
          count = 0;
          spill.replaceChildren();
          for (const b of bulbs.children) {
            b.classList.remove('lit');
            b.setAttribute('aria-pressed', 'false');
          }
          audio.play('deny');
          line.textContent = L('Le relais saute et revient au début.', 'The relay trips and resets.');
          return;
        }
        bulb.classList.add('lit');
        bulb.setAttribute('aria-pressed', 'true');
        const [x, y, tint] = lenses[i]!;
        const glow = el('span', { style: { left: x + '%', top: y + '%', color: tint } });
        spill.append(glow);
        audio.play('click');
        count++;
        if (count === order.length) {
          pack.disabled = hallAction(app.state!, 'lights') === app.state;
          line.textContent = pack.disabled ? L('La nuit tombera avant le retour.', 'It would be dark before I got back.') :
            L('Les roulettes grincent. Ça rentre tout juste.', 'Squeaky wheels. Just enough room in the back.');
        }
      });
      bulb.style.setProperty('--bulb', lenses[i]![2]);
      bulb.setAttribute('aria-pressed', 'false');
      bulbs.append(bulb);
    });
    page(name(lights),line,bulbs,pack,back);
  }
  function consoleView() {
    const replay = remembers(app.state!, 'mix');
    const levels: Levels = replay ? [...MIX] : [0, 0, 0];
    const strips = el('div', { class:'band-strips' });
    const meter = note(L('Au crayon, trois traits sur les glissières. Au-dessus du rouge, on nous entend jusqu’au lavoir.',
      'Three pencil marks on the faders. Past the red line they’ll hear us at the wash house.'));
    const record = L('Enregistrer', 'Record');
    const normalLabel = replay ? L('Réécouter la bande', 'Play the tape again') : record + ' · ' + durationLabel(HALL_HOURS.mix);
    const check = bandButton(normalLabel, () => {
      const result = checkMix(levels);
      if (result === 'unbalanced') {
        meter.textContent = L('Une piste couvre les autres. Les traits de crayon, c’était notre balance.', 'One track drowns the others. Those pencil marks were our sound check.');
        return;
      }
      if (result === 'feedback') {
        if (!commit('feedback')) return;
        audio.play('groan');
        image.classList.add('dark');
        image.inert = true;
        page(name(L('Larsen', 'Feedback')),note(L('La porte du fond tremble. J’ai passé une demi-heure sous la scène avant de pouvoir regagner la mairie.',
          'The back door shakes. Half an hour under the stage before I could slip back into the town hall.')),bandButton(L('Filer','Get out'),()=>dialog.close()));
        return;
      }
      if (replay || commit('mix')) {
        const words = el('blockquote',{text: S().voice.vo_band_rehearse});
        pane.replaceChildren(name(L('Prise 4 · 2009', 'Take 4 · 2009')), words, note(L('J’avais oublié sa voix sur la bande. Je la garde.', 'I’d forgotten his voice was on the tape. I’ll keep it.')), back);
        speakIn(words,'vo_band_rehearse');
        back.focus({preventScroll:true});
      }
    });
    let sound: ReturnType<typeof audio.rehearsal> | undefined;
    function adjust() {
      const hot = checkMix(levels) === 'feedback';
      const noTime = hot ? hallAction(app.state!, 'feedback') === app.state : !replay && hallAction(app.state!, 'mix') === app.state;
      check.disabled = noTime;
      check.textContent = hot ? record + ' · ' + durationLabel(HALL_HOURS.feedback) : normalLabel;
      meter.textContent = noTime ? L('Pas le temps de rentrer avant la nuit.', 'No time to get home before dark.') :
        hot ? L('Le voyant rouge s’allume. Si je lance la prise, ils vont débarquer. Au moins 30 min à me cacher.', 'The red light is on. If I record now they’ll come. At least 30 min in hiding.') :
        L('Trois traits de crayon. Pas un de plus.', 'Three pencil marks. No more.');
      strips.classList.toggle('hot', hot);
      sound?.mix(levels);
    }
    [L('Batterie','Drums'),L('Basse','Bass'),L('Guitare','Guitar')].forEach((label,i)=>{
      const slider = el('input');
      slider.type='range'; slider.min='0'; slider.max='5'; slider.value=String(levels[i]);
      slider.setAttribute('aria-label', label);
      const marked = MIX[i]!;
      const value = el('output');
      const strip = el('label', {}, [el('span', {}, [label, el('i')]), slider, value]);
      function displayLevel() {
        strip.style.setProperty('--level', (Number(slider.value) * 20) + '%');
        strip.classList.toggle('over', slider.value === slider.max);
        value.value = slider.value;
      }
      displayLevel();
      slider.oninput = () => {
        levels[i]=Number(slider.value);
        slider.setAttribute('aria-valuetext', slider.value + (levels[i] === marked ? L(' au trait',' at the mark') : ''));
        displayLevel();
        adjust();
      };
      strip.style.setProperty('--mark', (marked*20)+'%');
      strips.append(strip);
    });
    page(name(board),meter,strips,check,back);
    if (!replay && hallAction(app.state!, 'mix') === app.state) adjust();
    audio.setMusic('none');
    sound = audio.rehearsal([drums,bass,guitar]);
    sound.mix(levels);
    stop = () => sound?.stop();
  }
  image.append(el('span', {class:'band-poster', text:L('BAL','DANCE')}));
  for (const [x,y,w,h,label,cb] of [[20,77,39,43,board,consoleView],[76,68,19,40,lights,rack],[92,23,9,20,flyer,poster]] as const) {
    const spot = el('button',{ class:'band-point', title:label, onClick:cb, style:{left:x+'%',top:y+'%',width:w+'%',height:h+'%'} });
    spot.setAttribute('aria-label',label);
    image.append(spot);
  }
  body.append(image,pane);
  overview();
}
