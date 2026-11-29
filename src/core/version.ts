// What the title screen says of the build. package.json holds the one semver; this reads it for a player.

/** How far along the game is: a word before the number, or none for a release. */
export type VersionStage = 'alpha' | 'beta' | 'rc' | 'release';

export interface ShownVersion {
  readonly stage: VersionStage;
  /** The number a player reads: the patch only when it is not zero (0.2.0 → 0.2, 0.2.1 → 0.2.1). */
  readonly number: string;
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const STAGES: Readonly<Record<string, VersionStage>> = { alpha: 'alpha', beta: 'beta', rc: 'rc' };

/**
 * Reads a semver for the screen: 0.2.0-alpha → alpha 0.2, 0.2.1-alpha → alpha 0.2.1, 1.0.0 → 1.0.
 * Anything it cannot read is shown as written rather than hidden: a wrong label is spotted, a missing one is not.
 */
export function shownVersion(semver: string): ShownVersion {
  const match = SEMVER.exec(semver.trim());
  if (!match) return { stage: 'release', number: semver.trim() };
  const [, major, minor, patch, pre] = match;
  const number = patch === '0' ? `${major}.${minor}` : `${major}.${minor}.${patch}`;
  if (pre === undefined) return { stage: 'release', number };
  // Only the first identifier names the stage; a counter after it (alpha.3) is the builder's business.
  const stage = STAGES[pre.split('.')[0]?.toLowerCase() ?? ''];
  return stage ? { stage, number } : { stage: 'release', number: `${number}-${pre}` };
}
