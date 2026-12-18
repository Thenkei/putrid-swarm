import { daylightAfter, hasDaylight } from './calendar';
import { createRng } from './rng';
import type { GameState, Cost, SectorId } from './types';
import { gain, spend } from './yard';
import { planForNight, type NightPlan, type SirenSector } from './data/waves';
import { sirenForNight } from './siren';

// The schedule has its own RNG. Store the resulting dates so later releases can
// change the draw without changing a week in progress or advancing its loot rolls.
export const incidents = {
  visitor: 1, parcel: 2, tow: 2, fuse: 4, toll: 4, tracks: 5, rail: 6, flood: 6,
} as const;
export type Incident = keyof typeof incidents;
export const incidentIds = Object.keys(incidents) as Incident[];
export type Answer = 'help' | 'keep';
type Week = Pick<GameState, 'flags'>;
export function beginWeek(s: GameState): GameState {
  if (s.flags['week.version']) return s;
  const draw = createRng(s.seed ^ 0x45545349);
  const selected: Incident[] = [draw.pick(['visitor','parcel','tow'] as const),draw.pick(['fuse','tracks','toll'] as const)];
  if (draw.chance(.65)) selected.push(draw.pick(['rail','flood'] as const));
  const flags: Record<string,number> = { ...s.flags, 'week.version': 1 };
  for (const id of selected) flags['week.date.' + id] = incidents[id];
  return { ...s, flags };
}

export const scheduled = (s: Week, id: Incident) => s.flags['week.date.' + id] === incidents[id];
export function decision(s: Week, id: Incident): Answer | undefined {
  const value = scheduled(s,id) && s.flags['week.answer.' + id];
  return value === 1 ? 'help' : value === 2 ? 'keep' : undefined;
}
export function today(s: Pick<GameState,'day'|'flags'>) {
  return incidentIds.find(id => scheduled(s,id) && incidents[id] === s.day);
}

interface Offer { minutes?: number; cost?: Cost; loot?: Cost }
export const offers: Record<Incident,Record<Answer,Offer>> = {
  visitor: { help: { minutes: 15 }, keep: { loot: { wood: 2 } } },
  parcel: { help: { minutes: 30 }, keep: { loot: { battery: 1 } } },
  tow: { help: { minutes: 30, loot: { springs: 1 } }, keep: { loot: { scrap: 2 } } },
  fuse: { help: { cost: { wire: 1 } }, keep: { loot: { battery: 1 } } },
  toll: { help: { cost: { wood: 2 } }, keep: { loot: { wire: 1 } } },
  tracks: { help: { minutes: 15 }, keep: { loot: { wood: 1 } } },
  rail: { help: { minutes: 30 }, keep: { loot: { scrap: 2 } } },
  flood: { help: { cost: { scrap: 1 } }, keep: { loot: { wood: 2 } } },
};

/** One atomic decision. Reading the clue or closing the window costs nothing. */
export function answerIncident(s: GameState, id: Incident, answer: Answer): GameState | null {
  if (s.phase !== 'day' || s.where !== 'home' || today(s) !== id || decision(s,id)) return null;
  const offer = offers[id][answer];
  const hours = (offer.minutes ?? 0) / 60;
  const payment = spend(s.inventory,offer.cost ?? {});
  if (!payment.ok || !hasDaylight(s, hours)) return null;
  return { ...s, hoursLeft: daylightAfter(s, hours), inventory: gain(payment.value,offer.loot ?? {}),
    flags: { ...s.flags, ['week.answer.' + id]: answer === 'help' ? 1 : 2 } };
}

/** The same scheduled movements for the night, the watch and the villagers' reports.
 * A siren preview is only relevant while there is no armed post. */
export function tonightPlan(night: number, campaign?: Partial<Week>, preview: SirenSector | null = null) {
  const state = campaign?.flags ? { day: night, flags: campaign.flags } : undefined;
  const siren = (state && sirenForNight(state)) ?? preview;
  return { ...weekPlan(planForNight(night, siren), night, state), siren };
}

// Alter just the leading pack. The signal horn, named neighbours, the gate
// migration and the Chief's file retain their own routes and timing.
export function weekPlan(plan: NightPlan, night: number, s?: Week): NightPlan {
  if (!s) return plan;
  const id = today({ day:night, flags:s.flags });
  if (!id || !decision(s,id)) return plan;
  const help = decision(s,id) === 'help';
  const lane: SectorId | undefined = id === 'tracks' ? (help ? 'grange' : 'verger')
    : id === 'flood' ? (help ? 'portail' : 'arriere') : undefined;
  const kind = id === 'tracks' ? 'runner' : 'dog';
  if (!lane && !(id === 'fuse' && help)) return plan;
  return { ...plan, waves: plan.waves.map((wave,i) => i ? wave : {
    groups: wave.groups.map(group => group.type !== kind ? group : lane
      ? { ...group, sector: lane } : { ...group, delay: group.delay + 12 }),
  }) };
}

export function wavedThrough(s: Pick<GameState,'flags'|'day'>) {
  return (s.day === 3 && decision(s,'visitor') === 'help') ||
    (s.day === 5 && decision(s,'toll') === 'help');
}
