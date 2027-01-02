import { discover, type FindingId } from './scene-evidence';
import { confirmConvoy } from './day-choices';
import { notebookButton } from './field-notebook';
import { epicFlag } from '../core/epics';
import { canTrySignal, coldAshtraySeen, LAMP_HOURS, lampStrayed, lampWrongTurnHours, setLamp, strayLamp, windowCalls, windowStage, type LampWrongTurn } from '../core/lamp';
import { kitchenPicture, sirenPicture, type KitchenPicture, type SirenPicture } from '../core/pictures';
import { clockLabel } from '../core/game';
import { canReserveStove, hasDaylight, hasStoveIdea, kitchenStage, reserveStove, rig, RIG_HOURS, RIG_TOTAL_HOURS, rigDone, stoveReserved, stray, strayed, strayHours, wrongTurnHours, type RigStep, type WrongTurn } from '../core/stove';
import { canWindTape, freeTape, sleeveKept, sleeveSeen, TAPE_FREE_HOURS, tapeCardRead, tvCorner, tvCornerCalls } from '../core/tape';
import { SIREN_SECTORS, sirenPackFor, type SirenSector } from '../core/data/waves';
import { armSiren, canHangSiren, canPlanSiren, canSetSirenCall, canStraySiren, hangSiren, setSirenCall, SIREN_COST, SIREN_HOURS, SIREN_WORK_HOURS, sirenForNight, sirenOnCall, sirenPole, sirenReady, sirenStage, sirenStrayed, sirenStrayHours, sirenWrongTurnHours, straySiren } from '../core/siren';
import type { GameState } from '../core/types';
import { audio, type Sfx } from '../engine/audio';
import type { App } from '../engine/app';
import { el } from '../engine/dom';
import { daylightLabel, durationLabel, fmt, line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import kitchenDay from '../assets/epic-kitchen-day.webp';
import kitchenStoveAtDoor from '../assets/epic-kitchen-stove-door.webp';
import kitchenBottle from '../assets/epic-kitchen-rig-bottle.webp';
import kitchenRod from '../assets/epic-kitchen-rig-rod.webp';
import kitchenLance from '../assets/epic-kitchen-rig-lance.webp';
import kitchenEmpty from '../assets/epic-kitchen-empty.webp';
import neighbourWindow from '../assets/epic-neighbour.webp';
import tvCornerArt from '../assets/epic-vhs-room.webp';
import sirenBox from '../assets/siren-box.webp';
import sirenBoxCall from '../assets/siren-box-call.webp';
import sirenGate from '../assets/siren-gate.webp';
import sirenGateCall from '../assets/siren-gate-call.webp';
import sirenGateArmed from '../assets/siren-gate-armed.webp';
import sirenOrchard from '../assets/siren-orchard.webp';
import sirenOrchardCall from '../assets/siren-orchard-call.webp';
import sirenOrchardArmed from '../assets/siren-orchard-armed.webp';
import { leaveRoom, lightRoomWindow, paintedRoom, showRoom, type Detail, type Framing } from './painted-room';
import { livedScene, type Arrow } from './lived-scene';
import { television, type Television } from './television';
import { jammedTape } from './vhs-ejection';
import { snackLead } from './find-notes';
import { focusYardThing } from './yard-desk';
import './room-work.css';
import { roomDaylight, setWindowPrint } from './study-window';
import { setKitchenTable } from './kitchen-table';
import { prepareStoveOut, stoveGoesOut } from './stove-out';
import { tryLance } from './lance-try';
import { kitchenMorning } from './stove-return';
import { houseRoomMark } from './house-room';
import type { HouseOpening } from '../render/world';
import type { LanceFire } from '../render/lance-flame';

type Keepsake = 'stove' | 'lamp' | 'tape' | 'siren';
/** Something Hugo may do at a point of a room. */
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
  /** What burns at the end of the lance once it is done. */
  fire?: LanceFire;
  /** The arrows that make it, one move after another (scenes/lived-scene.ts): the way the thing goes, the turns of a screw. One arrow of its own when it has none. */
  keys?: readonly Arrow[];
  /** What it takes besides daylight, written on its button after the time. */
  price?: string;
  /** It cannot be paid for now: the button says what is missing, and waits. */
  lacking?: boolean;
  /** A line under its button: what it would come to from there. */
  forecast?: string;
}
/** A point of a room: what is read there, and what Hugo may do about it. */
interface Point extends Detail {
  /** What looking here writes in the notebook. (`finding` is the painted-room's own mark on the picture.) */
  evidence?: FindingId;
  /** The gestures offered here: the right one, and what only looks like it. */
  acts?: Act[];
}
interface Room {
  art: string;
  ratio: number;
  opening: string;
  points: Point[];
  /** The part of the painting the room is held on, when it is not the whole of it. */
  framing?: Framing;
  /** The window's lamp: whether it lights the sill. Left out of a room that has no such lamp. */
  lit?: boolean;
  /** Its work is paid in daylight: the hour is in the heading while it can be spent. */
  timed: boolean;
  /** The television corner's recorder: the film stuck half-way out of it is drawn over the painting. */
  jam?: boolean;
  /**
   * What Hugo makes of a thing he can only look at: that there is nothing to do here, and where the thread goes.
   * It is his thought, told after the reading of any thing of the room that offers no gesture, so that nobody
   * is left in front of it wondering what is expected.
   */
  lead?: string;
}

/** Something that only looks like it: offered until it has been tried, then it says what it was. */
/** Where a thing is on a painting, and its outline there. */
type Place = Pick<Detail, 'x' | 'y' | 'closeup' | 'shape'>;
function lurePoint(tried: boolean, at: Place, label: string, read: string, act: Act, was: string): Point {
  return tried ? { ...at, label, read: was } : { ...at, label, read, acts: [act] };
}

// How each gesture of the work is made. The stove is dragged to the right, where the door is; the bottle is lifted
// and belted; the rod unhooked, slid out and brought down; a burner comes off with one full turn the wrong way round;
// the dial goes to 1 and comes back a hair. What only looks right is made the same way: its arrows give nothing away.
const RIG_KEYS: Readonly<Record<RigStep, readonly Arrow[]>> = {
  pull: ['right', 'right', 'right', 'right'], bottle: ['up', 'up', 'left', 'right'], rod: ['up', 'left', 'down'],
  burner: ['left', 'down', 'right', 'up'], dial: ['right', 'left'],
};
const TURN_KEYS: Readonly<Record<WrongTurn, readonly Arrow[]>> = {
  mains: ['left', 'left', 'left'], lamp: ['left', 'down', 'right'], tap: ['left', 'down', 'right', 'up'], spoon: ['up', 'right'],
  full: ['right', 'right', 'right'], low: ['right', 'down'],
};
const LAMP_TURN_KEYS: Readonly<Record<LampWrongTurn, readonly Arrow[]>> = { curtain: ['left', 'right', 'left'], window: ['right', 'right'] };

