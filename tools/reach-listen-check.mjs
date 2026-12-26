#!/usr/bin/env node
// The same trap can be read by ear, or by holding at the edge until the
// hand recognises the next opening. Run against Vite with node --import tsx.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { launch } from './browser.mjs';
import { bringOne } from './reach-hand.mjs';
import { fingerOn, middle, minutes, SAVE, searchTour } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

async function keyboard({ page, open, resume, read, collected, shot }) {
  const search = await open('hardware', 'springbin', { day: 6 });
  const wait = page.locator('.reach-wait');
  const edge = page.locator('.reach-rest');
  assert.equal(await edge.isVisible(), false);
  await page.locator('.salvage-hint').click();
  await edge.waitFor();
  assert.equal((await read()).paidSearch, undefined, 'finding the waiting edge is free');
  await wait.click();
  assert.equal(await wait.getAttribute('aria-pressed'), 'true');
  await wait.press('Enter');
  assert.equal(await wait.getAttribute('aria-pressed'), 'false');
  await wait.focus();
  await page.keyboard.down('Space');
  await page.locator('.reach-listening').waitFor();
  assert.ok(await edge.isVisible(), 'the lip stays marked through the blows');
  await shot('listening');
  await page.keyboard.up('Space');
  assert.equal(await wait.getAttribute('aria-pressed'), 'true');
  await page.locator('.reach-listening').waitFor({ state: 'detached' });
  assert.equal((await read()).paidSearch.move.trips, 0);

  await page.keyboard.down('Space');
  await page.locator('.reach-listening').waitFor();
  await page.locator('.reach-opening').waitFor();
  await page.keyboard.press('ArrowLeft');
  await page.locator('.reach-scene[data-hand=laden]').waitFor();
  await page.keyboard.up('Space');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).paidSearch?.move.brought === 1, SAVE);
  const first = (await read()).paidSearch;
  assert.deepEqual(first.move, { kind: 'reach', trips: 1, brought: 1 });
  await resume();
  await wait.waitFor();
  assert.equal(await wait.getAttribute('aria-pressed'), 'false');
  assert.deepEqual((await read()).paidSearch, first);
  await bringOne(page);
  assert.equal(await collected(search, 'hardware', 'springbin'), minutes(SEARCH_HOURS));
  console.log('reach: keyboard listening, one grab, resume and a counted round at the original price');
}

async function touch({ page, open, read, shot }) {
  const finger = await fingerOn(page);
  await open('garage', 'workbench');
  const wait = page.locator('.reach-wait');
  const at = await middle(wait);
  await finger.down(at);
  await page.locator('.reach-listening').waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await finger.up();
  await page.locator('.reach-wait[aria-pressed=false]').waitFor();
  assert.equal((await read()).paidSearch.move.trips, 0);

  await finger.down(at);
  await page.locator('.reach-opening').waitFor();
  await shot('opening');
  await page.locator('.reach-opening').waitFor({ state: 'detached' });
  await finger.up();
  assert.equal((await read()).paidSearch.move.trips, 0, 'holding through the opening never enters');
  assert.equal(await wait.getAttribute('aria-pressed'), 'true');
  await wait.tap();
  assert.equal(await wait.getAttribute('aria-pressed'), 'false');
  await finger.down(at);
  await page.locator('.reach-opening').waitFor();
  await finger.move({ x: at.x - 42, y: at.y });
  await page.locator('.reach-scene[data-hand=laden]').waitFor();
  await finger.up();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).paidSearch?.move.brought === 1, SAVE);
  assert.equal((await read()).paidSearch.move.trips, 1);
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.equal((await read()).paidSearch, undefined);
  console.log('reach: blur, missed cue, tap to retreat, deliberate finger slide and Escape');
}

const browser = await launch();
try {
  await Promise.all([searchTour(browser, { url, shots }, 'en', false, keyboard), searchTour(browser, { url, shots }, 'fr', true, touch)]);
} finally { await browser.close(); }
