// Pieces shared by several scenes: plates, resource chips, key labels.

import { boltsLeft, hasCrossbow } from '../core/crossbow';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { DAY_HOURS } from '../core/data/locations';
import { dayPeriod } from '../core/day-rhythm';
import { smoothstep } from '../core/math';
import { refugeWear } from '../core/refuge';
import { brownout, drawWatchRoom } from '../render/refuge';
import { drawWatchRoomLife, watchOpens } from '../render/watch-room-life';
import { calmMotion } from '../render/lighting';
import { epicFlag, mopedCargo } from '../core/epics';
import { hasLeftArm } from '../core/orchard';
import type { Picture } from '../core/pictures';
import type { Cost, GameState, Inventory, ResourceId } from '../core/types';
import { RESOURCE_IDS } from '../core/types';
import { STAGE_H, STAGE_W } from '../engine/app';
import { assetUrl, sprite, type Sprite } from '../engine/assets';
import type { Sfx } from '../engine/audio';
import { sayAny } from '../engine/voice';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import './shells.css';

/**
 * How far the closing card of a scene has come over it, from 0 to 1, so many seconds after it was called. The picture
 * behind sinks, or comes back from the dark, at the pace of the card.
 */
export const cardLaid = (seconds: number): number => smoothstep(0, 0.4, seconds);

// ───────────────────────────── The protagonist as he is ─────────────────────────────

/** Pictures the protagonist is in that have a twin with his left sleeve empty and knotted, `<key>_one_arm`. */
export const ONE_ARMED_TWINS: ReadonlySet<string> = new Set([
  'plate_control_room',
  'plate_loc_garage',
  'plate_town',
  'plate_trunk',
  'plate_return',
  'plate_village',
  'plate_van',
  'plate_finale_swarmed_dawn',
]);

/** Whether the run on screen has lost the arm. No run (title, menus) is two arms. */
export const oneArmed = (state: Pick<GameState, 'orchard'> | null | undefined): boolean => (state ? !hasLeftArm(state) : false);

/** Keep the rewind preview and the actual restart in agreement, including single-use gear. */
export function defenseSummary(state: GameState): string[] {
  const devices = state.yard.devices.filter(d => !d.broken).length;
  const fields = [
    S().day.house + ' ' + Math.ceil(state.yard.houseHp) + '/' + HOUSE_MAX_HP,
    fmt(L('{n} {n:défense en état|défenses en état}', '{n} working {n:defense|defenses}'), { n: devices }),
  ];
  if (hasCrossbow(state)) fields.push(fmt(L('{n} {n:carreau|carreaux}', '{n} {n:bolt|bolts}'), { n: boltsLeft(state) }));
  if (epicFlag(state, 'moped')) fields.push(epicFlag(state, 'spent')
    ? L('Mob utilisée', 'Moped spent') : L('Mob prête', 'Moped ready'));
  if (oneArmed(state)) fields.push(S().day.oneArm);
  return fields;
}

/**
 * The picture to show for `key`: once the orchard has taken the arm, the twin he has one arm in.
 * A twin that is missing (not generated, still loading) falls back on the picture itself.
 */
export function heroArt(key: string, armless: boolean): string {
  if (!armless || !ONE_ARMED_TWINS.has(key)) return key;
  const twin = `${key}_one_arm`;
  return sprite(twin) ? twin : key;
}

/** Paintings flattened with their layers, by what is in them. A scene shows one at a time, so only the last few are kept. */
const flattened = new Map<string, HTMLCanvasElement>();
const FLATTENED_KEPT = 3;

/**
 * A painting with its layers laid over it, as one image of the painting's own size, or undefined while the
 * painting is not loaded. A layer that is missing is left out: the picture then shows less, never something else.
 */
export function pictureArt(picture: Picture): { readonly img: CanvasImageSource; readonly w: number; readonly h: number } | undefined {
  const plate = sprite(picture.plate);
  if (!plate) return undefined;
  const layers = picture.over.map((key) => sprite(key)).filter((layer): layer is Sprite => layer !== undefined);
  if (!layers.length) return plate;
  const id = [picture.plate, ...picture.over].join('+');
  let canvas = layers.length === picture.over.length ? flattened.get(id) : undefined;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = plate.w; canvas.height = plate.h;
    const flat = canvas.getContext('2d');
    if (!flat) return plate;
    flat.drawImage(plate.img, 0, 0, plate.w, plate.h);
    for (const layer of layers) flat.drawImage(layer.img, layer.x ?? 0, layer.y ?? 0, layer.w, layer.h);
    // Only a picture with all its layers is kept: one still loading is flattened again next time.
    if (layers.length === picture.over.length) {
      flattened.set(id, canvas);
      if (flattened.size > FLATTENED_KEPT) flattened.delete(flattened.keys().next().value as string);
    }
  }
  return { img: canvas, w: plate.w, h: plate.h };
}

