// node --import tsx tools/escape-check.mjs <preview URL> [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [url, out] = process.argv.slice(2);
if (out) await mkdir(out, { recursive: true });
const browser = await launch();

async function tour(phone) {
  const lang = phone ? 'en' : 'fr';
  const page = await browser.newPage({ locale: phone ? 'en-GB' : 'fr-FR', hasTouch: phone, isMobile: phone,
    viewport: phone ? { width:390, height:844 } : { width:1366, height:768 },
    reducedMotion: phone ? 'reduce' : 'no-preference' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.setDefaultTimeout(15000);
  const shot = async name => {
    if (!out) return;
    await page.waitForTimeout(450);
    await page.screenshot({path:join(out,lang+'-'+name+'.png')});
  };
  const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
  const resume = async () => {
    await page.goto(url);
    if (phone) await click('.gate button');
    await click('[data-menu-item=continue]');
  };
  const stop = async name => {
    await page.locator('.escape[data-stop='+name+']').waitFor();
    await shot(name);
  };
  async function move(action, drive=false) {
    await click('[data-move='+action+']');
    if (drive) await click('.travel-skip');
  }
  try {
    await page.addInitScript(({s,lang}) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded','1');
      for (const [k,v] of Object.entries({warned:'1',coach:'1',sound:'off',lang,'save.v1':JSON.stringify(s)}))
        localStorage.setItem('putrid-swarm.'+k,v);
    }, { s: { ...newGame(3), day:7, hoursLeft:11 }, lang });
    await resume();
    await page.locator('.escape-start').waitFor();
    await shot('yard');
    await click('.escape-start');
    await stop('call');
    await click('[data-stay]');
    await click('.escape-start');
    await move('pack');
    await stop('seat');
    await move(phone ? 'marcel' : 'leonie');
    await move('cutters');
    await page.locator('.on-road .fm-deck').waitFor();
    await shot('road');
    // Let this leg finish on its own. Later legs exercise skip.
    await stop('fork');
    await move('inspect');
    await move('tracks',true);
    await stop('station');
    assert.ok(await page.locator('.escape').evaluate(e => getComputedStyle(e).backgroundImage.includes('url(')));
    await move('receipt');
    for (const i of [1,1,2]) {
      assert.ok(await page.locator('[data-move=fill]').isDisabled());
      await click('.escape-pump button:nth-of-type('+i+')');
    }
    await shot('primed');
    await move('fill',true);
    await stop('barrier');
    await move('ledger');
    await resume();
    await stop('barrier');
    await move('vouch',true);
    await stop('bridge');
    for (let i=0; i<5; i++) await click('.escape-cb button:last-of-type');
    assert.match(await page.locator('.escape-cb').textContent(), /train/);
    await shot('tuned');
    await move('stone');
    await stop('detour');
    await click('.escape-back');
    await move('wait');
    await stop('bus');
    await click('.escape-back');
    await move('rail');
    await move('cross',true);
    await move('silence');
    const end = phone ? 'cold' : 'survivors';
    await stop(end);
    await resume();
    await stop(end);
    await click('.escape .end-seen');
    assert.equal(await page.locator('.ending-album li.seen').count(),3);
    await click('.ending-album button');
    await click('[data-restart]');
    await page.locator('.escape-start').waitFor();
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    assert.equal(save.phase,'day');
    assert.equal(save.hoursLeft,11);
    assert.equal(save.escape,undefined);
    assert.deepEqual(errors,[]);
    console.log(lang, 'passed driving, investigation, rewind, detour, bus,',end,'and return to Saturday');
  } catch (e) {
    await shot('failure');
    console.error(await page.locator('body').innerText(),errors.slice(0,3));
    throw e;
  } finally { await page.close(); }
}

try {
  await tour(false);
  await tour(true);
} finally { await browser.close(); }
