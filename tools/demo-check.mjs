// node --import tsx tools/demo-check.mjs PATH_TO_GAME_DIR [capture dir]
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { newCampaign, settleOrchard } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [bundle,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const server = await preview({build:{outDir:resolve(bundle)},preview:{host:'127.0.0.1',port:0}});
try {
  const url = server.resolvedUrls.local[0];
  for (const lang of ['fr','en']) {
    const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('request',req=>{
      if (/^https?:/.test(req.url()) && !req.url().startsWith(url)) errors.push(req.url());
    });
    const chapter={...newCampaign(83),day:2,phase:'morning',orchard:'cut'};
    const ending=lang==='fr'?'spared':'maimed';
    const result=settleOrchard(chapter,ending);
    assert.ok(result.ok);
    const save=JSON.stringify(result.value);
    await page.addInitScript(({lang,save,chapter,ending})=>{
      for (const [k,v] of Object.entries({lang,warned:'1',sound:'off',coach:'1','save.v1':save,
        'replay.v1.orchard': JSON.stringify(chapter),endings:JSON.stringify(['orchard.'+ending])}))
        localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,save,chapter,ending});
    await page.goto(url);
    const click=selector=>page.locator(selector).click();
    assert.match(await page.locator('.crt-version').innerText(),/d[eé]mo/i);
    await click('[data-menu-item=continue]');
    await page.locator('.demo-end').waitFor();
    await page.waitForTimeout(600);
    assert.equal(await page.locator('.yard-frame').count(),0);
    if(dir) await page.screenshot({path:dir+'/demo-'+lang+'.png'});
    await click('.demo-end footer button:last-child');
    await click('.replay-exit');
    await page.locator('[data-menu-item=continue]').waitFor({timeout:8000});
    await click('.crt-endings');
    assert.equal(await page.locator('.issue').count(),6);
    assert.equal(await page.locator('[data-replay]').count(),1);
    await click('.press-close');
    await click('[data-menu-item=continue]');
    await page.locator('.demo-end').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('putrid-swarm.save.v1')),save);
    assert.deepEqual(errors,[]);
    console.log(lang,'two-night boundary, replay and save OK');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
