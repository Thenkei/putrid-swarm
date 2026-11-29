// What a bolt going in does: the rule in the night, the bolt spent and saved, the string and the impact, the count
// under Hugo's breath, and over a neighbour the line said or only read.

import { boltsLeft, QUIVER, recordBoltHits, recordBoltKill, spendBolt } from '../core/crossbow';
import { boltInNeighbour, boltWords, CROSSBOW_LINES, type BoltWords } from '../core/crossbow-night';
import type { BoltHit, NightSim } from '../core/night';
import type { GameState, NeighborId } from '../core/types';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { S } from '../engine/i18n';
import { say, showSubtitle } from '../engine/voice';

/** Reading time for a caption: the same rule as a line with no recording. */
export const captionSeconds = (text: string): number => Math.min(6, 1.2 + text.length * 0.055);
/** Seconds between the count and the line over a neighbour, said one after the other. */
const LINE_GAP = 0.15;
/** Below the shotgun, always: the crossbow is the quiet weapon. */
const SHOT_VOLUME = 0.85;

export class CrossbowBolt {
  private pendingLine: number | null = null;
  /** The neighbours a bolt felled tonight: written into the campaign with the night, not before. */
  private readonly felled: NeighborId[] = [];
  /** The bolts each neighbour took tonight, felled or not. */
  private readonly hits = new Map<NeighborId, number>();

  constructor(private readonly app: App, private readonly sim: NightSim) {}

  private get state(): GameState {
    if (!this.app.state) throw new Error('The crossbow needs a running game');
    return this.app.state;
  }

  /** Loads what a shot will need to be heard at once. */
  prepare(): void {
    for (const id of [...CROSSBOW_LINES.count, ...Object.values(CROSSBOW_LINES.neighbour)]) void audio.prepareSample(id);
  }

  /** A bolt into the entry `id` of the night. `none` when there is no bolt or nobody to take it: nothing is spent then. */
  hit(id: number): BoltHit {
    if (boltsLeft(this.state) === 0) return 'none';
    const boss = this.sim.enemies.find((e) => e.id === id)?.def.boss ?? null;
    const hit = this.sim.boltKill(id);
    if (hit === 'none') return hit;
    // One bolt less, saved at once the way the moped's release is: a night played again does not give it back.
    this.app.state = spendBolt(this.state);
    this.app.save();
    // The string, then the bolt going in a few metres off. The night's own sounds carry a fall.
    audio.play('crossbow_shot', SHOT_VOLUME);
    audio.play('bolt_hit', 0.8);
    if (boss && boltInNeighbour(hit)) this.hits.set(boss, (this.hits.get(boss) ?? 0) + 1);
    this.speak(boltWords(hit, boss, QUIVER - boltsLeft(this.state)));
    return hit;
  }

  /** The count under his breath; over a neighbour who has his count, the line about him right after; over his first bolt, a line to read. */
  private speak(words: BoltWords): void {
    const voice = S().voice;
    const after = words.neighbour ? voice[words.neighbour] : words.planted ? S().crossbowNight.planted[words.planted] : null;
    const caption = after ? `${voice[words.count]} ${after}` : voice[words.count];
    const seconds = say(words.count, { interrupt: true, subtitle: false });
    showSubtitle(caption, Math.max(captionSeconds(caption), seconds + 0.6));
    if (this.pendingLine !== null) window.clearTimeout(this.pendingLine);
    this.pendingLine = null;
    const line = words.neighbour;
    if (!line) return;
    this.pendingLine = window.setTimeout(() => {
      this.pendingLine = null;
      const said = say(line, { interrupt: true, subtitle: false });
      showSubtitle(caption, said + 0.6);
    }, (seconds + LINE_GAP) * 1000);
  }

  /** A neighbour with his count of bolts has finished and fallen. */
  fell(boss: NeighborId): void {
    if (!this.felled.includes(boss)) this.felled.push(boss);
  }

  /** The night is over: what the bolts did to the neighbours goes into the campaign with it. */
  settle(state: GameState): GameState {
    const counted = [...this.hits].reduce((next, [boss, hits]) => recordBoltHits(next, boss, hits), state);
    return this.felled.reduce((next, boss) => recordBoltKill(next, boss, this.sim.night), counted);
  }

  dispose(): void {
    if (this.pendingLine !== null) window.clearTimeout(this.pendingLine);
    this.pendingLine = null;
  }
}
