// node --import tsx tools/search-review-check.mjs [URL or extracted game] [captures] [demo]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { endsInFullLines } from './last-lines.mjs';
import { getCaught } from './reach-hand.mjs';
import { dropTimber, fillTimberOrder } from './timber.mjs';
import { newCampaign, travelTo, prepareSearch, searchAttemptKey, concealSpot } from '../src/core/game.ts';
import { circuitFreeTurns, circuitTiles, spotRng } from '../src/core/scavenge.ts';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { makeNoise, NOISE_PER_LOST_SEARCH } from '../src/core/street-noise.ts';
import { distractAfterMiss } from '../src/core/search-review.ts';
import { streetLight } from '../src/core/day-rhythm.ts';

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
  const lift=async correct=>{
    if(correct) return fillTimberOrder(page,click);
    await dropTimber(page,click);
    await page.locator('.search-review').waitFor();
  };
  try {
    await resume();
    const before=await read();
    await act(spot(0));
    await lift(false);
    const failed=await read();
    assert.equal(await page.locator('.review-photo .search-window').getAttribute('data-step'),'1');
    assert.equal(await page.locator('.review-photo').getAttribute('data-light'),streetLight(before.hoursLeft),'the review keeps the hour of the search');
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
      await endsInFullLines(page,'.review-message');
    }
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    await act('.review-inspect');
    await page.locator('.attempt-frozen').waitFor();
    assert.equal(await page.locator('.stack-piece.missed-choice').count(),1);
    assert.ok(await page.locator('.stack-piece.pinning').count()>0,'what was still on it is shown');
    assert.equal(await page.locator('.salvage-board button:enabled').count(),0);
    assert.match(await text('.salvage-status'),/\d+ (pièce|piece)/);
    await shot('fallen');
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
    assert.equal(await page.locator('.salvage-photo .search-window').getAttribute('data-step'),'1');
    await lift(false);
    assert.equal(await page.locator('.review-photo .search-window').getAttribute('data-step'),'2');
    const second=await read();
    if (touch) await act('.salvage-retry');
    else {
      await page.keyboard.press('r');
      assert.deepEqual(await read(),second,'R never spends campaign time');
      await page.keyboard.press('h');
      await page.locator('.attempt-frozen .salvage-note').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.salvage-retry').focus();
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      assert.ok(await page.locator('.salvage-note').isVisible(),'retry keeps a requested hint');
    }
    assert.equal(await page.locator('.salvage-photo .search-window').getAttribute('data-step'),'2');
    await shot('listening');
    const retry=prepareSearch(second,0).value;
    const {paidSearch,...charged}=await read();
    assert.equal(paidSearch.move.kind,'start');
    assert.deepEqual(charged,retry.paid);
    await lift(true);
    await page.locator('.scavenge').waitFor({state:'detached'});
    assert.deepEqual((await read()).outing.trunk,retry.graded('rough').state.outing.trunk);
    assert.equal(await page.locator('.loot-pop .find-portrait').getAttribute('data-item'),'wood');
    assert.equal(await page.locator('.find-thought').count(),0);
    assert.equal((await read()).hoursLeft,retry.paid.hoursLeft);
    console.log(lang,'9 layouts, keyboard, escape, reload, paid retry and actual reduced haul OK');

    await resume(room('hardware',2.25));
    await act(spot(0));
    await lift(false);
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
    const loud=makeNoise(one,NOISE_PER_LOST_SEARCH-1);
    await resume(loud);
    await act(spot(0));
    await lift(false);
    // The gauge is full on the noise that costs the search, not empty again.
    assert.match(await text('.review-noise'),/●●● · −1/);
    assert.equal(await page.locator('.review-photo .search-window').getAttribute('data-step'),'3');
    assert.equal(await page.locator('.salvage-retry').count(),0);
    await shot('noise');
    await act('.salvage-home');
    await act('.travel-skip');
    await page.locator('.take-car').waitFor();
    assert.equal((await read()).hoursLeft,1);
    console.log(lang,'cover at exact deadline, noise stops retry, direct drive home OK');

    await resume(loud);
    await act(spot(0));
    await lift(false);
    const diverted=distractAfterMiss(loud,await read(),0);
    assert.ok(diverted);
    assert.match(await text('.salvage-lure'),/10 min/);
    await act('.salvage-lure');
    await page.locator('.review-photo .search-window[data-step="0"]').waitFor();
    assert.equal(await page.locator('.salvage-lure').count(),0);
    assert.match(await text('.review-stamp'),/40 min/);
    assert.match(await text('.salvage-retry'),/18:40/);
    assert.deepEqual(await read(),diverted);
    await shot('diverted');
    await act('.review-inspect');
    await page.keyboard.press('Escape');
    await page.locator('.salvage-retry').waitFor();
    await resume();
    await act(spot(0));
    await page.locator('.salvage-photo .search-window[data-step="0"]').waitFor({state:'attached'});
    await lift(true);
    await page.locator('.scavenge').waitFor({state:'detached'});
    const retried=prepareSearch(diverted,0).value.graded('rough').state;
    assert.deepEqual((await read()).outing.trunk,retried.outing.trunk);
    assert.equal((await read()).hoursLeft,retried.hoursLeft);
    console.log(lang,'diversion, reload, paid retry and reduced haul OK');

    await resume(makeNoise(room('hardware',8),NOISE_PER_LOST_SEARCH-1));
    await act(spot(0));
    await lift(false);
    assert.equal(await page.locator('.review-option').count(),4);
    for (const [width,height] of [[320,568],[480,320],[390,844],[1280,720]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(140);
      await shot(width+'-clock');
      const overflow=await page.locator('.review-page,.review-option,.review-inspect').evaluateAll(elements=>
        elements.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className));
      assert.deepEqual(overflow,[],lang+' clock '+width);
    }
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    await act('.salvage-lure');
    await page.locator('.review-photo .search-window[data-step="0"]').waitFor();
    assert.equal(await page.locator('.salvage-lure').count(),0);
    // Let the double-tap protection expire before committing the next half hour.
    await page.waitForTimeout(520);
    await act('.salvage-retry');
    await page.locator('.salvage-photo .search-window[data-step="0"]').waitFor({state:'attached'});
    await lift(false);
    assert.equal(await page.locator('.review-photo .search-window').getAttribute('data-step'),'1');
    assert.equal(await page.locator('.salvage-lure').count(),0);
    assert.match(await text('.review-stamp'),/30 min/);
    console.log(lang,'four choices, next noise after the clock OK');

    if (!touch && mode!=='demo') {
      // Saturday. The first search gets us home at exactly 10:00.
      const saturday=makeNoise(room('hardware',11,7),NOISE_PER_LOST_SEARCH-1);
      await resume(saturday);
      await act(spot(0));
      await lift(false);
      const unspent=await read();
      for (const [offer,arrival] of [['retry','10:30'],['cover','10:15'],['lure','10:10']]) {
        const button='.salvage-'+offer;
        await act(button);
        await page.locator('.convoy-choice[open]').waitFor();
        assert.ok((await text('.convoy-choice strong')).includes(arrival));
        await page.keyboard.press('Escape');
        await page.locator('.convoy-choice').waitFor({state:'detached'});
        assert.deepEqual(await read(),unspent);
        assert.ok(await page.locator(button).isEnabled());
      }
      await act('.salvage-lure');
      await act('.convoy-choice .btn:last-child');
      await page.locator('.review-photo .search-window[data-step="0"]').waitFor();
      assert.deepEqual(await read(),distractAfterMiss(saturday,unspent,0));
      console.log(lang,'convoy cancellation preserves offers, diversion charged once OK');
    }

    // This timber is all the house needs. Reach home early enough to use it.
    const yard=room('hardware',6);
    await resume({...yard,inventory:{...yard.inventory,wood:0},yard:{...yard.yard,houseHp:84}});
    await act(spot(0));
    assert.equal(await page.locator('.search-window').count(),0);
    await lift(true);
    await page.locator('.find-thought').waitFor();
    assert.match(await text('.find-thought'),/temps de réparer|time for repairs/);
    assert.equal(await page.locator('.loot-pop .find-portrait').getAttribute('data-item'),'wood');
    const delays=await page.locator('.loot-pop, .loot-pop .find-portrait')
      .evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).animationDelay));
    assert.deepEqual(delays,['0s','0s'],'the haul and its portrait appear together on collection');
    await page.waitForTimeout(touch?80:1050);
    const pop=await page.locator('.loot-pop').boundingBox();
    assert.ok(pop.x>=0&&pop.y>=0&&pop.x+pop.width<=viewport.width&&pop.y+pop.height<=viewport.height);
    await shot('wood');
    console.log(lang,'three street paintings, quiet return, timely wood for repairs OK');

    if(!touch) {
      const shop=room();
      await resume(shop);
      await act(spot(5));
      const board=circuitTiles(spotRng(shop.seed,'hardware','detector',searchAttemptKey(shop)), PUZZLE_CURVE[puzzleLevel(shop)].circuit);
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

      // The tool wall is played in rhythm: the press after the last miss was meant for it, not for what the sheet has laid
      // in the same place. Held off, it leaves nothing undone: the hand that goes to an option is answered at once.
      const beatTools=async()=>{
        await resume(room('shed',8));
        await act(spot(4));
        const tool=page.locator('.board-timing button.salvage-piece').first();
        await tool.waitFor();
        await page.waitForTimeout(700);
        const {x,y,width,height}=await tool.boundingBox();
        await page.mouse.move(x+width/2,y+height/2);
        for(let n=0;n<40&&!await page.locator('.search-review').count();n++){
          // Beside the mark every time, however slowly the page answers: what is caught would win the tool.
          await page.waitForFunction(()=>!document.querySelector('.catch-ready'));
          await page.mouse.down();
          await page.mouse.up();
          await page.waitForTimeout(n%2?750:250);
        }
        await page.locator('.search-review').waitFor();
      };
      await beatTools();
      const lost=await read();
      for(let n=0;n<3;n++){
        await page.mouse.down();
        await page.mouse.up();
        await page.waitForTimeout(90);
      }
      assert.deepEqual(await read(),lost,'a press meant for the tools charges nothing');
      assert.ok(await page.locator('.search-review').isVisible(),'nor does it leave the sheet');
      await act('.salvage-home');
      await page.locator('.search-review').waitFor({state:'detached'});
      console.log(lang,'a press meant for the last game does nothing on its sheet OK');
      await resume(room());
      await act(spot(2));
      await getCaught(page);
      await act('.review-inspect');
      // The lid lies on the hand as it fell, and the beat has stopped.
      const scene=()=>page.locator('.scene-bench').innerHTML();
      const held=await scene();
      await page.waitForTimeout(900);
      assert.equal(await scene(),held);
      await shot('caught');
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('.review-inspect:focus').count());
      if(mode!=='demo') {
        await resume(room('police',7,3));
        await act(spot(1));
        await lift(false);
        await act('.salvage-retry');
        await lift(false);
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
  await Promise.all([visit('fr',false), visit('en',true)]);
  assert.deepEqual(errors,[]);
} finally {await browser.close(); await server?.close();}
