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
    // What the nights add to the painted desk keeps off what hangs there: seven strokes of chalk between the map and
    // the key, and the board of a house that was hit, nailed short of the lamp.
    assert.deepEqual(await page.evaluate(async ()=>{
      const {drawWatchRoom,warmWatchRoom}=await import('/src/render/refuge.ts');
      await warmWatchRoom();
      const painted=(wear,x,y,w,h)=>{
        const c=new OffscreenCanvas(760,506).getContext('2d');
        drawWatchRoom(c,{x:0,y:0,w:760,h:506},{mud:0,flags:{},...wear},0,true);
        const {data}=c.getImageData(x,y,w,h);
        // The brownout of the last nights darkens everything: chalk and wood are what is light.
        return data.some((value,i)=>i%4===0&&value>90&&data[i+3]>200);
      };
      const eighth={day:8,damage:0}, hit={day:5,damage:12};
      return {chalk:painted(eighth,446,60,34,20), key:painted(eighth,480,50,40,50), map:painted(eighth,425,55,19,30),
        board:painted(hit,205,115,40,35), lamp:painted(hit,257,146,16,55), whole:painted({day:5,damage:0},100,55,165,140)};
    }),{chalk:true,key:false,map:false,board:true,lamp:false,whole:false},'the count and the board keep off the key, the map and the lamp');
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
      if(i===0){
        await page.keyboard.press('Digit4');
        assert.ok(await page.locator('.coach.on.hold').evaluate(node=>node.getAnimations().some(move=>!(move instanceof CSSAnimation))),
          'a key the lesson does not take gets an answer');
        assert.equal(await page.evaluate(()=>window.__app.scene.cam),cam);
      }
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
        if(mode==='last') state={...state,day:7,flags:{...state.flags,chiefWhistleBlown:1,'epic.moped':1,'epic.lane':0}};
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
    // At the foot of the last night's picture, who is in the house, the moped, the whistle and Hugo's longest line each have their lane.
    await page.evaluate(()=>window.deskFixture('last'));
    const lanes=await page.evaluate(async ()=>{
      const {S}=await import('/src/engine/i18n.ts'), {showSubtitle}=await import('/src/engine/voice.ts');
      const scene=window.__app.scene;
      Object.defineProperties(scene.sim,{intrudersInside:{get:()=>1},sortieIn:{get:()=>12}});
      scene.syncHud();
      showSubtitle(S().voice.vo_epic_neighbor_relay,30);
      await new Promise(done=>setTimeout(done,500));
      const words=document.createRange();
      words.selectNodeContents(document.querySelector('#subtitle.on'));
      const boxes=[...document.querySelectorAll('.desk-intruders,.epic-launch')].filter(n=>n.checkVisibility({visibilityProperty:true}));
      const lanes=[...boxes,words].map(n=>n.getBoundingClientRect()).sort((a,b)=>a.top-b.top);
      showSubtitle('',0);
      return [lanes.length,lanes.every((lane,i)=>!i||lanes[i-1].bottom<=lane.top+1)];
    });
    assert.deepEqual(lanes,[4,true],'four lanes, one above the other');
    // A banner takes the place of the one before: never two to read at once. The way in it names has its article.
    await page.evaluate(()=>window.deskFixture('seen'));
    const banners=await page.evaluate(async ()=>{
      const {S,fmt}=await import('/src/engine/i18n.ts');
      const scene=window.__app.scene;
      const read=()=>[...document.querySelectorAll('.banner div')].filter(n=>Number(getComputedStyle(n).opacity)>.05).map(n=>n.textContent);
      scene.banner(fmt(S().night.deskBack,{n:12}),'good');
      await new Promise(done=>setTimeout(done,500));
      scene.time+=2;
      scene.banner(fmt(S().night.inside,{sector:S().theSector.arriere}),'bad',true);
      let most=0;
      for(const start=performance.now();performance.now()-start<600;){
        await new Promise(requestAnimationFrame);
        most=Math.max(most,read().length);
      }
      return [most,read()];
    });
    assert.deepEqual(banners,[1,[lang==='fr'?'Ils sont entrés par l’arrière':'They got in through the back']]);
    // A double click on a small monitor counts once: the pictures change places under the hand, and its second click
    // would open the one that has just come there.
    await page.evaluate(()=>window.deskFixture('seen'));
    const {x,y,width:w,height:h}=await page.locator('.mini[aria-keyshortcuts="2"]').boundingBox();
    const cams=[];
    for(const clickCount of [1,2]) {
      await page.mouse.move(x+w/2,y+h/2);
      await page.mouse.down({clickCount});
      await page.mouse.up({clickCount});
      cams.push(await page.evaluate(()=>{ window.stepDesk(60); return window.__app.scene.cam; }));
    }
    assert.deepEqual(cams,['grange','grange'],'a double click opens one camera');
    // The desk takes no more presses once the night is decided. Its last word comes up all the same, over the picture.
    for(const survived of [true,false]) {
      await page.evaluate(()=>window.deskFixture('seen'));
      const last=await page.evaluate(async survived=>{
        const scene=window.__app.scene, update=Object.getPrototypeOf(scene).update.bind(scene);
        // A blow lands on the door on the screen as the night is decided.
        scene.sim.barricades[scene.cam].hp-=20;
        scene.defenseMotion.update(scene.sim);
        scene.consume([{type:'outcome',survived}]);
        const door=()=>document.querySelector('.door-contact').dataset.contact;
        update(1/30);
        const struck=door();
        for(let i=0;i<45;i++) update(1/30);
        if(struck!=='hit'||door()!=='closed') return ['the door goes on saying it is struck',struck,door()];
        await new Promise(done=>setTimeout(done,900));
        const word=[...document.querySelectorAll('.banner div')].at(-1), at=word.getBoundingClientRect();
        const frame=document.querySelector('.cam-frame').getBoundingClientRect();
        return [word.textContent,Number(getComputedStyle(word).opacity)>.9,at.top>=frame.top&&at.bottom<=frame.bottom];
      },survived);
      const says=survived?{fr:'Aube',en:'Dawn'}:{fr:'La maison est tombée',en:'The house has fallen'};
      assert.deepEqual(last,[says[lang],true,true],'the last word of the night is read');
      await shot(survived?'dawn':'fallen');
    }
    assert.deepEqual(errors,[]);
    console.log(width,lang,'day → desk, both lesson orders, dismantled log, six keys, one-handed queue, the lanes of the last night, one banner at a time, a double click and the last word');
    await page.close();
  }
} finally { await browser.close(); }
