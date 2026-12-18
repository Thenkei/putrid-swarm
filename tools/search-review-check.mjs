// node --import tsx tools/search-review-check.mjs [URL or extracted game] [captures] [demo]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, travelTo, prepareSearch, searchAttemptKey, concealSpot } from '../src/core/game.ts';
import { circuitFreeTurns, circuitTiles, spotRng } from '../src/core/scavenge.ts';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { makeNoise, NOISE_PER_LOST_SEARCH } from '../src/core/street-noise.ts';

const [path, dir, mode] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4959,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
function room(id='hardware',hoursLeft=3,day=1) {
  const state=travelTo({...newCampaign(7),hoursLeft,day},id,60).value.state;
  return {...state, encounter:null, outing:{...state.outing,major:true}};
}
const sizes=[[390,844],[320,568],[412,915],[768,1024],[1024,768],[480,320],[568,320],[844,390],[1280,720]];
async function visit(lang,touch) {
  const viewport=touch?{width:390,height:844}:{width:1280,height:720};
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(13000);
  page.on('pageerror', e=>errors.push(e.message));
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const click=locator=>touch?locator.tap():locator.click();
  const act=selector=>click(page.locator(selector));
  const spot=i=>touch?'.place-list-item[data-line="'+i+'"]':'[data-spot="'+i+'"]';
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});};
  const text=selector=>page.locator(selector).innerText();
  await page.addInitScript(({key,lang,start})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(start));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start:room()});
  const resume=async state=>{
    if(!page.url().startsWith('http')) await page.goto(url);
    else {
      if(state) await page.evaluate(({state,key})=>localStorage.setItem(key,JSON.stringify(state)),{state,key});
      await page.reload();
    }
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.locator('.loc-leave button').waitFor();
    await page.waitForTimeout(360);
  };
  const weigh=async correct=>{
    const goal=parseInt(await text('.scale-target'),10);
    const weights=page.locator('.salvage-weights button');
    const values=await weights.evaluateAll(nodes=>nodes.map(b=>Number(b.value)));
    const a=values.findIndex((v,i)=>values.some((w,j)=>i!==j && (v+w===goal)===correct));
    const b=values.findIndex((v,j)=>a!==j && (v+values[a]===goal)===correct);
    assert.ok(a>=0 && b>=0);
    await click(weights.nth(a)); await click(weights.nth(b));
    if(!correct) await page.locator('.search-review').waitFor();
  };
  try {
    await resume();
    const before=await read();
    await act(spot(0));
    await weigh(false);
    const failed=await read();
    const expected=prepareSearch(before,0).value.failure;
    // The first save also writes the opening journal and creates the rewind history.
    for(const field of ['hoursLeft','where','outing','inventory','rng','flags','locations','totals'])
      assert.deepEqual(failed[field],expected[field],field);
    assert.match(await text('.salvage-home'),/18:00/);
    assert.match(await text('.salvage-cover'),/18:15/);
    assert.match(await text('.salvage-retry'),/18:30/);
    assert.equal(await page.locator('.review-haul [data-resource=wood]').getAttribute('data-amount'),'+5');
    await page.keyboard.press('Enter');
    assert.deepEqual(await read(),failed);
    assert.ok(await page.locator('.search-review').isVisible());
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.review-inspect:focus').count());
    for(const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(120);
      const issues=await page.evaluate(()=>{
        const bad=[];
        for(const e of document.querySelectorAll('.search-review,.review-page,.review-stamp,.search-review button,.review-time,.review-message')){
          const b=e.getBoundingClientRect();
          if(b.x<-.5||b.y<-.5||b.bottom>innerHeight+.5||b.right>innerWidth+.5||e.scrollWidth>e.clientWidth+1) bad.push([e.className,'clipped',b.toJSON(),getComputedStyle(e).minHeight,getComputedStyle(e.parentElement).gridTemplateRows]);
          if(e.tagName==='BUTTON' && (b.height<43.9||!e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))) bad.push(e.className+' obscured');
        }
        return bad;
      });
      await shot(width+'-retry');
      assert.deepEqual(issues,[],width+'x'+height);
    }
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    await act('.review-inspect');
    await page.locator('.attempt-frozen').waitFor();
    assert.equal(await page.locator('.salvage-weights button[aria-pressed=true]').count(),2);
    assert.equal(await page.locator('.salvage-board button:enabled').count(),0);
    assert.match(await text('.salvage-status'),/\d+ m .*\d+ m/);
    await shot('weighed');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('.review-inspect:focus').count());
    assert.deepEqual(await read(),failed);
    await act('.review-inspect');
    await act('.salvage-back');
    await page.keyboard.press('Escape');
    await page.locator('.search-review').waitFor({state:'detached'});
    assert.deepEqual(await read(),failed);
    await resume();
    assert.match(await text(spot(0)),/lot réduit|reduced haul/i);
    await act(spot(0));
    await weigh(false);
    const second=await read();
    await act('.salvage-retry');
    const retry=prepareSearch(second,0).value;
    const {paidSearch,...charged}=await read();
    assert.equal(paidSearch.move.kind,'start');
    assert.deepEqual(charged,retry.paid);
    await weigh(true);
    await page.locator('.scavenge').waitFor({state:'detached'});
    assert.deepEqual((await read()).outing.trunk,retry.graded('rough').state.outing.trunk);
    assert.equal((await read()).hoursLeft,retry.paid.hoursLeft);
    console.log(lang,'9 layouts, keyboard, escape, reload, paid retry and actual reduced haul OK');

    await resume(room('hardware',2.25));
    await act(spot(0));
    await weigh(false);
    const saved=await read();
    assert.equal(await page.locator('.salvage-retry').count(),0);
    assert.match(await text('.salvage-cover'),/19:00/);
    await shot('last-minute');
    await act('.salvage-cover');
    assert.deepEqual(await read(),concealSpot(saved,0));
    await resume();
    assert.ok(await page.locator('[data-spot="0"].covered').count());
    const base=room();
    const one={...base,locations:{...base.locations,hardware:{...base.locations.hardware,searched:[1,2,3,4,5]}}};
    await resume(makeNoise(one,NOISE_PER_LOST_SEARCH-1));
    await act(spot(0));
    await weigh(false);
    assert.match(await text('.review-noise'),/−1/);
    assert.equal(await page.locator('.salvage-retry').count(),0);
    await shot('noise');
    await act('.salvage-home');
    await act('.travel-skip');
    await page.locator('.take-car').waitFor();
    assert.equal((await read()).hoursLeft,1);
    console.log(lang,'cover at exact deadline, noise stops retry, direct drive home OK');

    if(!touch) {
      const shop=room();
      await resume(shop);
      await act(spot(1));
      const board=circuitTiles(spotRng(shop.seed,'hardware','meshrolls',searchAttemptKey(shop)), PUZZLE_CURVE[puzzleLevel(shop)].circuit);
      for(let n=0;n<circuitFreeTurns(board)+4;n++) await click(page.locator('.wire-grid button').first());
      await act('.board-circuit > button');
      await page.locator('.search-review').waitFor();
      assert.match(await text('.review-stamp'),/34 min/);
      assert.match(await text('.salvage-home'),/18:04/);
      assert.match(await text('.salvage-retry'),/18:34/);
      await shot('circuit');
      const fumbled=await read();
      await act('.review-inspect');
      await page.locator('.attempt-frozen .wire-grid .missed-choice').waitFor();
      await shot('broken-circuit');
      await act('.salvage-back');
      assert.deepEqual(await read(),fumbled);
      console.log(lang,'four extra minutes kept on a failed circuit OK');
      await resume(room());
      await act(spot(2));
      await page.waitForFunction(()=> {
        const pos=parseFloat(document.querySelector('.catch-needle')?.style.getPropertyValue('--needle'));
        return pos<5 || pos>95;
      });
      await act('.catch-action');
      if(await page.locator('.catch-action').count() && !await page.locator('[data-impact=miss]').count()) await act('.catch-action');
      await act('.review-inspect');
      const position=()=>page.locator('.catch-needle').getAttribute('style');
      const held=await position();
      await page.waitForTimeout(380);
      assert.equal(await position(),held);
      await shot('needle');
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('.review-inspect:focus').count());
      if(mode!=='demo') {
        await resume(room('police',7,3));
        await act(spot(1));
        await weigh(false);
        await act('.salvage-retry');
        await weigh(false);
        await shot('chief');
        assert.equal(await page.locator('.salvage-home,.salvage-retry').count(),0);
        await act('.salvage-cover');
        await page.locator('.chief-station').waitFor();
        assert.equal((await read()).flags['chief:escortedVisit'],1);
        assert.deepEqual((await read()).locations.police.covered,[1]);
        console.log(lang,'officer still speaks after the final stash OK');
      }
    }
  } finally {await page.close();}
}
try {
  await visit('fr',false);
  await visit('en',true);
  assert.deepEqual(errors,[]);
} finally {await browser.close(); await server?.close();}
