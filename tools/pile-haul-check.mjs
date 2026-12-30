#!/usr/bin/env node
// Plays the pile and the haul in the real game: what moving too much costs, what letting go does, and that nothing
// held on to outlives its search. Ends under the wreck, the one haul that cannot be missed twice.
// Run against the Vite dev server: node --import tsx tools/pile-haul-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { prepareSearch, searchAttemptKey } from '../src/core/game.ts';
import { restoreSearch } from '../src/core/search-progress.ts';
import { launch } from './browser.mjs';
import { fingerOn, middle, minutes, SAVE, searchTour, spotOf } from './search-tour.mjs';
import { drawHaul, fillTimberOrder, readHaul } from './timber.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

const holdOn = page => page.locator('.hold-button');
const mouseOn = page => async () => {
  const { x, y } = await middle(holdOn(page));
  await page.mouse.move(x, y);
  return { grip: () => page.mouse.down(), release: () => page.mouse.up() };
};

async function pile({ page, read, open, collected, shot }) {
  // Loose pieces come away for nothing, until they do not.
  const { game: rack } = await open('hardware', 'timber');
  const blocked = page.locator('.stack-piece.marked:not([data-under=""])').first();
  const contacts = (await blocked.getAttribute('data-under')).split(' ');
  await blocked.focus();
  await page.keyboard.down('Space');
  await page.locator('.stack-piece.wedged').waitFor();
  await page.keyboard.up('Space');
  assert.equal(await page.locator('.stack-floor.testing').count(), 0);
  assert.equal(await page.locator('.stack-rubbing').count(), contacts.length);
  for (const i of contacts) assert.ok(await page.locator(`[data-piece="${i}"] .stack-rubbing`).isVisible());
  assert.equal((await read()).paidSearch, undefined, 'chalk inspection is free');
  await shot('pile-rubbing');
  // Follow the crosses by feel. Releasing a grip without lifting is still free.
  await page.keyboard.down('Space');
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('ArrowUp');
    if (await page.locator('.stack-piece.loose:focus').count()) break;
  }
  assert.equal(await page.locator('.stack-piece.loose:focus').count(), 1);
  const previous = await page.locator('.stack-piece.previous').getAttribute('data-piece');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.stack-piece.wedged:focus').getAttribute('data-piece'), previous);
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('.stack-piece.loose:focus').count(), 1);
  await page.keyboard.up('Space');
  assert.equal((await read()).paidSearch, undefined);
  // A continuous slide can change pieces several times but lifts only the last.
  const start = await middle(blocked.locator('.stack-chalk'));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.locator('.stack-piece.wedged').waitFor();
  const firstBearing = await middle(page.locator('.stack-piece.bearing').first());
  await page.mouse.move(firstBearing.x, firstBearing.y);
  assert.equal(await page.locator('.stack-piece.previous').getAttribute('data-piece'), await blocked.getAttribute('data-piece'));
  await page.mouse.move(start.x, start.y);
  assert.equal(await page.locator('.stack-piece.wedged').getAttribute('data-piece'), await blocked.getAttribute('data-piece'));
  assert.equal((await read()).paidSearch, undefined);
  let end = start;
  for (let i = 0; i < 15 && await page.locator('.stack-piece.wedged').count(); i++) {
    end = await middle(page.locator('.stack-piece.bearing').first());
    await page.mouse.move(end.x, end.y);
  }
  const held = await page.locator('.stack-piece.loose').getAttribute('data-piece');
  // Drawing back to the original touch cancels even an armed lift.
  const floor = await page.locator('.stack-floor').boundingBox();
  const edge = end.x > floor.x + floor.width / 2 ? floor.x - 3 : floor.x + floor.width + 3;
  await page.mouse.move(edge, end.y);
  assert.equal(await page.locator('.stack-piece.taking').count(), 1);
  await shot('pile-lift');
  await page.mouse.move(end.x, end.y);
  assert.equal(await page.locator('.stack-piece.taking').count(), 0);
  assert.equal((await read()).paidSearch, undefined);
  await page.mouse.move(edge, end.y);
  await page.mouse.up();
  assert.deepEqual((await read()).paidSearch.move.lifted, [Number(held)]);
  assert.equal(await page.locator('.stack-piece.lifted').count(), 1);
  await shot('pile-follow');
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
  await blocked.focus();
  await page.keyboard.down('Space');
  for (let i = 0; i < 15 && !await page.locator('.stack-piece.loose:focus').count(); i++) await page.keyboard.press('ArrowUp');
  const underneath = await page.locator('.stack-piece.previous').getAttribute('data-piece');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Space');
  assert.equal(await page.locator('.stack-piece.lifted').count(), 1);
  assert.equal(await page.locator('.stack-piece:focus').getAttribute('data-piece'), underneath);
  for (let press = 0; await page.locator('.scavenge').count(); press++) {
    // The last lift has already won. Let the plank slide away before sending any more key presses.
    if (await page.locator('.board-stack.solved').count()) {
      await page.locator('.scavenge').waitFor({ state: 'detached' });
      break;
    }
    assert.ok(press < 40, 'the keyboard goes round the pile');
    if (await page.evaluate(() => document.activeElement.dataset.under === '')) await page.keyboard.press('Enter');
    else await page.keyboard.press('Tab');
  }
  assert.deepEqual((await read()).locations.hardware.searched, [spotOf('hardware', 'timber')]);
  // Back in the shop, the two pale lengths are gone from the rack: shade where they stood, and the plank next to it still lit.
  await page.waitForFunction(() => {
    const { ctx, canvas } = window.__app, scale = canvas.width / 1280;
    const red = (x, y) => ctx.getImageData(x * scale, y * scale, 1, 1).data[0];
    return red(474, 142) < 120 && red(512, 170) > 150;
  });
  await shot('pile-gap');
  console.log('pile: cleared by keyboard, and gone from the rack');

  // The haul with the mouse, at a steady hand's price.
  const mesh = await open('hardware', 'meshrolls');
  await drawHaul(page, await mouseOn(page)());
  console.log(`haul: home by mouse, ${await collected(mesh, 'hardware', 'meshrolls')} minutes in all`);

  // The fridge's coil comes off its frame as it is pulled: none of it is left at the end.
  const fridge = await open('grocery', 'fridge');
  // Second of the lines drawn: the pile at the staple, the coil, the tube, its loose end. Watched frame by frame inside
  // the page: from out here a quick haul can be over between two looks.
  const whole = await page.locator('.haul-load-copper .haul-line').nth(1).locator('.haul-body').evaluate(tube => {
    const length = tube.getTotalLength();
    window.coilLeft = length;
    const look = () => {
      if (!tube.isConnected) return;
      window.coilLeft = Math.min(window.coilLeft, tube.getTotalLength());
      requestAnimationFrame(look);
    };
    look();
    return length;
  });
  await drawHaul(page, await mouseOn(page)());
  assert.ok(await page.evaluate(() => window.coilLeft) < whole * .1, 'the coil goes as the tube comes');
  console.log(`haul: the fridge’s coil unrolled, ${await collected(fridge, 'grocery', 'fridge')} minutes in all`);
}

