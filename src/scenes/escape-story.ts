import type { EscapeEnding, Move, Route, Stop } from '../core/escape';
import { CONVOY } from '../core/escape';
import { line as L } from '../engine/i18n';

export const endingNames = (): Record<EscapeEnding, string> => ({
  detour: L('La déviation', 'The detour'),
  cold: L('Il avait juste un rhume', 'He just had a cold'),
  bus: L('Le dernier bus', 'The last bus'),
  survivors: L('Les survivants', 'The survivors'),
});

export const titles = (): Record<Stop, string> => ({
  call: L('Deux voix sur la CB', 'Two voices on the CB'),
  seat: L('Trois coups sur la vitre', 'Three taps on the glass'),
  boot: L('Sous la banquette', 'Under the back seat'),
  fork: L('La départementale', 'The fork'),
  station: L('Chez Fernand', 'Fernand’s filling station'),
  barrier: L('Le barrage', 'The roadblock'),
  bridge: L('D’une rive à l’autre', 'Across the river'),
  crossing: L('Sous les rails', 'Under the tracks'),
  signal: L('Bienvenue', 'Welcome'),
});

export function labels(r: Route): Record<Move, string> {
  return {
    pack: L('Ouvrir le coffre', 'Open the boot'),
    leonie: L('Prendre Léonie, la receveuse', 'Take Léonie, the bus conductor'),
    marcel: L('Prendre Marcel, le cheminot', 'Take Marcel, the railwayman'),
    alone: L('Partir seul avec les deux objets', 'Go alone with both items'),
    can: L('Garder le bidon · laisser la pince', 'Keep fuel · leave cutters'),
    cutters: L('Garder la pince · laisser le bidon', 'Keep cutters · leave fuel'),
    inspect: L('Examiner le panneau', 'Inspect the sign'),
    tracks: L('Suivre les traces à gauche', 'Follow the tracks left'),
    arrow: L('Suivre la flèche à droite', 'Follow the arrow right'),
    receipt: L('Retourner le ticket', 'Turn over the receipt'),
    fill: L('Faire le plein et repartir', 'Refuel and drive on'),
    rush: L('Filer au barrage', 'Drive straight to the roadblock'),
    ledger: L('Ouvrir le registre', 'Read the register'),
    vouch: L('Répondre de ', 'Vouch for ') + (r.passenger === 'marcel' ? 'Marcel' : 'Léonie'),
    drop: L('Laisser le comité décider', 'Hand them over to the committee'),
    pass: L('Montrer la banquette vide', 'Show the empty back seat'),
    stone: L('Traverser sur le pont de pierre', 'Take the stone bridge'),
    rail: L('Descendre sous le pont de fer', 'Drive down beneath the iron bridge'),
    wait: L('Attendre le dernier bus', 'Wait for the last bus'),
    cross: L('Prendre le bac du convoi', 'Board the convoy ferry'),
    cut: L('Couper la chaîne du gué', 'Cut the chain across the ford'),
    return: L('Revenir par la déviation', 'Take the diversion back'),
    welcome: L('Suivre la voix vers le centre', 'Follow the voice to the shelter'),
    silence: L('Couper la CB et garder le cap', 'Switch off the CB and keep going'),
  };
}

