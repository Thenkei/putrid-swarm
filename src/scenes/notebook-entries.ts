import { beatSeen, chiefNotebookNotes } from '../core/beats';
import { caseOpened } from '../core/crossbow';
import { parcelBroken, rackParcels, receiptDigit, registerDigit, registerRead } from '../core/crossbow-search';
import { epicFlag } from '../core/epics';
import { BOSS_NIGHT } from '../core/data/locations';
import { garageModel, garageModels } from '../core/garage-ignition';
import { recordJournal } from '../core/journal';
import { stoveEcho } from '../core/stove';
import type { GameState } from '../core/types';
import { line as L, S } from '../engine/i18n';
import trailUrl from '../assets/shed-muddy-trail.webp';
import { observations } from './chapter-observations';
import { needsBothPapers, papers, seenFind, story, type Find } from './find-notes';
import { discoveredEvidence, type EvidencePicture } from './scene-evidence';
import { parcelContent } from './seal-rack';

export interface NotebookEntry { id: string; topic: string; text: string; picture?: EvidencePicture }

export function notebookEntries(state: GameState): NotebookEntry[] {
  const entries: NotebookEntry[] = [];
  const add = (id: string, topic: string, text: string, picture?: EvidencePicture) =>
    entries.push({ id, topic, text, ...(picture && { picture }) });
  add('opening', 'home', L('Si je laisse ce carnet près des clés, je penserai peut-être à le prendre en sortant. Le crayon tient dans la reliure.', 'If I leave this by my keys, maybe I’ll remember to take it when I go out. The pencil fits in the binding.'));
  const report = state.lastNight;
  const dawnWords = {
    held: L('Je suis sorti faire le tour. Les portes ont tenu jusqu’au matin.', 'Went outside to check. The doors held until morning.'),
    breach: L('Il fait assez clair pour voir où ça a cédé. Il va falloir ressortir les outils.', 'Light enough to see where they broke through. I’ll have to get the tools out again.'),
    inside: L('J’ai dû lâcher les écrans et tirer dans la maison. Mes oreilles sifflent encore.', 'Had to leave the screens and fire inside the house. My ears are still ringing.'),
  };
  for (const kind of Object.keys(dawnWords) as (keyof typeof dawnWords)[]) {
    const past = state.journal?.filter(line => line.id.startsWith('dawn.') && line.id.endsWith('.' + kind)) ?? [];
    for (const line of past) add(line.id, 'home', dawnWords[kind]);
    if (report?.survived && kind === (report.indoorKills ? 'inside' : report.breaches ? 'breach' : 'held')) {
      const id = 'dawn.' + report.night + '.' + kind;
      if (!past.some(line => line.id === id)) add(id, 'home', dawnWords[kind]);
    }
  }

  const finds: Record<Find, readonly [string, string, string]> = {
    menu: [L('Punaisée au mur du snack, une page de vieux magazine, de celles dont le cuistot fait ses cornets. Un soldat de dos, un réservoir, un tuyau, une lance, et le feu au bout.', 'Pinned to the snack’s wall, a page from an old magazine, the kind the cook rolls his cones from. A soldier from behind, a tank, a hose, a lance, and fire at the end of it.'),
      L('Réservoir, tuyau, lance. Chez moi : la bouteille de la gazinière et son tuyau. Pour la lance, il faudra fouiller la cuisine. Et le cran où elle crache, c’est le cuistot qui me le rappelle.', 'Tank, hose, lance. At home: the stove’s bottle and its hose. For the lance, the kitchen will have to give something up. And the notch where it spits, the cook is the one reminding me.'),
      L('J’ai plié la page et le dessin ensemble. Ils tiennent dans ma poche.', 'Folded the page and the drawing together. They fit in my pocket.')],
    vhs: [L('Au dos du bordereau, au stylo : « Tournée B. Titulaire absent, remplaçante en service. »', 'Biro on the back of the dispatch slip: “Round B. Regular postman absent, relief on duty.”'),
      L('La jaquette est vide. « Cassette non rendue » sur l’étiquette. Sous le rabat, le facteur a entouré sa sacoche. Je recopie : « Pour ma première cascade, vous me comptez double. »', 'Empty sleeve. “Tape not returned” on the label. The postman circled his satchel under the flap. His words: “For my first stunt, you count me double.”'),
      L('J’ai gardé la jaquette avec son mot. Le bordereau est resté sous la ficelle.', 'Kept the sleeve with his message. Left the slip under the string.')],
    trail: [L('Les deux raies ont le même écart jusqu’au pied de l’établi. Une caisse qu’on a traînée, je pense.', 'The grooves stay the same distance apart all the way to the bench leg. A crate somebody dragged, I think.'),
      L('Quatre doigts et un coussinet. La petite patte tient tout entière dans le pas de la grande. Les griffes vont vers la sortie.', 'Four toes and a pad. The little paw fits right inside the big print. Claws pointing out.'),
      L('J’ai marqué le petit pas à la craie en laissant les griffes bien visibles.', 'Marked the little print in chalk. Left the claw marks clear.')],
    photo: [L('Une addition au crayon. Quelqu’un a posé sa tasse sur les chiffres.', 'A pencilled sum. Somebody put their cup down on the figures.'),
      L('Je reconnais l’éclat de mon cendrier. Il a pris la photo de chez lui ! Au dos : « De chez moi, je vois encore ta fenêtre. Je passe au snack et je rentre avant la nuit. »', 'I know that chip in my ashtray. He took the picture from his place! On the back: “I can still see your window from mine. I’m stopping by the snack counter and I’ll be home before dark.”'),
      L('J’ai emporté le tirage. Le papier quadrillé est encore sous la caisse.', 'Took the photo with me. Left the squared paper under the till.')],
  };
  for (const kind of Object.keys(finds) as Find[]) {
    const seen = seenFind(state, kind);
    if (seen & 1) add(kind + '.first', kind, finds[kind][0], needsBothPapers(kind) && kind !== 'trail' ? { url: papers[kind][0], caption: story(kind).first } : undefined);
    if (seen & 2) add(kind + '.clue', kind, finds[kind][1], kind === 'trail' ? undefined : { url: papers[kind][1], caption: story(kind).second });
    if (kind === 'trail' && seen === 3) add('trail.print', kind, '', { url: trailUrl, caption: L('Sous l’établi', 'Under the bench') });
    if (epicFlag(state, kind)) add(kind + '.kept', kind, finds[kind][2]);
  }
  if (epicFlag(state, 'garageModelRead')) add('garage.model', 'garage', L('Sur le réservoir de Gérard, j’ai lu ', 'On Gérard’s tank I read ') + garageModels[garageModel(state.seed)] + '.');
  garageModels.forEach((model, i) => {
    if ((epicFlag(state, 'garageTracings') & (1 << i)) || epicFlag(state, 'garageTracing') === i + 1)
      add('garage.tracing.' + i, 'garage', L('J’ai décalqué ', 'I traced ') + model + '.');
  });
  if (caseOpened(state)) add('seal.receipt', 'seals', L('Sur le reçu rose au fond de la housse, je distingue « scellé n° ▒', 'On the pink receipt in the case I can make out “seal no. ▒') + receiptDigit(state.seed) + L(' ». Le premier chiffre est gras.', '”. Grease over the first digit.'));
  if (registerRead(state)) add('seal.register', 'seals', L('Cette fois, dans la main courante, je lis « ', 'This time, in the day register, I can read “') + registerDigit(state.seed) + L('▒ ». L’encre a bavé sur le dernier chiffre.', '▒”. Ink has run over the last digit.'));
  rackParcels(state.seed).forEach((parcel, i) => {
    if (parcelBroken(state, i)) add('seal.parcel.' + i, 'seals', L('J’ai ouvert le colis n° ', 'I opened parcel no. ') + parcel.number + '. ' + (parcel.content === 'crossbow' ? L('L’arbalète !', 'The crossbow!') : parcelContent(parcel.content)));
  });
  const visits = {
    mower: L('J’ai compté treize bandes droites. La quatorzième était piétinée. D’habitude, il me l’aurait fait remarquer.', 'I counted thirteen straight stripes. The fourteenth was trampled. Usually he’d have pointed it out.'),
    mechanic: L('Gérard faisait ses comptes debout. Quand il a levé la main de l’établi, j’ai cru qu’il allait tomber.', 'Gérard did his sums standing up. When he took his hand off the bench I thought he’d fall.'),
    mail: L('« Chien. » Un seul mot sur sa feuille de tournée. Elle a remis le coude dessus.', '“Dog.” One word on her route sheet. She put her elbow back over it.'),
    chief: L('Sur le sous-main du Chef, 19 h souligné deux fois. Il a posé sa montre dessus.', 'On the Chief’s blotter, 7 p.m. underlined twice. He set his watch down on it.'),
    mayor: L('Sur sa procuration, à la place du mandataire, il y a mon nom. Elle avait déjà signé.', 'The proxy has my name on it. She’d already signed.'),
  };
  for (const boss of Object.keys(visits) as (keyof typeof visits)[]) {
    if (state.flags[`met:${boss}:${BOSS_NIGHT[boss]}`]) add('visit.' + boss, boss, visits[boss]);
  }
  const chief = chiefNotebookNotes(state, {
    see: L('J’ai reconnu le Chef à sa montre avant de voir son insigne. Il a levé le bras. Les trois derrière lui se sont mis en file.', 'I knew the Chief by his watch before I saw his badge. He raised his arm. The three behind him fell into line.'),
    account: L('Ils restent serrés autour du bouclier. Essayer le projecteur sur lui, ou le filet. Le klaxon peut bien brailler.', 'They bunch up round his shield. Try the floodlight on him, or the net. The horn can blare all it likes.'),
    if: L('Au poste il avait regardé mes mains en parlant du scellé manquant. Ce soir, c’est jusque chez moi qu’il est venu.', 'At the station he looked at my hands when he mentioned the missing seal. Tonight he came all the way to my house.'),
  });
  chief.forEach((words, i) => add('chief.gate.' + i, 'chief', words));
  for (const boss of ['mower', 'mechanic', 'mail', 'mayor'] as const) {
    if (beatSeen(state, `arrival:${boss}`)) add('arrival.' + boss, boss, S().voice[`vo_boss_${boss}`]);
  }
  const pact = epicFlag(state,'moonPact') || (epicFlag(state,'cub') ? 1 : epicFlag(state,'packExit') ? 2 : 0);
  const cameras = [L('Verger', 'Orchard'), L('Grange', 'Barn'), L('Portail', 'Gate')];
  for (const p of state.moonPrints ?? []) {
    const caption = p.camera === 1 && epicFlag(state,'found.cubLine') ? L('L’étendoir','The clothesline') : p.camera === 2 && pact === 1 ? L('Le chêne creux','The hollow oak') : cameras[p.camera]!;
    add('moon.print.' + p.camera, 'moon', '', { url: p.image, caption });
  }
  if (state.moonPrints?.length) add('moon.tail', 'moon', L('Même pointe claire au bout de la queue. Je reconnaîtrais ce petit jusque dans le noir.', 'Same pale tip on the tail. I’d know that cub even in the dark.'));
  if (pact) add('moon.pact.' + pact, 'moon', pact === 1 ? L('Au chêne creux, le petit a retrouvé ses parents. Tous trois ont disparu dans le bois. J’écoute encore.', 'The cub found its parents at the hollow oak. All three disappeared into the woods. I’m still listening.')
    : pact === 2 ? L('Je les ai laissés passer. La meute a gardé ses distances.', 'I let them pass. The pack kept its distance.') : L('Le cri du petit s’est tu sous les racines.', 'The cub fell silent under the roots.'));
  for (const chapter of ['orchard','shed','radio','finale'] as const) {
    const seen = epicFlag(state, chapter + 'Look');
    if (!seen) continue;
    observations(chapter).forEach((point, i) => {
      if (!(seen & (1 << i))) return;
      const url = state.chapterPrints?.[chapter + i];
      add(chapter + '.look.' + i, chapter, point.evidence, url ? { url, caption: '' } : undefined);
    });
  }
  for (const f of discoveredEvidence(state)) add('found.' + f.id, f.page, f.text, f.picture);
  if (state.orchard === 'spared') add('orchard.spared', 'orchard', L('J’ai tapé dans mes mains. Deux oreilles ont filé dans la brume. La caméra quatre remarche.', 'I clapped. Two ears vanished into the mist. Camera four works again.'));
  if (state.orchard === 'maimed') add('orchard.maimed', 'orchard', L('Le câble, je l’ai raccordé avec les dents. Demain il faudra refaire le pansement tout seul.', 'I joined the cable with my teeth. Tomorrow I’ll have to change the dressing on my own.'));
  const shed = {
    freed: L('Une fois debout, il a essuyé ses mains sur son tablier. Il est reparti vers le village à pied.', 'Once he was on his feet he wiped his hands on his apron. He walked back towards the village.'),
    chained: L('J’ai fermé la porte. Penser à lui porter de l’eau demain.', 'I closed the door. Remember to take him water tomorrow.'),
    finished: L('Un seul coup. Ce qui a pris du temps, c’est de creuser derrière la remise.', 'One blow. Digging behind the shed was what took time.'),
    emptied: L('J’ai laissé le courant trop longtemps. À la fin je regardais le mur.', 'I left the current on too long. By the end I was looking at the wall.'),
  };
  if (state.shed !== 'quiet' && state.shed !== 'waiting') add('shed.' + state.shed, 'shed', shed[state.shed]);
  // What he said in front of the page on the snack's wall on day 2, set beside what the baker asked this morning. He concludes nothing.
  if (stoveEcho(state)) add('shed.stoveEcho', 'shed', L('Au jour 2, j’ai dit que ça m’allait, de les griller. Ce matin, l’un d’eux a demandé si sa femme avait fermé le fournil.', 'On day 2 I said grilling them suited me. This morning one of them asked whether his wife had closed the bakery.'));
  if (state.radio.ending) {
    const calls = {
      trusted: L('J’ai donné ma parole au micro. Maintenant je me demande qui sera au portail.', 'Gave my word over the radio. Now I wonder who’ll be at the gate.'),
      bargained: L('Même avec tout ce souffle, on a réussi à marchander. Je me serais cru au marché.', 'Even through all that static we managed to haggle. Just like market day.'),
      lied: L('J’ai menti. C’était plus facile sans voir le visage en face.', 'I lied. Easier when I couldn’t see the face at the other end.'),
      refused: L('J’ai dit non. J’avais encore le pouce sur le bouton quand ça s’est tu.', 'I said no. My thumb was still on the button when it went quiet.'),
      silence: L('J’ai trop attendu pour reprendre le micro. Quand j’ai parlé, il n’y avait plus personne.', 'I waited too long to pick up the mic. When I spoke, nobody was there.'),
      off: L('J’ai coupé le poste. Pour aujourd’hui, ça suffisait.', 'I switched the set off. Enough for today.'),
    };
    add('radio.' + state.radio.ending, 'radio', calls[state.radio.ending]);
  }
  return entries;
}

export const recordDiscoveries = (state: GameState) => recordJournal(state, notebookEntries(state).map(e => e.id));
