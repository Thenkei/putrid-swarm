import { postmanPoints } from '../core/tape';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { sprite } from '../engine/assets';
import { drawMobStride } from '../render/infected';
import { calmMotion } from '../render/lighting';
import { CASE_LIFETIME, drawVhsCasesAndSmoke, drawVhsMuzzle, drawVhsRoadLight, type VhsShot } from '../render/vhs-gunfire';
import { drawVhsFall, drawVhsRecoil, VHS_BODY_FADE, VHS_BODY_REST, VHS_RECOIL_SECONDS, vhsBodySeconds, vhsFallStart, VhsImpacts, type VhsWalker } from '../render/vhs-impacts';
import { drawVhsRaster, drawVhsStreet, streetName, VHS_DURATION as DURATION, vhsStreet,
  vhsAcross, vhsFoot, vhsHeight as targetHeight, vhsLaneAt } from '../render/vhs-street';
import { drawVhsRoadProp } from '../render/vhs-road-props';
import { VHS_HERO_MOVES, vhsHeroCel, vhsHeroLayout, vhsHeroMount } from '../render/vhs-hero';
import { line as L } from '../engine/i18n';
import { heroArt } from './common';
import { vhsControls, type filmStrip } from './vhs-controls';
import './vhs-arcade.css';

type Target = { lane: number; depth: number; speed: number; kind: 'runner' | 'brute' | 'cart' | 'mail'; hp: number; struck: number };
type Impact = { x: number; y: number; at: number; points: number; armor: boolean };
/** A walker struck down: it goes down where it stood, on its painted fall, then fades. */
type Body = { kind: VhsWalker; lane: number; depth: number; age: number };
const walker = (kind: Target['kind']): kind is VhsWalker => kind === 'runner' || kind === 'brute';
const PATTERN = [0, -1, 1, 0, 1, -1, 0, -1, 1, -1, 0, 1] as const;
const W = 960, H = 412;

// Each entry is painted looking inward from that lane. Each cel registers its muzzle and port.
const FACINGS = [
  { key: 'epic_vhs_hero', angle: -.331, mounts: [
    [.916,.340,.763,.398], [.911,.337,.761,.394], [.914,.324,.764,.378], [.928,.350,.779,.410],
  ] },
  { key: 'epic_vhs_hero_center', angle: -1.51, mounts: [
    [.672,.074,.664,.189], [.672,.074,.664,.189], [.672,.074,.664,.189], [.660,.106,.647,.218],
  ] },
  { key: 'epic_vhs_hero_left', angle: -2.58, mounts: [
    [.076,.087,.298,.193], [.080,.087,.302,.193], [.080,.087,.302,.193], [.080,.087,.302,.193],
  ] },
] as const;
const HERO_HEIGHT = 166;
const HERO_WIDTH = HERO_HEIGHT * .75;
const ROUND_INTERVAL = .115;
const SHOT_PITCH = [1, .97, 1.035, 1.015, .985] as const;
const ROAD_STRIKES = [.41, .31, .48, .36, .44] as const;

interface Playback {
  score: number;
  complete: boolean;
  fired: boolean;
  frame: HTMLCanvasElement;
  sawPostman: boolean;
  reel: ReturnType<typeof filmStrip>;
}

