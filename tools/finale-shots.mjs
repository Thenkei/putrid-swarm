#!/usr/bin/env node
// Dev aid: ends runs on purpose and plays what follows, saving a screenshot at every stage.
//   node tools/finale-shots.mjs <outDir> [desk,late,onearm,dawn,fates,title] [baseUrl]
// PS_LANG=en for English, PS_JAM=soft for the gentle chart (hard by default). The jam is played by reading the chart.
//   desk     a house lost on night 3: the desk, then the end screen
//   late     a house lost on night 5: the desk all the same, and the end screen's sentence for that night
//   onearm   the same with one arm
//   dawn     the seventh night held: the dawn that does not send them home, the song left early (a first
//            record), then played again from the end screen to its last chord (a new record). It is long, and
//            comes in two halves as well: `held`, then `encore`
//   fates    the end screens of the orchard's three deaths, and a run saved as `won` before there was no winning
//   title    the title screen, with its count of endings seen
// Endings and records are kept from one branch to the next (storage is cleared once, at the start), so the
// order of the branches decides which record and which count the screens show.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv[2] ?? 'shots');
const BRANCHES = (process.argv[3] ?? 'desk,late,onearm,dawn,fates,title').split(',').flatMap((branch) => (branch === 'dawn' ? ['held', 'encore'] : branch));
const URL = process.argv[4] ?? process.env.PS_URL ?? 'http://localhost:5173/';
const LANG = process.env.PS_LANG ?? 'fr';
const JAM = process.env.PS_JAM === 'soft' ? 'soft' : 'hard';
mkdirSync(OUT, { recursive: true });

const saves = JSON.parse(execFileSync('npx', ['tsx', 'tools/orchard-saves.ts'], { cwd: ROOT, encoding: 'utf8' }));
const chart = JSON.parse(execFileSync('npx', ['tsx', '-e', `import('./src/core/finale.ts').then((m) => console.log(JSON.stringify(m.chartOf('${JAM}'))))`], { cwd: ROOT, encoding: 'utf8' }));
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: LANG === 'fr' ? 'fr-FR' : 'en-GB' });
// The content warning is said once per browser: these tours are not here to read it.
await page.addInitScript(() => localStorage.setItem('putrid-swarm.warned', '1'));
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  // Between two scenes the screen is black, and on a busy machine it stays so longer than any wait.
  await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1', null, { timeout: 30000 });
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`shot ${name}`);
};
const T =
  LANG === 'fr'
    ? { cont: 'Continuer', night: 'Attendre la nuit', begin: 'Prendre le poste', back: 'Reprendre la veille', encore: 'Rejouer le morceau', menu: 'Menu' }
    : { cont: 'Continue', night: 'Wait for night', begin: 'Take the desk', back: 'Back to the desk', encore: 'Play the song again', menu: 'Menu' };
const CHORD_KEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY'];

let fresh = true;
/** Opens the game on a save. Storage is wiped the first time only: endings and records carry on between branches. */
async function open(save) {
  await page.goto(URL);
  await page.evaluate(
    ([s, lang, jam, wipe]) => {
      if (wipe) localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('putrid-swarm.jam', jam);
      localStorage.setItem('putrid-swarm.save.v1', s);
      localStorage.setItem('putrid-swarm.lang', lang);
      localStorage.setItem('putrid-swarm.sound', 'off');
    },
    [save, LANG, JAM, fresh],
  );
  fresh = false;
  await page.reload();
  await wait(2500);
  await page.getByText(T.cont, { exact: false }).first().click();
}

/** Opens an evening and lets its night run at eight times the speed, until the last scene begins. */
async function night(save) {
  await open(save);
  await wait(1200);
  await page.getByText(T.night, { exact: true }).click();
  await wait(1200);
  await page.getByText(T.begin, { exact: true }).click();
  // Pressed while the evening is still fading out, the key would be lost.
  await page.waitForSelector('.night-desk', { state: 'attached', timeout: 30000 });
  await page.keyboard.press('F4');
  // The night stops for its own sequences and for whoever comes in: leave the one, turn the page of the other, go on.
  const stop = page.getByRole('button', { name: T.back, exact: true }).or(page.locator('.night-beat button')).first();
  for (const limit = Date.now() + 240000; !(await page.locator('.finale').count()); await wait(150)) {
    if (Date.now() > limit) throw new Error('the night never ended');
    if (await stop.count()) await stop.click({ timeout: 1000 }).catch(() => {});
  }
}

/**
 * Plays the chart off the wall clock until `until` seconds (with the sound off the scene's clock is the song's),
 * taking a screenshot when the song passes each of `marks` ({ at, name }).
 */
async function play(start, until, marks = []) {
  let held = null;
  const pending = [...marks];
  for (const note of chart) {
    if (note.time > until) break;
    const due = start + note.time * 1000;
    const lead = due - Date.now() - 70;
    if (lead > 0) await wait(lead);
    if (held !== note.chord) {
      if (held !== null) await page.keyboard.up(CHORD_KEYS[held]);
      await page.keyboard.down(CHORD_KEYS[note.chord]);
      held = note.chord;
    }
    const rest = due - Date.now();
    if (rest > 0) await wait(rest);
    await page.keyboard.press('Space');
    while (pending.length && note.time >= pending[0].at) await shot(pending.shift().name);
  }
  if (held !== null) await page.keyboard.up(CHORD_KEYS[held]);
  const fps = await page.evaluate(() => Math.round((window.__jamMeter.frames / (performance.now() - window.__jamMeter.since)) * 1000));
  console.log(`tally ${await page.locator('.jam-count b').textContent()}, ${await page.locator('.jam-combo').textContent()}, ${fps} frames per second`);
}

