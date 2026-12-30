import { weekdayOf } from '../core/calendar';
import { pendingIncident } from '../core/day-rhythm';
import { LOCATIONS } from '../core/data/locations';
import { knowsPostalRoute, PASS_SAVING } from '../core/escape';
import { clockLabel, roundTripHours } from '../core/game';
import { mechanicAtBench } from '../core/mechanic-hours';
import { RESOURCE_IDS, type GameState } from '../core/types';
import { approachCounts, watchFor } from '../core/watch';
import { answerIncident, decision, incidentIds, incidents, offers, today, tonightPlan, wavedThrough, type Answer, type Incident } from '../core/week';
import { missingFor } from '../core/yard';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el, magnified, putAway } from '../engine/dom';
import { durationLabel, line as L, S } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import { costLine } from './common';
import './week.css';

type Story = [inspect: string, title: string, scene: string, clue: string, help: string, keep: string, helped: string, kept: string];
const story = (id: Incident): Story => {
  const stories: Record<Incident,Story> = {
    visitor: [L('Examiner le brassard', 'Inspect the armband'), L('Le visiteur','The visitor'),
      L('Un homme frappe au volet. « J’ai dormi dans le bois. En me réveillant, j’avais des feuilles sur moi. Quelqu’un m’avait recouvert. Je peux rester cette nuit ? »',
        'A man taps on the shutter. “I slept in the woods. Woke up under a pile of leaves. Somebody tucked me in. Can I stay tonight?”'),
      L('Il porte le brassard des patrouilles du mardi. Il s’appuie sur une caisse de planches.',
        'He wears the Tuesday patrol armband. He leans on a crate of planks.'),
      L('Faire un lit dans la grange','Make a bed in the barn'), L('Garder la caisse, fermer la porte','Keep the crate and lock up'),
      L('Mardi, sa patrouille laissera passer le break chargé.', 'His patrol will wave the loaded wagon through on Tuesday.'),
      L('La caisse fait deux planches. Les pas se perdent dans la haie.', 'The crate makes two planks. Footsteps fade into the hedge.')],
    parcel: [L('Lire l’étiquette','Read the label'), L('Pas le bon numéro','Wrong number'),
      L('Un paquet grésille derrière la boîte aux lettres. Le 9 ressemble à un 6.', 'A parcel hums behind the letterbox. The 9 looks like a 6.'),
      L('Le cachet indique le hameau derrière le mur. La Factrice a tracé un passage au crayon.',
        'The postmark names the hamlet behind the wall. The Mail Carrier pencilled in a path.'),
      L('Rapporter le colis à pied','Deliver it on foot'), L('Récupérer la batterie','Salvage the battery'),
      L('La Factrice a montré le raccourci de sa tournée. Il évite la fourche du samedi.', 'The Mail Carrier showed me her shortcut. It bypasses Saturday’s fork.'),
      L('Une batterie encore tiède. Le destinataire attend toujours.', 'One warm battery. Someone is still waiting for it.')],
    tow: [L('Examiner le moteur','Check the engine'),L('La dépanneuse','The tow truck'),
      L('Gérard est en panne au virage. « T’as déjà dépanné une dépanneuse, toi ? »', 'Gérard is stranded on the bend. “Ever towed a tow truck?”'),
      L('La courroie a sauté. Sa caisse de ressorts est ouverte. Un vieux pare-chocs traîne sur le bas-côté.',
        'The belt has slipped. His box of springs is open. An old bumper lies on the verge.'),
      L('Remettre la courroie','Refit the belt'),L('Démonter le pare-chocs','Strip the bumper'),
      L('Gérard laisse un ressort et reprend sa tournée. Dès 14 h, il est sur la route.', 'Gérard left a spring and went back to his routine. From 2 pm he’s on the road.'),
      L('Deux ferrailles. Gérard reste au virage toute la journée. L’atelier est vide.', 'Two pieces of scrap. Gérard is stuck on the bend all day. Nobody at the workshop.')],
    fuse: [L('Ouvrir le coffret','Open the box'),L('La panne','The blackout'),
      L('La sirène du chenil se tait. Dans la cour du voisin, trois laisses se tendent.', 'The kennel alarm goes quiet. Three leads pull tight next door.'),
      L('Le fil du minuteur du portail est coupé. Une batterie alimente encore le relais.', 'The wire to the gate timer has snapped. A battery still powers the relay.'),
      L('Recâbler la minuterie','Rewire the timer'),L('Déposer la batterie','Take the battery'),
      L('Mercredi soir, le loquet retient les trois premiers chiens douze secondes de plus.', 'On Wednesday night the latch holds the first three dogs for twelve extra seconds.'),
      L('La batterie est au sec. Les chiens partiront dès l’ouverture du portail.', 'The battery is dry. The dogs will be out as soon as the gate opens.')],
    toll: [L('Lire le bon','Read the pass'),L('Le laissez-passer','The pass'),
      L('Le Comité refait le barrage. « Deux planches et on oublie ton coffre. »','The committee is rebuilding the roadblock. “Two planks and we forget about your boot.”'),
      L('Deux tampons sur le bon. Le coq pour jeudi, le clocher pour samedi.', 'Two stamps on the pass. A rooster for Thursday, a steeple for Saturday.'),
      L('Fournir deux planches','Supply two planks'),L('Reprendre le fil de la clôture','Reclaim the fence wire'),
      L('Jeudi, le coffre passe sans contrôle. Samedi, '+PASS_SAVING+' min gagnées. Une rancune reste une rancune.',
        'No road stops on Thursday. '+PASS_SAVING+' min saved on Saturday. A grudge still stands.'),
      L('Du fil pour la maison. Le Comité replie le bon.', 'Wire for the house. The committee folds up the pass.')],
    tracks: [L('Suivre les traces','Follow the tracks'),L('Les empreintes','The tracks'),
      L('La tête de la migration a quitté la route. Six traces de course dans la boue.', 'The front of the migration left the road. Six sets of running tracks in the mud.'),
      L('Le portillon ouvert donne sur le verger. Fermé, il les enverrait vers la grange. La foule reste au portail.', 'The open wicket leads to the orchard. Close it and they turn for the barn. The crowd still heads for the gate.'),
      L('Fermer le portillon','Close the wicket'),L('Prendre la traverse','Salvage the crossbar'),
      L('Six coureurs à la grange dès la première vague.', 'Six runners at the barn in the first wave.'),
      L('Les six premiers coureurs viendront du verger. Une planche récupérée.', 'The first six runners will come from the orchard. One plank salvaged.')],
    rail: [L('Regarder par la vitre','Look through the window'),L('La clé du dépôt','The depot key'),
      L('Un cheminot appelle depuis la cabine d’aiguillage. La porte est coincée.', 'A railwayman is calling from the signal box. The door is jammed.'),
      L('Au levier, la clé du dépôt. « Marcel, mon collègue, a le double. Il devait me relever à six heures. » La grille est descellée.',
        'The depot key hangs from a lever. “My mate Marcel has the spare. He was due to take over at six.” The window grate is loose.'),
      L('Dégager la porte','Free the door'),L('Emporter la grille','Take the grate'),
      L('Le cheminot laisse la clé. Samedi, la voie de service sera ouverte même sans Marcel.', 'He left the key. On Saturday the service road opens even without Marcel.'),
      L('Deux ferrailles. Il faudra encore un cheminot pour ouvrir la voie.', 'Two pieces of scrap. We’ll still need a railwayman to unlock the gate.')],
    flood: [L('Examiner le gué','Inspect the ford'),L('La crue','High water'),
      L('Le fossé déborde. Au loin, les chiens cherchent un passage.', 'The ditch is overflowing. In the distance dogs are looking for a way across.'),
      L('Un panneau de tôle bloquerait le gué derrière la maison. Les chiens suivraient le chemin du portail.', 'Sheet metal would block the ford out back. The dogs would follow the lane to the gate.'),
      L('Fermer le gué','Block the ford'),L('Récupérer la passerelle','Strip the footbridge'),
      L('Première vague, quatre chiens au portail.', 'First wave, four dogs at the gate.'),
      L('Deux planches sauvées. Quatre chiens arriveront par l’arrière à la première vague.', 'Two planks salvaged. Four dogs will come round the back in the first wave.')],
  };
  return stories[id];
};

