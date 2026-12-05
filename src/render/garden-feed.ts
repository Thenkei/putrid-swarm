import { GATEPOST, GATE_SECONDS, HEARING, roundAt, WALK_SPEED, type GardenEscort } from '../core/garden-escort';
import { lightPool, patrolCel } from './epic-night-light';
import { drawGardenGesture, gardenLaundry, paintGardenPlate, sheetContact, sheetSpan, signalWindow, windowIsRight } from './garden-scenery';
import { applyCctv, calmMotion, drawRetune } from './lighting';
import { celPlace, NEIGHBOUR_CELS, palmReach, poseReach } from './neighbour-cels';
import { seeded } from './noise';
import neighbourArt from './epic-neighbour.webp';

const WIDTH = 900;
const HEIGHT = 390;
const TRACK = 295;
const PICTURE = { x: 0, y: 16, w: WIDTH, h: 328 };
/** The camera pushes in a little and follows him along the lane; with reduced motion it stands back and holds. */
const ZOOM = 1.15;
/** The tufts at the foot of the picture slide this much faster than the garden behind them. */
const NEAR_PARALLAX = 2.4;
// The chevron that follows him floats this far above whatever is highest in his pose.
const MARKER_GAP = 5;
/** They walk the lane itself, a hand behind his line: in cover he is tucked in past them and they go by in front. */
const LANE_BACK = 3;
const PROWLER_HEIGHT = 82;
/** How deep the hedge, the washing or the greenhouse takes him, in feed pixels. */
const TUCK = 21;
/** The scrap he is drawn on before the shade of his cover is laid over him: its size, and where his boots stand in it. */
const FIGURE = { w: 220, h: 200, x: 110, y: 186 };
/** One footfall of his run, in metres: the walk sheet's four cels cover two of them. */
const STRIDE = .74;
const BREATH_SECONDS = 3.1;
const LEAVES = ['#d98a2b', '#c9561f', '#e0b23a', '#a8662a'] as const;

let neighbourSheet: HTMLImageElement | undefined;
let prowlerInk: HTMLCanvasElement | undefined;
let prowlerRim: HTMLCanvasElement | undefined;
let figure: HTMLCanvasElement | undefined;
const tufts = new Map<number, HTMLCanvasElement>();
const walkFrames = [0, 1, 2, 1] as const;

/** What the picture remembers from one frame to the next: it only ever reads the escort's own clock. */
interface Shot {
  garden: number;
  earshot: boolean;
  /** When the last of them went out of his hearing while he held still: he lets his breath go. */
  relief: number;
}
const shots = new WeakMap<GardenEscort, Shot>();

function remember(game: GardenEscort): Shot {
  let shot = shots.get(game);
  if (!shot || shot.garden !== game.garden) {
    shot = { garden: game.garden, earshot: false, relief: -Infinity };
    shots.set(game, shot);
  }
  const earshot = game.inEarshot;
  if (shot.earshot && !earshot && !game.walking && game.mode === 'path') shot.relief = game.time;
  shot.earshot = earshot;
  return shot;
}

function sheet() {
  if (!neighbourSheet) {
    neighbourSheet = new Image();
    neighbourSheet.decoding = 'async';
    neighbourSheet.src = neighbourArt;
  }
  return neighbourSheet.complete && neighbourSheet.naturalWidth ? neighbourSheet : null;
}

type Pose =
  | { sheet: 'walk'; frame: number; flip?: boolean; lift?: number }
  | { sheet: 'gestures'; frame: number; stride?: number };

/**
 * Which painted pose he is in. He looks up for the signal, raises a palm to it, sinks before he breaks cover, runs,
 * drops, listens with a hand at his ear while they are near, gives ground crouched, and bolts back the other way.
 */
