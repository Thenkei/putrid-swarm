import { epicFlag, markEpic } from '../core/epics';
import { lampAnswered, lampSet } from '../core/lamp';
import { relayDials, relayWitnesses } from '../core/last-watch';
import { rattleNight, wireRang } from '../core/rattle';
import type { App } from '../engine/app';
import type { GameState } from '../core/types';
import { fmt, line as L } from '../engine/i18n';
import kitchen from '../assets/epic-kitchen.webp';
import kitchenDay from '../assets/epic-kitchen-day.webp';
import sleeve from '../assets/epic-vhs-signed.webp';
import loneTape from '../assets/epic-vhs-tape.webp';
import { sleeveKept } from '../core/tape';
import window from '../assets/epic-neighbour.webp';
import darkroom from '../assets/darkroom-paper.webp';
import sirenBox from '../assets/siren-box.webp';

/** A crop is in fractions of the original painting, so the print survives a resize or reload. */
export interface EvidencePicture { url: string; caption: string; crop?: readonly [number, number, number, number] }
interface Finding { page: string; fr: string; en: string; picture?: EvidencePicture }

function detail(page: string, fr: string, en: string, url: string, crop: NonNullable<EvidencePicture['crop']>): Finding {
  return { page, fr, en, picture: { url, crop, caption: '' } };
}
function note(page: string, fr: string, en: string): Finding { return { page, fr, en }; }