// Cells of week-clues.webp, with the point of interest in local percentages.
const photographs: Record<Incident, [tile: number, x: number, y: number]> = {
  visitor: [0,74,37], parcel: [1,62,38], tow: [2,55,67], fuse: [3,40,52],
  toll: [4,34,64], tracks: [5,38,83], rail: [6,65,75], flood: [7,49,33],
};

// Where the photograph is of the very thing Hugo mends or shuts, it is shown so once he has (week.css).
const repaired: readonly Incident[] = ['tow','fuse','tracks'];

export const incidentTitle = (id: Incident) => story(id)[1];

function photograph(id: Incident, mended: boolean) {
  const [tile,x,y] = photographs[id];
  const photo = el('span', { class:'case-photo' }, [
    el('span', { class:'case-print', style:{ backgroundPosition: (tile%2)*100+'% '+Math.floor(tile/2)*100/3+'%' } }),
    mended && repaired.includes(id) && el('span', { class:'case-print case-mended', data:{ mended:id } }),
    el('span', { class:'case-ring', style:{ left:x+'%', top:y+'%' } }),
  ]);
  photo.setAttribute('aria-hidden','true');
  return photo;
}

function log(s: GameState) {
  return incidentIds.filter(id => incidents[id] <= s.day && decision(s,id)).sort((a,b) => incidents[b]-incidents[a]);
}

