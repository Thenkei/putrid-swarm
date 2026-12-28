import type { EscapeEnding, Move, Route, Stop } from '../core/escape';
import { landing, PASS_SAVING } from '../core/escape';
import { line as L } from '../engine/i18n';
import { danceInvite } from './dance-ticket';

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
  ridge: L('Le quatrième coup', 'The fourth tap'),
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
    packAid: L('Suivre la famille pour le secourir', 'Follow the family to rescue him'),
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
    turn: L('Taper le quatrième coup et faire demi-tour', 'Tap back a fourth time and turn around'),
    stayOut: L('Se taire et continuer vers la plaine', 'Stay quiet and drive on into the plains'),
  };
}

function soloBus(week: Route['week']): string {
  if (week?.bus.includes('mail')) {
    switch (week.dance) {
      case 'carried': return L(`La Factrice monte. Hugo lui lit enfin le billet rose. « ${danceInvite()} » Au milieu de l’allée, elle s’arrête. Elle tourne la tête.`,
        `The Mail Carrier gets on. At last Hugo reads her the pink ticket. “${danceInvite()}” Halfway down the aisle she stops. She turns her head.`);
      case 'answered': return L('La Factrice tend la main à Hugo. Il a toujours son « Oui » dans la poche de sa veste jaune. Cette fois, c’est lui qui n’a pas fini sa tournée.',
        'The Mail Carrier holds out her hand to Hugo. Her “Yes” is still in the pocket of his yellow jacket. This time he’s the one who never finished his round.');
      case 'posted': return week.mowerStopped
        ? L('La Factrice pose sa sacoche sur le siège voisin. À chaque arrêt, elle l’enlève. À chaque départ, elle la remet.',
            'The Mail Carrier puts her satchel on the seat beside her. At every stop she lifts it off. Every time the bus pulls away she puts it back.')
        : L('À l’arrêt suivant, un homme aux souliers pleins d’herbe monte et tend le billet rose à la Factrice. Au premier virage, il lui marche sur le pied. Le car s’arrête. Ils dansent encore.',
            'At the next stop a man with grass clippings on his shoes boards and offers the Mail Carrier the pink ticket. At the first bend he steps on her toes. The bus stops. They’re still dancing.');
    }
  }
  return week?.bus.length === 1 ? L('La Maire monte seule. Elle tend la main à Hugo. De l’autre, elle lui barre la sortie.',
    'The Mayor gets on alone. She offers Hugo her hand. With the other she blocks his way out.')
    : L('Hugo se lève pour laisser descendre les voyageurs. Personne ne descend. Ils montent.',
      'Hugo gets up to let the passengers off. Nobody gets off. They get on.');
}

