// node --import tsx tools/repairs-check.mjs [dev | URL | extracted demo game] [shots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign, startNight, concludeNight, startNextDay } from '../src/core/game.ts';
import { shouldPlayCrossing } from '../src/core/crossing.ts';
import { NightSim } from '../src/core/night.ts';
import { deskFor, outageFor } from '../src/core/orchard.ts';
import { allyFor } from '../src/core/radio.ts';
import { wireForNight } from '../src/core/rattle.ts';
import { shellsOf } from '../src/core/shells.ts';
import { sirenForNight } from '../src/core/siren.ts';
import { build, repairBarricade, repairHouse, repairDevice } from '../src/core/yard.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'touch,mouse,short,late,trip'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive:true });
const host='127.0.0.1';
const server = path==='dev' ? await createServer({ server: { host, port:4972, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir:resolve(path) }, preview:{host,port:0} });
if(server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser=await launch();
const errors=[];
const key='putrid-swarm.save.v1';
const sizes=[[320,568],[360,640],[390,844],[480,320],[568,320],[640,480],[667,375],[844,390],[900,540],
  [600,720],[768,1024],[1024,768],[1280,720],[1920,1080]];

function dawn() {
  const s=startNight(newCampaign(11)).value;
  const sim=new NightSim(s.day,s.yard,s.seed,outageFor(s),deskFor(s),allyFor(s),sirenForNight(s),wireForNight(s),shellsOf(s),s);
  for(let f=0;f<12000&&sim.outcome==='ongoing';f++) sim.step(1/60);
  const a=concludeNight(s,sim);
  assert.equal(a.phase,'morning');
  assert.equal(a.yard.barricades.portail.hp,0);
  assert.ok(a.yard.houseHp<100 && a.yard.houseHp>85);
  return a;
}
function inspect() {
  const bad=[];
  const list=document.querySelector('.repair-list').getBoundingClientRect();
  for(const node of document.querySelectorAll('.repairs button,.repair-note,.repair-caption,.repair-status,.repair-supplies,.repairs canvas')) {
    const b=node.getBoundingClientRect();
    if(!node.getClientRects().length) continue;
    const inRow=node.closest('.repair-list');
    const offscreen=inRow&&(b.top<list.top-.5||b.bottom>list.bottom+.5);
    const mid=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    if(b.left<-.75 || b.right>innerWidth+.75 || (!offscreen&&(b.top<-.75||b.bottom>innerHeight+.75)) ||
        (node.matches('button')&&(b.width<43.8||b.height<43.8||(!offscreen&&!node.disabled&&!node.contains(mid)))) ||
        (node.matches('canvas')&&(b.height<106||b.width<188)) ||
        node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1)
      bad.push([node.className,node.innerText.slice(0,40),b.toJSON(),mid?.className,node.scrollWidth-node.clientWidth]);
  }
  if(list.height<85) bad.push(['list',list.height]);
  const top=document.querySelector('.repair-caption').getBoundingClientRect();
  const bottom=document.querySelector('.repair-add').getBoundingClientRect();
  if(bottom.top-top.bottom<54) bad.push(['picture',bottom.top-top.bottom]);
  return bad;
}

async function tour(lang, touch, mode='') {
  const first=touch?[390,844]:[1280,720];
  const p=await browser.newPage({locale:lang,hasTouch:touch,isMobile:touch,viewport:{width:first[0],height:first[1]},
    reducedMotion:touch?'reduce':'no-preference'});
  p.on('pageerror', e=>errors.push(e.message));
  p.on('console',e=>{ if(e.type()==='error') errors.push(e.text()) });
  const click=s=>touch?p.locator(s).tap({timeout:8000}):p.locator(s).click({timeout:8000});
  const save=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const shot=async label=>{ if(dir) await p.screenshot({path:dir+'/'+lang+mode+label+'.png'}) };
  const resize=async ([width,height])=>{
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const check=async (label,layouts)=>{
    for(const size of layouts) {
      await resize(size);
      const issues=await p.evaluate(inspect);
      if(issues.length||[390,480,844,1280].includes(size[0]))await shot(size[0]+label);
      if(issues.length) errors.push([lang,mode,size,issues]);
    }
    await resize(first);
  };
  const row=site=>'[data-site="'+site+'"] ';
  const hp=site=>p.locator(row(site)+'.repair-site > span').first().innerText();
  try{
    let base=dawn();
    if(mode==='trip') {
      base={...startNextDay(base),hoursLeft:4.5};
    } else if(mode) {
      base=build(startNextDay(base),'log',17,11).value;
      const d=base.yard.devices.at(-1);
      base={...base, hoursLeft:mode==='late'?.25:2.5,
        inventory:{...base.inventory,wood:mode==='late'?10:2},
        yard:{...base.yard,houseHp:97, devices:base.yard.devices.map(i=>({...i,broken:i.id===d.id,hp:i.id===d.id?0:i.hp-1})),
          barricades:{...base.yard.barricades,verger:{level:1,hp:245},arriere:{level:0,hp:79}}}};
    }
    await p.addInitScript(({key,run,lang})=>{
      localStorage.setItem('putrid-swarm.lang',lang);
      localStorage.setItem('putrid-swarm.warned','1');
      localStorage.setItem('putrid-swarm.sound','off');
      if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(run));
    },{key,run:base,lang});
    await p.goto(url);
    if(touch) await click('.gate button');
    await click('[data-menu-item=continue]');
    const open=mode?'.build-panel .repairs-open':'.report .repairs-open';
    await p.locator(open).waitFor();
    await p.waitForTimeout(500);
    const before=await save();
    await shot('start');
    if(mode==='trip') {
      if(touch)await click('.yard-jumps button:last-child');
      await click('.take-car');
      await click('[data-pin=hardware]');
      assert.match(await p.locator('.map-searches').innerText(),/6\/6/);
      const reserve=p.locator('button.map-repairs');
      assert.match(await reserve.innerText(),/2 h.*2 fouilles/);
      await shot('budget');
      await click('button.map-repairs');
      assert.equal(await reserve.isVisible(),false);
      assert.match(await p.locator('.map-searches').innerText(),/2\/6/);
      assert.equal(await p.locator('.return-time dd').innerText(),'17:00');
      await shot('reserve');
      assert.deepEqual(await save(),before);
      await click('.map-actions .btn-primary');
      await click('.travel-skip');
      await click('.road-choices button:last-child');
      if(shouldPlayCrossing(base,'hardware')) await click('.crossing-route[data-route=wait]');
      await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).where==='hardware',key);
      await p.locator('.return-aim').waitFor();
      assert.match(await p.locator('.return-aim').innerText(),/17:00/);
      await p.waitForTimeout(500);
      await shot('arrival');
      assert.equal((await save()).outing.yardMinutes,120);
      console.log(lang,'damaged house and two doors, 6 to 2 searches, two hours reserved in the outing OK');
      return;
    }
    if(!mode) await click('.morning-door-link[data-sector=grange]');
    await click(open);
    await p.locator('.repairs[open]').waitFor();
    assert.ok(await p.locator('.repair-accept').isDisabled());
    if(mode){
      assert.equal(await p.locator('.repair-fill').isVisible(),false);
      const last=base.yard.devices.at(-1).id;
      await click(row('house')+'.repair-site');
      assert.match(await p.locator('.house-repair .icon-btn').getAttribute('title'),/\+3\)/);
      if(mode==='short') {
        assert.match(await p.locator('.repair-add').innerText(),/\+3 /);
        await click('.repair-add');
        await click(row(last)+'.repair-site');
        assert.match(await p.locator('.repair-note').innerText(),/manque|short/i);
        await shot('missing');
        await click(row('house')+'.repair-less');
        await click(row(last)+'.repair-more');
        assert.match(await p.locator('.repair-note').innerText(),/Break|Wagon/i);
        await check('log', [sizes[0],sizes[2],sizes[3],sizes[7],sizes[12]]);
        await click('.repair-accept');
        const result=await save();
        assert.deepEqual(result.yard,repairDevice(base,last).value.yard);
        assert.equal(result.yard.houseHp,97);
        assert.equal(result.inventory.wood,0);
      } else {
        assert.match(await p.locator('.repair-note').innerText(),/time|temps/i);
        await click(row('verger')+'.repair-more');
        assert.match(await hp('verger'),/245 → 280/);
        await check('orchard',[sizes[0],sizes[2],sizes[3],sizes[7],sizes[12]]);
        await click('.repair-accept');
        const result=await save();
        assert.deepEqual(result.yard,repairBarricade(base,'verger').value.yard);
        assert.equal(result.hoursLeft,0);
      }
      await p.waitForTimeout(800);
      await shot('done');
      console.log(lang,mode,'time, stock, focus, camera and targeted commit OK');
      return;
    }
    await p.locator(row('grange')+'[aria-pressed=true]').waitFor({timeout:3500});
    await click(row('portail')+'.repair-site');
    await click('.repair-add');
    await click(row('portail')+'.repair-more');
    assert.match(await hp('portail'),/0 → 80/);
    await check('survey',touch?sizes.slice(0,-2):[sizes[3],...sizes.slice(-3)]);
    await click('.repair-fill');
    assert.match(await p.locator('.repair-status').innerText(),/09:00/);
    assert.match(await hp('grange'),/117 → 160/);
    assert.match(await hp('house'),/89 → 100/);
    assert.equal(await p.locator('.repair-fill').isVisible(),false);
    assert.deepEqual(await save(),before);
    await shot('all');
    await click('.repair-reset');
    assert.ok(await p.locator('.repair-accept').isDisabled());
    await click('.repair-fill');
    await click(row('portail')+'.repair-less');
    assert.match(await hp('portail'),/0 → 120/);
    if(touch) await click('.repair-cancel'); else await p.keyboard.press('Escape');
    assert.deepEqual(await save(),before);
    await click(open);
    await click(row('portail')+'.repair-more');
    if(touch)await click('.repair-add');else await p.keyboard.press('=');
    await click(row('house')+'.repair-more');
    await shot('house');
    await click(row('portail')+'.repair-less');
    await click(row('grange')+'.repair-more');
    assert.match(await hp('portail'),/0 → 40/);
    await shot('bill');
    assert.deepEqual(await save(),before);
    const daytime=startNextDay(base);
    const expected=repairBarricade(repairHouse(repairBarricade(daytime,'portail').value).value,'grange').value;
    await click('.repair-accept');
    await p.locator('.yard-frame').waitFor();
    await p.waitForTimeout(820);
    await shot('paid');
    const result=await save();
    assert.deepEqual(result.yard,expected.yard);
    assert.deepEqual(result.inventory,expected.inventory);
    assert.equal(result.hoursLeft,expected.hoursLeft);
    assert.equal(result.day,2);
    const checkpoint=result.checkpoints.find(c=>c.moment==='morning' && c.state.day===2);
    assert.deepEqual(checkpoint.state.yard,daytime.yard);
    assert.deepEqual(checkpoint.state.inventory,daytime.inventory);
    const retry=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('putrid-swarm.daybreak')));
    assert.deepEqual(retry.yard,daytime.yard);
    assert.equal(retry.hoursLeft,daytime.hoursLeft);
    await click('.build-panel .repairs-open');
    await click(row('grange')+'.repair-site');
    await shot('left');
    assert.match(await p.locator('.repair-add').innerText(),new RegExp('\\+'+(160-expected.yard.barricades.grange.hp)+' '));
    await click('.repair-add');
    await click('.repair-fill');
    await click('.repair-accept');
    let complete=repairBarricade(expected,'grange').value;
    for(let i=0;i<3;i++)complete=repairBarricade(complete,'portail').value;
    assert.deepEqual((await save()).yard,complete.yard);
    assert.equal((await save()).hoursLeft,10);
    assert.equal(await p.locator('.build-panel .repairs-open').count(),0);
    const paid=await save();
    await p.reload();
    if(touch) await click('.gate button');
    await click('[data-menu-item=continue]');
    await p.locator('.yard-frame').waitFor();
    assert.deepEqual((await save()).yard,paid.yard);
    assert.equal((await save()).hoursLeft,paid.hoursLeft);
    assert.equal(await p.locator('.repairs').count(),0);
    console.log(lang,'night one, selected door, cancel, multiple jobs, original dawn saved, day repairs and reload OK');
  } finally {await p.close()}
}
try {
  if(cases.includes('touch')) await tour('fr',true);
  if(cases.includes('mouse')) await tour('en',false);
  if(cases.includes('short')) await tour('fr',true,'short');
  if(cases.includes('late')) await tour('en',false,'late');
  if(cases.includes('trip')) await tour('fr',true,'trip');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close() }
