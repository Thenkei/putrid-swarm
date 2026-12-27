// node --import tsx tools/door-pressure-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({server:{host,port:4984,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];

// A damaged gate, two villagers actually on the boards and the starter log
// on page two. The packaged builds run this wave at normal speed.
const game = {...newGame(11),hoursLeft:0};
const log = game.yard.devices.find(d=>d.type==='log');
game.yard.barricades.portail={hp:19,level:0};
game.yard.devices=Array.from({length:6},(_,i)=>({...log,type:'floodlight',hp:60,id:50+i,x:7+i,y:18}));
game.yard.devices.push({...log,id:60},{...log,id:61,x:14,y:11});
game.yard.nextDeviceId=62;
const dev = path==='dev';

async function tour(lang,touch){
  const size=touch?[390,844]:[1280,720];
  const sizes=!dev?[size]:touch?[[320,568],[360,640],[768,1024],[568,320],[844,390],size]:[[1920,1080],size];
  const page=await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  const act=q=>touch?page.locator(q).tap():page.locator(q).click();
  const follow=()=>touch?act('.night-alert'):page.keyboard.press('Space');
  const fire=id=>touch?act('[data-trap="'+id+'"]'):page.keyboard.press('KeyQ');
  const shot=async label=>{
    if(dir)await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'});
  };
  const layouts=async label=>{
    for(const [width,height] of sizes){
      if(dev){
        await page.setViewportSize({width,height});
        await page.waitForTimeout(120);
      }
      const issues=await page.evaluate(()=>{
        const issues=[];
        const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
        for(const n of document.querySelectorAll('.mini .warn.giving-way,.night-alert,.alert-trap,.door-contact,.trap-bar,.trap.now')){
          const b=n.getBoundingClientRect();
          if(!b.width)continue;
          if(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1) issues.push(n.className+' overflow');
          if(b.x<-.6||b.y<-.6||b.right>innerWidth+.6||b.bottom>innerHeight+.6)issues.push(n.className+' cropped');
          if(n.matches('button:enabled')&&!n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
            issues.push(n.className+' covered');
          if(n.matches('.warn'))for(const other of n.parentElement.querySelectorAll('.name,.count,.cue-tag,.hoist-caption')){
            const o=other.getBoundingClientRect();
            if(o.width&&overlaps(b,o))issues.push('clock over '+other.className);
            if(o.width&&other.matches('.cue-tag')&&overlaps(o,n.parentElement.querySelector('.count').getBoundingClientRect()))
              issues.push('cue over count');
          }
        }
        return issues;
      });
      if(issues.length)errors.push({label,lang,width,issues});
      await shot(label);
    }
  };
  const alert=page.locator('.night-alert');
  const gate='.mini[aria-keyshortcuts="1"]';
  const barn='.mini[aria-keyshortcuts="2"]';
  const pressure='.warn.giving-way';
  try{
    await page.addInitScript(({game,lang})=>{
      localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(game));
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },{game,lang});
    await page.goto(url,{timeout:60000});
    if(touch)await act('.gate button');
    await act('[data-menu-item=continue]');
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(320);
    if(await page.locator('.yard-jumps').isVisible())await act('.yard-jumps button:last-child');
    await act('.day-actions > button:last-child');
    await act('.nightfall .btn');
    await page.locator('.night-desk .cam-frame').waitFor();
    await act('.mini[aria-keyshortcuts="4"]');
    assert.match(await page.locator('.door-strength').innerText(),/4 · 100%/);
    if(dev){
      await page.evaluate(()=>{
        // While the gate is being bitten, a hoist at the barn can break
        // through sooner, even though its door is still at 30%.
        const scene=window.__app.scene,sim=scene.sim;
        while(sim.time<24.7)sim.step(1/60);
        sim.barricades.grange.hp=48;
        Object.assign(sim.spawn('mechanic','grange',false),{x:14.5,y:11.5,cooldown:0});
        window.elapse=frames=>{
          for(let i=0;i<frames;i++)sim.step(1/60);
          sim.drainEvents();
          scene.syncHud();
        };
        scene.update=()=>scene.syncHud();
        window.elapse(46);
      });
      await page.locator(barn+' '+pressure).waitFor();
      assert.match(await alert.innerText(),/grange|barn/i);
      assert.match(await alert.innerText(),/rondin|log/i);
      await layouts('both');
      await page.evaluate(()=>{const s=window.__app.scene;s.sim.cameraLost='grange';s.syncHud()});
      assert.equal(await page.locator(barn+' '+pressure).count(),0);
      assert.match(await alert.innerText(),/portail|gate/i);
      await shot('outage');
      await page.evaluate(()=>{const s=window.__app.scene;s.sim.cameraLost=null;s.syncHud()});
      await follow();
      await page.locator('[data-trap="61"].now').waitFor();
      assert.match(await page.locator('.door-contact.giving-way').innerText(),/2 · 30%/);
      assert.equal(await page.evaluate(()=>window.__app.scene.sim.report().triggers),0);
      await layouts('hoist');
      await fire(61);
      await page.evaluate(()=>window.elapse(14));
      assert.equal(await page.locator('.door-contact.giving-way').count(),0);
      assert.match(await page.locator('.door-strength').innerText(),/30%/);
    }
    await page.waitForFunction(sel=>!!document.querySelector(sel+' .warn.giving-way'),gate,{polling:'raf',timeout:42000});
    assert.match(await alert.innerText(),/portail|gate/i);
    assert.match(await alert.innerText(),/rondin|log/i);
    await layouts('gate');
    await follow();
    await page.locator('[data-trap="60"].now').waitFor();
    await page.locator('.door-contact.giving-way').waitFor();
    assert.match(await page.locator('.door-strength').innerText(),/1 · (10|[1-9])%/);
    await layouts('selected');
    await fire(60);
    if(dev)await page.evaluate(()=>window.elapse(32));
    await page.locator('.cam-frame .trap-outcome').filter({hasText:/2 arrêtés|2 stopped/i}).waitFor();
    assert.equal(await page.locator('.door-contact.giving-way').count(),0);
    assert.notEqual(await page.locator('.door-contact').getAttribute('data-contact'),'open');
    await shot('held');
    if(dev){
      const outcome=await page.evaluate(()=>{
        const sim=window.__app.scene.sim;
        window.elapse(60);
        return [sim.report().triggers,sim.report().breaches,sim.barricades.grange.hp,sim.barricades.portail.hp>0];
      });
      assert.deepEqual(outcome,[2,0,48,true]);

      // Two other ways of saving the boards: stop the mower before he
      // reaches them, then lure a lone walker away from the barn.
      await page.evaluate(async({game,log})=>{
        const {startNight}=await import('/src/core/game.ts');
        const {NightScene}=await import('/src/scenes/night.ts');
        game.yard.devices=[{...log,type:'barrier',id:51,x:10,y:17,hp:220},
          {...log,type:'horn',id:52,x:17,y:11,hp:70}];
        game.yard.barricades.portail.hp=43;
        game.yard.barricades.grange.hp=6;
        const app=window.__app;
        app.state=startNight(game).value;
        const scene=new NightScene(app);
        app.swap(scene);
        scene.update=()=>scene.syncHud();
        const sim=scene.sim;
        sim.spawn('mower','portail',false);
        window.elapse=frames=>{
          for(let i=0;i<frames;i++)sim.step(1/60);
          sim.drainEvents();
          scene.syncHud();
        };
        window.elapse(403);
      },{game,log});
      await act('.mini[aria-keyshortcuts="4"]');
      assert.match(await alert.innerText(),/barrière|barrier/i);
      await follow();
      await page.locator('[data-trap="51"].now').waitFor();
      await shot('charge');
      await fire(51);
      await page.evaluate(()=>window.elapse(138));
      assert.match(await page.locator('.cam-frame .trap-outcome').innerText(),/1 retenu|1 blocked/i);
      assert.equal(await page.evaluate(()=>window.__app.scene.sim.barricades.portail.hp),43);
      await shot('blocked');
      await page.evaluate(()=>{
        const sim=window.__app.scene.sim;
        Object.assign(sim.spawn('shambler','grange',false),{x:14.5,y:11.5,target:'grange'});
        window.elapse(2);
      });
      assert.match(await alert.innerText(),/klaxon|horn/i);
      await follow();
      await page.locator('[data-trap="52"].now').waitFor();
      await shot('lure');
      await fire(52);
      await page.evaluate(()=>window.elapse(50));
      assert.match(await page.locator('.cam-frame .trap-outcome').innerText(),/1 attiré|1 lured/i);
      assert.equal(await page.locator('.door-contact.giving-way').count(),0);
      assert.equal(await page.evaluate(()=>window.__app.scene.sim.report().breaches),0);
      await shot('safe');
    }
    console.log(lang,dev?'two simultaneous doors, outage, interrupt, gate on page 2, barrier and horn':'real wave, gate on page 2, two stopped, door held');
  }catch(error){await shot('error');throw error;}
  finally{await page.close();}
}
try{
  await tour('fr',true);
  await tour('en',false);
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close();}
