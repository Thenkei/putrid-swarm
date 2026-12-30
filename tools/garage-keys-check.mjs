// node --import tsx tools/garage-keys-check.mjs [URL or path to a built game] [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, travelTo } from '../src/core/game.ts';
import { garageModel, keyForGarageModel } from '../src/core/garage-ignition.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4964,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

function garage(flags = {}, hoursLeft = 5.5, seed = 587) {
  const trip = travelTo({...newCampaign(seed),day:2,hoursLeft}, 'garage', 240).value.state;
  return {...trip, flags:{...trip.flags,'met:mechanic:2':1,...flags},encounter:null,outing:{...trip.outing,major:true}};
}
const home = garage();
const target = garageModel(home.seed);
const key = keyForGarageModel(home.seed, target);
assert.equal(target,2);
assert.equal(key,2);
const layouts = [[320,568],[390,844],[480,320],[568,320],[844,390],[1280,720]];
try {
  for (const [lang,phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(16000);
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

    const resize = async ([width,height]) => {
      await page.setViewportSize({width,height});
      // The drawer and the keys slide to their new places.
      await page.waitForTimeout(400);
    };
    const dialog = '.garage-workshop[open]';
    const flag = async key => (await save()).flags['epic.' + key] ?? 0;
    const enter = async state => {
      if (state) await page.evaluate(game=>localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game)),state);
      if (page.url()==='about:blank') await page.goto(url);
      else await page.reload();
      if (phone) await click('.gate button');
      await click('[data-menu-item=continue]');
      await page.locator('.loc-leave button').waitFor();
    };
    const inspect = async place => {
      const prop = page.locator(place==='model' ? 'button.garage-parked-moped' : '.garage-key-spot[data-place="'+place+'"]');
      await prop.waitFor({state:'attached'});
      if(await page.locator('.place-list').isVisible()) {
        const label = await prop.getAttribute('aria-label');
        const line = page.locator('.place-extra').filter({hasText:label}).first();
        if (phone) await line.tap();
        else await line.click();
      } else if (place==='model') {
        const box = await prop.boundingBox();
        await page.mouse.click(box.x + box.width*.25,box.y + box.height*.45);
      } else await prop.click();
    };
    const closed = () => page.locator(dialog).waitFor({state:'detached'});
    const back = async () => {
      await click('.garage-key-actions > .btn:first-child');
      await closed();
    };
    const take = async () => {
      await click('.garage-take-key');
      await closed();
    };
    const check = async name => {
      await page.locator(dialog).waitFor();
      const clipped = await page.locator(dialog).evaluate(root=>{
        const failures = [];
        for (const node of [root, ...root.querySelectorAll('h2, .garage-key-status, .garage-key-paper button, .garage-key-tray button, .garage-key-actions button, .garage-key-sheet, .garage-blades canvas')]) {
          const r = node.getBoundingClientRect();
          const control = node.matches('button');
          if (r.x < 0 || r.y < 0 || r.right > innerWidth+1 || r.bottom > innerHeight+1 ||
              (control && (r.height < 43.9 || r.width < 43.9 || !node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))) ||
              (node===root && (root.scrollHeight > root.clientHeight+1 || root.scrollWidth > root.clientWidth+1))) {
            failures.push([node.className,node.innerText,r.toJSON()]);
          }
        }
        return failures;
      });
      await shot(name);
      assert.deepEqual(clipped,[],name);
    };
    // How much of the key is past the slot, in hundredths of its length, once it has come to rest.
    const depth = async () => {
      await page.waitForFunction(()=>document.querySelector('.garage-ignition').getAnimations({subtree:true}).every(a=>a.playState==='finished'));
      return page.locator('.garage-ignition').evaluate(lock=>{
        const key = lock.querySelector('.garage-ignition-key canvas').getBoundingClientRect();
        const core = lock.querySelector('.garage-ignition-core').getBoundingClientRect();
        return Math.round(100*(key.right-(core.left+core.right)/2)/key.width);
      });
    };
    const views = async name => {
      for (const layout of layouts) {
        await resize(layout);
        await check(name+'-'+layout[0]);
      }
      await resize([width,height]);
    };

    await enter();
    // Across the room the keys are painted for the size they are seen at, not shrunk to it.
    if (!phone) assert.deepEqual(await page.locator('.garage-ring-afar').evaluateAll(rings=>rings.map(ring=>ring.width<ring.getBoundingClientRect().width*2.5)),[true,true]);
    await inspect('pocket');
    assert.equal(await page.locator('.garage-overlay-key').count(),0);
    assert.equal(await page.locator(dialog+' h2 small').count(),0);
    await back();
    await inspect('model');
    await page.locator('.garage-moped-memory').waitFor();
    assert.equal(await flag('garageModelRead'),0);
    await inspect('model');
    assert.equal(await flag('garageModelRead'),1);
    await back();
    await inspect('drawer');
    for (const index of [0,target]) {
      await inspect('notebook');
      if (index===0) await views('notebook');
      await click('.garage-key-sheet:nth-child('+(index+1)+')');
      await closed();
    }
    assert.equal(await flag('garageTracings'),5);
    await click('.notebook-open');
    const drawing = '.notebook-entry[data-entry="garage.tracing.2"] canvas';
    await page.locator(drawing).scrollIntoViewIfNeeded();
    assert.equal(await page.locator('.notebook-entry .garage-key-rubbing').count(),2);
    await shot('journal');
    await click('.notebook-close');
    await inspect('cart');
    await views('cart');
    await click('.garage-tracings button:first-child');
    assert.equal(await flag('garageTracing'),1);
    await click('.garage-overlay-key');
    await page.waitForTimeout(300);
    const boxes = await page.locator('.garage-blades canvas').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    assert.deepEqual(boxes[0],boxes[1]);
    await shot('overlay');
    await click('.garage-overlay-key');
    await click('.garage-tracings button:last-child');
    assert.equal(await flag('garageHeldKey'),0);
    await take();
    assert.equal(await flag('garageHeldKey'),1);
    assert.equal((await save()).hoursLeft,5);
    await inspect('model');
    await views('model');
    assert.match(await text('.garage-key-status'),/15:00/);
    await click('.garage-try-key');
    assert.equal(await page.locator('.garage-ignition img').evaluateAll(all=>all.every(image=>image.complete && image.naturalWidth)),true);
    assert.ok(await depth()<=0,'pulled back out');
    await check('wrong');
    assert.equal(await flag('garageRejectedKeys'),1);
    await back();
    await enter();
    await inspect('model');
    assert.match(await text('.garage-try-key'),/RÉESSAYER|RETRY/i);
    assert.equal(await page.locator('.garage-key-paper strong').isVisible(),true);
    await back();
    await inspect('cart');
    assert.equal(await page.locator('.garage-key-tray button').count(),1);
    await take();
    await inspect('model');
    // A second fast click in the same place must never destroy the starter.
    await page.locator('.garage-try-key').dblclick({delay:40});
    await page.locator('.garage-force-key').waitFor();
    assert.equal(await flag('garageStarterBroken'),0);
    await page.waitForFunction(()=>document.querySelector('.garage-force-key:enabled'));
    assert.equal(await depth(),61);
    await views('resists');
    await back();
    assert.equal(await flag('garageStarterBroken'),0);
    assert.equal((await save()).hoursLeft,4);
    await inspect('cart');
    assert.equal(await page.locator('.garage-key-tray .rejected').count(),1);
    await back();
    await inspect('pocket');
    await views('pocket');
    await click('.garage-key-tray [data-slot="2"]');
    assert.equal(await page.locator('.garage-ring-key[data-slot="2"][aria-pressed=true]').count(),1);
    await click('button.garage-ring-key[data-slot="0"]');
    assert.equal(await page.locator('.garage-key-tray [data-slot="0"][aria-pressed=true]').count(),1);
    await take();
    assert.equal(await flag('garageHeldKey'),key+1);
    await inspect('model');
    assert.match(await text('.garage-key-status'),/16:00.*15:00/);
    await click('.garage-try-key');
    await closed();
    assert.equal((await save()).hoursLeft,3.5);
    assert.equal(await flag('garageKey'),1);
    await click('.garage-load-button');
    await click('.garage-boot-actions button');
    assert.equal(await flag('loaded'),1);
    await click('.loc-leave button');
    await click('.travel-skip');
    await page.locator('.take-car').waitFor();
    assert.equal(await flag('moped'),1);
    console.log(lang,'tracings, reload, withdraw, ignition and delivery OK');

    const held = {'epic.garageNoticed':1,'epic.garageHeldKey':1,'epic.garageTracing':1};
    await enter(garage(held,1.25));
    await inspect('model');
    assert.equal(await page.locator('.garage-try-key').isDisabled(),true);
    assert.equal(await page.locator('.garage-tracings button').count(),1);
    await check('late');
    await back();
    await enter(garage({...held,'epic.garageRejectedKeys':2}));
    await inspect('model');
    await click('.garage-try-key');
    await click('.garage-force-key');
    assert.equal(await page.locator('.garage-ignition-key > :is(.garage-ignition-stub, .garage-ignition-piece)').count(),2);
    await closed();
    assert.equal(await flag('garageStarterBroken'),1);
    assert.equal(await page.locator('.garage-load-button').count(),0);
    // This Monday his tow truck is stuck on the bend: before two o'clock he is at his bench only if Hugo gave him a hand.
    await enter(garage({'week.answer.tow':1},7));
    await inspect('model');
    assert.equal(await flag('garageNoticed'),0);
    assert.equal(await page.locator('.garage-key-spot').count(),0);
    await enter(garage({},7));
    await inspect('model');
    assert.equal(await flag('garageNoticed'),1);
    console.log(lang,'late, legacy, broken starter and watched garage OK');
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
