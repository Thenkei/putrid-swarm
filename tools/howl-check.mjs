#!/usr/bin/env node
// Plays the howl in the real game with a real mouse, finger and keyboard: the quiet place found and kept, what looking
// away and reloading leave, what a head costs, and that nothing goes on howling once the board is gone.
// Run against the Vite dev server: node --import tsx tools/howl-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { Howl, HOWL, HOWL_FUMBLE, ROOM } from '../src/core/howl.ts';
import { launch } from './browser.mjs';
import { fingerOn, minutes, searchTour, spotOf } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

const SCENE = '.howl-scene';
const numbers = text => [...text.matchAll(/\d+/g)].map(([n]) => +n);
/** Where the mic is, in the room's own units, and where a place of the room is on the page. */
const micAt = page => page.evaluate(() => {
  const [, x, y] = document.querySelector('.howl-hush').parentNode.getAttribute('transform').match(/translate\(([-\d.]+)[ ,]+([-\d.]+)/);
  return { x: +x - 160, y: +y - 76 };
});
/** It has some weight: it follows a quick hand from behind. */
const micComes = async (page, { x, y }) => {
  for (let tries = 0; ; tries++) {
    const mic = await micAt(page);
    if (Math.hypot(mic.x - x, mic.y - y) < 6) return mic;
    assert.ok(tries < 30, `the mic comes to ${x}, ${y}, and is at ${JSON.stringify(mic)}`);
    await page.waitForTimeout(50);
  }
};
const onPage = page => ({ x, y }) => page.evaluate(({ x, y }) => {
  const at = new DOMPoint(160 + x, 76 + y).matrixTransform(document.querySelector('.howl-scene').getScreenCTM());
  return { x: at.x, y: at.y };
}, { x, y });
/** Keeps track of how loud the howl is asked to be, as the tours play with the sound off. */
const listen = page => page.evaluate(async () => {
  // By the address the game loaded it from: once a file has been edited, Vite serves a second copy under the plain one.
  const { audio } = await import(performance.getEntriesByType('resource').map(({ name }) => name).find(name => name.includes('/src/engine/audio.ts')));
  const hum = audio.hum.bind(audio);
  audio.hum = (name, level, pitch) => {
    if (name === 'pa_howl') window.howling = level;
    hum(name, level, pitch);
  };
});
const howling = page => page.evaluate(() => window.howling);

/** Where a note is quiet so many seconds after it began: the same deal, left to drift with nobody listening. */
function quietAt({ tuning, rng }, dead, seconds) {
  const howl = new Howl(rng(), tuning.howl);
  howl.resume(dead, 0);
  howl.noise = -Infinity;
  howl.update(seconds);
  return howl.quiet;
}

/**
 * Keeps `window.ringing`: how long the note being heard has been ringing, in the game's own seconds. Its clock only
 * runs with the mic in hand, and runs slow when frames come late (`MAX_FRAME` in src/engine/app.ts).
 */
const clock = page => page.evaluate(longest => {
  let last = performance.now(), note;
  window.ringing = 0;
  const tick = now => {
    const heard = document.querySelector('.salvage-status')?.textContent.match(/\d+/)[0];
    if (heard === undefined) return;
    if (heard !== note) [note, window.ringing] = [heard, 0];
    else if (document.querySelector('.howl-grip.held')) window.ringing += Math.min(longest, Math.max(0, now - last) / 1000);
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, .1);

/** Kills one note, keeping the mic on its quiet place with `to`. That it can be found by ear is for tests/howl.test.ts to show. */
async function silence(page, visit, dead, to) {
  const look = () => page.evaluate(({ scene, dead }) => ({
    heard: document.querySelector(scene) !== null && Number(document.querySelector('.salvage-status').textContent.match(/\d+/)[0]) === dead,
    ringing: window.ringing,
  }), { scene: SCENE, dead });
  for (const began = Date.now(); ;) {
    const { heard, ringing } = await look();
    if (!heard) return;
    assert.ok(ringing < 15 && Date.now() - began < 60_000, `note ${dead} dies`);
    // The last one takes the board with it, perhaps between a look and a move.
    await to(quietAt(visit, dead, ringing)).catch(async error => { if ((await look()).heard) throw error; });
    await page.waitForTimeout(80);
  }
}

async function mouse({ page, read, resume, open, collected, shot, status }) {
  const place = onPage(page);
  const to = async at => { const { x, y } = await place(at); await page.mouse.move(x, y, { steps: 3 }); };
  const visit = await open('townhall', 'pa');
  await listen(page);
  await clock(page);

  // Nobody has touched it yet: no time passes and nothing is paid for.
  await page.waitForTimeout(500);
  assert.equal(numbers(await status())[2], 0);
  assert.equal((await read()).paidSearch, undefined);

  // Pressed once, the mic follows the mouse, button up.
  await to({ x: 20, y: 40 });
  await page.mouse.down();
  await page.waitForFunction(() => document.querySelector('.howl-guard')?.getAttribute('opacity') === '1.00');
  await page.waitForFunction(() => document.querySelector('.howl-cue')?.getAttribute('opacity') === '1.00');
  await shot('howl-listen');
  await page.mouse.up();
  await to({ x: 120, y: 20 });
  const followed = await micComes(page, { x: 120, y: 20 });
  assert.ok(await howling(page) > 0);
  assert.equal((await read()).paidSearch.move.kind, 'howl');

  // Looking away puts it down: the street hears nothing more until it is taken again.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await howling(page), 0);
  const waiting = await status();
  await page.waitForTimeout(1200);
  assert.equal(await status(), waiting);
  await page.mouse.move(5, 5);
  await micComes(page, followed);

  // One note, then a reload: it is dead for good, and so are the heads that had turned.
  await to(followed);
  await page.mouse.down();
  // Sweep beyond the first quiet patch. The destination shows exactly
  // where the hand is pulling. Lifting in silence brakes the mic there.
  await to({ x: ROOM.width, y: 20 });
  await page.waitForFunction(() => Number(document.querySelector('.howl-sweep')?.getAttribute('opacity')) > 0);
  const marker = await page.locator('.howl-sweep').evaluate(n => {
    const { e, f } = n.transform.baseVal.getItem(0).matrix;
    return { x: e - 160, y: f - 76 };
  });
  assert.ok(Math.hypot(marker.x - ROOM.width, marker.y - 20) < 2);
  await shot('howl-sweep');
  // Don't encode a screenshot between the cue and the lift. The hand
  // keeps sweeping while Chrome is painting on a busy machine.
  await page.waitForFunction(() => Number(document.querySelector('.howl-pocket')?.getAttribute('opacity')) > .7);
  await page.mouse.up();
  assert.equal(Number(await page.locator('.howl-sweep').getAttribute('opacity')), 0);
  const stopped = await micAt(page);
  await page.waitForTimeout(170);
  assert.ok(Math.abs((await micAt(page)).x - stopped.x) < 3, 'a released mic brakes in the quiet');
  await shot('howl-pocket');
  await silence(page, visit, 0, to);
  await shot('howl');
  const { move } = (await read()).paidSearch;
  assert.equal(move.dead, 1);
  await resume();
  await page.locator(SCENE).waitFor();
  await clock(page);
  assert.deepEqual(numbers(await status()).slice(0, 3), [1, visit.tuning.howl.notes, move.heads]);
  await to(ROOM.start);
  await page.mouse.down();
  await page.mouse.up();
  for (let dead = 1; dead < visit.tuning.howl.notes; dead++) await silence(page, visit, dead, to);
  const spent = await collected(visit, 'townhall', 'pa');
  assert.ok(spent >= minutes(SEARCH_HOURS) && spent <= minutes(SEARCH_HOURS) + (HOWL.heads - 1 - HOWL_FUMBLE.freeHeads) * HOWL_FUMBLE.minutesPerHead, `${spent} minutes`);
  console.log(`howl: silenced by mouse through a reload, ${spent} minutes in all`);

  // Left to howl. Two heads are forgiven, the next two are five minutes each, the fifth ends it.
  const lost = await open('townhall', 'pa', { day: 6 });
  await listen(page);
  await page.locator('.howl-grip').click();
  await page.locator('.howl-warning.urgent').waitFor();
  assert.equal(numbers(await status())[2], 0, 'the wall warns before the first head turns');
  await page.waitForFunction(() => /\b4\b[^·]*·/.test(document.querySelector('.salvage-status')?.textContent.split('·').slice(1).join('·') ?? ''));
  assert.equal(minutes(lost.game.hoursLeft - (await read()).hoursLeft), minutes(SEARCH_HOURS) + 2 * HOWL_FUMBLE.minutesPerHead);
  await shot('howl-turned');
  await page.locator('.search-review').waitFor();
  assert.equal(await howling(page), 0);
  await page.locator('.review-inspect').click();
  await page.locator('.attempt-frozen').waitFor();
  assert.equal(await page.locator('.salvage-board button:enabled').count(), 0);
  await shot('howl-found');
  console.log('howl: five heads end it, two of them paid for');
}

async function keyboard({ page, read, open, collected }) {
  // On both keyboard layouts, typing '?' can start with the echo key.
  await open('townhall', 'pa');
  await page.locator('.howl-grip').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.down('Shift');
  await page.locator('.howl-returning').waitFor();
  await page.keyboard.press('?');
  await page.keyboard.up('Shift');
  await page.locator('.salvage-note').waitFor();
  assert.equal(await page.locator('.howl-diverted').count(), 0, 'looking for help cannot spend the echo');
  assert.equal(await page.locator('.howl-grip:focus').count(), 1);
  await page.keyboard.press('Escape');

  const visit = await open('townhall', 'pa');
  await clock(page);
  await page.locator('.howl-grip').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal((await read()).paidSearch, undefined, 'an arrow moves nothing before the mic is taken');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => document.querySelector('.howl-guard')?.getAttribute('opacity') === '1.00');
  assert.equal((await read()).paidSearch.move.kind, 'howl');
  await page.keyboard.up('Space');
  const { x } = await micAt(page);
  await page.keyboard.down('Shift');
  await page.waitForFunction(() => document.querySelector('.howl-guard')?.getAttribute('opacity') === '1.00');
  await page.locator('.howl-returning').waitFor();
  const attention = () => page.locator('.howl-alert').evaluate(node => parseFloat(node.getAttribute('stroke-dasharray')));
  const before = await attention();
  await page.keyboard.up('Shift');
  await page.locator('.howl-diverted').waitFor();
  await page.waitForFunction(before => parseFloat(document.querySelector('.howl-alert').getAttribute('stroke-dasharray')) < before, before);
  assert.equal((await read()).paidSearch.move.heads, 0, 'throwing the echo calms the listener without turning a head');
  await page.waitForFunction(() => document.querySelector('.howl-guard')?.getAttribute('opacity') === '0.00');
  await page.keyboard.down('ArrowRight');
  // Wait on the game's clamped movement, not the wall clock on a busy machine.
  await page.waitForFunction(start => {
    const mic = document.querySelector('.howl-hush')?.parentNode.getAttribute('transform').match(/translate\(([-\d.]+)/);
    return mic && Number(mic[1]) - 160 > start + 15;
  }, x);
  await page.keyboard.up('ArrowRight');
  assert.ok((await micAt(page)).x > x + 10, 'the arrows move it');
  // The rest is held down inside the page, frame by frame: a busy machine can leave a real key down too long.
  const to = at => page.evaluate(at => new Promise(done => {
    const grip = document.querySelector('.howl-grip'), down = new Set();
    const press = (type, key) => grip.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    const step = () => {
      const mic = document.querySelector('.howl-hush')?.parentNode.getAttribute('transform').match(/translate\(([-\d.]+)[ ,]+([-\d.]+)/);
      const wanted = [];
      if (mic) {
        const across = at.x - (mic[1] - 160), along = at.y - (mic[2] - 76);
        if (Math.abs(across) > 4) wanted.push(across > 0 ? 'ArrowRight' : 'ArrowLeft');
        if (Math.abs(along) > 4) wanted.push(along > 0 ? 'ArrowDown' : 'ArrowUp');
      }
      for (const key of [...down]) if (!wanted.includes(key)) down.delete(key) && press('keyup', key);
      for (const key of wanted) if (!down.has(key)) down.add(key) && press('keydown', key);
      if (wanted.length) requestAnimationFrame(step);
      else done();
    };
    step();
  }), at);
  for (let dead = 0; dead < visit.tuning.howl.notes; dead++) await silence(page, visit, dead, to);
  await collected(visit, 'townhall', 'pa');
  console.log('howl: silenced by keyboard');

  // Escape in the middle of it: no search, no howl left behind.
  await open('townhall', 'pa');
  await listen(page);
  await page.locator('.howl-grip').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.ok(await howling(page) > 0);
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.deepEqual((await read()).locations.townhall.searched, []);
  assert.equal(await howling(page), 0);
  console.log('howl: Escape leaves nothing howling');
}

async function phone({ page, read, open, collected, shot }) {
  const finger = await fingerOn(page), place = onPage(page);
  const visit = await open('townhall', 'pa');
  await clock(page);
  const scrolled = () => page.evaluate(() => [...document.querySelectorAll('.scavenge, .scavenge *')].reduce((sum, node) => sum + node.scrollTop, 0));
  const still = await scrolled();

  // A finger pushes the mic from beside it, and the mic stays when the finger lifts.
  let at = await place({ x: 60, y: 60 });
  await finger.down(at);
  assert.ok((await micAt(page)).x < 5, 'it does not jump under the finger');
  // One point moves the mic and another covers its grille. The cover
  // alone releases the echo, even with the steering finger still down.
  const grip = await page.locator('.howl-grip').boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.locator('.howl-returning').waitFor();
  await page.mouse.up();
  await page.locator('.howl-diverted').waitFor();
  assert.equal(Number(await page.locator('.howl-guard').getAttribute('opacity')), 0);
  await finger.move(await place({ x: 90, y: 60 }));
  await micComes(page, { x: 30, y: ROOM.start.y });
  await finger.up();
  await shot('howl-diverted');
  const to = async goal => {
    const mic = await micAt(page);
    // Let the last note die without starting a new touch just as the real room comes back.
    if (Math.hypot(goal.x - mic.x, goal.y - mic.y) < visit.tuning.howl.quiet / 2) return;
    const from = await place(mic), there = await place({ x: Math.min(ROOM.width, Math.max(0, goal.x)), y: Math.min(ROOM.height, Math.max(0, goal.y)) });
    at = await place({ x: ROOM.width / 2, y: ROOM.height / 2 });
    const end = { x: at.x + there.x - from.x, y: at.y + there.y - from.y };
    await finger.down(at);
    for (let step = 1; step <= 4; step++) await finger.move({ x: at.x + (end.x - at.x) * step / 4, y: at.y + (end.y - at.y) * step / 4 });
    await finger.up();
  };
  await to({ x: 200, y: 30 });
  await micComes(page, { x: 200, y: 30 });
  await shot('howl');
  for (let dead = 0; dead < visit.tuning.howl.notes; dead++) await silence(page, visit, dead, to);
  assert.equal(await scrolled(), still, 'the sheet does not scroll under the finger');
  await collected(visit, 'townhall', 'pa');
  assert.deepEqual((await read()).locations.townhall.searched, [spotOf('townhall', 'pa')]);
  // The same echo still works one-handed on the smallest board.
  await page.setViewportSize({ width: 320, height: 568 });
  await open('townhall', 'pa');
  await finger.down(await place({ x: 60, y: 60 }));
  await page.locator('.howl-returning').waitFor();
  await finger.up();
  await page.locator('.howl-diverted').waitFor();
  await shot('howl-one-hand');
  console.log('phone: silenced by finger');
}

const browser = await launch();
try {
  await Promise.all([
    searchTour(browser, { url, shots }, 'en', false, mouse), searchTour(browser, { url, shots }, 'fr', false, keyboard),
    searchTour(browser, { url, shots }, 'fr', true, phone),
  ]);
} finally { await browser.close(); }
console.log('Howls silenced by mouse, finger and keyboard.');
