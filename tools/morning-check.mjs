// node tools/morning-check.mjs http://127.0.0.1:5173/ [screenshot directory]
// Run against a fresh Vite development server. Use the actual night recorder.
import { launch } from './browser.mjs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { marksClear, pickUp, putBack } from './dawn-things.mjs';
import { endsInFullLines } from './last-lines.mjs';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
let morning;
try {
  for (const [width,height,lang] of [[1280,720,'fr'],[1920,1080,'en']]) {
    const page=await browser.newPage({viewport:{width,height}, reducedMotion:lang==='en'?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    console.log('Checking',width,height);
    await page.goto(url);
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const shot=async label=>{ if(dir) await page.screenshot({path:dir+'/'+width+'-'+label+'.png'}); };
    morning ??= await page.evaluate(async ()=>{
      const {newCampaign,startNight,concludeNight}=await import('/src/core/game.ts');
      const {NightScene}=await import('/src/scenes/night.ts');
      const a=window.__app;
      a.state=startNight(newCampaign(11)).value;
      const scene=new NightScene(a);
      a.swap(scene);
      scene.update=()=>{};
      for(let i=0;i<9000&&scene.sim.outcome==='ongoing';i++){
        scene.sim.step(1/60);
        for(const e of scene.sim.drainEvents()) if(e.type==='house_shot') scene.recorder.shot(e.showAt??scene.sim.time);
        if(i%12===0) scene.recordTape();
      }
      const state=concludeNight(a.state,scene.sim);
      return {...state,morningTape:scene.recorder.finish()};
    });
    assert.equal(morning.phase,'morning');
    assert.ok(morning.morningTape?.image);
    await page.evaluate(async base=>{
      const {MorningScene}=await import('/src/scenes/morning.ts');
      const a=window.__app;
      window.dawn=mode=>{
        const state=structuredClone(base);
        if(mode==='orchard'){
          state.day=2;
          state.orchard='cut';
          Object.assign(state.lastNight,{night:2,cameraLost:'verger',indoorKills:4,devicesBroken:3,
            watch:{sprints:7,packs:2,stopped:2,rig:{kind:'wire',sector:'grange'}}});
        }
        if(mode==='five'){
          delete state.morningTape;
          state.day=state.lastNight.night=3;
          state.orchard='spared';
          state.flags={'epic.gardenNight':3,'epic.neighbor':1,'epic.found.breadBag':1,'shells:fired':2};
          state.lastNight.highlight={kind:'catch',deviceId:1,kills:5};
        }
        if(mode==='quiet'){
          delete state.morningTape;
          delete state.lastNight.highlight;
        }
        a.state=state;
        a.swap(new MorningScene(a));
      };
    },morning);
    const show=async mode=>{
      await page.evaluate(mode=>window.dawn(mode),mode);
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(770);
      await shot(mode);
      await endsInFullLines(page,'.report-body > p');
    };
    const press=async selector=>{
      const control=page.locator(selector);
      await control.click({timeout:4000});
    };
    const layout=async selector=>{
      const issues=await page.evaluate(selector=>{
        const issues=[];
        for(const node of document.querySelectorAll(selector)){
          const r=node.getBoundingClientRect();
          if(!r.width||getComputedStyle(node).visibility==='hidden')continue;
          if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)
            issues.push([node.className,'clipped',r.toJSON()]);
          // In the painting, the glow intentionally extends outside the round hit area.
          if(!(node.matches('summary')&&innerWidth>innerHeight)&&node.scrollWidth>node.clientWidth+1)
            issues.push([node.className,'overflow',node.scrollWidth-node.clientWidth]);
          if(node.matches('button:enabled,input,summary')&&!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
            issues.push([node.className,'covered']);
        }
        return issues;
      },selector);
      assert.deepEqual(issues,[],width+' '+selector+' '+JSON.stringify(issues));
    };
    const report='.report,.report-body,.report .actions button,.morning-headline,.morning-headline button,.morning-mail summary';
    const next='.report .actions .btn';
    const door=sector=>'.morning-door-link[data-sector='+sector+']';
    await show('first');
    assert.ok(await page.locator('.report.compact').isVisible());
    assert.equal(await page.locator('.report.compact .morning-door-link:visible').count(),4);
    assert.equal(await page.locator('.report.compact .morning-count:visible').count(),2);
    for (const [sector, doorState] of Object.entries(morning.yard.barricades)) {
      const bar=page.locator('.morning-door').filter({ has:page.locator(door(sector)) }).locator('.morning-door-track');
      const ratio=await bar.evaluate(track=>track.querySelector('.remaining').getBoundingClientRect().width/track.getBoundingClientRect().width);
      const max=await page.evaluate(async level=>(await import('/src/core/data/devices.ts')).BARRICADE.maxHp[level],doorState.level);
      assert.ok(Math.abs(ratio-doorState.hp/max)<.001,sector+' gauge must show remaining strength');
    }
    await layout('.report-links button,.report-tools button,.morning-door-link');
    await layout(report);
    await marksClear(page);
    const things=page.locator('.morning-mail > details');
    assert.equal(await things.count(),2);
    for(const [index,thing] of (await things.all()).entries()){
      await press('.dawn-left');
      assert.equal(await thing.locator('summary:focus').count(),1);
      assert.match(await page.locator('.dawn-left').innerText(),new RegExp(index+' / 2'));
      await page.keyboard.press('Enter');
      await thing.locator('.held-sheet[open]').waitFor();
      await putBack(page);
    }
    assert.ok(await page.locator('.dawn-left').isHidden());
    const before=await page.locator(next).innerText();
    await press('.tape-launch');
    await layout('.vcr-deck, .vcr-key, .vcr-deck input');
    await page.waitForFunction(()=>Number(document.querySelector('.vcr-deck input').value)>.1);
    await press('.play-key');
    const seek=page.locator('.vcr-deck input');
    const paused=await seek.inputValue();
    await page.waitForTimeout(120);
    assert.equal(await seek.inputValue(),paused);
    await seek.press('End');
    await shot('vhs');
    await press('.tape-yard');
    assert.ok(await page.locator('.morning-inspect-caption').isVisible());
    await press('.morning-inspect-caption .btn');
    assert.equal(await page.locator(next).innerText(),before);
    await press('.tape-launch');
    await page.keyboard.press('Escape');
    await page.locator('.vcr-deck').waitFor({state:'hidden'});
    await press('.report-toggle');
    for(const sector of ['portail','grange','verger','arriere']){
      await press(door(sector));
      assert.equal(await page.locator(door(sector)).getAttribute('aria-expanded'),'true');
      assert.ok((await page.locator('.morning-inspect-label').innerText()).includes(await page.locator(door(sector)).innerText()));
      await layout('.morning-inspect-caption, .morning-inspect-caption button, .report .actions button');
    }
    await page.waitForTimeout(750);
    await shot('inspect');
    if(width===1280){
      for(const size of [{width:1024,height:768},{width,height}]){
        await page.setViewportSize(size);
        await page.waitForTimeout(240);
        await layout('.morning-inspect-caption,.morning-inspect-caption button,.report,.report .actions button');
        assert.equal(await page.locator(door('arriere')).getAttribute('aria-expanded'),'true');
        await shot('turn-'+size.width);
      }
    }
    assert.notEqual(await page.locator(next).innerText(),before);
    const expected=await page.evaluate(async ()=>{
      const {startNextDay}=await import('/src/core/game.ts');
      const a=window.__app;
      return {day:startNextDay(a.state),spot:a.scene.inspection.view};
    });
    await press(next);
    await page.locator('.yard-frame').waitFor({timeout:4500});
    await page.waitForTimeout(450);
    await shot('handoff');
    const yard=await page.evaluate(async ()=>{
      const a=window.__app;
      const {project}=await import('/src/render/projection.ts');
      const {THRESHOLDS}=await import('/src/house-layout.ts');
      const at=THRESHOLDS.arriere;
      const view=a.scene.view;
      return {view,point:project(view,at.gx,at.gy),state:a.state,save:a.loadSave()};
    });
    assert.equal(yard.view.rot,expected.spot.rot);
    assert.equal(yard.view.zoom,expected.spot.zoom);
    assert.ok(yard.point.x>350&&yard.point.x<950&&yard.point.y>200&&yard.point.y<500);
    for(const state of [yard.state,yard.save]){
      assert.equal(state.day,2);
      assert.equal(state.hoursLeft,expected.day.hoursLeft);
      assert.deepEqual(state.inventory,expected.day.inventory);
      assert.deepEqual(state.yard.barricades,expected.day.yard.barricades);
      assert.equal(state.morningTape,undefined);
    }
    await show('quiet');
    await press('.report-toggle');
    assert.equal(await page.locator('.morning-headline').count(),0);
    await layout(report);
    await press(door('portail'));
    await page.keyboard.press('Escape');
    await press(next);
    await page.locator('.yard-frame').waitFor({timeout:4500});
    // The full-screen desktop yard and the compact yard use different overviews.
    assert.equal(await page.evaluate(async()=>{
      const {DayScene}=await import('/src/scenes/day.ts');
      return window.__app.scene.view.zoom===new DayScene(window.__app).view.zoom;
    }),true);
    await page.waitForFunction(()=>!window.__app.pendingScene&&window.__app.fade===0);
    if(width===1280){
      await show('five');
      assert.equal(await things.count(),5);
      await layout(report);
      await marksClear(page);
      await pickUp(page,things.last());
      await putBack(page);
    }
    await show('orchard');
    await press('.report-toggle');
    assert.equal(await page.locator('.report .repairs-open').count(),0);
    await layout(report);
    // More rows than the page holds: the wheel brings the rest up, and the buttons below stay whole all along.
    const foot='.report-tools button,.report-links button';
    await layout(foot);
    assert.ok(await page.locator('.report-body.scrolls').evaluate(body=>body.scrollHeight>body.clientHeight+2));
    await page.locator('.report-body').hover();
    await page.mouse.wheel(0,600);
    await page.locator('.report-body:not(.scrolls)').waitFor();
    await layout(foot);
    const chapter=await page.locator(next).innerText();
    const group='.morning-device-link[data-group=silent]';
    if (await page.locator(group).count()) {
      await press(group);
      assert.ok(await page.locator('.morning-quote').isHidden());
      assert.equal(await page.locator(next).innerText(),chapter);
    }
    await press(door('verger'));
    assert.equal(await page.locator(next).innerText(),chapter);
    await page.locator('.report .alarm').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await layout('.report .alarm,.report .actions button');
    await shot('long');
    await press(next);
    await page.locator('.orchard-run .orchard-pause').waitFor({timeout:5500});
    console.log(width,lang,'finds, tape, four doors, handoff, overview and orchard');
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
