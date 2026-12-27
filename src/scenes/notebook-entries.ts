import { drummerHome, remembers } from '../core/band';
import { signNotes } from '../core/day-signs';
import { signWords } from './day-signs';
import { FLOWERS, type FlowerAction } from '../core/flowers';
import { flowerWords } from './flowers';
import { DANCE, DANCE_TRACE, danceStage } from '../core/last-dance';
import { danceAnswer, danceInvite } from './dance-ticket';
import { beatSeen, chiefNotebookNotes } from '../core/beats';
import { caseOpened } from '../core/crossbow';
import { parcelBroken, rackParcels, receiptDigit, registerDigit, registerRead } from '../core/crossbow-search';
import { detectorEcho, detectorKeptFromChief, detectorLate, detectorNight, detectorReading, hasDetector } from '../core/dead-channel';
import { rangForNobody } from '../core/rattle';
import { epicFlag } from '../core/epics';
import { BOSS_NIGHT } from '../core/data/locations';
import { garageModel, garageModels, garageTracings } from '../core/garage-ignition';
import { recordJournal } from '../core/journal';
import { errandOf } from '../core/shed';
import { stoveEcho } from '../core/stove';
import { tapeEcho, tapeRelief } from '../core/tape';
import { bookRead, boxNoted, gaugeStrayed, hullPocketed, ledgerSetBeside, seizureRead } from '../core/shell-trail';
import type { GameState } from '../core/types';
import { fmt, line as L, S } from '../engine/i18n';
import trailUrl from '../assets/shed-muddy-trail.webp';
import { observations } from './chapter-observations';
import { needsBothPapers, papers, seenFind, story, type Find } from './find-notes';
import { discoveredEvidence, type EvidencePicture } from './scene-evidence';
import { parcelContent } from './seal-rack';
import { radioNote } from './radio-note';

export interface NotebookEntry { id: string; topic: string; text: string; picture?: EvidencePicture; tracing?: number }

