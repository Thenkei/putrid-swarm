// Which picture a full-screen scene shows on which day. Several paintings were made with the whole week
// in them. A picture never shows a trace of somebody who is still alive at his place, nor a trace of
// something that did not happen, so each rule below reads the night a neighbour comes off `BOSS_NIGHT`
// and, where the trace depends on it, what became of him.

import { HERD_FIRST_NIGHT } from './crossing';
import { BOSS_NIGHT, LOCATIONS } from './data/locations';
import type { SirenSector } from './data/waves';
import type { EndingId } from './endings';
import { sectorOf } from './map';
import { sirenForNight, sirenOnCall, sirenPole } from './siren';
import type { KitchenStage } from './stove';
import type { DeviceTypeId, GameState, LocationId, NeighborId, YardState } from './types';

// ───────────────────────────── The Mower's shed ─────────────────────────────

/**
 * The shed searched by day. While the Mower is alive his mower stands on its rectangle; from the day
 * after his night the rectangle is empty, which is what the room says then.
 */
export const shedPlate = (day: number): string => (day <= BOSS_NIGHT.mower ? 'plate_loc_shed_mower' : 'plate_loc_shed');

/** The backdrop of a place searched on `day`: its one painting, or the state of the week the shed is in. */
export const locationPlate = (id: LocationId, day: number): string => (id === 'shed' ? shedPlate(day) : LOCATIONS[id].plate);

// ───────────────────────────── Paintings with the week in them ─────────────────────────────

/**
 * A painting and what is laid over it, in order. Three paintings were made with the whole week in them. Each is
 * shipped with every trace taken out, and each trace is a layer cut from the painting itself, which knows its
 * place on it (tools/week-traces.mjs, tools/morning-yard.py): a night adds its layer and moves nothing else.
 */
export interface Picture {
  readonly plate: string;
  readonly over: readonly string[];
}

// ───────────────────────────── The morning after ─────────────────────────────

/** What the yard may have that this painting has a place for, in the order it is laid. */
export const YARD_THINGS = ['net', 'horn', 'lamp', 'barrier', 'gate'] as const;
export type YardThing = (typeof YARD_THINGS)[number];

/**
 * What of the yard is in the morning painting: a net or a horn cart only as the wreck painted there, a barrier or
 * the lamp on the camera's post only while one stands somewhere. The gate is whole until its side of the yard gives
 * way: the door behind it, or a palisade beside it.
 */
export function yardThings(yard: Pick<YardState, 'devices' | 'barricades'>): readonly YardThing[] {
  const has = (type: DeviceTypeId, broken: boolean): boolean => yard.devices.some((device) => device.type === type && device.broken === broken);
  const there: Readonly<Record<YardThing, boolean>> = {
    net: has('net', true),
    horn: has('horn', true),
    lamp: has('floodlight', false),
    barrier: has('barrier', false),
    gate: yard.barricades.portail.hp <= 0
      || yard.devices.some((device) => device.type === 'fence' && device.broken && sectorOf(device.x, device.y) === 'portail'),
  };
  return YARD_THINGS.filter((thing) => there[thing]);
}

/** What the garden of a morning depends on, beside the night it follows. */
export interface MorningSeen {
  /** What the yard has at that dawn (`yardThings`). */
  readonly yard: readonly YardThing[];
  /** The neighbours stopped in the yard so far, last night's included. */
  readonly stopped: readonly NeighborId[];
  /** The pack came by last night: its tracks are fresh until the next nightfall. */
  readonly pack: boolean;
  /** The orchard has taken his left arm. */
  readonly armless: boolean;
}

/**
 * The garden behind the morning report of `night`: only what the nights already played have left in it.
 * It is whole after a night that was held: each wreck is laid over it when the yard has it, and the hooves in through
 * the gate and between the beds from the first night the herd leaves the lane for the garden.
 * The Mower mows his strip whether he is stopped or goes home at dawn, so the strip is there from the morning
 * after his night; his mower stays at the steps only if he was stopped, and he takes it with him otherwise.
 * The prints on the path of the side gate are the pack's and are shown the one morning its tracks are fresh.
 * La Maire's lectern and megaphone lie in the grass only if she was stopped: a session she adjourns leaves nothing.
 * Gérard, la Factrice and le Chef leave nothing in this painting; what they leave is drawn by the report itself.
 */
export function morningPicture(night: number, seen: Partial<MorningSeen> = {}): Picture {
  const stopped = seen.stopped ?? [];
  const left = (id: NeighborId): boolean => night >= BOSS_NIGHT[id] && stopped.includes(id);
  return {
    plate: 'plate_morning_base',
    over: [
      ...(night >= HERD_FIRST_NIGHT ? ['morning_hooves'] : []),
      ...(seen.yard ?? []).map((thing) => `morning_${thing}`),
      ...(night >= BOSS_NIGHT.mower ? ['morning_strip'] : []),
      ...(left('mower') ? ['morning_machine'] : []),
      ...(seen.pack ? ['morning_paws'] : []),
      ...(left('mayor') ? ['morning_lectern'] : []),
      ...(seen.armless ? ['morning_one_arm'] : []),
    ],
  };
}

// ───────────────────────────── A house that fell ─────────────────────────────

/** The neighbours painted among the infected who come through the control-room door, in the order their nights come. */
const AT_THE_DOOR = ['mower', 'mechanic', 'mail'] as const satisfies readonly NeighborId[];

