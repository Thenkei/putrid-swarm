// node --import tsx tools/stash-check.mjs [dev | URL | extracted game] [shots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { fillTimberOrder } from './timber.mjs';
import { clockLabel, concealSpot, newCampaign, travelTo, visitBudget } from '../src/core/game.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4963,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const sizes = [[390,844],[320,568],[768,1024],[1024,768],[480,320],[568,320],[844,390],[1280,720]];

async function visit(lang,touch) {
  const viewport=touch?{width:390,height:844}:{width:1280,height:720};
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(13000);
  page.on('pageerror', e=>errors.push(e.message));
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const click=locator=>touch?locator.tap():locator.click();
  const act=selector=>click(page.locator(selector));
  const see=selector=>page.locator(selector).waitFor();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});};
  const start=travelTo({...newCampaign(7),hoursLeft:8},'hardware').value.state;
  await page.addInitScript(({key,lang,start})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(start));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start});
  const resume=async state=>{
    if(!page.url().startsWith('http')) await page.goto(url);
    else {
      if(state) await page.evaluate(({state,key})=>localStorage.setItem(key,JSON.stringify(state)),{state,key});
      await page.reload();
    }
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await see(state?.where==='home'?'.take-car':'.loc-leave button');
    await page.waitForTimeout(360);
  };
  const ribbon='.stash-tie[data-ribbon=tied]';
  const pin='[data-pin=hardware]';
  const lead='.outing-notes [data-lead=stash]';
  const home=async()=>{
    await act('.loc-leave button');
    await act('.travel-skip');
    await see('.take-car');
  };
  const spot=touch?'.place-list-item[data-line="0"]':'[data-spot="0"]';
  const pick=async i=>act(touch?'.place-list-item[data-line="'+i+'"]':'[data-spot="'+i+'"]');
  try {
    await resume();
    if (touch) {
      await act('.conceal-button');
      await page.locator('.place-shape.is-target').first().waitFor();
      assert.equal(await page.locator('.place-shape.is-target').count(),5);
      await shot('choose');
      await pick(0);
    } else {
      await page.locator(spot).click({ button:'right' });
      await see('.stash-choice[open]');
      await shot('choose');
      await act('.stash-choice .btn-primary');
    }
    await see(ribbon);
    assert.deepEqual((await read()).locations,concealSpot(start,0).locations);
    assert.equal((await read()).hoursLeft,start.hoursLeft-.25);
    await page.locator('#toast .toast').evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
    if(touch) {
      const note=await page.locator('#toast .toast').boundingBox();
      const stage=await page.locator('#game').boundingBox();
      assert.ok(note && note.height>=23 && note.x>=stage.x && note.y+note.height<=stage.y+stage.height);
    }
    await shot('tied');
    await resume();
    await see(ribbon);
    await home();
    await act('.notebook-shelf');
    await see(lead);
    await page.locator(lead).scrollIntoViewIfNeeded();
    await shot('notebook');
    const before=await read();
    await act(lead+' .notebook-trip');
    await see(pin+'[data-stash][aria-pressed=true]');
    await see('.map-stash');
    await act('.map-notes-back');
    await act('.map-notes [data-lead=stash]');
    const plan=visitBudget(before,LOCATIONS.hardware,1);
    const time=clockLabel(plan.hoursAfterReturn);
    await act('.map-stash');
    assert.equal(await page.locator('.return-time dd').innerText(),time);
    assert.equal(await page.locator('.map-stash').getAttribute('aria-pressed'),'true');
    await act('[data-adjust="1"]');
    assert.equal(await page.locator('.map-stash').getAttribute('aria-pressed'),'false');
    await act('.map-stash');
    assert.deepEqual(await read(),before);
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(130);
      await page.locator('.map-stash').scrollIntoViewIfNeeded();
      const clipped=await page.evaluate(()=>{
        const card=document.querySelector('.map-details');
        const button=document.querySelector('.map-stash');
        const rect=button.getBoundingClientRect();
        const bad=card.scrollWidth>card.clientWidth+1 || button.scrollWidth>button.clientWidth+1 ||
          !button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
        return bad?[card.clientWidth,card.scrollWidth,rect.toJSON()]:null;
      });
      assert.equal(clipped,null,width+'x'+height+' '+JSON.stringify(clipped));
      assert.equal(await page.locator('.return-time dd').innerText(),time);
      await shot('map-'+width);
    }
    await page.setViewportSize(viewport);
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    await see(ribbon);
    await page.waitForTimeout(400);
    const arrived=await read();
    assert.equal(arrived.outing.yardMinutes,Math.round(plan.hoursAfterReturn*60));
    await shot('return');
    await act(spot);
    await act('.salvage-back');
    assert.deepEqual(await read(),arrived);
    if(!touch) {
      const hit=await page.locator(ribbon).evaluate(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return document.elementFromPoint(x+width/2,y+height/2)?.closest('[data-spot]')?.dataset.spot;
      });
      assert.equal(hit,'0');
    }
    await act(spot);
    await fillTimberOrder(page,click);
    await page.locator(ribbon).waitFor({state:'detached'});
    assert.deepEqual((await read()).locations.hardware.covered,[]);
    await home();
    assert.equal((await read()).hoursLeft,plan.hoursAfterReturn);
    await act('.take-car');
    await see(pin);
    assert.equal(await page.locator(pin+'[data-stash], .map-notes [data-lead=stash]').count(),0);
    console.log(lang,'tie, save, notebook, one-search trip, 8 layouts, return, free inspection and collection OK');

    // Only the spring bin still holds materials. A thief who finds it leaves a receipt.
    const risky={...before,day:2,rng:9,locations:{...before.locations,hardware:{
      ...before.locations.hardware,covered:[2],searched:[0,1,3,4],lootCheckedDay:1,
    }}};
    await resume(risky);
    await act('.take-car');
    await act(pin);
    assert.match(await page.locator('.map-stash').innerText(),/vérifier|Check stash/i);
    assert.equal((await read()).springReceipt,'none');
    const torn=travelTo(risky,'hardware').value.state;
    assert.equal(torn.springReceipt,'left');
    await resume(torn);
    await see('.stash-tie[data-ribbon=torn]');
    await see('.has-receipt');
    await page.waitForTimeout(380);
    if(touch) {
      const subtitle=await page.locator('#subtitle.on').boundingBox();
      const list=await page.locator('.place-list').boundingBox();
      assert.ok(subtitle && subtitle.y+subtitle.height<list.y,'Looter caption stays off the list of spots');
    }
    await shot('torn');
    await pick(2);
    await see('.stash-note');
    await act('.stash-note .btn:not(.btn-primary)');
    assert.equal((await read()).springReceipt,'left');
    await see('.stash-tie[data-receipt]');
    await pick(2);
    await act('.stash-note .btn-primary');
    assert.equal((await read()).springReceipt,'held');
    assert.equal(await page.locator('.stash-tie[data-receipt],.has-receipt').count(),0);
    assert.equal((await read()).hoursLeft,torn.hoursLeft);
    // The torn ribbon stays on the thing, and no cross is laid on top of it.
    await see('.stash-tie[data-ribbon=torn]');
    assert.equal(await page.locator('.place-marker .lost').count(),0);
    await home();
    await act('.take-car');
    await see(pin);
    assert.equal(await page.locator(pin+'[data-stash]').count(),0);
    await resume({...before,hoursLeft:1.75});
    await act('.take-car');
    await see(pin+'[data-stash]');
    assert.equal(await page.locator('.map-notes [data-lead=stash]').count(),0);
    await act(pin);
    assert.ok(await page.locator('.map-stash').isDisabled());
    assert.equal(await page.locator('.map-loot').isVisible(),false);
    await shot('late');
    console.log(lang,'exposed lot, torn ribbon, receipt and insufficient daylight OK');
    if (!path || path==='dev') {
      // The centre of every knot has to lead to that very shelf. Other clues
      // and the new things that appear late in the week keep their own targets.
      for (const [width,height] of touch ? [[1280,720],[844,390],[480,320]] : [[1280,720]]) {
        await page.setViewportSize({width,height});
        const result=await page.evaluate(async ()=>{
          const { LocationScene }=await import('/src/scenes/location.ts');
          const { newCampaign, travelTo, concealableSpots, concealSpot }=await import('/src/core/game.ts');
          const { LOCATIONS }=await import('/src/core/data/locations.ts');
          const { markEpic }=await import('/src/core/epics.ts');
          const app=window.__app;
          const misses=[];
          let count=0;
          for(const [id,place] of Object.entries(LOCATIONS)) for (const day of [place.unlockDay,6]) {
            const visit=travelTo({...newCampaign(3),day},id).value.state;
            const room=markEpic({...visit,encounter:null},'familySeen');
            for(const index of concealableSpots(room)){
              app.state=concealSpot(room,index);
              app.swap(new LocationScene(app,id,null));
              if(innerWidth<1100) await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
              const knot=document.querySelector('.stash-tie');
              const b=knot.getBoundingClientRect();
              const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
              if(top?.closest('[data-spot]')?.dataset.spot!==String(index)) {
                misses.push([id,day,place.spots[index].key,top?.closest('button')?.getAttribute('aria-label')||top?.className]);
              }
              count++;
            }
          }
          return {count,misses};
        });
        console.log(lang,width,result.count,'ties checked');
        assert.deepEqual(result.misses,[]);
      }
    }
  } catch(error) {
    await shot('failed');
    throw error;
  } finally {await page.close();}
}
try {
  await visit('fr',false);
  await visit('en',true);
  assert.deepEqual(errors,[]);
} finally {await browser.close(); await server?.close();}
