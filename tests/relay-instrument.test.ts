import { describe, expect, it } from 'vitest';
import { keepBeatsSeen } from '../src/core/beats';
import { newGame } from '../src/core/game';
import {
  relayAnswers, relayControl, relayCue, relayDials, relayExplained, relayStage, switchHolds, withRelayExplained, type RelayStage,
} from '../src/core/last-watch';
import { fr } from '../src/i18n/fr';
import { en } from '../src/i18n/en';
import { LINES } from '../src/engine/voice';

const dials = { frequency: 5, phase: 4 };
const at = (frequency: number, phase: number) => ({ frequency, phase });

describe('the relay as an instrument: what each position of the hand is', () => {
  it('counts the crests first, then where they sit', () => {
    expect(relayStage(at(1, 0), dials)).toBe('far');
    expect(relayStage(at(3, 4), dials)).toBe('far');
    expect(relayStage(at(4, 0), dials)).toBe('closer');
    expect(relayStage(at(6, 9), dials)).toBe('closer');
    expect(relayStage(at(5, 0), dials)).toBe('crests');
    expect(relayStage(at(5, 6), dials)).toBe('crests');
    expect(relayStage(at(5, 3), dials)).toBe('almost');
    expect(relayStage(at(5, 5), dials)).toBe('almost');
    expect(relayStage(at(4, 4), dials)).toBe('almost');
    expect(relayStage(at(5, 4), dials)).toBe('locked');
  });

  it('wants the frequency, then the phase, then the switch', () => {
    expect(relayControl(at(1, 4), dials)).toBe('frequency');
    expect(relayControl(at(5, 0), dials)).toBe('phase');
    expect(relayControl(at(5, 4), dials)).toBe('switch');
  });

  it('holds the switch on OK only when the two traces are one, for every run', () => {
    for (const seed of [0, 1, 42, 255, 65_535, 2 ** 31 + 7]) {
      const target = relayDials(seed);
      expect(switchHolds(target, target)).toBe(true);
      expect(switchHolds({ ...target, phase: target.phase - 1 }, target)).toBe(false);
      expect(switchHolds({ ...target, frequency: target.frequency + 1 }, target)).toBe(false);
      // The sliders start at their minimum, never on the figures: the switch refuses at first.
      expect(switchHolds({ frequency: 1, phase: 0 }, target)).toBe(false);
    }
  });
});

describe('what Hugo says while the hand searches', () => {
  it('speaks when the hand gets nearer, when the lock is lost, and when it falls back to far', () => {
    expect(relayCue('far', 'closer')).toBe('closer');
    expect(relayCue('closer', 'crests')).toBe('crests');
    expect(relayCue('far', 'crests')).toBe('crests');
    expect(relayCue('crests', 'almost')).toBe('almost');
    expect(relayCue('almost', 'locked')).toBe('caught');
    expect(relayCue('far', 'locked')).toBe('caught');
    expect(relayCue('closer', 'far')).toBe('far');
    expect(relayCue('locked', 'almost')).toBe('far');
  });

  it('keeps quiet when nothing changes and on a small step back', () => {
    const stages: RelayStage[] = ['far', 'closer', 'crests', 'almost', 'locked'];
    for (const stage of stages) expect(relayCue(stage, stage)).toBeNull();
    expect(relayCue('almost', 'crests')).toBeNull();
    expect(relayCue('crests', 'closer')).toBeNull();
  });

  it('follows a hand that sweeps the frequency to the top and back, then sets the phase', () => {
    let stage = relayStage(at(1, 0), dials);
    const said: string[] = [];
    const move = (frequency: number, phase: number) => {
      const next = relayStage(at(frequency, phase), dials);
      const cue = relayCue(stage, next);
      if (cue) said.push(cue);
      stage = next;
    };
    for (let f = 2; f <= 9; f++) move(f, 0);
    for (let f = 8; f >= 5; f--) move(f, 0);
    for (let p = 1; p <= 4; p++) move(5, p);
    expect(said).toEqual(['closer', 'crests', 'far', 'closer', 'crests', 'almost', 'caught']);
  });
});

describe('who answers once the switch holds', () => {
  it('the neighbour first, then the family; alone, nobody', () => {
    expect(relayAnswers({ back: true, gate: true })).toEqual(['neighbour', 'family']);
    expect(relayAnswers({ back: true, gate: false })).toEqual(['neighbour']);
    expect(relayAnswers({ back: false, gate: true })).toEqual(['family']);
    expect(relayAnswers({ back: false, gate: false })).toEqual(['nobody']);
  });
});

describe('the instrument explains itself once a run', () => {
  it('is new to a run, then known; an old save has never seen it', () => {
    const state = newGame(9);
    expect(relayExplained(state)).toBe(false);
    const seen = withRelayExplained(state);
    expect(relayExplained(seen)).toBe(true);
    expect(withRelayExplained(seen)).toBe(seen);
  });

  it('stays known when the last night is lost and played again from its evening', () => {
    const evening = newGame(9);
    const lost = withRelayExplained(evening);
    expect(relayExplained(keepBeatsSeen(evening, lost))).toBe(true);
  });
});

describe('the lines of the relay', () => {
  const relayIds = Object.keys(fr.voice).filter((id) => id.startsWith('vo_relay_'));

  it('are recorded in Hugo’s voice, word for word, and subtitled in both languages', async () => {
    const { AUDIO } = await import('../tools/audio-manifest.mjs' as string) as { AUDIO: { id: string; role?: string; text: string }[] };
    expect(relayIds.length).toBe(32);
    for (const id of relayIds) {
      const entry = AUDIO.find((e) => e.id === id);
      expect(entry?.role, id).toBe('hero');
      expect(entry!.text.replace(/\[[^\]]*\]\s*/g, ''), id).toBe(fr.voice[id as keyof typeof fr.voice]);
      expect(en.voice[id as keyof typeof en.voice], id).toBeTruthy();
    }
  });

  it('come in several takes wherever they can be said more than once', () => {
    for (const moment of ['relayAgain', 'relayFar', 'relayCloser', 'relayCrests', 'relayAlmost', 'relayCaught', 'relayEarly', 'relayCall', 'relayFamily', 'relayNobody'] as const) {
      expect(LINES[moment].length, moment).toBeGreaterThanOrEqual(3);
      for (const id of LINES[moment]) expect(relayIds, id).toContain(id);
    }
  });
});
