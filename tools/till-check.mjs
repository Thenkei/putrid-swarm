// node --import tsx tools/till-check.mjs [dev | URL | extracted game] [screenshots]
import { bringBoth } from './reach-hand.mjs';
import { shellBoxIndex } from '../src/core/shell-trail.ts';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch, pressThing } from './browser.mjs';
import { clockLabel, newGame, travelTo, visitBudget } from '../src/core/game.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4957,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const counter=shellBoxIndex('hardware');
const dev = !path || path==='dev';

async function run(lang,touch) {
  const size=touch?[390,844]:[1280,720];
  const sizes=!dev?[size]:touch?[[320,568],[360,640],[768,1024],[480,320],[568,320],[844,390],size]:[[1920,1080],size];
  const page=await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>errors.push(e.message));
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const act=q=>touch?page.locator(q).tap():page.locator(q).click();
  const shot=async label=>{if(dir)await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'})};
  async function layouts(label,selector){
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(140);
      if(label==='map')await page.locator('.map-shell-lead').scrollIntoViewIfNeeded();
      const clipped=await page.evaluate(selector=>{
        const issues=[];
        for(const n of document.querySelectorAll(selector)){
          const b=n.getBoundingClientRect();
          if(b.x< -1||b.y< -1||b.right>innerWidth+1||b.bottom>innerHeight+1||n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1)
            issues.push([n.className||n.tagName,n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight,Math.round(b.right),Math.round(b.bottom)]);
          if(n.matches('button:enabled')){
            if(!n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))issues.push(n.className+' covered');
            if(b.height<43)issues.push(n.className+' short');
          }
        }
        return issues;
      },selector);
      if(clipped.length)errors.push({label,lang,width,clipped});
      await shot(label);
    }
  }
  const state={...newGame(7),day:2,hoursLeft:8,shells:2,flags:{'shells:bookRead':1}};
  const resume=async s=>{
    if(s)await page.evaluate(({key,s})=>localStorage.setItem(key,JSON.stringify(s)),{key,s});
    await page.reload();
    if(touch)await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.locator(s?.where==='home'?'.take-car':'.loc-leave button').waitFor();
    await page.waitForTimeout(360);
  };
  const open=async()=>{
    await pressThing(page.locator('[data-spot="'+counter+'"]'));
    await bringBoth(page);
    await page.locator('.till-drawer').waitFor();
  };
  const box=n=>'.till-drawer button:has([data-gauge="'+n+'"])';
  const inspect='.salvage-brief,.salvage-play,.till-drawer,.till-drawer button,.till-book,.till-clues,.search-return,.salvage-status';
  try{
    await page.addInitScript(lang=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);
    await resume(state);
    await act('.take-car');
    await act('[data-pin=hardware]');
    const before=await read();
    await act('.map-shell-lead');
    const plan=visitBudget(state,LOCATIONS.hardware,1);
    assert.equal(await page.locator('.return-time dd').innerText(),clockLabel(plan.hoursAfterReturn));
    assert.deepEqual(await read(),before);
    await layouts('map','.map-shell-lead,.map-actions .btn-primary');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
    await act('.road-talk button:last-child');
    await page.locator('.loc-leave button').waitFor();
    await page.waitForTimeout(420);
    assert.equal((await read()).outing.yardMinutes,360);
    await open();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.till-entry').count(),1);
    assert.equal(await page.locator('.till-drawer').getAttribute('data-stage'),'choose');
    assert.equal(await page.locator('.salvage-choice.aiming').count(),0);
    if (!touch) {
      await page.locator(box(12)).hover();
      assert.equal(await page.locator('.salvage-choice.aiming').count(),1);
      await page.mouse.move(0,0);
    }
    await layouts('choose',inspect);
    // The sheet grows to what the box holds: when the find is laid on it, it still has the height it had.
    await page.evaluate(()=>{
      const sheet=document.querySelector('.salvage-case'),height=()=>Math.round(sheet.getBoundingClientRect().height);
      window.turned={before:height()};
      new MutationObserver((_,watch)=>{
        if(!sheet.querySelector('.till-found'))return;
        window.turned.after=height();
        watch.disconnect();
      }).observe(sheet,{childList:true,subtree:true});
    });
    if(!touch) {
      await page.locator(box(12)).focus();
      await page.keyboard.press('Enter');
    }else await act(box(12));
    await page.locator('.till-found').waitFor();
    const turned=await page.evaluate(()=>window.turned);
    if(!touch)assert.equal(turned.after,turned.before,'the sheet jumped to the find');
    assert.equal(await page.locator('.till-rounds i').count(),3);
    assert.match(await page.locator('.salvage-status').innerText(),/5/);
    assert.equal((await read()).outing.shells,undefined);
    await layouts('take',inspect);
    await act('.till-found + button');
    await page.locator('.scavenge').waitFor({state:'detached'});
    assert.equal((await read()).outing.shells,3);
    assert.equal((await read()).shells,2);
    await act('.loc-leave button');
    await act('.travel-skip');
    await page.locator('.take-car').waitFor();
    assert.equal((await read()).hoursLeft,6);
    assert.equal((await read()).shells,5);
    await act('.take-car');
    await act('[data-pin=hardware]');
    await page.locator('.map-plan').waitFor();
    assert.equal(await page.locator('.map-shell-lead,[data-pin=hardware] [data-lead=shells]').count(),0);
    await act('[data-pin=garage]');
    await page.locator('.map-shell-lead').waitFor();

    // Put the direct drive home six minutes away from dusk, with no clue yet read.
    const arrival=travelTo({...state,flags:{},hoursLeft:2.1},'hardware',6).value.state;
    await resume(arrival);
    await open();
    assert.equal(await page.locator('.till-entry,.till-hull').count(),0);
    assert.match(await page.locator('.salvage-status').innerText(),/−6 min/);
    const paid=await read();
    await act('.till-book');
    await page.locator('.cash-book').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.cash-book').waitFor({state:'detached'});
    await page.locator('.till-entry').waitFor();
    const seen=await read();
    assert.equal(seen.flags['shells:bookRead'],state.day);
    assert.equal(seen.hoursLeft,paid.hoursLeft);
    await act(box(16));
    assert.match(await page.locator('.salvage-status').innerText(),/−6 min/);
    assert.match(await page.locator('.search-return').innerText(),/19:00.*6/);
    assert.equal((await read()).hoursLeft,LOCATIONS.hardware.travelHours);
    // The wrong box is struck out on its own label: the stroke ends where the box does.
    assert.equal(await page.locator('.till-rejected .till-carton').evaluate(box=>{
      const b=box.getBoundingClientRect(),s=box.querySelector('.carton-struck').getBoundingClientRect();
      return s.width>0&&s.left>b.left&&s.right<b.right&&s.top>b.top&&s.bottom<b.bottom;
    }),true,'the stroke keeps to the wrong box');
    assert.equal(await page.locator(box(12)+' .carton-struck').isVisible(),false);
    await layouts('late',inspect);
    await act(box(12));
    await act('.till-found + button');
    const taken=await read();
    assert.equal(taken.flags['shells:bookRead'],state.day);
    assert.equal(taken.flags['shells:strayed'],1);
    assert.equal(taken.outing.shells,3);
    assert.equal(taken.hoursLeft,LOCATIONS.hardware.travelHours);

    // Empty margin. Put the box back. On resumption the first mistake must stand.
    await resume({...arrival,hoursLeft:LOCATIONS.hardware.travelHours+.5,flags:{}});
    await open();
    await act('.till-book');
    await act('.paper-scene .lived-leave');
    await page.locator('.till-entry').waitFor();
    await act(box(16));
    assert.doesNotMatch(await page.locator('.salvage-status').innerText(),/15|−/);
    await act('.salvage-back');
    const left=await read();
    assert.deepEqual(left.locations.hardware.searched,[]);
    assert.equal(left.outing.shells,undefined);
    assert.equal(left.flags['shells:strayed'],1);
    assert.equal(left.flags['shells:bookRead'],state.day);
    assert.equal(left.hoursLeft,LOCATIONS.hardware.travelHours);
    await resume({...left,hoursLeft:4});
    await open();
    assert.equal(await page.locator(box(16)).count(),0);
    assert.equal(await page.locator('.till-entry').count(),1);
    await shot('again');

    // The ribbon and a lead in the same shop offer one search, not two paid stops.
    await resume({...state, locations:{...state.locations, hardware:{
      ...state.locations.hardware, visits:1, covered:[2], lootCheckedDay:state.day,
    }}});
    await act('.take-car');
    await act('[data-pin=hardware]');
    const shared = page.locator('.map-stash.map-shell-lead');
    await shared.waitFor();
    assert.equal(await shared.locator('.stash-time').count(),1);
    assert.match(await shared.innerText(), /Ou · |Or · /);
    await act('.map-shell-lead');
    assert.equal(await page.locator('.return-time dd').innerText(),clockLabel(plan.hoursAfterReturn));
    await shot('both');
    console.log(lang,'OK',sizes.length,'layouts, map to home, book, reserve, 6 and 0 min, put back and reload');
  }catch(e){await shot('error');console.log(JSON.stringify(errors)); throw e}
  finally{await page.close()}
}
try{
  await Promise.all([run('fr',true), run('en',false)]);
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close()}