async function haul({ page, read, load, open, shot, status }) {
  const hold = holdOn(page), mouse = mouseOn(page);

  // Looking away lets go, and Escape with the line in hand leaves no search behind it.
  await open('hardware', 'meshrolls');
  const pullMark = page.locator('.haul-rub');
  assert.equal(await pullMark.isVisible(), false);
  await page.locator('.salvage-hint').click();
  await pullMark.waitFor();
  let hands = await mouse();
  await hands.grip();
  await page.waitForFunction(() => parseFloat(document.querySelector('.haul-strain').style.width) > 8);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => parseFloat(document.querySelector('.haul-strain').style.width) === 0);
  assert.equal(await page.locator('.hold-button.held').count(), 0, 'nothing pulls while the player looks away');
  await hands.release();
  await pullMark.waitFor();
  const at = await middle(pullMark);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 42, at.y);
  await page.locator('.haul-braced').waitFor();
  assert.equal(await pullMark.isVisible(), false);
  assert.match(await status(), /^Pulls: 2 of/);
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  await hands.release();
  const left = await read();
  assert.equal(left.paidSearch, undefined, 'the search put down stays down');
  assert.deepEqual(left.locations.hardware.searched, []);
  console.log('haul: let go on blur, and Escape with the line in hand');

  // Holding on snaps it. The key is still down when the results come, and is no longer a pull.
  await open('post', 'string');
  const grip = page.locator('.scene-actions [aria-pressed]').last();
  const before = await read();
  await grip.click();
  assert.equal(await grip.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await read(), before, 'comparing the next snag in either grip is free');
  await hold.focus();
  await page.keyboard.down('Space');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await grip.getAttribute('aria-pressed'), 'false');
  assert.equal((await read()).paidSearch.move.pulls, 1, 'easing into the snag is still the same pull');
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
  const { game: old } = await open('hardware', 'meshrolls');
  await page.keyboard.press('Escape');
  const index = spotOf('hardware', 'meshrolls');
  const paid = {
    ...prepareSearch(old, index).value.paid,
    paidSearch: { spot: index, attempt: searchAttemptKey(old), hoursBefore: old.hoursLeft, move: { kind: 'circuit', turns: 1, rotations: [1, 0, 0, 0, 0, 0, 0, 0, 0] } },
  };
  assert.ok(restoreSearch(paid, paid.paidSearch), 'the old save is a sound one');
  await load(paid);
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

  // On these two deals the same uninterrupted pull breaks on the clear
  // line and at the first snag respectively. Only the recap names the cause.
  for (const [day, cause] of [[1, 'You pulled too long without letting go.'], [3, 'The strap was too tight when the crate caught.']]) {
    if (day === 3) await page.emulateMedia({ reducedMotion: 'reduce' });
    await open('garage', 'wreck', { day });
    assert.ok(!(await page.locator('.salvage-case').innerText()).includes(cause));
    hands = await mouse();
    await hands.grip();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).phase === 'lost', SAVE);
    await hands.release();
    const dead = await read();
    assert.equal(dead.fate, 'lift');
    assert.equal(dead.paidSearch, undefined);
    assert.equal(await readHaul(page), null);
    const reason = page.locator('.lift-ending .lift-cause');
    await reason.waitFor();
    assert.equal(await reason.innerText(), cause);
    await page.waitForFunction(() => window.__app.fade === 0);
    await page.locator('.end').evaluate(node => Promise.all(node.getAnimations({ subtree: true }).map(animation => animation.finished)));
    await shot(day === 1 ? 'wreck-fallen' : 'wreck-snag');
  }
  console.log('wreck: escaped intact, then saw each cause of the collapse');
}

