#!/usr/bin/env node
// Checks that the game keeps its frame rate where it is hardest to: the yard turned and zoomed under the pointer, the
// night the whole gate comes in, the full moon played over a live yard, the dawn and its report, the drive home. Only frames that are seen
// count: what is painted behind the black screen between two scenes is reported apart.
//   node tools/frame-check.mjs [baseUrl]
//   PS_CPU=4 slows the processor down by that much: the figures are then printed without being judged.
//   PS_ONLY=morning,drive plays these scenes only.
//   PS_TRIES=3 is how often a scene is played before it is said to fail. The best try counts: what the rest of the
//   machine does can only make a try look worse.
import { chromium } from 'playwright-core';

const URL = process.argv[2] ?? process.env.PS_URL ?? 'http://localhost:5173/';
const CPU = Number(process.env.PS_CPU ?? 1);
const TRIES = Number(process.env.PS_TRIES ?? 3);
/** Beyond this a frame was missed on a 60 Hz screen. */
const LATE_MS = 25;
/** What a machine that is doing nothing else must hold. */
const LIMITS = { latePercent: 4, longestMs: 120 };

const launch = () => chromium.launch({
  channel: 'chrome', headless: true,
  // The real graphics card: in software every full-screen blend costs far more than it does for a player.
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required'],
});
const browser = await launch();

/**
 * Waits until the machine itself keeps the rate, which an empty page in another browser tells. This witness is only
 * watched before a scene, never during it: a game that holds the whole display up slows its witness down as well,
 * and would be excused by it. The music did just that, whenever an <audio> element started it (engine/track.ts).
 */