const findings = {
  dial: detail('menu', 'Le bouton du four porte une encoche entre 0 et 1. À ce cran-là, la gazinière crache une flamme longue comme l’avant-bras. Le cuistot du snack devait repasser la régler.', 'The oven dial has a notch between 0 and 1. At that notch the stove spits a flame as long as my forearm. The cook from the snack was meant to come back and adjust it.', kitchenDay, [.06,.52,.16,.19]),
  cone: note('menu', 'Sous le torchon, le cornet de frites d’hier : une page de vieux magazine. Des bottes, un tuyau qui traîne, « suite page 14 ». La suite du reportage a dû rester au snack, au fond de l’épicerie.', 'Under the tea towel, yesterday’s fry cone: a page of an old magazine. Boots, a trailing hose, “continued on page 14”. The rest of the report must still be at the snack, at the back of the grocery.'),
  table: detail('menu', 'Un verre, deux pommes, un torchon : la table d’un homme seul.', 'A glass, two apples, a tea towel: the table of a man on his own.', kitchenDay, [.36,.47,.31,.30]),
  bottle: note('menu', 'La bouteille de butane, dans le flanc de la gazinière : un fond. Huit flambées, pas neuf.', 'The butane bottle in the stove’s flank: the dregs. Eight bursts, not nine.'),
  coldTin: note('menu', 'Cuisine démontée, gazinière dehors. Les raviolis sont froids, et c’est moi qui l’ai voulu.', 'Kitchen in pieces, stove outside. The ravioli are cold, and that was my doing.'),
  latch: detail('menu', 'Entre deux coups, la poignée remonte et le bois revient contre le montant.', 'Between knocks the handle rises and the wood settles against the frame.', kitchen, [.82,.35,.13,.32]),
  hob: detail('menu', 'Le couvercle de la gazinière vibre au rythme des coups à la porte.', 'The stove lid rattles in time with the blows at the door.', kitchen, [.035,.24,.20,.37]),
  stoveOut: note('menu', 'Huit flambées sur le perron. Ceux que la flamme ne prend pas ralentissent quand même, comme sous le projecteur : c’est la lumière qui les gêne.', 'Eight bursts on the porch. The ones the flame misses slow down all the same, as they do under the floodlight: it is the light that bothers them.'),
  tongs: detail('garage', 'Les mors de la pince sont humides. On a retiré un tirage du bain.', 'The tips of the tongs are wet. Someone lifted a print out of the bath.', darkroom, [.04,.54,.23,.28]),
  paper: detail('garage', 'Un seul coin du papier dépasse du révélateur.', 'Only one corner of the sheet sticks out of the developer.', darkroom, [.56,.47,.26,.24]),
  pocket: note('garage', 'Un anneau dépasse du bleu de Gérard, au bord de la poche.', 'A ring peeks out of Gérard’s coveralls at the lip of the pocket.'),
  hook: note('garage', 'Sous le rebord du chariot, le trousseau a rayé la peinture rouge.', 'Under the trolley rim, the key ring has scratched the red paint.'),
  signature: detail('vhs', 'Une étoile et « Cachet double ! » de la main du facteur, sur le jaune de la jaquette.', 'A star and “Double fee!” in the postman’s hand on the yellow sleeve artwork.', sleeve, [.345,.60,.16,.22]),
  rewind: detail('vhs', 'Entre les bobines, une étiquette de travers. « Rembobiner au portail rouge. »', 'A crooked label between the reels. “Rewind at the red gate.”', sleeve, [.637,.34,.14,.31]),
  // The morning of day 3, before the print: what sends Hugo to the snack counter (core/lamp.ts ashtrayLead).
  coldAshtray: note('photo', 'Cendrier froid sur le rebord. Le cuistot n’est pas passé. Il doit être à son comptoir, au fond de l’épicerie.', 'Cold ashtray on the sill. The cook has not come by. He must be at his counter, at the back of the grocery.'),
  ashtray: detail('photo', 'Le même éclat creuse le bord du cendrier, côté rue.', 'The same chip cuts into the street side of the ashtray.', window, [.09,.80,.15,.19]),
  // Written by the gesture, not by a look: it is in the notebook once the lamp is set (discoveredEvidence).
  shade: detail('photo', 'Abat-jour rabattu sur le cendrier. Sur son tirage, on ne voit pas la lampe : seulement ce qu’elle éclaire.', 'Shade turned down onto the ashtray. In his print you do not see the lamp: only what it lights.', window, [.013,.24,.17,.36]),
  coat: detail('photo', 'La veste blanche reste au portillon. Quand une silhouette passe, il se baisse derrière la haie.', 'The white jacket waits at the wicket. When a figure passes, he ducks behind the hedge.', window, [.445,.42,.17,.47]),
  litSignal: note('photo', 'Depuis le sentier, il voit ma main passer devant la lampe. Je la tiens basse, derrière le rideau : un éclat pour lui, rien pour la rue.', 'From the path he can see my hand cross the lamp. I hold it low, behind the curtain: a glint for him, nothing for the street.'),
  curtain: note('photo', 'L’ombre du rideau atteint le sentier. Il lui faut un instant pour lever les yeux.', 'The curtain casts a shadow across the path. It takes him a moment to look up.'),
  // The orchard screen that jumps on day 2, written as the fold of the Tonight card is opened (core/orchard.ts noteFailingCamera).
  cameraFlicker: note('orchard', 'La quatre a décroché deux fois avant l’aube. Elle est revenue toute seule. Par ici, ce n’est jamais bon signe.', 'Number four dropped out twice before dawn. It came back by itself. Round here that is never a good sign.'),
  // The tins on their wire at the orchard, at knee height: the two figures of the night, written as the dawn sheet is opened (core/rattle.ts).
  rattleCount: note('orchard', '{n} fois, les boîtes. La quatre n’en a montré que {seen}. Les oreilles ont fait le reste.', '{n} {n:time|times}, the tins. Number four showed only {seen}. The ears did the rest.'),
  rope: note('orchard', 'Une corde pend à la clôture du verger.', 'A rope hangs from the orchard fence.'),
  saw: note('orchard', 'La scie est au pied de l’arbre.', 'The saw is by the tree.'),
  bowl: note('shed', 'J’ai pris la gamelle. Je peux la remplir à nouveau.', 'I picked up the bowl. I can fill it again.'),
  flour: note('shed', 'De la farine. Il en reste sur mes doigts.', 'Flour. I still have some on my fingers.'),
  leads: note('shed', 'Les deux pinces des câbles tiennent encore.', 'The jumper leads still have both clamps.'),
  hammer: note('shed', 'Le marteau tient bien dans la main.', 'The hammer sits firmly in my hand.'),
  caller: note('radio', 'En tournant le cadran, j’ai trouvé une voix entre deux nappes de souffle.', 'Turning the dial, I found a voice between two bands of static.'),
  flashes: note('relay', 'Trois éclats dans le verre du poste. La lampe donne la fréquence reçue.', 'Three flashes in the glass. The lamp gives the incoming frequency.'),
  cry: note('relay', 'Des pas d’enfant sur le gravier du portail, puis des pas d’adulte. Ils donnent la phase du signal.', 'A child’s steps on the gravel at the gate, then a grown-up’s. They give the phase of the signal.'),
  cough: note('relay', 'La tondeuse a toussé une fois derrière la cloison pendant le réglage.', 'The mower coughed once behind the wall while I was tuning.'),
  hedge: note('photo', 'À la première haie, le feuillage cache la veste blanche quand ils passent.', 'At the first hedge the leaves hide the white jacket when they pass.'),
  laundry: note('photo', 'Le linge pend assez bas pour le dissimuler. Deux draps, un pyjama d’enfant.', 'The hanging laundry is low enough to hide him. Two sheets, a child’s pyjamas.'),
  greenhouse: note('photo', 'La serre lui offre un dernier abri avant sa fenêtre.', 'The greenhouse offers one last shelter before his window.'),
  stuntDouble: note('vhs', 'Sur la jaquette, le facteur. À l’écran, celui qui tire n’est qu’un dos et un bandeau rouge. Le facteur, lui, passe à vélo. « Cachet double » : un pour lui, un pour sa doublure.', 'On the sleeve, the postman. On screen, the one who shoots is only a back and a red bandana. The postman himself rides past on his bicycle. “Double fee”: one for him, one for his double.'),
  knock: note('vhs', 'La cassette est sortie. On cogne à la porte du refuge, du plat de la main.', 'The tape is out. Someone is pounding on the shelter door with the flat of the hand.'),
  sunday: note('finale', '« Dimanche à 7 h 12. » J’ai glissé le recommandé sous la sangle.', '“Sunday at 7:12.” I slipped the letter under the strap.'),
  boltsSeated: note('menu', 'Au matin, les deux pênes sont encore dans leurs gâches.', 'In the morning both bolts are still seated in their keepers.'),
  sootMark: note('menu', 'Une empreinte de suie sur la serrure de la porte d’entrée.', 'A sooty print on the front-door lock.'),
  // A save from before the tape's outcome was kept (core/tape.ts) wrote this one at dawn.
  spentTape: note('vhs', 'Au matin, la cassette dépasse encore du lecteur.', 'In the morning the cassette is still sticking out of the VCR.'),
  // The television corner on day 4: the video shop's reminder taped to the desk, and the one recorder for two tapes.
  tapeCard: note('vhs', 'Scotché à mon bureau, un rappel du vidéoclub : NUIT IV, louée pour une nuit, pas rentrée. La jaquette repart chez l’éditeur, par la poste.', 'Taped to my desk, a reminder from the video shop: NIGHT IV, hired for one night, not returned. The sleeve goes back to the publisher, through the post.'),
  tapeDeck: note('vhs', 'Un seul magnétoscope pour deux cassettes. Dedans, Mamie, sur laquelle j’enregistre les caméras toutes les nuits. Celle du vidéoclub, je n’y ai jamais touché.', 'One VCR for two tapes. Inside it, Gran, which I record the cameras over every night. The one from the video shop I have never touched.'),
  // How the film left the recorder on night 4, one line each: the first as it comes out unplayed, the others on the sheet of the dawn after.
  tapeUnplayed: note('vhs', 'Je ne l’ai pas regardée. Elle a passé cette soirée-là comme les autres.', 'I did not watch it. It spent that evening like the others.'),
  tapeRewound: note('vhs', 'J’ai rembobiné au portail rouge. Première fois que je fais ce qu’une étiquette me demande.', 'I rewound at the red gate. First time I have done what a label asked of me.'),
  tapeJam: note('vhs', 'La cassette du vidéoclub est coincée dans le magnétoscope. Les caméras n’ont rien enregistré cette nuit. C’était écrit sur l’étiquette.', 'The tape from the video shop is stuck in the VCR. The cameras recorded nothing last night. It was written on the label.'),
  tapeEarly: note('vhs', 'Sortie avant le portail rouge. Je ne saurai pas ce que la bande y fait.', 'Out before the red gate. I shall not know what the tape does there.'),
  cubLine: note('moon', 'Sous le drap oublié, une petite queue claire. Toute la vague a tourné à sa suite.', 'A pale tail under the forgotten sheet. The whole wave turned to follow it.'),
  cubSteps: note('moon', 'Le petit a tourné court devant la maison. Une main a raclé ma porte en passant.', 'The cub turned sharply in front of the house. A hand scraped my door on its way past.'),
  cubMetal: note('moon', 'J’ai cogné sur la boîte près du break. Les rôdeurs ont quitté la piste du petit.', 'I struck the tin by the wagon. The stragglers turned off the cub’s trail.'),
  cubSpoor: note('moon', 'Les petites empreintes traversent la cour et s’enfoncent dans les feuilles.', 'The small prints cross the yard and disappear into the leaves.'),
  cubHollow: note('moon', 'Le petit s’abrite entre les racines du chêne creux.', 'The cub shelters between the roots of the hollow oak.'),
  woodland: note('moon', 'Deux grandes pistes et une petite repartent de l’étendoir vers le bois.', 'Two large sets of prints and one small set lead from the line towards the woods.'),
  clothesline: note('moon', 'La petite piste quitte l’étendoir. Elle se perd à la lisière.', 'The small trail leaves the clothesline and fades at the treeline.'),
  sill: note('photo', 'Le cendrier est revenu sur le rebord de la fenêtre.', 'The ashtray is back on the windowsill.'),
  shutter: note('photo', 'Au matin, son volet est toujours fermé.', 'In the morning his shutter is still closed.'),
  openWicket: note('photo', 'Son portillon est resté ouvert. Personne n’est passé le fermer.', 'His wicket stayed open. Nobody came by to close it.'),
  complaint: note('finale', 'Sur le recommandé, une heure soulignée. Dimanche à 7 h 12.', 'An underlined time on the registered letter. Sunday at 7:12.'),
  aligned: note('relay', 'Les crêtes se superposent sur le verre quand le relais accroche.', 'The crests line up on the glass when the relay connects.'),
  // The baker's round before the shed. On the page of the house, not of the post: that title would give the shed away on day 2.
  breadBag: note('home', 'Un sac à pain vide au loquet de la remise. Le boulanger ne passe plus. Le sac, si.', 'An empty bread bag on the shed latch. The baker no longer comes by. The bag does.'),
  wifeNote: note('home', 'La boulangère m’écrit. Je suis le dernier arrêt. Fournil fermé, levain gardé, elle l’attend. Si je le vois, je fais la commission.', 'The baker’s wife has written to me. I am the last stop. Bakery closed, sourdough kept going, she is waiting for him. If I see him, I pass her message on.'),
  breadBags: note('home', 'Trois sacs en trois nuits, tous vides. Je les ai décrochés. Le loquet est resté levé.', 'Three bags in three nights, all empty. I unhooked them. The latch stayed up.'),
  latchUp: note('home', 'La porte de la remise a claqué. Le loquet, c’est moi qui l’avais laissé levé.', 'The shed door slammed. The latch: I was the one who had left it up.'),
  // The herd's hooves in the lane, read at dawn (core/crossing.ts hoofSheets). He notes what he sees and concludes nothing.
  hoofTracks: note('home', 'Des sabots dans la boue du chemin. Secs vers la route, pleins d’eau vers le bois. Aucun vers mon portail.', 'Hoofprints in the mud of the lane. Dry towards the road, full of water towards the woods. None towards my gate.'),
  hoofTurned: note('home', 'Les sabots ont quitté le chemin. Rien au pied de la clôture, des trous de l’autre côté. Une feuille de chêne sur le clou du piquet.', 'The hooves have left the lane. Nothing at the foot of the fence, holes on the other side. An oak leaf on the nail of the post.'),
  // The registered letter, under her name. The back of her delivery slip (core/registered-letter.ts SLIP_BACK_FLAG), and what a refusal leaves at dawn.
  slipBack: note('mail', 'Au dos de l’avis : elle frappe deux fois, elle attend, et sans signature elle coche et dépose. “Tout geste contre le préposé vaut refus.” Un rondin, c’est un geste. Un klaxon, non.', 'On the back of the notice: she knocks twice, she waits, and without a signature she ticks her box and leaves it. “Any gesture against the carrier counts as a refusal.” A log is a gesture. A horn is not.'),
  refusedLetter: note('mail', 'Le recommandé est resté au pied de la porte, sous leurs semelles. Elle avait quand même coché sa case : “Refusé.” C’est moi qui ai refusé, il paraît.', 'The registered letter stayed at the foot of the door, under their soles. She had ticked her box all the same: “Refused.” I am the one who refused, apparently.'),
  // The town hall siren (core/siren.ts). The test at noon on day 4, on the page of the house: he sets the rule down without seeing it.
  sirenNoon: note('home', 'Mercredi, midi. La sirène de la mairie a fait son essai, comme tous les premiers mercredis du mois. Un cycle. Je n’ai même pas levé la tête.', 'Wednesday, noon. The town hall siren ran its test, as on every first Wednesday of the month. One cycle. I did not even look up.'),
  // The notice under the lid, under the Mayor's name: he copies, he does not conclude. The print is the lid of the box.
  sirenNotice: detail('mayor', 'Sous le couvercle : un cycle, c’est l’essai, on ne se dérange pas. Trois cycles, c’est l’appel : rassemblement au pied de la sirène. La Maire a écrit qu’on ne touche pas au sélecteur.', 'Under the lid: one cycle is the test, nobody stirs. Three cycles is the call: assembly at the foot of the siren. The Mayor has written that nobody touches the selector.', sirenBox, [.17,.01,.54,.42]),
  // The dawn after the call, and the Mayor's question the day after.
  sirenTrampled: note('home', 'La sirène est dans l’herbe, le pavillon écrasé. Autour du poteau, un rond bien piétiné. Ils se sont rassemblés. Personne ne leur a dit pourquoi.', 'The siren is in the grass, its horn crushed. Round the post, a ring trodden flat. They gathered. Nobody told them why.'),
  sirenMayor: note('mayor', 'La Maire a compté mes trois cycles depuis la mairie. Elle m’a demandé si j’avais eu du monde.', 'The Mayor counted my three cycles from the town hall. She asked me whether I had got a crowd.'),
};
export type FindingId = keyof typeof findings;