/**
 * Draws a plate so it covers the stage, with an optional slow push-in. `focusY` picks the vertical crop (0 top … 1 bottom).
 * `oneArmed` shows the protagonist as he is once the orchard has taken his arm, in the pictures he is in.
 * A painting with layers (core/pictures.ts) is drawn as one picture, so a fade fades all of it together.
 */
export function drawPlate(ctx: CanvasRenderingContext2D, key: string | Picture, options: { zoom?: number; focusX?: number; focusY?: number; alpha?: number; oneArmed?: boolean } = {}) {
  const art = typeof key === 'string' ? sprite(heroArt(key, options.oneArmed ?? false)) : pictureArt(key);
  if (!art) {
    ctx.fillStyle = '#1b1610';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    return null;
  }
  const zoom = options.zoom ?? 1;
  const scale = Math.max(STAGE_W / art.w, STAGE_H / art.h) * zoom;
  const w = art.w * scale;
  const h = art.h * scale;
  const x = (STAGE_W - w) * (options.focusX ?? 0.5);
  const y = (STAGE_H - h) * (options.focusY ?? 0.5);
  ctx.globalAlpha = options.alpha ?? 1;
  ctx.drawImage(art.img, x, y, w, h);
  ctx.globalAlpha = 1;
  return { x, y, w, h };
}

/** The files `drawPlate` takes that picture from: what a scene names to `warmArt` so that it is decoded before it is seen. */
export const plateArt = (key: string | Picture, armless = false): string[] =>
  typeof key === 'string' ? [heroArt(key, armless)] : [key.plate, ...key.over];

export function drawControlRoom(ctx: CanvasRenderingContext2D, state: GameState, zoom: number, time: number) {
  const armless = oneArmed(state);
  const rect = drawPlate(ctx, 'plate_control_room', { zoom, focusY: .42, oneArmed: armless });
  if (!rect) return;
  const wear = refugeWear(state);
  // What moves was cut from the painting that is shown, which is the one with both arms if its twin could not be had.
  drawWatchRoomLife(ctx, rect, heroArt('plate_control_room', armless) !== 'plate_control_room', watchOpens(state.day) + time, brownout(wear.day, time));
  drawWatchRoom(ctx, rect, wear, time, calmMotion());
}

/** Where a point of a plate (as a 0..1 fraction of the image) lands on the stage, for the same cover framing. */
export function platePoint(key: string, fx: number, fy: number, focusY = 0.5): { x: number; y: number } {
  const art = sprite(key);
  if (!art) return { x: fx * STAGE_W, y: fy * STAGE_H };
  const scale = Math.max(STAGE_W / art.w, STAGE_H / art.h);
  const w = art.w * scale;
  const h = art.h * scale;
  return { x: (STAGE_W - w) / 2 + fx * w, y: (STAGE_H - h) * focusY + fy * h };
}

/** Rarest first: when a find mixes resources, the most precious one is the one that is heard. */
const LOOT_SOUND_ORDER: readonly ResourceId[] = ['battery', 'springs', 'wire', 'scrap', 'wood'];

/** The pick-up sound for what was found: the resource there is most of, the rarest winning a tie. */
export function lootSfx(loot: Cost): Sfx | null {
  let best: ResourceId | null = null;
  for (const id of LOOT_SOUND_ORDER) {
    const amount = loot[id] ?? 0;
    if (amount > 0 && (best === null || amount > (loot[best] ?? 0))) best = id;
  }
  return best === null ? null : `loot_${best}`;
}

const tripsSpoken = new Set<string>();
/** How often the protagonist comments on a trip after the first one of the day. */
const LATER_TRIP_CHANCE = 0.6;

/** Getting into the break (`car`) or back from it (`home`): always remarked on once a day, then now and then. */
export function tripLine(moment: 'car' | 'home', state: Pick<GameState, 'day' | 'orchard' | 'outing' | 'hoursLeft'>): void {
  const key = `${moment}:${state.day}`;
  if (tripsSpoken.has(key) && Math.random() > LATER_TRIP_CHANCE) return;
  if (sayAny(moment, { oneArmed: oneArmed(state), quietTrip: state.outing?.quiet === true, hoursLeft: state.hoursLeft }) > 0) tripsSpoken.add(key);
}

export function resourceChip(id: ResourceId, amount: number | string, extraClass = ''): HTMLElement {
  const url = assetUrl(`icons_${id}`);
  const icon = url ? new Image() : el('span', { text: amount === '' ? S().res[id] : '▪' });
  if (icon instanceof HTMLImageElement && url) {
    icon.src = url;
    icon.alt = S().res[id];
  }
  return el('span', { class: `res ${extraClass}`.trim(), title: S().res[id], data: { resource: id, amount: String(amount) } }, [icon, String(amount)]);
}

/** A cost line; resources the inventory cannot cover are marked. */
export function costLine(cost: Cost, inventory?: Inventory, prefix = ''): HTMLElement {
  const chips = RESOURCE_IDS.filter((id) => (cost[id] ?? 0) > 0).map((id) =>
    resourceChip(id, `${prefix}${cost[id]}`, inventory && inventory[id] < (cost[id] ?? 0) ? 'short' : ''),
  );
  return el('span', { class: 'cost' }, chips.length > 0 ? chips : [el('span', { class: 'muted', text: S().day.nothing })]);
}