function result(s: GameState, id: Incident) {
  const row = story(id);
  return row[decision(s,id)==='help' ? 6 : 7];
}

/** Old reports stay in the notebook. "Tonight" on the radio always means tonight. */
export function villageBulletin(s: GameState) {
  const id = today(s);
  if (id && decision(s,id)) return result(s,id);
  if (!wavedThrough(s)) return '';
  return s.day === 3
    ? L('« Patrouille du mardi, laissez passer le break. Hugo a hébergé un des nôtres dimanche. »',
      '“Tuesday patrol, wave the wagon through. Hugo put one of ours up on Sunday.”')
    : L('« Au barrage, laissez passer le break. On a reçu les planches. »',
      '“Let the wagon through the roadblock. We’ve got the planks.”');
}

function prospect(s: GameState, id: Incident, answer: Answer, next: GameState): string {
  const help = answer === 'help';
  const beyondDemo = import.meta.env?.MODE === 'demo' ? L(' (hors démo)', ' (full game)') : '';
  switch (id) {
    case 'visitor':
      return help ? L('Mardi, retour sans barrage', 'Tuesday · no roadblock on return')+beyondDemo
        : L('La patrouille ne me connaît pas', 'The patrol won’t know me');
    case 'parcel':
      if (knowsPostalRoute(s)) return L('Raccourci déjà connu', 'Shortcut already known');
      return help ? L('Samedi, raccourci de la Factrice', 'Saturday · postal shortcut')+beyondDemo
        : L('Le colis reste ici', 'The parcel stays here');
    case 'tow': {
      const garage = LOCATIONS.garage;
      if (next.hoursLeft + 1e-9 < roundTripHours(garage)) return L('Trop tard pour l’aller-retour', 'Too late for a round trip');
      const arrival = next.hoursLeft - garage.travelHours;
      const atBench = mechanicAtBench({ ...next, hoursLeft:arrival });
      return L('Garage à ', 'Garage at ')+clockLabel(arrival)+(atBench
        ? L(' · Gérard sur place', ' · Gérard at his bench') : L(' · Gérard absent', ' · Gérard away'));
    }
    case 'toll':
      return help ? L('Jeudi, passage libre · Samedi, −', 'Thursday, free pass · Saturday, −')+PASS_SAVING+' min'
        : L('Sans laissez-passer', 'No priority pass');
    case 'rail':
      return help ? L('Samedi, voie ouverte sans Marcel', 'Saturday · siding opens without Marcel')
        : L('Marcel devra ouvrir la voie', 'Marcel must unlock the siding');
    case 'fuse':
    case 'tracks':
    case 'flood': {
      const runner = id === 'tracks';
      const pack = tonightPlan(s.day,next).waves[0]?.groups.find(g => g.type === (runner ? 'runner' : 'dog'));
      if (!pack) return '';
      const lane = S().sector[pack.sector];
      const count = pack.count+(runner ? L(' coureurs', ' runners') : L(' chiens', ' dogs'));
      const time = id === 'fuse' ? L(' à ', ' at ')+pack.delay+' s' : '';
      return L('Vague 1 · ', 'Wave 1 · ')+lane+' · '+count+time;
    }
  }
}

function shortage(s: GameState, id: Incident, answer: Answer) {
  const offer = offers[id][answer];
  const missing = missingFor(s.inventory,offer.cost ?? {});
  const part = RESOURCE_IDS.find(k => missing[k]);
  if (part) return S().res[part]+L(' en stock · ', ' in stock · ')+s.inventory[part]+' / '+offer.cost![part];
  const minutes = Math.max(1,Math.ceil((offer.minutes ?? 0)-s.hoursLeft*60));
  return L('Il manque ', 'Short by ')+durationLabel(minutes/60);
}

function price(id: Incident, answer: Answer) {
  const { minutes,cost,loot } = offers[id][answer];
  return el('span',{class:'case-price'},[
    minutes ? durationLabel(minutes/60) : null,
    cost && costLine(cost,undefined,'−'), loot && costLine(loot,undefined,'+'),
  ]);
}

function option(s: GameState, id: Incident, answer: Answer, label: string, commit: (next: GameState) => void) {
  // Forecast both paths from the same immutable state, including paid hedge rigs.
  const next = answerIncident(s,id,answer);
  const rig = watchFor(s,s.day);
  let change = '';
  if (next && rig) {
    const before = approachCounts(s)(rig.sector,rig.kind);
    const after = approachCounts(next)(rig.sector,rig.kind);
    if (after !== before) change = S().night.rig[rig.kind]+' · '+S().sector[rig.sector]+' · '+before+' → '+after+L(' passages',' arrivals');
  }
  return el('button',{
    class:'case-choice', data:{answer}, disabled:!next, onClick:()=>{ if (next) commit(next); },
  },[
    el('b',{text:label}),price(id,answer),
    el('span',{class:'case-impact',text:next ? prospect(s,id,answer,next) : shortage(s,id,answer)}),
    change && el('span',{class:'case-rig',text:change}),
  ]);
}

