// node tools/night-desk-check.mjs http://127.0.0.1:5173/ [screenshot directory]
// Use a fresh Vite development server for access to the scene and simulation clock.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
try {
  for (const [width,height,lang] of [[390,844,'fr'],[844,390,'en'],[1280,720,'fr'],[320,568,'en'],[360,640,'fr'],[768,1024,'en'],[568,320,'fr']]) {
    const phone=width<1000;
    const page=await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone,
      reducedMotion:width===320||width===768?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);
    if (phone) await page.locator('.gate button').click();
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const shot=async label=>{ if(dir) await page.screenshot({path:dir+'/'+width+'-'+label+'.png'}); };
    const layout=async label=>{
      const errors=await page.evaluate(()=>{
        const issues=[];
        const all=query=>[...document.querySelectorAll(query)];
        for(const node of all('.night-top, .trap-bar, .trap, .trap .key, .trap .status, .hand-gauge, .epic-crossbow, .coach-action, .night-alert, .night-top button')){
          const r=node.getBoundingClientRect();
          if(!r.width) continue;
          if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)
            issues.push([node.className,'clipped',r.toJSON()]);
          if(node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1)
            issues.push([node.className,'overflow',node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
          if(node.matches('button:enabled')&&!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
            issues.push([node.className,'covered']);
        }
        const rect=s=>document.querySelector(s)?.getBoundingClientRect();
        if(rect('.epic-crossbow')?.top<rect('.night-top').bottom) issues.push('crossbow covers dashboard');
        if(rect('.coach.on')?.bottom>rect('.trap-bar').top) issues.push('lesson covers controls');
        return issues;
      });
      assert.deepEqual(errors,[],width+' '+label+' '+JSON.stringify(errors));
    };
    const press=async selector=>{
      const control=page.locator(selector);
      await control.waitFor({state:'visible',timeout:6500});
      if(phone) await control.tap({timeout:3000});
      else await control.click({timeout:3000});
    };
    // Play the same day-to-night transition as a player. Only take over
    // the clock once the real desk is interactive.
    await page.evaluate(async ()=>{
      const {newCampaign}=await import('/src/core/game.ts');
      const {DayScene}=await import('/src/scenes/day.ts');
      const a=window.__app;
      a.state=newCampaign(11);
      a.swap(new DayScene(a));
    });
    await press('.day-actions > button:last-child');
    await shot('confirm');
    await press('.modal[aria-labelledby="wait-night-question"] .btn-primary');
    await page.locator('.nightfall').waitFor({timeout:5000});
    await page.waitForTimeout(500);
    await shot('dusk');
    await press('.nightfall .btn');
    await page.locator('.night-desk .night-top').waitFor({timeout:5000});
    await page.waitForTimeout(450);
    await page.evaluate(()=>{
      window.holdClock=()=>{
        const scene=window.__app.scene;
        const update=scene.update.bind(scene);
        scene.update=()=>{};
        window.stepDesk=(frames=3600)=>{
          for(let i=0;i<frames&&!scene.coach&&!scene.ending;i++) update(1/30);
          scene.syncHud();
          return [scene.coach,scene.cam,scene.sim.time];
        };
      };
      window.holdClock();
    });
    await shot('intro');
    await layout('intro');
    await press('.night-top .icon-btn');
    await shot('pause');
    await press('.pause .btn-primary');
    let at;
    for(let i=0;i<3;i++){
      const [lesson,cam,time]=await page.evaluate(()=>window.stepDesk());
      await layout(lesson.kind);
      assert.equal(lesson.kind,i===2?'fire':'switch');
      assert.equal(cam,i===1?'grange':'portail');
      await page.waitForTimeout(270);
      await shot(lesson.kind+'-'+i);
      if(i<2){
        assert.equal(lesson.sector,i===1?'portail':'grange');
        assert.equal(await page.locator('.night-alert').isEnabled(),true);
        at=time;
        if(!phone) await page.keyboard.press('Space');
        else await press(i===0?'.mini.coaching-target':'.night-alert');
      }else{
        assert.equal(time,at,'No lost frames on returning to the log');
        assert.ok(await page.locator('.night-alert').isDisabled());
        assert.ok(await page.locator('.trap.now.coaching-target').isVisible());
        if(!phone) await page.keyboard.press('KeyQ');
        else await press(width===844?'.coach-action':'.trap.now');
        assert.equal(await page.evaluate(id=>window.__app.scene.sim.device(id).state,lesson.deviceId),'active');
        assert.equal(await page.evaluate(()=>localStorage.getItem('putrid-swarm.coach')),'1');
      }
    }
    await page.evaluate(()=>window.stepDesk(8));
    await shot('end');
    await page.evaluate(async ()=>{
      const {newCampaign,startNight}=await import('/src/core/game.ts');
      const {NightScene}=await import('/src/scenes/night.ts');
      const a=window.__app;
      window.deskFixture=async mode=>{
        let state=newCampaign(1);
        if(mode==='removed') state.yard.devices=state.yard.devices.filter(d=>d.type!=='log');
        if(mode==='full'){
          const {withHandCoached}=await import('/src/core/orchard.ts');
          const {takeCrossbow}=await import('/src/core/crossbow.ts');
          const {withBeatSeen}=await import('/src/core/beats.ts');
          const {LOCATIONS}=await import('/src/core/data/locations.ts');
          const {DEVICES}=await import('/src/core/data/devices.ts');
          state.locations.garage.searched=[LOCATIONS.garage.spots.findIndex(spot=>spot.key==='crossbow')];
          state=withBeatSeen(takeCrossbow(withHandCoached({...state,day:2,orchard:'maimed'})),'crossbow');
          const extra=['barrier','floodlight','horn','log','floodlight','net'];
          state.yard.devices.push(...extra.map((type,i)=>({type,x:8+i,y:17,id:50+i,hp:DEVICES[type].maxHp,broken:false,facing:0})));
        }
        a.state=startNight(state).value;
        a.swap(new NightScene(a));
        window.holdClock();
        window.stepDesk(3);
      };
      await window.deskFixture('seen');
    });
    assert.equal(await page.locator('.coach.on').count(),0,'Help is remembered');
    await page.evaluate(()=>window.deskFixture('full'));
    await page.waitForTimeout(100);
    await shot('full');
    await layout('full');
    assert.equal(await page.locator('.trap').count(),6);
    await press('.trap:nth-child(2)');
    await press('.mini[aria-keyshortcuts="2"]');
    await page.evaluate(()=>window.stepDesk(8));
    assert.equal(await page.locator('.mini.queued').count(),1);
    await shot('queue');
    await layout('queue');
    await page.evaluate(()=>window.stepDesk(50));
    assert.equal(await page.evaluate(()=>window.__app.scene.cam),'grange');
    await page.evaluate(()=>{
      localStorage.removeItem('putrid-swarm.coach');
      return window.deskFixture('removed');
    });
    assert.doesNotMatch(await page.locator('.coach-text').innerText(),/rondin|log/i);
    assert.equal((await page.evaluate(()=>window.stepDesk()))[0].kind,'switch');
    await press('.coach-action');
    assert.equal(await page.evaluate(()=>localStorage.getItem('putrid-swarm.coach')),'1');
    await page.evaluate(()=>{
      localStorage.removeItem('putrid-swarm.coach');
      return window.deskFixture('early');
    });
    const [early]=await page.evaluate(()=>window.stepDesk());
    assert.equal(early.kind,'fire');
    await press('.coach-action');
    assert.equal((await page.evaluate(()=>window.stepDesk()))[0].kind,'switch');
    await press('.night-alert');
    assert.equal(await page.evaluate(()=>localStorage.getItem('putrid-swarm.coach')),'1');
    assert.deepEqual(errors,[]);
    console.log(width,lang,'day → desk, both lesson orders, dismantled log, six keys and one-handed queue');
    await page.close();
  }
} finally { await browser.close(); }
