// node --import tsx tools/replay-check.mjs URL [capture directory]
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const [url,dir]=process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser=await launch();
try {
  for(const mobile of [false,true]) {
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},reducedMotion:'reduce',isMobile:mobile,hasTouch:mobile});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(({game,lang})=>{
      const start={...game,day:7,hoursLeft:11,phase:'escape',escape:['goodbye','load','alone','tracks','rescue','rush','pass','wait']};
      for(const [k,v] of Object.entries({warned:'1',coach:'1',lang,sound:'off','save.v1':JSON.stringify(start)}))
        localStorage.setItem('putrid-swarm.'+k,v);
    },{game:newGame(77),lang:mobile?'en':'fr'});
    const click=selector=>page.locator(selector).click();
    const save=()=>page.evaluate(()=>localStorage.getItem('putrid-swarm.save.v1'));
    await page.goto(url);
    if(mobile) await click('.gate button');
    await click('[data-menu-item=continue]');
    await page.locator('[data-restart]').waitFor();
    await click('[data-restart]');
    await page.locator('.escape-start').waitFor();
    const before=await save();
    assert.equal(JSON.parse(before).phase,'day');
    await click('.topbar .icon-btn');
    await click('.crt-endings');
    assert.equal(await page.locator('.issue').count(),29);
    assert.equal(await page.locator('li.seen .issue').count(),1);
    await click('li.seen .issue');
    await page.locator('article :is(img,.press-photo)').waitFor();
    // On a wide window the whole list is in sight beside the article, and the band that stays at the top is as wide as the paper.
    if(!mobile) for(const size of [{width:1280,height:720},{width:1920,height:1080},page.viewportSize()]) {
      await page.setViewportSize(size);
      await page.waitForFunction(({width})=>Math.abs(document.querySelector('.ending-album').currentCSSZoom-Math.max(1,width/1280))<.01,size);
      assert.deepEqual(await page.locator('.ending-album').evaluate(paper=>{
        const {left,right,bottom}=paper.getBoundingClientRect(), rim=paper.clientLeft*paper.currentCSSZoom+1;
        const band=paper.querySelector('header').getBoundingClientRect();
        return [[...paper.querySelectorAll('.issue')].filter(row=>row.getBoundingClientRect().bottom>Math.min(bottom,innerHeight)).length,
          band.left-left<=rim && right-band.right<=rim];
      }),[0,true],size.width+' the whole list and the band of the gazette');
    }
    if(dir) await page.screenshot({path:dir+'/press-'+(mobile?'phone':'desktop')+'.png'});
    await page.locator('.ending-album li:not(.seen) .issue').first().click();
    assert.equal(await page.locator('article :is(img,.press-photo)').count(),0);
    assert.match(await page.locator('article').innerText(),/INDICE|CLUE/);
    await click('.ending-album input');
    await click('[data-replay=escape]');
    await click('[data-move=goodbye]');
    await click('[data-move=load]');
    await click('[data-move=leonie]');
    await page.locator('[data-move=can]').waitFor();
    assert.equal(await save(),before);
    await click('.replay-exit');
    await click('[data-menu-item=continue]');
    await page.locator('.escape-start').waitFor();
    assert.equal(await save(),before);
    assert.deepEqual(errors,[]);
    console.log(mobile?'EN mobile':'FR desktop','gazette, clues and replay save isolation OK');
    await page.close();
  }
} finally { await browser.close(); }