export function notebookEntries(state: GameState): NotebookEntry[] {
  const entries: NotebookEntry[] = [];
  const add = (id: string, topic: string, text: string, picture?: EvidencePicture) =>
    entries.push({ id, topic, text, ...(picture && { picture }) });
  for (const { sign, sector } of signNotes(state)) {
    add('yard.' + sign.id, 'home', S().sector[sector] + ' · ' + signWords(sign)[2]);
  }
  add('opening', 'home', L('Si je laisse ce carnet près des clés, je penserai peut-être à le prendre en sortant. Le crayon tient dans la reliure.', 'If I leave this by my keys, maybe I’ll remember to take it when I go out. The pencil fits in the binding.'));
  if (remembers(state, 'box')) add('band.box', 'home', L('Le carton a fait sept ans dans la chambre. Moi aussi.', 'The box spent seven years in that room. So did I.'));
  if (remembers(state, 'message') || remembers(state, 'date')) add('band.date', 'home', L('Samedi, 21 h. Il nous a inscrits au bal. Entrée par la mairie.', 'Saturday, 9 pm. He signed us up for the dance. Go in through the town hall.'));
  if (remembers(state, 'pane')) add('band.pane', 'home', L(
    'Mardi, 6 h 12. Il a fait nos trois coups à la vitre du snack. Quelqu’un a fait le mien. J’ai rembobiné deux fois.',
    'Tuesday, 6:12. He tapped our three knocks on the snack bar window. Someone did mine. I rewound it twice.'));
  if (drummerHome(state) && remembers(state, 'flour')) add('band.flour', 'photo', L(
    'Il en a parlé juste avant de raccrocher. De la farine sur la main, côté rue.',
    'He told me just before hanging up. Flour on that hand, street side.'));
  if (drummerHome(state) && remembers(state, 'dance')) add('band.dance', 'home', L(
    'Il m’a dit « je suis toujours là ». J’ai laissé le combiné contre mon oreille jusqu’à la tonalité.',
    'He said “I’m still here.” I held the receiver to my ear until I got the dial tone.'));
  if (remembers(state, 'fair')) add('band.fair', 'home', L('Saint-Jean 2009. Quarante-trois entrées. Je me rappelle les quarante-trois têtes.', 'Midsummer 2009. Forty-three tickets. I remember all forty-three faces.'));
  if (remembers(state, 'mix')) add('band.mix', 'home', L('Prise 4. Il comptait toujours trop vite.', 'Take 4. He always counted us in too fast.'));
  if (remembers(state, 'lights')) add('band.lights', 'home', L('Quatre spots dans le coffre. Il reste à trouver un public.', 'Four stage lights in the boot. All we need is an audience.'));
  if (remembers(state, 'convoy')) add('band.convoy', 'home', L('Un convoi au pont, paraît-il. Deux voix, deux versions. Personne n’a confirmé.', 'A convoy at the bridge, apparently. Two voices, two stories. No confirmation.'));
  if (epicFlag(state, 'grillTalk')) add('camping.grill', 'menu', L(
    'Le Campeur a compté cinquante silhouettes avant de perdre le compte. Jeudi soir, elles seront au portail. Il a vu une bouteille près du snack.',
    'The camper lost count at fifty. They’ll reach the gate on Thursday evening. He saw a bottle by the snack counter.'));
  if (epicFlag(state, 'spare')) add('camping.spare', 'menu', L(
    'J’ai récupéré la dernière bouteille de la Brocanteuse. On n’ira pas danser cette année.',
    'I got the last bottle from the dealer. No dancing for us this year.'));
  if (state.flags['road:mail']) add('road:mail', 'menu', L(
    'La Factrice a débouché du raccourci derrière le mur pour me prévenir. Ils se regroupent dans le bois derrière chez moi. Le cuistot a laissé un dessin au snack de l’épicerie.',
    'The mail carrier came down the shortcut behind the wall to warn me. They’re gathering in the woods behind my house. The cook left a drawing at the grocery snack counter.'));
  if (state.flags['road:camper']) add('road:camper', 'garage', L(
    'La batterie du Campeur est chez Gérard. Deux coups de klaxon derrière le garage. Lui dire qu’ils sont quittes.',
    'The camper’s battery is at Gérard’s. Two honks round the back. Tell him they’re even.'));
  if (state.flags['road:asked']) add('road:asked', 'garage', L(
    'Le Campeur a oublié un détail. Gérard avait dit « avant quatorze heures ».',
    'The camper left two words out of Gérard’s instructions. “Before two.”'));
  if (state.flags['road:battery']) add('road:battery', 'garage', L(
    'J’ai hérité de la batterie du Campeur. Et de sa facture.', 'I inherited the camper’s battery. And his bill.'));
  for (const action of Object.keys(FLOWERS) as FlowerAction[]) {
    if (state.flags[FLOWERS[action]]) add(FLOWERS[action], action === 'asked' ? 'mail' : 'mower', flowerWords(action));
  }
  if (state.flags[DANCE.read]) add(DANCE.read, 'mower', L(
    'Saint-Jean 2009. La fille à la marguerite lui avait tendu la main. J’ai débranché l’ampli. J’avais le dernier bus à prendre.',
    'Midsummer 2009. The girl with the daisy held out her hand to him. I unplugged the amp. I had a bus to catch.'));
  if (state.flags[DANCE.carried]) add(DANCE.carried, 'mail', L(
    'Sur le billet rose de samedi, il lui demande « ' + danceInvite() + ' » Le montrer à la Factrice.',
    'On the pink ticket for Saturday he asks her “' + danceInvite() + '” Show it to the Mail Carrier.'));
  if (state.flags[DANCE.answered]) add(DANCE.answered, 'mail', L(
    'Sa réponse à l’encre bleue. « ' + danceAnswer() + ' » Elle m’a fait promettre de jouer jusqu’au bout.',
    'Her reply in blue ink. “' + danceAnswer() + '” She made me promise to play the whole song.'));
  if (state.flags[DANCE.posted]) add(DANCE.posted, 'mower', L(
    'Arrêt 12. J’ai glissé le billet dans sa boîte. Sous la fenêtre, à la craie, il avait dessiné les pas.',
    'Stop 12. I put the ticket in his letterbox. He’d chalked the steps on the paving stones under the window.'));
  const pastCounter = state.day > BOSS_NIGHT.mail || (state.day === BOSS_NIGHT.mail && state.phase !== 'day');
  if (state.flags[DANCE_TRACE]) add(DANCE_TRACE, 'mower', L(
    'Le billet a disparu. À l’abribus, j’ai posé ma main sur la trace verte. Il me manque une phalange à chaque doigt pour faire sa taille.',
    'The ticket’s gone. At the bus stop I put my hand over the green print. His fingers are a knuckle longer than mine.'));
  if (pastCounter && beatSeen(state, 'arrival:mail') && danceStage(state) === 'answered') add('dance:late', 'mail', L(
    'Elle m’a tendu la main au portail. En fouillant dans ma poche, j’ai trouvé son « oui ».',
    'She held out her hand at the gate. I reached into my pocket and found her “yes”.'));
  if (state.flags['roof:damage']) add('refuge.roof', 'home', L(
    'Le premier trou, je l’ai repéré depuis mon lit. Je voyais la Grande Ourse. J’ai monté la bâche du break.',
    'I spotted the first hole from bed. I could see the Big Dipper. I hauled the tarp up from the car.'));
  if (state.day >= 5) add('refuge.pillow', 'home', L(
    'J’ai descendu mon oreiller. C’est idiot, je l’ai posé sur la chaise et je lui ai dit bonne nuit.',
    'I brought my pillow downstairs. Stupid thing is, I put it on the chair and wished it good night.'));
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
      // The back of the sleeve is the clue of the night's last picture: four stills, so nothing comes after the garage but one.
      L('J’ai gardé la jaquette avec son mot. Le bordereau est resté sous la ficelle. Au dos, quatre vignettes : les halles, le cinéma, le dessous des rails, le garage. La cinquième est arrachée. Ce soir, avant qu’ils arrivent, je regarde le film.', 'Kept the sleeve with his message. Left the slip under the string. On the back, four stills: the market hall, the cinema, under the tracks, the garage. The fifth is torn off. Tonight, before they come, I watch the film.')],
    trail: [L('Les deux raies ont le même écart jusqu’au pied de l’établi. Une caisse qu’on a traînée, je pense.', 'The grooves stay the same distance apart all the way to the bench leg. A crate somebody dragged, I think.'),
      L('Quatre doigts et un coussinet. La petite patte tient tout entière dans le pas de la grande. Les griffes vont vers la sortie.', 'Four toes and a pad. The little paw fits right inside the big print. Claws pointing out.'),
      L('J’ai marqué le petit pas à la craie en laissant les griffes bien visibles.', 'Marked the little print in chalk. Left the claw marks clear.')],
    photo: [L('À la caisse du snack. Trois traces sur la vitre, et une quatrième, blanche, à l’extérieur.', 'By the snack bar till. Three marks on the glass and a fourth, white, on the outside.'),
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
    if (garageTracings(state) & (1 << i)) entries.push({
      id: 'garage.tracing.' + i, topic: 'garage', tracing: i, text: L('J’ai décalqué ', 'I traced ') + model + '.',
    });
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
  // His detector, under his name from the day it left the hardware shop's counter (core/dead-channel.ts): what the tag
  // said, what the night of the dark camera made of it or that it came too late for it, the number the baker gives,
  // and, once he has come to the gate, the promise of the day it was taken.
  if (hasDetector(state)) add('detector.note', 'chief', L('Le détecteur de mouvement du Chef, pris dans sa mallette à la quincaillerie. Sur l’étiquette : “S’éteint au bout de dix secondes. Prêt jeudi.” Je l’ai rallumé. Dix secondes, pas mieux.', 'The Chief’s motion detector, taken from its case at the hardware shop. On the tag: “Goes off after ten seconds. Ready Thursday.” I got it going again. Ten seconds, no better.'));
  if (detectorLate(state)) add('detector.late', 'chief', L('Le détecteur du Chef, récupéré trop tard : la quatre remarche, plus rien ne coupe. Dix secondes qui ne serviront à personne. Il est sur le bureau quand même.', 'The Chief’s detector, fetched too late: number four works again, nothing cuts out any more. Ten seconds that will be no use to anyone. It is on the desk all the same.'));
  const scanNight = detectorNight(state);
  if (scanNight) add('detector.night.' + scanNight, 'chief', scanNight === 'used'
    ? L('Nuit 2. La quatre a coupé. Le détecteur du Chef a donné ses dix secondes côté verger, et mangé une batterie. Il est resté sur le bureau. Il n’est toujours pas à moi.', 'Night 2. Number four cut out. The Chief’s detector gave its ten seconds on the orchard side, and ate a battery. It stayed on the desk. It still isn’t mine.')
    : L('Nuit 2. La quatre a coupé, et le détecteur du Chef est resté éteint sur le bureau. Il n’est toujours pas à moi.', 'Night 2. Number four cut out, and the Chief’s detector stayed off on the desk. It still isn’t mine.'));
  const closest = scanNight === 'used' ? detectorReading(state) : undefined;
  if (closest !== undefined) add('detector.reading', 'chief', closest === null
    ? L('Pas un bip. J’ai dépensé une batterie pour écouter le silence.', 'Not a peep. I spent a battery listening to the quiet.')
    : closest === 0 ? L('Ça a bipé jusque contre la porte du verger.', 'It beeped right up against the orchard door.')
    : fmt(L('Au plus près, le truc qui bougeait était à {n} {n:case|cases} de la porte du verger.',
      'At its closest, whatever was moving was {n} {n:cell|cells} from the orchard door.'), { n: closest }));
  // Two sentences side by side, like the stove's echo: he concludes nothing.
  if (detectorEcho(state)) add('detector.eleven', 'chief', L('Le boulanger dit que le Chef comptait jusqu’à onze avant de siffler. Son détecteur s’éteint à dix.', 'The baker says the Chief counted to eleven before he whistled. His detector goes off at ten.'));
  if (chief.length > 0 && detectorKeptFromChief(state)) add('chief.gate.detector', 'chief', L('Son détecteur est toujours sur mon bureau. J’avais dit que je le rapporterais.', 'His detector is still on my desk. I said I would take it back.'));
  // The shells' trail, on a page of its own (core/shell-trail.ts): the hull, the sales book, the wrong box, his own
  // line in the book, the Chief's seizure, and the two papers the dawn of day 5 sets side by side.
  const shells = S().shellTrail;
  if (hullPocketed(state)) add('shells.hull', 'shells', shells.hull.note);
  if (bookRead(state)) add('shells.book', 'shells', shells.book.note);
  if (gaugeStrayed(state)) add('shells.gauge', 'shells', shells.gauge.wrongNote);
  if (boxNoted(state)) add('shells.noted', 'shells', shells.book.noted);
  if (seizureRead(state)) add('shells.seized', 'shells', shells.register.note);
  // The slip is nailed up for a dawn and a day: once written, the line stays in the notebook.
  if (ledgerSetBeside(state) || state.journal?.some(line => line.id === 'shells.ledger')) add('shells.ledger', 'shells', shells.garage.note);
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
  // After the rabbit, for whoever strung the wire at ankle height: the one line that ties the tins to it (core/rattle.ts).
  if ((state.orchard === 'spared' || state.orchard === 'maimed') && rangForNobody(state)) add('rattle.rabbit', 'orchard', L('Le fil à la cheville, la boîte qui sonne pour personne. C’était donc toi.', 'The wire at the ankle, the tin ringing for nobody. So it was you.'));
  if (state.orchard === 'maimed') add('orchard.maimed', 'orchard', L('Le câble, je l’ai raccordé avec les dents. Demain il faudra refaire le pansement tout seul.', 'I joined the cable with my teeth. Tomorrow I’ll have to change the dressing on my own.'));
  const shed = {
    freed: L('Une fois debout, il a essuyé ses mains sur son tablier. Il est reparti vers le village à pied.', 'Once he was on his feet he wiped his hands on his apron. He walked back towards the village.'),
    chained: L('J’ai fermé la porte. Penser à lui porter de l’eau demain.', 'I closed the door. Remember to take him water tomorrow.'),
    finished: L('Un seul coup. Ce qui a pris du temps, c’est de creuser derrière la remise.', 'One blow. Digging behind the shed was what took time.'),
    emptied: L('J’ai laissé le courant trop longtemps. À la fin je regardais le mur.', 'I left the current on too long. By the end I was looking at the wall.'),
  };
  if (epicFlag(state, 'fourthKnock')) add('shed.fourth', 'shed', L(
    'J’ai tapé trois fois. Son ongle a fait le quatrième. Quand on séchait l’école, il nous laissait répéter derrière le fournil. Il connaissait le signal.',
    'I knocked three times. His nail made the fourth. When we skipped school he let us rehearse behind the bakery. He knew the signal.'));
  const fragments = epicFlag(state, 'firstFragments');
  for (const [i, id] of (['vo_baker_first_1', 'vo_baker_first_2', 'vo_baker_first_3'] as const).entries()) {
    if (i < fragments) add('shed.first.' + i, 'shed', S().voice[id]);
  }
  if (fragments >= 2) add('shed.key', 'shed', L(
    'J’ai commencé la liste de ceux qui ont une clé. Arrivé à mon nom, j’ai retourné la page.',
    'I started listing everyone with a key. When I got to my own name I turned the page.'));
  if (state.shed !== 'quiet' && state.shed !== 'waiting') add('shed.' + state.shed, 'shed', shed[state.shed]);
  // Whoever read the baker's wife's note walked in with her message: under the outcome, what became of it.
  const errand = errandOf(state);
  if (errand) add('shed.errand.' + errand, 'shed', {
    done: L('J’ai fait la commission. Il est reparti donner la réponse lui-même.', 'I passed her message on. He has gone to give her the answer himself.'),
    passed: L('Je lui ai parlé d’elle. Maintenant c’est à moi de lui écrire. J’ai déjà usé la gomme.', 'I told him about her. Now I have to write back. I’ve worn the eraser down already.'),
    unsaid: L('Il était déjà au bout du chemin quand j’ai retrouvé le mot dans ma poche.', 'He was at the end of the lane when I found the note in my pocket again.'),
    kept: L('Le mot de la boulangère est dans ma poche. Lui est dans la remise. Je n’ai pas répondu.', 'His wife’s note is in my pocket. He is in the shed. I have not answered.'),
    late: L('Le mot de la boulangère est toujours dans ma poche. Elle attend une réponse. Pas aujourd’hui.', 'His wife’s note is still in my pocket. She is waiting for an answer. Not today.'),
  }[errand]);
  // What he said in front of the page on the snack's wall set beside what the baker asked. He concludes nothing.
  if (stoveEcho(state)) add('shed.stoveEcho', 'shed', L('Devant le dessin du cuistot, j’ai dit que ça m’allait, de les griller. Le boulanger, lui, a demandé si sa femme avait fermé le fournil.', 'Looking at the cook’s sketch I said grilling them suited me. The baker asked whether his wife had closed the bakery.'));
  // The rented film (core/tape.ts). What he said of the tape at the post office, set beside what Gérard's slip says of
  // the moped while it is nailed up: once written, the line stays. Then, the night the Mail Carrier comes, the film's double.
  if (tapeEcho(state) || state.journal?.some(line => line.id === 'tape.echo')) add('tape.echo', 'vhs', L('Au jour 4, j’ai dit que la cassette n’était pas perdue, qu’elle était chez moi. Sur le double de Gérard, ce matin : « Une mobylette, retrouvée chez le client. »', 'On day 4 I said the tape was not lost, that it was at my place. On Gérard’s carbon copy this morning: “One moped, found at the customer’s.”'));
  if (tapeRelief(state)) add('tape.relief', 'vhs', L('Dans le film, le titulaire avait une doublure. Sa remplaçante n’en a pas.', 'In the film, the regular postman had a double. His relief has none.'));
  const call = radioNote(state.radio, state.shed);
  if (call) add('radio.' + state.radio.ending, 'radio', call);
  return entries;
}

export const recordDiscoveries = (state: GameState) => recordJournal(state, notebookEntries(state).map(e => e.id));
