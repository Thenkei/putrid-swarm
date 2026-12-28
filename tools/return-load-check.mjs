// node --import tsx tools/return-load-check.mjs <preview URL> [screenshots]
import { repairEstimate, repairPlan } from '../src/core/repairs.ts';
import { NO_STOCK } from '../src/core/encounters.ts';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { newCampaign, newGame, travelTo, leaveLocation, arriveHome } from '../src/core/game.ts';
import { markEpic } from '../src/core/epics.ts';
import { shellsOf } from '../src/core/shells.ts';
import { launch } from './browser.mjs';
const [url='http://127.0.0.1:4175/',dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const key='putrid-swarm.save.v1';
// Chrome can switch between GPU and CPU canvas filtering across reloads.
// Use the same renderer on both sides of the byte-for-byte parked frame check.
const browser=await launch({softwareCanvas:true});
function fixture(moped=false) {
  const arrived = travelTo({...newCampaign(11), day:2}, 'garage', 120).value.state;
  const state = moped ? markEpic(arrived,'loaded') : arrived;
  const trunk={wood:5,scrap:3,springs:2,wire:2,battery:1};
  const parted={wood:1,scrap:0,springs:0,wire:1,battery:1};
  return {...state,hoursLeft:2.25,encounter:null,yard:{...state.yard,houseHp:state.yard.houseHp-12},
    outing:{...state.outing,major:true,shells:3,trunk,parted}};
}
async function tour(lang,width,height) {
  const context = await browser.newContext({locale:lang,viewport:{width,height},reducedMotion:lang==='fr'?'no-preference':'reduce'});
  const page = await context.newPage();
  page.setDefaultTimeout(13000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const click=selector=>page.locator(selector).click();
  const press=key=>page.keyboard.press(key);
  const wait=selector=>page.locator(selector).waitFor();
  const guide=async()=>{
    await page.keyboard.down('F1');
    const rows=await page.locator('.key-guide[open] dt').evaluateAll(nodes=>Object.fromEntries(
      nodes.map(n=>[n.textContent,n.nextElementSibling.textContent])));
    await page.keyboard.up('F1');
    return rows;
  };
  const shot=async label=>{ if(dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'}); };
  const again=async state=>{
    if (state) await page.evaluate(({state,key})=>localStorage.setItem(key,JSON.stringify(state)),{state,key});
    await page.reload();
    await click('[data-menu-item=continue]');
    await page.waitForFunction(()=>document.querySelector('#ui').style.opacity==='1'&&!document.querySelector('[data-menu-item=continue]'));
  };
  try {
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
    await page.locator('[data-menu-item=options]').waitFor({timeout:90000});
    const checkSize = async () => {
      const bad = await page.locator('.travel-load,.return-item,.travel-controls button:visible,.travel-repairs button:visible')
        .evaluateAll(nodes=>nodes.filter(el=>{
          const rect=el.getBoundingClientRect();
          return rect.left<0 || rect.top<0 || rect.right>innerWidth || rect.bottom>innerHeight ||
            el.scrollHeight>el.clientHeight+1 || el.scrollWidth>el.clientWidth+1;
        }).map(el=>el.className+' '+el.innerText));
      assert.deepEqual(bad,[]);
    };
    const roadImage=()=>page.screenshot({clip:{x:0,y:Math.floor(height*.2),width,height:Math.floor(height*.4)}});
    const verifyDelivery=async (expected,bike=false)=>{
      await wait('.yard-desk .topbar');
      const home=await read();
      assert.equal(home.where,'home');
      assert.equal(home.outing,null);
      assert.deepEqual(home.inventory,expected.inventory);
      assert.equal(shellsOf(home),shellsOf(expected));
      assert.equal(home.hoursLeft,expected.hoursLeft);
      assert.equal(!!home.flags['epic.moped'],bike);
      assert.equal(home.rng,expected.rng);
      return home;
    };
    for (const bike of [false,true]) {
      const room=fixture(bike);
      const road=leaveLocation(room).value.state;
      const home=arriveHome(road).value.state;
      await again(room);
      await click('.loc-leave button');
      await wait('.fm-power');
      await press('ArrowRight');
      await press('ArrowRight');
      if(bike) await click('.travel-inspect');
      else await press('KeyC');
      await wait('.travel-summary.reading .return-stock');
      await page.waitForTimeout(3300);
      const held=await read();
      assert.equal(held.where,'road');
      assert.equal(held.hoursLeft,room.hoursLeft-.5);
      assert.equal(held.flags['fm:preset'],1);
      assert.equal(held.flags['fm:dance'],1);
      assert.deepEqual(held.inventory,room.inventory);
      assert.equal(shellsOf(held),shellsOf(room));
      assert.deepEqual(held.outing.trunk,room.outing.trunk);
      assert.ok(held.outing.returnStop);
      assert.equal(await page.locator('.travel-load .lost').count(),bike?2:1);
      assert.match(await page.locator('.travel-repairs').innerText(),/30 min/);
      assert.match(await page.locator('.travel-time').innerText(),/17:15.*15 min/);
      const total = await page.locator('.return-item').evaluateAll(nodes=>Object.fromEntries(nodes.map(el=>
        [el.dataset.item,Number(el.querySelector('strong').innerText)])));
      assert.deepEqual(total,{...home.inventory,shells:shellsOf(home)});
      await checkSize();
      const before=await roadImage();
      const report=await page.locator('.travel-load').innerText();
      await again();
      await wait('.travel-summary.reading .return-stock');
      assert.equal(await page.locator('.fm-deck').count(),0);
      assert.equal(await page.locator('.travel-load').innerText(),report);
      assert.equal(await page.locator('.travel-skip:focus').count(),1);
      assert.deepEqual(await read(),held);
      await checkSize();
      assert.ok(before.equals(await roadImage()),'parked frame changed on reload');
      await shot(bike?'bike':'boot');
      await press('Tab');
      assert.equal(await page.locator('.travel-repairs button:focus').count(),1);
      await press('Shift+Tab');
      assert.equal(await page.locator('.travel-skip:focus').count(),1);
      if (bike) {
        if (lang==='fr') await press('KeyT');
        else await click('.travel-repairs button');
        await wait('.repairs[open]');
        const actual=await read();
        assert.equal(actual.hoursLeft,home.hoursLeft);
        assert.deepEqual(actual.inventory,home.inventory);
        await click('.repair-fill');
        await click('.repair-accept');
        await page.locator('.repairs[open]').waitFor({state:'detached'});
        const fixed=repairPlan(home,repairEstimate(home.yard).actions).value;
        await verifyDelivery(fixed,true);
        await again();
        await verifyDelivery(fixed,true);
      } else {
        await press('Enter');
        await verifyDelivery(home);
        await again();
        await verifyDelivery(home);
      }
      console.log(lang,bike?'moped and work order':'ordinary delivery','radio, parked frame, reload, stock and clock OK');
    }

    const shop=fixture();
    const light={...shop,yard:newCampaign(11).yard,outing:{...shop.outing,trunk:NO_STOCK,parted:NO_STOCK}};
    const road=leaveLocation(light).value.state;
    await again(road);
    await wait('.return-stock');
    assert.equal(await page.locator('.travel-repairs').count(),0);
    assert.equal(await page.locator('.return-item[data-item=shells] b').innerText(),'+3');
    await press('KeyT');
    assert.equal((await read()).where,'road');
    await press('Tab');
    assert.equal(await page.locator('.travel-skip:focus').count(),1);
    await click('.travel-skip');
    await verifyDelivery(arriveHome(road).value.state);

    const blocked=leaveLocation({...shop,outing:{...shop.outing,major:false}}).value.state;
    assert.equal(blocked.encounter.kind,'ambush');
    await again(blocked);
    await wait('.road-ambush .label-strong');
    assert.equal(await page.locator('.return-stock').count(),0);
    assert.deepEqual((await read()).encounter,blocked.encounter);
    assert.deepEqual((await read()).inventory,blocked.inventory);
    console.log(lang,'legacy save, shells only and pending roadblock OK');

    const dispute=travelTo({...newGame(1),totals:{kills:0,triggers:0,searches:1}},'hardware').value.state;
    await again(dispute);
    await page.getByRole('button',{name:/voir d’abord le reste|look around first/i}).click();
    await click('.loc-leave button');
    await wait('.fm-power');
    const line=await page.locator('.travel-time').innerText();
    assert.match(line,/doit un service|owes you a favour/i);
    await press('KeyC');
    await again();
    await wait('.return-stock');
    assert.equal(await page.locator('.travel-time').innerText(),line);
    const conceded=leaveLocation(dispute).value.state;
    assert.deepEqual((await read()).people,conceded.people);
    await press('Enter');
    await verifyDelivery(arriveHome(conceded).value.state);
    console.log(lang,'conceded lot keeps its line and standing across reload');

    if (lang==='fr') {
      // Switch away just as the short, automatic receipt appears.
      await again(shop);
      const away=await context.newPage();
      for (const tab of [page,away]) {
        const cdp=await context.newCDPSession(tab);
        await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
      }
      await page.bringToFront();
      await click('.loc-leave button');
      await wait('.fm-power');
      await press('Control+c');
      assert.equal(await page.locator('.travel-summary.reading').count(),0);
      await wait('.travel-summary:not(.on-road) .travel-load');
      await away.bringToFront();
      await page.waitForTimeout(4100);
      await page.bringToFront();
      await away.close();
      await wait('.return-stock');
      assert.equal((await read()).where,'road');
      await click('.travel-skip');
      await verifyDelivery(arriveHome(leaveLocation(shop).value.state).value.state);
      console.log(lang,'focus loss keeps the report open without delivering');
    }

    const poor={...shop,hoursLeft:.75,inventory:NO_STOCK,outing:{...shop.outing,trunk:NO_STOCK,parted:NO_STOCK,shells:0}};
    await again(poor);
    await click('.loc-leave button');
    await wait('.travel-summary:not(.on-road) .travel-load');
    await checkSize();
    assert.match(await page.locator('.travel-repairs').innerText(),/15 min/);
    await shot('short');
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).where==='home',key);
    await verifyDelivery(arriveHome(leaveLocation(poor).value.state).value.state);
    console.log(lang,'empty boot, missed repair window and automatic unload OK');

    // R and L already control the radio. A rebound boot keeps the same key
    // as on site and leaves the displaced radio action available on C.
    const boot=lang==='fr'?'L':'R';
    await page.reload();
    await click('[data-menu-item=options]');
    await click('[data-menu-item=preferences]');
    await click('button[data-page="1"]');
    if (boot==='R') {
      await click('.pc-bind[data-action=flip]');
      await press('KeyJ');
    }
    await click('.pc-bind[data-action=boot]');
    await press('Key'+boot);
    assert.equal(await page.locator('.pc-bind[data-action=boot] kbd').innerText(),boot);
    await again(shop);
    await press('Key'+boot);
    await wait('.stash[open]');
    await press('Escape');
    await click('.loc-leave button');
    await wait('.fm-power');
    assert.equal(await page.locator('.travel-inspect').getAttribute('aria-keyshortcuts'),boot);
    assert.equal(await page.locator('.travel-inspect kbd').innerText(),boot);
    assert.equal(await page.locator(boot==='R'?'.fm-power':'.fm-listen').getAttribute('aria-keyshortcuts'),'C');
    const driving=await guide();
    assert.equal(driving[lang==='fr'?'Coffre':'Boot'],boot);
    await press('KeyC');
    assert.equal(await page.locator('.travel-summary.reading').count(),0);
    const radio=await page.locator('.fm-deck').evaluate(node=>node.classList.contains('fm-off'));
    if (boot==='R') assert.equal(radio,false,'C turns on the radio');
    await press('Key'+boot);
    await wait('.travel-summary.reading .return-stock');
    const parked=await guide();
    const unload=await page.locator('.travel-skip').textContent();
    assert.ok(parked[unload], 'F1 identifies the current unload action');
    assert.ok(Object.values(parked).includes('T'), 'F1 includes the available repairs action');
    assert.ok(!Object.values(parked).includes(boot), 'the boot is already open');
    assert.equal((await read()).where,'road');
    await press('Space');
    await verifyDelivery(arriveHome(leaveLocation(shop).value.state).value.state);
    assert.deepEqual(errors,[]);
    console.log(lang,boot,'boot binding, radio collision and on-road/parked F1 OK');
  } catch(e) {
    await shot('error');
    throw e;
  } finally { await context.close(); }
}
try {
  await tour('fr',1280,720);
  await tour('en',1920,1080);
} finally { await browser.close(); }
