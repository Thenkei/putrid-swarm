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
  page.setDefaultTimeout(25000);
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
  const skip = async () => { if (!phone) await click('.escape-skip'); };
  // The pale plate of the guitar, over the blankets rolled up in the boot.
  const packed = () => page.waitForFunction(() => {
    const canvas = document.querySelector('#game'), k = canvas.width / 1280;
    const [red,, blue] = canvas.getContext('2d').getImageData(490 * k, 330 * k, 1, 1).data;
    return red > 140 && blue > 90;
  });
  async function move(action, drive=false) {
    await click('[data-move='+action+']');
    if (drive) await click('.travel-skip');
  }
  try {
    await page.addInitScript(({s,lang}) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded','1');
      for (const [k,v] of Object.entries({warned:'1',coach:'1',sound:lang==='fr'?'on':'off',lang,'save.v1':JSON.stringify(s)}))
        localStorage.setItem('putrid-swarm.'+k,v);
    }, { s: { ...newGame(3), day:7, hoursLeft:11, flags:{'epic.neighbor':1,'epic.moonPact':1} }, lang });
    await resume();
    await page.locator('.escape-start').waitFor();
    await shot('yard');
    await click('.escape-start');
    await stop('call');
    await click('[data-stay]');
    await click('.escape-start');
    await move('goodbye');
    await stop('farewell');
    if (!phone) {
      // His knocks are written while he is at the window: they go with him, before the guitar is laid in the boot.
      await page.locator('.escape-strip:not([hidden]) .is-over').waitFor();
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.escape-strip span')).opacity === '0');
      assert.ok(await page.locator('.escape-strip').isVisible(),'the words last as long as the film');
    }
    await skip();
    await packed();
    await move('load');
    await stop('seat');
    await packed();
    await move(phone ? 'marcel' : 'leonie');
    await move('cutters');
    await page.locator('.on-road .fm-deck').waitFor();
    await shot('road');
    // Let this leg finish on its own. Later legs exercise skip.
    await stop('fork');
    await move('inspect');
    await move('tracks',true);
    await stop('forest');
    await move(phone ? 'siding' : 'rescue',true);
    await stop('station');
    assert.ok(await page.locator('.escape').evaluate(e => getComputedStyle(e).backgroundImage.includes('url(')));
    // What the stage holds shows through this page as it thins out, on the way to the black.
    assert.ok(await page.evaluate(() => {
      const canvas = document.querySelector('#game');
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.every((v, i) => i % 4 === 3 || v === 0);
    }), 'another place lies under the painted page');
    await click('.escape-hand[data-thing=pump]');
    await move('receipt');
    const before = await page.locator('.escape-page header span').textContent();
    await resume();
    assert.equal(await page.locator('.escape-page header span').textContent(),before);
    assert.match(await page.locator('.escape-pump output b').textContent(),/^3 /);
    assert.match(await page.locator('.fuel-receipt').innerText(),/CB\s+19/);
    await click('.fuel-receipt');
    assert.match(await page.locator('.fuel-receipt').innerText(),/06:12/);
    await click('.fuel-receipt');
    for (const i of [1,2]) {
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
    await resume();
    assert.equal(await page.locator('.escape-cb input').inputValue(),'19');
    assert.match(await page.locator('.escape-cb').textContent(), /train/);
    await shot('tuned');
    await move('stone');
    await stop('detour');
    await skip();
    if (!phone) {
      await click('.escape-replay');
      await page.waitForTimeout(2700);
      await shot('lights');
      await skip();
    }
    await click('.escape-back:not(.escape-replay)');
    await move('wait');
    await stop('bus');
    if (!phone) {
      await page.waitForTimeout(3650);
      await shot('boarding');
    }
    await skip();
    await click('.escape-back:not(.escape-replay)');
    await move('rail');
    await move('cross',true);
    await move('silence');
    if (!phone) {
      await stop('ridge');
      await skip();
      await move('turn');
      await stop('sunday');
      await page.waitForTimeout(3700);
      await shot('concert');
      await skip();
      await click('.escape-back:not(.escape-replay)');
      await skip();
      await move('stayOut');
    }
    const end = phone ? 'cold' : 'survivors';
    await stop(end);
    await resume();
    await stop(end);
    await skip();
    await click('.escape .end-seen');
    assert.equal(await page.locator('.ending-album li.seen').count(),phone ? 3 : 4);
    await click('.ending-album .press-close');
    await click('[data-restart]');
    await page.locator('.escape-start').waitFor();
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    assert.equal(save.phase,'day');
    assert.equal(save.hoursLeft,11);
    assert.equal(save.escape,undefined);
    assert.equal(save.escapeGear,undefined);
    const replay = await page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.replay.v1.escape')));
    assert.equal(replay.phase,'day');
    assert.equal(replay.escapeGear,undefined);
    assert.deepEqual(errors,[]);
    console.log(lang, 'passed driving, investigation, rewind, detour, bus,',phone ? end : 'Sunday, survivors','and return to Saturday');
  } catch (e) {
    await shot('failure');
    console.error(await page.locator('body').innerText(),errors.slice(0,3));
    throw e;
  } finally { await page.close(); }
}

