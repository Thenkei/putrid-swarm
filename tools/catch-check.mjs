#!/usr/bin/env node
// Plays the four catches in the real game with a real mouse, finger and keyboard: the hand closing the moment it is
// told to, what each hand closed on nothing costs, what a reload brings back, and how the third one ends it.
// Run against the Vite dev server: node --import tsx tools/catch-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { CATCH_FUMBLE } from '../src/core/catch.ts';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { launch } from './browser.mjs';
import { fingerOn, middle, minutes, searchTour, spotOf } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

const SCENE = '.catch-scene', BUTTON = '.scene-bench .salvage-piece';
const numbers = text => [...text.matchAll(/\d+/g)].map(([n]) => +n);
/**
 * Waits for the dot to be inside the chalked band, or well out of it, going by the drawing alone. To be caught it has
 * to have just come in, which leaves the press most of the band to land in.
 */
const waitFor = (page, inside) => page.waitForFunction(inside => {
  const dot = document.querySelector('.catch-dot'), band = document.querySelector('.catch-arc path');
  if (!dot?.getAttribute('transform') || dot.getAttribute('display') === 'none') return false;
  const [, x, y] = dot.getAttribute('transform').match(/translate\(([-\d.]+)[ ,]+([-\d.]+)/);
  const at = new DOMPoint(+x, +y), within = band.isPointInFill(at);
  const box = band.getBBox(), far = Math.hypot(at.x - box.x - box.width / 2, at.y - box.y - box.height / 2) > 45;
  const entered = within && window.dotWasOut;
  window.dotWasOut = !within;
  return inside ? entered : far;
}, inside, { polling: 'raf' });
/** The hand is open again, and would close on what comes next. */
const opened = page => page.waitForFunction(() => {
  const [open] = document.querySelectorAll('.catch-scene image[href*="hand-"]');
  return open?.getAttribute('display') !== 'none';
});

/** Closes the hand on a thing with `press`, trying again if this machine was too slow: that is what the free one is for. */
async function take(page, status, press) {
  const [had] = numbers(await status());
  for (let tries = 0; tries < CATCH_FUMBLE.last; tries++) {
    await opened(page);
    await waitFor(page, true);
    await press();
    // The last one takes the board with it.
    const now = await page.locator('.salvage-status').innerText({ timeout: 300 }).catch(() => null);
    if (now === null || numbers(now)[0] > had) return;
  }
  assert.fail(`nothing caught: ${await status()}`);
}
async function miss(page, press) {
  await opened(page);
  await waitFor(page, false);
  await press();
}

async function mouse({ page, read, resume, open, collected, shot, status }) {
  const inPicture = async () => {
    const { x, y } = await middle(page.locator(SCENE));
    await page.mouse.move(x, y);
    // Down only: what counts is the press, not letting go.
    await page.mouse.down();
  };
  const press = async () => { await inPicture(); await page.mouse.up(); };

  // The bicycle: nothing is paid for until the hand closes, and what the hand took survives a reload.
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
  assert.equal(await page.locator('.catch-things image').count(), 1, 'the first letter is gone');
  await take(page, status, press);
  let spent = await collected(bicycle, 'post', 'bicycle');
  assert.ok(spent === minutes(SEARCH_HOURS) || spent === minutes(SEARCH_HOURS) + CATCH_FUMBLE.minutesPerGrab, `${spent} minutes`);
  console.log(`letters: both out of the spokes by mouse through a reload, ${spent} minutes`);

  // The chairs, on the narrowest band. The first empty hand is free, the second costs, the third brings the pile down.
  const chairs = await open('townhall', 'chairs', { day: 6 });
  const lost = async () => minutes(chairs.game.hoursLeft - (await read()).hoursLeft);
  await opened(page);
  await waitFor(page, false);
  await inPicture();
  assert.deepEqual(numbers(await status()).slice(0, 4), [0, 2, 1, CATCH_FUMBLE.last], 'it closes as the button goes down');
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.up();
  assert.deepEqual(numbers(await status()).slice(0, 4), [0, 2, 1, CATCH_FUMBLE.last], 'a second tap closes no other hand');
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
  console.log('chairs: one empty hand forgiven, one paid for, the third brings them down');
}

async function keyboard({ page, open, collected, read, status, shot }) {
  const press = key => async () => { await page.locator(BUTTON).focus(); await page.keyboard.press(key); };
  for (const [id, key, stroke] of [['shed', 'toolwall', 'Enter'], ['grocery', 'trolley', 'Space']]) {
    const visit = await open(id, key);
    await take(page, status, press(stroke));
    await shot(key);
    await take(page, status, press(stroke));
    await collected(visit, id, key);
    console.log(`${key}: caught by keyboard`);
  }
  // Escape after a first catch: no search, nothing taken.
  await open('shed', 'toolwall');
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
  await take(page, status, press);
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
