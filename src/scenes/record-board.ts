import flourUrl from '../assets/record-flour-cels.webp';
import spillUrl from '../assets/record-flour-spill.webp';
import starUrl from '../assets/record-glass-crack.webp';
import shardsUrl from '../assets/record-glass-shards.webp';
import { smoothstep } from '../core/math';
import { calmMotion } from '../engine/motion';
import './record-board.css';
import { basketOpening, INITIAL_AIM, recordAisle, recordThrow, RELEASE, TILES, type Aim, type Obstacle } from '../core/record-throw';
import { PUZZLE_CURVE } from '../core/difficulty';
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
  readonly advice: string;
  readonly noise: number;
  readonly seconds: number;
  advance(dt: number): void;
  land(): void;
}

/** The same walker who'll be back at the boards tonight. The far side of the aisle
 * uses his rear view, walking toward the door. His steps follow distance travelled. */
function shopper() {
  const url = assetUrl('mob_gait_shambler');
  const startled = assetUrl('mob_flinch_shambler');
  const { columns, frames, cellWidth, cellHeight, groundInset } = layout;
  const scale = 0.94;
  const atlas = (source: string) => picture(source, 0, 0, columns * cellWidth, Math.ceil(2 * frames / columns) * cellHeight);
  const gait = atlas(url ?? ''), flinch = startled && atlas(startled);
  const cel = within(0, 0, cellWidth, cellHeight, flinch ? [gait, flinch] : [gait]);
  const body = svg('g', { transform: `scale(${scale}) translate(${-cellWidth / 2} ${groundInset - cellHeight})` }, [cel]);
  const root = svg('g', { class: 'record-shopper' }, url ? [shade(28, 4), body] : []);
  const show = (distance: number, key = 0): void => {
    // Both atlases start in the same planted pose. The flinch keys lift an
    // arm, duck behind it, then peer over it without sliding the feet.
    const sheet = key && flinch ? flinch : gait;
    const frame = frames + (sheet === gait ? (1 + Math.floor(distance / 80 * frames)) % frames : key);
    setSvg(root, { transform: move({ x: 93 + distance, y: 170 }) });
    if (flinch) setSvg(flinch, { display: sheet === gait ? 'none' : 'inline' });
    setSvg(gait, { display: sheet === gait ? 'inline' : 'none' });
    setSvg(sheet, { x: -(frame % columns) * cellWidth, y: -Math.floor(frame / columns) * cellHeight });
  };
  const startle = (age: number, loud: boolean): void => {
    const key = age < 0 || age > .36 ? 0 : age < .07 ? 1 : loud && age < .24 ? 2 : 3;
    show(0, key);
  };
  show(0);
  return { root, show, startle };
}

/** A clink travels from the struck wire to the shopper's ear. A rim strike
 * sends two fronts out across the aisle, the inner bowl only one. */
function clink(scene: SVGElement, point: Point, loud: boolean) {
  const distance = Math.hypot(point.x - 100, point.y - 78);
  const angle = Math.atan2(point.y - 78, point.x - 100) * 180 / Math.PI;
  const front = svg('path', { d: loud ? 'M0 -21 Q-15 0 0 21 M8 -13 Q-1 0 8 13' : 'M0 -12 Q-8 0 0 12' });
  const waves = svg('g', { class: 'record-clink', transform: move(point) + ` rotate(${angle})` }, [front]);
  scene.append(waves);
  return (age: number): void => {
    if (age >= 1) return waves.remove();
    setSvg(front, {
      transform: `translate(${-distance * age} 0) scale(1 ${.35 + age})`,
      opacity: Math.min(1, (1 - age) * 4),
    });
  };
}

function stack(name: 'record-cart' | 'record-sacks', { x, width, height }: Obstacle): SVGElement {
  return svg('g', { class: name, transform: move({ x, y: TILES }) }, [
    svg('g', { transform: `translate(${width / 2} 0)` }, [shade(width * .62, 6)]),
    painted(name, 0, -height, width, height),
  ]);
}

