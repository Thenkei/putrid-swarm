import { remembers } from '../core/band';
import { snackLead, windowLead } from './find-notes';
import { BOSS_NIGHT, LOCATIONS } from '../core/data/locations';
import { detectorLead } from '../core/dead-channel';
import { flowerAction, FLOWER_HOURS, FLOWERS } from '../core/flowers';
import { danceStage, danceTraceDue } from '../core/last-dance';
import { isUnlocked, knownStash, roundTripHours, visitBudget } from '../core/game';
import { mechanicWhereabouts } from '../core/mechanic-hours';
import { dayPeriod } from '../core/day-rhythm';
import { spareOffered } from '../core/stove';
import { epicFlag } from '../core/epics';
import { hasUnclaimedPlanque } from '../core/planque';
import { isShellPlace, shellLead } from '../core/shell-trail';
import { sirenLead } from '../core/siren';
import { sleeveSeen, tapeLead } from '../core/tape';
import { repairNeed, repairSupplies } from '../core/repair-supplies';
import { LOCATION_IDS, type GameState, type LocationId } from '../core/types';
import { describeCost, line as L, S } from '../engine/i18n';
import { openingNews } from './village-access';

export interface OutingNote {
  place: LocationId;
  words: string;
  /** Existing short reminders on the map pins. The longer sentences stay on paper. */
  pin?: string;
  tag?: string;
  search?: boolean;
}

