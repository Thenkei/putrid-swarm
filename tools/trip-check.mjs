// node --import tsx tools/trip-check.mjs [URL or path to a built game] [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { fillTimberOrder } from './timber.mjs';
import { newCampaign, travelTo } from '../src/core/game.ts';
import { HARDWARE_SPRING_BIN } from '../src/core/data/locations.ts';
import { VICE_ATTEMPT_DAY } from '../src/core/garage-vice.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4957,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const initial = {...newCampaign(11),hoursLeft:3};
const devices = initial.yard.devices.map(d => d.type === 'log' ? {...d,hp:0,broken:true} : d);
const home = {...initial,inventory:{...initial.inventory,wood:0},yard:{...initial.yard,devices},
  locations:{...initial.locations,shed:{...initial.locations.shed,searched:[0,4]}}};
try {
  for (const [lang,width,height,phone] of [['fr',1280,720,false],['en',390,844,true],['fr',844,390,true]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:'reduce'});
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(90000);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(({lang,home})=>{
      const key='putrid-swarm.save.v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(home));
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,home});
    const save = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    const text = selector => page.locator(selector).innerText();
    const shot = async name => {
      if (dir) await page.screenshot({path:dir+'/'+lang+width+'-'+name+'.png'});
    };
    const screen = async selector => {
      const r=await page.locator(selector).boundingBox();
      assert.ok(r && r.x>=-1 && r.y>=-1 && r.x+r.width<=width+1 && r.y+r.height<=height+1,selector+' '+JSON.stringify(r));
    };
    const resume = async state => {
      if (state) await page.evaluate(game=>localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game)),state);
      await page.reload();
      if (phone) await click('.gate button');
      await click('[data-menu-item=continue]');
    };
    const inspect = async id => {
      await click('.take-car');
      await click('[data-pin='+id+']');
      await page.locator('.map-plan').waitFor();
      await page.waitForTimeout(330);
    };
    const spot = i => height>width ? '.place-list-item[data-line="'+i+'"]' : '[data-spot="'+i+'"]';
    const drive = async () => {
      await click('.map-actions .btn-primary');
      await click('.travel-skip');
      await page.locator('.loc-leave button').waitFor();
      await page.waitForTimeout(440);
    };
    await page.goto(url);
    if (phone) await click('.gate button');
    await click('[data-menu-item=continue]');
    await inspect('hardware');
    const before = await save();
    assert.match(await page.locator('.village-line').last().innerText(),/2 (planches|planks)/i);
    assert.match(await text('.map-searches'),/3\/3/);
    assert.equal(await text('.return-time dd'),'19:00');
    await screen('.map-repairs');
    await shot('dusk');
    const less = '[data-adjust="-1"]', more = '[data-adjust="1"]';
    assert.match(await text('.map-repairs'),/23 min.*2/);
    const minusTop=(await page.locator(less).boundingBox()).y;
    await click('button.map-repairs');
    assert.match(await text('.map-searches'),/2\/3/);
    if (!phone) assert.equal((await page.locator(less).boundingBox()).y,minusTop,'repair warning keeps the controls in place');
    assert.equal(await text('.return-time dd'),'18:30');
    assert.equal(await page.locator('.map-repairs').isVisible(),false);
    assert.deepEqual(await save(),before);
    await click(more);
    await click(less);
    await click(less);
    assert.equal(await text('.return-time dd'),'18:00');
    await click(less);
    assert.equal(await page.locator(less).getAttribute('aria-disabled'),'true');
    assert.equal(await page.locator('.map-loot .res').count(),0);
    await click(more);
    await click('[data-pin=shed]');
    await click('[data-pin=hardware]');
    assert.equal(await text('.return-time dd'),'18:00');
    assert.equal(await page.locator('.map-repairs').isVisible(),false);
    assert.deepEqual(await save(),before);
    await screen('.map-actions .btn-primary');
    await shot('plan');
    await drive();
    assert.equal((await save()).outing.yardMinutes,60);
    assert.match(await text('.return-aim'),/18:00.*30/);
    await shot('shop');
    await screen('.supply-toggle');
    assert.equal(await page.locator('.supply-target').count(),0);
    const saved=await save();
    if (phone) await click('.supply-toggle'); else await page.keyboard.press('t');
    await page.locator('.supply-status').waitFor();
    assert.deepEqual(await save(),saved);
    assert.match(await text('.supply-status'),/18:37/);
    assert.equal(await page.locator('.supply-status [data-resource=wood]').getAttribute('data-amount'),'2');
    assert.equal(await page.locator('.place-shape.supply-target').count(),1);
    assert.equal(await page.locator('.spot.supply-target').getAttribute('data-spot'),'0');
    assert.equal(await page.locator('.place-list-item.supply-target').getAttribute('data-line'),'0');
    assert.equal(await page.locator('.home-stocks').isVisible(),false);
    assert.equal(await page.locator('.stash').isVisible(),!phone, 'Desktop boot remains available during tracking');
    await shot('supplies');
    await click('.supply-toggle');
    assert.equal(await page.locator('.supply-target').count(),0);
    assert.equal(await page.locator('.stash').isVisible(),true);
    await click('.supply-toggle');
    if (height>width) {
      for (const [w,h] of [[320,568],[360,740],[375,667],[412,915],[430,800],[600,900],[width,height]]) {
        await page.setViewportSize({width:w,height:h});
        await page.waitForTimeout(140);
        const clipped=await page.evaluate(()=>{
          const visible=['.supply-toggle','.supply-status','.place-over','.place-under','.place-list','.topbar','.return-aim','.loc-title','.loc-leave'];
          return visible.filter(selector=>{
            const b=document.querySelector(selector).getBoundingClientRect();
            return b.y < -1 || b.x < -1 || b.bottom>innerHeight+1 || b.right>innerWidth+1 || b.height<1;
          });
        });
        assert.deepEqual(clipped,[],w+'×'+h+' layout');
        if (w===320) {
          const last=page.locator('.place-list-item').last();
          await last.scrollIntoViewIfNeeded();
          assert.ok(await last.evaluate(item=>item.getBoundingClientRect().bottom<=document.querySelector('.place-list').getBoundingClientRect().bottom+1));
          await shot('small');
          await page.locator('.place-list').evaluate(list=>list.scrollTop=0);
        }
      }
    }
    await screen('.return-aim');
    await screen('.loc-leave button');
    await click(spot(0));
    await fillTimberOrder(page,piece=>phone?piece.tap():piece.click());
    await page.locator('.scavenge').waitFor({state:'detached'});
    await page.locator('.return-aim.due').waitFor();
    assert.match(await text('.return-aim'),/18:00/);
    const loaded=await save();
    assert.ok(loaded.outing.trunk.wood>0);
    assert.equal(await page.locator('.supply-target').count(),0);
    // On desktop the pickup briefly occupies the supply readout's space.
    await page.locator('.supply-status').waitFor();
    assert.match(await text('.supply-status'),/tout est là|all packed/i);
    await shot('loaded');
    await resume();
    await page.locator('.return-aim.due').waitFor();
    assert.equal((await save()).outing.yardMinutes,60);
    await click(spot(1));
    assert.match(await text('.search-return'),/18:30.*30/);
    await page.waitForTimeout(400);
    await shot('late');
    await click('.salvage-back');
    await click('.loc-leave button');
    if (phone) {
      await click('.travel-inspect');
      await page.locator('.travel-repairs button').waitFor();
      assert.match(await text('.travel-repairs'),/matériaux réunis|all materials packed/i);
      await shot('review');
      await click('.travel-repairs button');
      await page.locator('.repairs[open]').waitFor();
      assert.equal((await save()).where,'home');
      assert.equal((await save()).hoursLeft,1);
      await click('.repair-cancel');
    } else {
      await page.locator('.travel-summary:not(.on-road) h1').waitFor({timeout:30000});
      assert.match(await text('.travel-summary header .travel-time'),/18:00.*temps/);
    }
    await page.locator('.take-car').waitFor();
    const arrived=await save();
    assert.equal(arrived.hoursLeft,1);
    assert.equal(arrived.inventory.wood,before.inventory.wood+loaded.outing.trunk.wood);
    assert.equal(arrived.outing,null);
    console.log(lang,width,'target, daylight, real pile of timber, reload, late warning, cancel and unload OK');

    const vice={...initial,day:2,hoursLeft:1,flags:{...initial.flags,[VICE_ATTEMPT_DAY]:1,'met:mechanic:2':1}};
    await resume(vice);
    await inspect('garage');
    assert.deepEqual(await page.locator('.map-loot .res').evaluateAll(nodes=>nodes.map(n=>n.dataset.resource)),['springs']);
    await shot('free');
    await drive();
    await click(spot(0));
    const withSprings=await save();
    await click('.stash-note .btn-primary');
    const collected=await save();
    assert.equal(collected.hoursLeft,withSprings.hoursLeft);
    assert.ok(collected.outing.trunk.springs>withSprings.outing.trunk.springs);
    assert.equal(collected.outing.trunk.battery,withSprings.outing.trunk.battery);
    if (!phone) {
      const hardware={...initial.locations.hardware,searched:[HARDWARE_SPRING_BIN],looted:[HARDWARE_SPRING_BIN]};
      await resume({...initial,hoursLeft:1.5,springReceipt:'left',locations:{...initial.locations,hardware}});
      await inspect('hardware');
      assert.equal(await page.locator('.map-pickup .res').getAttribute('data-resource'),'wire');
      await drive();
      await click(spot(HARDWARE_SPRING_BIN));
      await click('.stash-note .btn-primary');
      assert.equal((await save()).outing.trunk.wire,1);
      const trip=travelTo(vice,'garage').value.state;
      const moped={...trip,flags:{...trip.flags,'epic.loaded':1},outing:{...trip.outing,trunk:{...trip.outing.trunk,springs:1}}};
      const work={...moped,yard:{...moped.yard,devices:moped.yard.devices.map(d=>d.type==='spikes'?{...d,hp:0,broken:true}:d)},
        inventory:{...moped.inventory,springs:0}};
      await resume(work);
      await click('.supply-toggle');
      assert.equal(await page.locator('.spot.supply-target').getAttribute('data-spot'),'0');
      await shot('moped-guide');
      await click(spot(0));
      await click('.stash-note .btn-primary');
      const packed=(await save()).outing.trunk.springs;
      assert.equal(await page.locator('.loot-packed [data-resource=springs]').getAttribute('data-amount'),'+'+Math.floor(packed/2));
      assert.equal(await page.locator('.supply-target').count(),0);
      await page.locator('.supply-status').waitFor();
      assert.match(await text('.supply-status'),/tout est là/i);
      await shot('moped');
    }
    await resume({...initial,day:2});
    await inspect('hardware');
    await click(less);
    await click(less);
    await click('.map-actions .btn-primary');
    await click('.travel-skip');
    await click('.road-choices button:last-child');
    await page.locator('.crossing-card').waitFor();
    await page.waitForTimeout(500);
    const wait='.crossing-route[data-route=wait]', detour='.crossing-route[data-route=garage]';
    assert.match(await text(wait+' .crossing-searches'),/18:00/);
    assert.match(await text(detour+' .crossing-searches'),/18:00.*2/);
    await shot('crossing');
    await screen(wait);
    await screen(detour);
    await click(wait);
    await page.locator('.return-aim.due').waitFor();
    assert.match(await text('.return-aim'),/18:00/);
    assert.equal((await save()).outing.yardMinutes,60);
    await page.close();
    assert.deepEqual(errors,[]);
    console.log(lang,width,'untimed pickup, roadside and crossing OK');
  }
} finally {
  await browser.close();
  if (server) await server.close();
}