async function calm() {
  const witness = await launch();
  const page = await witness.newPage();
  await page.setContent('<canvas width="1280" height="720"></canvas>');
  const steady = await page.evaluate(late => new Promise(resolve => {
    const ctx = document.querySelector('canvas').getContext('2d'), start = performance.now();
    let last = start, since = start, hue = 0;
    const frame = now => {
      if (now - last > late) since = now;
      last = now;
      ctx.fillStyle = `hsl(${hue++ % 360} 40% 30%)`;
      ctx.fillRect(0, 0, 1280, 720);
      if (now - since > 6000) resolve(true);
      else if (now - start > 60000) resolve(false);
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), LATE_MS);
  await witness.close();
  if (!steady) console.error('The machine is busy: even an empty page misses frames. The figures below are worse than the game.');
}

async function play(scenario) {
  const page = await browser.newPage({ viewport: { width: 1470, height: 830 }, deviceScaleFactor: Number(process.env.PS_SCALE ?? 2) });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('putrid-swarm.warned', '1');
    localStorage.setItem('putrid-swarm.coach', '1');
  });
  await page.goto(URL);
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await calm();
  if (CPU > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const frames = await page.evaluate(async scenario => {
    const [game, op, flow] = await Promise.all([import('/src/core/game.ts'), import('/tests/operator.ts'), import('/src/scenes/flow.ts')]);
    const app = window.__app;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const frames = [];
    let last = 0, measuring = true;
    const tick = app.tick.bind(app);
    app.tick = dt => {
      const start = performance.now();
      const dark = app.fade > 0 || !!app.pendingScene;
      tick(dt);
      if (measuring && last) frames.push({ gap: start - last, work: performance.now() - start, dark });
      last = measuring ? start : 0;
    };
    const press = code => {
      for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(-1).toLowerCase() }));
    };
    const arrived = async () => {
      await sleep(400);
      while (app.pendingScene || app.fade > 0) await sleep(30);
    };
    // The pointer wanders over the whole picture: what lies under it is found out at every move.
    const point = i => {
      const box = app.canvas.getBoundingClientRect();
      const x = box.left + box.width * (.5 + .42 * Math.cos(i * .06)), y = box.top + box.height * (.5 + .4 * Math.sin(i * .083));
      app.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: -1, bubbles: true }));
      return { clientX: x, clientY: y };
    };
    const start = { ...op.layout(game.newGame(42), 5), hoursLeft: 6 };

    if (scenario === 'yard') {
      app.state = { ...start, day: 3 };
      flow.goDay(app);
      await arrived();
      for (let i = 0; i < 600; i++) {
        const at = point(i);
        if (i % 60 === 30) app.canvas.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: i % 120 < 60 ? -120 : 120, bubbles: true, cancelable: true }));
        if (i % 150 === 100) press('KeyR');
        await sleep(16);
      }
    } else if (scenario === 'drive') {
      app.state = { ...start, day: 3 };
      flow.goTravel(app, { plate: 'plate_return', title: '', sub: '', next: () => flow.goDay(app) });
      await arrived();
      await sleep(8000);
    } else {
      // [night, the second it is joined at]: it is wound forward out of sight, then played at its own pace.
      const [day, from] = { crowd: [5, 112], moon: [6, 44], morning: [5, Infinity] }[scenario];
      const night = game.startNight({ ...start, day });
      if (!night.ok) throw new Error(JSON.stringify(night));
      app.state = night.value;
      flow.goNight(app);
      await arrived();
      const { sim } = app.scene;
      measuring = false;
      // What the last step has to say is left to the scene: it ends the night on being told that it is over.
      while (sim.time < from && sim.outcome === 'ongoing') { sim.drainEvents(); op.operate(sim); sim.step(1 / 60); }
      await sleep(1500);
      measuring = true;
      if (scenario === 'morning') {
        // The sun comes up, then the scene goes to its report by itself. There is no tape in it: a night wound forward
        // out of sight is not recorded.
        for (let waited = 0; !document.querySelector('.morning-layout'); waited += 100) {
          if (waited > 15000) throw new Error(`No morning after a night that ended ${sim.outcome}`);
          await sleep(100);
        }
        await arrived();
        await sleep(3000);
        const links = [...document.querySelectorAll('.morning-door-link, .morning-device-link')].filter(link => !link.disabled);
        if (!links.length) throw new Error('The report offers nothing to inspect');
        for (let i = 0; i < 8; i++) {
          links[i % links.length].click();
          await sleep(700);
          press('ArrowRight');
          await sleep(700);
        }
      } else for (let i = 0; i < 840; i++) {
        if (i % 3 === 0) op.operate(sim);
        if (i % 180 === 179) press(`Digit${1 + Math.floor(i / 180) % 4}`);
        if (scenario === 'crowd') point(i);
        await sleep(16);
      }
    }
    measuring = false;
    return frames;
  }, scenario);
  await page.close();

  const at = (values, share) => +([...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))] ?? 0).toFixed(1);
  const seen = frames.filter(frame => !frame.dark), gaps = seen.map(frame => frame.gap);
  const result = {
    scenario, frames: seen.length,
    fps: +(1000 * gaps.length / gaps.reduce((sum, gap) => sum + gap, 0)).toFixed(1),
    latePercent: +(100 * gaps.filter(gap => gap > LATE_MS).length / gaps.length).toFixed(2),
    p99Ms: at(gaps, .99), longestMs: at(gaps, 1), workMs: at(seen.map(frame => frame.work), .5),
    longestInTheDarkMs: at(frames.filter(frame => frame.dark).map(frame => frame.gap), 1),
  };
  return { result, errors };
}

/** What is wrong with a try; nothing is asked of a machine that was slowed down on purpose. */
const faults = ({ result, errors }) => [
  ...errors,
  ...(CPU === 1 ? Object.entries(LIMITS).filter(([key, limit]) => result[key] > limit).map(([key, limit]) => `${key} ${result[key]} > ${limit}`) : []),
];

let failed = false;
for (const scenario of process.env.PS_ONLY?.split(',') ?? ['yard', 'crowd', 'moon', 'morning', 'drive']) {
  let best;
  for (let tries = 1; tries <= TRIES; tries++) {
    const attempt = await play(scenario);
    // An error is never bad luck.
    if (!best || attempt.errors.length || (!best.errors.length && attempt.result.latePercent < best.result.latePercent)) best = attempt;
    if (attempt.errors.length || (CPU === 1 && !faults(best).length)) break;
  }
  const broken = faults(best);
  failed ||= broken.length > 0;
  console.log(JSON.stringify(best.result), broken.length ? `FAILED: ${broken.join('; ')}` : 'ok');
}
await browser.close();
process.exitCode = failed ? 1 : 0;
