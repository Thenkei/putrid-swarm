import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Piece, Pieces, Pivot } from '../src/render/cutout';
import { PAINTED, PEOPLE, PICTURES, Portrait, follows, type Act, type Acts, type PictureName } from '../src/render/portraits';
import LAYOUT from '../src/render/portraits.json';
import { MOUTHS, leanAt, mouthAt, nearestMouth } from '../src/render/talking';
import { GROUPS, RIVALS, SAID, WITNESSES } from '../src/scenes/meeting-gestures';
import { outside, recorder } from './canvas';

const env = vi.hoisted(() => ({ calm: false, missing: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', () => ({
  assetUrl: (key: string) => key,
  pictureFor: (url: string) => ({ url, naturalWidth: env.missing ? 0 : 700 }),
  warmPictures: async () => {},
}));

/** Every canvas of the page, and of the faces that are put together beside it. */
const surfaces: Surface[] = [];
class Surface {
  width = 0;
  height = 0;
  hidden = false;
  readonly style: Record<string, string> = {};
  readonly drawn = recorder({ canvas: this });
  constructor() { surfaces.push(this); }
  getContext() { return this.drawn.ctx; }
}
vi.stubGlobal('document', { createElement: () => new Surface() });
vi.stubGlobal('ResizeObserver', class {
  constructor(private readonly run: () => void) {}
  observe() { this.run(); }
  disconnect() {}
});
/** What the styles of the page say of the picture. */
const plain: Readonly<Record<string, string>> = { width: '305px', height: '360px', objectFit: 'fill' };
let styles = plain;
vi.stubGlobal('getComputedStyle', () => ({ ...styles, getPropertyValue: (name: string) => styles[name] ?? '' }));

const forget = (): void => { for (const { drawn } of surfaces) drawn.log.length = 0; };
beforeEach(() => {
  env.calm = env.missing = false;
  styles = plain;
  forget();
});

const names = Object.keys(PICTURES) as PictureName[];
const piecesOf = (picture: PictureName) => LAYOUT[picture] as unknown as Pieces;
const BUILDS = LAYOUT.people as unknown as Readonly<Record<string, { readonly says: Readonly<Record<string, readonly [number, number]>> }>>;

/** People over their picture, in a page, at so many frames a second. */
function met(picture: PictureName, acts: Acts) {
  const painting = { style: {} as Record<string, string>, offsetWidth: 305, offsetHeight: 360, offsetLeft: 0, offsetTop: 0, parentElement: null, after() {} };
  const portrait = new Portrait(() => 1), [canvas, shade] = surfaces.slice(-2) as [Surface, Surface];
  portrait.over(painting as unknown as HTMLImageElement, picture, acts);
  return {
    portrait, painting, canvas, shade,
    pass(seconds: number, fps = 60) { for (let i = 0; i < Math.round(seconds * fps); i++) portrait.update(1 / fps); },
  };
}

/** When a piece was drawn: what each call was given. */
const drawnOf = (picture: PictureName, [sx, sy]: Piece): (readonly unknown[])[] => surfaces.flatMap(({ drawn }) =>
  drawn.log.filter(([name, img, x, y]) => name === 'drawImage' && (img as { url?: string }).url === PICTURES[picture].sheet && x === sx && y === sy));

/** Where a piece was last put, from where it was painted. A face is put together again only when something in it changes. */
function moved(picture: PictureName, name: string): Pivot | undefined {
  const piece = piecesOf(picture)[name]!, last = drawnOf(picture, piece).at(-1);
  return last && [(last[6] as number) - piece[4], (last[7] as number) - piece[5]];
}

const numbers = (matrix: string): number[] => matrix.slice(7, -1).split(' ').map(Number);
/** Where a mark on a point of somebody has gone. */
function carried(matrix: string, [x, y]: Pivot): Pivot {
  const [a, b, c, d, e, f] = numbers(matrix) as [number, number, number, number, number, number];
  return [a * x + c * y + e, b * x + d * y + f];
}
const between = ([ax, ay]: Pivot, [bx, by]: Pivot): number => Math.hypot(ax - bx, ay - by);
/** How far it is from where it was painted. */
const carries = (matrix: string, at: Pivot): number => between(carried(matrix, at), at);