const bound = (x: number) => Math.round(Math.max(0, Math.min(100, x)));

// What a miss breaks is painted (tools/records-burst.py): the flour out of the game's own smoke and of the table under
// these sacks, the glass out of the shop's window. Neither effect consumes a random number from the player's deal.

/** One cel of the puff of flour, in units of the aisle, and where in it the record strikes. */
const PUFF = { width: 116, height: 104, x: 62, y: 66, columns: 4, rows: 3 } as const;
/** When each cel gives way to the next, in seconds after the blow. */
const PUFF_TURNS = [.05, .09, .14, .195, .26, .335, .42, .515, .615, .72, .83] as const;
const STAR = 100, SHARD = 16, SHARD_KINDS = 8, SHARD_FALL = 900;
/** The panes of the door painted in `record-aisle`, row by row: the glass splits inside them, never over their bars. */
const PANES: readonly (readonly [y: number, height: number, columns: readonly (readonly [x: number, width: number])[]])[] = [
  [3, 19.6, [[402.4, 17.5], [422.2, 14.8], [439.2, 14.8], [456, 14.5]]],
  ...([[32.7, 29], [64, 24.7], [90.8, 31.2]] as const).map(([y, height]) =>
    [y, height, [[402.4, 17.5], [422.3, 14.6], [439.4, 30.6]]] as const),
];
/** All has come down by then. The board stays before the player a little longer (MISSED_SECONDS in scavenge.ts). */
const SETTLED = .85;

let warm: readonly HTMLImageElement[] = [];
/** Fetched while the player is aiming: nothing may be missing at the moment of the blow. */
function warmBurst(): void {
  if (warm.length || typeof Image === 'undefined') return;
  warm = [flourUrl, spillUrl, starUrl, shardsUrl].map(url => {
    const image = new Image();
    image.src = url;
    return image;
  });
}

/** The flour bursts out of the sack, rolls up, parts, and comes down on the tiles, where it stays. */
function puff(scene: SVGElement, point: Point, sacks: Obstacle): (t: number) => void {
  const cels = picture(flourUrl, 0, 0, PUFF.width * PUFF.columns, PUFF.height * PUFF.rows);
  const cloud = svg('g', { class: 'record-burst' }, [within(0, 0, PUFF.width, PUFF.height, [cels])]);
  const spill = svg('g', { class: 'record-spill' }, [picture(spillUrl, point.x - 46, TILES - 3, 66, 10)]);
  scene.append(spill, cloud);
  // The flight stops at the front of a square stack. The painted cloth begins a little further in, under the record's edge.
  const x = Math.max(point.x, sacks.x + sacks.width * .26) - PUFF.x, y = point.y - 1 - PUFF.y;
  return t => {
    setSvg(spill, { opacity: smoothstep(.36, .8, t) });
    if (t >= SETTLED) return cloud.remove();
    const cel = PUFF_TURNS.filter(turn => t >= turn).length;
    setSvg(cels, { x: -(cel % PUFF.columns) * PUFF.width, y: -Math.floor(cel / PUFF.columns) * PUFF.height });
    const sunk = 27 * (Math.max(0, t - .27) / .6) ** 1.5;
    setSvg(cloud, { transform: move({ x, y: y + sunk }), opacity: 1 - smoothstep(.7, SETTLED, t) });
  };
}

