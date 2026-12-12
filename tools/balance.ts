// Headless balance sweep: every night against reference layouts, played by the automatic operator.
//   pnpm balance             every night against every reference tier
//   pnpm balance --arm       two arms against one, night by night, each with the yard its daylight pays for
//   pnpm balance --radio     the last night with nobody, a door held by someone from the radio, and one held by someone bitten
//   pnpm balance --relay     the last night with what answers the relay: nobody, the neighbour's lamp, the family at the gate, the whistle
//   pnpm balance --bolt      nights 4 to 7 with no crossbow, one bolt in an ordinary infected, one bolt in the neighbour, and two,
//                            each picked on the camera and taken in a trip of its own
//                            (`--tier N` plays a reference yard instead of the one each night's daylight pays for)
//   pnpm balance --shells    the week chained, the shotgun's shells carried from night to night: used each night and left at
//                            each dawn, for the yards daylight pays for and the reference tiers: without finds, with a route
//                            that goes for them from day 1 (a player who knows where they are), and with the trail (the same
//                            hunt from the morning after the gun first fired, which is when the game first points at them);
//                            night 5 with the stove on the porch, or left in the kitchen with `--no-stove`
//   pnpm balance --stove     night 5 and its crowd at the gate, with the stove on the porch and without it: the yard as it starts,
//                            the one five days pay for, and the same work all laid on the gate
//   pnpm balance --siren     nights 4 to 7 without the town hall siren and with its call from either post, the yard paid for by
//                            the day's light less the 45 minutes the box takes (and less the 1 h 30 of both wrong turns);
//                            night 7 twice, the Mayor letting the siren pass (her countdown starts again) or not
import { ONE_HAND } from '../src/core/data/desk';
import { BOSS } from '../src/core/data/enemies';
import { LAST_NIGHT, SIREN_SECTORS, sirenPackFor, type SirenSector } from '../src/core/data/waves';
import { SIREN_WORK_HOURS, sirenWrongTurnHours, SIREN_WRONG_TURNS } from '../src/core/siren';
import { newGame } from '../src/core/game';
import { LAST_WATCH, type RelayWatch } from '../src/core/last-watch';
import { BOLT_STOP_SECONDS, NEIGHBOUR_BOLTS, NightSim, takesBolt, type OneHand } from '../src/core/night';
import { sortieRefusal } from '../src/core/crossbow-night';
import { Trip } from '../src/core/crossbow-pick';
import { bossOfNight } from '../src/core/game';
import { sectorOf } from '../src/core/map';
import { ORCHARD } from '../src/core/orchard';
import { RADIO, type Ally } from '../src/core/radio';
import { SHELLS } from '../src/core/shells';
import { SECTOR_IDS, type YardState } from '../src/core/types';
import { UPKEEP_HOURS, daylightOfDays, gateYard, layout, layoutCost, operate, operateDesk, playStoveNight, tierOf, yardBy, type Tier } from '../tests/operator';
import { RIG_TOTAL_HOURS, STOVE_BURSTS } from '../src/core/stove';

const MAX_TICKS = 60 * 900;

if (process.argv.includes('--arm')) armSweep();
else if (process.argv.includes('--radio')) radioSweep();
else if (process.argv.includes('--relay')) relaySweep();
else if (process.argv.includes('--bolt')) boltSweep();
else if (process.argv.includes('--shells')) shellSweep();
else if (process.argv.includes('--stove')) stoveSweep();
else if (process.argv.includes('--siren')) sirenSweep();
else tierSweep();

function tierSweep(): void {
  const TIERS: Tier[] = [0, 1, 2, 3, 4, 5, 6];
  console.log('night | ' + TIERS.map((t) => `tier ${t}`.padEnd(30)).join('| '));
  for (let night = 1; night <= 7; night++) {
    const cells = TIERS.map((tier) => {
      const results: string[] = [];
      for (const seed of [11, 22, 33]) {
        const state = layout(newGame(seed), tier);
        const sim = new NightSim(night, state.yard, seed);
        for (let t = 0; t < MAX_TICKS && sim.outcome === 'ongoing'; t++) {
          operate(sim);
          sim.step(1 / 60);
        }
        const r = sim.report();
        const worstDoor = Math.min(...Object.values(sim.barricades).map((b) => Math.round(b.hp)));
        results.push(`${sim.outcome === 'survived' ? 'W' : 'L'}${Math.round(sim.houseHp)}/${worstDoor}/${r.durationSeconds}`);
      }
      return results.join(' ').padEnd(30);
    });
    console.log(`  ${night}   | ${cells.join('| ')}`);
  }
  for (const tier of TIERS) console.log(`tier ${tier} cost`, JSON.stringify(layoutCost(layout(newGame(1), tier))));
}