/** Without its sleeve the tape was read lying on the recorder, in a picture of its own: the print is cut from that one. */
const loneLabel: EvidencePicture = { url: loneTape, crop: [.512,.32,.176,.225], caption: '' };

export function discover(app: App, id: FindingId) {
  if (epicFlag(app.state!, 'found.' + id)) return;
  app.state = markEpic(app.state!, 'found.' + id);
  app.save();
}

export function noteWhenOpened(app: App, panel: HTMLDetailsElement, ...ids: FindingId[]) {
  panel.addEventListener('toggle', () => {
    if (panel.open && panel.isConnected) ids.forEach(id => discover(app, id));
  });
  return panel;
}

/** His three flashes on night 7, for whoever brought him home on night 3 with the lamp: the same signal, the other way round. */
const flashesBack = note('relay', 'Trois éclats dans le verre du poste. Ma lampe de l’autre soir, dans l’autre sens. Elle donne la fréquence reçue.', 'Three flashes in the glass. My lamp of the other evening, the other way round. It gives the incoming frequency.');

/** Striking the tins on night 6, for whoever heard them ring on a wire on the night of the orchard: the same noise, from the other side. */
const tinsOfHis = note('moon', 'J’ai cogné sur mes boîtes, près du break. La nuit du verger, elles me prévenaient. Cette nuit, elles les ont appelés.', 'I struck my tins, by the wagon. On the night of the orchard they warned me. Tonight they called them.');

