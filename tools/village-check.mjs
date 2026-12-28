// With pnpm dev running: node --import tsx tools/village-check.mjs [output directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const browser = await launch();
const errors = [];
async function tour(lang, phone) {
  const page = await browser.newPage({ locale: lang, viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: phone, isMobile: phone, reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  const shot = async name => {
    if (!dir) return;
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(dir, lang + '-' + name + '.png') });
  };
  const button = name => page.getByRole('button', { name, exact: true });
  const click = selector => page.locator(selector).click();
  const car = () => button(lang === 'fr' ? 'Prendre le break' : 'Take the car').click();
  const resume = async () => {
    await page.goto(process.env.PS_URL ?? 'http://localhost:5173/');
    if (phone) await click('.gate button');
    await page.locator('[data-menu-item=continue]').click({ timeout: 30000 });
  };
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  await page.addInitScript(s => {
    localStorage.setItem('putrid-swarm.warned', '1');
    localStorage.setItem('putrid-swarm.sound', 'off');
    if (!localStorage.getItem('putrid-swarm.save.v1')) localStorage.setItem('putrid-swarm.save.v1', JSON.stringify(s));
  }, { ...newGame(54), day: 3, orchard: 'spared', hoursLeft: 9, flags: { 'road:crossing': 1 } });
  try {
    await resume();
    await page.locator('.yard-desk .topbar').waitFor();
    const reports = phone ? '.tonight' : '.yard-reports';
    const toggleReports = () => click(phone ? '.tonight-toggle' : '.yard-home');
    await toggleReports();
    assert.match(await page.locator(reports + ' .crowd-warning').innerText(), lang === 'fr' ? /oiseaux.*branches/ : /bird.*branches/);
    await toggleReports();
    await click('.notebook-shelf');
    await page.locator('.outing-notes').waitFor();
    await shot('notebook');
    await click('.notebook-close');
    for (const [step, place] of [['seen', 'shed'], ['asked', 'post'], ['laid', 'shed']]) {
      await car();
      await page.locator('[data-route=' + place + ']').first().waitFor();
      await shot(step + '-map');
      await page.locator('[data-route=' + place + ']').first().click();
      await click('.map-actions .btn-primary');
      await click('.btn.skip');
      if (step === 'asked') await button('OK').click();
      const target = page.locator('[data-flowers=' + step + ']');
      await target.waitFor();
      await shot(step + '-place');
      const before = await read();
      if (phone) await page.locator('.place-list-item').filter({ hasText: step === 'asked' ? /satchel/i : /daisies/i }).click();
      else await target.click();
      await page.locator('.flower-scene[open]').waitFor();
      const box = await page.locator('.flower-scene button').boundingBox();
      assert.ok(box && box.y > 0 && box.y + box.height <= page.viewportSize().height, 'dialogue action fits the screen');
      await shot(step);
      await click('.flower-scene button');
      const after = await read();
      assert.equal(after.flags['flowers:' + step], 3);
      assert.equal(before.hoursLeft - after.hoursLeft, step === 'laid' ? .25 : 0);
      if (step === 'seen') await resume();
      await click('.loc-leave button');
      await click('.travel-skip');
      await page.locator('.notebook-shelf').waitFor();
    }
    assert.equal((await read()).journal.filter(e => e.id.startsWith('flowers:')).length, 3);
    await page.evaluate(async () => {
      const { goDay } = await import('/src/scenes/flow.ts');
      const { newGame } = await import('/src/core/game.ts');
      const app = window.__app;
      app.state = { ...newGame(54), day: 2 };
      goDay(app);
    });
    const warning = page.locator(reports + ' .crowd-warning:has(strong)');
    await warning.waitFor({ state: 'attached' });
    await toggleReports();
    await warning.waitFor();
    assert.match(await warning.innerText(), lang === 'fr' ? /dans le bois.*chaque matin/ : /in the woods.*every morning/);
    assert.doesNotMatch(await warning.innerText(), /cinquante|fifty/i);
    assert.ok(await warning.evaluate(node => {
      const box = node.getBoundingClientRect();
      const panel = node.parentElement;
      return box.top >= 0 && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
        (box.bottom < panel.getBoundingClientRect().top || panel.scrollHeight <= panel.clientHeight);
    }), 'the warning and the orchard camera fit together');
    await shot('warning');
    if (!phone && dir) for (const day of [1, 2, 4, 5, 6, 7]) {
      await page.evaluate(async day => {
        const { goMap } = await import('/src/scenes/flow.ts');
        const { newGame } = await import('/src/core/game.ts');
        const app = window.__app;
        app.state = { ...newGame(54), day, flags: day < 4 ? {} : { 'flowers:seen': 3, 'flowers:asked': 3, 'flowers:laid': 3 } };
        goMap(app);
      }, day);
      await page.waitForTimeout(500);
      await shot('day-' + day);
    }
    console.log(lang, 'three outings, reload, time and notebook OK');
  } catch (error) {
    await shot('failure');
    console.log(await page.locator('body').innerText(), errors);
    throw error;
  } finally { await page.close(); }
}
try {
  await Promise.all([tour('fr', false), tour('en', true)]);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