/** One night at the desk, over several seeds: wins, the house left standing on average, and at worst. */
interface Outcome {
  readonly wins: number;
  readonly house: number;
  readonly worst: number;
}

function play(night: number, yard: (seed: number) => YardState, hand: OneHand | null, seeds: readonly number[], ally: Ally | null = null): Outcome {
  let wins = 0;
  let house = 0;
  let worst = Infinity;
  for (const seed of seeds) {
    const sim = new NightSim(night, yard(seed), seed, null, hand, ally);
    for (let t = 0; t < MAX_TICKS && sim.outcome === 'ongoing'; t++) {
      operateDesk(sim);
      sim.step(1 / 60);
    }
    if (sim.outcome === 'survived') wins++;
    house += Math.round(sim.houseHp);
    worst = Math.min(worst, Math.round(sim.houseHp));
  }
  return { wins, house: Math.round(house / seeds.length), worst };
}

/**
 * Two arms against one, night by night, with the operator bound to the desk (one camera at a time):
 * the one-armed run once with the two-armed yard (what the desk alone costs) and once with the yard
 * its own daylight pays for (everything the arm costs). Yards come from `yardBy`: see tests/operator.ts.
 */
function armSweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const two = daylightOfDays(2, LAST_NIGHT);
  const one = daylightOfDays(1, LAST_NIGHT);
  console.log(`one hand: ${ONE_HAND.crossSeconds} s to cross rows · faint ${ORCHARD.faintHours} h · dressing ${ORCHARD.dressingHours} h · upkeep ${UPKEEP_HOURS} h a day · ${seeds.length} seeds`);
  console.log('night | daylight 2/1 | yard 2 arms | yard 1 arm || 2 arms           | 1 arm, 2-arm yard | 1 arm, own yard');
  const cell = (r: Outcome) => `${r.wins}/${seeds.length} ⌂${String(r.house).padStart(3)} ≥${String(r.worst).padStart(3)}`.padEnd(17);
  const lost = { a: 0, b: 0, c: 0 };
  let sumTwo = 0;
  let sumOne = 0;
  for (let night = 1; night <= LAST_NIGHT; night++) {
    sumTwo += two[night - 1] as number;
    sumOne += one[night - 1] as number;
    const yardTwo = (seed: number) => yardBy(newGame(seed), two, night).state.yard;
    const yardOne = (seed: number) => yardBy(newGame(seed), one, night).state.yard;
    const maimed = night > ORCHARD.night;
    const a = play(night, yardTwo, null, seeds);
    const b = maimed ? play(night, yardTwo, ONE_HAND, seeds) : a;
    const c = maimed ? play(night, yardOne, ONE_HAND, seeds) : a;
    if (maimed) {
      lost.a += 100 - a.house;
      lost.b += 100 - b.house;
      lost.c += 100 - c.house;
    }
    console.log(
      `  ${night}   | ${`${sumTwo}/${sumOne} h`.padEnd(12)} | ${tierOf(yardBy(newGame(1), two, night).steps).padEnd(11)} | ${tierOf(yardBy(newGame(1), one, night).steps).padEnd(10)} || ${cell(a)}| ${cell(b).padEnd(18)}| ${cell(c)}`,
    );
  }
  console.log(`house lost on nights ${ORCHARD.night + 1}-${LAST_NIGHT}, on average: two arms ${lost.a} · one arm, two-arm yard ${lost.b} · one arm ${lost.c}`);
}

/**
 * The last night with what the radio can put at a door: nobody, someone holding it to the end, or someone
 * bitten who holds it until a wave and then turns. Two arms and one, each with the yard its daylight pays for.
 */
function radioSweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const door = RADIO.ally.door;
  const held: Ally = { sector: door, factor: RADIO.ally.factor, turnsAtWave: null, loss: RADIO.ally.turnLoss };
  const turned: Ally = { ...held, turnsAtWave: RADIO.ally.turnWave };
  const cell = (r: Outcome) => `${r.wins}/${seeds.length} ⌂${String(r.house).padStart(3)} ≥${String(r.worst).padStart(3)}`.padEnd(17);
  console.log(`night ${LAST_NIGHT}, the ${door} door held at ×${RADIO.ally.factor}, turning at wave ${RADIO.ally.turnWave} (−${RADIO.ally.turnLoss * 100} % of that barricade) · ${seeds.length} seeds`);
  console.log('arms | nobody           | held             | held, then turned');
  for (const arms of [2, 1] as const) {
    const days = daylightOfDays(arms, LAST_NIGHT);
    const yard = (seed: number) => yardBy(newGame(seed), days, LAST_NIGHT).state.yard;
    const hand = arms === 1 ? ONE_HAND : null;
    console.log(`  ${arms}  | ${cell(play(LAST_NIGHT, yard, hand, seeds))}| ${cell(play(LAST_NIGHT, yard, hand, seeds, held))}| ${cell(play(LAST_NIGHT, yard, hand, seeds, turned))}`);
  }
}