export function discoveredEvidence(state: GameState) {
  return (Object.entries(findings) as [FindingId, Finding][]).filter(([id]) =>
    // The shade is a fact of the lamp: a save that only looked at it, when looking was enough, has not turned it down.
    id === 'shade' ? lampSet(state)
      : epicFlag(state, 'found.' + id) || (id === 'pocket' && epicFlag(state, 'garagePrint')) || (id === 'complaint' && epicFlag(state, 'readComplaint'))
  ).map(([id, found]) => {
    const f = id === 'flashes' && lampAnswered(state) ? flashesBack : id === 'cubMetal' && wireRang(state) ? tinsOfHis : found;
    let text = L(f.fr, f.en);
    if (id === 'rattleCount') {
      const wire = rattleNight(state);
      text = fmt(text, { n: wire?.rings ?? 0, seen: wire?.seen ?? 0 });
    }
    const dials = relayDials(state.seed);
    const frequency = ' ' + L('Fréquence', 'Frequency') + ' ' + dials.frequency + '.';
    const phase = ' ' + L('Phase', 'Phase') + ' ' + dials.phase + '.';
    if (id === 'flashes') text += frequency;
    if (id === 'cry') text += phase;
    // The mower coughs for the first setting nobody came to give.
    if (id === 'cough') text += relayWitnesses(epicFlag(state, 'neighbor') > 0, epicFlag(state, 'cub') > 0).frequency === 'mower' ? frequency : phase;
    return { id, page: f.page, text, picture: id === 'rewind' && !sleeveKept(state) ? loneLabel : f.picture };
  });
}
