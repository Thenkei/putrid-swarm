// node tools/night-desk-check.mjs http://127.0.0.1:5173/ [screenshot directory]
// Use a fresh Vite development server for access to the scene and simulation clock.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
try {
  for (const [width,height,lang] of [[1280,720,'fr'],[1920,1080,'en']]) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:lang==='en'?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const shot=async label=>{ if(dir) await page.screenshot({path:dir+'/'+width+'-'+label+'.png'}); };
    const layout=async label=>{
      const errors=await page.evaluate(()=>{
        const issues=[];
        const all=query=>[...document.querySelectorAll(query)];
        for(const node of all('.night-top, .trap-bar, .trap, .trap .key, .trap .status, .hand-gauge, .hand-queue, .hand-title, .hand-undo:enabled, .epic-crossbow, .coach-action, .night-alert, .night-top button')){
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
        // Hugo's four physical screens are cut into a painted 1280×720 desk.
        // Compare the actual glass edges with their original positions after each cut.
        const game=rect('#game'), unit=game.width/1280;
        const verify=(r,x,y,w,h)=>{
          if(Math.abs(r.left-game.left-x*unit)>.6||Math.abs(r.top-game.top-y*unit)>.6||
             Math.abs(r.width-w*unit)>.6||Math.abs(r.height-h*unit)>.6) issues.push(['monitor moved',r.toJSON()]);
        };
        verify(rect('.cam-frame'),9,51,890,503);
        const sides=all('.mini').filter(el=>el.offsetWidth).sort((a,b)=>a.offsetTop-b.offsetTop);
        if(sides.length!==3) issues.push('expected three secondary monitors');
        sides.forEach((side,i)=>{
          verify(side.getBoundingClientRect(),903,51+169*i,368,165);
          if(side.querySelector('kbd').textContent!==side.getAttribute('aria-keyshortcuts')) issues.push('camera shortcut mismatch');
        });
        for(const trap of all('.trap')) {
          if(trap.querySelector('.key b').textContent!==trap.getAttribute('aria-keyshortcuts')) issues.push('trap shortcut mismatch');
        }
        if(rect('.epic-crossbow')?.top<rect('.night-top').bottom) issues.push('crossbow covers dashboard');
        if(rect('.coach.on')?.bottom>rect('.trap-bar').top) issues.push('lesson covers controls');
        return issues;
      });
      assert.deepEqual(errors,[],width+' '+label+' '+JSON.stringify(errors));
    };
    const press=async selector=>{
      const control=page.locator(selector);
      await control.waitFor({state:'visible',timeout:6500});
      await control.click({timeout:3000});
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
    assert.equal(await page.locator('.night-alert.quiet').isVisible(),false);
    const side=page.locator('.mini[aria-keyshortcuts="2"]');
    await side.hover();
    assert.match(await side.getAttribute('aria-description'),/100%/);
    assert.match(await side.evaluate(node=>getComputedStyle(node,'::after').content),/100%/);
    await shot('hover');
    await press('.night-top .icon-btn');
    await shot('pause');
    await press('.pause .btn-primary');
    let at;
    for(let i=0;i<3;i++){
      const [lesson,cam,time]=await page.evaluate(()=>window.stepDesk());
      await layout(lesson.kind);
      assert.equal(lesson.kind,i===2?'fire':'switch');
      assert.equal(cam,i===1?'grange':'portail');
      const lessonKey = await page.locator('.coach.on.hold kbd').textContent();
      await page.keyboard.down('F1');
      assert.deepEqual(await page.locator('.key-guide dd kbd').allTextContents(),
        [lessonKey, lang === 'fr' ? 'Échap' : 'Esc'], 'only the required lesson action and pause are available');
      await page.keyboard.up('F1');
      await page.waitForTimeout(270);
      await shot(lesson.kind+'-'+i);
      if(i<2){
        assert.equal(lesson.sector,i===1?'portail':'grange');
        assert.equal(await page.locator('.night-alert').isEnabled(),true);
        at=time;
        if(lang==='fr') await page.keyboard.press('Space');
        else await press(i===0?'.mini.coaching-target':'.night-alert');
      }else{
        assert.equal(time,at,'No lost frames on returning to the log');
        assert.ok(await page.locator('.night-alert').isDisabled());
        assert.ok(await page.locator('.trap.now.coaching-target').isVisible());
        if(lang==='fr') await page.keyboard.press('KeyQ');
        else await press('.trap.now');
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
    // The mouse may still rest on the key used in the fire lesson.
    await page.mouse.move(width/2, 20);
    await page.evaluate(()=>window.deskFixture('full'));
    await page.waitForTimeout(100);
    await shot('full');
    await layout('full');
    assert.equal(await page.locator('.trap').count(),6);
    const first=page.locator('.trap.idle').first();
    const light=()=>first.locator('.status').evaluate(n=>getComputedStyle(n).backgroundImage.startsWith('radial-gradient'));
    assert.ok(await light());
    await first.hover();
    await page.evaluate(()=>window.stepDesk(1));
    assert.ok(!await light());
    assert.match(await first.locator('.status').innerText(),/prêt|ready/i);
    await shot('focus');
    await press('.trap:nth-child(2)');
    await press('.mini[aria-keyshortcuts="2"]');
    await page.evaluate(()=>window.stepDesk(8));
    assert.equal(await page.locator('.mini.queued').count(),1);
    await shot('queue');
    await layout('queue');
    await page.evaluate(()=>window.stepDesk(50));
    assert.equal(await page.evaluate(()=>window.__app.scene.cam),'grange');
    await layout('queued switch');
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
