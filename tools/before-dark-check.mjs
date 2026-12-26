#!/usr/bin/env node
// node tools/before-dark-check.mjs <dev URL> [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';
import { aimRecord, leadCow } from './route-hands.mjs';
import { fillTimberOrder, dropTimber } from './timber.mjs';

const [url = 'http://127.0.0.1:5173/', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: {width:1620, height:720}, hasTouch:true, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  page.setDefaultTimeout(16000);
  const el = selector => page.locator(selector);
  const shot = async name => {
    if (!dir) return;
    await page.waitForTimeout(300);
    await page.screenshot({path:dir + '/' + name + '.png'});
  };
  const click = selector => el(selector).first().click();
  const back = () => page.keyboard.press('Escape');
  const meter = () => el('.round-meter').innerText();
  const wait = () => el('#lab section button:enabled').first().waitFor({timeout:45000});
  const go = async query => {
    await page.goto(new URL('puzzles.html' + query, url).href);
    await wait();
  };
  await page.addInitScript(() => {
    localStorage.setItem('putrid-swarm.sound','off');
    localStorage.setItem('putrid-swarm.lang','en');
    if (!sessionStorage.getItem('before-dark-started')) {
      localStorage.setItem('putrid-swarm.save.v1','original');
      sessionStorage.setItem('before-dark-started','yes');
    }
  });
  await go('');
  assert.equal(await el('.lab-challenge').count(), 7);
  await shot('menu');
  await el('.lab-challenge').nth(3).click();
  await el('.round-pin:enabled').first().waitFor({timeout:45000});
  assert.equal(new URL(page.url()).searchParams.get('run'), 'grocery');
  await go('?run=grocery&level=0&seed=42');
  const deal = page.url();
  await shot('run');
  assert.equal(await el('.round-pin').count(), 7);
  await el('.round-pin').nth(4).click();
  await click('.salvage-hint');
  await back();
  assert.match(await meter(), /100 min.*Tries 3/);
  await click('[data-spot="grocery.backroom"]');
  await fillTimberOrder(page);
  await wait();
  assert.equal(await el('[data-spot="grocery.backroom"]').isDisabled(), true);
  assert.match(await meter(), /70 min.*Tries 2/);
  await click('[data-spot="grocery.records"]');
  await click('[data-cover="0"]');
  await aimRecord(page, 'inside');
  await click('.record-release');
  await click('.record-take');
  await wait();
  assert.match(await el('#lab h2').innerText(), /Target met/);
  await click('[data-spot="grocery.vachette"]');
  await el('.vachette-controls button').last().click();
  for (let i=0; i<3; i++) {
    await leadCow(page);
    await click('.vachette-controls button');
  }
  await click('.vachette-controls button');
  await el('.round-result').waitFor();
  assert.equal(await el('.round-result .kept').count(), 3);
  assert.match(await el('.round-result h2').innerText(), /Silent sweep.*6 pts/);
  assert.equal(await el('#lab section button:enabled').count(), 0);
  assert.equal(page.url(), deal);
  await shot('success');
  await click('.round-again');
  await wait();
  const query = href => Object.fromEntries(new URL(href).searchParams);
  assert.deepEqual(query(page.url()), query(deal));
  assert.match(await meter(), /100 min.*Tries 3/);
  await page.setViewportSize({width:320,height:568});
  await el('[data-spot="grocery.records"]').tap();
  await el('[data-cover="0"]').tap();
  await aimRecord(page,'window',true);
  await el('.record-release').tap();
  await el('.salvage-retry').waitFor();
  assert.match(await el('.review-stop').innerText(),/70 min.*Tries 1/);
  await back();
  assert.match(await meter(), /70 min.*3.*Tries 1/);
  await shot('phone');
  await click('[data-spot="grocery.backroom"]');
  await el('.search-window[data-step="3"]').waitFor({state:'attached'});
  await dropTimber(page, b => b.tap());
  await el('.review-inspect').waitFor();
  assert.equal(await el('.salvage-retry').count(),0);
  await click('.review-inspect');
  await back();
  await back();
  assert.equal(await el('#lab section button:enabled').count(),0);
  assert.match(await el('#lab h2').innerText(), /Nightfall/);
  assert.equal(await page.evaluate(() => localStorage.getItem('putrid-swarm.save.v1')), 'original');
  assert.deepEqual(errors,[]);
  console.log('Before dark: three quiet finds, free look, replay, noise, last try, phone, save isolation OK');
} finally { await browser.close(); }
