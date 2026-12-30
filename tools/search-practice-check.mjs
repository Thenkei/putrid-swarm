#!/usr/bin/env node
// Run against the dev server with node tools/search-practice-check.mjs [baseUrl].
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';
import { aimRecord, leadCow, slipPath } from './route-hands.mjs';

const base = new URL('puzzles.html', process.argv[2] ?? process.env.PS_URL ?? 'http://localhost:5173/');
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1620, height: 720 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (!r.ok() && r.status() >= 400) errors.push(r.url()); });
  page.setDefaultTimeout(12000);
  const el = selector => page.locator(selector);
  const click = selector => el(selector).first().click();
  const score = () => el('.lab-score').innerText();
  const escape = () => page.keyboard.press('Escape');
  const settled = () => el('.scavenge').waitFor({ state: 'detached' });
  const replay = () => click('.lab-actions button:last-child');
  const spot = () => new URL(page.url()).searchParams.get('spot');
  // What the player is looking at stays where it is at the very moment it is won: the rule above it leaves its place empty.
  const holdsStill = async (selector, win) => {
    const place = () => el(selector).evaluate(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    });
    const before = await place();
    await win();
    assert.deepEqual(await place(), before, selector + ' moved as it was won');
  };
  await page.addInitScript(() => {
    localStorage.setItem('putrid-swarm.sound','off');
    localStorage.setItem('putrid-swarm.lang','en');
    if (!sessionStorage.getItem('practice-started')) {
      localStorage.setItem('putrid-swarm.save.v1','untouched');
      sessionStorage.setItem('practice-started','yes');
    }
  });
  await page.goto(base.href);
  await el('.lab-pin:enabled').first().waitFor({ timeout: 45000 });
  assert.equal(await el('#lab section button').count(), 43);
  assert.equal(new Set(await el('[data-kind]').evaluateAll(nodes => nodes.map(n => n.dataset.kind))).size, 13);
  assert.equal(await el('.lab-pin').count(), 7);
  // Even a player who just wants a look can visit all 13 gestures, then all 43 spots.
  const seen = new Set(), kinds = new Set();
  for (let n = 0; n < 43; n++) {
    await click('.lab-next');
    seen.add(spot());
    kinds.add(await el('#lab section .active').getAttribute('data-kind'));
    assert.equal(kinds.size, Math.min(13, n + 1));
    assert.equal(seen.size, n + 1);
  }
  assert.match(await el('#lab header p').innerText(), /13\/13 games tried/);
  await escape();
  await page.reload();
  await el('.lab-pin:enabled').first().waitFor({ timeout: 45000 });
  assert.equal(await score(), '0 / 43 solved');
  await click('.lab-pin');
  assert.equal(spot(), 'shed.planks');
  await page.keyboard.down('Space');
  await el('.stack-floor.testing').waitFor();
  await escape();
  await page.keyboard.up('Space');
  assert.ok(await el('.board-stack').isVisible());
  assert.equal(await el('.search-cost.paid').count(),0);
  await escape();
  await click('[data-spot="grocery.records"]');
  const deal = page.url();
  const arc = () => el('.record-arc').getAttribute('d');
  await click('[data-cover="0"]');
  const first = await arc();
  await click('.record-change');
  await click('[data-cover="2"]');
  assert.notEqual(await arc(), first);
  await aimRecord(page, 'flour');
  await click('.record-release');
  assert.ok(await el('.record-release').isDisabled());
  await el('.record-aisle[data-hit=flour] .record-burst').waitFor();
  await click('.review-inspect');
  await el('.record-aisle[data-hit=flour]').waitFor();
  await escape();
  await el('.search-review').waitFor();
  assert.match(await el('.review-noise').innerText(), /\+1/);
  assert.equal(await el('.review-photo .search-window').getAttribute('data-step'), '1');
  await page.keyboard.press('h');
  await el('.attempt-frozen .salvage-note').waitFor();
  await page.keyboard.press('r');
  assert.equal(page.url(), deal);
  assert.ok(await el('.salvage-note').isVisible());
  assert.equal(await el('.search-cost.paid').count(),0);
  await page.keyboard.press('h');
  await click('[data-cover="2"]');
  await aimRecord(page, 'flour');
  await click('.record-release');
  await click('.salvage-retry');
  assert.equal(page.url(), deal);
  await click('[data-cover="0"]');
  assert.equal(await arc(), first);
  await escape();
  await settled();
  assert.equal(await score(), '0 / 43 solved');
  await replay();
  assert.equal(page.url(), deal);
  await click('[data-cover="0"]');
  assert.equal(await arc(), first);
  await aimRecord(page, 'inside');
  await click('.record-release');
  await click('.record-take');
  await settled();
  assert.equal(await score(), '1 / 43 solved');
  assert.match(await el('#lab header p').innerText(), /30 min · Quiet/);
  await replay();
  await click('[data-cover="0"]');
  await aimRecord(page, 'rim');
  await click('.record-release');
  await el('.record-take').waitFor();
  // The disc gets one bounce, then rests on the tiles.
  await page.waitForFunction(() => {
    const disc = document.querySelector('.record-vinyl');
    return disc.transform.baseVal.getItem(1).matrix.d <= .201;
  });
  assert.equal(await el('.record-vinyl').evaluate(disc => disc.transform.baseVal.getItem(0).matrix.f), 182);
  await click('.record-take');
  await settled();
  assert.match(await el('#lab header p').innerText(), /\+1/);
  assert.equal(await score(), '1 / 43 solved');

  await click('.lab-next');
  assert.equal(spot(), 'grocery.vachette');
  await el('.vachette-controls button').last().click();
  await click('.vachette-controls button');
  assert.equal(await el('.vachette-rail.closed').count(), 0);
  for (let i=1; i<=3; i++) {
    await leadCow(page);
    await holdsStill('.vachette-arena', async () => {
      await click('.vachette-controls button');
      assert.equal(await el('.vachette-rail.closed').count(), i);
    });
  }
  await click('.vachette-controls button');
  await settled();
  assert.equal(await score(), '2 / 43 solved');
  await click('[title="Level 2"]');
  assert.equal(await score(), '0 / 43 solved');
  await click('[data-spot="post.minitel"]');
  await click('.directory-keys button');
  const route = await slipPath(page);
  assert.equal(route.length, 7);
  const stops = el('.post-map button');
  const number = i => stops.nth(i).textContent();
  const wrong = (route[0] + 1) % 9;
  await page.keyboard.press(await number(wrong));
  assert.equal(await el('.post-map button:focus').innerText(), await number(wrong));
  assert.equal(await el('.post-stops .post-error').count(), 1);
  assert.equal(await el('.post-stops .post-used').count(), 0);
  assert.match(await el('.salvage-status').innerText(), new RegExp('entered ' + await number(wrong) + ' instead of ' + await number(route[0])));
  await page.keyboard.press('Backspace');
  assert.equal(await el('.post-stops .post-error').count(), 0);
  for (const i of route) await page.keyboard.press(await number(i));
  await holdsStill('.directory-screen', async () => {
    await click('.post-send');
    await el('.directory-screen[data-page=address]').waitFor();
  });
  await click('.directory-keys button');
  await settled();
  assert.equal(await score(), '1 / 43 solved');

  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(deal);
  await el('[data-cover="0"]').tap({ timeout: 45000 });
  assert.equal(await score(), '2 / 43 solved');
  assert.equal(await arc(), first);
  await aimRecord(page, 'window', true);
  await el('.record-release').tap();
  await click('.review-inspect');
  await el('.record-crack').waitFor();
  await escape();
  assert.match(await el('.review-noise').innerText(), /\+3.*−1 search/);
  assert.equal(await el('.review-photo .search-window').getAttribute('data-step'), '3');
  await escape();
  await settled();
  assert.equal(await el('#lab').isVisible(), true);
  assert.equal(await el('.lab-town').isVisible(), false);
  // Deliberately risk an unknown box, then use what we learned on the same deal.
  await click('[data-spot="shed.bench"]');
  const boxes = page.url();
  for (let i=0; i<6; i++) {
    await el('.rummage-box').nth(i).tap();
    await el('.rummage-actions button').last().tap();
    if (await el('.rummage-leave').isVisible()) break;
    await click('.salvage-retry');
    assert.equal(page.url(), boxes);
  }
  await el('.rummage-leave').tap();
  await settled();
  assert.match(await el('#lab header p').innerText(), /One box of two/);
  assert.equal(await el('.lab-find .find-portrait').getAttribute('data-item'), 'scrap');
  assert.ok(await el('.lab-find .find-portrait').isVisible());
  assert.equal(await score(), '2 / 43 solved');
  assert.equal(await page.evaluate(() => localStorage.getItem('putrid-swarm.save.v1')), 'untouched');
  assert.deepEqual(errors, []);
  console.log('Practice map, replay, flight, post slip, gates, phone, per-level progress and campaign isolation OK');
} finally { await browser.close(); }
