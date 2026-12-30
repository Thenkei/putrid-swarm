import { chooseCrossing, crossingBudget, farmTrackFindsWorkshopOpen, HERD_DAWN_HOURS, HERD_WAIT_HOURS, herdHour, roadLineDue, withRoadLineSaid, type CrossingRoute } from '../core/crossing';
import { clockLabel, daylightMinutes } from '../core/game';
import { confirmConvoy } from './day-choices';
import { turnBack } from '../core/outbound';
import { DAY_HOURS } from '../core/data/locations';
import { smoothstep } from '../core/math';
import type { LocationId } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite, type Sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el, putAway } from '../engine/dom';
import { S, fmt, durationLabel, line } from '../engine/i18n';
import { dropCurtain, hush, raiseCurtain, say } from '../engine/voice';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { lightPool } from '../render/epic-night-light';
import deerGait from '../render/mob-cycles/deer.json';
import { drawPlate } from './common';
import { goLocation, goMap } from './flow';
import { arrowMark, type Arrow } from './lived-scene';
import './crossing.css';

const FRAME = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
const CHOICES_AT = 3.75;
// `phase` is where each deer is in its stride as it enters, so the three do not land together.
interface Deer { readonly start: number; readonly seconds: number; readonly height: number; readonly farSide: number; readonly phase: number }
const HERD = [
  { start: 1.5, seconds: 2.17, height: 148, farSide: 0, phase: .5 },
  { start: 2.62, seconds: 2.84, height: 105, farSide: 31, phase: .2 },
  { start: 3.35, seconds: 3.1, height: 88, farSide: 48, phase: .75 },
] as const satisfies readonly Deer[];
// The others, behind the hedge while the roads are told: they come out for whoever waits, `start` seconds into the wait.
// From the far side of the road to the near one, the order they are drawn in.
const OTHERS = [
  { start: 1, seconds: 2.9, height: 90, farSide: 47, phase: .35 },
  { start: .5, seconds: 2.7, height: 107, farSide: 31, phase: .8 },
  { start: 1.55, seconds: 2.5, height: 122, farSide: 17, phase: .15 },
  { start: .15, seconds: 2.25, height: 143, farSide: 3, phase: .6 },
  { start: 2.2, seconds: 2.17, height: 148, farSide: 0, phase: .5 },
] as const satisfies readonly Deer[];
/** Behind the third deer, which the first of the others would run through. */
const OTHERS_FOLLOW = HERD[2].start + .7;
/** The wait ends as the last of them reaches the far side: it fades there while the picture does. */
const WAIT_SECONDS = Math.max(...OTHERS.map(deer => deer.start + deer.seconds)) - .12;
/** Reduced motion: the herd stands on the road, is gone from it, and the way is clear (seconds). */
const STILL_WAIT = { stands: .9, gone: 1.5, over: 2 } as const;
/** The words at the wheel fade out with the story, and come back under the picture (seconds). */
const WORDS_MOVE = .26;
/** The press that chose to wait may be a double one: it does not cut the wait as well (seconds). */
const PRESS_SETTLES = .4;
const ROAD_X = 45;
const ROAD_RUN = 1210;
// Thuds heard before the herd breaks cover: on the left at dawn, going home to the woods on the right; on the right at dusk.
const APPROACH = [.65, 1.32];

/** The deer's painted gallop at the size it was painted, laid out by tools/crossing-herd.mjs: 16 cels
 * in cycle order, 4 to a row, each registered on its centre line and standing `groundInset` above its
 * bottom edge, the standing figure `inkHeight` tall. */
