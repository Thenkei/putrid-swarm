// node --import tsx tools/morning-devices-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, startNight, concludeNight, startNextDay } from '../src/core/game.ts';
import { NightSim } from '../src/core/night.ts';
import { build, repairDevice, silentTraps } from '../src/core/yard.ts';

// Two worn horns fail on night one. A broken fence from before dusk and a
// breach come first on the repair sheet, but neither is one of those losses.
function morning() {
  const game=newCampaign(11);
  let state={...game,inventory:{...game.inventory,wood:26,springs:10,battery:12,scrap:18}};
  for (const [type,x,y] of [['horn',9,17],['horn',17,12],['log',10,3],['log',2,9]]) {
    const placed=build(state,type,x,y);
    if (!placed.ok) throw Error(placed.error.code);
    state=placed.value;
  }
  state.yard.devices=state.yard.devices.map(d=>d.id===2?{...d,hp:0,broken:true}:d.type==='horn'?{...d,hp:1}:d);
  const night=startNight(state).value;
  const sim=new NightSim(1,night.yard,night.seed);
  const horns=sim.devices.filter(d=>d.type==='horn');
  const broken=[];
  for (let i=0;i<12000&&sim.outcome==='ongoing';i++) {
    for (const d of horns) if (sim.opportunity(d.id).targets) sim.trigger(d.id);
    sim.step(1/60);
    for(const e of sim.drainEvents()) if (e.type==='device_broken') broken.push(e.deviceId);
  }
  const dawn=concludeNight(night,sim);
  assert.equal(dawn.phase,'morning');
  assert.equal(broken.length,2);
  assert.deepEqual(dawn.lastNight.deviceLosses.map(loss=>loss.deviceId),broken);
  for (const loss of dawn.lastNight.deviceLosses) {
    assert.equal(loss.cause,'gnaw');
    assert.equal(dawn.lastNight.tracks[loss.trace.index].type,loss.enemy);
  }
  assert.equal(dawn.yard.devices.filter(d=>d.broken).length,3);
  assert.equal(silentTraps(dawn).length,3);
  return dawn;
}

const [path='dev',dir]=process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host='127.0.0.1';
const server=path==='dev'?await createServer({server:{host,port:4959,hmr:false,open:false}})
  :path.startsWith('http')?null:await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if(server?.listen) await server.listen();
