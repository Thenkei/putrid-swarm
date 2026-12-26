import './record-board.css';
import { basketOpening, INITIAL_AIM, recordAisle, recordThrow, RELEASE, TILES, type Aim, type Obstacle } from '../core/record-throw';
import type { Rng } from '../core/rng';
import type { Puzzle } from '../core/scavenge';
import { RECORD_DECOY_NOISE, RECORD_RIM_NOISE } from '../core/street-noise';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S } from '../engine/i18n';
import { setSvg, svg } from '../engine/svg';
import layout from '../render/mob-gaits.json';
import { move, painted, picture, pointIn, shade, within, type Point } from './scene-parts';
import type { SearchDesk } from './search-desk';

type Records = Extract<Puzzle, { kind: 'records' }>;
export interface Flight {
  readonly hit: ReturnType<typeof recordThrow>['hit'];
  readonly album: number;
  readonly miss: string | null;
  readonly noise: number;
  readonly seconds: number;
  advance(dt: number): void;
  land(): void;
}

/** The same walker who'll be back at the boards tonight. The far side of the aisle
 * uses his rear view, walking toward the door. His steps follow distance travelled. */
function shopper() {
  const url = assetUrl('mob_gait_shambler');
  const { columns, frames, cellWidth, cellHeight, groundInset } = layout;
  const scale = 0.94;
  const sheet = picture(url ?? '', 0, 0, columns * cellWidth, Math.ceil(2 * frames / columns) * cellHeight);
  const cel = within(0, 0, cellWidth, cellHeight, [sheet]);
  const body = svg('g', { transform: `scale(${scale}) translate(${-cellWidth / 2} ${groundInset - cellHeight})` }, [cel]);
  const root = svg('g', { class: 'record-shopper' }, url ? [shade(28, 4), body] : []);
  const walk = (distance: number): void => {
    // Both endpoints are planted poses, three and a half walking cycles apart.
    const frame = frames + (1 + Math.floor(distance / 80 * frames)) % frames;
    setSvg(root, { transform: move({ x: 93 + distance, y: 170 }) });
    setSvg(sheet, { x: -(frame % columns) * cellWidth, y: -Math.floor(frame / columns) * cellHeight });
  };
  walk(0);
  return { root, walk };
}

function stack(name: 'record-cart' | 'record-sacks', { x, width, height }: Obstacle): SVGElement {
  return svg('g', { class: name, transform: move({ x, y: TILES }) }, [
    svg('g', { transform: `translate(${width / 2} 0)` }, [shade(width * .62, 6)]),
    painted(name, 0, -height, width, height),
  ]);
}

const bound = (x: number) => Math.round(Math.max(0, Math.min(100, x)));

// The glass breaks in the pane. Its shards fall under gravity while flour hangs
// in the air. Neither effect consumes a random number from the player's deal.
function scatter(scene: SVGElement, point: Point, glass: boolean, still: boolean, desk: SearchDesk): void {
  if (glass) scene.append(within(402, 0, 70, 126, [
    svg('path', { class: 'record-crack', transform: move(point),
      d: 'M0 0l17 12 -3 8 25 14 M0 0l9 -21 19 -3 7 -13 M0 0l30 -3 16 -14 M0 0l5 23 -4 6 13 14 M9 -21l-7 -13 M30 -3l8 7' }),
  ]));
  if (still) return;
  const chips = Array.from({ length: 14 }, (_, i) => glass
    ? svg('path', { d: 'M-2 -4L3 0L-1 6Z', fill: i % 2 ? '#c1e4ff' : '#6898b6', stroke: '#f0faff', 'stroke-width': .8 })
    : svg('circle', { r: 3 + i % 6, fill: '#fff1cf' }));
  const burst = svg('g', { transform: move(point), class: 'record-burst' }, chips);
  scene.append(burst);
  let t = 0;
  desk.everyFrame(dt => {
    t += dt;
    const fade = Math.max(0, 1 - t * 2);
    if (!fade) return burst.remove();
    chips.forEach((chip, i) => {
      const angle = i * 2.4;
      const radius = t * (62 + i * 5);
      const x = Math.cos(angle) * radius - (glass ? 52 * t : 0);
      const y = Math.sin(angle) * radius + (glass ? t * (360 * t - 55) : -48 * t);
      const scale = glass ? .6 + (i % 3) * .22 : .3 + t * 3;
      setSvg(chip, { transform: move({ x, y }) + ` rotate(${angle * 60 + t * 480}) scale(${scale})`,
        opacity: glass ? Math.min(1, fade * 3) : fade * .78 });
    });
  });
}

