import { answerIncident, decision, incidentIds, incidents, offers, today, type Answer, type Incident } from '../core/week';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { costLine } from './common';
import './week.css';

type Story = [plate: string, title: string, scene: string, clue: string, help: string, keep: string, helped: string, kept: string];
const story = (id: Incident): Story => {
  const stories: Record<Incident,Story> = {
    visitor: ['plate_return', L('Le visiteur','The visitor'),
      L('Un homme frappe au volet. « Je peux dormir dans le bois. Je voudrais juste attendre le jour ici. »',
        'A man taps on the shutter. “I can sleep in the woods. Just let me wait for daylight here.”'),
      L('Il porte le brassard des patrouilles du mardi. Une caisse de planches à ses pieds.',
        'He wears the Tuesday patrol armband. A crate of planks sits at his feet.'),
      L('Faire un lit dans la grange','Make a bed in the barn'), L('Garder la caisse, fermer la porte','Keep the crate and lock up'),
      L('Mardi, sa patrouille laissera passer le break chargé.', 'His patrol will wave the loaded wagon through on Tuesday.'),
      L('La caisse fait deux planches. Les pas se perdent dans la haie.', 'The crate makes two planks. Footsteps fade into the hedge.')],
    parcel: ['plate_loc_post', L('Pas le bon numéro','Wrong number'),
      L('Un paquet grésille derrière la boîte aux lettres. Le 9 ressemble à un 6.', 'A parcel hums behind the letterbox. The 9 looks like a 6.'),
      L('Le cachet indique le hameau derrière le mur. La Factrice a tracé un passage au crayon.',
        'The postmark names the hamlet behind the wall. The Mail Carrier pencilled in a path.'),
      L('Rapporter le colis à pied','Deliver it on foot'), L('Récupérer la batterie','Salvage the battery'),
      L('La Factrice a montré le raccourci de sa tournée. Il évite la fourche du samedi.', 'The Mail Carrier showed me her shortcut. It bypasses Saturday’s fork.'),
      L('Une batterie encore tiède. Le destinataire attend toujours.', 'One warm battery. Someone is still waiting for it.')],
    tow: ['plate_loc_garage',L('La dépanneuse','The tow truck'),
      L('Gérard est en panne au virage. « T’as déjà dépanné une dépanneuse, toi ? »', 'Gérard is stranded on the bend. “Ever towed a tow truck?”'),
      L('La courroie a sauté. Sa caisse de ressorts est ouverte. Un vieux pare-chocs traîne sur le bas-côté.',
        'The belt has slipped. His box of springs is open. An old bumper lies on the verge.'),
      L('Remettre la courroie','Refit the belt'),L('Démonter le pare-chocs','Strip the bumper'),
      L('Il laisse un ressort et reprend sa tournée habituelle. Atelier ouvert avant 14 h.', 'He left a spring. Back on his usual schedule, at the bench before 2 pm.'),
      L('Deux ferrailles. Gérard reste au virage toute la journée. L’atelier est vide.', 'Two pieces of scrap. Gérard is stuck on the bend all day. Nobody at the workshop.')],
    fuse: ['plate_control_room',L('La panne','The blackout'),
      L('La sirène du chenil se tait. Dans la cour du voisin, trois laisses se tendent.', 'The kennel alarm goes quiet. Three leads pull tight next door.'),
      L('Le minuteur du portail tient sur un fil. Une batterie alimente encore le relais.', 'The gate timer hangs by a thread. A battery still powers the relay.'),
      L('Recâbler la minuterie','Rewire the timer'),L('Déposer la batterie','Take the battery'),
      L('Le loquet retient les trois premiers chiens douze secondes de plus ce soir.', 'The latch will hold the first three dogs for twelve extra seconds tonight.'),
      L('La batterie est au sec. Les chiens partiront dès l’ouverture du portail.', 'The battery is dry. The dogs will be out as soon as the gate opens.')],
    toll: ['plate_roadblock',L('Le laissez-passer','The pass'),
      L('Le Comité refait le barrage. « Deux planches et on oublie ton coffre. »','The committee is rebuilding the roadblock. “Two planks and we forget about your boot.”'),
      L('Deux dates sur le bon. Jeudi, libre passage. Samedi, file prioritaire.', 'Two dates on the pass. Thursday, free passage. Saturday, priority lane.'),
      L('Fournir deux planches','Supply two planks'),L('Reprendre le fil de la clôture','Reclaim the fence wire'),
      L('Jeudi, le coffre passe sans contrôle. Samedi, huit minutes gagnées. Une rancune reste une rancune.',
        'No road stops on Thursday. Eight minutes saved on Saturday. A grudge still stands.'),
      L('Du fil pour la maison. Le Comité replie le bon.', 'Wire for the house. The committee folds up the pass.')],
    tracks: ['plate_drive_road',L('Les empreintes','The tracks'),
      L('La tête de la migration a quitté la route. Six traces de course dans la boue.', 'The front of the migration left the road. Six sets of running tracks in the mud.'),
      L('Le portillon ouvert donne sur le verger. Fermé, il les enverrait vers la grange. La foule reste au portail.', 'The open wicket leads to the orchard. Close it and they turn for the barn. The crowd still heads for the gate.'),
      L('Fermer le portillon','Close the wicket'),L('Prendre la traverse','Salvage the crossbar'),
      L('Six coureurs à la grange dès la première vague.', 'Six runners at the barn in the first wave.'),
      L('Les six premiers coureurs viendront du verger. Une planche récupérée.', 'The first six runners will come from the orchard. One plank salvaged.')],
    rail: ['plate_drive_cabin',L('La clé du dépôt','The depot key'),
      L('Un cheminot appelle depuis la cabine d’aiguillage. La porte est coincée.', 'A railwayman is calling from the signal box. The door is jammed.'),
      L('Par la vitre, un trousseau marqué « Les Pins ». Une grille de fer à côté du levier.', 'Through the glass, a key ring marked “The Pines”. An iron grate by the lever.'),
      L('Dégager la porte','Free the door'),L('Emporter la grille','Take the grate'),
      L('Le cheminot laisse la clé. Samedi, la voie de service sera ouverte même sans Marcel.', 'He left the key. On Saturday the service road opens even without Marcel.'),
      L('Deux ferrailles. Il faudra encore un cheminot pour ouvrir la voie.', 'Two pieces of scrap. We’ll still need a railwayman to unlock the gate.')],
    flood: ['plate_orchard_fence',L('La crue','High water'),
      L('Le fossé déborde. Au loin, les chiens cherchent un passage.', 'The ditch is overflowing. In the distance dogs are looking for a way across.'),
      L('Un panneau de tôle bloquerait le gué derrière la maison. Les chiens suivraient le chemin du portail.', 'Sheet metal would block the ford out back. The dogs would follow the lane to the gate.'),
      L('Fermer le gué','Block the ford'),L('Récupérer la passerelle','Strip the footbridge'),
      L('Première vague, quatre chiens au portail.', 'First wave, four dogs at the gate.'),
      L('Deux planches sauvées. Quatre chiens arriveront par l’arrière à la première vague.', 'Two planks salvaged. Four dogs will come round the back in the first wave.')],
  };
  return stories[id];
};

