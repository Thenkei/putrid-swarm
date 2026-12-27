import { weekdayOf } from '../core/calendar';
import { LOCATIONS } from '../core/data/locations';
import { isUnlocked, roundTripHours } from '../core/game';
import type { GameState, LocationId } from '../core/types';
import { fmt, line as L, S } from '../engine/i18n';

type Notice = { status: 'closed' | 'open'; title: string; words: string };

/** Reading the map never spends a visit. The news survives closing the map until
 * Hugo goes there, runs out of daylight or sees the next day's village. */
export function villageAccess(state: GameState, id: LocationId): Notice | null {
  const place = LOCATIONS[id];
  const closed = !isUnlocked(place, state.day);
  if (!closed && (state.day !== place.unlockDay || state.locations[id].visits
    || state.hoursLeft + 1e-9 < roundTripHours(place))) return null;

  const shut = (title: string, words: string): Notice => ({ status: 'closed', title, words });
  const open = (title: string, words: string): Notice => ({ status: 'open', title, words });
  switch (id) {
    case 'grocery':
      return closed ? shut(L('Repos du dimanche', 'Closed Sundays'), L(
        'Un mot du Cuistot. « Lundi, quand les pommes arrivent, je te cale la porte de côté. Passe par là, ducon. »',
        'A note from the Cook. “When the apples come Monday, I’ll prop the side door open for you. Use that one, idiot.”'))
        : open(L('Livraison de pommes', 'Apple delivery'), L(
          'Une cagette cale la porte de côté. Quelqu’un a enveloppé la clochette dans un torchon.',
          'An apple crate props the side door open. Someone’s wrapped the bell in a tea towel.'));
    case 'post':
      return closed ? shut(L('Guichet fermé le dimanche', 'Counter closed Sundays'), L(
        'Sur le volet, « Retrait des colis lundi ». Quelqu’un a gratté le nom du facteur. On voit le bois dessous.',
        '“Parcel collection Monday.” Someone’s scratched the postman’s name off the shutter, right down to the wood.'))
        : open(L('Relève de la tournée B', 'Relief on Round B'), L(
          'La remplaçante a levé le volet. Le manteau du titulaire pend encore au crochet.',
          'The relief carrier raised the shutter. The regular postman’s coat still hangs on its hook.'));
    case 'police':
      if (!closed) return open(L('Inventaire terminé', 'Inventory complete'), L(
        'Le Chef a levé la barrière. Il sort sa montre. « Deux fouilles par visite. Je compte. »',
        'The Chief’s raised the barrier. Out comes his watch. “Two searches per visit. I’m counting.”'));
      return shut(L('Cour barrée pour inventaire', 'Yard closed for inventory'), state.day === place.unlockDay - 1
        ? L('Le Chef recompte les scellés. Sur la barrière, il a punaisé le règlement de demain. Deux fouilles par visite.',
          'The Chief is counting the seals again. Tomorrow’s rules are pinned to the barrier. Two searches per visit.')
        : L('Le Chef a barré la cour. Il veut compter lui-même chaque pièce sous scellé avant de laisser entrer les voisins.',
          'The Chief’s closed the yard. He wants to count every sealed item himself before he lets the neighbours in.'));
    case 'townhall':
      if (!closed) return open(L('Distribution des panneaux', 'Election boards'), L(
        'La Maire a dégagé le perron. Elle donne ses panneaux deux par deux. « Le vote, c’est dimanche ! »',
        'The Mayor’s cleared the steps. She’s handing out boards in pairs. “Remember, we vote on Sunday!”'));
      return shut(L('Réservé au comité', 'Committee members only'), state.day === place.unlockDay - 1
        ? L('Le perron disparaît sous les panneaux. Sur le premier, « Servez-vous demain ». Sur le dernier, « Votez pour moi ».',
          'The steps are buried under election boards. On the first, “Help yourself tomorrow.” On the last, “Vote for me.”')
        : state.day === 1
          ? L('Le comité prépare le bal à huis clos. Cette année, le Tondeur s’est porté volontaire pour livrer les fleurs.',
            'The committee’s setting up the dance behind closed doors. This year the Mower volunteered to bring the flowers.')
          : L('Porte close. Par la fenêtre, je vois un coin de papier rose dépasser de l’affiche du bal.',
            'Door’s still locked. Through the window I can see a corner of pink paper sticking out behind the dance poster.'));
    default: return null;
  }
}

export function openingDate(day: number) {
  const s = S();
  return fmt(s.map.locked, { n: day, weekday: s.weekday[weekdayOf(day)] });
}

/** Short enough to sit over the village painting, before choosing a pin. */
export function openingNews(state: GameState): string | null {
  const fresh = (id: LocationId) => villageAccess(state, id)?.status === 'open';
  if (fresh('grocery') && fresh('post')) return L(
    'L’épicerie a reçu ses pommes. À la Poste, une autre main lève le volet.',
    'The apples are in at the grocery. A different hand lifts the post office shutter.');
  if (fresh('grocery')) return L('À l’épicerie, le Cuistot m’a laissé la porte de côté ouverte.',
    'The Cook’s left the side door of the grocery open for me.');
  if (fresh('post')) return L('Le volet de la Poste est levé. Le nom du facteur a disparu.',
    'The post office shutter is up. The postman’s name is gone.');
  if (fresh('police')) return L('Le Chef a levé la barrière du poste. La file commence déjà au virage.',
    'The Chief’s lifted the station barrier. The queue already reaches the bend.');
  if (fresh('townhall')) return L('La mairie ouvre au public. La Maire distribue de quoi barricader nos fenêtres.',
    'Town hall’s open to the public. The Mayor’s handing out boards for our windows.');
  return null;
}