export function recordBoard(desk: SearchDesk, puzzle: Records, rim: number, rng: Rng, launch: (flight: Flight) => void, collect: () => void): void {
  const s = S().scavenge, v = s.vinyl;
  const saved = desk.resume?.kind === 'records' ? desk.resume : undefined;
  const aisle = recordAisle(rng, rim);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const albums = (): void => {
    desk.hint(s.records, v.stakes);
    desk.status('', false);
    desk.board.replaceChildren(el('div', { class: 'record-albums' }, puzzle.albums.map((album, cover) => {
      const button = desk.button(album, () => {
        desk.progress({ kind: 'records', album: cover, landed: false });
        aim(cover);
      });
      button.dataset.cover = String(cover);
      button.append(el('small', { text: v.pressings[cover]! }));
      return button;
    })));
  };
  const aim = (album: number, initial: Aim = INITIAL_AIM, landed = false): void => {
    desk.hint(s.recordAim, v.guide);
    const customer = shopper();
    const arc = svg('path', { class: 'record-arc' });
    const contact = svg('circle', { class: 'record-contact', r: 7 });
    const { left, right, y, radius } = basketOpening(aisle.cart, album);
    const marks = svg('path', { class: 'record-mouth', d: `M${left} ${y - 6}v6H${right}v-6` });
    const outline = svg('ellipse', { class: 'record-outline', rx: radius, ry: radius * .38 });
    const gleam = svg('g', {}, [marks, arc, outline, contact]);
    const vinyl = svg('g', {}, [painted('record-disc', -radius, -radius, radius * 2, radius * 2)]);
    const disc = svg('g', { class: 'record-vinyl' }, [vinyl]);
    const shadow = shade(radius, 4);
    const scene = svg('svg', { class: 'record-aisle', viewBox: '0 0 480 200', 'aria-hidden': 'true' }, [
      painted('record-aisle', 0, 0, 480, 200), customer.root,
      stack('record-sacks', aisle.sacks), stack('record-cart', aisle.cart), shadow, gleam, disc,
    ]);
    const ready = (onRim: boolean, impact?: Point): void => {
      scene.dataset.hit = 'baskets';
      scene.dataset.landing = onRim ? 'rim' : 'inside';
      if (landed) scene.dataset.restored = 'true';
      gleam.remove();
      // Quiet shots settle behind the front wire. Hard strikes bounce off and skid on the tiles.
      const centre = (left + right) / 2;
      if (!onRim) {
        shadow.remove();
        setSvg(disc, { transform: `translate(${centre} ${y + 6}) scale(1 .34)` });
        scene.append(within(0, 0, 480, y + aisle.cart.height * .106, [disc]));
      }
      const rebound = (t: number) => {
        const far = impact && impact.x > centre;
        const start = impact ?? { x: aisle.cart.x, y };
        const distance = (far ? 1 : -1) * (radius + 12);
        const fall = Math.min(1, t / .41);
        const bounce = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - .41) / .24)));
        const x = start.x + distance * t * (2 - t);
        const h = start.y + (TILES - start.y) * fall * fall - 10 * bounce;
        setSvg(shadow, { transform: `translate(${x} ${TILES + 2})`, opacity: h / TILES });
        setSvg(disc, { transform: `translate(${x} ${h}) scale(1 ${.38 - .18 * t})` });
        setSvg(vinyl, { transform: `rotate(${480 * t})` });
      };
      const walkTime = 280 / 138;
      let elapsed = still || landed ? walkTime : 0;
      if (onRim) rebound(Math.min(1, elapsed));
      if (elapsed) customer.walk(280);
      else desk.everyFrame(dt => {
        if (elapsed >= walkTime) return;
        elapsed += dt;
        if (onRim && elapsed - dt < 1) rebound(Math.min(1, elapsed));
        customer.walk(Math.min(280, elapsed * 138));
      });
      const take = el('button', { class: 'salvage-piece record-take', text: s.take, onClick: collect });
      desk.board.replaceChildren(scene, take);
      desk.status(onRim ? v.clatter : s.recordClear, false);
      take.focus();
    };
    if (landed) return ready(!!saved?.rim);
    let setting = initial;
    let shot = recordThrow(aisle, album, setting);
    let thrown = false;
    const commit = (): void => {
      if (!thrown) desk.progress({ kind: 'records', album, landed: false, aim: setting });
    };
    const slider = (key: keyof Aim): HTMLLabelElement => {
      const input = el('input', { data: { aim: key } });
      input.type = 'range';
      input.value = String(setting[key]);
      input.oninput = () => {
        if (thrown) return;
        setting = { ...setting, [key]: input.valueAsNumber };
        paint();
      };
      input.onchange = commit;
      return el('label', {}, [el('span', { text: v[key] }), input]);
    };
    const power = slider('power'), loft = slider('loft');
    const pose = (point: Point, spin: number): void => {
      setSvg(disc, { transform: move(point) + ' scale(1 .38)' });
      setSvg(vinyl, { transform: `rotate(${spin})` });
      setSvg(shadow, { transform: `translate(${point.x} ${TILES})`, opacity: point.y / TILES });
    };
    const paint = (): void => {
      shot = recordThrow(aisle, album, setting);
      power.querySelector('input')!.valueAsNumber = setting.power;
      loft.querySelector('input')!.valueAsNumber = setting.loft;
      // A quadratic Bézier with the same midpoint describes the actual flight exactly.
      const end = shot.at(shot.time), mid = shot.at(shot.time / 2);
      const bend = 2 * mid.y - (end.y + RELEASE.y) / 2;
      setSvg(arc, { d: `M${RELEASE.x} ${RELEASE.y} Q${mid.x} ${bend} ${end.x} ${end.y}` });
      setSvg(contact, { cx: end.x, cy: end.y });
      setSvg(outline, { cx: end.x, cy: end.y });
      scene.dataset.aim = shot.hit;
      scene.dataset.landing = shot.hit === 'baskets' ? shot.rim ? 'rim' : 'inside' : '';
      pose(RELEASE, 0);
      const tell = shot.hit === 'flour' ? puzzle.decoys[0][0] + ' · ' + v.low :
        shot.hit === 'window' ? puzzle.decoys[1][0] + ' · ' + v.glass :
        shot.hit === 'baskets' ? shot.rim ? v.rim : v.level :
        end.x < aisle.cart.x ? v.short : end.x <= aisle.cart.x + aisle.cart.width ? v.low : v.over;
      desk.status(tell, false);
    };
    let pointer: number | null = null;
    const steer = (event: PointerEvent): void => {
      if (pointer !== event.pointerId || thrown) return;
      const at = pointIn(scene, event);
      setting = { power: bound((at.x - RELEASE.x) / 3.6), loft: bound((TILES - at.y) / 1.65) };
      paint();
    };
    const stop = (): void => {
      if (pointer !== null) commit();
      pointer = null;
    };
    desk.onPause(stop);
    scene.addEventListener('pointerdown', e => {
      if (e.isPrimary && e.button === 0 && !thrown) {
        pointer = e.pointerId;
        scene.setPointerCapture(pointer);
        steer(e);
      }
    });
    scene.addEventListener('pointermove', steer);
    scene.addEventListener('lostpointercapture', e => { if (e.pointerId === pointer) stop(); });
    const change = desk.button(v.change, () => {
      stop();
      desk.progress({ kind: 'start' });
      albums();
      desk.board.querySelectorAll('button')[album]!.focus();
    });
    const release = desk.button(v.release, () => {
      thrown = true;
      pointer = null;
      desk.board.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(node => { node.disabled = true; });
      const { time, hit, at } = shot;
      const miss = hit === 'baskets' ? null : hit === 'floor' || hit === 'door' ? v[hit] : puzzle.decoys[hit === 'window' ? 1 : 0][1];
      let elapsed = 0;
      gleam.style.opacity = '0.3';
      audio.play('fling', .6);
      launch({
        album, hit, miss, seconds: time,
        noise: shot.rim ? RECORD_RIM_NOISE : hit === 'window' ? RECORD_DECOY_NOISE[1] : RECORD_DECOY_NOISE[0],
        advance(dt) {
          elapsed = Math.min(time, elapsed + dt);
          pose(at(elapsed), elapsed * 850);
        },
        land() {
          if (hit === 'baskets') {
            audio.play('tin', shot.rim ? 1 : .45, shot.rim ? .94 : 1.15);
            return ready(shot.rim, at(time));
          }
          audio.play(hit === 'window' ? 'broken' : 'thud');
          scene.dataset.hit = hit;
          pose(at(time), time * 850);
          gleam.style.opacity = '1';
          contact.classList.add('missed-choice');
          if (hit === 'window' || hit === 'flour') scatter(scene, at(time), hit === 'window', still, desk);
        },
      });
    });
    change.classList.add('record-change');
    change.dataset.sleeve = String(album);
    change.setAttribute('aria-label', v.change + ' · ' + puzzle.albums[album]);
    change.title = puzzle.albums[album]!;
    release.classList.add('record-release');
    const controls = el('div', { class: 'record-controls' }, [el('div', {}, [power, loft]), el('div', {}, [release, change])]);
    desk.board.replaceChildren(scene, controls);
    paint();
    power.querySelector('input')!.focus();
  };
  if (saved) aim(saved.album, saved.aim, saved.landed);
  else albums();
}