/** Every act of the cards, with who does it over which picture. */
const scenes: (readonly [name: string, picture: PictureName, acts: Acts])[] = [];
const isAct = (found: object): found is Act => 'beats' in found;
function gather(name: string, pictures: readonly PictureName[], found: object): void {
  if (isAct(found)) for (const picture of pictures) scenes.push([`${name} (${picture})`, picture, { [picture]: found }]);
  else for (const [key, inside] of Object.entries(found)) gather(`${name} ${key}`, pictures, inside);
}
function gatherGroup(name: string, picture: 'committee' | 'van', found: object): void {
  if (Object.keys(found).every(who => (PICTURES[picture].people as readonly string[]).includes(who))) scenes.push([name, picture, found as Acts]);
  else for (const [key, inside] of Object.entries(found)) gatherGroup(`${name} ${key}`, picture, inside);
}
gather('dealer', ['dealer'], RIVALS.dealer);
gather('camper', ['camper', 'guarded'], RIVALS.camper);
gather('behind the committee', ['dealer'], WITNESSES.committee);
gather('behind the van', ['camper', 'guarded'], WITNESSES.van);
for (const [line, act] of Object.entries(SAID)) gather(line, [line === 'vo_fifth_deal' ? 'dealer' : 'camper'], act);
gatherGroup('committee', 'committee', GROUPS.committee);
gatherGroup('van', 'van', GROUPS.van);

describe('what was cut for the portraits', () => {
  it('lies inside its sheets', async () => {
    for (const name of names) {
      const { width = 0, height = 0 } = await sharp(`src/assets/portrait-${name}.webp`).metadata();
      expect(outside(piecesOf(name), { w: width, h: height }), name).toEqual([]);
    }
  });

  it('has all that a face is put together from, for everybody', () => {
    const sides = ['left', 'right'], face = [
      'head', 'body', 'neck', ...sides.flatMap(side => [`white-${side}`, `iris-${side}`, `brow-${side}`, ...[1, 2, 3, 4].map(step => `lid-${side}-${step}`)]),
      ...['smile', 'stern'].flatMap(mood => [1, 2, 3].map(step => `mouth-${mood}-${step}`)),
    ];
    for (const name of names) for (const who of PICTURES[name].people) {
      expect(face.filter(part => !piecesOf(name)[`${who}-${part}`]), who).toEqual([]);
    }
  });

  it('has a mouth for every sound of those who are heard, one of them as it was painted', () => {
    for (const who of ['dealer', 'camper'] as const) {
      const { says } = BUILDS[who]!;
      expect(Object.keys(says).filter(mouth => !piecesOf(who)[`${who}-says-${mouth}`]), who).toHaveLength(1);
      // Shut, half open, wide open and round are told apart.
      expect(new Set(['a', 'h', 'k', 'q'].map(letter => nearestMouth(letter, says))).size, who).toBe(4);
      expect(Object.keys(MOUTHS).filter(letter => !says[nearestMouth(letter, says)])).toEqual([]);
    }
  });
});

describe('what the cards have them do', () => {
  it('is known to whoever does it, and in its order', () => {
    for (const [name, , acts] of scenes) for (const [who, { beats, glances = [], holds = 'painted' }] of Object.entries(acts)) {
      const { looks } = PEOPLE[who]!, named = [...beats.flatMap(([, { look }]) => look ?? []), ...glances, holds];
      expect(named.filter(look => !looks[look]), `${name}: ${who}`).toEqual([]);
      expect(beats.map(([at]) => at), name).toEqual(beats.map(([at]) => at).sort((a, b) => a - b));
    }
  });

  it('never uncovers what the painter left out behind somebody else', () => {
    // Who stands behind whom was painted only as far as they are seen: to the side their neighbour is not.
    const room: Readonly<Record<string, readonly [left: number, right: number]>> = { rake: [-3, 99], apron: [-99, 0], chair: [-3, 3], crowbar: [-99, 0], driver: [-9, 4] };
    for (const [name, , acts] of scenes) for (const [who, { beats }] of Object.entries(acts)) for (const [, { body }] of beats) {
      const [left, right] = room[who] ?? [-99, 99], { goX = 0 } = body ?? {};
      expect(goX >= left && goX <= right, `${name}: ${who} goes ${goX}`).toBe(true);
    }
  });

  it('is drawn from the first second to the last, and leaves the canvas as it found it', () => {
    for (const [name, picture, acts] of scenes) {
      const { pass, canvas } = met(picture, acts);
      expect(() => pass(7, 12), name).not.toThrow();
      expect(canvas.drawn.log.some(([call]) => call === 'drawImage'), name).toBe(true);
      expect(surfaces.map(({ drawn }) => drawn.depth()).filter(Boolean), name).toEqual([]);
      forget();
    }
  });
});