/** What the last night's relay and the Chief's whistle are worth, one at a time and together. */
interface RelayCase {
  readonly name: string;
  readonly watch: RelayWatch | null;
  readonly whistle: boolean;
  /** The reward the relay gave before anyone watched a door. */
  readonly energy?: number;
}

function playRelay(yard: (seed: number) => YardState, desk: boolean, seeds: readonly number[], relay: RelayCase): Outcome {
  let wins = 0;
  let house = 0;
  let worst = Infinity;
  for (const seed of seeds) {
    const sim = new NightSim(LAST_NIGHT, yard(seed), seed);
    let answered = false;
    for (let t = 0; t < MAX_TICKS && sim.outcome === 'ongoing'; t++) {
      if (!answered && sim.progress() >= LAST_WATCH.opensAt) {
        answered = true;
        if (relay.watch) sim.keepWatch(relay.watch);
        if (relay.energy) sim.energy = Math.min(100, sim.energy + relay.energy);
      }
      // Blown the way a player would: in the last assault, once enough of them are at the doors, or before it is too late to use.
      if (relay.whistle && answered && sim.whistledAt === null &&
        (SECTOR_IDS.reduce((n, sector) => n + sim.threat(sector).atDoor, 0) >= 5 || sim.progress() >= 0.9)) sim.blowWhistle();
      if (desk) operateDesk(sim);
      else operate(sim);
      sim.step(1 / 60);
    }
    if (sim.outcome === 'survived') wins++;
    house += Math.round(sim.houseHp);
    worst = Math.min(worst, Math.round(sim.houseHp));
  }
  return { wins, house: Math.round(house / seeds.length), worst };
}

function relaySweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const cases: RelayCase[] = [
    { name: 'nobody', watch: null, whistle: false },
    { name: '+12 energy (before)', watch: null, whistle: false, energy: 12 },
    { name: 'neighbour', watch: { back: true, gate: false }, whistle: false },
    { name: 'family', watch: { back: false, gate: true }, whistle: false },
    { name: 'whistle', watch: null, whistle: true },
    { name: 'all three', watch: { back: true, gate: true }, whistle: true },
  ];
  const cell = (r: Outcome) => `${r.wins}/${seeds.length} ⌂${String(r.house).padStart(3)} ≥${String(r.worst).padStart(3)}`.padEnd(20);
  console.log(`night ${LAST_NIGHT}, relay at ${LAST_WATCH.opensAt * 100} % of the night · lamp ${LAST_WATCH.lamp.radius} cells, blows ×${LAST_WATCH.lamp.blows} · passage ${LAST_WATCH.passage.seconds} s · whistle ${LAST_WATCH.whistle.seconds} s · ${seeds.length} seeds`);
  console.log('yard        | ' + cases.map((c) => c.name.padEnd(20)).join('| '));
  for (const tier of [1, 2, 3, 4] as Tier[]) {
    console.log(`tier ${tier}      | ` + cases.map((c) => cell(playRelay((seed) => layout(newGame(seed), tier).yard, false, seeds, c))).join('| '));
  }
  const days = daylightOfDays(2, LAST_NIGHT);
  console.log('own daylight| ' + cases.map((c) => cell(playRelay((seed) => yardBy(newGame(seed), days, LAST_NIGHT).state.yard, true, seeds, c))).join('| '));
}

/** What one night with the crossbow came to, over the seeds. */
interface BoltOutcome extends Outcome {
  /** Seeds where Hugo put every bolt he went out to put. */
  readonly shot: number;
  /** Seeds where the neighbour fell to the bolts. */
  readonly felled: number;
  /** Seeds where what his night is read for afterwards was there at dawn: the slip, the letter, the whistle in the grass, a speech heard to its end. */
  readonly kept: number;
  /** Seconds away from the desk, on average over the seeds where he went out. */
  readonly away: number;
  /** Seconds the neighbour stood held by a bolt, on average over the seeds where he went out. */
  readonly held: number;
  /** Seconds the house held on the nights it fell, on average: the time the bolts bought. */
  readonly lasted: number;
  /** Trips made over all the seeds; those where the one picked was gone and he turned to another; those that came back with the bolt. */
  readonly trips: number;
  readonly turned: number;
  readonly empty: number;
  /** Shotgun shells fired in the house, on average over the seeds: what the bodies the bolts took would have cost. */
  readonly shells: number;
}

