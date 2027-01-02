import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import recordings from '../public/assets/audio/manifest.json';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { ON_AIR, STANDING_BY, eyesAt, mouthAt, type Piece } from '../src/render/news-anchor';
import { lobbyAt } from '../src/render/news-report';
import {
  NEWS_ART, SENTENCES, TITLE_SECONDS, TV, VOICE_SECONDS, drawNewscast, drawStandingBy, newsLight, sentenceAt, sentencesOf, signalLost,
} from '../src/render/newscast';
import LAYOUT from '../src/render/newscast.json';
import VOICE from '../src/render/newscast-voice.json';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: Key) => (env.hidden.has(key) ? undefined : { ...manifest[key], img: { key } }),
}));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
});

const anchor = LAYOUT.anchor as unknown as Record<string, Piece>;
const END = VOICE_SECONDS + 1.4;
/** Every `step` seconds of the bulletin, title and lost signal included. */
const seconds = (step: number): number[] => Array.from({ length: Math.floor((END + TITLE_SECONDS) / step) + 1 }, (_, i) => i * step - TITLE_SECONDS);

/** A canvas that keeps what it is asked to draw, and how wide each of its words came out. A letter is `letter` wide at 34 pixels. */
function canvas(letter = 17) {
  const log: [string, ...unknown[]][] = [];
  let depth = 0;
  const widthOf = (text: string): number => text.length * letter * Number(/(\d+)px/.exec(String(target.font))?.[1]) / 34;
  const target: Record<string, unknown> = {
    canvas: { key: 'tube', width: TV.w, height: TV.h },
    globalAlpha: 1,
    font: '10px sans-serif',
    measureText: (text: string) => ({ width: widthOf(text) }),
    fillText: (text: string, x: number, y: number) => { log.push(['fillText', text, x, y, widthOf(text)]); },
    save() { depth++; },
    restore() { depth--; },
  };
  const ctx = new Proxy(target, {
    get(held, name: string) {
      if (name in held) return held[name];
      return (...args: unknown[]) => {
        for (const arg of args) if (typeof arg === 'number' && !Number.isFinite(arg)) throw new Error(`${name}(${args.join(', ')})`);
        log.push([name, ...args]);
        return name.startsWith('create') ? { addColorStop(at: number, color: string) { log.push(['stop', at, color]); } } : undefined;
      };
    },
    set(held, name: string, value: unknown) {
      held[name] = value;
      log.push(['=' + name, value]);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log, depth: () => depth };
}

function pictureAt(t: number, words = fr.intro, letter = 17): [string, ...unknown[]][] {
  const { ctx, log, depth } = canvas(letter);
  drawNewscast(ctx, t, words, 3);
  expect(depth(), `${t} leaves the canvas as it found it`).toBe(0);
  return log;
}

const wordsAt = (t: number, words = fr.intro): string[] => pictureAt(t, words).filter(([name]) => name === 'fillText').map(([, text]) => text as string);
const artIn = (log: [string, ...unknown[]][]): string[] => log.filter(([name]) => name === 'drawImage').map(([, img]) => (img as { key: string }).key);

describe('what was baked for the newscast', () => {
  it('lies inside its pictures', () => {
    for (const [part, key] of [['anchor', 'news_anchor'], ['report', 'news_report']] as const) {
      for (const [name, [x, y, w, h]] of Object.entries(LAYOUT[part] as unknown as Record<string, Piece>)) {
        expect(Math.min(x, y), name).toBeGreaterThanOrEqual(0);
        expect(Math.min(w, h), name).toBeGreaterThan(0);
        expect(x + w, name).toBeLessThanOrEqual(manifest[key].w);
        expect(y + h, name).toBeLessThanOrEqual(manifest[key].h);
      }
    }
  });

  it('has a mouth for every sound of her recording, from its first instant to its last', () => {
    expect(VOICE.seconds).toBe(recordings.vo_broadcast.seconds);
    expect(VOICE.mouth).toHaveLength(Math.ceil(VOICE.seconds * VOICE.fps));
    expect([...new Set(VOICE.mouth)].filter(letter => !anchor['mouth-' + letter])).toEqual([]);
  });

  it('has both her eyes for every moment, on the air and before', () => {
    const missing = new Set<string>();
    for (const acting of [ON_AIR, STANDING_BY]) for (const t of seconds(1 / 60)) {
      for (const side of ['eyeLeft', 'eyeRight']) if (!anchor[side + eyesAt(t, acting)]) missing.add(side + eyesAt(t, acting));
    }
    expect([...missing]).toEqual([]);
  });
});

describe('the newsreader', () => {
  it('opens her mouth to speak, and shuts it between two sentences and once she is done', () => {
    SENTENCES.forEach(([from, to], i) => {
      const spoken = new Set(Array.from({ length: Math.floor((to - from) * 25) }, (_, f) => mouthAt(from + f / 25)));
      expect(spoken.size, `sentence ${i + 1}`).toBeGreaterThan(3);
      const next = SENTENCES[i + 1]?.[0] ?? END;
      expect(Array.from({ length: 20 }, (_, f) => mouthAt(to + (next - to) * f / 20)), `after sentence ${i + 1}`).toContain('a');
    });
    for (const t of [-TITLE_SECONDS, -.01, VOICE_SECONDS + .01, END, 999]) expect(mouthAt(t)).toBe('a');
  });

  it('blinks now and then, and stares once she has looked away', () => {
    const shut = (from: number, to: number): number => {
      let blinks = 0;
      for (let t = from, was = false; t < to; t += 1 / 60) {
        const is = eyesAt(t, ON_AIR) === '-shut';
        if (is && !was) blinks++;
        was = is;
      }
      return blinks;
    };
    expect(shut(0, 19)).toBeGreaterThan(5);
    expect(shut(19.95, END)).toBe(0);
  });
});

describe('the bulletin', () => {
  it('has as many captions as she says sentences, in both languages', () => {
    for (const { intro } of [fr, en]) {
      const captions = sentencesOf(intro.broadcast);
      expect(captions).toHaveLength(SENTENCES.length);
      expect(captions.join(' ')).toBe(intro.broadcast);
    }
  });

  it('shows each caption while she says it', () => {
    SENTENCES.forEach(([from, to], i) => {
      for (const t of [from, (from + to) / 2, to]) expect(sentenceAt(t)).toBe(i);
    });
    expect(sentenceAt(-TITLE_SECONDS)).toBe(0);
    expect(sentenceAt(END)).toBe(SENTENCES.length - 1);
  });

  it('marks each word it cuts on inside the sentence that has it', () => {
    const { programmes, towns, first, zero, origin, home, doors, shutters, nobody, neighbour } = VOICE.cues;
    const spoken = [[programmes], [towns], [first, zero, origin], [home, doors, shutters], [nobody], [neighbour]];
    spoken.forEach((cues, i) => {
      for (const cue of cues) expect(sentenceAt(cue), String(cue)).toBe(i + 1);
    });
  });

  it('never shows a headline before the sentence it belongs to', () => {
    for (const { intro } of [fr, en]) {
      const up = (headline: string): number => seconds(.05).find(t => t > 0 && wordsAt(t, intro).includes(headline))!;
      const order = [intro.special, intro.towns, intro.headline, intro.home].map(up);
      // « Nous interrompons nos programmes » brings the first of them: nothing is announced under her « Bonsoir ».
      expect(order.map(sentenceAt)).toEqual([1, 2, 3, 4]);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });

  it('lets all of the small news be read before the headline leaves, however wide the face of the machine', () => {
    const leaves = SENTENCES[5]![0] - .1;
    for (const calm of [false, true]) for (const { intro } of [fr, en]) for (const letter of [12, 17, 22]) {
      env.calm = calm;
      const read = new Set<string>();
      for (const t of seconds(.1).filter(t => t > 1.3 && t < leaves)) for (const [name, text, x, , wide] of pictureAt(t, intro, letter)) {
        const news = name === 'fillText' && intro.ticker.find(line => line === text);
        // Its last letter is on the screen.
        if (news && (x as number) + (wide as number) <= TV.w) read.add(news);
      }
      expect([...read], `${calm ? 'still' : 'running'}, ${letter} a letter`).toEqual(intro.ticker);
    }
  });

  it('draws every one of its seconds, always the same picture for the same one', () => {
    // Spelt out: two gradients are never equal as objects, and what they are made of is in the list.
    for (const t of seconds(.1)) expect(JSON.stringify(pictureAt(t)) === JSON.stringify(pictureAt(t)), String(t)).toBe(true);
  });

  it('takes nothing from outside its pictures', () => {
    for (const t of seconds(.1)) for (const [name, img, ...at] of pictureAt(t)) {
      if (name !== 'drawImage' || at.length < 8) continue;
      const { key } = img as { key: Key | 'tube' };
      const { w, h } = key === 'tube' ? TV : manifest[key];
      const [x, y, wide, high] = at as number[];
      expect(x! >= 0 && y! >= 0 && wide! > 0 && high! > 0 && x! + wide! <= w + .01 && y! + high! <= h + .01, `${key} at ${t}: ${at.slice(0, 4)}`).toBe(true);
    }
  });

  it('keeps the old painting, its headlines and its channel when her pieces are missing', () => {
    for (const key of NEWS_ART) env.hidden.add(key);
    expect(new Set(artIn(pictureAt(6)))).toEqual(new Set(['plate_news']));
    expect(wordsAt(6)).toEqual(expect.arrayContaining([fr.intro.towns, fr.intro.channel, fr.intro.live]));
    env.hidden.add('plate_news');
    for (const t of seconds(.5)) expect(() => pictureAt(t)).not.toThrow();
  });
});

describe('the lobby of the hospital', () => {
  it('has somebody at the glass only once those who waited there are gone, and then nobody', () => {
    for (const calm of [false, true]) {
      const seen = seconds(1 / 60).map(t => ({ t, ...lobbyAt(t, calm) }));
      expect(seen.filter(s => s.people && s.figure)).toEqual([]);
      const figure = seen.filter(s => s.figure);
      expect(figure.length).toBeGreaterThan(30);
      // He comes as she says « patient zéro », and is gone before the picture leaves the hospital.
      expect(figure[0]!.t).toBeGreaterThan(VOICE.cues.zero - .1);
      expect(sentenceAt(figure.at(-1)!.t)).toBe(3);
      expect(seen.at(-1)).toMatchObject({ dark: 0, figure: null, people: false });
    }
  });

  it('comes nearer between two failures of the light', () => {
    const figures = seconds(1 / 60).map(t => lobbyAt(t, false)).filter(s => s.dark < 1).map(s => s.figure);
    expect(figures.filter((f, i) => f !== figures[i - 1])).toEqual([null, 'far', 'near', null]);
  });
});

describe('with reduced motion', () => {
  beforeEach(() => { env.calm = true; });

  it('loses no line of the picture and throws nothing across it', () => {
    for (const t of seconds(.1)) {
      expect(signalLost(t)).toBe(0);
      expect(artIn(pictureAt(t))).not.toContain('tube');
    }
  });

  it('holds the line of small news still while it is read', () => {
    const places = (t: number): unknown[] => pictureAt(t).filter(([name, text]) => name === 'fillText' && fr.intro.ticker.includes(text as string));
    expect(places(6.1)).toHaveLength(1);
    expect(places(6.1)).toEqual(places(8.3));
  });

  it('brings the lobby no sudden change of light', () => {
    let before = lobbyAt(-TITLE_SECONDS, true).dark;
    for (const t of seconds(1 / 60)) {
      const { dark } = lobbyAt(t, true);
      expect(Math.abs(dark - before)).toBeLessThan(.06);
      before = dark;
    }
  });
});

describe('around the bulletin', () => {
  it('has her wait without a word in the corner of the menu', () => {
    for (let t = 0; t < 60; t += .25) {
      const { ctx, log, depth } = canvas();
      drawStandingBy(ctx, t);
      expect(depth()).toBe(0);
      expect(log.filter(([name]) => name === 'fillText')).toEqual([]);
      expect(new Set(artIn(log))).toEqual(new Set(NEWS_ART));
    }
  });

  it('lights the room no more than it can take', () => {
    for (const t of seconds(.05)) {
      const { color, level } = newsLight(t);
      expect(level).toBeGreaterThan(0);
      expect(level).toBeLessThanOrEqual(1.2);
      for (const channel of color) expect(channel >= 0 && channel <= 255).toBe(true);
    }
  });
});
