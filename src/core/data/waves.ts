// The seven-night campaign. Each night is a list of waves; a wave is a set of spawn groups.
// Times are seconds from the start of the wave. A wave starts once the yard has settled after the one
// before it (src/core/night.ts), not on a clock: a night is assaults and the breaths between them.

import type { EnemyTypeId, SectorId } from '../types';

export interface SpawnGroup {
  readonly sector: SectorId;
  readonly type: EnemyTypeId;
  readonly count: number;
  /** Seconds between two spawns of the group. */
  readonly every: number;
  /** Delay before the first spawn, from the wave start. A neighbour's is the earliest he may come in. */
  readonly delay: number;
  /** The Chief's ordered column comes down the track; the loose walkers come through the hedge. */
  readonly approach?: 'file' | 'verge';
}

export interface Wave {
  readonly groups: readonly SpawnGroup[];
}

export interface NightPlan {
  /** Seconds the yard stays settled (nobody at a door, at most a few left) before the next wave comes. */
  readonly breath: number;
  /** The longest the next wave waits after the last arrival of the one before, settled or not. */
  readonly hold: number;
  /** Seconds from the last arrival of the last wave to first light: whatever still stands then wanders off. */
  readonly dawn: number;
  readonly waves: readonly Wave[];
}

/** The quiet at dusk before the first wave: the night's own sequences open in it. */
export const NIGHT_LEAD_IN = 12;
export const LAST_NIGHT = 7;

/** How a night breathes between its assaults and how a neighbour joins one. Read by src/core/night.ts. */
export const PACING = {
  /** Ordinary infected that may still be about when an assault is spent. */
  stragglers: 5,
  /** Seconds after the last arrival of a wave before its last few give up and go back to the hedge. */
  ebbAfter: 12,
  /** A neighbour joins his wave once its first pack is at work, or this long after his time regardless. */
  engageWait: 8,
  /** He waits at the edge of the lot while a door has just given way... */
  breachQuiet: 3,
  /** ...for no longer than this past his time. */
  edgeWait: 6,
  /** Nothing of his own business in his first seconds on the lot: he is seen before he acts. */
  arrivalGrace: 6,
  /** What the desk clock reckons a gap between two waves takes, before it knows. */
  gapGuess: 10,
} as const;

const g = (sector: SectorId, type: EnemyTypeId, count: number, every: number, delay = 0): SpawnGroup => ({ sector, type, count, every, delay });

/** The crowd that comes up the gate lane at the start of night 2's last wave. */
export const GATE_CROWD = { walkers: 42, runners: 9 } as const;