/** Where the bolts go: nowhere, one into the ordinary infected nearest the neighbour, or `n` into the neighbour. */
type BoltPlan = { readonly into: 'none' } | { readonly into: 'other' } | { readonly into: 'neighbour'; readonly n: number };

/**
 * One night at the desk, the operator getting up as soon as the neighbour is on the lot: the plan's target picked on the
 * camera of his side, out by that side's opening if it lets him, one bolt, back; out again until the plan is shot.
 */
function playBolt(night: number, yard: (seed: number) => YardState, seeds: readonly number[], plan: BoltPlan): BoltOutcome {
  const boss = bossOfNight(night);
  const want = plan.into === 'none' ? 0 : plan.into === 'other' ? 1 : plan.n;
  let wins = 0, house = 0, worst = Infinity, shot = 0, felled = 0, kept = 0, away = 0, held = 0, lasted = 0, trips = 0, turned = 0, empty = 0, shells = 0;
  for (const seed of seeds) {
    const sim = new NightSim(night, yard(seed), seed);
    let trip: Trip | null = null;
    let put = 0;
    let neighbourId = -1;
    let speeches = 0;
    for (let t = 0; t < MAX_TICKS && sim.outcome === 'ongoing'; t++) {
      const him = sim.enemies.find((e) => e.alive && e.def.boss === boss);
      if (him) neighbourId = him.id;
      const done = put >= want || (plan.into === 'neighbour' && put > 0 && !him);
      if (!done && !trip && him) {
        const side = sectorOf(Math.floor(him.x), Math.floor(him.y));
        const inSide = (x: number, y: number) => sectorOf(Math.floor(x), Math.floor(y)) === side;
        const near = (e: { x: number; y: number }) => Math.hypot(e.x - him.x, e.y - him.y);
        const other = sim.enemies.filter((e) => takesBolt(e) && !e.def.boss && inSide(e.x, e.y)).sort((a, b) => near(a) - near(b))[0];
        const into = plan.into === 'neighbour' ? (takesBolt(him) ? him : undefined) : other;
        if (into && sortieRefusal(sim, side, 1) === null) {
          trip = new Trip(sim, side, into.id, false, inSide);
          trips++;
        }
      }
      if (trip) {
        const event = trip.tick(sim, (id) => sim.boltKill(id));
        if (event === 'shot') put++;
        if (event === 'retargeted') turned++;
        if (event === 'gone') empty++;
        if (trip.away) away += 1 / 60;
        else trip = null;
      } else if (!sim.enemies.some((e) => e.alive && e.type === 'mail' && e.boss?.phase === 'signature')) {
        // The operator signs: no hand-fired trap at her door while she waits, so the letter is never lost to a refusal by hand.
        operateDesk(sim);
      }
      if (him?.bolt && him.stunnedFor > 0) held += 1 / 60;
      sim.step(1 / 60, trip?.away ?? false);
      for (const event of sim.drainEvents()) {
        if (event.type === 'bolt_fell' && event.id === neighbourId) felled++;
        if (event.type === 'reinforcements') speeches++;
      }
    }
    if (want > 0 && put >= want) shot++;
    const report = sim.report();
    shells += report.shellsFired ?? 0;
    if (boss === 'mechanic' ? report.mechanicStoppedAt : boss === 'mail' ? report.letterDelivered : boss === 'chief' ? report.chiefFellAt : speeches > 0) kept++;
    if (sim.outcome === 'survived') wins++;
    else lasted += sim.time;
    house += Math.round(sim.houseHp);
    worst = Math.min(worst, Math.round(sim.houseHp));
  }
  const lost = seeds.length - wins;
  const per = (total: number) => (shot ? Math.round(total / shot * 10) / 10 : 0);
  return { wins, house: Math.round(house / seeds.length), worst, shot, felled, kept, away: per(away), held: per(held), lasted: lost ? Math.round(lasted / lost) : 0, trips, turned, empty, shells: Math.round(shells / seeds.length * 10) / 10 };
}

function boltSweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const days = daylightOfDays(2, LAST_NIGHT);
  const at = process.argv.indexOf('--tier');
  const tier = at >= 0 ? (Number(process.argv[at + 1]) as Tier) : null;
  const plans: readonly [string, BoltPlan][] = [
    ['no crossbow', { into: 'none' }],
    ['1 bolt elsewhere', { into: 'other' }],
    ['1 in the neighbour', { into: 'neighbour', n: 1 }],
    [`${NEIGHBOUR_BOLTS} in the neighbour`, { into: 'neighbour', n: NEIGHBOUR_BOLTS }],
  ];
  const width = 34;
  const cell = (r: BoltOutcome) => `${r.wins}/${seeds.length} ⌂${String(r.house).padStart(3)} ≥${String(r.worst).padStart(3)}${r.lasted ? ` · lost at ${r.lasted} s` : ''}`.padEnd(width);
  const tally = (r: BoltOutcome) => `kept ${r.kept} · shells ${r.shells}${r.shot ? ` · shot ${r.shot} · fell ${r.felled} · out ${r.away} s${r.held ? ` · held ${r.held} s` : ''}` : ''}`.padEnd(width);
  const travels = (r: BoltOutcome) => (r.trips ? `${r.trips} trips · ${r.turned} turned · ${r.empty} empty` : '').padEnd(width);
  console.log(`two arms, ${tier !== null ? `the tier ${tier} yard` : 'the yard each night\'s daylight pays for'} · a neighbour takes ${NEIGHBOUR_BOLTS} bolts, the first holds him ${BOLT_STOP_SECONDS} s · ${seeds.length} seeds`);
  console.log('night | neighbour | ' + plans.map(([name]) => name.padEnd(width)).join('| '));
  for (let night = 4; night <= LAST_NIGHT; night++) {
    const yard = (seed: number) => tier !== null ? layout(newGame(seed), tier).yard : yardBy(newGame(seed), days, night).state.yard;
    const results = plans.map(([, plan]) => playBolt(night, yard, seeds, plan));
    console.log(`  ${night}   | ${String(bossOfNight(night)).padEnd(9)} | ${results.map(cell).join('| ')}`);
    console.log(`      |           | ${results.map(tally).join('| ')}`);
    console.log(`      |           | ${results.map(travels).join('| ')}`);
  }
}

/** One yard over the week for the shell sweep: the yard of each evening, the shells found by then, one arm or two. */
interface ShellRun {
  readonly name: string;
  readonly finds: string;
  /** `since` is the first day the trail could be followed: the morning after the first night the gun fired, Infinity before it. */
  readonly yard: (seed: number, night: number, since: number) => YardState;
  readonly found: (night: number, since: number) => number;
  readonly hand: boolean;
}

/**
 * The week played in a row, the shells left at one dawn being what the next evening starts with, plus what was found by
 * then. A night lost ends that seed's week: played again from its evening it would have the same shells. Per night:
 * seeds still in the week, shells fired, shells left at dawn (over the seeds that saw it), and the nights lost with the
 * shotgun empty (dry) or the house beaten down with shells left (fell).
 */
function shellSweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const two = daylightOfDays(2, LAST_NIGHT);
  const one = daylightOfDays(1, LAST_NIGHT);
  // What the hunting route has found by each evening: the same for every yard that follows it. It knows where the
  // shells are from day 1, as a player on a second week does (the lots still wear their cartridge once he is there).
  const route = (night: number) => Math.floor(yardBy(newGame(1), two, night, true).shells);
  // The trail: the map shows no cartridge before its papers are read, and the first of them is the hulls of the first
  // night the gun fired. The same hunt, started on the morning after that night, none before it.
  const trail = (night: number, since: number) => Math.floor(yardBy(newGame(1), two, night, since).shells);
  const none = () => 0;
  const runs: ShellRun[] = [
    { name: 'own, 2 arms', finds: 'none', yard: (seed, night) => yardBy(newGame(seed), two, night).state.yard, found: (night) => Math.floor(yardBy(newGame(1), two, night).shells), hand: false },
    { name: 'own, 2 arms', finds: 'route', yard: (seed, night) => yardBy(newGame(seed), two, night, true).state.yard, found: route, hand: false },
    { name: 'own, 2 arms', finds: 'trail', yard: (seed, night, since) => yardBy(newGame(seed), two, night, since).state.yard, found: trail, hand: false },
    { name: 'own, 1 arm', finds: 'none', yard: (seed, night) => yardBy(newGame(seed), one, night).state.yard, found: (night) => Math.floor(yardBy(newGame(1), one, night).shells), hand: true },
    { name: 'own, 1 arm', finds: 'route', yard: (seed, night) => yardBy(newGame(seed), one, night, true).state.yard, found: (night) => Math.floor(yardBy(newGame(1), one, night, true).shells), hand: true },
    { name: 'own, 1 arm', finds: 'trail', yard: (seed, night, since) => yardBy(newGame(seed), one, night, since).state.yard, found: (night, since) => Math.floor(yardBy(newGame(1), one, night, since).shells), hand: true },
    ...([0, 1, 2, 3, 4, 5, 6] as Tier[]).flatMap((tier): ShellRun[] => [
      { name: `tier ${tier}`, finds: 'none', yard: (seed) => layout(newGame(seed), tier).yard, found: none, hand: false },
      { name: `tier ${tier}`, finds: 'route', yard: (seed) => layout(newGame(seed), tier).yard, found: route, hand: false },
      { name: `tier ${tier}`, finds: 'trail', yard: (seed) => layout(newGame(seed), tier).yard, found: trail, hand: false },
    ]),
  ];
  const width = 22;
  // `--start n` replays the week with another count in the gun, to weigh a change to SHELLS.start before making it.
  const startAt = process.argv.indexOf('--start');
  const start = startAt >= 0 ? Number(process.argv[startAt + 1]) : SHELLS.start;
  if (!Number.isInteger(start) || start < 0) throw new Error('--start takes a whole number of shells');
  const stove = !process.argv.includes('--no-stove');
  console.log(`${start} shells at the start, night 5 ${stove ? 'with the stove on the porch' : 'without the stove'}, one a body, the desk marks ${SHELLS.low} and fewer · the route (shells hunted from day 1) finds ${[1, 3].map(route).join(' by night 1, ')} by night 3 · the trail hunts them from the morning after the gun first fired · ${seeds.length} seeds`);
  console.log('cell: seeds that held / fired on average −n / left at dawn →n, then nights lost dry (empty gun) or fell (house beaten down)');
  console.log('yard        | finds | ' + Array.from({ length: LAST_NIGHT }, (_, i) => `night ${i + 1}`.padEnd(width)).join('| ') + '| week held');
  for (const run of runs) {
    const held = Array<number>(LAST_NIGHT + 1).fill(0);
    const fired = Array<number>(LAST_NIGHT + 1).fill(0);
    const left = Array<number>(LAST_NIGHT + 1).fill(0);
    const dry = Array<number>(LAST_NIGHT + 1).fill(0);
    const fell = Array<number>(LAST_NIGHT + 1).fill(0);
    const played = Array<number>(LAST_NIGHT + 1).fill(0);
    for (const seed of seeds) {
      let shells = start;
      let foundBefore = 0;
      let since = Infinity;
      for (let night = 1; night <= LAST_NIGHT; night++) {
        const found = run.found(night, since);
        shells += found - foundBefore;
        foundBefore = found;
        const hand = run.hand && night > ORCHARD.night ? ONE_HAND : null;
        const sim = new NightSim(night, run.yard(seed, night, since), seed, null, hand, null, null, null, shells);
        // Night 5 is played with the stove out on the porch, as a week that goes well is; `--no-stove` leaves it in the kitchen.
        if (night === 5 && stove) playStoveNight(sim, true, STOVE_BURSTS);
        else for (let t = 0; t < MAX_TICKS && sim.outcome === 'ongoing'; t++) {
          operateDesk(sim);
          sim.step(1 / 60);
        }
        const report = sim.report();
        played[night]++;
        fired[night] += report.shellsFired ?? 0;
        if ((report.shellsFired ?? 0) > 0 && since === Infinity) since = night + 1;
        if (sim.outcome !== 'survived') {
          if (report.dry) dry[night]++;
          else fell[night]++;
          break;
        }
        shells = sim.shells;
        held[night]++;
        left[night] += shells;
      }
    }
    const cell = (night: number) => {
      const avg = (total: number, n: number) => (n ? (total / n).toFixed(1) : '-');
      const lost = `${dry[night] ? ` dry${dry[night]}` : ''}${fell[night] ? ` fell${fell[night]}` : ''}`;
      return `${held[night]}/${seeds.length} −${avg(fired[night], played[night])} →${avg(left[night], held[night])}${lost}`.padEnd(width);
    };
    console.log(`${run.name.padEnd(11)} | ${run.finds.padEnd(5)} | ${Array.from({ length: LAST_NIGHT }, (_, i) => cell(i + 1)).join('| ')}| ${held[LAST_NIGHT]}/${seeds.length}`);
  }
}

