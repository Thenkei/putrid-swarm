// node --import tsx tools/snack-check.mjs [dev | URL | demo game dir] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';
import { hearTip } from '../src/core/roadside.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const dev = !path || path === 'dev';
const demo = !dev && !path.startsWith('http');
const host = '127.0.0.1';
const server = dev ? await createServer({server:{host,port:4957,hmr:false,open:false}})
  : demo ? await preview({build:{outDir:resolve(path)},preview:{host,port:0}}) : null;
if (dev) await server.listen();
const url = server ? server.resolvedUrls.local[0] : path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const start = {...newGame(33), day:2, hoursLeft:8};

async function run(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const screens = !dev ? [size] : touch
    ? [[320,568],[360,640],[768,1024],[480,320],[568,320],[844,390],size]
    : [[640,360],[1920,1080],size];
  const page = await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(14000);
  page.on('pageerror', e => errors.push(e.message));
  const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const act = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'}) };
  const resume = async s => {
    if(s) await page.evaluate(({key,s})=>localStorage.setItem(key,JSON.stringify(s)),{key,s});
    await page.reload();
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
  };
  try {
    await page.addInitScript(lang=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);

    const d = page.locator('.find-dialog');
    const enter = async (label='counter') => {
      const spot = page.locator('.epic-find[data-find=menu]');
      await spot.waitFor();
      await page.waitForTimeout(500);
      const ok = page.getByRole('button',{name:'OK', exact:true});
      if (await ok.isVisible()) await ok.click();
      await shot(label+'-shop');
      await act(touch ? '.place-list-item[data-line="'+await spot.getAttribute('data-line')+'"]' : '.epic-find[data-find=menu]');
      await d.waitFor();
      await page.waitForTimeout(550);
      await shot(label);
    };
    const layout = async label=>{
      for(const [width,height] of screens){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(touch?160:560);
        const issues = await d.evaluate((root,checkPoints)=>{
          const issues=[];
          for (const n of root.querySelectorAll('.snack-papers button,.snack-hours,.lived-choices button,.lived-top button'+(checkPoints?',.room-point':''))) {
            if(!n.getClientRects().length) continue;
            const b=n.getBoundingClientRect();
            const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
            if(b.x < -1 || b.y < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1
              || n.scrollWidth > n.clientWidth+1 || n.scrollHeight>n.clientHeight+1
              || (n.tagName==='BUTTON' && !n.contains(top))) issues.push([n.className,n.innerText,Math.round(b.x),Math.round(b.y),top?.className]);
          }
          const paper = root.querySelector('.find-insert:not([hidden])');
          if(paper) {
            const b=paper.getBoundingClientRect(), frame=root.querySelector('.room-frame').getBoundingClientRect();
            if(b.left<frame.left || b.right>frame.right || b.top<frame.top || b.bottom>frame.bottom)
              issues.push(['clipped paper',b.x,b.y,b.width,b.height]);
          }
          return issues;
        },label==='counter');
        if(issues.length) errors.push({label,lang,width,issues});
        await shot(label);
      }
    };
    const goHome = async () => {
      await act('.loc-leave button');
      await act('.travel-skip');
      await page.locator('.take-car').waitFor();
    };
    await resume(start);
    await act('.take-car');
    assert.equal(await page.locator('[data-lead=snack]').count(),0);
    await act('[data-pin=shed]');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    await act('.road-choices button:first-child');
    await act('[data-destination=grocery]');
    await enter();
    await layout('counter');
    const first = touch ? 1 : 0;
    const points = d.locator('.room-point');
    const tabs = d.locator('.snack-papers button');
    if(touch) await points.nth(first).tap();
    else await points.nth(first).press('Enter');
    assert.equal(await d.locator('.find-actions button').count(),0);
    assert.equal((await read()).flags['epic.notes.menu'],1<<first);
    await page.waitForTimeout(600);
    await shot('first');
    await resume();
    await enter('saved');
    assert.equal(await tabs.nth(first).getAttribute('data-read'),'true');
    assert.equal(await tabs.nth(1-first).getAttribute('data-read'),'false');
    await act('.at-snack .lived-leave');
    await goHome();
    assert.equal((await read()).hoursLeft,6.5);
    await act('.take-car');
    await act('.map-notes [data-lead=snack]');
    await act('.map-snack');
    await page.waitForTimeout(380);
    await shot('plan');
    assert.equal(await page.locator('.return-time dd').innerText(),'14:00');
    await act('[data-adjust="1"]');
    assert.equal(await page.locator('.map-snack').getAttribute('aria-pressed'),'false');
    await act('.map-snack');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    await enter('again');
    assert.equal((await read()).outing.yardMinutes,300);
    await tabs.nth(1-first).click();
    await tabs.nth(first).click();
    await tabs.nth(1-first).click();
    await d.locator('.find-actions button').waitFor();
    await layout('both');
    await act('.at-snack .find-actions button');
    await page.waitForTimeout(750);
    await layout('taken');
    assert.equal(await d.locator('.find-said:visible').count(),0);
    assert.equal(await d.locator('.snack-page.is-gone,.snack-menu.is-gone').count(),2);
    const kept=await read();
    assert.equal(kept.flags['epic.menu'],1);
    assert.equal(kept.hoursLeft,5.75);
    await act('.at-snack .lived-leave');
    await d.waitFor({state:'detached'});
    assert.equal(await page.locator('.snack-lead').count(),0);
    await goHome();
    assert.equal((await read()).hoursLeft,5);
    await act('.house-room-calls[data-room=stove]');
    await page.locator('.refuge-room').waitFor();
    await page.waitForTimeout(600);
    await shot('home');
    console.log(lang,'OK mail, counter, reload, return to shop, drawing, kitchen');
    await resume(hearTip({...start,hoursLeft:1.5},'mail'));
    await act('.take-car');
    await act('[data-pin=grocery]');
    await act('.map-snack');
    await shot('last');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    await enter('late');
    await tabs.last().click();
    await tabs.first().click();
    await act('.at-snack .find-actions button');
    await d.locator('.snack-hours').waitFor();
    await page.waitForTimeout(800);
    assert.equal(await d.locator('.find-said:visible').count(),0);
    assert.match(await d.locator('.snack-hours').innerText(),/19:00/);
    await shot('dusk');
    console.log(lang,'OK two papers with no time to search');
  } catch(e) { await shot('error');console.log(JSON.stringify(errors));throw e; }
  finally {await page.close()}
}
try {
  await run('fr',true);
  await run('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); if(server) await server.close(); }
