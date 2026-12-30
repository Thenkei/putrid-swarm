// node --import tsx tools/corridor-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { NightSim } from '../src/core/night.ts';
import { newGame, startNight, concludeNight } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4987,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

const dev = path==='dev';
const game = {...newGame(11),hoursLeft:0};
game.yard.barricades.portail={hp:19,level:0};
game.yard.devices=game.yard.devices.filter(d=>d.type==='log');

// A real night, with all the rounds needed or just the first one.
function report(shells) {
  const state=startNight({...game,shells}).value;
  const sim=new NightSim(1,state.yard,state.seed,null,null,null,null,null,shells,state);
  for(let n=0;n<15000 && sim.outcome==='ongoing';n++){
    sim.step(1/60);
    sim.drainEvents();
  }
  assert.notEqual(sim.outcome,'ongoing');
  return concludeNight(state,sim);
}
const morning=report(40),loss=report(1);
assert.equal(morning.phase,'morning');
assert.equal(loss.lastNight.dry,true);

async function tour(lang,touch) {
  const size=touch?[390,844]:[1280,720];
  const sizes=!dev?[size]:touch?[[320,568],[360,640],[768,1024],[568,320],[844,390],size]:[[1920,1080],size];
  const page=await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  const act=q=>touch?page.locator(q).tap():page.locator(q).click();
  const shot=async label=>{if(dir)await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'})};
  async function layouts(label) {
    for(const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(100);
      const issues=await page.evaluate(()=>{
        const issues=[];
        const nodes=document.querySelectorAll('.corridor,.corridor>div,.corridor strong,.corridor small,.night-traces,.night-traces :is(button,input,select,.traces-caption,.traces-yard)');
        for(const n of nodes){
          const b=n.getBoundingClientRect();
          if(!b.width||!b.height)continue;
          if(b.x< -1||b.y< -1||b.right>innerWidth+1||b.bottom>innerHeight+1||n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1)
            issues.push([n.className||n.tagName,n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight,b.right,b.bottom]);
          if(n.matches('button:enabled,select')&&!n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
            issues.push(n.className+' covered');
        }
        const next=document.querySelector('.corridor-shot')?.getBoundingClientRect();
        const phase=document.querySelector('.corridor strong')?.getBoundingClientRect();
        if(next?.height && next.top<phase.bottom-1)issues.push('clock over title');
        // The countdown to the shot stands under the door and what he is doing there, on the same axis.
        const middle=r=>r.left+r.width/2;
        if(next?.height && Math.abs(middle(next)-middle(document.querySelector('.corridor-door').parentElement.getBoundingClientRect()))>1)
          issues.push('shot off its column');
        return issues;
      });
      if(issues.length)errors.push({label,lang,width,issues});
      await shot(label);
    }
  }

  async function load(state) {
    await page.goto(url);
    await page.evaluate(state=>localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(state)),state);
    await page.reload();
    if(touch&&await page.locator('.gate button').count())await act('.gate button');
    await act('[data-menu-item=continue]');
  }

  try {
    await page.addInitScript(lang=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await load(game);
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(320);
    if(await page.locator('.yard-jumps').isVisible())await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await act('.nightfall .btn');
    await page.locator('.night-desk .cam-frame').waitFor();
    await act('.mini[aria-keyshortcuts="4"]');
    const hold=page.locator('.corridor');
    const step=time=>page.evaluate(t=>window.advance(t),time);
    if(dev){
      await page.evaluate(()=>{
        const scene=window.__app.scene,sim=scene.sim;
        scene.update=()=>scene.syncHud();
        sim.cameraLost='portail';
        window.advance=t=>{
          while(sim.time<t && sim.outcome==='ongoing'){
            sim.step(1/60);
            scene.consume(sim.drainEvents());
          }
          scene.syncHud();
        };
        window.advance(27.7);
      });
      assert.notEqual(await page.evaluate(()=>window.__app.scene.sim.camera),'portail');
    }
    await hold.waitFor({timeout:48000});
    assert.match(await page.locator('.corridor-door').innerText(),/portail|gate/i);
    assert.match(await hold.innerText(),/aucun piège auto|no auto traps ready/i);
    assert.ok(await page.locator('.trap-bar').evaluate(n=>n.inert));
    assert.equal(await page.locator('.shells-count').innerText(),'28');
    await layouts('down');
    if(dev){
      await act('.night-top .icon-btn');
      await page.locator('.pause .btn-primary').waitFor();
      await act('.pause .btn-primary');
      await step(30.2);
    }
    await page.locator('.corridor[data-phase=pump]').waitFor();
    assert.equal(await page.locator('.shells-count').innerText(),'27');
    assert.equal(await page.locator('.corridor .spent').count(),1);
    await shot('pump');
    if(dev)await step(31.85);
    await page.locator('.corridor[data-phase=back]').waitFor();
    assert.equal(await page.locator('.corridor .spent').count(),3);
    await shot('back');
    if(dev)await step(32.6);
    await hold.waitFor({state:'hidden'});
    assert.equal(await page.locator('.shells-count').innerText(),'25');
    assert.ok(await page.locator('.trap-bar').evaluate(n=>!n.inert));
    await shot('returned');
    if(dev){
      await page.evaluate(()=>{
        const sim=window.__app.scene.sim;
        sim.cameraLost=null;
        sim.shells=1;
        sim.barricades.portail.hp=0;
        for(let i=0;i<3;i++)Object.assign(sim.spawn('shambler','portail',false),{x:10.5,y:13.5});
        window.advance(33);
      });
      await page.locator('.corridor.short').waitFor();
      assert.equal(await page.locator('.corridor .missing').count(),2);
      assert.doesNotMatch(await hold.innerText(),/retour|back in/i);
      await layouts('short');
      await step(35.3);
      assert.match(await hold.innerText(),/fusil vide|shotgun empty/i);
      await shot('empty');
    }
    for(const state of [morning,loss]){
      await load(state);
      await page.locator(state===morning?'.report':'.end-details').waitFor();
      await page.waitForTimeout(650);
      const read=()=>page.evaluate(()=>localStorage.getItem('putrid-swarm.save.v1'));
      const before=await read();
      await act('.traces-open');
      await act('.traces-house');
      const report=state.lastNight;
      const totals=page.locator('.traces-totals');
      const result=page.locator('.traces-result');
      assert.deepEqual((await totals.innerText()).match(/\d+/g).map(Number),[report.corridor.length,report.shellsFired]);
      assert.match(await result.innerText(),/1 cartouche|1 shell/i);
      await act('.traces-next');
      if(state===morning){
        assert.match(await result.innerText(),/sans dégâts|no damage/i);
        await page.locator('.traces-kind').selectOption('grange');
        const n=report.corridor.filter(e=>report.tracks[e.index].doors.at(-1)==='grange').length;
        assert.deepEqual((await totals.innerText()).match(/\d+/g).map(Number),[n,n]);
        await layouts('morning');
        await act('.traces-close');
        await act('.traces-open');
        assert.equal(await page.locator('.traces-kind').inputValue(),'grange');
        await act('.traces-hedges [data-sector=portail]');
        assert.equal(await page.locator('.traces-house').getAttribute('aria-pressed'),'false');
        await act('.traces-house');
        await act('.traces-visit');
        await page.locator('.morning-inspect-caption').waitFor();
        await page.waitForTimeout(500);
        await shot('door');
        assert.match(await page.locator('.morning-inspect-caption').innerText(),/cartouche|shell/i);
      }else{
        assert.match(await result.innerText(),/fusil vide|shotgun empty/i);
        await layouts('loss');
        await act('.traces-next');
        assert.match(await result.innerText(),/aucun tir|no shot/i);
        await act('.traces-close');
      }
      assert.equal(await read(),before);
    }
    console.log(lang,'OK',sizes.length,'layouts, 3 shots, controls restored, both doors and dry gun');
  }catch(error){await shot('error');console.log(errors);throw error;}
  finally{await page.close();}
}
try{
  await tour('fr',true);
  await tour('en',false);
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close();}