/**
 * Night 5 by yard, the stove left in the kitchen or taken out on the porch: seeds held, the house and the gate at
 * dawn, shells fired, bodies burnt. The stove is not free: taking it apart is two hours of day 2 (core/stove.ts
 * `RIG_TOTAL_HOURS`), so the yard that stands behind a stove on the porch is the one the rest of that day pays for.
 */
function stoveSweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const whole = daylightOfDays(2, 5);
  const worked = whole.map((hours, i) => (i === 1 ? hours - RIG_TOTAL_HOURS : hours));
  const days = (stove: boolean): number[] => (stove ? worked : whole);
  const foraging = (stove: boolean) => days(stove).map(hours => hours - 4);
  const steps = (stove: boolean): number => yardBy(newGame(1), days(stove), 5).steps;
  // What the first four nights leave in the gun is not modelled: the start, less a sortie.
  const shells = SHELLS.start - 3;
  const yards: [string, (seed: number, stove: boolean) => YardState, (stove: boolean) => string][] = [
    ['as it starts', (seed) => newGame(seed).yard, () => '0'],
    ['4h out per day', (seed, stove) => yardBy(newGame(seed), foraging(stove), 5).state.yard,
      stove => tierOf(yardBy(newGame(1), foraging(stove), 5).steps)],
    ['five days', (seed, stove) => yardBy(newGame(seed), days(stove), 5).state.yard, (stove) => tierOf(steps(stove))],
    ['all on the gate', (seed, stove) => gateYard(newGame(seed), steps(stove)).yard, (stove) => `${steps(stove)} pieces`],
  ];
  console.log(`night 5 · ${seeds.length} seeds · ${shells} shells in the gun · ${STOVE_BURSTS} bursts in the bottle · the stove costs ${RIG_TOTAL_HOURS} h of day 2`);
  console.log('yard             | built     | stove | held  | house avg/worst | gate | shells | burnt | bursts left');
  for (const [name, yard, built] of yards) for (const stove of [false, true]) {
    const runs = seeds.map((seed) => {
      const sim = new NightSim(5, yard(seed, stove), seed, null, null, null, null, null, shells);
      const porch = playStoveNight(sim, stove, STOVE_BURSTS);
      return { held: sim.outcome === 'survived', house: Math.round(sim.houseHp), gate: Math.round(sim.barricades.portail.hp), fired: sim.report().shellsFired ?? 0, ...porch };
    });
    const mean = (pick: (run: (typeof runs)[number]) => number) => (runs.reduce((sum, run) => sum + pick(run), 0) / runs.length).toFixed(1);
    console.log(`${name.padEnd(16)} | ${built(stove).padEnd(9)} | ${stove ? 'out  ' : 'no   '} | ${String(runs.filter((run) => run.held).length).padStart(2)}/${runs.length} | ${mean((run) => run.house).padStart(5)} / ${String(Math.min(...runs.map((run) => run.house))).padEnd(7)} | ${mean((run) => run.gate).padStart(4)} | ${mean((run) => run.fired).padStart(6)} | ${mean((run) => run.burnt).padStart(5)} | ${mean((run) => run.left)}`);
  }
}

/** One night with or without the siren's call, over the seeds: what `play` counts, and the Mayor's speeches heard to their end. */
interface SirenOutcome extends Outcome {
  /** Speeches that brought their reinforcements, on average over the seeds. */
  readonly speeches: number;
  /** Seconds the night lasted on average: a night lost is a short one. */
  readonly seconds: number;
}

function playSiren(night: number, yard: (seed: number) => YardState, seeds: readonly number[], siren: SirenSector | null, mayorYields: boolean, desk: boolean): SirenOutcome {
  let wins = 0, house = 0, worst = Infinity, speeches = 0, seconds = 0;
  for (const seed of seeds) {
    const sim = new NightSim(night, yard(seed), seed, null, null, null, siren);
    sim.mayorYields = mayorYields;
    for (let t = 0; t < MAX_TICKS && sim.outcome === 'ongoing'; t++) {
      if (desk) operateDesk(sim);
      else operate(sim);
      sim.step(1 / 60);
      for (const event of sim.drainEvents()) if (event.type === 'reinforcements') speeches++;
    }
    if (sim.outcome === 'survived') wins++;
    house += Math.round(sim.houseHp);
    worst = Math.min(worst, Math.round(sim.houseHp));
    seconds += sim.time;
  }
  return { wins, house: Math.round(house / seeds.length), worst, speeches: Math.round(speeches / seeds.length * 10) / 10, seconds: Math.round(seconds / seeds.length) };
}