const GALLOP = { key: 'crossing_deer_gallop', frames: 16, columns: 4, cellW: 304, cellH: 236, groundInset: 8, inkHeight: 220 } as const;
// The stride and the leap are the ones the deer runs with on the night grid (`stride` in its profile,
// the `deer` lift in src/render/infected.ts), the stride rounded so each deer crosses in whole bounds:
// a smaller, farther deer takes shorter strides at a quicker beat.
const GALLOP_STRIDE = deerGait.stride;
const GALLOP_LIFT = .13;
const GALLOP_TAKEOFF = .36;
/** How far the body moves from each cel to the next, in pixels of the cel. On the ground, as far as the
 * hoof it stands on moves back across the cel (tools/crossing-herd.mjs measures it), so the hoof stays
 * where it came down: from the last cel, whose forefeet are within two pixels of the road and do not
 * move into the first, to the push-off on the eighth. `null` where one foot lifts as another lands and
 * no hoof is shared: the mean pace of the stance. `'leap'` in the air, where the body covers the rest
 * of the stride evenly. The tool sweeps the planted legs back under the body by as much as 90 % of an
 * even pace needs, so the stag gallops within about a tenth of its mean speed. */
const PACE: readonly (number | null | 'leap')[] = [20, 20, 20, 20, 20, 20, 20, ...Array<'leap'>(8).fill('leap'), 20];
/** Where a hoof comes down in the stride (tools/crossing-herd.mjs prints the contacts of every cel).
 * The forefeet land out of the leap on the first cel, the only one the lift is back to zero on, about
 * 75 pixels ahead of the centre line; the hind feet plant under the belly on the fifth, 17 behind it.
 * The landing is the beat heard and seen in the coffee. */
const STRIKES = [
  { phase: 0, x: 75 / GALLOP.inkHeight, dust: 1 },
  { phase: 4 / GALLOP.frames, x: -17 / GALLOP.inkHeight, dust: .6 },
] as const;
const DUST_SECONDS = .34;

// The flipbook the herd ran on before its gallop was painted, kept for a build without the atlas.
const GAIT = ['_p', '_a', '_b', ''] as const;
const GAIT_SPEED = 7;
const PLANTED_FRAME = 1;
/** A hoof coming down: heard as a thud, seen in the coffee. */
interface Beat { readonly at: number; readonly volume: number; readonly rate: number }
/** The lead stag is alone on the road, and nearer at every bound. */
const nearing = (times: readonly number[]): readonly Beat[] =>
  times.map((at, index) => ({ at, volume: Math.min(.54, .21 + index * .11), rate: .64 }));
const FLIPBOOK_FOOTFALLS = nearing([...APPROACH, ...[0, 1, 2].map(step => HERD[0].start + (step * GAIT.length + PLANTED_FRAME) / GAIT_SPEED)]);

/** The road at `along`, the share of its width from the left edge: it climbs a little towards the woods. */
const roadY = (deer: Deer, along: number): number => 492 - along * 32 - deer.farSide;
const strides = (deer: Deer): number => Math.max(1, Math.round(ROAD_RUN / (GALLOP_STRIDE * deer.height)));
/** Strides run since the deer came out, plus where it entered in its stride: the time of the gallop.
 * The beat is even, so a crossing still takes `seconds`. */
const gallopCycles = (deer: Deer, advance: number): number => advance * strides(deer) + deer.phase;

/** Per deer, where the body is at the start of each cel, as a share of its stride (17 entries, 0 to 1). */
const paces = new WeakMap<Deer, readonly number[]>();
function pace(deer: Deer): readonly number[] {
  const known = paces.get(deer);
  if (known) return known;
  const stride = ROAD_RUN / strides(deer) * GALLOP.inkHeight / deer.height;
  const measured = PACE.filter((step): step is number => typeof step === 'number');
  const mean = measured.reduce((sum, step) => sum + step, 0) / measured.length;
  const ground = PACE.filter(step => step !== 'leap').length;
  const leap = (stride - measured.reduce((sum, step) => sum + step, 0) - (ground - measured.length) * mean) / (GALLOP.frames - ground);
  const starts = [0];
  for (const [cel, step] of PACE.entries()) starts.push(starts[cel]! + (step === 'leap' ? leap : step ?? mean) / stride);
  paces.set(deer, starts);
  return starts;
}

/** How many strides of road the body has covered at a given time of the gallop. Over a planted cel the
 * body holds still and steps on with the next cel, the hoof under it staying put; in the leap it
 * glides. Whole strides take whole strides of road, so the crossing still ends where it did. */
