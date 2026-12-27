import cone from '../assets/find-cone.webp';
import dispatch from '../assets/find-dispatch.webp';
import sum from '../assets/find-sum.webp';
import menu from '../assets/find-menu.webp';
import sleeve from '../assets/epic-vhs-sleeve.webp';
import photo from '../assets/find-photo.webp';

// The page is pinned to the snack's wall, the menu lies folded on its counter.
export const papers = { menu: [cone, menu], vhs: [dispatch, sleeve], photo: [sum, photo] } as const;
import { line as L } from '../engine/i18n';
import { ashtrayLead, hasWindowPrint } from '../core/lamp';
import { epicFlag, GARDEN_NIGHT } from '../core/epics';
import { hasStoveIdea, snackOpen } from '../core/stove';
import type { GameState } from '../core/types';

export type Find = 'menu' | 'vhs' | 'trail' | 'photo';

export const printMessage = () => L('De chez moi, je vois encore ta fenêtre. Je passe au snack et je rentre avant la nuit.',
  'I can still see your window from mine. I’m stopping by the snack counter and I’ll be home before dark.');

export function seenFind(state: GameState, kind: Find) {
  return epicFlag(state, 'notes.' + kind) | epicFlag(state, 'examined.' + kind) | (epicFlag(state, kind) ? 2 : 0);
}

/** The two papers under the till are independent of the menu at the back. */
export function windowLead(state: GameState) {
  if (state.day !== GARDEN_NIGHT || hasWindowPrint(state)) return null;
  const seen = seenFind(state, 'photo');
  if (seen & 2) return { words: L('J’ai laissé son tirage sous la caisse. Le rapporter à la fenêtre.', 'I left his print under the till. Bring it back to the window.') };
  if (seen & 1) return { words: L('Sous la caisse, un coin de papier dépasse encore de l’addition.', 'Under the till, a corner still sticks out behind the bill.') };
  if (epicFlag(state, 'band.pane')) return { words: L('6 h 12. Il a appelé du snack. Voir près de la caisse.', '6:12. He rang from the snack bar. Look by the till.') };
  return ashtrayLead(state) ? { words: L('Le voisin passait au snack. Regarder sous la caisse.', 'He stopped at the snack counter. Look under the till.') } : null;
}

/** A return visit starts with what Hugo actually read. A drive past the mail carrier gives no tip. */
export function snackLead(state: GameState) {
  if (!snackOpen(state.day) || hasStoveIdea(state)) return null;
  switch (seenFind(state, 'menu') & 3) {
    case 1: return { from: 'wall', words: L('Au snack, il me reste à lire le menu plié.', 'I still need to read the folded menu at the snack counter.') };
    case 2: return { from: 'menu', words: L('Au snack, il me reste à lire la page au mur.', 'I still need to read the page on the snack counter wall.') };
    case 3: return { from: 'both', words: L('J’ai laissé les deux papiers au snack. Les récupérer.', 'I left both papers at the snack counter. Go get them.') };
  }
  if (state.flags['road:mail'])
    return { from: 'mail', words: L('La Factrice a parlé d’un dessin du cuistot au snack.', 'The mail carrier mentioned a drawing by the cook at the snack counter.') };
  return epicFlag(state, 'found.cone')
    ? { from: 'cone', words: L('Retrouver l’autre moitié du cornet au snack.', 'Find the other half of the paper cone at the snack counter.') } : null;
}

/** The snack counter gives an idea in two papers: neither is taken until both have been read. */
export const needsBothPapers = (kind: Find): boolean => kind === 'menu';