// Recompute from the campaign on every opening. Following a clue, missing a day or retrying
// a morning needs no extra journal state. Never promise an encounter after the neighbour leaves.
export function outingNotes(state: GameState): OutingNote[] {
  if (state.phase !== 'day' || state.where !== 'home') return [];
  const notes: OutingNote[] = [];
  const { day, flags, hoursLeft } = state;
  const s = S();
  const add = (place: LocationId, words: string, pin?: string, tag?: string, search = false) => {
    const location = LOCATIONS[place];
    if (isUnlocked(location, day))
      notes.push({ place, words, search, ...(pin && { pin }), ...(tag && { tag }) });
  };

  for (const id of LOCATION_IDS) {
    const stash = knownStash(state, id);
    if (!stash) continue;
    const names: Readonly<Record<string, string>> = s.spot[id];
    const spot = names[stash.spot.key];
    const status = stash.unwatched
      ? L('Quelqu’un a pu passer. Vérifier le ruban bleu.', 'Someone may have been through. Check the blue ribbon.')
      : L('Retrouver le ruban bleu.', 'Look for the blue ribbon.');
    add(id, L('Cache · ', 'Stash · ') + spot + '. ' + status, undefined, 'stash', true);
  }
  if (detectorLead(state)) add('hardware', L('La quatre saute. Voir ce qui traîne au comptoir des réparations.', 'Camera four keeps cutting out. Check the repair counter.'), L('Les dépôts, au comptoir', 'Repairs, at the counter'), 'repairs', true);
  const snack = snackLead(state);
  if (snack) add('grocery', snack.words, L('Le snack, au fond', 'The snack, at the back'), 'snack');
  const sill = windowLead(state);
  if (sill) add('grocery', sill.words, L('Sous la caisse', 'Under the till'), 'window');
  if (spareOffered(state) && hoursLeft >= roundTripHours(LOCATIONS.grocery)) add('grocery',
    epicFlag(state, 'grillTalk')
      ? L('D’après le Campeur, la Brocanteuse garde une bouteille de gaz pour le bal.', 'The camper says the dealer is saving a gas bottle for the dance.')
      : L('Sur la porte de l’épicerie, une affiche pour le bal. Une bouteille de gaz en réserve.', 'A poster on the grocery door. One gas bottle set aside for the dance.'),
    L('Bouteille du bal', 'Gas for the dance'), 'spare');
  if (tapeLead(state)) add('post', sleeveSeen(state)
    ? L('J’ai laissé la jaquette sur le chariot. La reprendre.', 'I left the sleeve on the trolley. Go get it.')
    : L('Retrouver la jaquette sur le chariot des colis.', 'Find the sleeve on the parcel trolley.'),
    L('Le chariot des colis', 'The parcel trolley'), 'tape');
  if (sirenLead(state)) add('townhall', L('D’où ils la font sonner, cette sirène ?', 'Where do they switch that siren on?'), s.siren.lead, 'siren', true);

  const dance = danceStage(state);
  const beforeRound = day >= LOCATIONS.townhall.unlockDay && day <= BOSS_NIGHT.mail;
  if (danceTraceDue(state)) add('shed', L('Ça sent l’herbe coupée. Aller voir si le billet est toujours dans la boîte du 12.',
    'Smells of cut grass. See if the ticket is still in the letterbox at stop 12.'), undefined, 'dance');
  if (beforeRound && dance === 'carried') add('post', L('Montrer le billet rose à la Factrice avant jeudi soir.', 'Show the Mail Carrier the pink ticket before Thursday night.'), undefined, 'dance');
  if (beforeRound && dance === 'answered') add('shed', L('Arrêt 12. Glisser sa réponse dans la boîte sous la fenêtre avant la tournée de jeudi soir.',
    'Stop 12. Post her reply under the window before Thursday night’s round.'), undefined, 'dance');
  if (beforeRound && epicFlag(state, 'band.feedback') !== day && (dance === 'read' || (dance === 'hidden' && remembers(state, 'fair'))))
    add('townhall', dance === 'read' ? L('Reprendre le billet rose derrière l’affiche du bal.', 'Pick up the pink ticket behind the dance poster.')
      : L('Une seule plainte en 2009. Regarder derrière l’affiche dans la salle des fêtes.', 'One complaint in 2009. Look behind the poster in the village hall.'), undefined, 'dance');
  else if (day >= 4 && !remembers(state, 'mix') && (day === 7 || remembers(state, 'date') || remembers(state, 'message') || remembers(state, 'fair')))
    add('townhall', L('Les lampions du bal sont encore allumés derrière la mairie.', 'The dance lanterns are still lit behind the town hall.'));
  const flower = flowerAction(state);
  if (flower === 'seen') add('shed', L('Des fleurs devant le cabanon. Qui est passé ?', 'Flowers at the shed. Who’s been there?'));
  if (flower === 'asked') add('post', L('La sacoche sur le vélo. Demander à la Factrice pour les fleurs.', 'Her satchel’s on the bike. Ask the Mail Carrier about the flowers.'));
  if (flower === 'laid' && hoursLeft + 1e-9 >= roundTripHours(LOCATIONS.shed) + FLOWER_HOURS)
    add('shed', L('Rapporter la quatorzième avant jeudi soir. Garder quinze minutes.', 'Bring the fourteenth back by Thursday night. Leave fifteen minutes.'));

  if (day === 1 && !flags['met:mower:1']) add('shed', L('Il râle encore pour mes pneus. Passer voir sa pelouse.', 'He’s still going on about my tyres. Go see his lawn.'));
  if (day === 2 && flags['met:mower:1'] && !flags['met:mower:2']) add('shed', L('Il a laissé une bande de travers. Aller voir si ça va.', 'He left one stripe crooked. Check on him.'));
  if (!flags['met:mechanic:' + day] && mechanicWhereabouts(day, hoursLeft - LOCATIONS.garage.travelHours, flags) === 'bench')
    add('garage', L('Voir Gérard avant 14 h. Il me gardera bien une pièce.', 'Catch Gérard before 2 pm. He might spare a part.'));
  if (day === BOSS_NIGHT.mail && !flags['met:mail:' + day] && flower !== 'asked' && dance !== 'carried')
    add('post', L('La Factrice n’est pas passée. Voir au guichet.', 'No mail today. Check the counter.'));
  if (day === BOSS_NIGHT.chief && !flags['met:chief:' + day])
    add('police', L('Le gyrophare tourne depuis ce matin. Voir si le Chef est là.', 'The blue light’s been going all morning. See if the Chief is in.'));
  if (day === BOSS_NIGHT.mayor && !flags['met:mayor:' + day])
    add('townhall', L('Ils ont mis les chaises pour demain. Demander à la Maire qui va venir.', 'They put the chairs out for tomorrow. Ask the Mayor who’s coming.'));
  if (hasUnclaimedPlanque(state)) add('shed', L('Vérifier l’adresse du Minitel. Il reste un colis.', 'Check the Minitel address. One parcel left.'), s.spot.shed['parcel-cache'], 'parcel', true);
  for (const id of LOCATION_IDS) {
    if (isShellPlace(id) && shellLead(state, id)) add(id, s.shellTrail.lead[id], s.shellTrail.lead[id], 'shells', true);
  }
  const need = repairNeed(state);
  const plan = repairSupplies(state, need);
  if (plan) {
    const names: Readonly<Record<string, string>> = s.spot[plan.place];
    const leads = plan.spots.map(i => names[LOCATIONS[plan.place].spots[i]!.key]).join(', ');
    const wanted = describeCost(need.missing);
    // Keep room for story clues on the small map signs.
    const pin = notes.some(n => n.place === plan.place && n.pin) ? undefined : L('Travaux', 'Repairs');
    add(plan.place, L(`Il me manque ${wanted} pour les travaux. Pistes possibles · ${leads}.`,
      `Still need ${wanted} for repairs. Places to check · ${leads}.`), pin, 'supplies');
  }
  return notes;
}