// The kitchen at midday, one painting per state of the work.
const KITCHEN: Readonly<Record<KitchenPicture, string>> = {
  day: kitchenDay, stoveAtDoor: kitchenStoveAtDoor, bottleOnStove: kitchenBottle, rodOnStove: kitchenRod, lanceOnStove: kitchenLance, stoveGone: kitchenEmpty,
};
// Where things are on those paintings (percent): the stove at its wall, the stove at the door, the window, the table,
// and what only looks useful: the wall lamp, the town gas tap behind the stove, the jug of spoons, the sink.
// Each has the outline of the thing as it is painted there (`shape`, corner after corner, in percent of the
// painting): it is what lights up under the hand. No two outlines shown together have boxes that overlap, so that
// each stays a thumb apart on a phone. The night's paintings are framed the same: its stove lights by the same
// outlines (epic-night.ts).
export const AT_WALL = { x: 13, y: 61, shape: [[4.5, 29], [5.3, 27.4], [17, 27.7], [17.8, 29], [18.1, 45.8], [18.5, 46.3], [20, 44.7], [21.9, 43.3], [22.7, 43], [22.9, 43.4], [22.7, 44], [21.9, 44.6], [20.2, 45.7], [18.8, 47.1], [18.7, 48.2], [18.3, 51.6], [19.3, 52.1], [19.5, 52.9], [20.6, 54], [21.6, 55], [22.4, 56.3], [22.5, 100], [9.7, 100], [7.9, 100], [7.9, 92.5], [4.4, 88.5], [4.3, 53.5], [4.6, 51]] } as const;
/** Where the stove stood: the pale plaster, the oven rack and the tray left under it. */
const STOVE_PLACE = { x: 13, y: 61, shape: [[5.8, 28.2], [16.6, 28.2], [16.7, 37.5], [14.9, 40], [14.9, 51.4], [14.2, 51.9], [14.2, 54.2], [14.9, 55.2], [14.9, 77.2], [15.5, 78.1], [16.5, 92.6], [16.3, 94.1], [12, 96.9], [11, 95.8], [8, 97.6], [7.6, 97.2], [6, 79], [6.1, 77.2], [5.9, 73.9], [5.2, 73.4], [4.7, 71.4], [5.2, 69.3], [5.8, 68.8]] } as const;
export const AT_DOOR = { x: 80.5, y: 70, shape: [[75.2, 45.5], [87.2, 45.8], [87.7, 47.2], [87.7, 86.3], [86.5, 89.2], [74.2, 89], [73.9, 50.5], [73.9, 48.5]] } as const;
/** The stove at the door once the bottle is strapped on it: the stove, not the bottle. Below its lid, with the belt and the wire tied round it. */
const STRAPPED = [[87.7, 60.4], [88.1, 60.8], [88.1, 71], [87.7, 72.5], [87.7, 83.1], [86.8, 89.4], [86.3, 89.7], [74.3, 88.8], [73.9, 87.6], [73.9, 73.2], [73.5, 72.4], [73.5, 61.6], [73.9, 61.2]] as const;
export const HOB = { x: 77, y: 50, shape: [[74, 48.6], [75.5, 45.5], [75.9, 45.1], [79.3, 45.2], [79.6, 46.9], [81, 47.6], [82.7, 47.8], [86.2, 48.2], [87, 46.9], [87.1, 45.4], [87.6, 45.9], ...STRAPPED, [73.9, 50]] } as const;
/** The same under the curtain rod, which lies along its front edge. */
export const HOB_UNDER_ROD = { ...HOB, shape: [[74, 48.8], [87.7, 49.1], ...STRAPPED] } as const;
// The whole of it as it stands once the lance is across it: the stove, the bottle strapped on top, the lance and its hose. Looked at, it is its dial that is seen close.
const RIG = { x: 80, y: 54.5, shape: [[62.7, 50], [62.6, 48.3], [62.8, 47.8], [64.4, 47.2], [65.8, 47.5], [66.3, 46.4], [67.9, 46.3], [68, 46.9], [75, 46.9], [75.8, 45.4], [79.5, 45.3], [79.2, 43.8], [79.2, 40], [79, 39.5], [79, 34.8], [79.2, 30], [79.6, 27.5], [80.1, 26.1], [80.8, 25.5], [80.8, 20], [80.4, 19.2], [80.5, 18.2], [81.3, 17.4], [83.2, 17], [85.1, 17.4], [85.8, 18.2], [85.9, 19], [85.5, 20], [85.5, 22.3], [86.7, 22.6], [87.7, 24.8], [88.3, 27.5], [88.4, 31], [88, 36], [88.1, 40], [88.5, 43.5], [89.4, 46.3], [89.9, 45.8], [90.4, 46.5], [91.2, 45.8], [91.7, 46.8], [91.9, 48], [91.4, 49.3], [90.8, 49.5], [90.4, 48.7], [90.3, 50], [89.7, 52], [89, 52.7], [88.2, 51.8], [87.8, 50.6], ...STRAPPED, [73.9, 50], [73.9, 48.4], [67.9, 48.2], [67.8, 48.9], [66.3, 48.9], [66.1, 49.6], [65.5, 50.9], [64.4, 51.4], [63.1, 50.9]] } as const;
const ROUND_GERANIUM = [[48.6, 30.4], [48, 30.5], [48.2, 27], [48.2, 25.3], [47.8, 24.3], [47.2, 24], [46.5, 24.8], [46.3, 25.8], [46.6, 27], [45.7, 26.7], [45.5, 25.8], [45.2, 24.4], [44.6, 24.3], [44, 25], [43.7, 26.6], [44, 27.8], [43.1, 28.3], [42.9, 29.4], [41.9, 29.4], [42.1, 30.8], [42.6, 31.2], [42.1, 33.4], [42.8, 33.6]] as const;
const WINDOW = { x: 37.5, y: 21, shape: [[30.6, 0], [48.6, 0], ...ROUND_GERANIUM, [42.8, 35.6], [44.2, 35.8], [44.5, 39], [39, 39], [38.8, 37.3], [38.3, 35.9], [37.8, 36.2], [36.3, 35.9], [35.8, 36.6], [35.9, 39], [30.6, 39]] } as const;
/** The window while the sink under it is offered too: down to the hem of the half-curtain, clear of the tap. */
const WINDOW_OVER_SINK = { x: 37.5, y: 21, shape: [[30.6, 0], [48.6, 0], ...ROUND_GERANIUM, [42.8, 35.6], [30.6, 35.6]] } as const;
const LAMP = { x: 9, y: 11, shape: [[4.1, 6.5], [4.6, 4.8], [6, 5], [7.5, 6.3], [9, 3], [10.3, 1.2], [11.8, 1.8], [12.6, 5.5], [13.5, 8.5], [16.6, 13.2], [16.9, 15], [15.5, 17], [12.5, 17.8], [9.5, 17.3], [8.3, 15.8], [8.6, 14], [10.8, 9.5], [11.2, 6], [10.4, 4.2], [9.3, 6.5], [7.6, 8.3], [6, 9.2], [5, 10.3], [4.2, 9]] } as const;
const MAINS = { x: 6.5, y: 71, shape: [[4.9, 70], [5.3, 68.8], [6.6, 68.6], [7.2, 67.2], [9.1, 67.1], [9.2, 68.8], [8.3, 69.4], [9.2, 70.2], [9.2, 73], [6.4, 73.3], [5.6, 74], [4.9, 73]] } as const;
const SPOONS = { x: 23, y: 46, shape: [[21.2, 31.5], [21.8, 30.2], [22.3, 28.2], [23.3, 27.7], [24.2, 28.6], [25, 26.6], [26.3, 26.5], [26.8, 28.5], [26.7, 31.5], [25.8, 33.5], [25, 37.3], [26.1, 38.8], [26.1, 42.5], [25.2, 45], [25, 49.5], [24.2, 51], [22.5, 51], [21.9, 49], [21.9, 43], [22.2, 38], [22.5, 36.5], [21.5, 33.5]] } as const;
const SINK = { x: 41, y: 55, shape: [[34.3, 43.2], [34.7, 42.6], [35, 43.1], [35, 44.3], [35.7, 44.7], [35.9, 43.2], [36, 37.9], [35.8, 36.7], [36.2, 36], [36.4, 36.4], [37.8, 36.3], [38.3, 36], [38.7, 37.3], [38.9, 39.4], [38.6, 39.9], [38.2, 39.5], [38.3, 38.5], [38, 37.4], [36.4, 37.6], [36.5, 43.5], [36.7, 44.9], [37.5, 44.2], [37.4, 42.8], [37.8, 42.7], [38.1, 43.2], [38.1, 47.7], [38.4, 47.7], [38.5, 45.7], [39.3, 45.3], [40, 45.8], [40.1, 46.5], [40.3, 46.5], [40.4, 44.9], [41.7, 44.5], [42.8, 45], [42.9, 46.4], [43.5, 46.8], [43.7, 47.4], [48, 48.6], [48.2, 49], [48.2, 53.2], [48, 54.4], [45.1, 55.3], [37.5, 58], [37.5, 54.6], [38.2, 53.9], [38.1, 52], [35.5, 51], [35.4, 47.3], [34.8, 46.8], [34.3, 46.5]] } as const;
const CLOTH = [[42.9, 61.2], [45.2, 60.4], [45.1, 58.2], [46.1, 57.6], [47.1, 56.5], [48, 56.8], [49.1, 56], [49.8, 56.6], [50.1, 57.7], [50.7, 58.3], [50.4, 59.3], [51.3, 59.1], [51.1, 53.8], [52.2, 53.1], [53.4, 53.8], [53.2, 59.2], [53.7, 59.4], [53.9, 57], [54.5, 54.4], [54.6, 52.8], [54.2, 51.2], [52.4, 48.4], [52.1, 44.4], [54, 41], [55.4, 40], [57.1, 41], [58.2, 43.1], [58.9, 46.1], [57, 51], [57.1, 52.6], [57.8, 52.2], [58.2, 53.8], [58, 55.8], [57.4, 58], [57.5, 60], [63.5, 61.2], [64.4, 68], [64.8, 73.3]] as const, HEM = [[62, 74.1], [60.6, 76], [58, 78.9], [57.2, 80], [55, 82.9], [55, 86.1], [54.3, 89.9], [53.7, 88.2], [52.4, 86.1], [52.3, 85], [50, 84.2], [44.1, 82.1], [43, 81.9], [42.9, 78], [42.7, 74], [42.9, 71.8], [42.7, 68.7], [43.3, 68], [43.4, 63]] as const;
const TABLE: Point = { x: 53, y: 66, shape: [...CLOTH, [64.2, 74.9], [63.6, 77.4], [63, 75.5], [63, 73.3], ...HEM], evidence: 'table', label: L('Examiner la table', 'Inspect the table'), read: L('Un seul verre sur la nappe. Deux pommes dans le bol, pour faire nombre.', 'One glass on the tablecloth. Two apples in the bowl, to make up the numbers.') };
/** The same once the curtain is on the green chair: its lace covers the far corner of the cloth. */
const TABLE_BEHIND_LACE: Point = { ...TABLE, shape: [...CLOTH, [64.5, 74.7], [64, 75.7], [63.2, 74.4], [63, 73.2], ...HEM] };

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
  const room = (opening: string, points: Point[], lead?: string): Room =>
    ({ art: KITCHEN[kitchenPicture(stage)], ratio: 1280 / 540, opening, points, timed: true, ...(lead && { lead }) });
  const gesture = (step: RigStep, label: string, done: string, sound?: Sfx): Act =>
    ({ label, hours: RIG_HOURS[step], keys: RIG_KEYS[step], apply: s => rig(s, step), done, ...(sound ? { sound } : {}) });
  /** Something that only looks like it: offered until it has been tried, then it says what it was. */
  const lure = (at: Place, turn: WrongTurn, label: string, read: string, action: string, done: string, tried: string, sound: Sfx = 'deny'): Point =>
    lurePoint(strayed(state, turn), at, label, read, { label: action, hours: wrongTurnHours(turn), keys: TURN_KEYS[turn], apply: s => stray(s, turn), done, sound }, tried);
  if (stage === 'gone') {
    const lost = strayHours(state);
    // The work is counted once it is over, and what was lost with it.
    const tally = lost > 0
      ? L(` ${durationLabel(RIG_TOTAL_HOURS)} de travail, et ${durationLabel(lost)} de plus à démonter ce qu’il ne fallait pas.`, ` ${durationLabel(RIG_TOTAL_HOURS)} of work, and ${durationLabel(lost)} more taking apart what you should have left alone.`)
      : '';
    return room(L('Plus de gazinière. Un rectangle clair au mur, deux rayures jusqu’à la porte, des vis partout. Elle attend sur le perron, la bouteille sanglée dessus. Elle peut attendre.', 'No stove left. A pale rectangle on the wall, two scrapes all the way to the door, screws everywhere. It waits on the porch with the bottle strapped on top. It can wait.') + tally, [
      { ...STOVE_PLACE, label: L('Regarder le mur', 'Look at the wall'), read: L('Un rectangle de plâtre propre, la grille du four posée dessous. La cuisine a l’air plus grande. Et plus bête.', 'A rectangle of clean plaster, the oven rack propped under it. The kitchen looks bigger. And sillier.') },
      TABLE_BEHIND_LACE,
    // The work is over: in front of what is left Hugo says so, and where the rest happens.
    ], L('Plus rien à démonter ici. Une seule bouteille. Je la garde pour quand ça se bousculera au portail.', 'Nothing left to take apart here. One bottle. I’ll save it for a crowd at the gate.'));
  }
  if (!hasStoveIdea(state)) {
    // Nothing to do here yet, but two things to notice: where last night's fries came from, and what the stove does.
    // Once the cone has been read the kitchen has said all it has to say for now: it sends Hugo out, and says so.
    const hint = snackLead(state);
    const cone = hint?.from === 'cone';
    return room(cone
      ? L('Rien à bricoler dans cette cuisine pour l’instant. Sur la table, le cornet du snack ; la suite de sa page est restée là-bas, au fond de l’épicerie.', 'Nothing to tinker with in this kitchen for now. On the table, the fry cone from the snack; the rest of its page stayed over there, at the back of the grocery.')
      : hint?.words ?? L('Plus que deux raviolis. Le couvercle du four est encore tiède.', 'Two ravioli left. The oven lid is still warm.'), [
      {
        ...TABLE, evidence: 'cone',
        read: L('Un seul verre sur la nappe. Sous le torchon, aplati, un cornet du snack : une page de vieux magazine, grasse. Un reportage. Des bottes dans l’herbe, un tuyau qui traîne. En bas : « suite page 14 ». La suite est restée là-bas.', 'One glass on the tablecloth. Flattened under the tea towel, a fry cone from the snack: a page of an old magazine, greasy. A news report. Boots in the grass, a hose trailing. At the bottom: “continued on page 14”. The rest stayed over there.'),
      },
      {
        ...AT_WALL, evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial'),
        read: L('Entre 0 et 1, elle crache une flamme longue comme l’avant-bras. C’est le cuistot du snack qui te l’a montée. Il devait repasser la régler.', 'Between 0 and 1 it spits a flame as long as your forearm. The cook from the snack fitted it for you. He was meant to come back and adjust it.'),
      },
    // Nothing in the kitchen is a gesture yet: in front of each thing Hugo says so, and what is left to follow.
    ], cone
      ? L('Rien à bricoler ici pour l’instant. La suite de la page est restée au snack, au fond de l’épicerie.', 'Nothing to tinker with here for now. The rest of the page stayed at the snack, at the back of the grocery.')
      : hint?.words ?? L('Rien à bricoler ici pour l’instant. Et sous ce torchon, sur la table ?', 'Nothing to tinker with here for now. And under that tea towel, on the table?'));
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
  if (stage === 'bottle' || stage === 'rod') {
    const opening = L('La bouteille est sanglée sur la gazinière. Reste la lance : un tube, et de quoi cracher au bout.', 'The bottle is strapped on the stove. That leaves the lance: a tube, and something to spit at the end of it.');
    if (stage === 'rod') {
      return room(opening, [
        { ...WINDOW, label: L('Regarder la fenêtre', 'Look at the window'), read: L('Deux crochets vides. La tringle est sur la gazinière, le rideau sur la chaise.', 'Two empty brackets. The rod is on the stove, the curtain on the chair.') },
        {
          ...HOB_UNDER_ROD, label: L('Soulever le couvercle', 'Lift the lid'),
          read: L('Quatre brûleurs. Celui de devant se dévisse à la main. Au bout de la tringle, le tuyau enfilé de l’autre côté, ça fait une lance.', 'Four burners. The front one unscrews by hand. At the end of the rod, with the hose pushed on the other end, it makes a lance.'),
          acts: [gesture('burner', L('Monter un brûleur au bout de la tringle', 'Fit a burner to the end of the rod'),
            L('Le brûleur est ligaturé au bout de la tringle, le tuyau enfilé à l’autre bout. Ça ressemble à la photo. En plus laid. Reste le bouton du four.', 'The burner is wired to the end of the rod, the hose pushed on the other end. It looks like the photograph. Uglier. That leaves the oven dial.'))],
        },
      ]);
    }
    // A tube: the kitchen has four things as long as an arm, and one of them is of iron, straight and hollow.
    return room(opening, [
      {
        ...WINDOW_OVER_SINK, label: L('Regarder la fenêtre', 'Look at the window'),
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
    const miss = (turn: WrongTurn, fire: LanceFire, label: string, done: string): void => {
      if (!strayed(state, turn)) tries.push({ label, hours: wrongTurnHours(turn), keys: TURN_KEYS[turn], apply: s => stray(s, turn), done, sound: 'deny', fire });
    };
    miss('full', 'crown', L('Ouvrir à fond, sur 6', 'Open it right up, to 6'),
      L('À fond. L’allumette au bout de la lance : une couronne bleue, bien sage. De quoi saisir une entrecôte, pas de quoi tenir une porte. Tu coupes, tu aères.', 'Right up. A match at the end of the lance: a blue crown, very well behaved. Enough to sear a steak, not to hold a door. You shut it off and air the room.'));
    miss('low', 'pilot', L('Ouvrir sur 1', 'Open it to 1'),
      L('Sur 1 : une veilleuse. De quoi garder un café chaud jusqu’à l’aube. Tu coupes.', 'On 1: a pilot light. Enough to keep a coffee warm until dawn. You shut it off.'));
    tries.push({ ...gesture('dial', L('Ouvrir entre 0 et 1', 'Open it between 0 and 1'),
      L('Entre 0 et 1, là où il n’y a pas de cran. Elle tousse, puis elle crache : une flamme jaune, sale, longue comme l’avant-bras. Le cuistot avait raison de s’inquiéter. Tu coupes vite : c’est un fond de bouteille. Il n’y a plus qu’à la sortir.', 'Between 0 and 1, where there is no notch. It coughs, then it spits: a dirty yellow flame as long as your forearm. The cook was right to worry. You shut it off fast: these are the dregs of a bottle. All that is left is to get it outside.'), 'click'), fire: 'spit' });
    return room(L('La lance est posée en travers de la gazinière. Reste le bouton du four.', 'The lance lies across the stove. That leaves the oven dial.'), [
      {
        ...RIG, label: L('Examiner le bouton', 'Inspect the dial'),
        read: L('Zéro, puis six crans. Sur l’émail, une flèche gravée : « MAXI », vers le 6. Sur la table, le dessin du cuistot.', 'Zero, then six notches. On the enamel, an engraved arrow: “MAXI”, toward the 6. On the table, the cook’s drawing.')
          + (strayed(state, 'full') || strayed(state, 'low') ? L(' Il reste des allumettes.', ' There are matches left.') : ''),
        acts: tries,
      },
      bare,
    ]);
  }
  return room(L('La lance est en travers de la gazinière, le bouton entre 0 et 1. Il n’y a plus qu’à la sortir.', 'The lance lies across the stove, the dial between 0 and 1. All that is left is to get it outside.'), [
    {
      ...RIG, evidence: 'dial', label: L('Examiner le bouton', 'Inspect the dial'),
      read: L('L’encoche du dessin tombe juste : entre 0 et 1, elle crache.', 'The notch in the drawing matches: between 0 and 1, it spits.')
        + (canReserveStove(state) ? L(' Tout y est. Mais le four est en morceaux, et il reste à peine de quoi tenir une sortie. Demain, tu mangeras froid.', ' It is all here. But the oven is in pieces, and there’s barely enough left in that bottle for one outing. Tomorrow you eat cold.') : ''),
      acts: [{ label: L('Sortir la gazinière sur le perron', 'Push the stove out on the porch'), hours: 0, keys: ['right', 'right'], apply: reserveStove, sound: 'door', says: 'vo_stove_rig' }],
    },
    bare,
  ]);
}

/** Day 3, when the stove on the porch was never fired up: the oven was given up for a trip that did not happen. */
export function stoveWaiting(): HTMLButtonElement {
  return kitchenMorning({
    hint: L('Gazinière', 'Stove'),
    art: kitchenEmpty, ratio: 1280 / 540,
    alt: L('La cuisine sans sa gazinière.', 'The kitchen without its stove.'),
    told: L('La gazinière attend sur le perron. Il reste du gaz pour une seule sortie. Les raviolis, eux, n’ont jamais été aussi froids.', 'The stove waits on the porch. Enough gas for one outing. The ravioli have never been colder.'),
  });
}

// Where things are on the window painting (percent of the whole painting): the ashtray and the desk lamp on the sill,
// and what only looks like a signal: the curtain, and the middle of the sill in the open pane.
const ASHTRAY = { x: 16, y: 90, shape: [[10.2, 86], [10.95, 83.7], [12.7, 82.1], [15.25, 81.55], [18.4, 82], [20.3, 83.3], [21.5, 85.6], [21.6, 92], [20.7, 94.8], [18.4, 96.4], [15.6, 96.9], [12.5, 96], [10.65, 93.9], [10.2, 91.1]] } as const;
const DESK_LAMP = { x: 9, y: 57, closeup: { y: 85, scale: 1.34 }, shape: [[6.1, 31.5], [7.8, 28.3], [9.5, 28.9], [11.5, 36.3], [14.2, 39.3], [16.5, 47.6], [13.7, 52.5], [9.75, 55.5], [5.8, 56.7], [5.3, 49], [6.2, 38.1], [3.6, 41.8], [2.9, 56], [4.2, 72], [5, 78.3], [2.5, 78.3], [2.8, 71], [1.8, 54], [2.5, 41.5], [5.7, 35.6]] } as const;
const CURTAIN = { x: 3.5, y: 22, shape: [[0, 0], [7.4, 0], [6.9, 8], [6.2, 16], [5.6, 24], [5.45, 27.2], [0, 27.2]] } as const;
const MID_SILL = { x: 34, y: 88, shape: [[22.7, 78.4], [30, 80.7], [38, 83.3], [46, 86.2], [46, 100], [22.7, 100]] } as const;
/** By day the room is held on the sill. The wicket, and the man the night will find at it, stay out of the frame. */
const SILL: Framing = [0, 0, .46, 1];

/**
 * Day 3, the window of the study, in the painting of the night held on its sill. In the morning it is only a sill:
 * a cold ashtray, which says the cook did not come by and sends Hugo to his counter, and a lamp that lights the
 * sill and no further. With the cook's print it has a question: the photograph shows the ashtray and not the lamp,
 * so what he sees from his place is not the lamp but what it lights. One gesture answers it and moves nothing: the
 * shade turned down onto the ashtray. On each side of it stands something that only looks like a signal (the lamp
 * in the middle of the pane, the curtain waved), which costs its quarter of an hour and says why it was wrong.
 */
function windowRoom(state: GameState): Room {
  const stage = windowStage(state);
  const room = (opening: string, points: Point[], lead?: string): Room =>
    ({ art: neighbourWindow, ratio: 1280 / 540, opening, points, framing: SILL, lit: stage === 'set', timed: stage !== 'before', ...(lead && { lead }) });
  const lure = (at: Place, turn: LampWrongTurn, label: string, read: string, action: string, done: string, tried: string, sound: Sfx): Point =>
    lurePoint(lampStrayed(state, turn), at, label, read, { label: action, hours: lampWrongTurnHours(turn), keys: LAMP_TURN_KEYS[turn], apply: s => strayLamp(s, turn), done, sound }, tried);
  if (stage === 'before') {
    // Once the ashtray has been looked at the sill has said all it has to say: it sends Hugo out, and says so.
    const opening = coldAshtraySeen(state)
      ? L('Rien à allumer à cette fenêtre pour l’instant. Le cendrier est froid : si le cuistot ne passe plus, c’est à toi d’aller voir à son comptoir, au fond de l’épicerie.', 'Nothing to light at this window for now. The ashtray is cold: if the cook no longer comes by, it is for you to go and see at his counter, at the back of the grocery.')
      : L('Le rebord de la fenêtre du bureau : un cendrier, une lampe.', 'The sill of the study window: an ashtray, a lamp.');
    return room(opening, [
      {
        ...ASHTRAY, evidence: 'coldAshtray', finding: 'plectrum', label: L('Examiner le cendrier', 'Inspect the ashtray'),
        read: L('Un mégot, de la cendre froide. D’habitude, le cuistot passe avant que tu en sois là. Il doit être à son comptoir.', 'A butt, cold ash. As a rule the cook comes by before you get to that. He must be at his counter.'),
      },
      {
        ...DESK_LAMP, label: L('Examiner la lampe', 'Inspect the lamp'),
        read: L('La lampe du bureau. Un col de cygne, un abat-jour en tôle. Elle éclaire le rebord, pas plus loin.', 'The desk lamp. A swan neck, a tin shade. It lights the sill and no further.')
          // Whoever took the arm off the kitchen's wall lamp the day before is told so, once more.
          + (strayed(state, 'lamp') ? L(' Celle-là, tu la laisses entière.', ' This one you leave in one piece.') : ''),
      },
    // Nothing on the sill is a gesture this morning: in front of each thing Hugo says so, and what is left to follow.
    ], coldAshtraySeen(state)
      ? L('Rien à allumer ici pour l’instant. Son comptoir, c’est au fond de l’épicerie.', 'Nothing to light here for now. His counter is at the back of the grocery.')
      : L('Rien à allumer pour l’instant. Et ce cendrier, à côté ?', 'Nothing to light for now. And that ashtray, beside it?'));
  }
  // The plectrum in the ash is drawn over the painting (painted-room.css): the only thing in the house that says he plays.
  const ashtray: Point = { ...ASHTRAY, evidence: 'ashtray', finding: 'plectrum', label: L('Examiner le cendrier', 'Inspect the ashtray'), read: L('L’éclat est du côté de la rue. Sur la photo aussi. C’est bien ce rebord-là qu’on aperçoit d’en face. Dans la cendre, un médiator.', 'The chip faces the street. In the photo, too. This is the sill they can see from across the road. In the ash, a plectrum.') };
  const lit = L('La lampe éclaire le cendrier. De chez lui, il la verra.', 'The lamp lights the ashtray. From his place, he will see it.');
  if (stage === 'set') {
    // Set, the lamp leaves nothing to do at the window: Hugo says so, and when it will count.
    return room(lit, [ashtray, { ...DESK_LAMP, label: L('Examiner la lampe', 'Inspect the lamp'), read: lit }],
      L('Plus rien à régler ici. Le reste se joue cette nuit.', 'Nothing left to set here. The rest is played out tonight.'));
  }
  return room(L('Le tirage contre la vitre, le rebord derrière. Sur la photo : le cendrier, sa brûlure, un bout de montant. Pas la lampe. De chez lui, il ne voit de ta fenêtre que ce coin-là.', 'The print against the pane, the sill behind it. In the photograph: the ashtray, its burn, a bit of the frame. Not the lamp. From his place, that corner is all he sees of your window.'), [
    ashtray,
    {
      ...DESK_LAMP, label: L('Examiner la lampe', 'Inspect the lamp'),
      read: L('La lampe du bureau, derrière le rideau. Sur le tirage, on ne la voit pas : on ne verrait que ce qu’elle éclaire. L’abat-jour pivote.', 'The desk lamp, behind the curtain. It is not in the print: all you would see is what it lights. The shade swivels.')
        + (strayed(state, 'lamp') ? L(' Celle-là, tu la laisses entière.', ' This one you leave in one piece.') : ''),
      acts: [{
        label: L('Rabattre l’abat-jour sur le cendrier', 'Turn the shade down onto the ashtray'), hours: LAMP_HOURS, keys: ['down', 'down'], apply: setLamp, sound: 'bulb',
        done: L('Tu couches le col de cygne et tu rabats l’abat-jour jusqu’à ce que le rond de lumière tienne dans le cendrier. Tirage en main, tu compares : la brûlure, l’éclat, le rebord. Rien d’autre ne s’allume. ', 'You lay the swan neck down and turn the shade until the ring of light fits inside the ashtray. Print in hand, you compare: the burn, the chip, the sill. Nothing else lights up. ') + lit,
      }],
    },
    // Too little: it works, but late. That is the night's own rule without the lamp.
    lure(CURTAIN, 'curtain', L('Regarder le rideau', 'Look at the curtain'),
      L('Le rideau, lourd, à grosses fleurs. De la rue, on le voit à peine bouger.', 'The curtain, heavy, with big flowers. From the street you can hardly see it move.'),
      L('Faire signe avec le rideau', 'Signal with the curtain'),
      L('Tu l’écartes, tu le tires, tu l’écartes. Un quart d’heure de signes à une cuisine vide. De loin, un rideau qui bouge, c’est du vent : il lui faudrait un moment pour comprendre que c’est toi. Tu le laisses retomber devant la lampe.', 'You part it, you draw it, you part it. A quarter of an hour of signs to an empty kitchen. From a distance a curtain that moves is the wind: it would take him a moment to work out that it is you. You let it fall back in front of the lamp.'),
      L('Le rideau. Ça se voit, mais tard.', 'The curtain. It shows, but late.'), 'rope_take'),
    // Too much: the signal everybody knows, seen by him and by everybody else.
    lure(MID_SILL, 'window', L('Regarder le milieu du rebord', 'Look at the middle of the sill'),
      L('Le milieu du rebord, en plein carreau. Une lampe posée là se verrait de partout.', 'The middle of the sill, in the open pane. A lamp stood there would be seen from everywhere.'),
      L('Poser la lampe en pleine fenêtre', 'Stand the lamp in the middle of the window'),
      L('Tu la poses en plein carreau et tu allumes. De chez lui, on la verrait. Du bout du chemin aussi, et de toutes les maisons où il reste quelqu’un. Tu n’as pas cloué les autres fenêtres pour allumer celle-là. Tu la remets derrière le rideau.', 'You stand it in the open pane and switch it on. From his place, you would see it. From the end of the lane too, and from every house with somebody left in it. You did not nail up the other windows to light this one. You put it back behind the curtain.'),
      L('Le milieu du rebord. Trop en vue.', 'The middle of the sill. Too much in view.'), 'deny'),
  ]);
}

// Where things are on the painting of the television corner (percent): the reminder taped to the desk at the foot of
// the mug, the slot of the recorder, the bolt of the front door.
const CARD = { x: 48, y: 90, shape: [[45.2, 86.9], [46.9, 86.9], [46.4, 84.9], [48.1, 84.3], [48.5, 85.8], [50.3, 84.9], [50.6, 86.1], [53.3, 85.3], [52.6, 91], [51.9, 96.5], [47.5, 95.9], [42.7, 94.6], [43.6, 93.2], [44.3, 91.6], [45, 89]] } as const;
const DECK = { x: 30.5, y: 77, shape: [[17.7, 68.6], [47.9, 68.4], [49.7, 70.5], [49.8, 82], [49.7, 84.1], [16.1, 84.1], [15.8, 82.7], [15.8, 71.5]] } as const;
const BOLT = { x: 80, y: 41, shape: [[75.9, 34.2], [77.6, 34.2], [77.8, 37.6], [85.7, 35.9], [86, 45.6], [83.1, 45.8], [83, 49.3], [81.5, 49.3], [81.4, 45.8], [77.8, 45.8], [77.6, 49.7], [75.9, 49.7], [75.9, 43.8], [74.4, 43.5], [74.4, 39.6], [75.9, 39.3]] } as const;

/**
 * Day 4, the television corner, in the painting of the night's ejection. Nothing in it costs or calls: a reminder
 * from the video shop taped to the desk, which puts the rented film at Hugo's before the night and sends him to the
 * post office for its sleeve; the house's one recorder, with the cameras' tape in it; and the bolt of the front door,
 * an arm's length away. From day 5 it is a room again only if the film was ejected at the red gate and is stuck in
 * the recorder: a repair, not a puzzle, paid with a quarter of an hour and the notebook's pencil.
 */
function tvRoom(state: GameState): Room {
  const corner = tvCorner(state);
  const room = (opening: string, points: Point[], lead?: string): Room =>
    ({ art: tvCornerArt, ratio: 1440 / 618, opening, points, timed: corner !== 'card', ...(corner === 'jammed' && { jam: true }), ...(lead && { lead }) });
  const look = L('Regarder le magnétoscope', 'Look at the VCR');
  const freed = L('Le crayon dans le moyeu, un quart de tour à la fois. Le ruban rentre. Il garde un pli, à l’endroit du portail rouge. Un de plus : tu comprends l’étiquette. Mamie retourne dans le magnétoscope.',
    'The pencil in the hub, a quarter turn at a time. The ribbon goes back in. It keeps a crease, at the place of the red gate. One more: you understand the label. Gran goes back into the VCR.');
  if (corner === 'jammed') {
    return room(L('La bande est prise dans le lecteur.', 'The tape is caught in the VCR.'), [{
      ...DECK, label: look,
      read: L('La cassette dépasse du lecteur, retenue par son ruban. Le crayon du carnet entre juste dans le moyeu de la bobine.', 'The cassette sticks out of the VCR, held by its ribbon. The notebook’s pencil just fits the hub of the reel.'),
      acts: [{ label: L('Dégager la bande au crayon', 'Free the tape with the pencil'), hours: TAPE_FREE_HOURS, keys: ['up', 'right', 'down', 'left'], apply: freeTape, done: freed, sound: 'vhs_play' }],
    }]);
  }
  if (corner === 'freed') return room(freed, [{ ...DECK, label: look, read: freed }],
    L('La bande est rentrée. Plus rien à faire dans ce coin.', 'The tape is back in. Nothing left to do in this corner.'));
  const tape = S().cassette;
  // Follow what Hugo actually saw, even when he went to the post office before reading the card.
  const sleeved = sleeveKept(state);
  const leftBehind = !sleeved && sleeveSeen(state);
  const opening = sleeved
    ? L('Le film attend ce soir. Au dos de la jaquette, le facteur a écrit un mot sous les photos.', 'The film can wait until tonight. On the back of the sleeve, the postman has left a note under the pictures.')
    : leftBehind
      ? L('Le film est là. Tu as laissé la jaquette sur le chariot des colis, à la poste.', 'The film is here. You left the sleeve on the parcel trolley at the post office.')
      : tapeCardRead(state)
        ? L('D’après le carton, la jaquette est à la poste. Le film, lui, attend ce soir.', 'The card says the sleeve is at the post office. The film can wait until tonight.')
        : L('Le coin télé : le bureau, le magnétoscope, et la porte d’entrée juste à côté.', 'The TV corner: the desk, the VCR, and the front door right beside them.');
  // Nothing here is a gesture by day: in front of each thing Hugo says so, and what is left to follow.
  const lead = sleeved
    // What he said as he pocketed the sleeve (scenes/epic-finds.ts), thought again in front of the recorder.
    ? S().voice.vo_tape_tonight
    : leftBehind || tapeCardRead(state)
      ? L('La jaquette est à la poste. Ici, rien à lancer avant ce soir.', 'The sleeve is at the post office. Nothing to start here before tonight.')
      : L('Ici, rien à lancer avant ce soir. C’est quoi, ce carton sur le bureau ?', 'Nothing to start here before tonight. What is that card on the desk?');
  return room(opening, [
    {
      ...CARD, evidence: 'tapeCard', label: L('Lire le carton', 'Read the card'),
      read: L('Scotché au bureau, au pied de la tasse, un carton du vidéoclub : « RAPPEL. NUIT IV, louée pour une nuit, n’est pas rentrée. Sans nouvelles de vous, la jaquette repart chez l’éditeur, par la poste. » Le scotch a eu le temps de jaunir.',
        'Taped to the desk, at the foot of the mug, a card from the video shop: “REMINDER. NIGHT IV, hired for one night, has not come back. Unless we hear from you, the sleeve goes back to the publisher, through the post.” The sticky tape has had time to yellow.'),
    },
    {
      ...DECK, evidence: 'tapeDeck', label: look,
      read: sleeved
        ? L(`Dans le magnétoscope, « ${tape.label} · ${tape.keep} ». Pour passer le film du vidéoclub ce soir, il faudra sortir la cassette des caméras.`,
          `In the VCR, “${tape.label} · ${tape.keep}”. To play the rental tonight, you’ll have to take out the cameras’ tape.`)
        : L(`Dans le magnétoscope, la cassette des caméras : « ${tape.label} · ${tape.keep} ». Tu enregistres dessus toutes les nuits. Celle du vidéoclub attend son tour, sans jaquette. Celle-là, tu n’y as jamais touché.`,
          `In the VCR, the cameras’ tape: “${tape.label} · ${tape.keep}”. You record over it every night. The one from the video shop is waiting its turn, with no sleeve. That one you have never touched.`),
    },
    {
      ...BOLT, label: L('Regarder le verrou', 'Look at the bolt'),
      read: L('Le verrou de la porte d’entrée, à un bras de la télé. « N’ouvrir à personne. Même à un voisin. » Jusqu’ici, personne n’a demandé.', 'The bolt of the front door, an arm’s length from the television. “Open to no one. Not even a neighbour.” So far, nobody has asked.'),
    },
  ], lead);
}

// Where things are on the painting of the open box (percent): the notice under the raised lid, the selector, the
// mounting bracket on its front, the empty battery bay.
const LID = { x: 44, y: 22, shape: [[18.5, 7.2], [19.3, 4.2], [20.7, 2.9], [22.7, 2.6], [68.4, 1.9], [69.5, 3.1], [70, 5.5], [69.4, 17], [68.4, 32], [67.8, 38.1], [66.9, 39.3], [19.2, 41.4], [18.1, 40.2], [17.7, 37.6], [18.3, 17]] } as const;
const SELECTOR = { x: 28.5, y: 57, shape: [[22.1, 48.6], [22.9, 47.2], [32.7, 46.9], [33.5, 48.4], [34.9, 64.8], [34.5, 66.5], [24.1, 67.4], [23.2, 65.7]] } as const;
const BRACKET = { x: 54, y: 84, shape: [[48.5, 78.4], [48.9, 77.5], [58.7, 76.8], [59.3, 77.6], [59.3, 82], [60.2, 86], [60.1, 87.7], [59.5, 88], [49.9, 89], [49.3, 88], [48.4, 83.4]] } as const;
const BAY = { x: 64, y: 54, shape: [[54.6, 45.3], [55.3, 44.4], [67.6, 43.5], [68.2, 44.2], [72.3, 64], [71.9, 65.1], [58.8, 66], [57.9, 65.2]] } as const;
/** The box on the desk or on its post, one painting per state of the work (tools/siren-box.py). */
const SIREN: Readonly<Record<SirenPicture, string>> = {
  desk: sirenBox, deskCall: sirenBoxCall, portail: sirenGate, portailCall: sirenGateCall, portailArmed: sirenGateArmed,
  verger: sirenOrchard, vergerCall: sirenOrchardCall, vergerArmed: sirenOrchardArmed,
};
/** The same four things on a post: the box hangs there at .72 of its size, at one place of both paintings, and is seen as close as on the desk. */
const onPost = ({ x, y, shape }: Place): Place => {
  const at = ([x, y]: readonly [number, number]) => [.72 * x + 9.13, .72 * y + 27.28] as const;
  const [left, top] = at([x, y]);
  return { x: left, y: top, closeup: { y: top, scale: 2.3 }, ...(shape && { shape: shape.map(at) }) };
};

/**
 * The town hall siren's box, open on the desk from the day it comes home until the night it calls (core/siren.ts).
 * Four points, on the desk and on the post it hangs from. The lid is read again for nothing: it holds the criterion for everything else.
 * The selector is forced onto the call, or a test is run to see, which is exactly what the lid says nobody stirs
 * for. The bracket goes on the gate post or the orchard post, with tonight's forecast under each, or under his own
 * gutter, where the foot of the siren would be his doormat. The bay takes a battery once the two are done, and not
 * before: there is no way to arm a box that will not call, or that calls them to his door.
 */
function sirenRoom(state: GameState): Room {
  const { siren, sector } = S();
  const b = siren.box;
  const armed = sirenForNight(state) !== null;
  const pole = sirenPole(state);
  const lost = sirenStrayHours(state);
  // The work is counted once it is over, and what was lost with it.
  const tally = lost > 0 ? ' ' + fmt(b.tally, { work: durationLabel(SIREN_WORK_HOURS), lost: durationLabel(lost) }) : '';
  const pack = sirenPackFor(state.day);
  const forecast = (to: SirenSector): string | undefined =>
    pack ? fmt(b.forecast, { n: pack.pack.count, from: sector[pack.pack.sector], wave: pack.wave, to: sector[to] }) : undefined;

  const turns: Act[] = [];
  if (canStraySiren(state, 'test')) turns.push({ label: b.test, hours: sirenWrongTurnHours('test'), apply: s => straySiren(s, 'test'), done: b.tested, sound: 'siren_test' });
  if (canSetSirenCall(state)) turns.push({ label: b.setCall, hours: SIREN_HOURS.call, apply: setSirenCall, done: b.callSet, sound: 'click' });

  const places: Act[] = SIREN_SECTORS.filter(side => canHangSiren(state, side)).map(side => {
    const says = forecast(side);
    return { label: pole ? b.move[side] : b.hang[side], hours: SIREN_HOURS.hang, apply: (s: GameState) => hangSiren(s, side), done: b.hung[side], sound: 'rope_take' as const, ...(says && { forecast: says }) };
  });
  if (canStraySiren(state, 'gutter')) places.push({ label: b.gutter, hours: sirenWrongTurnHours('gutter'), apply: s => straySiren(s, 'gutter'), done: b.guttered, sound: 'crate' });

  const stocked = state.inventory.battery >= SIREN_COST.battery;
  const plug: Act[] = canPlanSiren(state)
    ? [{ label: stocked ? b.arm : siren.empty, hours: 0, apply: armSiren, done: b.armed + tally, sound: 'ready', ...(stocked ? { price: b.price } : { lacking: true }) }]
    : [];

  const at = (place: Place): Place => pole ? onPost(place) : place;
  return {
    art: SIREN[sirenPicture(state)], ratio: 1280 / 680, timed: !armed,
    opening: armed ? b.armed + tally : pole ? b.hung[pole] : b.opening,
    points: [
      { ...at(LID), evidence: 'sirenNotice', label: b.lid, read: siren.card.notice + ' ' + siren.card.hand },
      {
        ...at(SELECTOR), label: b.switchLook, acts: turns,
        read: sirenOnCall(state) ? b.callSet : b.switch + (sirenStrayed(state, 'test') ? ' ' + b.testWas : ''),
      },
      {
        ...at(BRACKET), label: b.mountLook, acts: places,
        read: (pole ? b.hung[pole] : b.mount) + (sirenStrayed(state, 'gutter') ? ' ' + b.gutterWas : ''),
      },
      { ...at(BAY), label: b.bayLook, acts: plug, read: armed ? b.armed : sirenReady(state) ? b.bay : b.bay + ' ' + b.bayNotYet },
    ],
  };
}

/** A room of the house: its name, how it is entered, its page of the notebook, the sound of its work. */
interface HouseRoom {
  title: () => string;
  enter: () => string;
  page: string;
  sound: Sfx;
  view: (state: GameState) => Room;
  /** Whether its pane calls for attention: something is left to do inside. */
  calls: (state: GameState) => boolean;
  /** Not a room of the house but a thing on the desk: it is opened from among the yard's things, not from the house. */
  thing?: true;
  /** The pane of the house it is behind (render/world.ts): the kitchen's unless said. */
  opening?: HouseOpening;
}
const HOUSE: Readonly<Record<Keepsake, HouseRoom>> = {
  stove: {
    title: () => L('Cuisine', 'Kitchen'), enter: () => L('Entrer dans la cuisine', 'Step into the kitchen'), page: 'menu', sound: 'crate',
    view: kitchenRoom, calls: state => hasStoveIdea(state) && !stoveReserved(state),
  },
  lamp: {
    title: () => L('Fenêtre', 'Window'), enter: () => L('Regarder par la fenêtre', 'Look out of the window'), page: 'photo', sound: 'bulb',
    view: windowRoom, calls: windowCalls, opening: 'attic',
  },
  tape: {
    title: () => L('Le coin télé', 'The TV corner'), enter: () => L('Aller au coin télé', 'Go to the TV corner'), page: 'vhs', sound: 'click',
    view: tvRoom, calls: tvCornerCalls, opening: 'attic',
  },
  siren: {
    title: () => S().spot.townhall.siren, enter: () => S().siren.box.open, page: 'mayor', sound: 'click',
    view: sirenRoom, calls: state => sirenStage(state) !== 'armed', thing: true,
  },
};

/** What the yard says under the room's name when the house is pointed at: what is waiting in there. */
function roomHint(state: GameState, key: Keepsake): string {
  if (key === 'siren') {
    const stage = sirenStage(state);
    const side = sirenForNight(state);
    return stage === 'armed' && side ? fmt(S().siren.box.hint.armed, { sector: S().sector[side] }) : S().siren.box.hint[stage === 'works' ? 'works' : 'desk'];
  }
  if (key === 'tape') {
    const corner = tvCorner(state);
    if (corner === 'jammed') return canWindTape(state)
      ? L('Cassette coincée · ', 'Jammed tape · ') + durationLabel(TAPE_FREE_HOURS)
      : L('Trop tard pour enregistrer', 'Too late to record');
    // On its day it is only a corner of the house, and a card nobody has read.
    return corner === 'card' && !tapeCardRead(state) ? L('Un carton scotché au bureau', 'A card taped to the desk') : '';
  }
  if (key === 'lamp') {
    const stage = windowStage(state);
    if (stage === 'set') return L('La lampe éclaire le cendrier', 'The lamp lights the ashtray');
    if (stage === 'print') return canTrySignal(state)
      ? L('Le tirage est sur le bureau', 'The print is on the desk') + ' · ' + durationLabel(LAMP_HOURS)
      : L('Tirage · trop tard pour un essai', 'Print · too late to try');
    // In the morning it is only a sill, and what has gone cold on it.
    return coldAshtraySeen(state) ? '' : L('Le cendrier est sur le rebord', 'The ashtray is on the sill');
  }
  if (stoveReserved(state)) return L('La gazinière est sur le perron', 'The stove is out on the porch');
  // Before the idea the kitchen only holds last night's dinner, and what was eaten it out of.
  if (!hasStoveIdea(state)) return epicFlag(state, 'found.cone') ? '' : L('Les restes d’hier soir', 'Last night’s leftovers');
  if (canReserveStove(state)) return L('Prête à sortir sur le perron', 'Ready for the porch');
  return kitchenStage(state) === 'untouched' ? L('La page est sur la table', 'The page is on the table') : L('La gazinière est en morceaux', 'The stove is in pieces');
}

/**
 * A room of the house, entered from the yard by pressing the house itself (scenes/house-room.ts): one press opens
 * the room. Its pane is lit on the painting, and calls for attention while something is left to do inside.
 */
export function refugeRoom(app: App, key: Keepsake, refresh?: () => void) {
  const stove = key === 'stove';
  const house = HOUSE[key];
  const title = house.title();
  const hint = el('small');
  // A room is the house itself, pressed; a thing of the desk is among the yard's things.
  const kind = house.thing ? 'house-thing' : 'house-room';
  const trigger = house.thing
    ? el('button', { class: kind, data: { room: key }, onClick: open }, [el('strong', { text: title }), hint])
    : houseRoomMark(key, house.opening ?? 'kitchen', [el('strong', { text: title }), hint], open);
  const label = () => {
    const state = app.state!;
    hint.textContent = roomHint(state, key);
    hint.hidden = !hint.textContent;
    if (!house.thing) trigger.classList.toggle('house-room-calls', house.calls(state));
    trigger.setAttribute('aria-label', house.enter() + (hint.textContent ? ' · ' + hint.textContent : ''));
  };
  label();
  trigger.setAttribute('aria-haspopup', 'dialog');

  function open() {
    // The room is lived in, not read off a card (scenes/lived-scene.ts): its painting is the screen, what Hugo
    // notices is told under it, and what he may do is offered on the thing itself.
    // A room's work is paid in daylight: the hour is in sight while it is spent.
    const clock = el('span', { class: 'room-clock' });
    const tell = (spent = 0) => {
      const left = app.state!.hoursLeft;
      clock.replaceChildren((spent > 0 ? '−' + durationLabel(spent) + ' · ' : '') + clockLabel(left),
        el('span', { text: ' · ' + daylightLabel(left) }));
      clock.classList.toggle('room-clock-spent', spent > 0);
    };
    /** The room now shown, and the point Hugo is standing at in it. */
    let room: ReturnType<typeof paintedRoom> | undefined;
    let chosen: number | null = null;
    let tv: Television | undefined;
    const scene = livedScene({
      onProgress: steps => tv?.wind(steps),
      name: 'refuge-room', title, leave: L('Revenir à la cour', 'Back to the yard'), heading: [clock, notebookButton(app, house.page)],
      // Escape steps back from a thing before it leaves the room.
      onEscape: () => { if (chosen === null || !room) return false; room.back.click(); return true; },
    });
    const { dialog, frame, choices, said } = scene;
    // Keep the selected object in the frame when the phone turns or the
    // story changes height. A manual pan stays put between those changes.
    const reframe = () => {
      if (!room || !room.layer.querySelector('.room-point')) return;
      scene.lookAt(room.board, room.anchor(chosen ?? 0).x);
    };
    const observer = new ResizeObserver(reframe);
    observer.observe(frame);
    const hoursAtOpen = app.state!.hoursLeft;
    const stateAtOpen = app.state!;
    dialog.addEventListener('close', () => {
      observer.disconnect();
      // Daylight spent in here is the yard's too: its clock and what can still be built are drawn again.
      // A thing of the desk can also take something that is not daylight (the siren's battery): the yard counts that too.
      if (refresh && (app.state!.hoursLeft !== hoursAtOpen || (house.thing && app.state !== stateAtOpen))) {
        refresh();
        focusYardThing(app.ui.querySelector<HTMLElement>('.' + kind + '[data-room="' + key + '"]'));
        return;
      }
      label();
      focusYardThing(trigger);
    }, { once: true });

    /** One gesture: the state it changes, its sound, then the room as it now is. */
    function commit(apply: (state: GameState) => GameState, refresh: () => void, sound: Sfx = house.sound, confirmed = false) {
      const next = apply(app.state!);
      if (next === app.state) return;
      if (!confirmed && !confirmConvoy(app.state!, next.hoursLeft, () => commit(apply, refresh, sound, true))) return;
      app.state = next;
      app.save();
      audio.play(sound, .5);
      refresh();
      label();
    }

    /** Whether the window's lamp was lighting the sill in the room last shown: the gesture that sets it is seen coming on. */
    let wasLit: boolean | undefined;

    function show(done?: Act) {
      const view = house.view(app.state!);
      clock.hidden = !view.timed;
      chosen = null;
      const left = room && leaveRoom(room);
      scene.release();
      const painted = paintedRoom(view.art, view.ratio, view.opening, view.points, index => {
        const point = index === null ? undefined : view.points[index];
        chosen = index;
        const papers = painted.layer.querySelector<HTMLElement>('.kitchen-pages, .window-print');
        if (papers) papers.inert = index !== null;
        if (point?.evidence) discover(app, point.evidence);
        // The look has just been noted: the room is asked again, as it now stands.
        const now = house.view(app.state!);
        let read = point?.read ?? now.opening;
        const lead = point && !point.acts?.length ? now.lead : undefined;
        said.hidden = !lead;
        if (lead) said.textContent = lead;
        if (view.timed) tell();
        // What can be done about the thing looked at, on the thing itself.
        choices.replaceChildren();
        let short = false;
        for (const act of point?.acts ?? []) {
          const go = el('button', {
            class: 'btn btn-primary', text: act.label + (act.hours > 0 ? ' · ' + durationLabel(act.hours) : '') + (act.price ? ' · ' + act.price : ''),
            ...(act.keys && { data: { keys: act.keys.join(' ') } }),
            // The room is painted again after each gesture: the room and the points it offers have changed.
            onClick: () => commit(act.apply, () => show(act), act.sound),
          });
          const late = !hasDaylight(app.state!, act.hours);
          go.disabled = late || act.lacking === true;
          short ||= late;
          // What the gesture would come to is written under its own button.
          choices.append(act.forecast ? el('span', { class: 'room-act' }, [go, el('small', { text: act.forecast })]) : go);
        }
        if (short) read += L(' (Il ne reste plus assez de jour pour ça.)', ' (There is not enough daylight left for that.)');
        scene.narrate(read);
        tv?.select(index);
        if (index === null) { scene.release(); return; }
        scene.hold(painted.board, painted.anchor(index));
        scene.lookAt(painted.board, painted.anchor(index).x);
      }, view.framing);
      // In front of a thing, the way back to the whole room stands at the top, after the room's name.
      room?.back.remove();
      room = painted;
      scene.dialog.querySelector('h2')!.after(painted.back);
      // Stepping back is a press anywhere on the picture that is not something to do.
      painted.board.addEventListener('click', event => {
        if (chosen !== null && !(event.target as HTMLElement).closest('button')) painted.back.click();
      });
      const comesOn = view.lit === true && wasLit === false;
      if (view.lit !== undefined) lightRoomWindow(painted.image, view.lit && !comesOn);
      wasLit = view.lit;
      if (view.jam) painted.image.after(jammedTape());
      frame.style.setProperty('--room-ratio', String(painted.ratio));
      frame.classList.toggle('room-frame-held', Boolean(view.framing));
      // The new state of the room comes in over the old one: the work is seen being done.
      showRoom(frame, painted, left);
      if (done?.apply === reserveStove) stoveGoesOut(painted, left);
      if (done?.fire) tryLance(painted, done.fire);
      if (key !== 'siren') roomDaylight(painted.layer, app.state!.hoursLeft, key);
      if (key === 'tape') tv = television(scene, painted, app.state!);
      if (stove) setKitchenTable(dialog, painted.layer, app.state!);
      if (key === 'lamp') setWindowPrint(dialog, painted.layer, app.state!);
      if (comesOn) {
        // Drawn dark first, so that the light is seen coming up over the ashtray.
        void painted.host.offsetWidth;
        lightRoomWindow(painted.image, true);
      }
      scene.narrate(done?.done ?? view.opening);
      if (view.timed) tell(done?.hours);
      // The time the gesture took passes over the picture.
      if (done && done.hours > 0) scene.pass(fmt(L('{duration} plus tard', '{duration} later'), { duration: durationLabel(done.hours) }));
      said.hidden = !done?.says;
      if (done?.says) {
        said.textContent = L('« ', '“') + S().voice[done.says] + L(' »', '”');
        say(done.says, { interrupt: true, subtitle: false });
      }
      // The next gesture swaps the painting: have every later one decoded before it is asked for.
      if (stove || key === 'siren') for (const url of Object.values(stove ? KITCHEN : SIREN)) new Image().src = url;
      if (stove) prepareStoveOut();
      // The focus goes to the room's name, not to one of its things: a thing under the keyboard's focus lights up,
      // and nothing in a room is pointed out before it is looked for. Tab goes on to the first of them.
      const name = scene.dialog.querySelector<HTMLElement>('h2')!;
      name.tabIndex = -1;
      name.focus({ preventScroll: true });
      reframe();
    }

    if (stove) void audio.prepareSample('vo_stove_rig');
    show();
    scene.open(app.ui);
    reframe();
  }
  return trigger;
}