function gallopDistance(deer: Deer, cycles: number): number {
  const starts = pace(deer);
  const stride = Math.floor(cycles);
  const within = (cycles - stride) * GALLOP.frames;
  const cel = Math.min(GALLOP.frames - 1, Math.floor(within));
  const glide = PACE[cel] === 'leap' ? within - cel : 0;
  return stride + starts[cel]! + glide * (starts[cel + 1]! - starts[cel]!);
}

/** Pixels from where the deer came out to where its body is at a given time of the gallop. */
const gallopRun = (deer: Deer, cycles: number): number =>
  (gallopDistance(deer, cycles) - gallopDistance(deer, deer.phase)) * ROAD_RUN / strides(deer);

/** Every landing of a deer while it is in full view. */
function landings(deer: Deer): number[] {
  const times: number[] = [];
  for (let stride = Math.ceil(deer.phase); ; stride++) {
    const advance = (stride + STRIKES[0].phase - deer.phase) / strides(deer);
    if (advance >= .95) return times;
    if (advance > .05) times.push(deer.start + advance * deer.seconds);
  }
}
/** The lead stag's, then nothing until it is gone. */
const GALLOP_FOOTFALLS = nearing([...APPROACH, ...landings(HERD[0])]);
/** The others run together: the near side of the road is a low rumble, each deer at the pitch of its weight and no two
 * of its bounds quite alike. Those of the far side are not heard. */
const rumble = (deer: Deer): Beat[] => landings(deer).map((at, bound) => {
  const weight = deer.height / HERD[0].height;
  return { at, volume: .27 * weight ** 2, rate: .64 / Math.sqrt(weight) * (1 + (bound % 3 - 1) * .04) };
});
const HEARD_ACROSS = 20;

function gallopAtlas(): Sprite | undefined {
  const art = sprite(GALLOP.key);
  const rows = Math.ceil(GALLOP.frames / GALLOP.columns);
  // A sheet of another layout would cut the deer across its cels: better the flipbook.
  return art && art.w === GALLOP.columns * GALLOP.cellW && art.h === rows * GALLOP.cellH ? art : undefined;
}

/**
 * Which way each road goes from behind the wheel, and where on the painting (in pixels of the stage) a chevron of
 * light shows it: the road ahead once the herd is across, the farm track between its two pillars on the left.
 */
const WAYS: Readonly<Record<CrossingRoute, { readonly key: Arrow; readonly x: number; readonly y: number }>> = {
  wait: { key: 'up', x: 700, y: 384 },
  garage: { key: 'left', x: 236, y: 342 },
};
const WAY_KEYS: Readonly<Record<string, CrossingRoute>> = { ArrowUp: 'wait', ArrowLeft: 'garage' };

/**
 * The herd across the road, seen from behind the wheel. It is lived as the scenes of the house are (lived-scene.ts):
 * the painting is the screen, the story is told at its foot, and each road is taken with the arrow that points down
 * it, shown on the painting by a chevron of light. Nothing is written on the picture.
 */
export class CrossingScene implements Scene {
  private readonly card = el('section', { class: 'crossing-card' });
  /** The way back, at the top left as in every lived scene. */
  private readonly leave = el('button', { class: 'lived-leave crossing-back', onClick: () => this.back() });
  private readonly chevrons = el('div', { class: 'crossing-chevrons' });
  private readonly still = calmMotion();
  private time = 0;
  private footfall = 0;
  private herd: readonly Deer[] = HERD;
  private beats: readonly Beat[] | undefined;
  private leaving = false;
  /** Set once he has chosen to wait, the trip already written: he watches them go by. `hour` is the one he stopped at. */
  private wait: { readonly since: number; readonly until: number; readonly hour: number; readonly goOn: () => void } | undefined;
  /** Which end of the day this is: at dawn the herd goes home to the woods, at dusk it comes out of them, the other way. */
  private readonly end: 'dawn' | 'dusk';

  constructor(private readonly app: App, private readonly planned: LocationId, private readonly yardMinutes?: number) {
    this.end = herdHour(app.state?.hoursLeft ?? DAY_HOURS) ?? 'dawn';
  }