const url=server?.resolvedUrls.local[0]??path;
const browser=await launch();
const errors=[];
const key='putrid-swarm.save.v1';
const dawn=morning();
async function tour(lang,repair) {
  const page=await browser.newPage({viewport:lang==='fr'?{width:1366,height:768}:{width:1920,height:1080},
    reducedMotion:lang==='en'?'reduce':'no-preference'});
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>errors.push(e.message));
  const click=q=>page.locator(q).click();
  const press=k=>page.keyboard.press(k);
  const save=()=>page.evaluate(k=>localStorage.getItem(k),key);
  const caption=page.locator('.morning-inspect-caption');
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+lang+'-'+label+'.png'});};
  const item=async id=>assert.equal(await caption.getAttribute('data-device'),String(id));
  const layout=async label=>{
    await page.waitForTimeout(lang==='fr'?730:120);
    const bad=await page.evaluate(()=>{
      const issues=[];
      const paper=document.querySelector('.report').getBoundingClientRect();
      for(const node of document.querySelectorAll('.morning-inspect-caption,.morning-inspect-caption button,.report .actions button,.morning-device-link')) {
        const r=node.getBoundingClientRect();
        if(!r.width) continue;
        if(r.x<0||r.right>innerWidth+.6||r.top<0||r.bottom>innerHeight+.6||
            node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1) issues.push('clipped '+node.textContent);
        if(node.closest('.morning-inspect-caption')&&r.right>paper.left) issues.push('overlap');
        if(node.matches('button:enabled')&&!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
          issues.push('covered '+node.textContent);
      }
      return issues;
    });
    await shot(label);
    assert.deepEqual(bad,[]);
  };
  try {
    await page.addInitScript(({key,dawn,lang})=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',lang})) localStorage.setItem('putrid-swarm.'+k,v);
      if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(dawn));
    },{key,dawn,lang});
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
    const resume=async()=>{
      await click('[data-menu-item=continue]');
      await click('.report-toggle');
      await page.locator('.morning-device-link').first().waitFor();
      await page.waitForTimeout(380);
    };
    await resume();
    const before=await save();
    const broken='.morning-device-link[data-group=broken]';
    const silent='.morning-device-link[data-group=silent]';
    const next='.report .actions .btn';
    const [first,second]=dawn.lastNight.deviceLosses.map(loss=>loss.deviceId);
    const unused=silentTraps(dawn);
    await click(broken);
    await item(first);
    await press('ArrowLeft');
    await item(second);
    assert.match(await caption.innerText(),/Villageois \(morsures\)|Villager \(biting\)/);
    await layout('broken');
    await click('.morning-quote');
    await page.locator('[data-site="'+second+'"] [aria-pressed=true]').waitFor();
    await press('=');
    await shot('quote');
    assert.equal(await save(),before);
    await press('Escape');
    await page.locator('.repairs').waitFor({state:'hidden'});
    await item(second);
    assert.equal(await save(),before);
    await click('.morning-browse button:last-child');
    await item(first);
    await press('Escape');
    assert.ok(await caption.isHidden());
    assert.equal(await page.locator(broken).getAttribute('aria-expanded'),'false');
    await click(silent);
    await item(unused[0].id);
    assert.match(await caption.innerText(),/7 cibles|7 targets/i);
    assert.ok(await page.locator('.morning-quote').isHidden());
    await layout('silent');
    await press('ArrowRight');
    await item(unused[1].id);
    assert.doesNotMatch(await caption.innerText(),/7 cibles|7 targets/i);
    await press('ArrowRight');
    await item(unused[2].id);
    assert.equal(await save(),before);
    await page.reload();
    await resume();
    const day=startNextDay(dawn);
    if (repair) {
      await click(broken);
      await press('ArrowRight');
      await click('.report .repairs-open');
      await page.locator('[data-site="'+second+'"] [aria-pressed=true]').waitFor();
      await click('.repair-add');
      await click('.repair-accept');
      await page.locator('.yard-desk').waitFor();
      await page.waitForTimeout(600);
      const actual=JSON.parse(await save());
      const paid=repairDevice(day,second).value;
      assert.deepEqual(actual.yard,paid.yard);
      assert.deepEqual(actual.inventory,paid.inventory);
      assert.equal(actual.hoursLeft,paid.hoursLeft);
      await press('Control+z');
      const restored=JSON.parse(await save());
      assert.deepEqual(restored.yard,day.yard);
      assert.deepEqual(restored.inventory,day.inventory);
      assert.equal(restored.hoursLeft,day.hoursLeft);
      console.log(lang,'two fresh failures, targeted quote, cancel, reload, pay and undo OK');
    } else {
      await click(silent);
      await click(next);
      await page.locator('.device-survey[data-device="'+unused[0].id+'"]').waitFor();
      await page.waitForTimeout(450);
      assert.match(await page.locator('.device-note').innerText(),/7 targets|7 cibles/i);
      assert.ok(await page.locator('.device-trace').isVisible());
      await shot('workbench');
      await click('.device-trace');
      // From a focused trace button, cross a device without any tracks.
      const sheet=page.locator('.device-survey');
      const from=dawn.yard.devices.findIndex(d=>d.id===unused[0].id);
      const to=dawn.yard.devices.findIndex(d=>d.id===second);
      assert.ok(to>from+1);
      for (const device of dawn.yard.devices.slice(from+1,to+1)) {
        await press('ArrowRight');
        assert.equal(await sheet.getAttribute('data-device'),String(device.id));
        assert.ok(await sheet.evaluate(panel=>panel.contains(document.activeElement)));
      }
      assert.match(await page.locator('.device-note').innerText(),/Villager \(biting\)/);
      assert.ok(await page.locator('.device-trace').isVisible());
      await shot('culprit');
      await press('Escape');
      const actual=JSON.parse(await save());
      assert.deepEqual(actual.yard,day.yard);
      assert.deepEqual(actual.inventory,day.inventory);
      assert.equal(actual.hoursLeft,day.hoursLeft);
      console.log(lang,'three quiet logs, keyboard and mouse, matching record and footprints at no cost OK');
    }
  } finally { await page.close(); }
}
try {
  await tour('fr',true);
  await tour('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
