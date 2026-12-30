import { GARDENS, GATEPOST, HEARING, roundAt, type GardenEscort } from '../core/garden-escort';
import { lightPool, patrolCel } from './epic-night-light';
import { clipGate, gateBeat, gateStand, paintLeaf, paintOpening } from './garden-gates';
import { gardenLaundry, paintGardenPlate, sheetContact, sheetSpan, signalWindow, warmGardenArt, windowIsRight } from './garden-scenery';
import { applyCctv, calmMotion, drawRetune } from './lighting';
import { celPlace, NEIGHBOUR_CELS, palmReach } from './neighbour-cels';
import { goingIn, LIFT_HEADROOM, MOVES, startMotion, stepMotion, stillFrame, type Drawn, type Hold, type Motion, type Want } from './neighbour-moves';
import { seeded } from './noise';
import gait from './mob-gaits.json';
import movesArt from './neighbour-moves.webp';
import liftArt from './neighbour-lift.webp';
import turnArt from './garden-prowler-turn.webp';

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
const BREATH_SECONDS = 3.1;
/** The cool exposure of the main yard cameras. */
const COOL = 'rgba(12, 27, 40, .22)';
const LEAVES = ['#d98a2b', '#c9561f', '#e0b23a', '#a8662a'] as const;

/** The gardens, the man and those who turn on the lane, once every one of them can be drawn. */
let art: { readonly moves: HTMLImageElement; readonly lift: HTMLImageElement; readonly turn: HTMLImageElement } | undefined;
let warming: Promise<void> | undefined;
let turnInk: HTMLCanvasElement | undefined;
let prowlerInk: HTMLCanvasElement | undefined;
let prowlerRim: HTMLCanvasElement | undefined;
let figure: HTMLCanvasElement | undefined;
const tufts = new Map<number, HTMLCanvasElement>();

/** What the picture remembers from one frame to the next: it only ever reads the escort's own clock. */
interface Shot {
  garden: number;
  earshot: boolean;
  /** When the last of them went out of his hearing while he held still: he lets his breath go. */
  relief: number;
  /** What his painted body is doing, from one frame to the next. */
  motion: Motion | null;
  /** The cel he was last drawn on. */
  drawn: Drawn | null;
  /** The camera was watched before it had a picture to send. */
  late: boolean;
}
const shots = new WeakMap<GardenEscort, Shot>();

function remember(game: GardenEscort): Shot {
  let shot = shots.get(game);
  if (!shot || shot.garden !== game.garden) {
    shot = { garden: game.garden, earshot: false, relief: -Infinity, motion: null, drawn: null, late: false };
    shots.set(game, shot);
  }
  const earshot = game.inEarshot;
  if (shot.earshot && !earshot && !game.walking && game.mode === 'path') shot.relief = game.time;
  shot.earshot = earshot;
  return shot;
}

/** Seconds given to the pictures of the garden before it is shown with those that are there. */
const WAITED_FOR = 8;

function load(url: string) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image;
}

/**
 * Asks for the gardens and for everyone who walks in them, and has them decoded. The night does it a page ahead: this
 * scene is about one man, and nothing stands in for him. A sheet that never comes is left out and holds nobody up: not
 * one that fails, nor one the network never answers for.
 */
export function warmGardenFeed(): Promise<void> {
  return warming ??= (async () => {
    const sheets = { moves: load(movesArt), lift: load(liftArt), turn: load(turnArt) };
    const enough = new Promise(done => setTimeout(done, WAITED_FOR * 1000));
    await Promise.allSettled([...warmGardenArt(), ...Object.values(sheets)].map(sheet => Promise.race([sheet.decode(), enough])));
    art = sheets;
  })();
}

/** Whether the camera has a picture to send, with him in it. */
export function gardenReady(): boolean {
  return art !== undefined;
}

/** The cel and column the neighbour was last drawn on in this escort's feed, for tools that check his motion. */
export function drawnNeighbour(game: GardenEscort): Drawn | null {
  return shots.get(game)?.drawn ?? null;
}

/**
 * What the escort asks of the man this frame, on its point in feed pixels. He understands a lamp at once and answers
 * it with a raised hand for a moment, held still or already on his way.
 */
export function neighbourWant(game: GardenEscort): Want {
  const point = 52 + game.position / game.layout.length * 790;
  const elapsed = game.time - game.signalTime;
  const acknowledging = game.mode === 'path' && game.advance && (game.lamp ? elapsed < .23 : elapsed >= .10 && elapsed < .40);
  const lifting = !acknowledging && game.garden === 1 && game.walking && sheetContact(point + palmReach().ahead) > 0;
  return wantOf(game, point, acknowledging, lifting);
}

