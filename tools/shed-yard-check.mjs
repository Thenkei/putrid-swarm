// node --import tsx tools/shed-yard-check.mjs [screenshots directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { clockLabel, newCampaign, yardBeforeShed } from '../src/core/game.ts';
import { SHED } from '../src/core/shed.ts';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 4948, hmr: false, open: false } });
await server.listen();
const browser = await launch();

async function tour(lang, width, height) {
  const morning = { ...newCampaign(83), day: SHED.night, phase: 'morning', hoursLeft: 0,
    orchard: lang === 'fr' ? 'maimed' : 'spared', shed: 'waiting' };
  const expected = yardBeforeShed(morning);
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: lang === 'fr' ? 'no-preference' : 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  page.setDefaultTimeout(18000);
  const click = q => page.locator(q).click();
  const wait = q => page.locator(q).waitFor();
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const archive = () => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.replay.v1.shed')));
  const shot = async label => {
    if (dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});
  };
  const hold = async (key, selector) => {
    await page.keyboard.down(key);
    try { await wait(selector); } finally { await page.keyboard.up(key); }
  };
  try {
    await page.addInitScript(({ morning, lang }) => {
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
      if (!localStorage.getItem('putrid-swarm.save.v1')) localStorage.setItem('putrid-swarm.save.v1', JSON.stringify(morning));
    }, { morning, lang });
    await page.goto(server.resolvedUrls.local[0], {timeout:60000});
    await click('[data-menu-item=continue]');
    await wait('.dawn-call[data-chapter=shed]');
    await wait('.dawn-yard');
    await page.waitForFunction(() => document.querySelector('#ui').style.opacity === '1');
    await shot('dawn');
    await click('.dawn-yard');
    await wait('.shed-deadline button');
    assert.equal((await save()).hoursLeft, expected.hoursLeft);
    await page.reload();
    await click('[data-menu-item=continue]');
    await wait('.yard-moment[data-lying=shed] button');
    assert.equal(await page.locator('.take-car').count(), 0);
    await shot('yard');
    await click(lang === 'fr' ? '.yard-moment[data-lying=shed] button' : '.shed-deadline button');
    await wait('.orchard-title');
    const when = await page.locator('.orchard-title').innerText();
    assert.ok(when.includes('5') && when.includes(clockLabel(expected.hoursLeft)), when);
    await wait('.qte-walk_in');
    await click('.chapter-point:first-child');
    await click('.chapter-look-dialog[open] > button');
    assert.ok((await save()).chapterPrints.shed0);
    assert.equal(await archive(), null);
    await hold('ArrowUp', '.qte-approach');
    await wait('.qte-leave');
    if (lang === 'en') {
      await hold('ArrowUp', '.qte-dodge');
      await wait('.end-actions .btn-primary');
      assert.equal((await save()).fate, 'bitten');
      assert.equal(await page.locator('.end-stats li:first-child b').innerText(), String(SHED.night));
      await page.getByRole('button', { name:'Back to the shed', exact:true }).click();
      await wait('.qte-walk_in');
      const retry = await save();
      assert.equal(retry.phase, 'day');
      assert.equal(retry.day, expected.day);
      assert.equal(retry.hoursLeft, expected.hoursLeft);
      assert.deepEqual(retry.inventory, expected.inventory);
      await hold('ArrowUp', '.qte-approach');
      await wait('.qte-leave');
      console.log('Fatal bite and retry from Thursday without losing work OK');
    }
    await hold('ArrowDown', '.shed-card.chained');
    const advertised = await page.locator('.orchard-hour').innerText();
    await shot('outcome');
    await click('.shed-card .btn');
    await wait('.take-car');
    const completed = await save();
    assert.equal(completed.day, expected.day);
    assert.equal(completed.shed, 'chained');
    assert.ok(completed.hoursLeft <= expected.hoursLeft - SHED.baseHours);
    assert.ok(advertised.includes(clockLabel(completed.hoursLeft)), advertised);
    assert.deepEqual(completed.inventory, expected.inventory);
    assert.equal((await archive()).hoursLeft, expected.hoursLeft);
    await page.reload();
    await click('[data-menu-item=continue]');
    await wait('.take-car');
    assert.equal((await save()).hoursLeft, completed.hoursLeft);
    assert.equal(await page.locator('.shed-deadline,.yard-moment[data-lying=shed]').count(), 0);
    assert.deepEqual(errors, []);
    console.log(lang, 'Thursday, yard, reload, photograph, shed, clock, chapter replay and return OK');
  } catch (e) {
    await shot('error');
    throw e;
  } finally { await page.close(); }
}

try {
  await tour('fr',1280,720);
  await tour('en',1920,1080);
} finally {
  await browser.close();
  await server.close();
}