/**
 * The door of the control room giving way on `night`. A neighbour is among those who come through from his own
 * night on: the Mower from night 2, Gérard from night 4, la Factrice from night 5. Until then the same place in
 * the doorway is somebody nobody knows, and before any night (the title screen) all three are.
 */
export const fallenDeskPicture = (night: number): Picture => ({
  plate: 'plate_finale_desk_base',
  over: AT_THE_DOOR.filter((id) => night >= BOSS_NIGHT[id]).map((id) => `finale_desk_${id}`),
});

/** The arms of that picture whose sleeve is a neighbour's: the night she comes, and the same arm in a sleeve nobody is known by. */
const KNOWN_SLEEVES: Readonly<Record<string, { readonly night: number; readonly early: string }>> = {
  finale_hands_c: { night: BOSS_NIGHT.mail, early: 'finale_hands_early_c' },
};

/**
 * The arm `arm` as it reaches into the fallen control room on `night`. One of them wears la Factrice's
 * navy sleeve, envelope badge and brass button: before her night it is drawn in worn brown cloth.
 */
export function fallenDeskArm(arm: string, night: number): string {
  const sleeve = KNOWN_SLEEVES[arm];
  return sleeve && night < sleeve.night ? sleeve.early : arm;
}

/** What the overrun garden depends on, beside the night the house fell on. */
export interface FallenGardenSeen {
  /** The neighbours stopped in the yard so far, that night's included. */
  readonly stopped: readonly NeighborId[];
  /** The neighbour who had come into the yard that night, if any. */
  readonly arrived: NeighborId | null;
}

/**
 * The overrun garden behind the end screen of a house lost on `night`. The Mower's machine stands in the grass
 * only if he was stopped, that night or an earlier one. La Maire comes with her lectern: it is in the garden
 * only on her night, and only once she has come into the yard.
 */
export function fallenGardenPicture(night: number, seen: Partial<FallenGardenSeen> = {}): Picture {
  const mowerStopped = night >= BOSS_NIGHT.mower && (seen.stopped ?? []).includes('mower');
  const mayorCame = night >= BOSS_NIGHT.mayor && seen.arrived === 'mayor';
  return { plate: 'plate_gameover_base', over: [...(mowerStopped ? ['gameover_machine'] : []), ...(mayorCame ? ['gameover_lectern'] : [])] };
}

// ───────────────────────────── The kitchen by day ─────────────────────────────

/**
 * The kitchen at midday, one painting per state of the work: whole; the stove pulled off its wall to the door;
 * the bottle strapped on it; the curtain off the window, on the chair, and its rod across the stove; the lance made
 * of it; the stove gone out, with what the work left behind.
 */
export type KitchenPicture = 'day' | 'stoveAtDoor' | 'bottleOnStove' | 'rodOnStove' | 'lanceOnStove' | 'stoveGone';
const KITCHEN_BY_STAGE: Readonly<Record<KitchenStage, KitchenPicture>> = {
  untouched: 'day', pulled: 'stoveAtDoor', bottle: 'bottleOnStove', rod: 'rodOnStove', lance: 'lanceOnStove', gone: 'stoveGone',
};
export const kitchenPicture = (stage: KitchenStage): KitchenPicture => KITCHEN_BY_STAGE[stage];

/**
 * The kitchen on night 2, when they push at the door. The stove is at its wall, or out on the porch since the
 * afternoon, or where the day left the work when it ran out: in front of the door, bare, with its bottle, or with
 * the rod or the lance across it.
 */
export type NightKitchenPicture = 'night' | 'nightStoveAtDoor' | 'nightBottleOnStove' | 'nightRodOnStove' | 'nightLanceOnStove' | 'nightStoveGone';
const NIGHT_KITCHEN_BY_STAGE: Readonly<Record<KitchenStage, NightKitchenPicture>> = {
  untouched: 'night', pulled: 'nightStoveAtDoor', bottle: 'nightBottleOnStove', rod: 'nightRodOnStove', lance: 'nightLanceOnStove', gone: 'nightStoveGone',
};
export const nightKitchenPicture = (stage: KitchenStage): NightKitchenPicture => NIGHT_KITCHEN_BY_STAGE[stage];

// ───────────────────────────── The town hall siren ─────────────────────────────

/**
 * The siren's box as it is worked on: on the desk or on the post it hangs from, its selector where he left it, its
 * battery in its bay once the call is for tonight. Screwed under the gutter it comes down again: it is on the desk.
 */
export type SirenPicture = 'desk' | 'deskCall' | SirenSector | `${SirenSector}Call` | `${SirenSector}Armed`;
export function sirenPicture(state: Pick<GameState, 'day' | 'flags'>): SirenPicture {
  const pole = sirenPole(state);
  if (!pole) return sirenOnCall(state) ? 'deskCall' : 'desk';
  if (sirenForNight(state)) return `${pole}Armed`;
  return sirenOnCall(state) ? `${pole}Call` : pole;
}

// ───────────────────────────── The credits ─────────────────────────────

/** Pictures the credits hold back until the ending they give away has been seen. */
const HELD_BACK: Readonly<Record<string, EndingId>> = { finale_mower_rider: 'finale.dawn' };

/** Whether the credits may let `art` drift past for somebody who has seen `seen`. */
export function creditsMayShow(art: string, seen: readonly EndingId[]): boolean {
  const needs = HELD_BACK[art];
  return needs === undefined || seen.includes(needs);
}