function log(s: GameState) {
  return incidentIds.filter(id => decision(s,id)).sort((a,b) => incidents[a]-incidents[b]);
}

/** A local bulletin on the town station, after the listener has heard the normal news. */
export function villageBulletin(s: GameState) {
  const id = log(s).pop();
  if (!id) return '';
  const row = story(id);
  return row[decision(s,id)==='help' ? 6 : 7];
}

export function weekButton(app: App, refresh: () => void) {
  const state = app.state!;
  const id = today(state);
  const pending = id && !decision(state,id) ? id : undefined;
  if (!pending && !log(state).length) return null;
  const button = el('button', { class: 'btn week-button', data: { incident: pending ?? 'log' },
    text: pending ? '✦  ' + story(pending)[1] : L('Carnet','Week notes'),
    onClick: () => {
      // Reading a clue updates the notebook without rebuilding the yard controls.
      const current = app.state;
      if (!current) return;
      const dialog = el('dialog',{class:'week-paper'});
      const close = el('button',{class:'week-close',text:L('Fermer','Close'), onClick:()=>dialog.close()});
      dialog.addEventListener('keydown',e=>e.stopPropagation());
      dialog.addEventListener('close',()=>{ dialog.remove(); if (app.state !== current) refresh(); else button.focus(); }, {once:true});
      const draw = (s:GameState) => {
        dialog.replaceChildren(el('header',{},[el('b',{text:L('ET SI… ?','WHAT IF…?')}),close]));
        if (pending && !decision(s,pending)) {
          const [plate,name,scene,clue,help,keep] = story(pending);
          const art = assetUrl(plate);
          const reveal = el('button',{class:'week-picture',style:{backgroundImage:art ? 'url("'+art+'")' : ''},
            onClick:()=>{
              audio.play('rummage');
              reveal.disabled=true;
              reveal.replaceChildren(el('span',{text:clue}));
              answers.hidden=false;
            }},[el('span',{text:L('Examiner la scène','Examine the scene')})]);
          const option = (answer:Answer,label:string) => {
            const offer = offers[pending][answer];
            const next = answerIncident(s,pending,answer);
            return el('button',{class:'btn', data:{ answer }, disabled:!next, onClick:()=>{
              if (!next || app.state!==s) return;
              app.state=next;
              app.save();
              audio.play('letter_fold');
              draw(next);
              close.focus();
            }},[label, offer.minutes ? '  ·  '+offer.minutes+' min' : null,
              offer.cost && costLine(offer.cost,s.inventory,'−'), offer.loot && costLine(offer.loot,undefined,'+')]);
          };
          const answers = el('div',{class:'week-answers'},[option('help',help),option('keep',keep)]);
          answers.hidden=true;
          dialog.append(el('h2',{text:name}),el('p',{text:scene}),reveal,answers);
        }
        for(const entry of log(s).reverse()) {
          const row = story(entry);
          dialog.append(el('section',{},[el('b',{text:'0'+incidents[entry]+' / '+row[1]}),el('p',{text:row[decision(s,entry)==='help'?6:7]})]));
        }
      };
      draw(current);
      document.body.append(dialog);
      dialog.showModal();
      audio.play(pending==='visitor'?'vhs_knock':'letter_fold');
    }});
  return button;
}
