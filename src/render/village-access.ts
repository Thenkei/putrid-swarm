import { BOSS_NIGHT, LOCATIONS } from '../core/data/locations';
import { DANCE } from '../core/last-dance';
import { sprite, type ArtImage } from '../engine/assets';
import type { GameState, LocationId } from '../core/types';
import PIECES from './map-fronts.json';
import { smoothstep } from './noise';

type Brush = CanvasRenderingContext2D;
// In the original map painting. The same shutters, gate and steps are seen
// in the close-up while the interior is still hidden.
const fronts = {
  grocery: [840, 322, 310], post: [106, 92, 306],
  police: [505, 113, 298], townhall: [925, 76, 325],
} as const;
type Front = keyof typeof fronts;
const frontIds = Object.keys(fronts) as Front[];
export const hasFront = (id: LocationId): id is Front => id in fronts;

type Piece = keyof typeof PIECES;

/** Pixels of the sheet to one of the map painting (tools/map-fronts.py). */
const DENSITY = 2;

/** One painted piece of the sheet, its origin laid on a point of the map. Until the sheet is loaded nothing is drawn. */
function lay(c: Brush, piece: Piece, x = 0, y = 0) {
  const { x: u, y: v, w, h, left, top } = PIECES[piece];
  const sheet = sprite('map_fronts');
  if (sheet) c.drawImage(sheet.img, u, v, w, h, x + left, y + top, w / DENSITY, h / DENSITY);
}

/** The same, turned round its origin: a sheet of paper hangs from its pin. */
function hang(c: Brush, piece: Piece, x: number, y: number, tilt: number) {
  c.save();
  c.translate(x, y); c.rotate(tilt);
  lay(c, piece);
  c.restore();
}

function sideDoor(c: Brush, open: number, breeze: number, empty: boolean) {
  // The boarded front door stays put. Deliveries use the narrow one at the end of the wall.
  lay(c, 'doorway');
  // It swings out over the street until it rests against the corner of the house. On the map the street
  // comes towards us to the left: edge on for a moment, then the door shows its other face.
  const swing = 2 * open;
  const wide = Math.cos(swing) - .38 * Math.sin(swing);
  c.save();
  c.transform(Math.sign(wide) * Math.max(.1, Math.abs(wide)), .128 * Math.cos(swing) + .18 * Math.sin(swing), 0, 1, 886.2, 397.4);
  lay(c, wide < 0 ? 'leafInside' : 'leaf');
  if (wide > 0) hang(c, 'groceryNotice', 6.2, 15.5, breeze - .05);
  c.restore();
  if (!open) return;
  // The crate is pushed out from the dark of the shop, and holds the door there.
  c.globalAlpha *= smoothstep(.15, .5, open);
  lay(c, empty ? 'emptied' : 'apples', 892 - 8 * open, 463.5 + 4 * open);
}

function shutter(c: Brush, open: number, breeze: number) {
  const lift = 33.4 * open;
  c.save();
  c.transform(1, -.178, 0, 1, 221.5, 190.9);
  c.beginPath(); c.rect(-3, 0, 26, 46); c.clip();
  lay(c, 'curtain', 0, -lift);
  hang(c, 'postNotice', 9.4, 9.6 - lift, .05 + breeze);
  c.restore();
  lay(c, 'box', 221.5, 190.9);
  // On the painting a parcel waits before the door.
  lay(c, 'parcel');
}

function barrier(c: Brush, open: number, breeze: number, rules: boolean) {
  const turn = .05 - 1.48 * open;
  c.save();
  // The sun is on the right. As the pole goes up, its shadow draws in to the foot of the post.
  c.translate(625, 260.5); c.rotate(.05);
  c.scale(Math.max(0, Math.cos(turn) + .38 * Math.sin(turn)), 1);
  lay(c, 'poleShadow');
  c.restore();
  lay(c, 'post', 632, 241);
  c.translate(632, 241); c.rotate(turn);
  lay(c, 'poleDown');
  if (open) {
    // Upright, it takes the light on what was its under side.
    c.globalAlpha *= open;
    lay(c, 'poleUp');
  }
  if (rules) hang(c, 'policeNotice', 49, 0, breeze);
}

/** The same handbill as at the grocery. Only the copy inside the hall hides a ticket. */
export function dancePoster(c: Brush, x: number, y: number, tilt: number, ticket = false) {
  hang(c, ticket ? 'danceTicket' : 'dance', x, y, tilt);
}

const CANDIDATES = ['blue', 'red', 'yellow', 'green'] as const;

function campaignBoards(c: Brush, open: number, breeze: number, count: number) {
  CANDIDATES.slice(0, count).forEach((candidate, i) => {
    const side = i % 2 ? 1 : -1, row = i >> 1;
    const x = 1099 + side * (15 + 38 * open + 7 * row);
    // They stand on the paving, which goes down to the right. The one on that side ends up on the bench.
    const y = 219 + .13 * (x - 1084) + 3 * row - (side > 0 ? 6 * smoothstep(.45, 1, open) : 0);
    c.save();
    c.translate(x, y);
    // Dragged by one end then the other.
    c.rotate(.04 * side * Math.sin(4 * Math.PI * open));
    lay(c, candidate);
    if (i === count / 2 && open < .3) {
      c.globalAlpha *= 1 - smoothstep(0, .3, open);
      hang(c, 'townhallNotice', 6, -16, breeze - .12);
    }
    c.restore();
  });
  // The fountain is nearer to us than where the first one goes.
  if (open) lay(c, 'fountain');
}

function drawFront(c: Brush, id: Front, state: GameState, t: number, open: number, emptyCrate = false) {
  const { day, flags } = state;
  const eve = LOCATIONS[id].unlockDay === day + 1;
  const breeze = .08 * Math.sin(2.4 * t) * Math.sin(4 * t);
  c.save();
  switch (id) {
    case 'post': shutter(c, open, breeze); break;
    case 'grocery': sideDoor(c, open, breeze, emptyCrate); break;
    case 'police': barrier(c, open, breeze, eve); break;
    case 'townhall':
      dancePoster(c, 1045.5, 152, .03, day >= 2 && !flags[DANCE.carried]);
      if (day < BOSS_NIGHT.mayor && !flags['met:mayor:' + day]) campaignBoards(c, open, breeze, eve ? 4 : 2);
      break;
  }
  c.restore();
}

/** Once on the opening morning. A re-opened map and reduced motion both show the settled pose. */
export function drawVillageAccess(c: Brush, state: GameState, t: number, emptyCrate: boolean, opening?: ReadonlySet<LocationId>) {
  for (const id of frontIds) {
    const since = state.day - LOCATIONS[id].unlockDay;
    const pose = since < 0 ? 0 : opening?.has(id) ? smoothstep(.18, 1.14, t) : 1;
    drawFront(c, id, state, t, pose, emptyCrate);
  }
}

/** Let the player recognise the exact building and its notice without seeing any loot. */
export function drawClosedFront(c: Brush, art: ArtImage, id: Front, state: GameState) {
  const [x, y, width] = fronts[id];
  const scale = c.canvas.width / width;
  c.save();
  c.scale(scale, scale); c.translate(-x, -y);
  c.drawImage(art, 0, 0, 1280, 853);
  drawFront(c, id, state, 0, 0);
  c.restore();
}
