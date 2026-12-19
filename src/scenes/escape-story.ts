import type { EscapeEnding, Move, Route, Stop } from '../core/escape';
import { landing, PASS_SAVING } from '../core/escape';
import { line as L } from '../engine/i18n';

export const endingNames = (): Record<EscapeEnding, string> => ({
  detour: L('La déviation', 'The detour'),
  cold: L('Il avait juste un rhume', 'He just had a cold'),
  bus: L('Le dernier bus', 'The last bus'),
  survivors: L('Les survivants', 'The survivors'),
  sunday: L('On avait dit dimanche', 'We said Sunday'),
});

export const titles = (): Record<Stop, string> => ({
  call: L('Deux voix sur la CB', 'Two voices on the CB'),
  farewell: L('La guitare dans le coffre', 'The guitar in the boot'),
  seat: L('Une place de libre', 'One spare seat'),
  boot: L('Sous la banquette', 'Under the back seat'),
  fork: L('La départementale', 'The fork'),
  forest: L('L’arrêt des Pins', 'The Pines bus stop'),
  station: L('Chez Fernand', 'Fernand’s filling station'),
  barrier: L('Le barrage', 'The roadblock'),
  bridge: L('D’une rive à l’autre', 'Across the river'),
  crossing: L('Sous les rails', 'Under the tracks'),
  signal: L('Bienvenue', 'Welcome'),
  ridge: L('Le compte à rebours', 'The count-in'),
});

export function labels(r: Route): Record<Move, string> {
  return {
    pack: L('Ouvrir le coffre', 'Open the boot'),
    goodbye: L('Ouvrir le coffre', 'Open the boot'),
    load: L('Fermer le coffre', 'Close the boot'),
    leonie: L('Prendre Léonie, la receveuse', 'Take Léonie, the bus conductor'),
    marcel: L('Prendre Marcel, le cheminot', 'Take Marcel, the railwayman'),
    alone: L('Partir seul avec le bidon et la pince', 'Go alone with fuel and cutters'),
    can: L('Garder le bidon · laisser la pince', 'Keep fuel · leave cutters'),
    cutters: L('Garder la pince · laisser le bidon', 'Keep cutters · leave fuel'),
    inspect: L('Examiner le panneau', 'Inspect the sign'),
    tracks: L('Suivre les traces à gauche', 'Follow the tracks left'),
    arrow: L('Suivre la flèche à droite', 'Follow the arrow right'),
    postal: L('Prendre la tournée de la Factrice', 'Take the Mail Carrier’s route'),
    rescue: r.passenger === 'leonie' ? L('Aider Léonie à dégager le passeur', 'Help Léonie free the ferryman')
      : L('Dégager le passeur avec les bûcherons', 'Help the loggers free the ferryman'),
    leave: r.passenger === 'leonie' ? L('Repartir sans Léonie', 'Drive on without Léonie')
      : L('Attendre la voie libre et le laisser', 'Wait for the road and leave him'),
    siding: r.passenger==='leonie' ? L('Prendre la voie sans Léonie','Take the service road without Léonie') : r.week?.depotKey ? L('Utiliser la clé du dépôt', 'Use the depot key') : L('Marcel ouvre la voie de service', 'Let Marcel unlock the service road'),
    packAid: L('Suivre la meute pour le secourir', 'Follow the pack to rescue him'),
    receipt: L('Ticket', 'Receipt'),
    brace: r.passenger ? L('Faire tenir le flexible', 'Ask for a hand with the hose')
      : L('Bloquer le flexible avec la sangle', 'Strap the hose in place'),
    fill: L('Faire le plein et repartir', 'Refuel and drive on'),
    rush: r.can ? L('Filer au barrage', 'Drive straight to the roadblock') : L('Filer sans faire le plein', 'Drive on without refuelling'),
    ledger: L('Ouvrir le registre', 'Read the register'),
    vouch: L('Répondre de ', 'Vouch for ') + (r.passenger === 'marcel' ? 'Marcel' : 'Léonie'),
    drop: L('Repartir sans ', 'Leave without ') + (r.passenger === 'marcel' ? 'Marcel' : 'Léonie'),
    pass: L('Montrer la banquette vide', 'Show the empty back seat'),
    stone: L('Traverser sur le pont de pierre', 'Take the stone bridge'),
    rail: L('Descendre sous le pont de fer', 'Drive down beneath the iron bridge'),
    wait: L('Attendre le dernier bus', 'Wait for the last bus'),
    cross: L('Prendre le bac du convoi', 'Board the convoy ferry'),
    cut: L('Couper la chaîne du gué', 'Cut the chain across the ford'),
    guide: L('Suivre la barque du passeur', 'Follow the ferryman’s boat'),
    return: L('Revenir par la déviation', 'Take the diversion back'),
    welcome: L('Tourner à droite vers le centre', 'Turn right towards the shelter'),
    silence: L('Couper la CB et continuer tout droit', 'Switch off the CB and drive straight on'),
    turn: L('Faire demi-tour', 'Turn the wagon around'),
    stayOut: L('Continuer vers la plaine', 'Keep driving into the plains'),
  };
}