  enter(): void {
    hush();
    audio.setAmbience('day');
    audio.setMusic('none');
    const { crossing: s, location, neighbor } = S();
    const leaving = this.app.state;
    if (leaving && roadLineDue(leaving)) void audio.prepareSample('vo_herd_road');
    const estimate = (route: CrossingRoute): HTMLElement | null => {
      const state = this.app.state;
      const plan = state && crossingBudget(state, this.planned, route, this.yardMinutes);
      if (!plan) return null;
      const count = plan.searches > 0 ? fmt(s.searches, { n: plan.searches }) : s.noSearches;
      const target = this.yardMinutes;
      if (target !== undefined && plan.late) {
        const delay = durationLabel((target - daylightMinutes(plan.earliest)) / 60);
        return el('small', { class: 'crossing-searches crossing-late',
          text: line('Objectif ', 'Target ') + clockLabel(target / 60) + line(' · au plus tôt ', ' · earliest ')
            + clockLabel(plan.earliest) + ' (+' + delay + ')' });
      }
      const text = target === undefined ? count
        : line('Retour ', 'Home by ') + clockLabel(target / 60) + ' · ' + (plan.searches ? count : line('sans fouiller', 'no time to search'));
      return el('small', { class: 'crossing-searches', text });
    };
    // Each road is a line of the story with its arrow before it: the arrow of the keyboard takes it, and so does a
    // press on the line or on its chevron on the painting.
    const road = (route: CrossingRoute, name: string, notes: readonly (HTMLElement | null)[]): HTMLButtonElement => {
      const keys = el('span', { class: 'lived-keys' });
      keys.setAttribute('aria-hidden', 'true');
      keys.append(arrowMark(WAYS[route].key));
      const button = el('button', { class: 'crossing-route', data: { route }, onClick: () => this.choose(route) }, [keys, el('span', { class: 'crossing-way' }, [name, ...notes])]);
      button.setAttribute('aria-keyshortcuts', route === 'wait' ? 'ArrowUp' : 'ArrowLeft');
      const chevron = el('button', { class: 'lived-chevron', data: { key: WAYS[route].key }, onClick: () => this.choose(route) });
      chevron.tabIndex = -1;
      chevron.style.left = WAYS[route].x + 'px';
      chevron.style.top = WAYS[route].y + 'px';
      chevron.append(arrowMark(WAYS[route].key, true));
      this.chevrons.append(chevron);
      return button;
    };
    // The map's names begin a line there; inside this sentence the article takes its small letter.
    const name = location[this.planned].name, place = name.charAt(0).toLowerCase() + name.slice(1);
    const wait = road('wait', s.wait, [
      el('small', { text: fmt(s.waitNote, { place, duration: durationLabel(HERD_WAIT_HOURS) }) }), estimate('wait'),
    ]);
    const bypass = road('garage', s.detour, [
      el('small', { text: s.detourNote }),
      // What the farm track comes out on, when it is good news: the map's own note on the garage.
      leaving && farmTrackFindsWorkshopOpen(leaving) ? el('small', { class: 'crossing-workshop', text: neighbor.mechanic.onRoad }) : null,
      estimate('garage'),
    ]);
    this.card.append(
      el('h1', { text: s.title }),
      el('p', { text: this.end === 'dusk' ? s.herdDusk : s.herdDawn }),
      el('div', { class: 'crossing-routes' }, [wait, bypass]),
    );
    this.leave.textContent = s.back;
    // Its name is its words: the arrow drawn before them is not read out.
    this.leave.setAttribute('aria-label', s.back);
    this.chevrons.setAttribute('aria-hidden', 'true');
    this.card.hidden = this.leave.hidden = this.chevrons.hidden = true;
    this.app.ui.append(this.leave, this.chevrons, this.card);
    if (this.still) this.reveal();
  }

  update(dt: number): void {
    this.time += dt;
    const beat = this.footfalls()[this.footfall];
    if (beat && this.time >= beat.at) {
      audio.play('thud', beat.volume, beat.rate);
      this.footfall++;
    }
    // They run on until the picture is gone.
    if (this.leaving) return;
    if (!this.wait) {
      if (this.time >= CHOICES_AT && this.card.hidden) this.reveal();
      return;
    }
    if (this.time >= this.wait.since + WORDS_MOVE) raiseCurtain();
    if (this.time >= this.wait.until) this.goOn();
  }