function poseOf(game: GardenEscort, still: boolean, lifting: boolean, acknowledging: boolean): Pose {
  const since = game.time - game.paceTime;
  if (game.mode === 'gate') {
    const at = game.time - game.gateTime;
    // The last stride to the latch, then a look back up at the window that brought him this far.
    if (at < .16 && !still) return { sheet: 'walk', frame: 2 };
    return { sheet: 'gestures', frame: at < GATE_SECONDS * .55 ? 1 : 0 };
  }
  if (game.mode === 'bolt') {
    // He starts from where the noise caught him, then runs for the shelter with his back to them.
    if (game.time - game.caughtTime < .12 && !still) return { sheet: 'walk', frame: 3, lift: 5 };
    return { sheet: 'walk', frame: still ? 1 : walkFrames[Math.floor(game.position / STRIDE * 2) % walkFrames.length]!, flip: true };
  }
  if (acknowledging) return { sheet: 'gestures', frame: 1 };
  if (game.walking) {
    if (lifting) return { sheet: 'gestures', frame: 2, stride: still ? 0 : game.position * 4.25 };
    // He sinks on his back leg before the first stride.
    if (since < .14 && !still) return { sheet: 'walk', frame: 3 };
    return { sheet: 'walk', frame: still ? 1 : walkFrames[Math.floor(game.position / STRIDE * 2) % walkFrames.length]! };
  }
  if (since < .13 && !still) return { sheet: 'walk', frame: 3 };
  if (game.outcome === 'fled') return { sheet: 'walk', frame: 4 };
  if (game.backing) return { sheet: 'walk', frame: still ? 4 : 3 + Math.floor(game.position / .36) % 2 };
  if (game.found || game.pinned || game.closingIn || game.alert > .12) return { sheet: 'walk', frame: 5 };
  // Hidden with the way clear, he looks up at the window for the signal.
  if (game.inCover) return { sheet: 'gestures', frame: 0 };
  return { sheet: 'walk', frame: 4 };
}

/** Both sheets are baked onto one anchor and one boot row, so only the cel changes from pose to pose. */
function paintedNeighbour(ctx: CanvasRenderingContext2D, x: number, game: GardenEscort, pose: Pose, still: boolean): number | null {
  const art = sheet();
  if (!art) return null;
  const running = game.walking || game.mode === 'bolt';
  if (pose.sheet === 'gestures') {
    if (!drawGardenGesture(ctx, pose.frame, x, TRACK, windowIsRight(game.garden, x), pose.stride ?? 0)) return null;
    return TRACK - poseReach('gestures', pose.frame) - MARKER_GAP;
  }
  // A run has weight: he dips on each footfall and leans into it.
  const footfall = game.position / STRIDE % 1;
  const dip = running && !still ? Math.sin(footfall * Math.PI) * 1.8 : 0;
  // His hand shakes at his ear while they are on him.
  const shake = !still && pose.frame === 5 && game.watched ? Math.sin(game.time * 46) * .8 : 0;
  const { cel } = NEIGHBOUR_CELS;
  ctx.save();
  ctx.translate(x + shake, TRACK - dip - (pose.lift ?? 0));
  if (pose.flip) ctx.scale(-1, 1);
  if (running && !still && pose.frame < 3) ctx.rotate(.045);
  const place = celPlace(0, 0);
  ctx.drawImage(art, pose.frame % 3 * cel, Math.floor(pose.frame / 3) * cel, cel, cel, place.x, place.y, place.size, place.size);
  ctx.restore();
  return TRACK - dip - poseReach('walk', pose.frame) - MARKER_GAP;
}

function line(ctx: CanvasRenderingContext2D, points: number[], color: string, width: number) {
  ctx.beginPath();
  ctx.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, Math.PI * 2);
}

