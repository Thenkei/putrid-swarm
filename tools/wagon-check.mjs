// Run against a fresh Vite server: node tools/wagon-check.mjs URL [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive: true});
const browser = await launch();
try {
  for (const [lang, width, height, phone] of [['fr',1280,720,false], ['en',390,844,true], ['fr',844,390,true]]) {
    const page = await browser.newPage({viewport: {width, height}, isMobile:phone, hasTouch:phone,
      reducedMotion:width === 390 ? 'reduce' : 'no-preference'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [key,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+key,v);
    },lang);
    const shot = async name => {
      if (dir) await page.screenshot({path:dir+'/'+lang+width+'-'+name+'.png'});
    };
    const check = async selector => {
      const r = await page.locator(selector).boundingBox();
      assert.ok(r && r.x >= -1 && r.y >= -1 && r.x+r.width <= width+1 && r.y+r.height <= height+1,selector+' '+JSON.stringify(r));
    };
    const click = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    await page.goto(url);
    if (phone) await page.locator('.gate button').click();
    await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    const yard = async (fixtures, centre) => page.evaluate(async ({fixtures,centre}) => {
      const {newGame}=await import('/src/core/game.ts');
      const {build}=await import('/src/core/yard.ts');
      const {DayScene}=await import('/src/scenes/day.ts');
      const a=window.__app, base=newGame(11);
      a.state={...base,inventory:Object.fromEntries(Object.keys(base.inventory).map(k=>[k,50]))};
      for (const [id,x,y] of fixtures) {
        const result=build(a.state,id,x,y);
        if (!result.ok) throw new Error(JSON.stringify(result.error));
        a.state=result.value;
      }
      a.swap(new DayScene(a));
      if (centre) Object.assign(a.scene,{cx:centre[0]+.5,cy:centre[1]+.5,zoom:1.28});
    },{fixtures,centre});
    const stock=()=>page.evaluate(()=>{const s=window.__app.state;return [s.inventory,s.hoursLeft,s.yard];});
    const text=()=>page.locator('.info-card').innerText();
    if (!phone) {
      // Compare the actual decoded artwork at one scale, without the camera
      // cut. A different body or pivot at ignition should fail visibly here.
      const seams = await page.evaluate(async () => {
        const {carDepartureShot,departingCar,drawDepartingCar}=await import('/src/render/car-departure.ts');
        const {sprite}=await import('/src/engine/assets.ts');
        const {WAGON}=await import('/src/render/registration.ts');
        const surface=document.createElement('canvas');
        surface.width=600; surface.height=444;
        const c=surface.getContext('2d',{willReadFrequently:true});
        const root={x:255,y:18+363*WAGON.foot[1]};
        const paint=draw=>{
          c.clearRect(0,0,600,444);
          draw();
          return c.getImageData(0,0,600,444).data;
        };
        const parked=paint(()=>c.drawImage(sprite(WAGON.front).img,15,18,480,363));
        function overlap(a,b,limit=600) {
          let both=0, either=0;
          for(let i=3;i<a.length;i+=4) {
            if((i>>2)%600>=limit)continue;
            const u=a[i]>127,v=b[i]>127;
            if(u&&v)both++;
            if(u||v)either++;
          }
          return both/either;
        }
        return [false,true].map(oneArm=>{
          const s=carDepartureShot(oneArm);
          const pose=(t,way)=>paint(()=>drawDepartingCar(c,departingCar(s,t,0,way),root,363));
          // Exclude the figure standing on the right at the end of the walk.
          return {oneArm,arrival:overlap(parked,pose(0,'up'),300),turn:overlap(parked,pose(0,'left'),300),
            ignition:overlap(pose(s.ignitionAt-.001),pose(s.ignitionAt))};
        });
      });
      console.log('Parked, boarding and ignition overlap',seams);
      for (const {arrival,turn,ignition} of seams) assert.ok(Math.min(arrival,turn,ignition)>.98);
      // Hugo can pull out nose first past the log. Only closing that exit
      // with the next placement should make him ask how he will get out.
      await yard([],[15,11]);
      await page.keyboard.press('Digit4');
      await page.mouse.click(780,382);
      assert.match(await text(),/Marche avant/i);
      assert.doesNotMatch(await page.locator('#subtitle').innerText(),/comment je vais sortir/i);
      await yard([['log',15,11]],[17,15]);
      await page.locator('.take-car').hover();
      assert.match(await text(),/Marche avant/i);
      assert.equal(await page.locator('.driveway-count').count(),0);
      const before=await stock();
      await page.mouse.move(660,337);
      await page.keyboard.press('Digit2');
      await page.mouse.move(780,382);
      assert.match(await text(),/Casse prévue · Rondin/);
      assert.deepEqual(await stock(),before);
      await shot('front');
      await page.mouse.click(780,382);
      assert.match(await text(),/Casse prévue · Rondin/);
      assert.equal(await page.locator('.driveway-count').innerText(),'1');
      assert.match(await page.locator('#subtitle.on').innerText(),/comment je vais sortir/i);
      await page.keyboard.press('Backspace');
      assert.equal(await page.locator('.driveway-count').count(),0);
      await yard([['spikes',17,15],['horn',18,12],['spikes',17,13],['spikes',18,13]],[19,13]);
      await page.keyboard.press('Digit2');
      await page.mouse.move(780,382);
      assert.match(await text(),/Klaxon coincé/);
      await yard([['spikes',17,15],['log',15,11]],[15,11]);
      await page.evaluate(async()=>{
        const a=window.__app, {DayScene}=await import('/src/scenes/day.ts');
        const devices=a.state.yard.devices.map(d=>d.x===15 && d.y===11 ? {...d,hp:0,broken:true}:d);
        a.state={...a.state,yard:{...a.state.yard,devices}};
        a.swap(new DayScene(a));
        Object.assign(a.scene,{cx:15.5,cy:11.5,zoom:1.28});
      });
      await page.mouse.move(780,380);
      assert.match(await text(),/Casse prévue · Rondin/);
      assert.equal(await page.locator('.driveway-count').count(),0);
      await page.mouse.click(780,380);
      assert.equal(await page.locator('.driveway-count').innerText(),'1');
    }

    await yard([['log',15,11],['spikes',17,15],['horn',18,12]]);
    const before = await stock();
    assert.equal(await page.locator('.driveway-count').innerText(),'2');
    if (!phone) {
      await page.locator('.take-car').hover();
      assert.match(await text(),/Rondin.*Klaxon/);
      await shot('hover');
    }
    await click('.take-car');
    await page.waitForSelector('.check-driveway');
    await check('.check-driveway');
    await click('[data-pin=garage]');
    await check('.map-actions .btn-primary');
    await check('.check-driveway');
    if (height > width) {
      const plan=await page.locator('.map-plan').boundingBox();
      const details=await page.locator('.map-details').boundingBox();
      assert.ok(plan.y+plan.height<=details.y+details.height+1,'return time visible before the loot list');
    }
    await shot('map');
    await click('.check-driveway');
    await page.waitForSelector('.take-car');
    await page.waitForFunction(()=>!window.__app.pendingScene);
    assert.deepEqual(await stock(),before);
    assert.match(await text(),/Rondin.*Klaxon|log.*horn/i);
    await check('.info-card');
    await page.waitForTimeout(380);
    await shot('inspect');
    if (!phone) {
      await page.keyboard.press('r');
      await shot('flipped');
      await page.keyboard.press('Home');
      assert.equal(await page.evaluate(()=>window.__app.scene.inspectDriveway),false);
    }
    await click('.take-car');
    await click('[data-pin=garage]');
    await click('.map-actions .btn-primary');
    await page.waitForFunction(()=>window.__app.scene.drive?.plan && !window.__app.pendingScene);
    const [, , result]=await stock();
    assert.equal(result.devices.find(d=>d.type==='log' && d.x===15).broken,true);
    assert.equal(result.devices.find(d=>d.type==='spikes' && d.x===17).broken,false);
    assert.equal(result.devices.find(d=>d.type==='horn').y,13);

    const arrive = async leg => {
      await page.waitForSelector('.travel-summary.on-road',{state:'attached'});
      await page.waitForFunction(()=>!window.__app.pendingScene);
      // Advance the actual scene to a stable frame on the road and halfway through braking.
      await page.evaluate(()=>{
        const s=window.__app.scene;
        if (s.roadStart) s.time=s.roadStart-.01;
        for (let i=0;i<30;i++) s.update(1/30);
        s.update=()=>{};
      });
      if (leg==='out') {
        await check('.driveway-report');
        await check('.travel-summary h1');
        if (height > width) {
          const report=await page.locator('.driveway-report').boundingBox();
          const skip=await page.locator('.travel-skip').boundingBox();
          const road=await page.locator('#game').boundingBox();
          assert.ok(report.y>=skip.y+skip.height-1 && report.y+report.height<=road.y+1,'driveway report fits between the skip button and the road');
        }
      }
      await page.waitForTimeout(380);
      await shot(leg);
      const painted=await page.evaluate(()=>{
        const s=window.__app.scene;
        delete s.update;
        s.drive.elapsed=s.drive.plan.seconds-.01;
        s.update(.02);
        s.update(s.arrivalSeconds/2);
        s.update=()=>{};
        const canvas=document.createElement('canvas');
        canvas.width=1280; canvas.height=720;
        return s.recapAt!==null && s.drive.render(canvas.getContext('2d'),s.time-s.recapAt);
      });
      assert.equal(painted,true,'the painted wagon must remain during the receipt');
      await page.waitForSelector('.travel-summary:not(.on-road) h1');
      await check('.travel-summary h1');
      await check(leg==='home' ? '.travel-load .muted' : '.travel-summary .driveway-report');
      await page.waitForTimeout(220);
      await shot(leg+'-arrived');
    };
    await arrive('out');
    await page.evaluate(async moped=>{
      const a=window.__app;
      const {goHomeStretch}=await import('/src/scenes/flow.ts');
      a.state={...a.state,where:'road',outing:{...a.state.outing,trunk:{wood:4,scrap:3,wire:2,springs:1,battery:1},shells:2}};
      if (moped) a.state={...a.state,flags:{...a.state.flags,'epic.loaded':1},outing:{
        ...a.state.outing,parted:{...a.state.outing.parted,scrap:1},
      }};
      goHomeStretch(a);
    },phone);
    await arrive('home');
    if (phone) {
      await check('.moped-delivery');
      assert.equal(await page.locator('.travel-summary .lost').count(),2);
      if (width > height) {
        const road=await page.locator('#game').boundingBox();
        const header=await page.locator('.travel-summary header').boundingBox();
        const receipt=await page.locator('.travel-load').boundingBox();
        assert.ok(header.y+header.height < road.y+road.height*.32,'keep the heading above the wagon');
        assert.ok(receipt.y>road.y+road.height*.61,'keep receipts below the tyres');
      }
    }
    await click('.travel-skip');
    await page.waitForSelector('.take-car');
    assert.deepEqual((await stock())[2].devices,result.devices);
    // A clear repeat trip joins the actual manoeuvre in progress. A driver
    // who chose reduced motion still goes straight to the road.
    for (const visits of [1,2]) {
      const start = await page.evaluate(async visits=>{
        const {newGame}=await import('/src/core/game.ts');
        const {MapScene}=await import('/src/scenes/map.ts');
        const a=window.__app, base=newGame(11);
        base.locations.garage.visits=visits;
        a.state=base;
        a.swap(new MapScene(a));
        a.scene.drive('garage');
        a.tick(.23);
        const s=a.scene;
        s.update=()=>{};
        return {route:s.shot?.route, road:s.roadStart, hidden:s.summary.hidden, walking:!!s.approach,
          cruising:s.drive.elapsed>0, started:s.engineStarted};
      },visits);
      const reduced=width===390;
      assert.equal(start.walking,false);
      assert.equal(start.started,true);
      assert.equal(start.hidden,!reduced);
      assert.equal(start.cruising,reduced);
      assert.equal(start.route,reduced?undefined:visits===1?'forward':'reverse');
      assert.ok(reduced ? start.road===0 : start.road>1 && start.road<3);
      await page.waitForFunction(()=>window.__app.fade===0);
      await shot('repeat-'+visits);
      if (visits===1) {
        await page.evaluate(()=>{
          const s=window.__app.scene;
          delete s.update;
          for(let t=0;t<s.roadStart+.5;t+=.05) s.update(.05);
          s.update=()=>{};
        });
        await check('.travel-summary h1');
      }
      await click('.travel-skip');
      await page.waitForSelector('.travel-hud',{state:'detached'});
      await page.waitForFunction(()=>!window.__app.pendingScene);
    }
    assert.deepEqual(errors,[]);
    console.log(lang,width,'driveway preview, map, departure, damage, both arrival frames and unloading OK');
    await page.close();
  }
} finally { await browser.close(); }