export const NIGHTS: readonly NightPlan[] = [
  // Night 1 — villagers only, almost all by the gate. The starting yard holds it.
  // The last rush pairs the gate with the barn. Ignoring the desk costs daylight tomorrow.
  {
    breath: 12, hold: 40, dawn: 35,
    waves: [
      { groups: [g('portail', 'shambler', 3, 3)] },
      { groups: [g('portail', 'shambler', 4, 2.2), g('grange', 'shambler', 3, 2.2, 3), g('grange', 'runner', 3, 1.2, 8)] },
      { groups: [g('portail', 'shambler', 6, 1.8), g('grange', 'shambler', 5, 1.8, 2), g('portail', 'runner', 7, 1, 7), g('grange', 'runner', 4, 1.2, 9)] },
    ],
  },
  // Night 2 — the runners, and Le Tondeur for the finale. The orchard camera goes during the second wave.
  // The last wave opens on a crowd by the gate, the whole street come up the lane ahead of his engine: more than
  // a yard two days old can stop at one door. It is what the stove on the porch is for (src/core/stove.ts); the
  // other doors stay quiet while it lasts, and he comes last. `pnpm balance --stove` weighs it yard by yard.
  {
    breath: 11, hold: 38, dawn: 32,
    waves: [
      { groups: [g('portail', 'shambler', 6, 2.2), g('verger', 'shambler', 3, 3, 4)] },
      { groups: [g('arriere', 'shambler', 6, 2), g('verger', 'shambler', 4, 2.4, 3), g('grange', 'runner', 4, 2.4, 6), g('portail', 'runner', 3, 2.6, 10)] },
      {
        groups: [g('portail', 'shambler', GATE_CROWD.walkers, 0.4), g('portail', 'runner', GATE_CROWD.runners, 0.9, 5),
          g('arriere', 'runner', 4, 2.2, 30), g('verger', 'shambler', 5, 2.4, 32), g('grange', 'shambler', 4, 2.4, 36), g('portail', 'mower', 1, 1, 38),
          g('arriere', 'runner', 3, 2.5, 40)],
      },
    ],
  },
  // Night 3 — the forest joins in: prowlers, battering rams, jumpers, and a fourth wave.
  {
    breath: 10, hold: 36, dawn: 34,
    waves: [
      { groups: [g('arriere', 'shambler', 5, 2.2), g('verger', 'dog', 3, 2.4, 6)] },
      { groups: [g('portail', 'shambler', 6, 1.9), g('arriere', 'boar', 1, 1, 4), g('grange', 'dog', 4, 2, 7)] },
      { groups: [g('verger', 'deer', 4, 2.4), g('arriere', 'shambler', 6, 1.9, 2), g('portail', 'boar', 2, 6, 5), g('grange', 'runner', 4, 2.2, 9)] },
      { groups: [g('portail', 'brute', 1, 1), g('portail', 'shambler', 6, 1.7, 2), g('verger', 'dog', 6, 1.6, 4), g('arriere', 'boar', 2, 4, 5), g('arriere', 'deer', 3, 2.2, 7), g('grange', 'boar', 1, 1, 10)] },
    ],
  },
  // Night 4 — Le Dépanneur and his palan, back in the third wave.
  {
    breath: 8, hold: 34, dawn: 38,
    waves: [
      { groups: [g('grange', 'shambler', 6, 1.7), g('verger', 'shambler', 3, 2, 4), g('portail', 'dog', 3, 2, 5)] },
      { groups: [g('arriere', 'boar', 1, 1), g('portail', 'shambler', 8, 1.6, 2), g('grange', 'runner', 5, 1.7, 5)] },
      {
        // He comes up the barn track with his own crowd at his heels: the log's group cue (core/night.ts) is for them.
        groups: [g('portail', 'shambler', 5, 1.8), g('grange', 'mechanic', 1, 1, 5), g('grange', 'shambler', 8, 2.4, 10), g('arriere', 'deer', 5, 2, 12),
          g('portail', 'brute', 1, 1, 14), g('verger', 'dog', 5, 1.6, 16)],
      },
      {
        groups: [g('portail', 'shambler', 9, 1.4), g('verger', 'shambler', 4, 1.7, 2), g('arriere', 'runner', 5, 1.6, 4), g('grange', 'boar', 2, 3, 6),
          g('portail', 'brute', 1, 1, 8), g('arriere', 'boar', 1, 1, 10), g('verger', 'dog', 3, 1.6, 11)],
      },
    ],
  },
  // Night 5 — La Dernière Tournée, in the third wave: two knocks at the gate, and the pen held out.
  {
    breath: 7, hold: 33, dawn: 26,
    waves: [
      { groups: [g('portail', 'runner', 6, 1.8), g('arriere', 'shambler', 7, 1.6, 2), g('verger', 'shambler', 4, 1.7, 5)] },
      { groups: [g('grange', 'brute', 1, 1), g('grange', 'shambler', 8, 1.6, 2), g('verger', 'deer', 5, 1.8, 4), g('portail', 'dog', 5, 1.6, 7)] },
      {
        groups: [g('portail', 'shambler', 8, 1.6), g('arriere', 'runner', 6, 1.6, 3), g('portail', 'mail', 1, 1, 6), g('grange', 'boar', 2, 5, 8),
          g('verger', 'shambler', 6, 1.7, 9), g('arriere', 'brute', 1, 1, 12)],
      },
      {
        groups: [g('arriere', 'shambler', 9, 1.4), g('grange', 'runner', 6, 1.6, 2), g('verger', 'boar', 2, 4, 5), g('portail', 'brute', 1, 1, 7),
          g('portail', 'dog', 6, 1.4, 9), g('grange', 'shambler', 6, 1.6, 11),
          g('grange', 'brute', 1, 1, 6), g('arriere', 'brute', 3, 2, 4)],
      },
    ],
  },
  // Night 6 — the full moon in the second wave; Le Chef de la Police and his column after it. Five waves.
  {
    breath: 6, hold: 32, dawn: 56,
    waves: [
      { groups: [g('verger', 'shambler', 7, 1.5), g('portail', 'shambler', 5, 1.6, 1), g('grange', 'dog', 4, 1.5, 3), g('arriere', 'brute', 1, 1, 5)] },
      { groups: [g('portail', 'boar', 1, 1), g('portail', 'shambler', 7, 1.7, 2), g('arriere', 'deer', 4, 2, 4), g('grange', 'runner', 5, 1.7, 6)] },
      {
        groups: [
          g('arriere', 'runner', 5, 1.4),
          g('grange', 'dog', 4, 1.5, 1),
          g('verger', 'shambler', 4, 1.8, 2),
          { ...g('portail', 'chief', 1, 1, 6), approach: 'file' },
          { ...g('portail', 'shambler', 3, 1.2, 7), approach: 'file' },
          { ...g('portail', 'shambler', 3, 2.4, 8), approach: 'verge' },
          g('portail', 'brute', 1, 1, 10),
          g('verger', 'dog', 5, 1.5, 10),
          g('grange', 'shambler', 5, 1.8, 12),
        ],
      },
      { groups: [g('arriere', 'shambler', 6, 1.4), g('verger', 'runner', 5, 1.4), g('grange', 'dog', 5, 1.4, 2), g('portail', 'dog', 4, 1.4, 4), g('portail', 'shambler', 5, 1.4, 6)] },
      {
        groups: [g('portail', 'shambler', 8, 1.3), g('arriere', 'shambler', 6, 1.3), g('grange', 'runner', 6, 1.3), g('verger', 'deer', 5, 1.5),
          g('arriere', 'brute', 1, 1, 4), g('verger', 'dog', 4, 1.4, 6), g('portail', 'boar', 1, 1, 8), g('verger', 'shambler', 5, 1.4, 9),
          g('portail', 'brute', 3, 2, 5), g('arriere', 'brute', 1, 1, 8)],
      },
    ],
  },
  // Night 7 — La Maire is campaigning from the second wave to dawn. Door by door it is what the man on the hill
  // says on the CB, and his words are recorded: mostly the gate, a lot by the back, fewer by the orchard, almost
  // nothing by the barn. The table follows him, not the other way round (pinned in tests/radio.test.ts).
  {
    breath: 5, hold: 30, dawn: 45,
    waves: [
      { groups: [g('portail', 'shambler', 7, 1.6), g('arriere', 'dog', 4, 1.7, 4), g('verger', 'boar', 1, 1, 6)] },
      { groups: [g('portail', 'shambler', 7, 1.6), g('arriere', 'runner', 6, 1.5, 2), g('portail', 'mayor', 1, 1, 6), g('verger', 'dog', 3, 1.6, 6), g('portail', 'runner', 5, 1.5, 8)] },
      { groups: [g('arriere', 'shambler', 6, 1.6), g('portail', 'dog', 4, 1.5, 2), g('verger', 'deer', 4, 1.6, 4), g('portail', 'runner', 5, 1.5, 6), g('grange', 'dog', 2, 1.7, 8)] },
      { groups: [g('portail', 'shambler', 8, 1.4), g('arriere', 'runner', 6, 1.4, 2), g('verger', 'runner', 4, 1.6, 3), g('arriere', 'dog', 4, 1.5, 5), g('arriere', 'boar', 1, 1, 8)] },
      {
        groups: [g('portail', 'shambler', 7, 1.3), g('arriere', 'dog', 6, 1.4, 1), g('verger', 'deer', 4, 1.6, 2), g('arriere', 'shambler', 6, 1.4, 3),
          g('portail', 'runner', 7, 1.3, 5), g('portail', 'brute', 1, 1, 7), g('arriere', 'boar', 1, 1, 9), g('verger', 'dog', 3, 1.5, 10),
          g('portail', 'brute', 2, 2, 4), g('arriere', 'brute', 2, 3, 8)],
      },
    ],
  },
];

export const SIREN_SECTORS = ['portail', 'verger'] as const;
export type SirenSector = (typeof SIREN_SECTORS)[number];

function divertiblePack(plan: NightPlan): { wave: number; group: number; pack: SpawnGroup } | null {
  for (const [index, wave] of plan.waves.entries()) {
    const group = wave.groups.findIndex(pack => pack.type === 'shambler' && pack.sector !== 'portail' && pack.sector !== 'verger');
    if (group >= 0) return { wave: index + 1, group, pack: wave.groups[group]! };
  }
  return null;
}

export const planForNight = (night: number, siren: SirenSector | null = null): NightPlan => {
  const plan = NIGHTS[Math.min(Math.max(night, 1), NIGHTS.length) - 1];
  if (!plan) throw new Error(`No plan for night ${night}`);
  const moved = siren ? divertiblePack(plan) : null;
  if (!siren || !moved) return plan;
  return {
    ...plan,
    waves: plan.waves.map((wave, index) => index + 1 === moved.wave
      ? { ...wave, groups: wave.groups.map((pack, group) => group === moved.group ? { ...pack, sector: siren } : pack) }
      : wave),
  };
};

export const sirenPackFor = (night: number) => divertiblePack(planForNight(night));
