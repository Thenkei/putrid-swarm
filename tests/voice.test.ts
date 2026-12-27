import { describe, expect, it } from 'vitest';
import { LINES, linesFor, type Moment } from '../src/engine/voice';
import { thoughts } from '../src/scenes/road-lines';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

/** What has a recording: the audio pipeline's own list of processed files. */
const recorded: Record<string, unknown> = Object.values(import.meta.glob<Record<string, unknown>>('../public/assets/audio/manifest.json', { eager: true, import: 'default' }))[0] ?? {};
const MOMENTS = Object.keys(LINES) as Moment[];

it('keeps the call from the snack bar and its late reply audible and readable', () => {
  for (const id of ['vo_band_pane', 'vo_band_fourth', 'vo_band_alibi', 'vo_band_flour'] as const) {
    expect(recorded[id]).toMatchObject({ kind: 'voice', file: id + '.mp3' });
    expect(fr.voice[id]).toBeTruthy();
    expect(en.voice[id]).toBeTruthy();
  }
});

it('ships the daily episodes with recorded action cues and both subtitle languages', () => {
  for (const id of ['epic_flare', 'moped_door', 'moped_blade_contact', 'epic_mob', 'epic_mob_blast', 'epic_tape', 'vhs_eject', 'epic_pack', 'baker_bowl_slide', 'letter_fold', 'camper_zip', 'camper_breath', 'camper_inside_knock', 'mechanic_chain', 'chief_watch', 'chief_dawn_whistle', 'chief_pocket']) {
    expect(recorded[id]).toMatchObject({ kind: 'sfx', file: id + '.mp3' });
  }
  for (const id of ['vo_epic_stove', 'vo_stove_napalm', 'vo_stove_idea', 'vo_stove_rig', 'vo_stove_empty', 'vo_stove_close', 'vo_stove_key', 'vo_stove_miss_1', 'vo_stove_miss_2', 'vo_stove_miss_3', 'vo_stove_in', 'vo_moped_discovery', 'vo_moped_load', 'vo_moped_alibi', 'vo_epic_pack', 'vo_epic_neighbor', 'vo_mechanic_bill'] as const) {
    expect(recorded[id]).toMatchObject({ kind: 'voice', file: id + '.mp3' });
    expect(fr.voice[id]).toBeTruthy();
    expect(en.voice[id]).toBeTruthy();
  }
});

it('leaves room for Hugo’s replies before the second line or the arrival cut', () => {
  for (const [first, second] of Object.values(thoughts)) {
    for (const [id, seconds] of [[first, 4.1 - .8], [second, 7 - 4.1]] as const) {
      if (!id) continue;
      const take = recorded[id] as { seconds: number };
      expect(take, id).toMatchObject({ kind: 'voice', file: id + '.mp3' });
      expect(take.seconds, id).toBeLessThan(seconds);
      expect(fr.voice[id]).toBeTruthy();
      expect(en.voice[id]).toBeTruthy();
    }
  }
});

it('keeps sunset out of a morning delivery, even on a quiet drive', () => {
  for (const oneArmed of [false, true]) {
    expect(linesFor('home', oneArmed, true, 10)).not.toContain('vo_home_8');
    expect(linesFor('home', oneArmed, true, 3)).toContain('vo_home_8');
  }
});

it('reserves the empty-road remarks for a confirmed quiet outing', () => {
  for (const oneArmed of [false, true]) {
    for (const line of ['vo_home_4', 'vo_home_10'] as const) {
      expect(linesFor('home', oneArmed)).not.toContain(line);
      expect(linesFor('home', oneArmed, true)).toContain(line);
    }
  }
});

describe('what the protagonist says once the arm is gone', () => {
  it('keeps every moment as it was while he has both arms', () => {
    for (const moment of MOMENTS) expect(linesFor(moment)).toEqual(LINES[moment]);
  });

  it('mixes lines about the arm into the moments heard every day, and only once it is gone', () => {
    for (const moment of ['car', 'home', 'nightfall', 'dawn'] as const) {
      const about = linesFor(moment, true).filter((line) => line.includes('_arm'));
      expect(about.length).toBeGreaterThanOrEqual(3);
      expect(linesFor(moment).some((line) => line.includes('_arm'))).toBe(false);
      // Still mostly the usual lines: the arm comes up now and then, not every time.
      expect(about.length).toBeLessThan(linesFor(moment, true).length / 2);
    }
  });

  it('no longer comes home "in one piece"', () => {
    expect(linesFor('home')).toContain('vo_home_3');
    expect(linesFor('home', true)).not.toContain('vo_home_3');
  });

  it('has several variants of anything heard repeatedly, in both languages and recorded', () => {
    for (const moment of MOMENTS) {
      for (const oneArmed of [false, true]) {
        const lines = linesFor(moment, oneArmed, true);
        expect(lines.length).toBeGreaterThanOrEqual(3);
        for (const line of lines) {
          expect(fr.voice[line]).toBeTruthy();
          expect(en.voice[line]).toBeTruthy();
          expect(recorded[line], `${line} is not recorded`).toBeDefined();
        }
      }
    }
    expect(recorded['vo_one_hand']).toBeDefined();
  });
});

it('gives the crossbow its own recordings, the shot and the impact one per bolt, all mixed under the shotgun', () => {
  const pools = { crossbow_shot: 3, bolt_hit: 3, crossbow_cock: 2, shutter_open: 2, shutter_close: 2, seal_break: 2 };
  const shotgun = recorded['house_shotgun'] as { gain: number };
  for (const [stem, count] of Object.entries(pools)) {
    for (let i = 1; i <= count; i++) {
      const entry = recorded[`${stem}_${i}`] as { kind: string; gain: number } | undefined;
      expect(entry, `${stem}_${i}`).toMatchObject({ kind: 'sfx', file: `${stem}_${i}.mp3` });
      expect(entry!.gain).toBeLessThan(shotgun.gain);
    }
  }
  for (const id of ['crossbow_cock_one_arm', 'crossbow_lift']) expect(recorded[id]).toMatchObject({ kind: 'sfx', file: id + '.mp3' });
  for (const id of ['vo_crossbow_first', 'vo_crossbow_count_1', 'vo_crossbow_count_2', 'vo_crossbow_count_3', 'vo_crossbow_neighbour_he', 'vo_crossbow_neighbour_she',
    'vo_crossbow_refused_breached', 'vo_crossbow_refused_threshold', 'vo_crossbow_refused_cub', 'vo_crossbow_case_bolts', 'vo_crossbow_case_idea'] as const) {
    expect(recorded[id]).toMatchObject({ kind: 'voice', file: id + '.mp3' });
    expect(fr.voice[id]).toBeTruthy();
    expect(en.voice[id]).toBeTruthy();
  }
});