export function account(r: Route, log: readonly Move[]): string {
  const withLeonie = r.passenger === 'leonie';
  const withMarcel = r.passenger === 'marcel';
  switch (r.ending) {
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
    case 'call': return L('Vendredi, deux voix ont parlé du pont. Ce matin la barrière ferme à 11 h. Si je pars, les copains joueront sans moi dimanche.',
      'On Friday two voices mentioned the bridge. This morning the barrier closes at 11. If I leave, the band will play without me on Sunday.');
    case 'seat': return L('Une seule place. Léonie tient deux tickets de car. Marcel tousse dans sa manche. « Un rhume. J’ai dormi au dépôt. » Il garde le poignet sous sa veste.',
      'One seat. Léonie holds two bus tickets. Marcel coughs into his sleeve. “A cold. Slept at the depot.” He keeps his wrist inside his jacket.');
    case 'boot': return L('Pour relever le siège, il faut décharger quelque chose. La jauge tient jusqu’au pont. Après, il faudra du carburant. La pince coupe les chaînes.',
      'To lift the seat you have to unload something. The tank will get you to the bridge. Beyond that you’ll need fuel. The cutters can snap a chain.');
    case 'fork': return (withLeonie ? L('« Mon car prenait à gauche. » ', '“My bus went left.” ')
      : withMarcel ? L('« À droite, je connais. » ', '“Right. I know this road.” ') : '')
      + (r.inspected ? L('La rouille dessine une flèche sur le poteau, pointe à gauche. Les écrous viennent d’être serrés.', 'A rust stain on the post outlines an arrow pointing left. The nuts were tightened recently.')
        : L('La flèche indique la droite. Deux sillons frais plongent à gauche dans les feuilles.', 'The arrow points right. Two fresh ruts cut left through the leaves.'));
    case 'station': return (log.includes('arrow') ? L('La déviation a coûté 28 minutes. ', 'The diversion cost 28 minutes. ') : '')
      + L('Le moteur de la pompe est froid. Un ticket dépasse du tiroir de la caisse.', 'The pump motor is cold. A receipt sticks out of the till.')
      + (r.can ? L(' Le bidon suffira.', ' The can will get us across.') : L(' Sans essence, pas de sortie en voiture.', ' Without fuel there’s no driving out.'));
    case 'barrier': return !r.passenger ? L('Le comité soulève la bâche, compte les sièges et regarde longuement la place vide.', 'The committee lifts the tarp, counts the seats and stares at the empty one.')
      : r.checked ? (withMarcel
        ? L('« Marcel · isolé après morsure au dépôt, vendredi 23 h. » Il défait son bandage. Deux marques noires.', '“Marcel · isolated after a bite at the depot, Friday 11 pm.” He unwraps his wrist. Two black marks.')
        : L('« Léonie · sortie autorisée pour le dernier ramassage. » Le tampon traverse le papier.', '“Léonie · cleared for the last collection.” The stamp has gone right through the paper.'))
      : L('« Je te reconnais. Tu devais rester au dépôt. » Un homme pose le registre sur le capot. Il attend ta signature.', '“I know you. You were supposed to stay at the depot.” A man puts the register on the bonnet. He wants your signature.');
    case 'bridge': return withMarcel ? L('Marcel montre le viaduc. « On faisait descendre les camions sous les rails. D’ici, la Brocanteuse ne pouvait rien voir. »',
      'Marcel points at the viaduct. “We sent the lorries under the tracks. The Dealer couldn’t see a thing from here.”')
      : L('La Brocanteuse dort sous les arches de pierre. En amont, un train de marchandises passe sur le fer. Quel pont indiquait le Radioamateur ?',
      'The Dealer sleeps under the stone arches. Upstream a freight train rattles over iron. Which bridge did the Ham mean?');
    case 'crossing': return !r.can ? L('Le moteur cale sur la rampe. Il reste assez de pente pour redescendre au village en roue libre.', 'The engine stalls on the ramp. You could still coast back down to the village.')
      : r.minutes <= CONVOY ? L('Les camions embarquent sous le viaduc, hors de vue du vieux pont. Le passeur garde une place pour le break.', 'Trucks board beneath the viaduct, hidden from the old bridge. The ferryman holds a space for the wagon.')
      : L('Le bac est déjà sur l’autre rive. Une chaîne ferme le gué.', 'The ferry has reached the opposite bank. A chain blocks the ford.')
        + (r.cutters ? L(' La pince est sous le siège.', ' The cutters are under the seat.') : L(' La pince est restée à la maison.', ' The cutters are back home.'));
    case 'signal': return L('« Bienvenue au centre. Première à droite… » Un raclement de gorge. Onze secondes plus tard, la même voix, le même raclement. Tout droit, des traces de pneus encore mouillées.',
      '“Welcome to the shelter. First right…” A throat clears. Eleven seconds later, the same voice, the same cough. Straight ahead, tyre tracks still wet.');
  }
}