/** The door's glass splits where it was struck. What has come out of it lands on the tiles and lies there. */
function shatter(scene: SVGElement, point: Point): (t: number) => void {
  const star = () => picture(starUrl, point.x - STAR / 2, point.y - STAR / 2, STAR, STAR);
  const shards = Array.from({ length: 14 }, (_, i) => {
    const out = Math.cos(i * 2.4) * (40 + i * 4) - 45, up = Math.sin(i * 2.4) * (40 + i * 4) - 30;
    const drop = TILES + 3 + i * 5 % 11 - point.y;
    return {
      node: svg('g', {}, [within(-SHARD / 2, -SHARD / 2, SHARD, SHARD, [
        picture(shardsUrl, -SHARD / 2 - i % SHARD_KINDS * SHARD, -SHARD / 2, SHARD * SHARD_KINDS, SHARD)])]),
      out, up, lands: (-up + Math.sqrt(up * up + 2 * SHARD_FALL * drop)) / SHARD_FALL, size: .55 + i % 3 * .2,
    };
  });
  // On the glass, behind the record that is stuck in it. The pieces fly this side of everything.
  scene.firstElementChild!.after(svg('g', { class: 'record-crack' },
    PANES.flatMap(([y, height, columns]) => columns.map(([x, width]) => within(x, y, width, height, [star()])))));
  scene.append(svg('g', { class: 'record-burst' }, shards.map(shard => shard.node)));
  return t => shards.forEach(({ node, out, up, lands, size }, i) => {
    const age = Math.min(t, lands), down = t >= lands;
    // It flashes as it tumbles, and is seen from as low as the tiles are once it lies on them.
    const flat = size * Math.cos(Math.PI * (2 + i % 3) * age / lands);
    setSvg(node, { transform: move({ x: point.x + out * age, y: point.y + up * age + SHARD_FALL / 2 * age * age })
      + (down ? ' scale(1 .45)' : '') + ` rotate(${i * 144 + 480 * age}) scale(${flat} ${size})` });
  });
}

function scatter(scene: SVGElement, point: Point, sacks: Obstacle | null, still: boolean, desk: SearchDesk, customer: ReturnType<typeof shopper>): void {
  const pose = sacks ? puff(scene, point, sacks) : shatter(scene, point);
  // Reduced motion only sees what is left of it.
  if (still) return pose(SETTLED);
  const sound = sacks ? null : clink(scene, point, true);
  let t = 0;
  pose(t);
  desk.everyFrame(dt => {
    t += dt;
    pose(t);
    if (!sound) return;
    sound(t / .23);
    customer.startle(t - .23, true);
  });
}