export function story(kind: Find) {
  switch (kind) {
    case 'menu': return {
      title: L('Le snack, au fond de l’épicerie', 'The snack, at the back of the grocery'), first: L('Page punaisée au mur', 'Page pinned to the wall'), second: L('Menu plié', 'Folded menu'),
      opening: L('Le cuistot roule ses cornets de frites dans de vieux magazines. Une page a fini punaisée au mur, au-dessus du comptoir. Près de la friteuse, son menu, plié.', 'The cook rolls his fry cones out of old magazines. One page ended up pinned to the wall above the counter. By the fryer, his menu, folded.'),
      other: L('Une page de reportage. Viêt Nam. Un soldat de dos, un réservoir sanglé aux épaules, un tuyau, une lance, et au bout de la lance, le feu. La légende est déchirée. Une giclée de friture a fait un rond sur le réservoir.', 'A page from a news report. Vietnam. A soldier seen from behind, a tank strapped to his shoulders, a hose, a lance, and at the end of the lance, fire. The caption is torn off. A splash of frying oil left a ring on the tank.'),
      clue: L('Sous les prix, le cuistot a fait d’un rond de gras un bouton de four, l’encoche entre 0 et 1. Dessous, au crayon : « La tienne crache toujours à ce cran-là ? Fais-la régler, ducon. » C’est lui qui te l’avait montée.', 'Beneath the prices the cook turned a grease ring into an oven dial, its notch between 0 and 1. Under it, in pencil: “Does yours still spit at that notch? Get it fixed, you clown.” He was the one who fitted it for you.'),
      act: L('Emporter les deux papiers', 'Take both papers'), result: L('Il reste une punaise au mur et un rond de gras sur le comptoir. La page et le dessin tiennent dans ta poche, l’un sur l’autre.', 'A drawing pin is left on the wall and a grease ring on the counter. The page and the drawing fit in your pocket, one on the other.')
    };
    case 'vhs': return {
      title: L('Sur le chariot des colis', 'On the parcel trolley'), first: L('Bordereau', 'Dispatch slip'), second: L('Jaquette cornée', 'Dog-eared sleeve'),
      opening: L('Sous la ficelle, un coin de carton a blanchi à force de passer de main en main.', 'A cardboard corner under the string has worn white from handling.'),
      other: L('Le bordereau porte le poids du colis et le tampon de la poste. Au dos, une ligne au stylo : « Tournée B. Titulaire absent, remplaçante en service. »', 'The slip gives the parcel weight and the postmark. On the back, a line in biro: “Round B. Regular postman absent, relief on duty.”'),
      clue: L('Une jaquette vide, renvoyée par le vidéoclub. Sur l’étiquette de retour, une case cochée : « cassette non rendue ». Tu sais chez qui elle est. Sous le rabat, le facteur a entouré sa sacoche. « Pour ma première cascade, vous me comptez double. »', 'An empty sleeve, sent back by the video shop. On the return label, one box is ticked: “tape not returned”. You know who has it. Under the flap the postman circled his satchel. “For my first stunt, you count me double.”'),
      act: L('Glisser la jaquette dans sa poche', 'Pocket the sleeve'), result: L('La ficelle serre encore le bordereau. Tu gardes la jaquette et la dédicace du facteur. Au dos, quatre vignettes : les halles, le cinéma, le dessous des rails, le garage. La cinquième est arrachée.', 'The string still holds the dispatch slip. You keep the sleeve and the postman’s dedication. On the back, four stills: the market hall, the cinema, under the tracks, the garage. The fifth is torn off.')
    };
    case 'trail': return {
      title: L('Devant l’établi', 'By the workbench'), first: L('Sillons parallèles', 'Parallel grooves'), second: L('Petites empreintes', 'Small prints'),
      opening: L('Quelque chose a traversé la poussière sous l’établi. Deux pistes se croisent.', 'Something crossed the dust under the bench. Two trails meet.'),
      other: L('Les raies gardent le même écart et s’arrêtent au pied de l’établi. On a traîné une caisse.', 'The grooves stay the same distance apart and stop at the bench leg. Someone dragged a crate.'),
      clue: L('Quatre doigts, un coussinet. La petite patte tient tout entière dans le pas de l’adulte. Les griffes pointent vers la sortie.', 'Four toes and a pad. The little paw fits inside the adult’s print. The claws point towards the way out.'),
      act: L('Marquer le pas à la craie', 'Mark the print in chalk'), result: L('Un croissant de craie longe le petit pas. Les pointes des griffes restent bien visibles.', 'A chalk crescent follows the little paw. The claw tips are still visible.')
    };
    case 'photo': return {
      title: L('Au pied de la caisse', 'Beside the till'), first: L('Papier quadrillé', 'Squared paper'), second: L('Coin de tirage', 'Photograph corner'),
      opening: L('Un bord blanc dépasse sous la caisse. Le papier brille là où un pouce a frotté.', 'A white edge sticks out beneath the till. A thumb has polished the paper.'),
      other: L('Une addition au crayon. Sur la vitre juste au-dessus, trois traces de doigts gras. Tu frottes la quatrième. La poudre blanche est de l’autre côté.', 'A pencilled bill. Three greasy fingerprints on the window just above it. You rub at the fourth. The white dust is on the other side.'),
      clue: L('Ton cendrier ébréché, photographié de chez lui, à travers ta vitre. Au dos, il a écrit « ', 'Your chipped ashtray, photographed from his place, through your windowpane. On the back he wrote “') + printMessage() + L(' »', '”'),
      act: L('Emporter le tirage', 'Take the photograph'), result: L('La feuille quadrillée reste sous la caisse. Sur le tirage en poche, la lumière accroche l’encoche du cendrier.', 'The squared paper stays under the till. In your pocket print, light catches the chip in the ashtray.')
    };
  }
}
