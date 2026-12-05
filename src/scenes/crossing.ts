import { chooseCrossing, crossingSearches, HERD_DAWN_HOURS, HERD_WAIT_HOURS, type CrossingRoute } from '../core/crossing';
import { DAY_HOURS } from '../core/data/locations';
import { smoothstep } from '../core/math';
import type { LocationId } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite, type Sprite } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, fmt, durationLabel } from '../engine/i18n';
import { hush } from '../engine/voice';
import { applyDayGrade, calmMotion } from '../render/lighting';
import { lightPool } from '../render/epic-night-light';
import deerGait from '../render/mob-cycles/deer.json';
import { drawPlate } from './common';
import { goLocation, goMap } from './flow';

const FRAME = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
const CHOICES_AT = 3.75;
// `phase` is where each deer is in its stride as it enters, so the three do not land together.
const HERD = [
  { start: 1.5, seconds: 2.17, height: 148, farSide: 0, phase: .5 },
  { start: 2.62, seconds: 2.84, height: 105, farSide: 31, phase: .2 },
  { start: 3.35, seconds: 3.1, height: 88, farSide: 48, phase: .75 },
] as const;
type Deer = (typeof HERD)[number];
const ROAD_X = 45;
const ROAD_RUN = 1210;
// Thuds heard before the herd breaks cover on the left.
const APPROACH = [.65, 1.32];

/** The deer's painted gallop at the size it was painted, laid out by tools/crossing-herd.mjs: 16 cels
 * in cycle order, 4 to a row, each registered on its centre line and standing `groundInset` above its
 * bottom edge, the standing figure `inkHeight` tall. */
const GALLOP = { key: 'crossing_deer_gallop', frames: 16, columns: 4, cellW: 304, cellH: 236, groundInset: 8, inkHeight: 220 } as const;
// The stride and the leap are the ones the deer runs with on the night grid (`stride` in its profile,
// the `deer` lift in src/render/infected.ts): the cels advance with the distance covered, so a
// smaller, farther deer takes shorter strides at a quicker beat, and the herd never treads on the spot.
const GALLOP_STRIDE = deerGait.stride;
const GALLOP_LIFT = .13;
const GALLOP_TAKEOFF = .36;
/** Where a hoof comes down in the painted stride (tools/crossing-herd.mjs prints the contacts of
 * every cel). The forefeet land out of the leap on the first cel, the only one the lift is back to
 * zero on, about 62 pixels ahead of the centre line; the hind feet plant under the belly on the
 * fifth, 37 behind it. The landing is the beat heard and seen in the coffee. */
const STRIKES = [
  { phase: 0, x: 62 / GALLOP.inkHeight, dust: 1 },
  { phase: 4 / GALLOP.frames, x: -37 / GALLOP.inkHeight, dust: .6 },
] as const;
const DUST_SECONDS = .34;

// The flipbook the herd ran on before its gallop was painted, kept for a build without the atlas.
const GAIT = ['_p', '_a', '_b', ''] as const;
const GAIT_SPEED = 7;
const PLANTED_FRAME = 1;
const FLIPBOOK_FOOTFALLS = [...APPROACH, ...[0, 1, 2].map(step => HERD[0].start + (step * GAIT.length + PLANTED_FRAME) / GAIT_SPEED)];

const roadY = (deer: Deer, advance: number): number => 492 - advance * 32 - deer.farSide;
const strides = (deer: Deer): number => ROAD_RUN / (GALLOP_STRIDE * deer.height);
const gallopCycles = (deer: Deer, advance: number): number => advance * strides(deer) + deer.phase;

/** Every landing of the lead stag while it is in full view, then nothing until it is gone. */
const GALLOP_FOOTFALLS = (() => {
  const lead = HERD[0];
  const beats = [...APPROACH];
  for (let stride = Math.ceil(lead.phase); ; stride++) {
    const advance = (stride + STRIKES[0].phase - lead.phase) / strides(lead);
    if (advance >= .95) break;
    if (advance > .05) beats.push(lead.start + advance * lead.seconds);
  }
  return beats;
})();

function gallopAtlas(): Sprite | undefined {
  const art = sprite(GALLOP.key);
  const rows = Math.ceil(GALLOP.frames / GALLOP.columns);
  // A sheet of another layout would cut the deer across its cels: better the flipbook.
  return art && art.w === GALLOP.columns * GALLOP.cellW && art.h === rows * GALLOP.cellH ? art : undefined;
}

export class CrossingScene implements Scene {
  private readonly card = el('section', { class: 'crossing-card' });
  private readonly still = calmMotion();
  private time = 0;
  private footfall = 0;
  private leaving = false;

  constructor(private readonly app: App, private readonly planned: LocationId) {}

  enter(): void {
    hush();
    audio.setAmbience('day');
    audio.setMusic('none');
    const { crossing: s, location } = S();
    const estimate = (route: CrossingRoute): HTMLElement | null => {
      const state = this.app.state;
      const count = state ? crossingSearches(state, this.planned, route) : null;
      if (count === null) return null;
      return el('small', { class: 'crossing-searches', text: count > 0 ? fmt(s.searches, { n: count }) : s.noSearches });
    };
    const wait = el('button', { class: 'btn btn-primary', data: { route: 'wait' }, onClick: () => this.choose('wait') }, [
      s.wait, el('small', { text: fmt(s.waitNote, { place: location[this.planned].name, duration: durationLabel(HERD_WAIT_HOURS) }) }), estimate('wait'),
    ]);
    const bypass = el('button', { class: 'btn', data: { route: 'garage' }, onClick: () => this.choose('garage') }, [
      s.detour, el('small', { text: s.detourNote }), estimate('garage'),
    ]);
    this.card.append(
      el('h1', { text: s.title }),
      el('p', { text: s.herd }),
      el('div', { class: 'crossing-routes' }, [wait, bypass]),
      el('button', { class: 'crossing-back', text: s.back, onClick: () => this.back() }),
    );
    this.card.hidden = true;
    this.app.ui.append(this.card);
    if (this.still) this.reveal();
  }