  /** The thuds and the ripples follow whichever of the two cycles is drawn. */
  private footfalls(): readonly Beat[] {
    return this.beats ?? (gallopAtlas() ? GALLOP_FOOTFALLS : FLIPBOOK_FOOTFALLS);
  }

  private reveal(): void {
    this.card.hidden = this.leave.hidden = this.chevrons.hidden = false;
    // What Hugo says at the wheel stands above the story, however tall the screen makes it (styles.css).
    this.card.closest<HTMLElement>('#stage')?.style.setProperty('--crossing-foot', this.card.offsetHeight + 'px');
    // Hugo reassures himself, once a run and only while no jumper has come over his fence yet (core/crossing.ts).
    if (!this.app.state || !roadLineDue(this.app.state)) return;
    void audio.prepareSample('vo_herd_road').then(() => {
      const state = this.app.state;
      if (this.leaving || !state || !roadLineDue(state)) return;
      if (say('vo_herd_road', { interrupt: true }) <= 0) return;
      this.app.state = withRoadLineSaid(state);
      this.app.save();
    });
  }

  private choose(route: CrossingRoute, confirmed = false): void {
    if (this.leaving || this.wait) return;
    const state = this.app.state;
    if (state && !confirmed) {
      const returnTime = crossingBudget(state, this.planned, route, this.yardMinutes)?.earliest;
      if (returnTime !== undefined && !confirmConvoy(state, returnTime, () => this.choose(route, true))) return;
    }
    const trip = state && chooseCrossing(state, this.planned, route, this.yardMinutes);
    if (!trip) {
      this.back();
      return;
    }
    const hour = this.hour();
    this.app.state = trip.state;
    this.app.save();
    const goOn = (): void => goLocation(this.app, trip.id, trip.meeting);
    // Waiting is watching: the others go by first. The farm track leaves them to it.
    if (route === 'wait') return this.watch(hour, goOn);
    this.leaving = true;
    goOn();
  }

  /** The story, its roads and the way back leave the whole picture to the herd, and what Hugo is saying goes under it. */
  private watch(hour: number, goOn: () => void): void {
    dropCurtain();
    for (const told of [this.card, this.leave, this.chevrons]) putAway(told);
    this.app.ui.append(el('div', { class: 'crossing-watch' }));
    // Chosen before the first stag broke cover: it does now, on a road where nothing was seen to jump.
    this.time = Math.max(this.time, HERD[0].start - .3);
    while ((this.footfalls()[this.footfall]?.at ?? Infinity) < this.time) this.footfall++;
    const since = this.time;
    if (this.still) {
      this.wait = { since, until: since + STILL_WAIT.over, hour, goOn };
      return;
    }
    const from = Math.max(since, OTHERS_FOLLOW);
    const others = OTHERS.map(deer => ({ ...deer, start: from + deer.start }));
    this.herd = [...HERD, ...others];
    this.beats = [...this.footfalls(), ...others.filter(deer => deer.farSide < HEARD_ACROSS).flatMap(rumble).sort((a, b) => a.at - b.at)];
    this.wait = { since, until: from + WAIT_SECONDS, hour, goOn };
  }

  private goOn(): void {
    if (!this.wait) return;
    this.leaving = true;
    this.wait.goOn();
  }

  /** A press, or Space: enough of them seen. */
  private hurry(): void {
    if (!this.wait || this.leaving || this.time < this.wait.since + PRESS_SETTLES) return;
    hush();
    this.goOn();
  }

  exit(): void { this.leaving = true; }

  /** The hour the picture is lit at. The half hour is written at the choice, and goes by with the herd. */
  private hour(): number {
    if (!this.wait) return DAY_HOURS - (this.app.state?.hoursLeft ?? DAY_HOURS);
    const { since, until, hour } = this.wait;
    return hour + HERD_WAIT_HOURS * smoothstep(since, until, this.time);
  }