/** Waits for the song to start; its clock starts then. */
async function songStarts() {
  await page.locator('.jam-practice .jam-keys button').click();
  await page.waitForSelector('.jam', { state: 'attached', timeout: 20000 });
  // Frames drawn while the song is played: a slow browser misses notes for that reason alone.
  await page.evaluate(() => {
    const meter = { frames: 0, since: performance.now() };
    window.__jamMeter = meter;
    const tick = () => {
      meter.frames++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // The song's own clock, read from the scene on a dev server: seeing the HUD appear is late by a
  // different amount in each browser, and a tenth of a second is the whole of a note's window.
  const started = await page.evaluate(() => {
    const at = window.__app?.scene?.startedAt;
    return typeof at === 'number' && at > 0 ? performance.timeOrigin + at : null;
  });
  return started ?? Date.now();
}

/** Leaves the song once leaving is offered, and waits for the horde. */
async function bowOut(tag) {
  await page.waitForSelector('.jam-out.on', { state: 'attached', timeout: 10000 });
  await shot(`${tag}-offer`);
  await page.keyboard.press('Enter');
  await page.locator('.pause button').last().click();
}

/** The horde, then the end screen, both photographed. */
async function swarmAndEnd(tag) {
  await page.waitForSelector('.finale-swarm', { state: 'attached', timeout: 15000 });
  await wait(1500);
  await shot(`${tag}-swarm`);
  console.log('swarm:', (await page.locator('.finale-swarm').innerText()).replace(/\n+/g, ' | '));
  await wait(6200);
  await shot(`${tag}-swarm-late`);
  await page.waitForFunction(() => document.querySelector('.finale') === null, null, { timeout: 20000 });
  await wait(400);
  await shot(`${tag}-end-early`);
  await wait(1800);
  await shot(`${tag}-end`);
  console.log('end:', (await page.locator('.center-col').innerText()).replace(/\n+/g, ' | '));
}

/** A lost night, whichever it is: the door of the control room gives way, then the end screen. */
async function deskAndEnd(tag, save) {
  await night(save);
  await wait(1200);
  await shot(`${tag}-01-desk-fall`);
  await wait(3000);
  await shot(`${tag}-02-devoured`);
  await wait(2200);
  await shot(`${tag}-03-devoured-late`);
  await page.waitForFunction(() => document.querySelector('.finale') === null, null, { timeout: 15000 });
  await wait(2000);
  await shot(`${tag}-04-end`);
  console.log('end:', (await page.locator('.center-col').innerText()).replace(/\n+/g, ' | '));
}

for (const branch of BRANCHES) {
  if (branch === 'desk') await deskAndEnd('f', saves.doomedEarly);
  if (branch === 'late') await deskAndEnd('g', saves.doomedLate);
  if (branch === 'onearm') await deskAndEnd('h', saves.doomedOneArm);
  if (branch === 'held') {
    await night(saves.lastEvening);
    await wait(1200);
    await shot('d-01-calm');
    await wait(4200);
    await shot('d-02-dissolve');
    await wait(2400);
    await shot('d-03-still');
    await page.waitForSelector('.jam-modes', { state: 'attached', timeout: 15000 });
    await wait(3000);
    await shot('d-04-shed');
    const first = await songStarts();
    await wait(1200);
    await shot('d-05-jam-start');
    // First time round: left as soon as it is offered. That sets the first record.
    await play(first, 31, [{ at: 14, name: 'd-06-jam-line' }]);
    await bowOut('d-07');
    await swarmAndEnd('d-08');
  }
  if (branch === 'encore') {
    const again = page.getByText(T.encore, { exact: true });
    // By itself it has no end screen to start from: a week held long ago opens on one.
    if (!(await again.count())) await open(saves.legacyWon);
    await again.click();
    await page.waitForSelector('.jam-modes', { state: 'attached', timeout: 10000 });
    await wait(2000);
    await shot('d-09-encore-shed');
    await play(await songStarts(), 80, [
      { at: 51.4, name: 'd-10-solo' },
      { at: 64.2, name: 'd-11-solo-peak' },
      { at: 75.4, name: 'd-12-last-chord-coming' },
      { at: 76.9, name: 'd-13-last-chord' },
    ]);
    await swarmAndEnd('d-14');
  }
  if (branch === 'fates') {
    for (const [name, save] of [
      ['throat', saves.fateThroat],
      ['turned', saves.fateTurned],
      ['bled', saves.fateBled],
      ['legacy-won', saves.legacyWon],
    ]) {
      await open(save);
      await wait(2200);
      await shot(`e-${name}`);
      console.log(`${name}:`, (await page.locator('.center-col').innerText()).replace(/\n+/g, ' | '));
    }
  }
  if (branch === 'title') {
    await page.goto(URL);
    await wait(3000);
    await shot('t-title');
    console.log('title:', await page.locator('.crt-endings').innerText().catch(() => '(no count)'));
  }
}
console.log(errors.length ? `console issues:\n${[...new Set(errors)].join('\n')}` : 'no console issues');
await browser.close();