export function reachableNotes(state: GameState): OutingNote[] {
  return outingNotes(state).filter(note => {
    const place = LOCATIONS[note.place];
    // An opened vice can be emptied for free. It buys no time for the locker or another paid search.
    return note.search ? visitBudget(state, place, 1).paid === 1 : state.hoursLeft + 1e-9 >= roundTripHours(place);
  });
}

export function villageLine(state: GameState): string {
  const period = dayPeriod(state.hoursLeft);
  if (period === 'evening' || period === 'night')
    return L('Les volets se ferment. Garder de quoi rentrer avant la nuit.', 'Shutters are closing. Leave time to get home before dark.');
  if (period === 'afternoon' && mechanicWhereabouts(state.day, state.hoursLeft, state.flags) === 'road')
    return L('Le camion a quitté la cour du garage. La porte est restée ouverte.', 'The tow truck has left the garage. The door is still open.');
  if (period === 'early' || period === 'morning') {
    const opening = openingNews(state);
    if (opening) return opening;
  }
  switch (state.day) {
    case 1: return period === 'noon' ? L('Midi. Il tond encore.', 'Noon. He’s still mowing.')
      : L('Dimanche. La Poste et l’épicerie sont fermées. Le Tondeur a déjà commencé.', 'Sunday. The post office and grocery are shut. The Mower’s already at work.');
    case 2: return L('Une seule bande abîmée, tout au bout. Il doit être furieux.', 'One stripe trampled at the far end. He must be furious.');
    case 3: return L('La trace de la tondeuse traverse la haie. Personne n’a refermé.', 'The mower track cuts through the hedge. Nobody shut the gate.');
    case 4: return L('Les volets de l’épicerie sont cloués. La porte de côté reste ouverte.', 'The grocery windows are boarded up. The side door’s still open.');
    case 5: return L('L’atelier est ouvert. Gérard aurait déjà sorti son camion.', 'The garage is open. Gérard would have had the truck out by now.');
    case 6: return state.flags[FLOWERS.laid]
      ? L('Le courrier vole dans la rue. Les quatorze fleurs tiennent encore.', 'Mail blowing down the road. All fourteen flowers are still there.')
      : L('Le courrier vole dans la rue. Plus personne pour le ramasser.', 'Mail blowing down the road. Nobody left to pick it up.');
    default: return L('La mairie a sorti les chaises. Une par maison.', 'Chairs outside the town hall. One for each house.');
  }
}
