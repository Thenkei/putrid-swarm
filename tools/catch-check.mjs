#!/usr/bin/env node
// Plays the four catches in the real game with a real mouse, finger and keyboard: each thing taken the moment it is
// pressed for, what a press for nothing costs, what a reload brings back, and how the third one ends it.
// Run against the Vite dev server: node --import tsx tools/catch-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { CATCH_FUMBLE } from '../src/core/catch.ts';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { launch } from './browser.mjs';
import { fingerOn, middle, minutes, searchTour, spotOf } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

const SCENE = '.catch-scene', BUTTON = '.catch-take', AIM = '.catch-aim';
const numbers = text => [...text.matchAll(/\d+/g)].map(([n]) => +n);
/**
 * Waits for the dot to be inside the chalked band, or well out of it, going by the drawing alone, and stops the game
 * there, between two frames: the press then lands on what is shown, however long this machine takes to send it.
 */
async function stopWhen(page, inside) {
  await page.evaluate(() => {
    if (window.goOn) return;
    const next = window.requestAnimationFrame.bind(window), held = [];
    let stopped = false;
    window.requestAnimationFrame = frame => next(now => { if (stopped) held.push(frame); else frame(now); });
    window.stopHere = () => { stopped = true; };
    window.goOn = () => { stopped = false; held.splice(0).forEach(frame => next(frame)); };
    // Let the already scheduled frame run once. Every subsequent frame then goes through the hold.
    return new Promise(resolve => next(() => resolve()));
  });
  await page.waitForFunction(inside => {
    const dot = document.querySelector('.catch-dot'), band = document.querySelector('.catch-arc path');
    // While the arc is lit by a press, no other one counts.
    if (!dot?.getAttribute('transform') || dot.getAttribute('display') === 'none' || document.querySelector('.catch-shut')) return false;
    const [, x, y] = dot.getAttribute('transform').match(/translate\(([-\d.]+)[ ,]+([-\d.]+)/);
    const at = new DOMPoint(+x, +y), box = band.getBBox();
    const there = inside ? band.isPointInFill(at) && document.querySelector('.catch-ready') !== null : Math.hypot(at.x - box.x - box.width / 2, at.y - box.y - box.height / 2) > 45;
    if (there) window.stopHere();
    return there;
  }, inside, { polling: 'raf' });
}
const goOn = page => page.evaluate(() => window.goOn());

/** Wait for the onset, not the last frame of an already visible cue. */
async function brace(page, down) {
  await page.waitForFunction(() => !document.querySelector('.catch-braceable'));
  await page.waitForFunction(() => document.querySelector('.catch-braceable'));
  await down();
  assert.equal(await page.locator('.catch-braced').count(), 1);
}

/** Takes a thing, or nothing, with `press`: a real one, on what the screen shows at that moment. */
async function take(page, status, press) {
  const [had, all] = numbers(await status());
  await stopWhen(page, true);
  await press();
  // The last one takes the board with it: at once where nothing is animated.
  if (had + 1 < all) assert.equal(numbers(await status())[0], had + 1, `caught: ${await status()}`);
  await goOn(page);
  if (had + 1 === all) await page.locator(SCENE).waitFor({ state: 'detached' });
}
async function miss(page, press) {
  await stopWhen(page, false);
  await press();
  await goOn(page);
}

async function mouse({ page, read, resume, open, collected, shot, status }) {
  const inPicture = async () => {
    const { x, y } = await middle(page.locator(SCENE));
    await page.mouse.move(x, y);
    // Down only: what counts is the press, not letting go.
    await page.mouse.down();
  };
  const press = async () => { await inPicture(); await page.mouse.up(); };

  // The bicycle: nothing is paid for until the first press, and what was taken survives a reload.
  const bicycle = await open('post', 'bicycle');
  await page.waitForTimeout(600);
  assert.equal((await read()).paidSearch, undefined);
  assert.deepEqual(numbers(await status()), [0, 2]);
  await shot('letters');
  await take(page, status, press);
  await shot('letters-taken');
  const { move } = (await read()).paidSearch;
  assert.equal(move.caught, 1);
  await resume();
  await page.locator(SCENE).waitFor();
  assert.deepEqual(numbers(await status()).slice(0, 2), [1, 2]);
  assert.equal(await page.locator('.catch-things image').count(), 1, 'the first letter is out of the spokes');
  assert.equal(await page.locator('.catch-kept image').count(), 1, 'and still in the bag');
  const pinch = page.locator('.catch-pinch');
  assert.equal(await pinch.isVisible(), false);
  await page.locator('.salvage-hint').click();
  await pinch.waitFor();
  const support = await middle(pinch);
  await page.mouse.move(support.x, support.y);
  await brace(page, () => page.mouse.down());
  assert.equal(await pinch.isVisible(), false, 'the chalk clears as the brake is held');
  await take(page, status, () => page.mouse.up());
  assert.equal(await collected(bicycle, 'post', 'bicycle'), minutes(SEARCH_HOURS));
  console.log('letters: both out of the spokes by mouse, through a reload');

  // Keep the pointer on the arc. A cancelled secondary grip neither
  // spends a miss nor grabs on the eventual mouse-up.
  const wheel = await open('grocery', 'trolley', { day: 6 });
  const target = await middle(page.locator('.catch-arc'));
  const right = { button: 'right' };
  await page.mouse.move(target.x, target.y);
  await page.mouse.down(right);
  assert.equal(await page.locator(AIM).getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  await page.mouse.up(right);
  assert.equal(await page.locator(AIM).getAttribute('aria-pressed'), 'false');
  assert.deepEqual(numbers(await status()), [0, 2]);
  await brace(page, () => page.mouse.down(right));
  await take(page, status, async () => {
    await page.mouse.up(right);
    assert.ok(await page.locator('.catch-grip').isVisible());
    await shot('wheel-contact');
  });
  assert.deepEqual((await read()).paidSearch.move, { kind: 'timing', caught: 1, empty: 0 });
  await take(page, status, press);
  assert.equal(await collected(wheel, 'grocery', 'trolley'), minutes(SEARCH_HOURS));
  console.log('wheel: cancelled a right grip, then braked on the painting and caught with either button');

  // The chairs, on the narrowest band. The first press for nothing is free, the second costs, the third brings the pile down.
  const chairs = await open('townhall', 'chairs', { day: 6 });
  const lost = async () => minutes(chairs.game.hoursLeft - (await read()).hoursLeft);
  await stopWhen(page, false);
  await inPicture();
  assert.deepEqual(numbers(await status()).slice(0, 4), [0, 2, 1, CATCH_FUMBLE.last], 'it counts as the button goes down');
  assert.equal(await page.locator('.catch-shut.catch-missed').count(), 1);
  assert.ok(await page.locator('.catch-trail').evaluate(path => path.getTotalLength() > 10), 'the miss is chalked back to the arc');
  assert.ok(await page.locator('.catch-heading').isVisible());
  assert.ok(await page.locator('.catch-edge-mark').isVisible());
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.up();
  assert.deepEqual(numbers(await status()).slice(0, 4), [0, 2, 1, CATCH_FUMBLE.last], 'a second tap counts for nothing more');
  await goOn(page);
  assert.equal(await lost(), minutes(SEARCH_HOURS));
  await shot('chairs-missed');
  await miss(page, press);
  assert.equal(await lost(), minutes(SEARCH_HOURS) + CATCH_FUMBLE.minutesPerGrab);
  assert.deepEqual((await read()).paidSearch.move, { kind: 'timing', caught: 0, empty: 2 });
  await resume();
  await page.locator(SCENE).waitFor();
  assert.deepEqual(numbers(await status()).slice(0, 4), [0, 2, 2, CATCH_FUMBLE.last]);
  await miss(page, press);
  await page.locator('.search-review').waitFor();
  assert.equal(await lost(), minutes(SEARCH_HOURS) + CATCH_FUMBLE.minutesPerGrab, 'the last one costs no more');
  await page.locator('.review-inspect').click();
  await page.locator('.attempt-frozen').waitFor();
  assert.equal(await page.locator('.salvage-board button:enabled').count(), 0);
  await shot('chairs-down');
  console.log('chairs: one miss forgiven, one paid for, the third brings them down');
}

async function keyboard({ page, open, collected, read, status, shot, resume }) {
  const press = key => () => page.keyboard.press(key);
  for (const [id, key, stroke] of [['shed', 'toolwall', 'Enter'], ['grocery', 'trolley', 'Space']]) {
    const visit = await open(id, key);
    await page.locator(BUTTON).focus();
    await take(page, status, press(stroke));
    await shot(key);
    await take(page, status, press(stroke));
    await collected(visit, id, key);
    console.log(`${key}: caught by keyboard`);
  }
  // Looking away while aiming never spends a miss. Letting go in the arc takes one item.
  await open('shed', 'toolwall');
  await page.locator(AIM).focus();
  await page.keyboard.down('Space');
  assert.equal(await page.locator(AIM).getAttribute('aria-pressed'), 'true');
  await page.locator(BUTTON).focus();
  await page.keyboard.up('Space');
  assert.equal(await page.locator(AIM).getAttribute('aria-pressed'), 'false');
  const started = await read();
  assert.deepEqual(started.paidSearch.move, { kind: 'start' });
  await resume();
  await page.locator(SCENE).waitFor();
  assert.equal((await read()).hoursLeft, started.hoursLeft);
  assert.deepEqual(numbers(await status()), [0, 2]);
  await page.locator(AIM).focus();
  await brace(page, () => page.keyboard.down('Space'));
  await take(page, status, () => page.keyboard.up('Space'));
  assert.deepEqual((await read()).paidSearch.move, {kind: 'timing', caught: 1, empty: 0});
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  console.log('aim: cancelled on blur and caught on release');
  // Escape after a first catch: no search, nothing taken.
  await open('shed', 'toolwall');
  await page.locator(BUTTON).focus();
  await take(page, status, press('Enter'));
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.deepEqual((await read()).locations.shed.searched, []);
  console.log('toolwall: Escape leaves it hanging');
}

async function phone({ page, open, collected, read, status, shot }) {
  const finger = await fingerOn(page);
  const press = async () => {
    await finger.down(await middle(page.locator(SCENE)));
    await finger.up();
  };
  const visit = await open('post', 'bicycle');
  await shot('letters');
  await page.waitForFunction(() => document.querySelector('.catch-entry[display="inline"]') && !document.querySelector('.catch-ready'));
  assert.equal((await read()).paidSearch, undefined, 'watching an approach costs nothing');
  const button = await middle(page.locator(AIM));
  await brace(page, () => finger.down(button));
  assert.equal(await page.locator(AIM).getAttribute('aria-pressed'), 'true');
  await take(page, status, () => finger.up());
  await take(page, status, press);
  await collected(visit, 'post', 'bicycle');
  assert.deepEqual((await read()).locations.post.searched, [spotOf('post', 'bicycle')]);
  // Lifting the finger that won it must not open whatever lies behind the board.
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.salvage-case').count(), 0);
  console.log('phone: letters caught by finger');
}

const browser = await launch();
try {
  await Promise.all([
    searchTour(browser, { url, shots }, 'en', false, mouse), searchTour(browser, { url, shots }, 'fr', false, keyboard),
    searchTour(browser, { url, shots }, 'fr', true, phone),
  ]);
} finally { await browser.close(); }
console.log('Four catches made by mouse, finger and keyboard.');
