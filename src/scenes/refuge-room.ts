import { discover, type FindingId } from './scene-evidence';
import { notebookButton } from './field-notebook';
import { epicFlag, markEpic } from '../core/epics';
import { kitchenPicture, type KitchenPicture } from '../core/pictures';
import { clockLabel } from '../core/game';
import { canReserveStove, hasDaylight, hasStoveIdea, kitchenStage, reserveStove, rig, RIG_HOURS, RIG_TOTAL_HOURS, rigDone, stoveReserved, stray, strayed, strayHours, wrongTurnHours, type RigStep, type WrongTurn } from '../core/stove';
import type { GameState } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { durationLabel, fmt, line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import kitchenDay from '../assets/epic-kitchen-day.webp';
import kitchenStoveAtDoor from '../assets/epic-kitchen-stove-door.webp';
import kitchenBottle from '../assets/epic-kitchen-rig-bottle.webp';
import kitchenLance from '../assets/epic-kitchen-rig-lance.webp';
import kitchenEmpty from '../assets/epic-kitchen-empty.webp';
import neighbourWindow from '../assets/epic-neighbour.webp';
import { lightRoomWindow, paintedRoom, type Detail } from './painted-room';

type Keepsake = 'stove' | 'lamp';
/** Something Hugo may do at a point of the kitchen. */
interface Act {
  label: string;
  /** The daylight it takes: written on its button, and a day with less left does not offer it. */
  hours: number;
  apply: (state: GameState) => GameState;
  /** What the room says once it is done; the room's own opening when it has nothing to add. */
  done?: string;
  /** The sound of the gesture, when it is not the room's usual one. */
  sound?: Sfx;
  /** What Hugo says aloud once the gesture is made; it is written under the picture too. */
  says?: 'vo_stove_rig';
}
/** A point of a room: what is read there, and what Hugo may do about it. */
interface Point extends Detail {
  /** What looking here writes in the notebook. (`finding` is the painted-room's own mark on the picture.) */
  evidence?: FindingId;
  /** The one gesture of the window with the lamp. */
  action?: string | undefined;
  /** The gestures of the kitchen: the right one, and what only looks like it. */
  acts?: Act[];
}
interface Room {
  art: string;
  ratio: number;
  opening: string;
  points: Point[];
}

// The kitchen at midday, one painting per state of the work.
const KITCHEN: Readonly<Record<KitchenPicture, string>> = {
  day: kitchenDay, stoveAtDoor: kitchenStoveAtDoor, bottleOnStove: kitchenBottle, lanceOnStove: kitchenLance, stoveGone: kitchenEmpty,
};
// Where things are on those paintings (percent): the stove at its wall, the stove at the door, the window, the table,
// and what only looks useful: the wall lamp, the town gas tap behind the stove, the jug of spoons, the sink.
// A point is a thumb wide on a phone: none of those shown together is nearer than that to another.
const AT_WALL = { x: 13, y: 61 } as const;
const AT_DOOR = { x: 80.5, y: 70 } as const;
const HOB = { x: 77, y: 50 } as const;
const DIAL = { x: 80, y: 54.5 } as const;
const WINDOW = { x: 37.5, y: 21 } as const;
const LAMP = { x: 9, y: 11 } as const;
const MAINS = { x: 6.5, y: 71 } as const;
const SPOONS = { x: 23, y: 46 } as const;
const SINK = { x: 41, y: 55 } as const;
const TABLE: Point = { x: 53, y: 66, evidence: 'table', label: L('Examiner la table', 'Inspect the table'), read: L('Deux assiettes, un seul couvert.', 'Two plates, one place setting.') };

/**
 * Day 2. Without the two papers of the snack the kitchen is only a kitchen. With them it is taken apart for
 * the three things of the magazine page, one gesture at a time, and each gesture changes the painting: the
 * stove is pulled to the door, the bottle strapped on it, the curtain rod and a burner made into a lance,
 * the dial set, and the whole thing pushed out on the porch. What is left is a room without a stove.
 *
 * Every gesture takes daylight, and the kitchen holds more than what is needed: a tap, a tube or a setting that
 * only looks right. What is wrong with each is in what is read there, for whoever reads before acting; trying
 * it costs its time and leaves the room as it was.
 */
function kitchenRoom(state: GameState): Room {
  const stage = kitchenStage(state);
  const room = (opening: string, points: Point[]): Room => ({ art: KITCHEN[kitchenPicture(stage)], ratio: 1280 / 540, opening, points });
  const gesture = (step: RigStep, label: string, done: string, sound?: Sfx): Act =>
    ({ label, hours: RIG_HOURS[step], apply: s => rig(s, step), done, ...(sound ? { sound } : {}) });
  /** Something that only looks like it: offered until it has been tried, then it says what it was. */
  const lure = (at: { x: number; y: number }, turn: WrongTurn, label: string, read: string, action: string, done: string, tried: string, sound: Sfx = 'deny'): Point =>
    strayed(state, turn)
      ? { ...at, label, read: tried }
      : { ...at, label, read, acts: [{ label: action, hours: wrongTurnHours(turn), apply: s => stray(s, turn), done, sound }] };
  if (stage === 'gone') {
    const lost = strayHours(state);
    // The work is counted once it is over, and what was lost with it.
    const tally = lost > 0
      ? L(` ${durationLabel(RIG_TOTAL_HOURS)} de travail, et ${durationLabel(lost)} de plus à démonter ce qu’il ne fallait pas.`, ` ${durationLabel(RIG_TOTAL_HOURS)} of work, and ${durationLabel(lost)} more taking apart what you should have left alone.`)
      : '';
    return room(L('Plus de gazinière. Un rectangle clair au mur, deux rayures jusqu’à la porte, des vis partout. Elle attend sur le perron, la bouteille sanglée dessus. Ce soir, elle crache dehors.', 'No stove left. A pale rectangle on the wall, two scrapes all the way to the door, screws everywhere. It waits on the porch with the bottle strapped on top. Tonight it spits outside.') + tally, [
      { ...AT_WALL, label: L('Regarder le mur', 'Look at the wall'), read: L('Un rectangle de plâtre propre, la grille du four posée dessous. La cuisine a l’air plus grande. Et plus bête.', 'A rectangle of clean plaster, the oven rack propped under it. The kitchen looks bigger. And sillier.') },
      TABLE,
    ]);
  }
  if (!hasStoveIdea(state)) {
    // Nothing to do here yet, but two things to notice: where last night's fries came from, and what the stove does.
    return room(L('Plus que deux raviolis. Le couvercle du four est encore tiède.', 'Two ravioli left. The oven lid is still warm.'), [
      {
        ...TABLE, evidence: 'cone',
        read: L('Deux assiettes, un seul couvert. Sous celle du dessus, aplati, un cornet du snack : une page de vieux magazine, grasse. Un reportage. Des bottes dans l’herbe, un tuyau qui traîne. En bas : « suite page 14 ». La suite est restée là-bas.', 'Two plates, one place setting. Flattened under the top one, a fry cone from the snack: a page of an old magazine, greasy. A news report. Boots in the grass, a hose trailing. At the bottom: “continued on page 14”. The rest stayed over there.'),
      },
      {
        ...AT_WALL, evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial'),
        read: L('Entre 0 et 1, elle crache une flamme longue comme l’avant-bras. C’est le cuistot du snack qui te l’a montée. Il devait repasser la régler.', 'Between 0 and 1 it spits a flame as long as your forearm. The cook from the snack fitted it for you. He was meant to come back and adjust it.'),
      },
    ]);
  }
  if (stage === 'untouched') {
    return room(L('La page et le dessin sont sur la table. Un réservoir, un tuyau, une lance. Tout est dans cette cuisine, mais rien n’est au bon endroit.', 'The page and the drawing are on the table. A tank, a hose, a lance. It is all in this kitchen, but none of it is in the right place.'), [
      {
        ...AT_WALL, label: L('Regarder la gazinière', 'Look at the stove'),
        read: L('Elle n’a pas bougé de son mur depuis que le cuistot l’a montée. Dehors, c’est par la porte.', 'It has not left its wall since the cook fitted it. Outside is through the door.'),
        acts: [gesture('pull', L('Tirer la gazinière jusqu’à la porte', 'Drag the stove over to the door'),
          L('Deux rayures sur le carrelage et, au mur, un rectangle plus clair. Elle est devant la porte. Il lui faut son réservoir.', 'Two scrapes on the tiles and a paler rectangle on the wall. It stands at the door. It needs its tank.'), 'crate')],
      },
      TABLE,
    ]);
  }
  if (stage === 'pulled') {
    return room(L('La gazinière est devant la porte. Il lui faut son réservoir.', 'The stove stands at the door. It needs its tank.'), [
      {
        ...AT_DOOR, evidence: 'bottle', label: L('Ouvrir le flanc de la gazinière', 'Open the side of the stove'),
        read: L('La bouteille de butane est dans son compartiment. Tu la soupèses : un fond. De quoi cracher huit fois, pas neuf.', 'The butane bottle sits in its compartment. You weigh it in your hands: the dregs. Enough to spit eight times, not nine.'),
        acts: [gesture('bottle', L('Sangler la bouteille sur le dessus', 'Strap the bottle on top'),
          L('Ta ceinture, deux tours de fil de fer, une cale. La bouteille tient sur la gazinière. Ton pantalon, moins. Reste la lance : un tube, et de quoi cracher au bout.', 'Your belt, two turns of wire, a wedge. The bottle holds on the stove. Your trousers, less so. That leaves the lance: a tube, and something to spit at the end of it.'))],
      },
      // Behind where it stood: gas without a bottom to it, in a tap painted over with the wall.
      lure(MAINS, 'mains', L('Regarder le robinet du mur', 'Look at the tap in the wall'),
        L('Là où elle était, un robinet de gaz de ville sort du mur, repeint avec lui. Du gaz sans fond de bouteille, et son tuyau ferait juste la longueur.', 'Where it stood, a town gas tap comes out of the wall, painted over with it. Gas with no bottom of a bottle to it, and its hose would just reach.'),
        L('Rebrancher la gazinière sur le gaz de ville', 'Connect the stove to the town gas'),
        L('Tu la repousses jusqu’au mur, tu branches, tu ouvres en grand. Rien. Pas un souffle. Le gaz de ville ne monte plus jusqu’ici depuis des années : c’est pour ça que le cuistot t’avait mis une bouteille. Tu la retires jusqu’à la porte. Deux rayures de plus.', 'You push it back to the wall, connect it, open it wide. Nothing. Not a breath. The town gas has not come this far up in years: that is why the cook fitted you a bottle. You drag it back to the door. Two more scrapes.'),
        L('Le robinet du gaz de ville. Mort depuis des années. Tu le savais, en plus.', 'The town gas tap. Dead for years. And you knew it.'), 'crate'),
      TABLE,
    ]);
  }
  if (stage === 'bottle') {
    const opening = L('La bouteille est sanglée sur la gazinière. Reste la lance : un tube, et de quoi cracher au bout.', 'The bottle is strapped on the stove. That leaves the lance: a tube, and something to spit at the end of it.');
    if (rigDone(state, 'rod')) {
      return room(opening, [
        { ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'), read: L('Deux crochets vides. La tringle est sur la gazinière, le rideau sur la chaise.', 'Two empty brackets. The rod is on the stove, the curtain on the chair.') },
        {
          ...HOB, label: L('Soulever le couvercle', 'Lift the lid'),
          read: L('Quatre brûleurs. Celui de devant se dévisse à la main. Au bout de la tringle, le tuyau enfilé de l’autre côté, ça fait une lance.', 'Four burners. The front one unscrews by hand. At the end of the rod, with the hose pushed on the other end, it makes a lance.'),
          acts: [gesture('burner', L('Monter un brûleur au bout de la tringle', 'Fit a burner to the end of the rod'),
            L('Le brûleur est ligaturé au bout de la tringle, le tuyau enfilé à l’autre bout. Ça ressemble à la photo. En plus laid. Reste le bouton du four.', 'The burner is wired to the end of the rod, the hose pushed on the other end. It looks like the photograph. Uglier. That leaves the oven dial.'))],
        },
      ]);
    }
    // A tube: the kitchen has four things as long as an arm, and one of them is of iron, straight and hollow.
    return room(opening, [
      {
        ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'),
        read: L('Le brise-bise tient sur une tringle en fer. Un tube creux, long comme le bras.', 'The half-curtain hangs on an iron rod. A hollow tube, as long as your arm.'),
        acts: [gesture('rod', L('Décrocher la tringle', 'Take the rod down'),
          L('Le rideau finit sur la chaise. La tringle est creuse d’un bout à l’autre. Il lui faut un brûleur.', 'The curtain ends up on the chair. The rod is hollow from end to end. It needs a burner.'), 'click')],
      },
      { ...HOB, label: L('Soulever le couvercle', 'Lift the lid'), read: L('Quatre brûleurs. Un brûleur, ça se dévisse. Mais au bout de quoi ? Il te faut un tube en fer.', 'Four burners. A burner unscrews. But onto the end of what? You need an iron tube.') },
      lure(LAMP, 'lamp', L('Regarder l’applique', 'Look at the wall lamp'),
        L('L’applique. Son bras est un tube de cuivre, long comme l’avant-bras, coudé en crosse. Le fil passe dedans.', 'The wall lamp. Its arm is a copper tube as long as your forearm, bent like a crook. The wire runs inside it.'),
        L('Démonter le bras de l’applique', 'Take the arm off the lamp'),
        L('Vingt minutes pour le décrocher, le fil avec. Dix pour regarder dedans : coudé comme il est, il cracherait vers tes genoux. Tu le revisses. L’applique penche.', 'Twenty minutes to get it down, wire and all. Ten to look through it: bent as it is, it would spit at your knees. You screw it back. The lamp hangs crooked.'),
        L('Elle penche, maintenant. Laisse-la.', 'It hangs crooked now. Leave it.'), 'click'),
      lure(SINK, 'tap', L('Regarder l’évier', 'Look at the sink'),
        L('Le col de cygne du robinet : du laiton, creux, solide. Il tient par un écrou, et derrière l’écrou il y a l’eau.', 'The swan neck of the tap: brass, hollow, solid. It is held by one nut, and behind the nut is the water.'),
        L('Dévisser le col de cygne', 'Unscrew the swan neck'),
        L('L’écrou a lâché d’un coup. L’eau aussi. Le temps de trouver la vanne sous l’évier, tu as les chaussettes trempées et, dans la main, un tube en S trop court. Tu le revisses. Tu éponges. Longtemps.', 'The nut gave all at once. So did the water. By the time you find the valve under the sink your socks are soaked and you are holding an S-shaped tube that is too short. You screw it back. You mop. For a long time.'),
        L('Il goutte, maintenant. Et le carrelage sèche.', 'It drips now. And the tiles are drying.'), 'crate'),
      lure(SPOONS, 'spoon', L('Regarder le pot à cuillères', 'Look at the jug of spoons'),
        L('Des cuillères en bois. La plus grande fait l’avant-bras : un manche tout trouvé.', 'Wooden spoons. The biggest is as long as your forearm: a handle ready-made.'),
        L('Essayer avec la grande cuillère', 'Try it with the big spoon'),
        L('Un quart d’heure à la tenir comme une lance, à chercher par où passerait le gaz. Il ne passe pas dans du bois plein. Et le bois, au bout d’une flamme, tu sais ce que ça devient. Tu la remets dans le pot.', 'A quarter of an hour holding it like a lance, working out where the gas would go. It does not go through solid wood. And wood at the end of a flame, you know what becomes of it. You put it back in the jug.'),
        L('Des cuillères. Pour la soupe.', 'Spoons. For soup.'), 'click'),
    ]);
  }
  const bare: Point = { ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'), read: L('Deux crochets vides. On voit mieux la cour sans le rideau.', 'Two empty brackets. You see the yard better without the curtain.') };
  if (!rigDone(state, 'dial')) {
    // The setting: the enamel says one thing, the cook's drawing another. Each try is a match and a quarter of an hour.
    const tries: Act[] = [];
    const miss = (turn: WrongTurn, label: string, done: string): void => {
      if (!strayed(state, turn)) tries.push({ label, hours: wrongTurnHours(turn), apply: s => stray(s, turn), done, sound: 'deny' });
    };
    miss('full', L('Ouvrir à fond, sur 6', 'Open it right up, to 6'),
      L('À fond. L’allumette au bout de la lance : une couronne bleue, bien sage. De quoi saisir une entrecôte, pas de quoi tenir une porte. Tu coupes, tu aères.', 'Right up. A match at the end of the lance: a blue crown, very well behaved. Enough to sear a steak, not to hold a door. You shut it off and air the room.'));
    miss('low', L('Ouvrir sur 1', 'Open it to 1'),
      L('Sur 1 : une veilleuse. De quoi garder un café chaud jusqu’à l’aube. Tu coupes.', 'On 1: a pilot light. Enough to keep a coffee warm until dawn. You shut it off.'));
    tries.push(gesture('dial', L('Ouvrir entre 0 et 1', 'Open it between 0 and 1'),
      L('Entre 0 et 1, là où il n’y a pas de cran. Elle tousse, puis elle crache : une flamme jaune, sale, longue comme l’avant-bras. Le cuistot avait raison de s’inquiéter. Tu coupes vite : c’est un fond de bouteille. Il n’y a plus qu’à la sortir.', 'Between 0 and 1, where there is no notch. It coughs, then it spits: a dirty yellow flame as long as your forearm. The cook was right to worry. You shut it off fast: these are the dregs of a bottle. All that is left is to get it outside.'), 'click'));
    return room(L('La lance est posée en travers de la gazinière. Reste le bouton du four.', 'The lance lies across the stove. That leaves the oven dial.'), [
      {
        ...DIAL, label: L('Examiner le bouton', 'Inspect the dial'),
        read: L('Zéro, puis six crans. Sur l’émail, une flèche gravée : « MAXI », vers le 6. Dans ta poche, le dessin du cuistot.', 'Zero, then six notches. On the enamel, an engraved arrow: “MAXI”, toward the 6. In your pocket, the cook’s drawing.')
          + (strayed(state, 'full') || strayed(state, 'low') ? L(' Il reste des allumettes.', ' There are matches left.') : ''),
        acts: tries,
      },
      bare,
    ]);
  }
  return room(L('La lance est en travers de la gazinière, le bouton entre 0 et 1. Il n’y a plus qu’à la sortir.', 'The lance lies across the stove, the dial between 0 and 1. All that is left is to get it outside.'), [
    {
      ...DIAL, evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial'),
      read: L('L’encoche du dessin tombe juste : entre 0 et 1, elle crache.', 'The notch in the drawing matches: between 0 and 1, it spits.')
        + (canReserveStove(state) ? L(' Tout y est. Mais le four est en morceaux, et ce fond de bouteille partira ce soir sur le perron. Demain, tu mangeras froid.', ' It is all here. But the oven is in pieces, and the dregs of that bottle go out on the porch tonight. Tomorrow you eat cold.') : ''),
      acts: [{ label: L('Sortir la gazinière sur le perron', 'Push the stove out on the porch'), hours: 0, apply: reserveStove, sound: 'door', says: 'vo_stove_rig' }],
    },
    bare,
  ]);
}

/** Day 3, when the stove on the porch was never fired up: the oven was given up for a trip that did not happen. */
export function stoveWaiting(): HTMLDetailsElement {
  const photo = el('img');
  photo.src = kitchenEmpty;
  photo.alt = L('La cuisine sans sa gazinière.', 'The kitchen without its stove.');
  return el('details', { class: 'epic-object stove-morning' }, [
    el('summary', { text: L('Gazinière', 'Stove') }),
    el('div', { class: 'stove-morning-photo' }, [photo]),
    el('p', { text: L('Elle a passé la nuit sur le perron, la bouteille pleine de son fond. Tu as démonté ta cuisine pour rien, et mangé froid quand même.', 'It spent the night on the porch, the bottle still holding its dregs. You took your kitchen apart for nothing, and ate cold all the same.') }),
  ]);
}

function windowView(done: boolean): Room {
  const opening = done
    ? L('La lampe éclaire le cendrier. De chez lui, il la verra.', 'The lamp lights the ashtray. From his place, he will see it.')
    : L('« Même la petite brûlure sur le bord… » Tu reconnais ton cendrier sur le tirage.', '“Even the little burn on the rim…” You recognise the ashtray in the print.');
  return {
    art: neighbourWindow, ratio: 1280 / 540, opening, points: [
      // The plectrum in the ash is drawn over the painting (painted-room.css): the only thing in the house that says he plays.
      { x: 16, y: 90, evidence: 'ashtray', label: L('Examiner le cendrier', 'Inspect the ashtray'), finding: 'plectrum', read: L('L’éclat est du côté de la rue. Sur la photo aussi. C’est bien ce rebord-là qu’on aperçoit d’en face. Dans la cendre, un médiator.', 'The chip faces the street. In the photo, too. This is the sill they can see from across the road. In the ash, a plectrum.') },
      {
        x: 9, y: 57, evidence: 'shade', closeup: { y: 85, scale: 1.34 }, label: L('Examiner la lampe', 'Inspect the lamp'), read: done ? opening : L('La vitre renvoie un reflet de l’abat-jour juste au-dessus de la brûlure.', 'The shade reflects in the pane just above the burn mark.'),
        action: done ? undefined : L('Poser la lampe à la fenêtre', 'Set the lamp in the window')
      },
    ]
  };
}

/** What the plaque on the house says under the room's name: what is waiting in there. */
function roomHint(state: GameState, stove: boolean): string {
  if (!stove) return epicFlag(state, 'lamp') ? '' : L('Le tirage est sur le bureau', 'The print is on the desk');
  if (stoveReserved(state)) return L('La gazinière est sur le perron', 'The stove is out on the porch');
  // Before the idea the kitchen only holds last night's dinner, and what was eaten it out of.
  if (!hasStoveIdea(state)) return epicFlag(state, 'found.cone') ? '' : L('Les restes d’hier soir', 'Last night’s leftovers');
  return kitchenStage(state) === 'untouched' ? L('La page est sur la table', 'The page is on the table') : L('La gazinière est en morceaux', 'The stove is in pieces');
}

/**
 * A room of the house, entered from the yard by its plaque on the house itself (day.ts sets it on the roof):
 * one press opens the room. The plaque calls for attention while something is left to do inside.
 */
export function refugeRoom(app: App, key: Keepsake, refresh?: () => void) {
  const stove = key === 'stove';
  const title = stove ? L('Cuisine', 'Kitchen') : L('Cendrier et lampe', 'Ashtray and lamp');
  const hint = el('small');
  const trigger = el('button', { class: 'house-room', onClick: open }, [el('strong', { text: title }), hint]);
  const label = () => {
    const state = app.state!;
    hint.textContent = roomHint(state, stove);
    hint.hidden = !hint.textContent;
    trigger.classList.toggle('house-room-calls', stove ? hasStoveIdea(state) && !stoveReserved(state) : !epicFlag(state, 'lamp'));
    trigger.setAttribute('aria-label', (stove ? L('Entrer dans la cuisine', 'Step into the kitchen') : L('Regarder par la fenêtre', 'Look out of the window')) + (hint.textContent ? ' · ' + hint.textContent : ''));
  };
  label();
  trigger.setAttribute('aria-haspopup', 'dialog');

  function open() {
    const note = el('p');
    note.setAttribute('role', 'status');
    // What Hugo says over the work is written under it: the subtitle band is behind the dialog.
    const said = el('p', { class: 'find-said' });
    said.hidden = true;
    const actions = el('div', { class: 'find-actions' });
    const frame = el('div', { class: 'room-frame' });
    const leave = el('button', { class: 'btn', text: L('Revenir à la cour', 'Back to the yard'), onClick: () => dialog.close() });
    // The kitchen's work is paid in daylight: the hour is in sight while it is spent.
    const clock = el('span', { class: 'room-clock' });
    clock.hidden = !stove;
    const tell = (spent = 0) => {
      const left = app.state!.hoursLeft;
      clock.textContent = (spent > 0 ? '−' + durationLabel(spent) + ' · ' : '') + clockLabel(left) + ' · ' + fmt(S().day.hoursLeft, { duration: durationLabel(left) });
      clock.classList.toggle('room-clock-spent', spent > 0);
    };
    const hoursAtOpen = app.state!.hoursLeft;
    const dialog = el('dialog', { class: 'garage-key-dialog refuge-room' }, [el('header', { class: 'find-heading' }, [el('h2', { text: title }), clock, notebookButton(app, stove ? 'menu' : 'photo')]), frame, note, said, actions]);
    dialog.setAttribute('aria-label', title);
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => {
      dialog.remove();
      // Daylight spent in here is the yard's too: its clock and what can still be built are drawn again.
      if (refresh && app.state!.hoursLeft !== hoursAtOpen) {
        refresh();
        app.ui.querySelector<HTMLElement>('.house-room')?.focus({ preventScroll: true });
        return;
      }
      label();
      trigger.focus({ preventScroll: true });
    }, { once: true });

    /** One gesture: the state it changes, its sound, then the room as it now is. */
    function commit(apply: (state: GameState) => GameState, refresh: () => void, sound: Sfx = stove ? 'crate' : 'bulb') {
      const next = apply(app.state!);
      if (next === app.state) return;
      app.state = next;
      app.save();
      audio.play(sound, .5);
      refresh();
      label();
    }

    function show(done?: Act) {
      const lit = Boolean(epicFlag(app.state!, key));
      const view = stove ? kitchenRoom(app.state!) : windowView(lit);
      const room = paintedRoom(view.art, view.ratio, view.opening, view.points, index => {
        const current = !stove && epicFlag(app.state!, key) ? windowView(true) : view;
        const point = index === null ? undefined : current.points[index];
        if (point?.evidence) discover(app, point.evidence);
        note.textContent = point?.read ?? current.opening;
        said.hidden = true;
        if (stove) tell();
        actions.replaceChildren(room.back, leave);
        // The kitchen is painted again after each gesture: the room and the points it offers have changed.
        let short = false;
        for (const act of point?.acts ?? []) {
          const go = el('button', {
            class: 'btn btn-primary', text: act.label + (act.hours > 0 ? ' · ' + durationLabel(act.hours) : ''),
            onClick: () => commit(act.apply, () => show(act), act.sound),
          });
          go.disabled = !hasDaylight(app.state!, act.hours);
          short ||= go.disabled;
          actions.insertBefore(go, leave);
        }
        if (short) note.textContent += L(' (Il ne reste plus assez de jour pour ça.)', ' (There is not enough daylight left for that.)');
        if (stove || !point?.action) return;
        const go = el('button', {
          class: 'btn btn-primary', text: point.action, onClick: () => commit(state => epicFlag(state, key) ? state : markEpic(state, key), () => {
            const text = windowView(true).opening;
            lightRoomWindow(room.image, true);
            room.image.alt = text;
            note.textContent = text;
            actions.replaceChildren(room.back, leave);
          })
        });
        actions.insertBefore(go, leave);
      });
      if (!stove) lightRoomWindow(room.image, lit);
      frame.style.setProperty('--room-ratio', String(view.ratio));
      // The new state of the room comes in over the old one: the work is seen being done.
      room.host.classList.add('room-arrives');
      frame.replaceChildren(room.host);
      actions.replaceChildren(room.back, leave);
      note.textContent = done?.done ?? view.opening;
      if (stove) tell(done?.hours);
      said.hidden = !done?.says;
      if (done?.says) {
        said.textContent = L('« ', '“') + S().voice[done.says] + L(' »', '”');
        say(done.says, { interrupt: true, subtitle: false });
      }
      // The next gesture swaps the painting: have every later one decoded before it is asked for.
      if (stove) for (const url of Object.values(KITCHEN)) new Image().src = url;
      (frame.querySelector<HTMLElement>('.room-point') ?? leave).focus({ preventScroll: true });
    }

    if (stove) void audio.prepareSample('vo_stove_rig');
    show();
    app.ui.append(dialog);
    dialog.showModal();
  }
  return trigger;
}