  private back(): void {
    if (this.leaving || this.wait) return;
    this.leaving = true;
    if (!this.app.state) return goMap(this.app);
    const { state, draft } = turnBack(this.app.state);
    this.app.state = state;
    this.app.save();
    goMap(this.app, draft);
  }

  onPointerDown(): void { this.hurry(); }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (this.wait) {
      if (['Space', 'Enter', 'Escape'].includes(code)) {
        event.preventDefault();
        this.hurry();
      }
      return;
    }
    if (code === 'Escape') this.back();
    if (code === 'Space' && this.card.hidden) {
      event.preventDefault();
      this.reveal();
    }
    // An arrow takes the road it points down, once the roads have been told.
    const route = WAY_KEYS[code];
    if (route && !this.card.hidden && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      this.choose(route);
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    drawPlate(ctx, 'plate_crossing');
    this.drawHerd(ctx);
    if (!this.still) this.drawCoffee(ctx);
    const hour = this.hour();
    // The herd crosses at either end of the day. Early on, the sun is as low as it will be late.
    const dawn = 0.8 * Math.max(0, 1 - hour / HERD_DAWN_HOURS);
    applyDayGrade(ctx, FRAME, Math.max(hour / DAY_HOURS, dawn));
  }

  private drawHerd(ctx: CanvasRenderingContext2D): void {
    // Reduced motion keeps the herd as one still picture, the standing painting.
    const gallop = this.still ? undefined : gallopAtlas();
    const standing = sprite('en_deer_front_a') ?? sprite('en_deer_front');
    ctx.save();
    // Both pillars and the lip of the bonnet sit in front of the road.
    ctx.beginPath();
    ctx.moveTo(6, 12); ctx.lineTo(1277, 12); ctx.lineTo(1277, 418);
    ctx.quadraticCurveTo(1260, 486, 1237, 536);
    ctx.quadraticCurveTo(1010, 498, 682, 507);
    ctx.quadraticCurveTo(258, 505, 117, 550);
    ctx.quadraticCurveTo(61, 514, 6, 12);
    ctx.closePath();
    ctx.clip();
    const there = this.still && this.wait ? 1 - smoothstep(STILL_WAIT.stands, STILL_WAIT.gone, this.time - this.wait.since) : 1;
    for (const [index, deer] of this.herd.entries()) {
      const age = this.time - deer.start;
      const advance = this.still ? 0.21 + (2 - index) * 0.21 : age / deer.seconds;
      if (advance <= 0 || advance >= 1) continue;
      if (gallop) {
        this.drawGallop(ctx, gallop, deer, age, advance);
        continue;
      }
      const pose = this.still ? '' : GAIT[Math.floor(age * GAIT_SPEED) % GAIT.length];
      const art = sprite(`en_deer_front${pose}`) ?? sprite('en_deer_front');
      if (!art) continue;
      const along = this.end === 'dusk' ? 1 - advance : advance;
      const x = 45 + along * 1210;
      const y = roadY(deer, along);
      // The crops share the same antler line. Tucking the hooves shortens the
      // painting while the skull and torso keep their scale above the road.
      const scale = deer.height / (standing ?? art).h;
      const w = art.w * scale, h = art.h * scale;
      const lift = this.still ? 0 : Math.max(0, Math.sin(age * 13)) * (index === 0 ? 11 : 6);
      ctx.save();
      ctx.globalAlpha = there * Math.min(1, advance * 9, (1 - advance) * 9);
      ctx.fillStyle = '#291e1960';
      ctx.beginPath();
      ctx.ellipse(x, y, (standing ?? art).w * scale * 0.44, deer.height * 0.085, -0.04, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(x, y - lift);
      if (this.end === 'dusk') ctx.scale(-1, 1);
      ctx.filter = 'brightness(0.86) saturate(0.81)';
      ctx.drawImage(art.img, -w / 2, -deer.height, w, h);
      ctx.restore();
      if (!this.still) {
        const step = Math.floor((age * GAIT_SPEED - PLANTED_FRAME) / GAIT.length);
        const contact = (step * GAIT.length + PLANTED_FRAME) / GAIT_SPEED;
        const dustAge = age - contact;
        if (contact > 0 && dustAge < .34) {
          const progress = contact / deer.seconds;
          const dustAlong = this.end === 'dusk' ? 1 - progress : progress;
          const dustX = 45 + dustAlong * 1210 - dustAge * 29 * (this.end === 'dusk' ? -1 : 1);
          const dustY = roadY(deer, dustAlong);
          const spread = dustAge / .34;
          lightPool(ctx, dustX, dustY - spread * 4, (11 + spread * 24) * deer.height / 148, 3 + spread * 4,
            `rgba(211, 176, 122, ${(1 - spread) * .29})`);
        }
      }
    }
    ctx.restore();
  }

  /** One deer on its painted gallop: an even beat of cels, the body paced on them so a planted hoof
   * keeps its place on the road, and off the ground between push-off and landing. `advance`, the share
   * of its crossing time gone, still fades it in and out. */
  private drawGallop(ctx: CanvasRenderingContext2D, atlas: Sprite, deer: Deer, age: number, advance: number): void {
    const cycles = gallopCycles(deer, advance);
    const run = gallopRun(deer, cycles);
    // At dusk the same gallop is run the other way, on the same road: positions and painting mirrored, the slope kept.
    const way = this.end === 'dusk' ? -1 : 1;
    const fromLeft = (pixels: number): number => way > 0 ? pixels : ROAD_RUN - pixels;
    const x = ROAD_X + fromLeft(run);
    const y = roadY(deer, fromLeft(run) / ROAD_RUN);
    const phase = cycles - Math.floor(cycles);
    const cel = Math.min(GALLOP.frames - 1, Math.floor(phase * GALLOP.frames));
    // Every cel stands on the ground line it was registered on. The leap is lifted here, from the
    // push-off off the hind feet to the forefeet coming down on the first cel.
    const lift = Math.sin(Math.PI * smoothstep(GALLOP_TAKEOFF, 1, phase)) * GALLOP_LIFT * deer.height;
    const scale = deer.height / GALLOP.inkHeight;
    const w = GALLOP.cellW * scale, h = GALLOP.cellH * scale;
    ctx.save();
    ctx.globalAlpha = Math.min(1, advance * 9, (1 - advance) * 9);
    ctx.fillStyle = '#291e1960';
    ctx.beginPath();
    ctx.ellipse(x, y, deer.height * .53, deer.height * 0.085, -0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(x, y - lift);
    if (way < 0) ctx.scale(-1, 1);
    ctx.filter = 'brightness(0.86) saturate(0.81)';
    ctx.drawImage(atlas.img, cel % GALLOP.columns * GALLOP.cellW, Math.floor(cel / GALLOP.columns) * GALLOP.cellH,
      GALLOP.cellW, GALLOP.cellH, -w / 2, -h + GALLOP.groundInset * scale, w, h);
    ctx.restore();
    // Dust rises where the hooves came down, and stays there as the deer runs on.
    for (const strike of STRIKES) {
      const struck = Math.floor(cycles - strike.phase) + strike.phase;
      const dustAge = age - (struck - deer.phase) / strides(deer) * deer.seconds;
      if (struck <= deer.phase || dustAge >= DUST_SECONDS) continue;
      const spread = dustAge / DUST_SECONDS;
      const size = deer.height / 148 * strike.dust;
      const landed = gallopRun(deer, struck);
      lightPool(ctx, ROAD_X + fromLeft(landed) + way * (strike.x * deer.height - dustAge * 29), roadY(deer, fromLeft(landed) / ROAD_RUN) - spread * 4,
        (11 + spread * 24) * size, (3 + spread * 4) * size, `rgba(211, 176, 122, ${(1 - spread) * .29 * strike.dust})`);
    }
  }

  private drawCoffee(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#ffe0a9';
    for (const { at } of this.footfalls()) {
      const age = this.time - at;
      if (age < 0 || age >= 0.52) continue;
      const power = age / 0.52;
      ctx.globalAlpha = (1 - power) * 0.8;
      ctx.beginPath();
      ctx.ellipse(198, 579, 7 + power * 49, 2 + power * 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