/** One page from the question to its outcome. What comes later has its place on it from the start, so nothing in it moves. */
function question(s: GameState, id: Incident, commit: (next: GameState) => boolean) {
  const [inspect,name,scene,clue,help,keep] = story(id);
  const detail = el('p',{class:'case-detail',text:clue});
  detail.setAttribute('role','status');
  const decide = (next: GameState) => {
    if (!commit(next)) return;
    page.dataset.entry = id;
    page.classList.add('decided');
    page.classList.toggle('mended',decision(next,id)==='help');
    // Written where the two answers were, in as much room (to the fraction: the card is centred, and would shift).
    foot.style.minHeight = foot.getBoundingClientRect().height / magnified(foot)+'px';
    foot.append(el('div',{class:'case-outcome'},outcome(next,id)));
    putAway(answers);
  };
  const answers = el('div',{class:'week-answers'},[
    option(s,id,'help',help,decide),option(s,id,'keep',keep,decide),
  ]);
  const foot = el('div',{class:'case-foot'},[answers]);
  const picture = el('button',{class:'week-picture',onClick:()=>{
    audio.play('rummage');
    picture.disabled = true;
    page.classList.add('examined');
    // Keep repeated Enter presses off both irreversible actions and the yard shortcuts.
    detail.tabIndex = -1;
    detail.focus({preventScroll:true});
  }},[photograph(id,true),el('span',{class:'case-inspect',text:inspect})]);
  const page = el('div',{class:'case-page'},[
    picture,el('div',{class:'case-copy'},[
      el('h2',{text:name}),el('p',{class:'case-intro',text:scene}),detail,foot,
    ]),
  ]);
  return page;
}

/** What was decided, its price and what came of it. */
function outcome(s: GameState, id: Incident) {
  const row = story(id);
  const answer = decision(s,id)!;
  return [
    el('div',{class:'case-action'},[row[answer==='help'?4:5],price(id,answer)]),
    el('p',{text:result(s,id)}),
  ];
}

function entry(s: GameState, id: Incident) {
  return el('article',{class:'case-entry',data:{entry:id}},[
    photograph(id,decision(s,id)==='help'), el('div',{},[
      el('b',{},[el('span',{text:S().weekday[weekdayOf(incidents[id])]}),' · '+incidentTitle(id)]),
      ...outcome(s,id),
    ]),
  ]);
}

export function weekButton(app: App, refresh: () => void) {
  const state = app.state!;
  const pending = pendingIncident(state);
  if (!pending && !log(state).length) return null;
  const notebook = L('La semaine','Week notes');
  const button = el('button', { class: 'btn week-button', data: { incident: pending ?? 'log' },
    text: pending ? '✦  ' + incidentTitle(pending) : notebook, onClick: open,
  });
  button.setAttribute('aria-haspopup','dialog');
  return button;

  function open() {
    // Checking a camera can change the notebook without rebuilding the yard controls.
    const current = app.state;
    if (!current) return;
    const opener = document.activeElement;
    const dialog = el('dialog',{class:'week-paper case-book'});
    const close = el('button',{class:'week-close',text:L('Fermer','Close'), onClick:()=>closeSoftly(dialog)});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('close',()=>{
      dialog.remove();
      if (app.state !== current) refresh();
      else if (opener instanceof HTMLElement && opener.matches('.yard-mark')) opener.focus({preventScroll:true});
      else button.focus();
    },{once:true});
    const header = el('header');
    const head = (s: GameState, title: string) => {
      dialog.setAttribute('aria-label',title);
      header.replaceChildren(el('b',{text:title}),
        el('span',{text:S().weekday[weekdayOf(s.day)]+' · '+clockLabel(s.hoursLeft)}),close);
    };
    const waiting = pending && !decision(current,pending);
    head(current,waiting ? L('Et si… ?', 'What if…?') : notebook);
    dialog.append(header);
    if (waiting) dialog.append(question(current,pending,next=>{
      if (app.state !== current) return false;
      app.state = next;
      app.save();
      audio.play('letter_fold');
      head(next,notebook);
      close.focus();
      return true;
    }));
    for (const past of log(current)) dialog.append(entry(current,past));
    document.body.append(dialog);
    dialog.showModal();
    audio.play(pending==='visitor'?'vhs_knock':'letter_fold');
  }
}