export function recordBoard(desk: SearchDesk, puzzle: Records, rim: number, rng: Rng, launch: (flight: Flight) => void, collect: () => void): void {
  const s = S().scavenge, v = s.vinyl;
  const saved = desk.resume?.kind === 'records' ? desk.resume : undefined;
  const aisle = recordAisle(rng, rim);
  const still = calmMotion();
  const albums = (): void => {
    desk.hint(s.records, v.stakes);
    desk.status('', false);
    desk.board.replaceChildren(el('div', { class: 'record-albums' }, puzzle.albums.map((album, cover) => {
      const button = desk.button(album, () => {
        desk.progress({ kind: 'records', album: cover, landed: false });
        desk.turn(() => aim(cover));
      });
      button.dataset.cover = String(cover);
      button.append(el('small', { text: v.pressings[cover]! }));
      return button;
    })));
  };
  const aim = (album: number, initial: Aim = INITIAL_AIM, landed = false): void => {
    if (!landed) warmBurst();
    const customer = shopper();
    const previous = svg('path', { class: 'record-previous' });
    const arc = svg('path', { class: 'record-arc' });
    const tip = svg('path', { class: 'record-tip', d: 'M-6 -4L0 0 -6 4' });
    const contact = svg('circle', { class: 'record-contact', r: 7 });
    const marks = svg('path', { class: 'record-mouth' });
    const outline = svg('ellipse', { class: 'record-outline' });
    const gleam = svg('g', {}, [marks, previous, arc, tip, outline, contact]);
    const vinyl = svg('g');
    const disc = svg('g', { class: 'record-vinyl' }, [vinyl]);
    const shadow = shade(0, 4);
    const load = (cover = album): void => {
      const { left, right, y, radius } = basketOpening(aisle.cart, cover);
      setSvg(marks, { d: `M${left} ${y - 6}v6H${right}v-6` });
      setSvg(outline, { rx: radius, ry: radius * .38 });
      setSvg(shadow, { rx: radius });
      // Keep the colour of the sleeve on the label, with the spindle hole cut through.
      const label = svg('circle', { r: radius * .22, fill: 'none', stroke: ['#bf4f39', '#d2dc5b', '#64b9b6'][cover]!, 'stroke-width': radius * .27 });
      vinyl.replaceChildren(painted('record-disc', -radius, -radius, radius * 2, radius * 2), label);
    };
    load();
    const scene = svg('svg', { class: 'record-aisle', viewBox: '0 0 480 200', 'aria-hidden': 'true' }, [
      painted('record-aisle', 0, 0, 480, 200), customer.root,
      stack('record-sacks', aisle.sacks), stack('record-cart', aisle.cart), shadow, gleam, disc,
    ]);
    const ready = (onRim: boolean, impact?: Point): void => {
      const { left, right, y, radius } = basketOpening(aisle.cart, album);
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
      const notice = .19;
      const speed = onRim ? 166 : 124;
      const start = notice + (onRim ? .29 : .4);
      const walkTime = start + 280 / speed;
      let elapsed = still || landed ? walkTime : 0;
      if (onRim) rebound(Math.min(1, elapsed));
      if (elapsed || !impact) customer.show(280);
      else {
        const sound = clink(scene, impact, onRim);
        desk.everyFrame(dt => {
          if (elapsed >= walkTime) return;
          elapsed += dt;
          if (elapsed - dt < notice) sound(elapsed / notice);
          if (elapsed - dt < notice && elapsed >= notice) audio.play('groan', onRim ? .32 : .18, onRim ? 1.1 : .86);
          if (onRim && elapsed - dt < 1) rebound(Math.min(1, elapsed));
          if (elapsed < start) customer.startle(elapsed - notice, onRim);
          else customer.show(Math.min(280, (elapsed - start) * speed));
        });
      }
      const take = el('button', { class: 'salvage-piece record-take', text: s.take, onClick: collect });
      desk.board.replaceChildren(scene, el('div', { class: 'record-ready' }, [take]));
      desk.status(onRim ? v.clatter : s.recordClear, false);
      take.focus();
    };
    if (landed) return ready(!!saved?.rim);
    let setting = initial;
    let shot = recordThrow(aisle, album, setting);
    // A sleeve can be tried against the current aim without committing
    // a swap. Only choosing it changes the saved record.
    let preview: number | null = null;
    let reference: number | null = null;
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
        reference = null;
        setting = { ...setting, [key]: input.valueAsNumber };
        paint();
      };
      input.onchange = commit;
      return el('label', {}, [el('span', { text: v[key] }), input]);
    };
    const power = slider('power'), loft = slider('loft');
    const pose = (elapsed: number): void => {
      const point = shot.at(elapsed);
      const roll = still ? 0 : shot.roll(elapsed);
      setSvg(disc, { transform: move(point) + ` rotate(${roll * 2.5}) scale(1 ${.38 + roll * .025})` });
      setSvg(vinyl, { transform: `rotate(${elapsed * 850})` });
      setSvg(shadow, { transform: `translate(${point.x} ${TILES})`, opacity: point.y / TILES });
    };
    const teaching = rim === PUZZLE_CURVE[0].basketWidth;
    let guided = teaching;
    const path = (cover: number, flight: typeof shot, full: boolean, line: SVGElement) => {
      // On later days leave the drop past the sacks to the player. Heavy vinyl
      // holds a line longer. Lifting the hint flap restores the full sight.
      const end = flight.at(flight.time);
      const blind = [10, 32, 21][cover]! * (rim === PUZZLE_CURVE[1].basketWidth ? .6 : 1);
      const until = Math.max(aisle.sacks.x + aisle.sacks.width + 3, aisle.cart.x - blind);
      const length = full ? 1 : Math.min(1, (until - RELEASE.x) / (end.x - RELEASE.x));
      const points = Array.from({ length: 33 }, (_, i) => flight.at(flight.time * length * i / 32));
      setSvg(line, { d: 'M' + points.map(p => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L') });
      return { end, length, points };
    };
    const trace = (full: boolean): void => {
      // The old sleeve leaves a faint trail at this exact aim. Hiding the
      // hint shortens both flights to their own visible sections.
      const ghost = preview === null ? reference : preview === album ? null : album;
      if (ghost !== null) path(ghost, recordThrow(aisle, ghost, setting), full, previous);
      else previous.removeAttribute('d');
      const { end, length, points } = path(preview ?? album, shot, full, arc);
      const last = points.at(-1)!, before = points.at(-2)!;
      const angle = Math.atan2(last.y - before.y, last.x - before.x) * 180 / Math.PI;
      setSvg(tip, { display: length < 1 ? 'inline' : 'none', transform: move(last) + ` rotate(${angle})` });
      setSvg(contact, { cx: end.x, cy: end.y });
      setSvg(outline, { cx: end.x, cy: end.y });
      scene.dataset.guide = length < 1 ? 'partial' : 'full';
    };
    const paint = (): void => {
      const shown = preview ?? album;
      shot = recordThrow(aisle, shown, setting);
      power.querySelector('input')!.valueAsNumber = setting.power;
      loft.querySelector('input')!.valueAsNumber = setting.loft;
      trace(guided);
      const end = shot.at(shot.time);
      scene.dataset.aim = shot.hit;
      scene.dataset.landing = shot.hit === 'baskets' ? shot.rim ? 'rim' : 'inside' : '';
      pose(0);
      const tell = shot.hit === 'flour' ? puzzle.decoys[0][0] + ' · ' + v.low :
        shot.hit === 'window' ? puzzle.decoys[1][0] + ' · ' + v.glass :
        scene.dataset.guide === 'partial' ? v.flight[shown]! :
        shot.hit === 'baskets' ? shot.rim ? v.rim : v.level :
        end.x < aisle.cart.x ? v.short : end.x <= aisle.cart.x + aisle.cart.width ? v.low : v.over;
      // The highlighted sleeve already names the pressing. Leave the line
      // below the board for the part of its flight the player can judge.
      desk.status(preview === album ? v.compare : tell, false);
    };
    desk.hint(s.recordAim, teaching ? v.guide : v.partial, shown => {
      if (!thrown) {
        guided = teaching || shown;
        paint();
      }
    });
    let pointer: number | null = null;
    let beforeDrag = setting;
    const steer = (event: PointerEvent): void => {
      if (pointer !== event.pointerId || thrown) return;
      const at = pointIn(scene, event);
      reference = null;
      setting = { power: bound((at.x - RELEASE.x) / 3.6), loft: bound((TILES - at.y) / 1.65) };
      paint();
    };
    const stop = (): void => {
      if (pointer !== null) commit();
      pointer = null;
    };
    desk.onPause(stop);
    scene.addEventListener('pointerdown', e => {
      if (e.isPrimary && e.button === 0 && !thrown && preview === null) {
        beforeDrag = setting;
        pointer = e.pointerId;
        scene.setPointerCapture(pointer);
        steer(e);
      }
    });
    scene.addEventListener('pointermove', steer);
    scene.addEventListener('lostpointercapture', e => { if (e.pointerId === pointer) stop(); });
    const nameSleeve = (): void => {
      change.dataset.sleeve = String(album);
      change.setAttribute('aria-label', v.change + ' · ' + puzzle.albums[album]);
      change.title = puzzle.albums[album]!;
    };
    const choose = (cover: number): void => {
      preview = null;
      if (cover !== album) {
        reference = album;
        album = cover;
        nameSleeve();
        commit();
      }
      desk.board.querySelector('.record-tray')!.replaceWith(controls);
      load();
      paint();
      change.focus({ preventScroll: true });
    };
    desk.onEscape(() => {
      if (preview !== null) choose(album);
      else if (pointer !== null) {
        pointer = null;
        setting = beforeDrag;
        paint();
      } else return false;
      return true;
    });
    const change = desk.button(v.change, () => {
      stop();
      const trySleeve = (cover: number) => {
        if (cover === preview || !tray.isConnected) return;
        preview = cover;
        sleeves.forEach((sleeve, i) => sleeve.classList.toggle('trying', cover === i && i !== album));
        load(cover);
        paint();
      };
      const sleeves = puzzle.albums.map((name, cover) => {
        const button = desk.button(v.pressings[cover]!, () => choose(cover));
        // Opening the tray places a sleeve under the pointer. Wait for
        // deliberate motion before changing a keyboard player's preview.
        button.addEventListener('pointermove', event => {
          if (event.pointerType !== 'mouse' || cover === preview) return;
          // Enter should pick the sleeve being previewed, even if the
          // player switched from the arrows to a mouse mid-comparison.
          if (tray.contains(document.activeElement)) button.focus({ preventScroll: true });
          trySleeve(cover);
        });
        button.addEventListener('focus', () => trySleeve(cover));
        button.addEventListener('keydown', event => {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          sleeves[(cover + step + sleeves.length) % sleeves.length]!.focus();
        });
        button.dataset.cover = String(cover);
        button.setAttribute('aria-label', name + ' · ' + v.pressings[cover]);
        button.setAttribute('aria-pressed', String(cover === album));
        return button;
      });
      const tray = el('div', { class: 'record-tray' }, sleeves);
      tray.addEventListener('pointerleave', () => {
        const focused = sleeves.findIndex(button => button === document.activeElement);
        trySleeve(focused < 0 ? album : focused);
      });
      controls.replaceWith(tray);
      sleeves[album]!.focus();
      trySleeve(album);
    });
    const release = desk.button(v.release, () => {
      thrown = true;
      reference = null;
      previous.removeAttribute('d');
      pointer = null;
      desk.board.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(node => { node.disabled = true; });
      const { time, hit, at } = shot;
      const miss = hit === 'baskets' ? null : hit === 'floor' || hit === 'door' ? v[hit] : puzzle.decoys[hit === 'window' ? 1 : 0][1];
      let elapsed = 0;
      gleam.style.opacity = '0.3';
      const passing = time * (74 - RELEASE.x) / (at(time).x - RELEASE.x);
      audio.play('fling', .6, [.82, 1.2, .98][album]!);
      const { nextTry } = s;
      const end = at(time).x;
      launch({
        album, hit, miss, seconds: time,
        advice: hit === 'flour' ? nextTry.records : end < aisle.cart.x ? nextTry.short :
          end > aisle.cart.x + aisle.cart.width ? nextTry.overshot : nextTry.records,
        noise: shot.rim ? RECORD_RIM_NOISE : hit === 'window' ? RECORD_DECOY_NOISE[1] : RECORD_DECOY_NOISE[0],
        advance(dt) {
          elapsed = Math.min(time, elapsed + dt);
          pose(elapsed);
          if (at(passing).y < 122) customer.startle(elapsed - passing, true);
        },
        land() {
          if (hit === 'baskets') {
            audio.play('tin', shot.rim ? 1 : .45, shot.rim ? .94 : 1.15);
            return ready(shot.rim, at(time));
          }
          audio.play(hit === 'window' ? 'broken' : 'thud');
          scene.dataset.hit = hit;
          pose(time);
          trace(true);
          customer.show(0);
          gleam.style.opacity = '1';
          contact.classList.add('missed-choice');
          if (hit === 'window' || hit === 'flour') scatter(scene, at(time), hit === 'flour' ? aisle.sacks : null, still, desk, customer);
        },
      });
    });
    change.classList.add('record-change');
    nameSleeve();
    release.classList.add('record-release');
    const controls = el('div', { class: 'record-controls' }, [el('div', {}, [power, loft]), el('div', {}, [release, change])]);
    desk.board.replaceChildren(scene, controls);
    paint();
    power.querySelector('input')!.focus();
  };
  if (saved) aim(saved.album, saved.aim, saved.landed);
  else albums();
}