/** Drawn only until the painted sheet has decoded. */
function neighbour(ctx: CanvasRenderingContext2D, x: number, walking: boolean, time: number) {
  const crouch = walking ? 0 : 15;
  const swing = walking ? Math.sin(9 * time) * 6 : 0;
  lightPool(ctx,x,TRACK,20,5,'#0d1514bf');
  ctx.save();
  ctx.translate(x, TRACK);
  ctx.scale(1.25,1.25);
  ctx.lineCap = 'round';
  const hip=-20+crouch*.55;
  for (const leg of [-1,1]) {
    const foot=leg*swing;
    line(ctx,[leg*2,hip,4+leg*2+foot*.55,-11+crouch*.23,foot-3*leg,-3], leg===1?'#414d4c':'#283331',5.7);
    line(ctx,[foot-3*leg,-3,foot+2-3*leg,-2], '#202624',4);
  }
  ctx.translate(walking?0:3,crouch*.78);
  ctx.rotate(walking?-.04:.12);
  // Off-white with grey folds, as on the painted sheet: Hugo is the one in yellow.
  const jacket=ctx.createLinearGradient(-8,0,10,0);jacket.addColorStop(0,'#8e949b');jacket.addColorStop(.35,'#e1e2df');jacket.addColorStop(1,'#a1a6ac');
  ctx.fillStyle=jacket;ctx.strokeStyle='#4b4f53';ctx.lineWidth=1;
  const body=new Path2D('M-7 -18 Q-7 -28 -2 -35 Q1 -40 8 -36 L10 -30 6 -20 5 -15 Q-2 -14 -9 -16 Z');
  ctx.fill(body);ctx.stroke(body);
  line(ctx,[-4,-32,-6,-25,-8,-21],'#f3f2ec',1);
  line(ctx,[4,-32,2+swing*.6,-24,7+swing,-22],'#a9adb2',5.4);
  line(ctx,[7+swing,-22,10+swing,-22.5],'#bba184',2.8);
  ctx.fillStyle='#dac6a4';ctx.fill(new Path2D('M3 -38 Q2 -45 9 -45 Q14 -45 14 -41 L16 -39 14 -37 12 -34 7 -35 Z'));
  ctx.fillStyle='#5a4d42';ctx.fill(new Path2D('M2 -41 Q0 -49 9 -49 Q14 -49 14 -45 L18 -43 14 -42 8 -44 4 -40 Z'));
  ctx.restore();
}

/**
 * One of them, as a dark body on the lane. The gait sheet is pale; it is inked down on a scrap canvas and given a
 * thin cold edge, so that it stands out of hedge and mud alike and the only light figure is the white jacket.
 */
function prowler(ctx: CanvasRenderingContext2D, x: number, facing: number, distance: number | null, lean: number, squash: number, roused: number) {
  const feet = TRACK - LANE_BACK;
  lightPool(ctx, x, feet + 1, 25, 5.5, '#070a0af2');
  const size = 144, ground = size - 14;
  prowlerInk ??= document.createElement('canvas');
  prowlerRim ??= document.createElement('canvas');
  for (const scrap of [prowlerInk, prowlerRim]) if (scrap.width !== size) scrap.width = scrap.height = size;
  const ink = prowlerInk.getContext('2d'), rim = prowlerRim.getContext('2d');
  if (!ink || !rim) return;
  ink.globalCompositeOperation = 'source-over';
  ink.clearRect(0, 0, size, size);
  if (!patrolCel(ink, size / 2, ground, PROWLER_HEIGHT, facing, distance)) return;
  rim.globalCompositeOperation = 'source-over';
  rim.clearRect(0, 0, size, size);
  rim.drawImage(prowlerInk, 0, 0);
  rim.globalCompositeOperation = 'source-in';
  // Cold at rest; the one that has heard something takes the colour of the alarm.
  rim.fillStyle = roused > 0 ? `rgba(246, 170, 96, ${.55 + .4 * roused})` : 'rgba(170, 196, 200, .62)';
  rim.fillRect(0, 0, size, size);
  ink.globalCompositeOperation = 'source-atop';
  ink.fillStyle = roused > 0 ? 'rgba(34, 18, 12, .62)' : 'rgba(6, 12, 18, .64)';
  ink.fillRect(0, 0, size, size);
  ctx.save();
  ctx.translate(x, feet);
  ctx.rotate(lean);
  ctx.scale(squash, 1);
  for (const [dx, dy] of [[-1.3, 0], [1.3, 0], [0, -1.3]] as const) ctx.drawImage(prowlerRim, -size / 2 + dx, -ground + dy);
  ctx.drawImage(prowlerInk, -size / 2, -ground);
  ctx.restore();
}