// Two shotgun shells drawn in ink, red hull and brass head: there is no painted icon for them.
const SHELL_ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 36">' +
  '<g stroke="#20140c" stroke-width="1.6" stroke-linejoin="round">' +
  '<g transform="rotate(-14 13 18)"><rect x="8" y="3" width="11" height="20" rx="2.2" fill="#a3362a"/><path d="M10.5 5v15" stroke="#d8755f" stroke-width="1.4"/>' +
  '<rect x="7.4" y="22" width="12.2" height="8" rx="1" fill="#c79a45"/><rect x="6.6" y="29.2" width="13.8" height="3" rx="1" fill="#a87a30"/></g>' +
  '<g transform="rotate(9 27 19)"><rect x="21.5" y="4" width="11" height="20" rx="2.2" fill="#8f2d24"/><path d="M24 6v15" stroke="#cf6b55" stroke-width="1.4"/>' +
  '<rect x="20.9" y="23" width="12.2" height="8" rx="1" fill="#c79a45"/><rect x="20.1" y="30.2" width="13.8" height="3" rx="1" fill="#a87a30"/></g>' +
  '</g></svg>',
)}`;

/** The shells as a chip, beside the resources wherever the stock is counted. */
export function shellChip(amount: number | string, extraClass = ''): HTMLElement {
  const icon = new Image();
  icon.src = SHELL_ICON;
  icon.alt = S().shells.name;
  return el('span', { class: `res shells ${extraClass}`.trim(), title: S().shells.name, data: { resource: 'shells', amount: String(amount) } }, [icon, String(amount)]);
}

export function periodChip(hours: number): HTMLElement {
  const period = dayPeriod(hours);
  const text = {
    early: L('Matin', 'Morning'), morning: L('Fin de matinée', 'Late morning'), noon: L('Midi', 'Midday'),
    afternoon: L('Après-midi', 'Afternoon'), evening: L('Soir', 'Evening'), night: L('Nuit', 'Night'),
  }[period];
  return el('span', { class: 'yard-period', text, data: { period } });
}

/** The bright part of the track is the daylight still available, from the sun to dusk. */
export function daylightMeter(hours: number, previous = hours): HTMLElement {
  const elapsed = Math.max(0, Math.min(1, 1 - hours / DAY_HOURS));
  const phase = elapsed < .15 ? 'dawn' : elapsed < .75 ? 'day' : elapsed < .96 ? 'dusk' : 'night';
  const track = el('span', { class: `meter daylight ${phase}` }, [el('i')]);
  track.style.setProperty('--elapsed', `${elapsed * 100}%`);
  if (previous !== hours) track.style.setProperty('--from', `${100 * (1 - previous / DAY_HOURS)}%`);
  track.setAttribute('aria-hidden', 'true');
  return track;
}

/** Deltas belong to the stock being updated. Never compare the boot with the house. */
export function showStockChanges(bar: HTMLElement, previous: Inventory, shells: number): void {
  for (const chip of bar.querySelectorAll<HTMLElement>('[data-resource]')) {
    const id = chip.dataset.resource as ResourceId | 'shells';
    const delta = Number(chip.dataset.amount) - (id === 'shells' ? shells : previous[id]);
    if (!delta) continue;
    chip.dataset.change = delta > 0 ? 'gain' : 'loss';
    chip.dataset.delta = delta > 0 ? `+${delta}` : `−${-delta}`;
    window.setTimeout(() => {
      delete chip.dataset.change;
      delete chip.dataset.delta;
    }, 1550);
  }
}

/** The stock as chips; with `shells`, the shotgun's count closes the row. */
export function inventoryBar(inventory: Inventory, shells?: number): HTMLElement {
  return el(
    'span',
    { class: 'cost' },
    [...RESOURCE_IDS.map((id) => resourceChip(id, inventory[id])), shells === undefined ? null : shellChip(shells)],
  );
}

export function returnCargoBar(state: GameState, previous?: GameState): HTMLElement | null {
  if (!state.outing) return null;
  const withMoped = epicFlag(state, 'loaded');
  const s = S();
  const stock = inventoryBar(withMoped ? mopedCargo(state.outing.trunk).kept : state.outing.trunk, state.outing.shells || undefined);
  if (previous?.outing) {
    const { trunk, shells } = previous.outing;
    showStockChanges(stock, epicFlag(previous, 'loaded') ? mopedCargo(trunk).kept : trunk, shells ?? 0);
  }
  return el('div', { class: 'cargo-stock' }, [
    el('span', { class: 'muted', text: withMoped ? s.encounter.arrival.withMoped : s.loc.trunk }),
    !withMoped ? el('span', { class: 'trunk-empty', text: L('Coffre vide', 'Empty boot') }) : null,
    stock,
  ]);
}

export { describeCost } from '../engine/i18n';