/**
 * What the town hall siren is worth, night by night. The call moves one pack of walkers to the gate or the orchard; the
 * box costs 45 minutes of that day's light at home (15 for the selector, 30 for the post), 1 h 30 with both wrong turns,
 * so each siren cell is played behind the yard that shorter day pays for. On night 7 every siren cell is played twice:
 * the Mayor lets the call pass (her countdown to the next speech starts again, BOSS.mayor.yieldsToSiren) or she does not.
 */
function sirenSweep(): void {
  const seeds = Array.from({ length: 16 }, (_, i) => 11 * (i + 1));
  const days = daylightOfDays(2, LAST_NIGHT);
  const lostToWrongTurns = SIREN_WRONG_TURNS.reduce((hours, turn) => hours + sirenWrongTurnHours(turn), 0);
  const less = (night: number, hours: number) => days.map((light, i) => (i === night - 1 ? light - hours : light));
  const width = 30;
  const cell = (r: SirenOutcome, mayor = false) => `${r.wins}/${seeds.length} ⌂${String(r.house).padStart(3)} ≥${String(r.worst).padStart(3)}${mayor ? ` · ${r.speeches} speeches` : ''}`.padEnd(width);
  console.log(`the call costs 1 battery and ${SIREN_WORK_HOURS} h of the day at home (${SIREN_WORK_HOURS + lostToWrongTurns} h with both wrong turns) · the Mayor speaks every ${BOSS.mayor.speechEvery} s · she lets the siren pass in the game: ${BOSS.mayor.yieldsToSiren} · ${seeds.length} seeds`);
  console.log('cell: seeds held / house on average ⌂ / house at worst ≥');
  const heads = ['no siren', ...SIREN_SECTORS.map((side) => `call from ${side}`), ...SIREN_SECTORS.map((side) => `${side}, both wrong turns`)];
  console.log('night | pack moved            | yard        | ' + heads.map((head) => head.padEnd(width)).join('| '));
  for (let night = 4; night <= LAST_NIGHT; night++) {
    const moved = sirenPackFor(night);
    const yardOf = (hours: number) => (seed: number) => yardBy(newGame(seed), less(night, hours), night).state.yard;
    const tiers = [0, SIREN_WORK_HOURS, SIREN_WORK_HOURS + lostToWrongTurns].map((hours) => tierOf(yardBy(newGame(1), less(night, hours), night).steps));
    const row = (mayorYields: boolean) => [
      playSiren(night, yardOf(0), seeds, null, mayorYields, true),
      ...SIREN_SECTORS.map((side) => playSiren(night, yardOf(SIREN_WORK_HOURS), seeds, side, mayorYields, true)),
      ...SIREN_SECTORS.map((side) => playSiren(night, yardOf(SIREN_WORK_HOURS + lostToWrongTurns), seeds, side, mayorYields, true)),
    ];
    const pack = moved ? `w${moved.wave} ${moved.pack.count} from ${moved.pack.sector}` : '-';
    const yards = tiers[0] === tiers[2] ? (tiers[0] as string) : tiers.join(' / ');
    if (night !== LAST_NIGHT) {
      console.log(`  ${night}   | ${pack.padEnd(21)} | ${yards.padEnd(11)} | ${row(false).map((r) => cell(r)).join('| ')}`);
      continue;
    }
    console.log(`  ${night}   | ${pack.padEnd(21)} | ${yards.padEnd(11)} | ${row(false).map((r) => cell(r, true)).join('| ')}  ← she speaks through it`);
    console.log(`      | ${''.padEnd(21)} | ${''.padEnd(11)} | ${row(true).map((r) => cell(r, true)).join('| ')}  ← she lets it pass`);
  }
  // The last night again behind the reference yards, every trap in reach of the operator: where a speech less would show.
  console.log(`night ${LAST_NIGHT} behind the reference yards (no desk limit), the day's light left out:`);
  console.log('tier  | she…              | ' + ['no siren', ...SIREN_SECTORS.map((side) => `call from ${side}`)].map((head) => head.padEnd(width)).join('| '));
  for (const tier of [2, 3, 4, 5] as Tier[]) for (const mayorYields of [false, true]) {
    const yard = (seed: number) => layout(newGame(seed), tier).yard;
    const cells = [null, ...SIREN_SECTORS].map((side) => playSiren(LAST_NIGHT, yard, seeds, side, mayorYields, false));
    console.log(`  ${tier}   | ${(mayorYields ? 'lets it pass' : 'speaks through it').padEnd(17)} | ${cells.map((r) => cell(r, true)).join('| ')}`);
  }
}