export function account(r: Route, log: readonly Move[]): string {
  const withLeonie = r.passenger === 'leonie';
  const withMarcel = r.passenger === 'marcel';
  switch (r.ending) {
    case 'sunday': return (r.week?.heardPane ? L('« C’est moi, ducon. » ', '“It’s me, idiot.” ') : '')
      + L('Un coup sur le micro. Dans le haut-parleur, un rire. ', 'One tap on the mic. Laughter over the speaker. ')
      + (withLeonie ? L('À la gare, Léonie poinçonne le deuxième ticket. « Le retour. Je le savais. » ', 'At the station Léonie punches the second ticket. “The return. I knew it.” ') : '')
      + (r.week?.oneArm ? L('Dans la remise, Hugo accorde sa guitare en sol ouvert. ', 'In the shed Hugo tunes his guitar to open G. ') : '')
      + L('Le Cuistot compte jusqu’à quatre. La guitare entre pile à l’heure. Dehors, le moteur tourne toujours.',
        'The Cook counts to four. The guitar comes in right on time. Outside, the engine’s still running.');
    case 'detour': return L('La nuit tombe. Hugo reconnaît sa boîte aux lettres de travers. Il avait promis de la redresser dimanche. ',
      'Night falls. Hugo recognises his crooked letterbox. He promised to straighten it on Sunday. ')
      + (withMarcel ? L('Il tire le loquet de sa portière. Par-dessus son épaule, une main le renfonce.',
          'He pulls up the lock on his door. A hand reaches over his shoulder and pushes it back down.')
        : L('Il sort sa clé. De l’autre côté de la porte, une autre clé tourne.',
          'He takes out his key. On the other side of the door another key turns.'));
    case 'cold': return (r.checked
      ? L('Depuis le barrage, Marcel n’arrête pas de le remercier. À la tombée de la nuit, il le remercie encore une fois, la bouche contre la nuque d’Hugo. ',
          'Marcel’s been thanking him ever since the roadblock. At nightfall he thanks him once more, his mouth against the back of Hugo’s neck. ')
      : L('À la tombée de la nuit, la manche de Marcel remonte enfin. Deux trous au poignet. « Hugo, arrête la… » ',
          'At nightfall Marcel’s sleeve finally rides up. Two punctures in his wrist. “Hugo, stop the…” '))
      + L('Dans le fossé, les essuie-glaces battent encore. Il ne pleut pas.', 'In the ditch the wipers are still going. It isn’t raining.');
    case 'bus': return L('Il fait nuit quand le dernier car s’arrête au cimetière. Le chauffeur ouvre les portes. ',
      'It’s dark when the last bus stops at the cemetery. The driver opens the doors. ')
      + (withLeonie ? L('Léonie serre la main d’Hugo. « Ça fait vingt ans que je fais cette ligne. Y a jamais eu d’arrêt ici. »',
          'Léonie squeezes Hugo’s hand. “I’ve worked this route twenty years. There’s never been a stop here.”')
        : withMarcel ? L('Marcel a cessé de tousser. Tous les passagers se tournent vers Hugo. Marcel aussi.',
          'Marcel has stopped coughing. Every passenger turns towards Hugo. So does Marcel.')
        : soloBus(r.week));
    case 'survivors': return withLeonie
      ? L('Au bas du col, Léonie déplie le deuxième ticket. Un retour. « C’est valable combien de temps ? » Elle enlève la date d’un coup de poinçon.',
          'At the foot of the pass Léonie unfolds the second ticket. A return. “How long is it good for?” She punches out the date.')
      : (log.includes('leonie') ? L('Dans la couture du siège vide, le deuxième ticket de Léonie. Un retour. ',
          'In the seam of the empty seat, Léonie’s second ticket. A return. ') : '')
        + L('Derrière la crête, une petite fille fait signe au break. Hugo s’arrête. Pour la première fois depuis sept jours, quelqu’un lui demande l’heure.',
          'Beyond the ridge a girl waves at the wagon. Hugo stops. For the first time in seven days someone asks him the time.');
  }

  switch (r.stop) {
    case 'call': return L('La route ouvre à 8 h 10. Dernier départ à 10 h. Le bac ferme à 11 h. Les bûcherons signalent un arbre en travers du col.',
      'Road opens at 8:10. Last departure at 10. The ferry closes at 11. Loggers report a fallen tree on the pass.');
    case 'farewell': return r.week?.drummer
      ? L('Trois coups sur la vitre. Le Cuistot attend le quatrième, la baguette en l’air. Hugo pose sa guitare sur les couvertures. « Bon. Je te garde ta place jusqu’à dimanche. »',
          'Three taps on the glass. The Cook waits for the fourth, drumstick raised. Hugo lays his guitar on the blankets. “Right. I’ll save your spot till Sunday.”')
      : L('Hugo attend trois coups sur la vitre. La fenêtre de la cuisine reste noire. Il cale la guitare avec le tablier du Cuistot. Il sent encore la friture.',
          'Hugo waits for three taps on the glass. The kitchen window stays dark. He pads the guitar with the Cook’s apron. It still smells of frying oil.');
    case 'seat': return L('Une seule place. Léonie détache deux tickets de car. « Un aller, ça suffit », dit Hugo. Elle replie le second. Marcel tousse dans sa manche. « Un rhume. J’ai dormi au dépôt. » Il garde le poignet couvert.',
      'One spare seat. Léonie tears off two bus tickets. “One way’s enough,” says Hugo. She folds up the second one. Marcel coughs into his sleeve. “A cold. Slept at the depot.” He keeps his wrist covered.');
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
      + (r.week?.depotKey ? L(' La clé du cheminot ouvre la voie de service.', ' The railwayman’s key fits the service gate.')
        : withMarcel ? L(' Marcel a la clé du dépôt.', ' Marcel has a depot key.') : '')
      + (withLeonie ? L(' Léonie saisit le cric. « Je ne le laisse pas là. »', ' Léonie grabs the jack. “I won’t leave him.”') : '')
      + (r.week?.wolves ? (r.week.familySeen
        ? L(' La famille de l’épicerie attend au bord d’un sentier. Le petit se retourne.', ' The family from the grocery waits by a path. The boy looks back.')
        : L(' Un couple attend au bord d’un sentier. Entre eux, un petit à la mèche claire se retourne.', ' A couple waits by a path. Between them a boy with a pale lock of hair looks back.')) : '');
    case 'station': return (log.includes('packAid') ? L('Avec les parents, on a soulevé le pin. Le passeur a filé au gué. Le petit m’a salué du menton. ',
      'With the parents’ help we lifted the pine. The ferryman headed for the ford. The boy gave me a nod. ') :
      r.rescued ? L('Le passeur a rejoint sa barque. ', 'The ferryman made it back to his boat. ') :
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
        ? L('« Vendredi, 23 h. Morsure. » Marcel défait son bandage. Deux marques noires. L’homme du Comité tend son stylo à Hugo. « Tu signes quand même ? »',
          '“Friday, 11 pm. Bite.” Marcel unwraps his wrist. Two black marks. The committee man holds out his pen to Hugo. “Still willing to sign?”')
        : L('Léonie pose le doigt sur sa ligne. « Le dernier ramassage, c’était moi. » Le tampon traverse le papier.', 'Léonie points to her name. “I was on the last collection.” The stamp has gone right through the paper.'))
      : withMarcel ? L('« Je te reconnais. Tu devais rester au dépôt. » L’homme au registre cherche un nom. Il attend ta signature.', '“I know you. You were supposed to stay at the depot.” The man with the register looks for a name. He wants your signature.')
        : L('Léonie tend sa carte de service. L’homme du Comité ouvre le registre du dépôt. « Il me faut aussi ta signature, Hugo. »',
          'Léonie offers her staff pass. The committee man opens the depot register. “I need your signature too, Hugo.”'));
    case 'bridge': return (log.includes('marcel') && log.includes('drop')
      ? L('Dans le rétro, Marcel lève la main pour dire au revoir. De l’autre, il la soutient. ',
          'In the mirror Marcel raises a hand to wave goodbye. His other hand holds it up. ') : '')
      + (withMarcel ? L('Marcel montre le viaduc. « On faisait descendre les camions sous les rails. D’ici, la Brocanteuse ne pouvait rien voir. »',
      'Marcel points at the viaduct. “We sent the lorries under the tracks. The Dealer couldn’t see a thing from here.”')
      : L('La Brocanteuse dort sous les arches de pierre. En amont, un train de marchandises passe sur le fer. Quel pont indiquait le Radioamateur ?',
      'The Dealer sleeps under the stone arches. Upstream a freight train rattles over iron. Which bridge did the Ham mean?'));
    case 'crossing': return !r.can ? L('Le moteur cale. On a laissé le bidon à la maison et filé sans faire le plein chez Fernand. D’ici, le break peut encore redescendre au village en roue libre.',
      'The engine stalls. We left the can behind and drove past Fernand’s without refuelling. From here the wagon can still coast back down to the village.')
      : landing(r) === 'ferry' ? L('Sous le viaduc, un camion se range sur le bac. Il reste juste la place du break. ', 'Beneath the viaduct a lorry pulls onto the ferry. Just enough room for the wagon. ')
        + (r.rescued ? L('« Ton père est au gué ! » Le pilote lâche la corde pour nous saluer des deux mains.',
            '“Your dad’s down at the ford!” The pilot drops the rope to wave with both hands.')
          : r.week ? L('Le pilote se penche. « Vous êtes passés par les Pins ? Vous avez vu mon père ? »',
            'The pilot leans over. “Did you come through the Pines? Did you see my dad?”')
          : L('Le pilote nous fait signe.', 'The pilot waves us on.'))
      : landing(r) === 'skiff' ? L('Le bac est parti. Le passeur des Pins ouvre le gué. « Suis ma barque, il y a un trou à droite. »', 'The ferry is gone. The man from the Pines unlocks the ford. “Follow my boat. Deep water on the right.”')
      : L('Le bac est déjà sur l’autre rive. Une chaîne ferme le gué.', 'The ferry has reached the opposite bank. A chain blocks the ford.')
        + (r.cutters ? L(' La pince est sous le siège.', ' The cutters are under the seat.') : L(' La pince est restée à la maison.', ' The cutters are back home.'));
    case 'signal': return L('« Bienvenue au centre. Première à droite… » Un raclement de gorge. Onze secondes plus tard, la même voix, le même raclement.',
      '“Welcome to the shelter. First right…” A throat clears. Eleven seconds later, the same voice, the same sound.')
      + (withMarcel ? L(' Dans le rétro, Marcel regarde le soleil. « Il se couche à quelle heure, ici ? »',
          'In the mirror Marcel is watching the sun. “What time does it set here?”') : '');
    case 'ridge': return L('Dimanche à l’aube, Hugo rallume la CB. Trois coups de baguette. Les mêmes que sur la vitre. ',
      'At dawn on Sunday Hugo switches the CB back on. Three taps of a drumstick. Just like on the glass. ')
      + (r.week?.mixed ? L('Il reconnaît la prise 4 de 2009. Le Cuistot a coupé la guitare. ',
          'He recognises take four from 2009. The Cook has muted the guitar. ')
        : L('La basse et la batterie tournent en boucle. Sans guitare. ', 'Bass and drums on a loop. No guitar. '))
      + (r.week?.heardPane ? L('« Avant le quatrième… dis-moi qui c’est. » ', '“Before the fourth one… tell me who’s there.” ')
        : L('« Allez, ducon. Je te garde pas ta place toute la vie. » ', '“Come on, idiot. I can’t keep your spot forever.” '))
      + L('Hugo pose le pouce sur le micro.', 'Hugo rests his thumb on the mic.');
  }
}