// Load straight into the difficult variants. These routes also cover the moving
// mirror attack, which the phone tour sees as a single reduced-motion shot.
async function callbacks() {
  const page = await browser.newPage({ viewport: { width:1280, height:720 }, locale:'en-GB' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const click = selector => page.locator(selector).click();
  const move = async (choice, drive = false) => {
    await click('[data-move='+choice+']');
    if (drive) await click('.travel-skip');
  };
  const capture = async (name, wait) => {
    if (!out) return;
    await page.waitForTimeout(wait);
    await page.screenshot({path:join(out,'callbacks-'+name+'.png')});
  };
  try {
    await page.addInitScript(s => {
      for (const [k,v] of Object.entries({warned:'1',coach:'1',lang:'en',sound:'on','save.v1':JSON.stringify(s)}))
        localStorage.setItem('putrid-swarm.'+k,v);
    }, { ...newGame(5), day:7, hoursLeft:9, phase:'escape', orchard:'maimed',
      escape:['goodbye','load','marcel','cutters'], flags:{'road:mail':1,'epic.moonPact':1},
      people:{ dealer:{met:1,standing:'grudge',fought:true} } });
    await page.goto(url);
    await click('[data-menu-item=continue]');
    await move('postal',true);
    await page.locator('[data-move=packAid]').waitFor();
    await capture('trail',3800);
    await move('packAid',true);
    await move('brace');
    for (const i of [1,1,1,2]) {
      assert.ok(await page.locator('[data-move=fill]').isDisabled());
      await click('.escape-pump button:nth-of-type('+i+')');
    }
    await capture('pump',150);
    await move('fill',true);
    await page.locator('[data-move=ledger]').waitFor();
    assert.match(await page.locator('.escape-page').innerText(),/flagged/);
    await move('vouch',true);
    await move('rail');
    await move('guide',true);
    await move('silence');
    await page.locator('.escape[data-stop=cold]').waitFor();
    await capture('mirror',1230);
    await capture('hand',2230);
    await page.locator('[data-restart]').waitFor();
    // Nobody is left to stop the wipers: they go on across the glass once the card is up.
    const swept = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas'), ink = canvas.getContext('2d'), k = canvas.width / 1280;
      const band = () => ink.getImageData(400 * k, 330 * k, 260 * k, 10 * k).data;
      const first = band();
      let most = 0;
      for (const from = performance.now(); performance.now() - from < 1500;) {
        await new Promise(requestAnimationFrame);
        most = Math.max(most, band().reduce((n, v, i) => n + (Math.abs(v - first[i]) > 8 ? 1 : 0), 0));
      }
      return most;
    });
    assert.ok(swept > 60, `the wipers stand still under the card: ${swept}`);
    await click('.escape-replay');
    await click('.escape-skip');
    await click('[data-restart]');
    await page.locator('.escape-start').waitFor();
    assert.deepEqual(errors,[]);
    console.log('passed Mail Carrier, wolf path, one-handed pump, grudge, late crossing and Marcel replay');
  } finally { await page.close(); }
}

// A narrow window slides the stage aside, by its own measure at each stop. The place that is left goes from where it was.
async function narrow() {
  const page = await browser.newPage({ viewport: { width:1024, height:640 }, locale:'fr-FR', reducedMotion:'no-preference' });
  try {
    await page.addInitScript(s => {
      for (const [k,v] of Object.entries({warned:'1',coach:'1',lang:'fr',sound:'off','save.v1':JSON.stringify(s)}))
        localStorage.setItem('putrid-swarm.'+k,v);
    }, { ...newGame(3), day:7, hoursLeft:11, phase:'escape', escape:['goodbye','load'], flags:{'epic.neighbor':1,'epic.moonPact':1} });
    await page.goto(url);
    await page.locator('[data-menu-item=continue]').click();
    await page.locator('.escape[data-stop=seat]').waitFor();
    await page.waitForTimeout(700);
    const left = await page.evaluate(() => {
      const x = node => Math.round(node.getBoundingClientRect().x);
      const before = x(document.querySelector('#game'));
      document.querySelector('[data-move=leonie]').click();
      return { before, leaving: x(document.querySelector('.escape-left > canvas')) };
    });
    assert.ok(left.before < 0, 'the stage is slid aside');
    assert.equal(left.leaving, left.before, 'the place that is left does not jump as it goes');
    console.log('passed the page turned in a narrow window');
  } finally { await page.close(); }
}

try {
  await narrow();
  await callbacks();
  await tour(false);
  await tour(true);
} finally { await browser.close(); }
