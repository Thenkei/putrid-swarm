import { BOSS_NIGHT, LOCATIONS } from '../core/data/locations';
import { DANCE } from '../core/last-dance';
import type { ArtImage } from '../engine/assets';
import type { GameState, LocationId } from '../core/types';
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

function stroke(c: Brush, colour: string, width: number, x: number, y: number, u: number, v: number) {
  c.strokeStyle = colour; c.lineWidth = width;
  c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
}

function paper(c: Brush, x: number, y: number, tilt: number) {
  c.save();
  c.translate(x, y); c.rotate(tilt);
  c.fillStyle = '#351c10aa'; c.fillRect(-6, -2, 15, 16);
  c.fillStyle = '#ffe1a0'; c.fillRect(-7, -4, 14, 16);
  c.fillStyle = '#8f2d18'; c.fillRect(-5, -1, 10, 2);
  for (let i = 3; i <= 8; i += 2) stroke(c, '#7f4b24', .7, -5, i, 5 - i % 3, i);
  c.fillStyle = '#542910'; c.fillRect(-1, -4, 2, 2);
  c.restore();
}

function sideDoor(c: Brush, open: number, breeze: number, empty: boolean) {
  // The boarded front door stays put. Deliveries use the narrow west wall.
  c.translate(879, 404); c.transform(1, -.55, 0, 1, 0, 0);
  c.fillStyle = '#2c180e'; c.fillRect(-1, -2, 21, 53);
  c.fillStyle = '#52270e'; c.fillRect(1, 1, 16, 47);
  c.fillStyle = '#cf7d2f'; c.fillRect(1, 42, 16, 6);
  c.save(); c.transform(1 - .85 * open, .56 * open, 0, 1, 1, 0);
  c.fillStyle = '#6e4623'; c.fillRect(0, 0, 17, 49);
  for (let i = 0; i < 17; i += 4) stroke(c, '#b37e3c', 1, i, 1, i, 48);
  for (const y of [5, 39]) stroke(c, '#392315', 3, 0, y, 13, y);
  if (open === 0) paper(c, 9, 15, -.05 + breeze);
  c.restore();
  if (!open) return;
  c.translate(1, 54); c.transform(1, .84, 0, 1, 0, 0);
  c.globalAlpha *= open;
  c.fillStyle = '#381e12'; c.fillRect(-10, -13, 23, 14);
  for (let i = 0; !empty && i < 5; i++) {
    c.fillStyle = i % 2 ? '#fbb33f' : '#c44118';
    c.beginPath(); c.arc(i * 4 - 7, -12 - i % 2 * 2, 2.4, 0, Math.PI * 2); c.fill();
  }
  for (const y of [-10, -5]) {
    stroke(c, '#c4833f', 3, -9, y, 11, y);
    stroke(c, '#ffe095', .9, -9, y - 1, 11, y - 1);
  }
  for (const x of [-7, 9]) stroke(c, '#79411c', 2, x, -11, x, -1);
}

function shutter(c: Brush, open: number, breeze: number) {
  c.translate(215, 187); c.transform(1, -.21, 0, 1, 0, 0);
  const h = 43 - 39 * open;
  c.fillStyle = '#251907'; c.fillRect(-1, -1, 29, h + 4);
  c.fillStyle = '#586044'; c.fillRect(0, 0, 27, h);
  for (let y = 2; y < h - 1; y += 4) {
    stroke(c, '#a39968', 1, 0, y, 26, y);
    stroke(c, '#2b3424', 1.4, 0, y + 1, 26, y + 1);
  }
  stroke(c, '#eab95e', 2, 10, h - 1, 17, h - 1);
  if (h > 23) paper(c, 13, h - 20, .09 + breeze);
}

function barrier(c: Brush, open: number, breeze: number, rules: boolean) {
  c.translate(632, 259);
  c.fillStyle = '#301e14'; c.fillRect(-6, -24, 13, 26);
  c.fillStyle = '#a73b22'; c.fillRect(-4, -23, 9, 22);
  c.fillStyle = '#febb59'; c.fillRect(-4, -23, 2, 21);
  c.translate(0, -18); c.rotate(.05 - 1.48 * open);
  c.fillStyle = '#331d13'; c.fillRect(-6, -5, 111, 11);
  c.fillStyle = '#f2d597'; c.fillRect(-5, -4, 109, 8);
  c.fillStyle = '#b5351b';
  for (let x = 5; x < 97; x += 16) {
    c.beginPath(); c.moveTo(x, 4); c.lineTo(x + 5, -4);
    c.lineTo(x + 12, -4); c.lineTo(x + 7, 4); c.closePath(); c.fill();
  }
  stroke(c, '#682d15', 1.5, -5, 4, 103, 4);
  stroke(c, '#fff0bd', 1, -5, -4, 103, -4);
  c.fillStyle = '#41382e'; c.beginPath(); c.arc(0, 0, 3.2, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#feba61'; c.fillRect(-1, -1.5, 2, 2);
  if (rules) paper(c, 49, 0, breeze);
}

/** The same handbill as at the grocery. Only the copy inside the hall hides a ticket. */
export function dancePoster(c: Brush, x: number, y: number, tilt: number, ticket = false) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  c.fillStyle = '#351c10aa'; c.fillRect(-1, -1, 18, 23);
  if (ticket) {
    c.save(); c.translate(10, 4); c.rotate(-.43);
    c.fillStyle = '#932f39'; c.fillRect(0, -1, 12, 9);
    c.fillStyle = '#ff9dad'; c.fillRect(0, 0, 11, 7);
    stroke(c, '#ffdee2', 1, 3, 1, 10, 1);
    c.restore();
  }
  c.fillStyle = '#eacf92'; c.fillRect(0, 0, 16, 20);
  c.fillStyle = '#8d321f'; c.fillRect(2, 2, 12, 4); c.fillRect(5, 10, 6, 8);
  c.fillStyle = '#403328'; c.fillRect(7, 8, 2, 2);
  c.restore();
}

function campaignBoards(c: Brush, open: number, breeze: number, count: number) {
  c.translate(1099, 218);
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    c.save();
    c.translate(side * (15 + 38 * open + 7 * Math.floor(i / 2)), i * 2);
    c.transform(1, .12, -.09 * side, 1, 0, 0);
    c.fillStyle = '#40251299'; c.fillRect(-15, -3, 34, 6);
    for (const x of [-10, 10]) stroke(c, '#472312', 3, x, -17, x, 0);
    c.fillStyle = '#482612'; c.fillRect(-16, -33, 32, 29);
    c.fillStyle = '#b37741'; c.fillRect(-15, -32, 30, 26);
    c.fillStyle = '#f4d396'; c.fillRect(-13, -31, 26, 23);
    c.fillStyle = '#364861'; c.fillRect(-13, -31, 4, 23);
    c.fillStyle = '#ab341a'; c.fillRect(9, -31, 4, 23);
    c.fillStyle = '#604023'; c.beginPath(); c.arc(0, -23, 4, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0, -15, 7, 4, 0, Math.PI, 2 * Math.PI); c.fill();
    stroke(c, '#a2361c', 2, -7, -11, 7, -11);
    if (!open && i === count - 1) paper(c, 8, -16, -.18 + breeze);
    c.restore();
  }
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
      dancePoster(c, 1045, 162, -.09, day >= 2 && !flags[DANCE.carried]);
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