/** The pose he holds when he is not covering ground, and which way he covers it. */
function wantOf(game: GardenEscort, x: number, acknowledging: boolean, lifting: boolean): Want {
  const side = windowIsRight(game.garden, x) ? 'R' : 'L';
  let hold: Hold;
  if (game.mode === 'gate') {
    // At the latch he looks back up at the window that brought him this far, and thanks it.
    hold = gateBeat(game.time - game.gateTime, calmMotion()).through > 0 ? `look${side}` : `salute${side}`;
  } else if (acknowledging) hold = `salute${side}`;
  else if (game.outcome === 'fled') hold = 'kneel';
  else if (game.found || game.pinned || game.closingIn || game.alert > .12) hold = 'listen';
  // Hidden with the way clear, he looks up at the window for the signal.
  else if (game.inCover) hold = `look${side}`;
  else hold = 'kneel';
  const moving = game.mode === 'bolt' ? 'bolt'
    : game.mode === 'path' && game.walking ? 'run'
    : game.mode === 'path' && game.backing ? 'back'
    : null;
  return { time: game.time, x, moving, hold, lifting, saluting: acknowledging };
}

/** One cel of his atlas, on the registration every cel is baked on. */
function paintCel(ctx: CanvasRenderingContext2D, { moves, lift }: NonNullable<typeof art>, frame: Drawn) {
  const { cel } = NEIGHBOUR_CELS;
  const place = celPlace(0, 0);
  ctx.save();
  ctx.translate(frame.x, TRACK);
  if (frame.flip) ctx.scale(-1, 1);
  if (frame.lifted !== undefined && lift.naturalWidth) {
    // His arm up: the lifting atlas's cel, taller by its headroom, with his feet on the same row.
    const tall = cel + LIFT_HEADROOM;
    const k = frame.lifted;
    ctx.drawImage(lift, k % MOVES.columns * cel, Math.floor(k / MOVES.columns) * tall, cel, tall, place.x, place.y - LIFT_HEADROOM * NEIGHBOUR_CELS.scale, place.size, tall * NEIGHBOUR_CELS.scale);
  } else ctx.drawImage(moves, frame.cel % MOVES.columns * cel, Math.floor(frame.cel / MOVES.columns) * cel, cel, cel, place.x, place.y, place.size, place.size);
  ctx.restore();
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

/**
 * One of them, as a dark body on the lane. The gait sheet is pale; it is inked down on a scrap canvas and given a
 * thin cold edge, so that it stands out of hedge and mud alike and the only light figure is the white jacket.
 */
/**
 * One of the two painted cels of a prowler turning round through facing the camera (tools/garden-moves.py), on the
 * gait atlas's cell and graded as patrolCel grades it. They are painted turning from facing left to facing right.
 */
function turnCel(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, cel: number, flip: boolean) {
  const turnSheet = art?.turn;
  if (!turnSheet?.naturalWidth) return false;
  if (!turnInk) {
    const graded = document.createElement('canvas');
    graded.width = turnSheet.naturalWidth;
    graded.height = turnSheet.naturalHeight;
    const ink = graded.getContext('2d');
    if (!ink) return false;
    ink.filter = 'saturate(.23) brightness(.92)';
    ink.drawImage(turnSheet, 0, 0);
    ink.filter = 'none';
    ink.globalCompositeOperation = 'source-atop';
    ink.fillStyle = '#516b772e';
    ink.fillRect(0, 0, graded.width, graded.height);
    turnInk = graded;
  }
  const scale = height / gait.inkHeight;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((flip ? -1 : 1) * scale, scale);
  ctx.drawImage(turnInk, cel * gait.cellWidth, 0, gait.cellWidth, gait.cellHeight, -gait.cellWidth / 2, -(gait.cellHeight - gait.groundInset), gait.cellWidth, gait.cellHeight);
  ctx.restore();
  return true;
}

/** Which painted turning cel a prowler standing at the end of its round is on, if it is turning. */
export function turnStage(rest: number, end: number): { cel: number; flip: boolean } | null {
  // The pause's turn runs over this share of it; facing() swaps sides at its middle.
  const at = (rest - .52) / .2;
  if (at < .25 || at >= .75) return null;
  // Painted from facing left: one that came walking right turns the mirrored way.
  return { cel: at < .5 ? 0 : 1, flip: end === 1 };
}

function prowler(ctx: CanvasRenderingContext2D, x: number, facing: number, distance: number | null, lean: number, turn: { cel: number; flip: boolean } | null, roused: number) {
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
  const drawn = turn ? turnCel(ink, size / 2, ground, PROWLER_HEIGHT, turn.cel, turn.flip) : false;
  if (!drawn && !patrolCel(ink, size / 2, ground, PROWLER_HEIGHT, facing, distance)) return;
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
export function drawGarden(canvas: HTMLCanvasElement, game: GardenEscort) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const shot = remember(game);
  if (!art) { shot.late = true; return; }
  const { length, cover, prowlers } = game.layout;
  const x = (metres: number) => 52 + metres / length * 790;
  const metre = 790 / length;
  const still = calmMotion();
  const time = still ? 0 : game.time;
  ctx.fillStyle = '#131713';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const zoom = still ? 1 : ZOOM;
  const travel = WIDTH - WIDTH / zoom;
  const along = Math.max(0, Math.min(1, game.position / length));
  // Upright phones show the middle of the feed. Keep him in the shot all the
  // way from one gate to the other, and leave the full lane on the strip.
  const visible = still || !canvas.clientHeight ? WIDTH : HEIGHT * canvas.clientWidth / canvas.clientHeight;
  const inset = visible < WIDTH - 3 ? (WIDTH - visible) / 2 : 0;
  const panX = travel * along * along * (3 - 2 * along) + (2 * along - 1) * inset / zoom;
  const panY = PICTURE.h - PICTURE.h / zoom;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PICTURE.x, PICTURE.y, PICTURE.w, PICTURE.h);
  ctx.clip();
  ctx.translate(-panX * zoom, PICTURE.y - (PICTURE.y + panY) * zoom);
  ctx.scale(zoom, zoom);

  paintGardenPlate(ctx, game.garden);
  const gate = game.mode === 'gate' ? gateBeat(game.time - game.gateTime, still) : null;
  if (gate) {
    paintOpening(ctx, game.garden, gate);
    paintLeaf(ctx, game.garden, gate);
  }
  const elapsed = game.time - game.signalTime;
  const point = x(game.position);
  const coverDepth = game.mode === 'path' ? Math.max(0, Math.min(1, game.position - cover[0], cover[1] - game.position)) : 0;
  const palm = palmReach();
  const handX = point + palm.ahead;
  const want = neighbourWant(game);
  const { lifting } = want;
  shot.motion ??= startMotion(point, want.hold);
  const settled = still ? stillFrame(want) : stepMotion(shot.motion, want);
  const frame = gate && gate.through > 0 && gate.through < 1 ? goingIn(point, gate.through) : settled;
  shot.drawn = frame;
  const cx = frame.x;
  const rise = still ? 1 : Math.max(0, Math.min(1, elapsed / (game.lamp ? .16 : .28)));
  const intensity = game.advance ? rise : 1 - rise;
  if (intensity > 0) signalWindow(ctx, game.garden, game.lamp, intensity);
  const [sheetLeft, sheetRight] = sheetSpan();
  // Crouched under the washing, the sheet hangs between him and the lens.
  const veiled = game.garden === 1 && game.hidden && cx > sheetLeft + 6 && cx < sheetRight - 6;
  // The washing rests on the palm he holds it up with, as his painted cel has it.
  const held = frame.palm ? { x: cx + frame.palm[0] * NEIGHBOUR_CELS.scale, above: frame.palm[1] * NEIGHBOUR_CELS.scale } : { x: handX, above: palm.above };
  const laundry = () => gardenLaundry(ctx, game.garden, held.x, TRACK - coverDepth * TUCK - held.above, lifting, time);
  if (!veiled) laundry();
  // Match the cool exposure of the main yard cameras before drawing lit subjects.
  ctx.fillStyle = COOL;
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
      // Standing at an end it sways, then turns round to face the camera and the other way: the tell that it is coming back.
      const turn = !still && !listening && lure === 0 && round.heading === 0 ? turnStage(round.rest, round.end) : null;
      const sway = still || distance !== null ? 0 : Math.sin(game.time * 1.7 + i * 2.3) * .03;
      const lean = turned ? facing * .14 : sway;
      prowler(ctx, px, facing, distance, turn ? 0 : lean, turn, turned ? (game.watched ? 1 : .55) : 0);
    }
  };
  // Tucked into cover he is behind them: they walk by in front of him.
  const tucked = coverDepth > .45;
  if (!tucked) theirs();

  // Bootprints stay where his boots came down; dust lifts off the last footfalls of a run.
  const prints = shot.motion?.prints ?? [];
  for (const [i, print] of [...prints].reverse().slice(0, 6).entries()) {
    ctx.fillStyle = `rgba(38, 33, 28, ${.62 - (i + 1) * .08})`;
    ellipse(ctx, print.x, TRACK + (prints.length - i) % 2 * 2, 3, 1.5);
    ctx.fill();
    const age = game.time - print.time;
    if (!still && age >= 0 && age < .55) {
      const back = game.mode === 'bolt' ? -1 : 1;
      lightPool(ctx, print.x - back * 5, TRACK - 1 - age * 9, 5 + age * 22, 3 + age * 9, `rgba(150, 140, 122, ${.2 * (1 - age / .55)})`);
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
  if (gate) {
    // Past the posts he shows between them, until the leaf is home.
    if (gate.inside) clipGate(ctx, game.garden);
    ctx.globalAlpha = gate.him;
    const at = gateStand(game.garden, [cx, TRACK], gate.through);
    ctx.translate(at.x, at.y);
    ctx.scale(at.scale, at.scale);
    ctx.translate(-cx, -TRACK);
  }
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
    if (art.moves.naturalWidth) {
      paintCel(cel, art, frame);
      headY = TRACK - (frame.palm ? frame.palm[1] : NEIGHBOUR_CELS.feet - frame.top) * NEIGHBOUR_CELS.scale - MARKER_GAP;
    }
    // Still in his cover he is in its shade: the white jacket goes out, and that is what hides him.
    const settling = still ? 1 : Math.max(0, Math.min(1, (game.time - game.paceTime) / .3));
    const shade = gate ? (game.garden === GARDENS.length - 1 ? .6 : .3) * gate.through
      : game.hidden && game.position > GATEPOST ? .5 * settling : 0;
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
    // His mouth is a little below the top of his bonnet and ahead of his body.
    const mouth = { x: cx + (frame.crouched ? 19 : 13), y: headY + MARKER_GAP + 13 };
    const held = game.inEarshot || game.watched;
    const out = game.time - shot.relief;
    const puff = out < 1.3 ? out / 1.3 : held ? -1 : (game.time % BREATH_SECONDS) / 1.1;
    if (puff >= 0 && puff < 1) {
      const strength = out < 1.3 ? .3 : .16;
      lightPool(ctx, mouth.x + 5 + puff * 15, mouth.y - puff * 9, 4 + puff * 11, 3 + puff * 8, `rgba(206, 218, 220, ${strength * (1 - puff)})`);
    }
  }
  // Nothing is asked of him past the gate: the mark over him stays on the lane.
  if (gate) ctx.globalAlpha *= Math.max(0, 1 - gate.through * 2);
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
  // The leaf comes home between him and the camera, in the same cool light as the garden it hangs in.
  if (gate?.inside) paintLeaf(ctx, game.garden, gate, COOL);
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
  ctx.drawImage(strip, -40 - panX * zoom * (inset ? 1 : NEAR_PARALLAX), PICTURE.y + PICTURE.h - strip.height + 6);
  ctx.restore();

  applyCctv(ctx, PICTURE, time, .64);
  if (game.garden > 0 || shot.late) drawRetune(ctx, PICTURE, game.time);

  // A fixed overview of the lane, independent of the tracking shot. The line
  // is the jacket's position, the diamond the end of his last stride.
  const y = 367;
  ctx.save();
  ctx.translate(inset, 0);
  const scale = 1 - inset * 2 / WIDTH;
  ctx.scale(scale, 1);
  ctx.fillStyle = '#5c5649';
  ctx.fillRect(x(0), y - 3, x(length) - x(0), 6);
  ctx.fillStyle = '#978e76';
  ctx.fillRect(x(0), y - 7, GATEPOST * metre, 14);
  ctx.fillStyle = '#809c80';
  ctx.fillRect(x(cover[0]), y - 7, (cover[1] - cover[0]) * metre, 14);
  ctx.fillStyle = '#ddc996';
  ctx.fillRect(x(length) - 2, y - 11, 4, 22);
  for (const [i, px] of places.entries()) {
    const tip = game.facing(i) * 5 / scale;
    line(ctx, [px - tip, y - 18, px + tip, y - 13, px - tip, y - 8], '#fd996f', 4);
  }
  ctx.fillStyle = watched ? '#ffa96e' : '#fff1c1';
  ctx.fillRect(point - 3, y - 11, 6, 22);
  if (game.walking) {
    const at = game.stopPosition;
    const dest = x(at);
    const inside = at >= cover[0] && at <= cover[1];
    if (dest > point) line(ctx, [point, y, dest, y], '#ffdda6', 3);
    const radius = 10 / scale;
    const diamond = [dest, y - 10, dest + radius, y, dest, y + 10, dest - radius, y, dest, y - 10];
    line(ctx, diamond, '#181613', 7);
    line(ctx, diamond, inside ? '#dafaad' : '#ffd384', 4);
  }
  ctx.restore();
}