/** Dark grass and dock leaves close to the lens, seeded per garden so that each camera has its own. */
function nearTufts(garden: number) {
  let strip = tufts.get(garden);
  if (strip) return strip;
  strip = document.createElement('canvas');
  strip.width = 1400;
  strip.height = 46;
  const ctx = strip.getContext('2d');
  if (ctx) {
    const random = seeded(7919 * (garden + 1));
    for (let i = 0; i < 150; i++) {
      const x = random() * strip.width;
      const clump = .35 + .65 * Math.abs(Math.sin(x * .013 + garden * 2.1));
      const height = (8 + random() * 30) * clump;
      const bend = (random() - .5) * 15;
      ctx.fillStyle = random() < .2 ? '#16241a' : '#090f0c';
      ctx.beginPath();
      ctx.moveTo(x - 2.5 - random() * 2.5, strip.height);
      ctx.quadraticCurveTo(x + bend * .3, strip.height - height * .6, x + bend, strip.height - height);
      ctx.quadraticCurveTo(x + bend * .5 + 2, strip.height - height * .5, x + 2.5 + random() * 2.5, strip.height);
      ctx.fill();
    }
  }
  tufts.set(garden, strip);
  return strip;
}

/** Keep all positions in metres until projection so the painted cues agree with the simulation. */
export function drawGarden(canvas: HTMLCanvasElement, game: GardenEscort, cameraName: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { length, cover, prowlers } = game.layout;
  const x = (metres: number) => 52 + metres / length * 790;
  const metre = 790 / length;
  const still = calmMotion();
  const time = still ? 0 : game.time;
  const shot = remember(game);
  ctx.fillStyle = '#131713';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const zoom = still ? 1 : ZOOM;
  const travel = WIDTH - WIDTH / zoom;
  const along = Math.max(0, Math.min(1, game.position / length));
  const panX = travel * along * along * (3 - 2 * along);
  const panY = PICTURE.h - PICTURE.h / zoom;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PICTURE.x, PICTURE.y, PICTURE.w, PICTURE.h);
  ctx.clip();
  ctx.translate(-panX * zoom, PICTURE.y - (PICTURE.y + panY) * zoom);
  ctx.scale(zoom, zoom);

  paintGardenPlate(ctx, game.garden);
  const elapsed = game.time - game.signalTime;
  // He understands a lamp at once. His back foot stays planted for the raised palm,
  // then catches up during the first stride. The progress strip always uses real metres.
  const pushOff = !still && game.lamp && game.advance ? Math.max(0, Math.min(1, (elapsed - .13) / .15)) : 1;
  const cx = x(pushOff === 1 ? game.position : game.signalPosition + (game.position - game.signalPosition) * pushOff);
  const coverDepth = game.mode === 'path' ? Math.max(0, Math.min(1, game.position - cover[0], cover[1] - game.position)) : 0;
  const palm = palmReach();
  const handX = cx + palm.ahead;
  const acknowledging = game.mode === 'path' && game.advance && (game.lamp ? elapsed < .23 : elapsed >= .10 && elapsed < .40);
  const lifting = !acknowledging && game.garden === 1 && game.walking && sheetContact(handX) > 0;
  const rise = still ? 1 : Math.max(0, Math.min(1, elapsed / (game.lamp ? .16 : .28)));
  const intensity = game.advance ? rise : 1 - rise;
  if (intensity > 0) signalWindow(ctx, game.garden, game.lamp, intensity);
  const pose = poseOf(game, still, lifting, acknowledging);
  const [sheetLeft, sheetRight] = sheetSpan();
  // Crouched under the washing, the sheet hangs between him and the lens.
  const veiled = game.garden === 1 && game.hidden && cx > sheetLeft + 6 && cx < sheetRight - 6;
  const laundry = () => gardenLaundry(ctx, game.garden, handX, TRACK - coverDepth * TUCK - palm.above, lifting, time);
  if (!veiled) laundry();
  // Match the cool exposure of the main yard cameras before drawing lit subjects.
  ctx.fillStyle = 'rgba(12, 27, 40, .22)';
  ctx.fillRect(0, 16, WIDTH, 328);

  // A signal comes from the operator's window. Wet earth picks it up across the lane.
  if (intensity > 0) {
    ctx.save();
    ctx.globalAlpha = intensity;
    ctx.globalCompositeOperation = 'screen';
    lightPool(ctx, WIDTH * .5, TRACK + 14, 450, 28, game.lamp ? '#eabe663d' : '#cdc4a51c');
    ctx.restore();
  }

  // Ground mist hangs over the lane and drifts with the night air.
  for (let i = 0; i < 5; i++) {
    const drift = ((i * 233 + time * (5 + i * 1.6)) % (WIDTH + 360)) - 180;
    lightPool(ctx, drift, TRACK - 8 + (i % 3) * 9, 150 + i * 24, 9 + (i % 2) * 4, 'rgba(176, 196, 202, .075)');
  }

  // Where a still man cannot be found: the gatepost he starts behind, and the garden's cover.
  ctx.save();
  ctx.setLineDash([5, 4]);
  const safe = game.hidden ? '#d9eabc' : '#afc5a9bd';
  line(ctx, [x(0) - 12, TRACK + 10, x(GATEPOST), TRACK + 10], game.hidden && game.position <= GATEPOST ? safe : '#afc5a98a', 2);
  line(ctx, [x(cover[0]), TRACK + 10, x(cover[1]), TRACK + 10], game.hidden && game.position > GATEPOST ? safe : '#afc5a9bd', 2);
  ctx.restore();

  // Their hearing, laid on the ground: a man who moves inside it is heard.
  const reach = HEARING * metre;
  const listening = game.listening;
  const places = prowlers.map((_, i) => x(game.prowlerAt(i)));
  for (const [i, px] of places.entries()) {
    const inside = game.mode === 'path' && Math.abs(game.position - game.prowlerAt(i)) <= HEARING;
    const hot = inside && game.walking;
    const warm = inside || (listening && game.drawn[i]);
    const tone = hot ? '244, 158, 86' : warm ? '238, 192, 124' : '196, 214, 206';
    ctx.save();
    ellipse(ctx, px, TRACK + 3, reach, 17);
    ctx.fillStyle = `rgba(${tone}, ${hot ? .3 : warm ? .2 : .13})`;
    ctx.fill();
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = `rgba(${tone}, ${hot ? 1 : warm ? .85 : .62})`;
    ctx.stroke();
    ctx.setLineDash([]);
    if (!still) {
      // It reaches out in slow rings, and in quick ones once it has caught something.
      const pace = hot || (listening && game.drawn[i]) ? 1.5 : .5;
      for (let ring = 0; ring < 2; ring++) {
        const spread = (game.time * pace + ring / 2 + i * .37) % 1;
        ellipse(ctx, px, TRACK + 3, reach * spread, 17 * spread);
        ctx.strokeStyle = `rgba(${tone}, ${(1 - spread) * (hot ? .7 : .34)})`;
        ctx.stroke();
      }
    }
    ctx.restore();
    line(ctx, [px - reach, TRACK + 1, px - reach, TRACK + 6, px + reach, TRACK + 6, px + reach, TRACK + 1], `rgba(${tone}, ${hot ? 1 : warm ? .9 : .7})`, 2);
  }

  const theirs = () => {
    for (const [i, patrol] of prowlers.entries()) {
      const px = places[i]!;
      const round = roundAt(patrol, game.beat);
      const lure = game.lure[i] ?? 0;
      const facing = game.facing(i);
      const turned = listening && game.drawn[i];
      const walkingRound = !listening && lure === 0 && round.heading !== 0;
      const returning = !listening && lure !== 0;
      // Drawn towards a noise it shuffles a step at a time; on its round it walks by the distance covered.
      const distance = still ? null
        : walkingRound ? Math.abs(px - x(patrol.from)) + 40
        : returning || (turned && game.watched && Math.abs(lure) > .02) ? Math.abs(lure) * metre + 40
        : null;
      // Standing at an end it sways, then swings round: the tell that it is coming back.
      const turnAt = (round.rest - .52) / .2;
      const squash = !still && !listening && round.heading === 0 && turnAt > 0 && turnAt < 1 ? Math.max(.22, Math.abs(Math.cos(turnAt * Math.PI))) : 1;
      const sway = still || distance !== null ? 0 : Math.sin(game.time * 1.7 + i * 2.3) * .03;
      const lean = turned ? facing * .14 : sway;
      prowler(ctx, px, facing, distance, lean, squash, turned ? (game.watched ? 1 : .55) : 0);
    }
  };
  // Tucked into cover he is behind them: they walk by in front of him.
  const tucked = coverDepth > .45;
  if (!tucked) theirs();

  // Bootprints stay where he trod; dust lifts off the last footfalls of a run.
  const strides = Math.floor(game.position / STRIDE);
  for (let i = 1; i <= 6 && strides - i >= 0; i++) {
    ctx.fillStyle = `rgba(38, 33, 28, ${.62 - i * .08})`;
    ellipse(ctx, x((strides - i) * STRIDE) - 3, TRACK + (i + strides) % 2 * 2, 3, 1.5);
    ctx.fill();
  }
  if (!still && (game.walking || game.mode === 'bolt')) {
    const back = game.mode === 'bolt' ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const footfall = (back > 0 ? strides - i : strides + 1 + i) * STRIDE;
      const age = Math.abs(game.position - footfall) / WALK_SPEED;
      if (footfall < 0 || age > .55) continue;
      lightPool(ctx, x(footfall) - back * 5, TRACK - 1 - age * 9, 5 + age * 22, 3 + age * 9, `rgba(150, 140, 122, ${.2 * (1 - age / .55)})`);
    }
  }
  if (!still && game.heard) {
    // His own steps, spreading towards them.
    for (let ring = 0; ring < 2; ring++) {
      const spread = (game.time * 2.6 + ring / 2) % 1;
      ellipse(ctx, cx, TRACK + 3, 46 * spread, 9 * spread);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = `rgba(250, 176, 104, ${(1 - spread) * .8})`;
      ctx.stroke();
    }
  }

  // The safe part of the trail bends in towards the hedge, clothesline or greenhouse.
  ctx.save();
  ctx.translate(0, -coverDepth * TUCK);
  // The signal reaches him as light on the jacket; held still in cover he sits in its shadow.
  lightPool(ctx, cx, TRACK - (game.walking ? 45 : 28), 33, 34, `rgba(224, 209, 164, ${.07 + .13 * intensity})`);
  lightPool(ctx, cx, TRACK + 1, 23, 5, '#0a1316cf');
  figure ??= document.createElement('canvas');
  if (figure.width !== FIGURE.w) { figure.width = FIGURE.w; figure.height = FIGURE.h; }
  const cel = figure.getContext('2d');
  let headY: number | null = null;
  if (cel) {
    cel.setTransform(1, 0, 0, 1, 0, 0);
    cel.globalCompositeOperation = 'source-over';
    cel.clearRect(0, 0, FIGURE.w, FIGURE.h);
    cel.setTransform(1, 0, 0, 1, FIGURE.x - cx, FIGURE.y - TRACK);
    headY = paintedNeighbour(cel, cx, game, pose, still);
    if (headY === null) neighbour(cel, cx, game.walking && !still, time);
    // Still in his cover he is in its shade: the white jacket goes out, and that is what hides him.
    const settled = still ? 1 : Math.max(0, Math.min(1, (game.time - game.paceTime) / .3));
    const shade = game.hidden && game.position > GATEPOST ? .5 * settled : 0;
    if (shade > 0) {
      cel.setTransform(1, 0, 0, 1, 0, 0);
      cel.globalCompositeOperation = 'source-atop';
      cel.fillStyle = `rgba(7, 16, 24, ${shade})`;
      cel.fillRect(0, 0, FIGURE.w, FIGURE.h);
    }
    ctx.drawImage(figure, cx - FIGURE.x, TRACK - FIGURE.y);
  }
  if (veiled) {
    ctx.translate(0, coverDepth * TUCK);
    laundry();
    ctx.translate(0, -coverDepth * TUCK);
  }
  if (!still && game.mode === 'path' && !game.walking && headY !== null) {
    // His breath shows in the cold. He holds it while one of them is within hearing and lets it go after.
    const crouched = pose.sheet === 'walk' && pose.frame >= 3;
    const mouth = { x: cx + (crouched ? 21 : 13), y: TRACK - (crouched ? 46 : 60) };
    const held = game.inEarshot || game.watched;
    const out = game.time - shot.relief;
    const puff = out < 1.3 ? out / 1.3 : held ? -1 : (game.time % BREATH_SECONDS) / 1.1;
    if (puff >= 0 && puff < 1) {
      const strength = out < 1.3 ? .3 : .16;
      lightPool(ctx, mouth.x + 5 + puff * 15, mouth.y - puff * 9, 4 + puff * 11, 3 + puff * 8, `rgba(206, 218, 220, ${strength * (1 - puff)})`);
    }
  }
  const marker = headY ?? TRACK - 72;
  // The text and the mark over the neighbour report the same thing coming.
  const watched = game.watched;
  const approaching = !watched && game.closingIn;
  const mark = [cx - 4, marker, cx, marker + 3, cx + 4, marker];
  line(ctx, mark, '#21251f', 4);
  line(ctx, mark, watched ? '#ffa96e' : '#f0d898', 2);
  if (approaching) {
    const upperMark = [cx - 4, marker - 5, cx, marker - 2, cx + 4, marker - 5];
    line(ctx, upperMark, '#21251f', 4);
    line(ctx, upperMark, '#f0d898', 2);
  }
  if (game.alert > .035) {
    // Keep the buildup close to the jacket so an operator watching the feet can still react.
    const left = cx - 19, y = marker - (approaching ? 14 : 8);
    ctx.fillStyle = '#161a18';
    ctx.fillRect(left - 1, y - 1, 40, 6);
    ctx.fillStyle = game.noiseLevel > .66 ? '#f58f52' : '#f0af69';
    ctx.fillRect(left, y, 38 * game.noiseLevel, 4);
  }
  ctx.restore();
  if (tucked) theirs();

  if (!still && game.garden === 0) {
    // The apple tree is letting go of its leaves.
    for (let i = 0; i < 4; i++) {
      const fall = ((game.time + i * 2.3) % (6 + i * 1.1)) / (6 + i * 1.1);
      const lx = 170 + i * 105 + Math.sin(fall * 9 + i) * 16 + fall * 34;
      ctx.save();
      ctx.translate(lx, 70 + fall * 228);
      ctx.rotate(fall * 7 + i);
      ctx.globalAlpha = Math.min(1, fall * 6, (1 - fall) * 5) * .8;
      ctx.fillStyle = LEAVES[i % LEAVES.length]!;
      ctx.fillRect(-2.6, -1.3, 5.2, 2.6);
      ctx.restore();
    }
  }
  ctx.restore();

  // What grows close to the lens slides past faster than the garden behind it.
  const strip = nearTufts(game.garden);
  ctx.save();
  ctx.beginPath();
  ctx.rect(PICTURE.x, PICTURE.y, PICTURE.w, PICTURE.h);
  ctx.clip();
  ctx.globalAlpha = .93;
  ctx.drawImage(strip, -40 - panX * zoom * NEAR_PARALLAX, PICTURE.y + PICTURE.h - strip.height + 6);
  ctx.restore();

  applyCctv(ctx, PICTURE, time, .64);
  if (game.garden > 0) drawRetune(ctx, PICTURE, game.time);

  // The same amber indicators and black equipment strip as the surveillance desk.
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.fillStyle = '#e4d6b5';
  ctx.fillText('CAM 0' + (game.garden + 1) + ' / ' + cameraName.toLocaleUpperCase(), 16, 373);
  const start = 520, width = 350, y = 364;
  ctx.fillStyle = '#564d3d';
  ctx.fillRect(start, y, width, 5);
  ctx.fillStyle = '#a6b59b';
  ctx.fillRect(start + cover[0] / length * width, y - 2, (cover[1] - cover[0]) / length * width, 9);
  ctx.fillStyle = '#e4ad62';
  ctx.fillRect(start, y, game.position / length * width, 5);
  ctx.fillStyle = '#fff1c1';
  ctx.fillRect(start + game.position / length * width - 2, y - 4, 4, 13);
}
