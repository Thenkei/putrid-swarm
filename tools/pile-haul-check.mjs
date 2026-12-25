#!/usr/bin/env node
// Plays the pile and the haul in the real game: what moving too much costs, what letting go does, and that nothing
// held on to outlives its search. Ends under the wreck, the one haul that cannot be missed twice.
// Run against the Vite dev server: node --import tsx tools/pile-haul-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { LOCATIONS, SEARCH_HOURS } from '../src/core/data/locations.ts';
import { newCampaign, prepareSearch, searchAttemptKey, travelTo } from '../src/core/game.ts';
import { restoreSearch } from '../src/core/search-progress.ts';
import { launch } from './browser.mjs';
import { drawHaul, fillTimberOrder, readHaul } from './timber.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });
const KEY = 'putrid-swarm.save.v1';
const minutes = hours => Math.round(hours * 60);
const spotOf = (id, key) => LOCATIONS[id].spots.findIndex(spot => spot.key === key);

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'en-GB' });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    for (const [name, value] of Object.entries({ lang: 'en', coach: '1', sound: 'off', warned: '1' })) localStorage.setItem(`putrid-swarm.${name}`, value);
  });
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const status = page.locator('.salvage-status');
  const hold = page.locator('.hold-button');
  const open = async (id, key) => {
    const visit = travelTo({ ...newCampaign(11), day: LOCATIONS[id].unlockDay, hoursLeft: 6 }, id, 60);
    assert.ok(visit.ok);
    const game = { ...visit.value.state, encounter: null, outing: { ...visit.value.state.outing, major: true } };
    await page.evaluate(({ key, game }) => localStorage.setItem(key, JSON.stringify(game)), { key: KEY, game });
    await page.reload();
    await page.locator('[data-menu-item=continue]').click();
    await page.locator(`[data-spot="${spotOf(id, key)}"]`).click();
    await page.locator('.salvage-case').waitFor();
    return game;
  };
  const mouse = async () => {
    const box = await hold.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    return { grip: () => page.mouse.down(), release: () => page.mouse.up() };
  };
  await page.goto(url);

  // Loose pieces come away for nothing, until they do not.
  const rack = await open('hardware', 'timber');
  const loose = () => page.evaluate(() => {
    const needed = new Set();
    const add = piece => {
      if (needed.has(piece)) return;
      needed.add(piece);
      for (const above of piece.dataset.under.split(' ').filter(Boolean)) add(document.querySelector(`.stack-piece[data-piece="${above}"]`));
    };
    document.querySelectorAll('.stack-piece.marked:not(:disabled)').forEach(add);
    return [...document.querySelectorAll('.stack-piece:not(:disabled)')].find(piece => !piece.dataset.under && !needed.has(piece))?.dataset.piece ?? null;
  });
  let wasted = 0;
  for (let piece = await loose(); piece !== null; piece = await loose(), wasted++) await page.locator(`.stack-piece[data-piece="${piece}"]`).click();
  assert.ok(wasted >= 2, 'every pile has two loose pieces at least');
  await shot('pile-wasted');
  await fillTimberOrder(page);
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.equal(minutes(rack.hoursLeft - (await read()).hoursLeft), minutes(SEARCH_HOURS) + (wasted - 1) * 5, 'one loose piece is forgiven, each one after it is five minutes');
  console.log(`pile: ${wasted} loose pieces moved, ${(wasted - 1) * 5} minutes lost`);

  // By keyboard alone, from the top of the pile down.
  await open('hardware', 'timber');
  await page.locator('.stack-piece:focus').waitFor();
  for (let press = 0; await page.locator('.scavenge').count(); press++) {
    assert.ok(press < 40, 'the keyboard goes round the pile');
    if (await page.evaluate(() => document.activeElement.dataset.under === '')) await page.keyboard.press('Enter');
    else await page.keyboard.press('Tab');
  }
  assert.deepEqual((await read()).locations.hardware.searched, [spotOf('hardware', 'timber')]);
  console.log('pile: cleared by keyboard');

  // The haul with the mouse, at a steady hand's price.
  const mesh = await open('hardware', 'meshrolls');
  await drawHaul(page, await mouse());
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  const home = await read();
  assert.deepEqual(home.outing.trunk, prepareSearch(mesh, spotOf('hardware', 'meshrolls')).value.graded('clean').state.outing.trunk);
  console.log(`haul: home by mouse, ${minutes(mesh.hoursLeft - home.hoursLeft)} minutes in all`);

  // Looking away lets go, and Escape with the line in hand leaves no search behind it.
  await open('hardware', 'meshrolls');
  let hands = await mouse();
  await hands.grip();
  await page.waitForFunction(() => parseFloat(document.querySelector('.haul-strain').style.width) > 8);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => parseFloat(document.querySelector('.haul-strain').style.width) === 0);
  assert.equal(await page.locator('.hold-button.held').count(), 0, 'nothing pulls while the player looks away');
  await hands.release();
  await hands.grip();
  assert.match(await status.innerText(), /^Pulls: 2 of/);
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  await hands.release();
  const left = await read();
  assert.equal(left.paidSearch, undefined, 'the search put down stays down');
  assert.deepEqual(left.locations.hardware.searched, []);
  console.log('haul: let go on blur, and Escape with the line in hand');

  // Holding on snaps it. The key is still down when the results come, and is no longer a pull.
  await open('post', 'string');
  await hold.focus();
  await page.keyboard.down('Space');
  await page.locator('.search-review').waitFor();
  const snapped = await read();
  await page.keyboard.up('Space');
  await page.waitForTimeout(120);
  assert.deepEqual(await read(), snapped);
  assert.equal(snapped.paidSearch, undefined);
  await page.locator('.review-inspect').click();
  assert.equal(await page.locator('.salvage-board button:enabled').count(), 0);
  await shot('haul-snapped');
  console.log('haul: snapped for whoever just holds on');

  // A save left mid-search on the board this spot had before: the half hour stays paid, on a fresh haul.
  const old = await open('hardware', 'meshrolls');
  await page.keyboard.press('Escape');
  const index = spotOf('hardware', 'meshrolls');
  const paid = {
    ...prepareSearch(old, index).value.paid,
    paidSearch: { spot: index, attempt: searchAttemptKey(old), hoursBefore: old.hoursLeft, move: { kind: 'circuit', turns: 1, rotations: [1, 0, 0, 0, 0, 0, 0, 0, 0] } },
  };
  assert.ok(restoreSearch(paid, paid.paidSearch), 'the old save is a sound one');
  await page.evaluate(({ key, game }) => localStorage.setItem(key, JSON.stringify(game)), { key: KEY, game: paid });
  await page.reload();
  await page.locator('[data-menu-item=continue]').click();
  await hold.waitFor();
  assert.equal(await page.locator('.search-cost.paid').count(), 1);
  await drawHaul(page, await mouse());
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.equal(minutes(old.hoursLeft - (await read()).hoursLeft), minutes(SEARCH_HOURS), 'paid once');
  console.log('haul: a search saved on the spot’s former board is not paid twice');

  // The wreck: brought out by a careful hand, then not.
  await open('garage', 'wreck');
  assert.ok(await page.locator('.salvage-danger').isVisible());
  await shot('wreck');
  await drawHaul(page, await mouse());
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.deepEqual((await read()).locations.garage.searched, [spotOf('garage', 'wreck')]);
  await open('garage', 'wreck');
  hands = await mouse();
  await hands.grip();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).phase === 'lost', KEY);
  await hands.release();
  const dead = await read();
  assert.equal(dead.fate, 'lift');
  assert.equal(dead.paidSearch, undefined);
  assert.equal(await readHaul(page), null);
  await shot('wreck-fallen');
  console.log('wreck: out in one piece, then under it');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