export function account(r: Route, log: readonly Move[]): string {
  const withLeonie = r.passenger === 'leonie';
  const withMarcel = r.passenger === 'marcel';
  switch (r.ending) {
    case 'sunday': return (withLeonie ? L('Léonie descend à la gare. ', 'Léonie gets out at the station. ') : '') + L(
      'Le Cuistot recommence à compter. « Un, deux… » Cette fois, la guitare entre sur le trois. Hugo a laissé le moteur tourner. Il faudra bien que quelqu’un aille l’éteindre.',
      'The Cook counts them in again. “One, two…” This time the guitar comes in on three. Hugo left the engine running. Someone will have to go and turn it off.');
    case 'detour': return L(
      'Le soleil descend quand Hugo reconnaît une boîte aux lettres. La sienne. Il avait promis de la redresser dimanche. Derrière le volet, quelqu’un répète son premier accord.',
      'As the sun sets Hugo recognises a crooked letterbox. His own. He promised to straighten it on Sunday. Behind the shutters someone is practising his opening chord.');
    case 'cold': return L(
      'Au premier virage Marcel demande un mouchoir. Au deuxième, il ne sait plus ouvrir la main. Le break finit dans le fossé, essuie-glaces en marche. Il ne pleut pas.',
      'At the first bend Marcel asks for a tissue. At the second he can’t open his hand. The wagon ends up in a ditch, wipers going. It isn’t raining.');
    case 'bus': return L(
      'Le chauffeur poinçonne les tickets sans lever les yeux. À chaque arrêt, il ouvre les portes. Même au cimetière. Surtout au cimetière.',
      'The driver punches the tickets without looking up. He opens the doors at every stop. Even at the cemetery. Especially at the cemetery.');
    case 'survivors': return withLeonie
      ? L('Léonie retourne sa sacoche. Deux tickets vierges. Elle écrit « dehors » sur chacun. Au dos du sien, Hugo note les trois accords qu’il devait jouer dimanche.',
          'Léonie empties her bag. Two blank tickets. She writes “outside” on each. On the back of his, Hugo writes the three chords he was meant to play on Sunday.')
      : L('Derrière la crête, une petite fille montre le break du doigt. Son père la hisse sur ses épaules pour qu’elle voie mieux. Hugo s’arrête. Pour la première fois depuis sept jours, quelqu’un lui demande l’heure.',
          'Beyond the ridge a girl points at the wagon. Her father lifts her onto his shoulders for a better look. Hugo stops. For the first time in seven days someone asks him the time.');
  }

  switch (r.stop) {
    case 'call': return L('La route ouvre à 8 h 10. Dernier départ à 10 h. Le bac ferme à 11 h. Les bûcherons signalent un arbre en travers du col.',
      'Road opens at 8:10. Last departure at 10. The ferry closes at 11. Loggers report a fallen tree on the pass.');
    case 'farewell': return r.week?.drummer
      ? L('Trois coups sur la vitre. Le Cuistot a ses baguettes. « Je garde ta place jusqu’à dimanche. » Hugo pose sa guitare sur les couvertures. Il n’arrive pas à fermer le coffre.',
          'Three taps on the glass. The Cook has his drumsticks. “I’ll keep your spot till Sunday.” Hugo lays his guitar on the blankets. He can’t bring himself to close the boot.')
      : L('Hugo attend trois coups sur la vitre. La fenêtre de la cuisine reste noire. Il cale la guitare avec le tablier du Cuistot. Il sent encore la friture.',
          'Hugo waits for three taps on the glass. The kitchen window stays dark. He pads the guitar with the Cook’s apron. It still smells of frying oil.');
    case 'seat': return L('Une seule place. Léonie tient deux tickets de car. Marcel tousse dans sa manche. « Un rhume. J’ai dormi au dépôt. » Il garde le poignet sous sa veste.',
      'One seat. Léonie holds two bus tickets. Marcel coughs into his sleeve. “A cold. Slept at the depot.” He keeps his wrist inside his jacket.');
    case 'boot': return L('Pour relever le siège, il faut décharger quelque chose. La jauge tient jusqu’au pont. Après, il faudra du carburant. La pince coupe les chaînes.',
      'To lift the seat you have to unload something. The tank will get you to the bridge. Beyond that you’ll need fuel. The cutters can snap a chain.');
    case 'fork': return (withLeonie ? L('« Mon car prenait à gauche. » ', '“My bus went left.” ')
      : withMarcel ? L('« À droite, je connais. » ', '“Right. I know this road.” ') : '')
      + (r.inspected ? L('La rouille dessine une flèche sur le poteau, pointe à gauche. Les écrous viennent d’être serrés.', 'A rust stain on the post outlines an arrow pointing left. The nuts were tightened recently.')
        : L('La flèche indique la droite. Deux sillons frais plongent à gauche dans les feuilles.', 'The arrow points right. Two fresh ruts cut left through the leaves.'))
      + (r.week?.mail ? L(' La tournée de la Factrice passait derrière ce mur.', ' The Mail Carrier’s route ran behind that wall.') : '')
      + (r.week && !r.passenger && !r.inspected ? L(' Seul, je risque de rater la prochaine borne.', ' Alone, I might miss the next marker.') : '');
    case 'forest': return (r.missedTurn ? L('Borne ratée. Quinze minutes perdues. ', 'Missed the marker. Fifteen minutes lost. ') : '')
      + (r.minutes >= 555 ? L('La file double derrière le pin. ', 'Traffic is backing up behind the pine. ') : '')
      + L('Le pin a coincé le passeur près de l’abri. Son fils pilote le bac. « Sortez-moi de là et je vous ferai passer après la fermeture. »',
        'The ferryman is trapped under the fallen tree. His son runs the ferry. “Get me out and I’ll get you across after closing.”')
      + (r.week?.depotKey && withLeonie ? L(' La clé du cheminot ouvre la voie de service.', ' The railwayman’s key fits the service gate.') : '')
      + (withLeonie ? L(' Léonie saisit le cric. « Je ne le laisse pas là. »', ' Léonie grabs the jack. “I won’t leave him.”') :
        r.week?.depotKey ? L(' La clé du cheminot ouvre la voie de service.', ' The railwayman’s key fits the service gate.') : withMarcel ? L(' Marcel a la clé du dépôt.', ' Marcel has a depot key.') : '')
      + (r.week?.wolves ? L(' Le petit loup ressort derrière l’abri. Il y a un passage.', ' The cub emerges behind the shelter. There’s a path.') : '');
    case 'station': return (r.rescued ? L('Le passeur a rejoint sa barque. ', 'The ferryman made it back to his boat. ') :
      log.includes('leonie') && (log.includes('leave') || log.includes('siding')) ? L('Dans le rétro, Léonie manœuvre le cric toute seule. ', 'In the mirror Léonie is working the jack alone. ') :
      log.includes('siding') ? L('Le cadenas claque derrière nous. ', 'The gate locks behind us. ') :
      log.includes('arrow') ? L('La déviation a coûté 28 minutes. ', 'The diversion cost 28 minutes. ') : '')
      + (r.ticket ? L('Un canal CB au crayon, au dos du ticket.', 'A CB channel, pencilled on the back of the receipt.')
        : L('Un ticket dépasse du tiroir de la caisse.', 'A receipt sticks out of the till.'))
      + (r.can ? L(' Le bidon suffira.', ' The can will get us across.') :
        r.week?.oneArm && !r.braced ? L(' D’une main, impossible de tenir le flexible et de pomper.', ' With one hand I can’t hold the hose and pump.')
        : r.braced ? (r.passenger ? ' ' + (withLeonie ? 'Léonie' : 'Marcel') + L(' tient le flexible.', ' holds the hose.') :
          L(' La sangle tient le flexible.', ' The strap holds the hose in place.'))
        : L(' La pompe est manuelle. Sans essence, le break s’arrêtera au pont.', ' A hand pump. Without fuel the wagon won’t make it past the bridge.'));
    case 'barrier': return (r.week?.permit ? L('Le bon du Comité nous fait gagner '+PASS_SAVING+' min. ', 'The committee pass saves us '+PASS_SAVING+' min. ') : '') + (r.week?.grudge ? L('La Brocanteuse a signalé le break. Fouille complète, 20 min. ', 'The Dealer flagged the wagon. Full search, 20 min. ') : '')
      + (r.jam ? L('Bouchon, 15 min. ', 'Traffic jam, 15 min. ') : '')
      + (!r.passenger ? L('Le comité soulève la bâche, compte les sièges et regarde longuement la place vide.', 'The committee lifts the tarp, counts the seats and stares at the empty one.')
      : r.checked ? (withMarcel
        ? L('Marcel défait son bandage. Deux marques noires. L’homme du comité me tend son stylo. « Tu signes quand même ? »', 'Marcel unwraps his wrist. Two black marks. The man holds out his pen. “Still willing to sign?”')
        : L('Léonie pose le doigt sur sa ligne. « Le dernier ramassage, c’était moi. » Le tampon traverse le papier.', 'Léonie points to her name. “I was on the last collection.” The stamp has gone right through the paper.'))
      : L('« Je te reconnais. Tu devais rester au dépôt. » L’homme au registre cherche un nom. Il attend ta signature.', '“I know you. You were supposed to stay at the depot.” The man with the register looks for a name. He wants your signature.'));
    case 'bridge': return withMarcel ? L('Marcel montre le viaduc. « On faisait descendre les camions sous les rails. D’ici, la Brocanteuse ne pouvait rien voir. »',
      'Marcel points at the viaduct. “We sent the lorries under the tracks. The Dealer couldn’t see a thing from here.”')
      : L('La Brocanteuse dort sous les arches de pierre. En amont, un train de marchandises passe sur le fer. Quel pont indiquait le Radioamateur ?',
      'The Dealer sleeps under the stone arches. Upstream a freight train rattles over iron. Which bridge did the Ham mean?');
    case 'crossing': return !r.can ? L('Le moteur cale. On a laissé le bidon à la maison et filé sans faire le plein chez Fernand. D’ici, le break peut encore redescendre au village en roue libre.',
      'The engine stalls. We left the can behind and drove past Fernand’s without refuelling. From here the wagon can still coast back down to the village.')
      : landing(r) === 'ferry' ? L('Sous le viaduc, à l’abri des regards, un camion se range sur le pont du bac. Le pilote nous fait signe. Il reste juste assez de place pour le break.', 'Out of sight beneath the viaduct, a lorry pulls onto the ferry deck. The pilot waves us on. Just enough room for the wagon.')
      : landing(r) === 'skiff' ? L('Le bac est parti. Le passeur des Pins ouvre le gué. « Suis ma barque, il y a un trou à droite. »', 'The ferry is gone. The man from the Pines unlocks the ford. “Follow my boat. Deep water on the right.”')
      : L('Le bac est déjà sur l’autre rive. Une chaîne ferme le gué.', 'The ferry has reached the opposite bank. A chain blocks the ford.')
        + (r.cutters ? L(' La pince est sous le siège.', ' The cutters are under the seat.') : L(' La pince est restée à la maison.', ' The cutters are back home.'));
    case 'signal': return L('« Bienvenue au centre. Première à droite… » Un raclement de gorge. Onze secondes plus tard, la même voix, le même raclement.',
      '“Welcome to the shelter. First right…” A throat clears. Eleven seconds later, the same voice, the same cough.');
    case 'ridge': return L('Après une nuit sur le col, Hugo rallume la CB. Trois coups de baguette. La basse démarre. Le Cuistot reprend depuis le début. Il attend la guitare.',
      'After a night on the ridge, Hugo switches the CB back on. Three taps. The bass comes in. The Cook starts the count again. He’s waiting for the guitar.')
      + (r.week?.mixed ? L(' C’est le réglage de la répétition. Même le petit larsen.', ' It’s the mix from rehearsal. Even that little squeal of feedback.') : '');
  }
}
