// node --import tsx tools/dusk-check.mjs [dev | URL | extracted game] [shots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, newGame } from '../src/core/game.ts';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { noteFailingCamera } from '../src/core/orchard.ts';
import { pokeTins } from '../src/core/rattle.ts';
import { hangSiren, setSirenCall } from '../src/core/siren.ts';
import { duskChoices } from '../src/core/dusk.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4965,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const sizes = [[390,844],[320,568],[768,1024],[720,900],[1024,768],[740,360],[667,375],[480,320],[568,320],[844,390],[1280,720]];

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


  const base=newCampaign(11);
  const parcel={...base,day:2,hoursLeft:.75,yard:{...base.yard,houseHp:53}};
  const root='.dusk-check[open]';
  const ask='.day-actions > button:last-child';
  await page.addInitScript(({key,lang,start})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(start));
    for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
  },{key,lang,start:parcel});
  const resume=async state=>{
    if(!page.url().startsWith('http')) await page.goto(url);
    else {
      if(state) await page.evaluate(({state,key})=>localStorage.setItem(key,JSON.stringify(state)),{state,key});
      await page.reload();
    }
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
    await see(touch ? '.yard-desk .topbar' : '.yard-home');
    await see(ask);
    await page.waitForTimeout(360);
  };
  const dusk=async()=>{
    if(await page.locator('.yard-jumps').isVisible()) await act('.yard-jumps button:last-child');
    await act(ask);
  };
  const task=name=>act(root+' [data-task='+name+']');
  const layout=async label=>{
    for(const [width,height] of touch?sizes:[[1024,768],[1280,720],[1920,1080]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(120);
      const issues=await page.evaluate(()=>{
        const issues=[];
        const r=n=>n.getBoundingClientRect();
        const panel=document.querySelector('.dusk-check');
        const list=panel.querySelector('.dusk-tasks');
        const picture=panel.querySelector('.dusk-picture');
        if((picture && r(picture).height<95)||r(list).height<44)issues.push(['short',picture && r(picture).height,r(list).height]);
        if(picture && r(picture).right>r(list).left+1&&r(picture).bottom>r(list).top+1) issues.push('overlap');
        for(const n of [panel,...panel.querySelectorAll('button,h2,canvas,.dusk-tasks,.dusk-caption,.dusk-follow')]) {
          const box=r(n);
          if(box.left<-.6||box.right>innerWidth+.6||n.scrollWidth>n.clientWidth+1)
            issues.push(['width',n.className||n.tagName,box.x,box.width,n.scrollWidth,n.clientWidth]);
          if(n!==list&&n.scrollHeight>n.clientHeight+1) issues.push(['height',n.className,n.scrollHeight,n.clientHeight]);
          if(n.matches('button')&&box.height<43.95)issues.push(['small button',n.className,box.height]);
          if(list.contains(n)&&n!==list)continue;
          if(box.top<-.6||box.bottom>innerHeight+.6)issues.push(['outside',n.className,box.top,box.bottom]);
          if(n.matches('button')&&!n.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))
            issues.push(['covered',n.className]);
        }
        return issues;
      });
      await shot(label+'-'+width);
      assert.deepEqual(issues,[],lang+' '+label+' '+width+' '+JSON.stringify(issues));
    }
    await page.setViewportSize(viewport);
  };
  try {
    await resume();
    const before=await read();
    await dusk();
    await see(root);
    assert.match(await page.locator('#wait-night-question').innerText(),/45 min/);
    assert.equal(await page.locator('.dusk-hedges button').count(),touch ? 4 : 0);
    assert.deepEqual(await page.locator('.dusk-build').evaluateAll(nodes=>nodes.map(n=>n.dataset.build)),touch ? duskChoices(parcel).build : []);
    assert.match(await page.locator('[data-task=repair]').innerText(),/53 → 68/);
    await layout('evening');
    if (touch) {
      const trace=()=>page.locator('.dusk-picture canvas:last-of-type').evaluate(n=>n.toDataURL());
      await act('[data-hedge=grange]');
      const barn=await trace();
      await act('[data-hedge=verger]');
      assert.notEqual(await trace(),barn);
    } else {
      assert.equal(await page.locator('.dusk-picture, .dusk-plans, .dusk-routes').count(),0);
      assert.ok(await page.locator('.dusk-compact .bare').isVisible());
    }
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await page.locator(root).waitFor({state:'detached'});
    assert.deepEqual(await read(),before);
    assert.ok(await page.locator(ask).evaluate(n=>document.activeElement===n));
    if (touch) {
      await dusk();
      await act('[data-hedge=arriere]');
      await act('.dusk-picture');
      await see('.view-tools [data-trail=arriere]');
      await dusk();
      await act('[data-hedge=grange]');
      await act('.dusk-plans summary');
      await act('.dusk-build[data-build=spikes]');
      await see('.view-tools [data-trail=grange]');
      await see('.dev-card.sel[title="2"]');
    } else {
      await page.keyboard.press('Digit2');
      await see('.dev-card[aria-pressed=true]');
    }
    assert.deepEqual(await read(),before);
    await shot('in-yard');
    const frame=await page.locator('.yard-frame').boundingBox();
    const fork=touch?[.53,.62]:[.34,.64];
    for(const [fx,fy] of [fork,[fork[0],fork[1]+.08],[fork[0]+.06,fork[1]],[.44,.54],[.58,.65]]) {
      const x=frame.x+frame.width*fx, y=frame.y+frame.height*fy;
      if(!await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id==='game',[x,y])) continue;
      if(touch) await page.touchscreen.tap(x,y);
      else await page.mouse.click(x,y);
      if((await read()).yard.devices.length>before.yard.devices.length) break;
    }
    const placed=await read();
    assert.equal(placed.yard.devices.length,before.yard.devices.length+1);
    assert.equal(placed.yard.devices.at(-1).type,'spikes');
    assert.equal(placed.hoursLeft,.25);
    await dusk();
    await see(root);
    await page.keyboard.press('Backspace');
    await act(root+' .btn:not(.btn-primary)');
    assert.deepEqual(await read(),placed);
    await page.keyboard.press('Backspace');
    const reverted=await read();
    assert.equal(reverted.hoursLeft,.75);
    assert.deepEqual(reverted.inventory,before.inventory);
    assert.deepEqual(reverted.yard.devices,before.yard.devices);
    await page.keyboard.press('Escape');
    await dusk();
    await task('repair');
    await see('.repairs[open]');
    assert.match(await page.locator('.repair-caption').innerText(),/53/);
    await act('.repair-add');
    await act('.repair-cancel');
    await page.locator('.repairs[open]').waitFor({state:'detached'});
    assert.deepEqual(await read(),reverted);
    await dusk();
    await task('repair');
    await act('.repair-add');
    await act('.repair-accept');
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).yard.houseHp===68,key);
    assert.equal((await read()).hoursLeft,.25);
    await dusk();
    await see(root);
    assert.equal(await page.locator('[data-task=repair]').count(),0);
    assert.deepEqual(await page.locator('.dusk-build').evaluateAll(nodes=>nodes.map(n=>n.dataset.build)),touch ? ['fence'] : []);
    await shot('quarter');
    await task('watch');
    await act('.watch-pin[data-sector=grange]');
    await page.locator('.watch-paper').waitFor({state:'detached'});
    assert.equal((await read()).hoursLeft,0);
    await dusk();
    await see(root);
    assert.equal(await page.locator('.dusk-tasks button').count(),1);
    await layout('last-answer');
    await task('incident');
    await act('.week-picture');
    assert.ok(await page.locator('.case-choice[data-answer=help]').isDisabled());
    await act('.case-choice[data-answer=keep]');
    await act('.case-book .week-close');
    await page.locator('.case-book').waitFor({state:'detached'});
    const ready=await read();
    assert.equal(ready.inventory.battery,before.inventory.battery+1);
    assert.equal(ready.flags['week.answer.parcel'],2);
    assert.equal(ready.phase,'day');
    await resume();
    await dusk();
    await see('.nightfall');
    const night=await read();
    assert.equal(night.phase,'night');
    assert.deepEqual(night.inventory,ready.inventory);
    assert.equal(night.flags['watch.2'],ready.flags['watch.2']);
    assert.equal(night.flags['week.answer.parcel'],2);
    assert.equal(night.yard.houseHp,68);

    await resume({...parcel,hoursLeft:.1});
    await dusk();
    await see(root);
    await act(root+' .btn-primary');
    await see('.nightfall');
    assert.equal((await read()).phase,'night');
    assert.equal((await read()).flags['week.answer.parcel'],undefined);

    // A real remainder after five fence posts and two repairs.
    await resume({...parcel,hoursLeft:.24999999999999956});
    await dusk();
    await task('watch');
    await act('.watch-pin[data-sector=grange]');
    await page.locator('.watch-paper').waitFor({state:'detached'});
    assert.equal((await read()).hoursLeft,0);
    const legacy={...newGame(11),day:2,hoursLeft:.25};
    await resume(pokeTins(noteFailingCamera(legacy)).state);
    await dusk();
    await see(root);
    assert.equal(await page.locator('[data-task=watch]').count(),0);
    await task('tins');
    await see('dialog.wire-scene[open]');
    assert.equal((await read()).hoursLeft,.25);
    if(!path || path==='dev' || path.startsWith('http')) {
      const spot=LOCATIONS.townhall.spots.findIndex(spot=>spot.key==='siren');
      const home={...legacy,day:4,hoursLeft:.75,locations:{...legacy.locations,townhall:{...legacy.locations.townhall,searched:[spot]}}};
      const ready=hangSiren(setSirenCall(home),'verger');
      assert.equal(ready.hoursLeft,0);
      await resume(ready);
      await dusk();
      await task('siren');
      await see('.refuge-room');
      assert.equal((await read()).inventory.battery,ready.inventory.battery);
    }
    console.log(lang,touch?'touch routes':'desktop warnings','build, survey, rig, free decision, reload, night and optional tools OK');
  } finally {
    if(dir) await shot('end');
    await page.close();
  }
}
try {
  await visit('fr', process.argv.includes('--touch'));
  await visit('en',false);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  if(server) await server.close();
}