  update(dt: number): void {
    if (this.leaving) return;
    this.time += dt;
    const beat = this.footfalls()[this.footfall];
    if (beat !== undefined && this.time >= beat) {
      audio.play('thud', Math.min(.54, .21 + this.footfall * .11), 0.64);
      this.footfall++;
    }
    if (this.time >= CHOICES_AT && this.card.hidden) this.reveal();
  }

  /** The thuds and the ripples follow whichever of the two cycles is drawn. */
  private footfalls(): readonly number[] {
    return gallopAtlas() ? GALLOP_FOOTFALLS : FLIPBOOK_FOOTFALLS;
  }

  private reveal(): void {
    this.card.hidden = false;
    this.card.querySelector('button')?.focus();
  }

  private choose(route: CrossingRoute): void {
    if (this.leaving) return;
    const state = this.app.state;
    const trip = state && chooseCrossing(state, this.planned, route);
    if (!trip) {
      this.back();
      return;
    }
    this.leaving = true;
    this.app.state = trip.state;
    this.app.save();
    goLocation(this.app, trip.id, trip.meeting);
  }

  private back(): void {
    if (this.leaving) return;
    this.leaving = true;
    goMap(this.app);
  }

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (code === 'Escape') this.back();
    if (code === 'Space' && this.card.hidden) {
      event.preventDefault();
      this.reveal();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    drawPlate(ctx, 'plate_crossing');
    this.drawHerd(ctx);
    if (!this.still) this.drawCoffee(ctx);
    const hour = DAY_HOURS - (this.app.state?.hoursLeft ?? DAY_HOURS);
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
    for (const [index, deer] of HERD.entries()) {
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
      const x = 45 + advance * 1210;
      const y = 492 - advance * 32 - deer.farSide;
      // The crops share the same antler line. Tucking the hooves shortens the
      // painting while the skull and torso keep their scale above the road.
      const scale = deer.height / (standing ?? art).h;
      const w = art.w * scale, h = art.h * scale;
      const lift = this.still ? 0 : Math.max(0, Math.sin(age * 13)) * (index === 0 ? 11 : 6);
      ctx.save();
      ctx.globalAlpha = Math.min(1, advance * 9, (1 - advance) * 9);
      ctx.fillStyle = '#291e1960';
      ctx.beginPath();
      ctx.ellipse(x, y, (standing ?? art).w * scale * 0.44, deer.height * 0.085, -0.04, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(x, y - lift);
      ctx.filter = 'brightness(0.86) saturate(0.81)';
      ctx.drawImage(art.img, -w / 2, -deer.height, w, h);
      ctx.restore();
      if (!this.still) {
        const step = Math.floor((age * GAIT_SPEED - PLANTED_FRAME) / GAIT.length);
        const contact = (step * GAIT.length + PLANTED_FRAME) / GAIT_SPEED;
        const dustAge = age - contact;
        if (contact > 0 && dustAge < .34) {
          const progress = contact / deer.seconds;
          const dustX = 45 + progress * 1210 - dustAge * 29;
          const dustY = 492 - progress * 32 - deer.farSide;
          const spread = dustAge / .34;
          lightPool(ctx, dustX, dustY - spread * 4, (11 + spread * 24) * deer.height / 148, 3 + spread * 4,
            `rgba(211, 176, 122, ${(1 - spread) * .29})`);
        }
      }
    }
    ctx.restore();
  }

  /** One deer on its painted gallop: the cel is chosen by the distance it has run, so its hooves keep
   * pace with the road, and it leaves the ground between push-off and landing. */
  private drawGallop(ctx: CanvasRenderingContext2D, atlas: Sprite, deer: Deer, age: number, advance: number): void {
    const x = ROAD_X + advance * ROAD_RUN;
    const y = roadY(deer, advance);
    const cycles = gallopCycles(deer, advance);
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
    ctx.filter = 'brightness(0.86) saturate(0.81)';
    ctx.drawImage(atlas.img, cel % GALLOP.columns * GALLOP.cellW, Math.floor(cel / GALLOP.columns) * GALLOP.cellH,
      GALLOP.cellW, GALLOP.cellH, -w / 2, -h + GALLOP.groundInset * scale, w, h);
    ctx.restore();
    // Dust rises where the hooves came down, and stays there as the deer runs on.
    for (const strike of STRIKES) {
      const landing = (Math.floor(cycles - strike.phase) + strike.phase - deer.phase) / strides(deer);
      const dustAge = age - landing * deer.seconds;
      if (landing <= 0 || dustAge >= DUST_SECONDS) continue;
      const spread = dustAge / DUST_SECONDS;
      const size = deer.height / 148 * strike.dust;
      lightPool(ctx, ROAD_X + landing * ROAD_RUN + strike.x * deer.height - dustAge * 29, roadY(deer, landing) - spread * 4,
        (11 + spread * 24) * size, (3 + spread * 4) * size, `rgba(211, 176, 122, ${(1 - spread) * .29 * strike.dust})`);
    }
  }

  private drawCoffee(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#ffe0a9';
    for (const foot of this.footfalls()) {
      const age = this.time - foot;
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
