// node --import tsx tools/night-traces-check.mjs [dev | URL] [capture directory] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign, startNight, concludeNight } from '../src/core/game.ts';
import { NightSim } from '../src/core/night.ts';
import { SECTOR_IDS } from '../src/core/types.ts';
import { project } from '../src/render/projection.ts';
import { trackCell } from '../src/core/night-tracks.ts';
import { launch } from './browser.mjs';

const [path='dev',dir,cases='morning,touch,lost,held,legacy']=process.argv.slice(2);
if(dir) await mkdir(dir,{recursive:true});
const dev=path==='dev';
const host='127.0.0.1';
const server=dev ? await createServer({server:{host,port:4993,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if(server?.listen)await server.listen();
const url=server?.resolvedUrls.local[0]??path;
const browser=await launch();
const errors=[];
const layouts=[[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[960,540],[1280,720]];

function initial(which) {
  const day=['held','lost'].includes(which)?7:1;
  const game=startNight({...newCampaign(11),day}).value;
  const sim=new NightSim(day,game.yard,game.seed,null,null,null,null,null,28,game);
  for(let i=0;i<24000&&sim.outcome==='ongoing';i++){
    sim.step(1/60);
    if(which==='held' && i%210===0)for(const id of SECTOR_IDS)sim.epicStrike(id,'flame');
    sim.drainEvents();
  }
  assert.notEqual(sim.outcome,'ongoing');
  const state=concludeNight(game,sim);
  assert.equal(state.phase,day===7?which:'morning');
  if(which==='legacy')delete state.lastNight.tracks;
  // The seventh dawn already lived: Continue opens the end screen, where the traces are read.
  if(which==='held')delete state.flags['finale.due'];
  return state;
}

function checkLayout(){
  const issues=[];
  for(const node of document.querySelectorAll('.night-traces,.night-traces :is(button,input,select,.traces-caption,.traces-yard)')){
    const b=node.getBoundingClientRect();
    const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    if(!node.contains(hit)||node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1||b.width<40||b.height<40)
      issues.push([node.className,node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight,b.width,b.height,hit?.className]);
  }
  return issues;
}

async function test(which){
  const state=initial(which);
  const mobile=['touch','lost'].includes(which);
  const lang=['touch','held'].includes(which)?'en':'fr';
  const base=mobile?[390,844]:[1280,720];
  const page=await browser.newPage({viewport:{width:base[0],height:base[1]},hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'});
  page.setDefaultTimeout(18000);
  const tap=q=>mobile?page.locator(q).tap():page.locator(q).click();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+which+'-'+label+'.png'})};
  const resize=async ([width,height])=>{await page.setViewportSize({width,height});await page.waitForTimeout(100)};
  const read=()=>page.evaluate(()=>localStorage.getItem('putrid-swarm.save.v1'));
  const check=async label=>{
    await shot(label);
    assert.deepEqual(await page.evaluate(checkLayout),[],which+' '+label);
  };
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(({state,lang})=>{
    const data={warned:1,coach:1,sound:'off',lang,'save.v1':JSON.stringify(state)};
    for(const [k,v]of Object.entries(data))localStorage.setItem('putrid-swarm.'+k,v);
  },{state,lang});
  try{
    await page.goto(url);
    if(mobile)await tap('.gate button');
    await tap('[data-menu-item=continue]');
    await page.locator(state.phase==='morning'?'.report':'.end-details').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(720);
    await shot('page');
    if(which==='legacy'){
      assert.equal(await page.locator('.traces-open').count(),0);
      return;
    }
    const before=await read();
    const opener=page.locator('.traces-open');
    if(state.phase==='morning'){
      const box=await opener.boundingBox();
      assert.ok(box.height>=42&&box.height<=64,JSON.stringify(box));
    }
    await tap('.traces-open');
    const dialog=page.locator('dialog.night-traces[open]');
    await dialog.waitFor();
    const tracks=state.lastNight.tracks;
    const pin=id=>'.traces-hedges [data-sector='+id+']';
    const kinds=page.locator('.traces-kind');
    const caption=page.locator('.traces-caption');
    const finish=page.locator('.traces-result');
    const seek=page.locator('.traces-seek');
    const ink=page.locator('.traces-yard canvas:last-child');
    const marked=()=>ink.evaluate(c=>c.toDataURL());
    const turn=async()=>{const prior=await marked();await tap('.traces-turn');assert.ok(await marked()!==prior,'the drawing turned')};
    await check('initial');
    for(const id of SECTOR_IDS) {
      const row=tracks.filter(t=>t.sector===id);
      assert.equal(await page.locator(pin(id)+' b').innerText(),String(row.length));
      assert.equal(await page.locator(pin(id)).isDisabled(),!row.length);
      if(!row.length)continue;
      await tap(pin(id));
      for(const type of new Set(row.map(t=>t.type))){
        await kinds.selectOption(type);
        const group=row.filter(t=>t.type===type);
        const index=Number((await page.locator('.traces-nav b').innerText()).split('/')[0])-1;
        assert.equal(await finish.getAttribute('data-finish'),group[index].finish);
        assert.equal(await page.locator('.traces-next').isDisabled(),group.length===1);
        assert.equal(await seek.isDisabled(),group[index].cells.length===1);
        assert.ok((await caption.innerText()).length>12);
        if(group.length>1){
          await tap('.traces-next');
          assert.equal(await finish.getAttribute('data-finish'),group[(index+1)%group.length].finish);
          await tap('.traces-prev');
        }
      }
    }
    const candidate=tracks.find(t=>t.finish==='inside'&&t.cells.length>=5)??tracks.find(t=>t.cells.length>=5);
    await tap(pin(candidate.sector));
    await kinds.selectOption(candidate.type);
    const group=tracks.filter(t=>t.sector===candidate.sector&&t.type===candidate.type);
    let at=Number((await page.locator('.traces-nav b').innerText()).split('/')[0])-1;
    for(let i=0;group[at]!==candidate && i<group.length;i++){await tap('.traces-next');at=(at+1)%group.length}
    assert.equal(group[at],candidate);
    const changed=await ink.evaluate(c=>c.toDataURL());
    await tap('.traces-play');
    await page.waitForFunction(()=>+document.querySelector('.traces-seek').value<+document.querySelector('.traces-seek').max);
    await tap('.traces-play');
    await seek.press('Home');
    await seek.press('ArrowRight');
    assert.equal(await seek.inputValue(),'1');
    assert.ok(await marked()!==changed,'the cursor moved');
    await turn();
    if(['touch','morning','lost'].includes(which)){
      for(const layout of layouts){await resize(layout);await check(String(layout[0]))}
      await resize(base);
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.ok(await page.locator('.traces-open').evaluate(n=>n===document.activeElement));
    await tap('.traces-open');
    assert.equal(await kinds.inputValue(),candidate.type);
    assert.equal(await seek.inputValue(),'1');
    assert.equal(await read(),before);
    if(state.phase==='morning'){
      await tap('.traces-visit');
      await page.locator('.morning-inspect-caption').waitFor();
      await page.waitForTimeout(750);
      await shot('spot');
      const p=trackCell(candidate.cells[1]);
      if(dev)assert.deepEqual(await page.evaluate(()=>window.__app.scene.inspection.frame.inspectionSpot),{x:p.x+.5,y:p.y+.5});
      await tap('.report .actions button');
      await page.locator('.yard-desk').waitFor();
      await page.waitForTimeout(320);
      await shot('handoff');
      if(dev){
        const view=await page.evaluate(()=>window.__app.scene.view);
        const point=project(view,p.x+.5,p.y+.5);
        assert.ok(point.x>310&&point.x<970&&point.y>110&&point.y<680,'chosen cell is inside the usable yard');
      }
      assert.match(await page.locator('.info-card').innerText(),/En blanc|White tracks/);
      if(!mobile){
        await page.locator('.take-car').hover();
        assert.match(await page.locator('.info-card').innerText(),/allée/i);
        await page.mouse.move(20,25);
      }
      const live=await read();
      assert.equal(JSON.parse(live).day,2);
      if(dev)assert.equal(await page.evaluate(()=>window.__app.scene.footprints.track.type),candidate.type);
      if(mobile)assert.equal(await page.locator('[data-footprints]').getAttribute('data-footprints'),candidate.type);
      await page.keyboard.press('r');
      if(mobile){
        await tap('.yard-jumps button:nth-child(3)');
        if(await page.locator('.door-toggle').getAttribute('aria-expanded')==='false')await tap('.door-toggle');
      }
      // The desktop yard clears the inspection with the camera's recenter button.
      await tap(mobile?'[data-footprints]':'.yard-recenter');
      if(dev)assert.equal(await page.evaluate(()=>window.__app.scene.footprints),null);
      assert.equal(await page.locator('[data-footprints]').count(),0);
      assert.equal(await read(),live);
    }else{
      assert.equal(await page.locator('.traces-visit').count(),0);
      await tap('.traces-close');
      await page.locator('.end-actions button').first().waitFor();
      assert.equal(await read(),before);
    }
  }catch(e){await shot('error');throw e}
  finally{await page.close()}
}

try{
  for(const which of cases.split(',')){await test(which);console.log(which,'OK')}
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close()}