describe('a portrait', () => {
  const nervous = { camper: RIVALS.camper.cue.nervous }, firm = { camper: RIVALS.camper.cue.firm };
  const brow: Pivot = [150, 90];

  it('is the painting when nothing moves', () => {
    for (const name of names) for (const who of PICTURES[name].people) for (const on of ['head', 'body'] as const) {
      follows(who, on, brow, PAINTED).forEach((n, i) => expect(n, `${who} ${on}`).toBeCloseTo([1, 0, 0, 1, 0, 0][i]!, 9));
    }
  });

  it('is the same at the same second, however many frames it took', () => {
    for (const [picture, acts] of [['dealer', { dealer: RIVALS.dealer.stance.rush }], ['committee', GROUPS.committee.stance.falter]] as const) {
      const often = met(picture, acts), seldom = met(picture, acts), who = PICTURES[picture].people.at(-1)!;
      often.pass(2.4, 60);
      seldom.pass(2.4, 10);
      const [a, b] = [often, seldom].map(({ portrait }) => numbers(portrait.follows(who, 'head', brow)));
      a!.forEach((n, i) => expect(n).toBeCloseTo(b![i]!, 3));
    }
  });

  it('goes on with what it was doing when the same is asked again, and does it anew when it is told anew', () => {
    const rush = RIVALS.dealer.stance.rush, { portrait, painting, pass } = met('dealer', { dealer: rush });
    const near = (): number => numbers(portrait.follows('dealer', 'body', brow))[3]!;
    pass(2);
    expect(near()).toBeGreaterThan(1.1);
    // She starts back before she comes at you: told again, she does it again, from where she stands.
    portrait.over(painting as unknown as HTMLImageElement, 'dealer', { dealer: rush });
    pass(.01, 100);
    expect(near()).toBeGreaterThan(1.1);
    pass(.5);
    expect(near()).toBeLessThan(1.05);
    pass(1);
    expect(near()).toBeGreaterThan(1.1);
  });

  it('goes on with a greeting while the same card is built again around it', () => {
    const acts = { dealer: RIVALS.dealer.greeting.first }, once = met('dealer', acts), again = met('dealer', acts);
    for (const { pass } of [once, again]) pass(1);
    again.portrait.over(again.painting as unknown as HTMLImageElement, 'dealer', acts);
    for (const { pass } of [once, again]) pass(.5);
    expect(again.portrait.follows('dealer', 'head', brow)).toBe(once.portrait.follows('dealer', 'head', brow));
  });

  it('has a nervous Camper look at the door and back every three seconds, and a firm one never', () => {
    const atTheDoor = (acts: Acts): number[] => {
      const { pass } = met('camper', acts), times: number[] = [];
      let eyes: Pivot = [0, 0], was = false;
      for (let t = 0; t < 33; t += .1) {
        forget();
        pass(.1, 10);
        eyes = moved('camper', 'camper-iris-left') ?? eyes;
        const is = eyes[0] < 1 && Math.abs(eyes[1]) < 1;
        // His first look is the one his card tells of.
        if (is && !was && t > 3) times.push(t);
        was = is;
      }
      return times;
    };
    const times = atTheDoor(nervous), between = times.slice(1).map((t, i) => t - times[i]!);
    expect(between.length).toBeGreaterThan(8);
    expect(between.filter(seconds => Math.abs(seconds - 3) > .35)).toEqual([]);
    expect(atTheDoor(firm)).toEqual([]);
  });

  it('is as it was painted within a fifth of a second when a reply comes under the pointer, and goes on after it', () => {
    const { portrait, pass } = met('dealer', { dealer: RIVALS.dealer.greeting.threat });
    pass(2);
    expect(carries(portrait.follows('dealer', 'head', brow), brow)).toBeGreaterThan(4);
    portrait.holdStill(true);
    pass(.2);
    expect(carries(portrait.follows('dealer', 'head', brow), brow)).toBeLessThan(1.5);
    expect(moved('dealer', 'dealer-iris-left')).toEqual([0, 0]);
    pass(4);
    expect(carries(portrait.follows('dealer', 'head', brow), brow)).toBeLessThan(1.5);
    portrait.holdStill(false);
    pass(.3);
    expect(carries(portrait.follows('dealer', 'head', brow), brow)).toBeGreaterThan(3);
  });

  it('keeps under the pointer what the player has to read: the stance of a fight, and the eyes of a Camper who stands firm', () => {
    const fight = met('dealer', { dealer: RIVALS.dealer.stance.rush });
    fight.pass(1.5);
    fight.portrait.holdStill(true);
    fight.pass(.3);
    expect(numbers(fight.portrait.follows('dealer', 'body', brow))[3]).toBeGreaterThan(1.1);
    const talk = met('camper', firm);
    talk.pass(2);
    talk.portrait.holdStill(true);
    talk.pass(.3);
    expect(moved('camper', 'camper-iris-left')![0]).toBeCloseTo(PEOPLE.camper!.looks.you!.gazeX!, 1);
  });

  it('opens the mouth with the voice, and shuts it with its last word', () => {
    const line = 'vo_fifth_woods', { portrait, pass } = met('camper', { camper: SAID[line]! });
    const spoken = new Set<string>(), mouths = Object.entries(piecesOf('camper')).filter(([name]) => name.startsWith('camper-says-'));
    const mouthIn = (): string | undefined => mouths.find(([, piece]) => drawnOf('camper', piece).length)?.[0];
    for (let t = 0; t < 5.2; t += .04) {
      forget();
      portrait.says(mouthAt(line, t), leanAt(line, t));
      pass(.04, 25);
      const mouth = mouthIn();
      if (mouth) spoken.add(mouth);
    }
    expect(spoken.size).toBeGreaterThan(4);
    forget();
    portrait.says('', 0);
    pass(2);
    expect(mouthIn()).toBeUndefined();
  });

  it('casts the shadow its page asks for, from a small copy of itself, and none when nobody asks', () => {
    const without = met('dealer', {});
    without.pass(.1);
    expect([without.canvas.hidden, without.shade.hidden, without.shade.drawn.log.length]).toEqual([false, true, 0]);
    styles = { ...plain, '--shadow': ' 3px 5px 10px #130a03cd' };
    const { pass, canvas, shade } = met('dealer', { dealer: { beats: [[0, { shake: 9 }]] } });
    pass(1 / 60);
    expect(shade.hidden).toBe(false);
    expect(shade.width * shade.height).toBeLessThan(canvas.width * canvas.height / 15);
    const { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY } = shade.drawn.target;
    expect([shadowColor, shadowBlur, (shadowOffsetX as number) - shade.width, shadowOffsetY]).toEqual(['#130a03cd', 5, .75, 1.25]);
    // What casts it lies wholly beside it.
    const casts = (): number[] => shade.drawn.log.filter(([call]) => call === 'drawImage').map(([, , x, , w]) => (x as number) + (w as number));
    expect(casts()).toEqual([0]);
    pass(.5);
    const before = casts().length;
    pass(1);
    // Her head never stops shaking: for what has no edge, half of its pictures are enough.
    expect(casts().length - before).toBeGreaterThan(10);
    expect(casts().length - before).toBeLessThan(16);
    expect(casts().filter(Boolean)).toEqual([]);
  });

  it('is drawn again only when anything of it has moved by what can be seen', () => {
    for (const [picture, acts] of [['dealer', {}], ['committee', GROUPS.committee.greeting], ['van', GROUPS.van.stance.rush]] as const) {
      const { portrait, pass } = met(picture, acts), { people } = PICTURES[picture];
      const places = (): Pivot[] => people.flatMap(who => [carried(portrait.follows(who, 'head', [150, 40]), [150, 40]), carried(portrait.follows(who, 'body', [60, 250]), [60, 250])]);
      pass(9);
      let drawn = 0, seen = places(), far = 0;
      for (let frame = 0; frame < 600; frame++) {
        if (portrait.update(1 / 60)) {
          drawn++;
          seen = places();
        }
        far = Math.max(far, ...places().map((at, i) => between(at, seen[i]!)));
      }
      expect(drawn, picture).toBeLessThan(300);
      expect(far, picture).toBeLessThan(.25);
    }
  });

  it('is drawn thirty times a second for a glance, and at every frame for a leap', () => {
    const drawn = (picture: PictureName, acts: Acts, from: number, frames: number): number => {
      const { portrait, pass } = met(picture, acts);
      pass(from);
      return Array.from({ length: frames }, () => portrait.update(1 / 60)).filter(Boolean).length;
    };
    // Every other frame, and the one where his lids pass from a drawing to the next.
    expect(drawn('camper', nervous, .35, 20)).toBeGreaterThan(8);
    expect(drawn('camper', nervous, .35, 20)).toBeLessThan(13);
    expect(drawn('dealer', { dealer: RIVALS.dealer.stance.rush }, .65, 10)).toBe(10);
  });

  it('is drawn again at once when its page has changed around it', () => {
    const { portrait, painting, pass } = met('dealer', {});
    pass(1);
    while (portrait.update(1e-6));
    portrait.over(painting as unknown as HTMLImageElement, 'dealer', {});
    expect(portrait.update(1e-6)).toBe(true);
    expect(portrait.update(1e-6)).toBe(false);
    portrait.says('a', 0);
    expect(portrait.update(1e-6)).toBe(true);
  });

  it('goes out at the foot where its page has the painting go out, and is whole when nobody asks', () => {
    const calls = ({ drawn }: Surface, name: string) => drawn.log.filter(([call]) => call === name).map(([, ...at]) => at as number[]);
    const whole = met('dealer', {});
    whole.pass(.1);
    expect([...calls(whole.canvas, 'fillRect'), ...calls(whole.canvas, 'createLinearGradient')]).toEqual([]);
    styles = { ...plain, '--fades': '84%', '--gone': '99%' };
    const { pass, canvas } = met('dealer', {}), [w, h] = PICTURES.dealer.size;
    pass(1 / 60);
    expect(calls(canvas, 'createLinearGradient')).toEqual([[0, h * .84, 0, h * .99]]);
    // As wide as they can go, and down to the edge of the canvas: nothing is left between what goes out and what is gone.
    const [[left, top, wide, high]] = calls(canvas, 'fillRect') as [number[]], [, gone, , below] = calls(canvas, 'clearRect').at(-1)!;
    expect([left, top, wide]).toEqual([-w, h * .84, w * 3]);
    expect(top! + high!).toBeGreaterThan(gone!);
    expect(gone).toBe(h * .99);
    expect(gone! + below!).toBeGreaterThan(h * 1.2);
    expect(canvas.drawn.target.globalCompositeOperation).toBe('source-over');
  });

  it('leaves the painting in its place when less motion is asked for, or when its sheet cannot be had', () => {
    for (const reason of ['calm', 'missing'] as const) {
      const { portrait, painting, canvas, pass } = met('dealer', { dealer: RIVALS.dealer.greeting.first });
      pass(1);
      expect([canvas.hidden, painting.style.visibility]).toEqual([false, 'hidden']);
      env[reason] = true;
      canvas.drawn.log.length = 0;
      pass(1);
      expect([canvas.hidden, painting.style.visibility], reason).toEqual([true, '']);
      expect(canvas.drawn.log, reason).toEqual([]);
      expect(portrait.follows('dealer', 'head', brow)).toBe('');
      env[reason] = false;
    }
  });

  it('gives its picture back to the card that leaves', () => {
    const { portrait, painting, pass } = met('dealer', { dealer: RIVALS.dealer.greeting.first });
    pass(1);
    const next = { ...painting, style: {} as Record<string, string> };
    portrait.over(next as unknown as HTMLImageElement, 'dealer', { dealer: RIVALS.dealer.refused });
    expect([painting.style.visibility, next.style.visibility]).toEqual(['', 'hidden']);
  });

  it('lies over a picture that keeps its shape in a wider box, not over the box', () => {
    styles = { ...plain, width: '610px', objectFit: 'contain' };
    const { canvas } = met('dealer', {});
    const { width, left } = canvas.style as { width: string; left: string };
    expect(parseFloat(left) + parseFloat(width) / 2).toBeCloseTo(305, 6);
    expect(parseFloat(width) / parseFloat(canvas.style.height!)).toBeCloseTo(305 / 360, 6);
  });
});