async function tools({ page, read, open, resume, shot, collected }) {
  const hold = holdOn(page);
  const rest = () => page.waitForFunction(() => parseFloat(document.querySelector('.haul-strain').style.width) === 0);

  // A stroke on the painting takes a load off the lift. Taking it off early
  // gives up the sling without charging a second pull.
  await open('garage', 'wreck', { day: 6 });
  const finger = await fingerOn(page);
  const crate = await middle(page.locator('.haul-stroke'));
  const before = await readHaul(page);
  await finger.down(crate);
  await finger.move({ ...crate, y: crate.y - 28 });
  await page.locator('.haul-helped').waitFor();
  assert.ok((await readHaul(page)).slack > before.slack);
  await shot('sling');
  await finger.up();
  await rest();
  assert.equal((await readHaul(page)).slack, before.slack);
  assert.equal((await read()).paidSearch.move.pulls, 1);
  await page.keyboard.press('Escape');

  // Turn the pliers against the curl. A stroke with the curl is harmless.
  await open('hardware', 'meshrolls', { day: 6 });
  const original = await readHaul(page);
  await hold.focus();
  await page.keyboard.down('Space');
  await page.keyboard.press('ArrowDown');
  assert.equal((await readHaul(page)).slack, original.slack);
  await page.keyboard.press('ArrowUp');
  assert.ok((await readHaul(page)).slack > original.slack);
  await shot('pliers');
  await page.locator('.scene-bench[data-stroke=down]').waitFor();
  await page.keyboard.up('Space');
  const saved = await read();
  await resume();
  await hold.waitFor();
  assert.deepEqual((await read()).paidSearch, saved.paidSearch);
  const point = await middle(hold);
  await finger.down(point);
  await finger.move({ ...point, y: point.y + 24 });
  await page.locator('.haul-helped').waitFor();
  await finger.up();
  await rest();

  // The next pull warns of the price before it is charged.
  const untilPaid = await page.locator('.salvage-status').innerText();
  const free = Number(untilPaid.match(/of (\d+)/)[1]);
  for (let i = 2; i < free; i++) await hold.press('Space');
  await rest();
  await page.getByRole('button', { name: /−3 min/ }).waitFor();
  assert.equal((await read()).hoursLeft, saved.hoursLeft);
  await hold.press('Space');
  assert.equal(minutes(saved.hoursLeft - (await read()).hoursLeft), 3);
  console.log('haul: touch sling, pliers both ways, reload and daylight preview');

  // The hand can stop in the painting and still operate the tool. A stroke
  // never buys a rest until the player actually releases the line.
  await open('garage', 'wreck', { day: 6 });
  const picture = await middle(page.locator('.haul-scene'));
  await finger.down(picture);
  const gripPoint = { x: picture.x - 42, y: picture.y };
  await finger.move(gripPoint);
  await page.locator('.haul-braced').waitFor();
  const braced = await readHaul(page);
  assert.ok(braced.strain > 0);
  await page.waitForTimeout(450);
  assert.deepEqual(await readHaul(page), braced);
  await finger.move({ ...gripPoint, y: gripPoint.y - 28 });
  await page.locator('.haul-helped').waitFor();
  assert.ok((await readHaul(page)).slack > braced.slack);
  await shot('sling-braced');
  await finger.up();
  await rest();
  assert.equal((await read()).paidSearch.move.pulls, 1);
  assert.equal(await page.locator('.haul-braced').count(), 0);

  // A single key at a time, including the first tug and the release.
  const spool = await open('post', 'string', { day: 6 });
  await hold.focus();
  const description = await hold.getAttribute('aria-description');
  assert.match(description, /\bT\b/);
  assert.match(description, /\bSpace\b/);
  let sawBite = false;
  for (let steps = 0; steps < 100; steps++) {
    await page.keyboard.press('t');
    const reading = await readHaul(page);
    if (!reading) break;
    assert.equal(await page.locator('.haul-braced').count(), 1);
    if (reading.biting && !sawBite) {
      sawBite = true;
      assert.ok(await page.locator('.haul-swept').isVisible());
      await shot('string-braced');
    }
    if (await page.locator('.haul-release').count()) {
      const pulls = (await read()).paidSearch.move.pulls;
      await page.keyboard.press('Space');
      assert.equal(await page.locator('.haul-braced').count(), 0);
      assert.equal((await read()).paidSearch.move.pulls, pulls);
      await rest();
    }
  }
  assert.ok(sawBite);
  console.log(`haul: braced by touch, then a complete haul by single keys in ${await collected(spool, 'post', 'string')} minutes`);
}

const browser = await launch();
try {
  await Promise.all([pile, haul, tools].map(tour => searchTour(browser, { url, shots }, 'en', tour === tools, tour)));
} finally { await browser.close(); }