export function playVhs(field: HTMLElement, actions: HTMLElement, note: HTMLElement, sleeve: boolean, armless: boolean,
  finish: (result: Playback) => void) {
  const canvas = el('canvas');
  canvas.className = 'vhs-track';
  canvas.width = W;
  canvas.height = H;
  canvas.tabIndex = 0;
  canvas.style.objectFit = 'fill';
  canvas.style.touchAction = 'none';
  canvas.setAttribute('aria-label', L('Piste de la VHS. Flèches gauche et droite pour changer de voie, espace pour tirer.', 'VHS track. Left and right arrows change lanes, space fires.'));
  const ctx = canvas.getContext('2d')!;
  field.replaceChildren(canvas);

  const impacts: Impact[] = [];
  const debris = new VhsImpacts();
  const shots: VhsShot[] = [];
  const facings = FACINGS.map(facing => ({ ...facing, art: sprite(facing.key) }));
  const moves = sprite(VHS_HERO_MOVES);
  const fallback = sprite(heroArt('hero_departure', armless));
  let sawPostman = false, feedback = '', feedbackUntil = 0;
  const targets: Target[] = [];
  const bodies: Body[] = [];
  let lane = 0, position = 0, elapsed = 0, nextSpawn = 0, serial = 0;
  let fireAt = 0, lastShot = -Infinity, round = 0, hitTime = 0, score = 0, combo = 0, misses = 0;
  let keyFire = false, pointerFire = false, auto = false, done = false;
  let tapped = false;
  let stride = 0, weight = 0, burstStart = -Infinity, lastMoved = -Infinity;
  let frame = vhsStreet(0, 0, calmMotion());
  const foot = (depth: number) => vhsFoot(frame, depth);
  const across = (track: number, depth: number) => vhsAcross(frame, track, depth);
  const flank = (direction: number) => { lane = Math.max(-1, Math.min(1, lane + direction)); };
  const end = () => {
    if (done) return;
    done = true;
    listeners.abort();
    note.removeAttribute('aria-live');
    finish({ score, complete: elapsed >= DURATION, fired: round > 0, frame: canvas, sawPostman, reel: controls.reel });
  };
  const controls = vhsControls(note, actions, () => auto = !auto, next => {
    lane = next;
    tapped = true;
  }, end);
  // The page the film is played on: its keys are heard wherever the focus is in it.
  const dialog = field.closest<HTMLElement>('.epic-night') ?? field.parentElement!;
  const listeners = new AbortController();
  const opts = { signal: listeners.signal };
  const steering = new Map([['ArrowLeft', -1], ['KeyA', -1], ['ArrowRight', 1], ['KeyD', 1]]);
  const book = dialog.querySelector<HTMLElement>('.notebook-open');
  if (book) {
    book.dataset.localKeys = [...steering.keys()].join(' ');
    listeners.signal.addEventListener('abort', () => { delete book.dataset.localKeys; }, { once: true });
  }
  dialog.addEventListener('keydown', (e) => {
    const direction = steering.get(e.code);
    if (direction) { e.preventDefault(); if (!e.repeat) flank(direction); }
    if (e.code === 'Space' && e.target === canvas) { e.preventDefault(); if (!e.repeat) keyFire = tapped = true; }
  }, opts);
  dialog.addEventListener('keyup', (e) => { if (e.code === 'Space') keyFire = false; }, opts);
  let pointer: number | null = null;
  const cancel = () => { pointer = null; keyFire = pointerFire = tapped = false; };
  canvas.addEventListener('blur', cancel, opts);
  function bind(surface: HTMLElement) {
    const steer = (e: PointerEvent) => {
      const r = surface.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      lane = surface === canvas
        ? vhsLaneAt(frame, targets, x * W, (e.clientY - r.top) * H / r.height)
        : Math.max(-1, Math.min(1, Math.floor(3 * x) - 1));
    };
    surface.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || pointer !== null) return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      pointer = e.pointerId;
      surface.setPointerCapture(pointer);
      steer(e);
      pointerFire = tapped = true;
    }, opts);
    surface.addEventListener('pointermove', e => { if (pointer === e.pointerId) steer(e); }, opts);
    surface.addEventListener('pointercancel', e => { if (pointer === e.pointerId) cancel(); }, opts);
    const release = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      pointerFire = false;
    };
    surface.addEventListener('pointerup', release, opts);
    surface.addEventListener('lostpointercapture', release, opts);
  }
  bind(canvas);
  bind(controls.pad);
  canvas.focus();

  function spawn() {
    // A staggered file rewards a held burst. Its wing gives the player somewhere to sweep.
    const camera = frame.camera;
    const kind = serial % 8 === 6 ? 'mail' : serial % 4 === 3 ? 'cart' : serial % 5 === 4 ? 'brute' : 'runner';
    const lead = PATTERN[serial % PATTERN.length]!;
    const wing = lead === 0 ? (serial % 2 ? 1 : -1) : 0;
    const speed = .29 + .016 * camera;
    targets.push({ kind, depth: .22, lane: lead, speed, hp: kind === 'brute' ? 3 : 1, struck: -Infinity });
    targets.push({ kind: 'runner', depth: .12, lane: wing, speed, hp: 1, struck: -Infinity });
    if (kind !== 'cart' && (camera > 0 || serial % 2 === 0)) {
      targets.push({ kind: 'runner', depth: .045, lane: lead, speed, hp: 1, struck: -Infinity });
    }
    serial++;
    nextSpawn += 1.13 - .08 * camera;
  }

  function step(dt: number) {
    if (done) return;
    elapsed += dt;
    if (elapsed >= DURATION) { end(); return; }
    const direction = Math.sign(lane - position);
    const distance = Math.min(Math.abs(lane - position), dt * 5);
    position += direction * distance;
    stride += distance;
    if (distance > 0) lastMoved = elapsed;
    const drive = distance > 0 ? direction : 0;
    weight += (drive - weight) * (1 - Math.exp(-13 * dt));
    const lastCamera = frame.camera;
    frame = vhsStreet(elapsed, position, calmMotion());
    if (elapsed >= nextSpawn) spawn();
    if (frame.camera !== lastCamera) {
      audio.play('camera', .28);
      // A hard edit cuts away from marks on the previous street.
      debris.clear();
      impacts.length = 0;
      shots.length = 0;
      bodies.length = 0;
    }
    debris.update(dt);
    for (let i = bodies.length - 1; i >= 0; i--) {
      const body = bodies[i]!;
      body.age += dt;
      if (body.age >= (calmMotion() ? VHS_BODY_REST + VHS_BODY_FADE : vhsBodySeconds(body.kind))) bodies.splice(i, 1);
    }
    while (shots.length && elapsed - shots[0]!.at >= CASE_LIFETIME) shots.shift();
    hitTime = Math.max(0, hitTime - dt);
    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i]!;
      t.depth += dt * t.speed;
      if (t.kind === 'mail') t.lane = Math.sin((t.depth - .13) * 7);
      if (t.depth < 1) continue;
      if (Math.abs(t.lane - position) < .53) {
        misses++;
        const loss = Math.min(75, score);
        score -= loss;
        feedback = L('Choc', 'Collision') + (loss ? '  −' + loss + ' pts' : '');
        feedbackUntil = elapsed + .9;
        combo = 0;
        hitTime = .45;
        audio.play(t.kind === 'cart' ? 'car_door' : 'body_fall', .35);
      }
      targets.splice(i, 1);
    }
    // A quick tap may start and end between frames. Fire when the new lane is in reach.
    if ((auto || keyFire || pointerFire || tapped) && elapsed >= fireAt && (!tapped || Math.abs(position - lane) < .35)) {
      tapped = false;
      // Keep a held burst on the same beat across different refresh rates. After a rest,
      // start a fresh beat rather than playing missed rounds on the first frame.
      const burst = elapsed - lastShot <= ROUND_INTERVAL + dt;
      fireAt = (burst ? fireAt : elapsed) + ROUND_INTERVAL;
      if (!burst) burstStart = elapsed;
      lastShot = elapsed;
      round++;
      audio.play('epic_tape', .74, SHOT_PITCH[round % SHOT_PITCH.length]!);
      const still = calmMotion();
      if (!still) {
        const { muzzleX, muzzleY, portX, portY } = heroPose(still);
        shots.push({ at: elapsed, index: round, muzzleX, muzzleY, portX, portY });
      }
      const hit = aimedTarget();
      let award = 0;
      // A walker already reeling keeps reeling: a burst does not snap it back to the blow.
      if (hit && (!walker(hit.kind) || elapsed - hit.struck >= VHS_RECOIL_SECONDS)) hit.struck = elapsed;
      if (hit && hit.kind !== 'cart' && --hit.hp <= 0) {
        combo++;
        award = (hit.kind === 'mail' ? postmanPoints(sleeve) : hit.kind === 'brute' ? 150 : 75) * Math.min(4, 1 + Math.floor(combo / 4));
        score += award;
        targets.splice(targets.indexOf(hit), 1);
        if (walker(hit.kind)) bodies.push({ kind: hit.kind, lane: hit.lane, depth: hit.depth, age: vhsFallStart(hit.kind, elapsed - hit.struck) });
        if (hit.kind === 'mail') {
          sawPostman = true;
          feedback = L('★ Facteur', '★ Postman') + '  +' + award + ' pts';
          feedbackUntil = elapsed + 1.5;
          audio.play('tin', .23, 1.2);
        }
      } else if (hit?.kind === 'cart' && round % 3 === 0) audio.play('washer', .15, 1.1);
      const depth = hit?.depth ?? ROAD_STRIKES[round % ROAD_STRIKES.length]!;
      const x = across(hit?.lane ?? position, depth) + (hit ? 0 : (round % 3 - 1) * 9);
      const groundY = foot(depth);
      const y = hit ? groundY - targetHeight(depth) * .50 : groundY;
      // A walker now goes down whole: its killing round throws no more than a round that does not kill.
      debris.trigger(hit?.kind ?? 'miss', x, y, groundY, depth, still, award > 0 && !walker(hit!.kind));
      if (award || (hit?.kind === 'cart' && !impacts.some(i => i.armor && Math.abs(i.x - x) < 38 && elapsed - i.at < .28))) {
        impacts.push({ x, y, at: elapsed, points: award, armor: !award });
      }
    }
    while (impacts.length && elapsed - impacts[0]!.at > .55) impacts.shift();
    draw();
  }

  function aimedTarget() {
    let nearest: Target | undefined;
    for (const target of targets) {
      if (Math.abs(target.lane - position) < .48 && (!nearest || target.depth > nearest.depth)) nearest = target;
    }
    return nearest;
  }

  function heroPose(still: boolean) {
    const age = elapsed - lastShot;
    if (moves) {
      // Painted moves: the cel says where his weight, his boots and his gun are, so nothing is sheared or lifted.
      const cel = vhsHeroCel(armless, position, Math.sign(lane - position), elapsed - lastMoved, { sinceShot: age, sinceBurst: elapsed - burstStart }, still);
      const [mx, my, px, py, angle] = vhsHeroMount(cel);
      const left = across(position, 1) - HERO_WIDTH * .51 - 21 * (1 - Math.abs(position));
      const top = H - 5 - HERO_HEIGHT * .965;
      return { cel, row: 0, pose: 0, facing: null, angle, swing: still ? 0 : Math.abs(weight), left, top, height: HERO_HEIGHT, lean: 0,
        muzzleX: left + HERO_WIDTH * mx, muzzleY: top + HERO_HEIGHT * my, portX: left + HERO_WIDTH * px, portY: top + HERO_HEIGHT * py };
    }
    const moving = Math.abs(lane - position) > .045;
    // Plant the feet for a whole burst. Only the shoulder kicks on each subsequent round.
    const pose = moving && !still ? (Math.floor(stride * 3) % 2 ? 2 : 1) : age < ROUND_INTERVAL + .06 ? 3 : 0;
    const row = armless ? 1 : 0;
    const kick = still ? 0 : Math.max(0, 1 - age / .085);
    const swing = still ? 0 : Math.abs(weight);
    const stepLift = swing * 3.8 * Math.sin(stride * 3 * Math.PI) ** 2;
    const height = HERO_HEIGHT + stepLift - 2.6 * kick;
    const left = across(position, 1) - HERO_WIDTH * .51 - 21 * (1 - Math.abs(position));
    const top = H - 5 - height * .965;
    // Anchor the shear at the soles. Belt, receiver and flash move with the shoulder.
    const desired = facings[Math.round(position) + 1]!;
    const facing = desired.art ? desired : facings[0]!;
    const lean = (still ? 0 : -.052 * weight) + .026 * Math.cos(facing.angle) * kick;
    const [mx, my, px, py] = facing.mounts[pose]!;
    const muzzleX = left + HERO_WIDTH * mx + (my - .965) * height * lean;
    const muzzleY = top + height * my;
    const portX = left + HERO_WIDTH * px + (py - .965) * height * lean;
    const portY = top + height * py;
    return { cel: -1, row, pose, swing, left, top, height, lean, muzzleX, muzzleY, portX, portY, angle: facing.angle, facing };
  }

  function draw() {
    const still = calmMotion();
    ctx.clearRect(0, 0, W, H);
    const camera = frame.camera;
    drawVhsStreet(ctx, frame, elapsed, still);
    const hero = heroPose(still);
    const { swing, left, top, height, lean, muzzleX, muzzleY } = hero;
    if (!still) drawVhsRoadLight(ctx, muzzleX, H - 28, elapsed - lastShot);
    for (const t of [...targets, ...bodies].sort((a, b) => a.depth - b.depth)) {
      const x = across(t.lane, t.depth), y = foot(t.depth), size = targetHeight(t.depth);
      if ('age' in t) {
        drawVhsFall(ctx, t.kind, x, y, size * .93, t.age, still);
        continue;
      }
      ctx.fillStyle = '#15121b75';
      ctx.beginPath();
      ctx.ellipse(x, y + 1, size * .26, size * .065, 0, 0, Math.PI * 2);
      ctx.fill();
      const phase = still ? 0 : (t.depth * (t.kind === 'brute' ? 4 : 7)) % 1;
      const paintedProp = (t.kind === 'mail' || t.kind === 'cart') && drawVhsRoadProp(ctx, t.kind, x, y, size, phase);
      if (t.kind === 'mail' && paintedProp) sawPostman = true;
      if (t.kind === 'cart' && !paintedProp) {
        ctx.fillStyle = '#302b29';
        ctx.fillRect(x - size * .40, y - size * .53, size * .80, size * .46);
        ctx.fillStyle = '#d9a650';
        ctx.fillRect(x - size * .40, y - size * .53, size * .80, size * .10);
      } else if (t.kind !== 'cart' && t.kind !== 'mail') {
        // The cyclist has no stand-in: without the old postman's own cels, only his star crosses the road.
        // A brute that takes a round and stays up reels on the head of its painted fall, then walks on.
        if (!still && elapsed - t.struck < VHS_RECOIL_SECONDS && drawVhsRecoil(ctx, t.kind, x, y, size * .93, elapsed - t.struck)) continue;
        ctx.save();
        ctx.translate(x, y);
        if (!still && t.kind === 'brute' && elapsed - t.struck < .12) {
          ctx.transform(1, 0, (1 - (elapsed - t.struck) / .12) * .14, 1, 0, 0);
        }
        if (!drawMobStride(ctx, t.kind, phase, size * .93)) {
          const single = sprite('en_' + t.kind + '_front');
          if (single) ctx.drawImage(single.img, -size * .5, -size, size, size);
          else { ctx.fillStyle = '#b19472'; ctx.fillRect(-size * .18, -size * .8, size * .36, size * .8); }
        }
        ctx.restore();
      }
      if (t.kind === 'mail') {
        ctx.fillStyle = '#ffdd74';
        ctx.font = 'bold 17px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('★', x, y - size);
      }
    }
    const locked = aimedTarget();
    if (locked) {
      const aimX = across(locked.lane, locked.depth);
      const aimY = foot(locked.depth) - targetHeight(locked.depth) * .50;
      const r = 4 + .19 * targetHeight(locked.depth);
      ctx.strokeStyle = locked.kind === 'cart' ? '#eea968' : '#c1d6a5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const xsign of [-1, 1]) {
        for (const ysign of [-1, 1]) {
          ctx.moveTo(aimX + xsign * (r - 5), aimY + ysign * r);
          ctx.lineTo(aimX + xsign * r, aimY + ysign * r);
          ctx.lineTo(aimX + xsign * r, aimY + ysign * (r - 5));
        }
      }
      ctx.stroke();
      if (locked.kind === 'cart' && locked.depth > .62) {
        ctx.fillStyle = '#f5bd7e';
        ctx.font = 'bold 22px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(locked.lane === -1 ? '→' : locked.lane === 1 ? '←' : '←   →', aimX, aimY - r - 4);
      }
    }
    debris.draw(ctx);
    ctx.fillStyle = '#16142088';
    ctx.beginPath();
    ctx.ellipse(left + HERO_WIDTH * .49, H - 6, 36 - 9 * swing, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.transform(1, 0, lean, 1, left - lean * height * .965, top);
    if (moves && hero.cel >= 0) {
      const { cellWidth, cellHeight, columns } = vhsHeroLayout;
      ctx.drawImage(moves.img, hero.cel % columns * cellWidth, Math.floor(hero.cel / columns) * cellHeight, cellWidth, cellHeight, 0, 0, HERO_WIDTH, height);
    } else if (hero.facing?.art) {
      const art = hero.facing.art, cellW = art.w / 4, cellH = art.h / 2;
      ctx.drawImage(art.img, hero.pose * cellW, hero.row * cellH, cellW, cellH, 0, 0, HERO_WIDTH, height);
    } else if (fallback) {
      // The normal evening hero is already loaded if an optional tape picture failed to load.
      ctx.drawImage(fallback.img, 0, 0, fallback.w / 4, fallback.h * .44, 0, 0, HERO_WIDTH, height);
    }
    ctx.restore();
    if (!still) {
      drawVhsCasesAndSmoke(ctx, shots, elapsed, H - 5);
      drawVhsMuzzle(ctx, muzzleX, muzzleY, hero.angle, elapsed - lastShot, round);
    }
    for (const impact of impacts) {
      const age = elapsed - impact.at;
      ctx.save();
      ctx.translate(impact.x, impact.y);
      ctx.globalAlpha = Math.max(0, 1 - age / .55);
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      const tag = impact.armor ? '×' : '+' + impact.points;
      const lift = still ? -10 : -10 - age * 24;
      ctx.strokeStyle = '#201922';
      ctx.lineWidth = 3;
      ctx.strokeText(tag, 0, lift);
      ctx.fillStyle = impact.armor ? '#e6b87b' : '#ffe7aa';
      ctx.fillText(tag, 0, lift);
      ctx.restore();
    }
    if (hitTime > 0) {
      ctx.strokeStyle = '#be6652';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, W - 8, H - 8);
    }
    drawVhsRaster(ctx, frame, still);
    ctx.textAlign = 'left';
    ctx.font = 'bold 15px monospace';
    ctx.fillStyle = '#16131dda';
    const shotName = '▶ 0' + (camera + 1) + ' · ' + streetName(frame);
    ctx.fillRect(13, 13, ctx.measureText(shotName).width + 24, 32);
    ctx.fillStyle = '#f7d990';
    ctx.fillText(shotName, 25, 35);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#16131dda';
    ctx.fillRect(W - 194, 13, 180, 32);
    ctx.fillStyle = '#f7d990';
    ctx.fillText(String(score).padStart(5, '0') + '  ×' + Math.min(4, 1 + Math.floor(combo / 4)), W - 27, 35);
    controls.reel.record(camera, elapsed, canvas, score);
    const cart = targets.find(t => t.kind === 'cart');
    controls.update({
      lane, score, combo, misses, remaining: DURATION - elapsed, street: shotName,
      feedback: elapsed < feedbackUntil ? feedback : '', ...(cart && { cart }),
    });
  }
  draw();
  return step;
}
