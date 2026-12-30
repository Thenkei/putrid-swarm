// Run against a clean Vite dev server. Freeze only the simulation clock between inputs.
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
try {
  for (const [width,height,lang] of [[1280,720,'fr'],[1920,1080,'en']]) {
    const page = await browser.newPage({viewport:{width,height},reducedMotion:lang==='en'?'reduce':'no-preference'});
    page.setDefaultTimeout(7500);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url,{timeout:60000});
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const press = selector=>page.locator(selector).click();
    const shot = async label=>{ if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'}); };
    const resize = async ([width,height])=>{
      await page.setViewportSize({width,height});
      // The away strip comes over the trap keys: they are hidden once it is there.
      await page.waitForTimeout(300);
    };
    const step = frames=>page.evaluate(n=>window.advanceNight(n),frames);
    await page.evaluate(async ()=>{
      const {newCampaign,startNight}=await import('/src/core/game.ts');
      const {NightScene}=await import('/src/scenes/night.ts');
      const {withHandCoached}=await import('/src/core/orchard.ts');
      const {takeCrossbow,boltsLeft}=await import('/src/core/crossbow.ts');
      const {withBeatSeen}=await import('/src/core/beats.ts');
      const {LOCATIONS}=await import('/src/core/data/locations.ts');
      const {sillOf}=await import('/src/core/crossbow-night.ts');
      const {DEVICES}=await import('/src/core/data/devices.ts');
      const {ENTRIES}=await import('/src/core/map.ts');
      const a=window.__app;
      window.armedNight=(sector='portail',mode='crowd',maimed=false)=>{
        let state=newCampaign(11);
        state.locations.garage.searched=[LOCATIONS.garage.spots.findIndex(spot=>spot.key==='crossbow')];
        state=withBeatSeen(takeCrossbow(withHandCoached({...state,day:3,orchard:maimed?'maimed':'spared'})),'crossbow');
        if(mode==='full'){
          const extra=['barrier','floodlight','horn','log','floodlight','net'];
          state.yard.devices.push(...extra.map((type,i)=>({type,x:8+i,y:17,id:50+i,hp:DEVICES[type].maxHp,broken:false,facing:0})));
        }
        a.state=startNight(state).value;
        a.swap(new NightScene(a));
        const scene=a.scene,sim=scene.sim;
        if (sector!==sim.camera) scene.switchCam(sector);
        const update=scene.update.bind(scene);
        scene.update=()=>{};
        const put=(type,side,x,y)=>Object.assign(sim.spawn(type,side,false),{x,y,stunnedFor:1000,crawlDepth:0});
        window.danger=()=>{
          const e=ENTRIES.arriere;
          sim.barricades.arriere.hp=1;
          put('runner','arriere',e.x+.5,e.y+.5);
        };
        const positions={portail:[[9,17],[12,17]],grange:[[17,10],[17,12]],arriere:[[10,4],[12,4]],verger:[[4,9],[4,12]]};
        if(mode!=='empty'){
          const [first,second]=positions[sector];
          put('shambler',sector,first[0]+.5,first[1]+.5);
          put('runner',sector,second[0]+.5,second[1]+.5);
        }
        window.arrive=()=>{
          const p=sillOf(sector);
          put('shambler',sector,p.x,p.y).stunnedFor=0;
        };
        window.loseTargets=all=>{
          for(const e of sim.enemies) if(all||e.id===scene.crossbow.trip?.target) e.alive=false;
        };
        if(mode==='blocked') window.arrive();
        if(mode==='breached') sim.barricades[sector].hp=0;
        window.advanceNight=frames=>{
          for(let i=0;i<frames;i++) update(1/30);
          scene.syncHud();
          return {cam:scene.cam,time:sim.time,bolts:boltsLeft(a.state),out:scene.crossbow.out,
            pick:scene.crossbow.picking,bodies:scene.crossbow.bodies,phase:scene.crossbow.trip?.phase,outcome:scene.crossbow.trip?.outcome,paused:scene.paused};
        };
        window.advanceNight(3);
      };
    });
    const set = async (...args)=>{
      await page.evaluate(args=>window.armedNight(...args),args);
      await page.waitForTimeout(270);
    };
    const views = async label=>{
      const screens=[[1024,768],[1280,720],[1920,1080]];
      for (const size of screens) {
        await resize(size);
        const issues = await page.evaluate(label=>{
          const visible = sel=>[...document.querySelectorAll(sel)].filter(n=>n.checkVisibility({visibilityProperty:true}));
          const issues=[];
          const controls=visible('.crossbow-actions button, .crossbow-band, .crossbow-away, .epic-crossbow');
          const others=visible('.night-top, .trap-bar, .mini, .cam-label, .cam-clock');
          const feed=document.querySelector('.cam-frame').getBoundingClientRect();
          controls.forEach((node,i)=>{
            const r=node.getBoundingClientRect();
            const name=node.textContent;
            if(node.closest('.crossbow-actions') && r.top<feed.bottom-1) issues.push('covers feed '+name);
            if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5
              ||node.scrollWidth>node.clientWidth+1) issues.push('cut '+name);
            if(node.tagName==='BUTTON' && (r.width < 43.9 || r.height < 43.9)) issues.push('small '+name);
            for(const other of [...controls.slice(0,i),...others]){
              const q=other.getBoundingClientRect();
              if(Math.min(q.right,r.right)>Math.max(q.left,r.left)+1
                && Math.min(q.bottom,r.bottom)>Math.max(q.top,r.top)+1) issues.push('overlap '+name+' / '+other.className);
            }
          });
          if(label==='pick'){
            const alert=document.querySelector('.night-alert').getBoundingClientRect();
            const tray=document.querySelector('.trap-bar').getBoundingClientRect();
            if(alert.right>tray.right+1 || alert.bottom>tray.bottom+1) issues.push('cut alert');
          }
          return issues;
        },label);
        await shot(label);
        assert.deepEqual(issues,[],lang+' '+size.join('x')+' '+label+' '+issues.join(', '));
      }
      await resize([width,height]);
    };

    const go='.epic-crossbow',confirm='.crossbow-actions .btn-primary',cancel='.crossbow-actions button:last-child';
    const barn='.mini[aria-keyshortcuts="2"]';
    const stage=()=>page.locator(go).getAttribute('data-stage');
    const line=()=>page.locator('.crossbow-band').textContent();
    const clock=s=>lang==='fr'?s.replace('.',',')+' s':s+'s';

    // Both the arrow buttons and keyboard arrows change the selection.
    await set();
    if(lang==='en') await press(go);
    else {
      await page.keyboard.down('c');
      await page.keyboard.down('c');
      await page.keyboard.up('c');
    }
    const first=await step(1);
    assert.equal(first.pick?.order.length,2);
    assert.ok((await line()).includes(clock('5.6')));
    if(lang==='en') await press('.crossbow-actions button:nth-child(2)');
    else await page.keyboard.press('ArrowRight');
    const second=await step(1);
    assert.notEqual(first.pick.selected,second.pick.selected);
    const body=first.bodies.find(b=>b.id===first.pick.selected);
    const rect=await page.locator('#game').boundingBox();
    const x=rect.x+body.x*rect.width/1280,y=rect.y+(body.y-body.h*.55)*rect.height/720;
    if(lang==='en') await press(cancel);
    else await page.keyboard.press('Escape');
    assert.equal((await step(1)).paused,false);
    assert.equal((await step(1)).pick,null);
    assert.equal(await stage(),'armed');
    await press(go);
    await page.evaluate(()=>window.danger());
    await step(1);
    assert.ok(await page.locator('.crossbow-warning').textContent());
    assert.equal(await page.locator('.alert-shortcut').isVisible(),false);
    assert.equal(await page.locator('.night-alert').getAttribute('aria-keyshortcuts'),null);
    assert.equal(await page.locator('.crossbow-shortcut').isVisible(),true);
    await views('pick');
    if(lang==='en') await press(confirm);
    else await page.keyboard.press('Space');
    assert.equal((await step(2)).phase,'going');
    assert.ok(await page.locator('.trap-bar').evaluate(n=>n.inert));
    await views('away');
    await page.keyboard.press('2');
    assert.equal((await step(10)).cam,'portail');
    assert.equal((await step(90)).outcome,'shot');
    const back=await step(80);
    assert.equal(back.out,false);
    assert.equal(back.bolts,2);
    assert.equal(await page.locator('.night-alert').getAttribute('aria-keyshortcuts'),'Space');
    assert.equal(await page.locator('.crossbow-bolt-mark.spent').count(),1);
    assert.equal(await page.locator('.trap-bar').evaluate(n=>n.inert),false);
    await press(barn);
    assert.equal((await step(3)).cam,'grange');

    // Changing camera or retrying as the sill clears must retire the previous refusal.
    await set('portail','blocked');
    await press(go);
    assert.equal(await stage(),'refused');
    await views('blocked');
    await press(barn);
    assert.equal((await step(3)).cam,'grange');
    assert.equal(await stage(),'armed');
    await set('portail','empty');
    await press(go);
    assert.match(await line(),/Personne|Nobody/);
    await page.evaluate(()=>{window.__app.scene.sim.cameraLost='portail'});
    await press(go);
    assert.match(await line(),/image|picture/);
    assert.equal((await step(1)).bolts,3);
    await set('portail','breached');
    await press(go);
    assert.equal(await stage(),'refused');
    assert.equal((await step(1)).out,false);
    await page.evaluate(()=>{window.__app.scene.sim.barricades.portail.hp=100});
    await press(go);
    assert.equal(await stage(),'picking');
    await page.evaluate(()=>window.arrive());
    await press(confirm);
    assert.equal(await stage(),'refused');
    assert.equal((await step(1)).out,false);
    console.log(lang,width,'target choice, cancel, alert, shot, return and refusals passed');

    // The full trip to the window takes longer. A missing target redirects a single bolt.
    await set('grange');
    await press(go);
    const selection=await step(1);
    assert.ok((await line()).includes(clock('8.1')),JSON.stringify(selection));
    await press(confirm);
    await page.evaluate(()=>window.loseTargets(false));
    assert.equal((await step(135)).outcome,'shot');
    const windowBack=await step(130);
    assert.equal(windowBack.bolts,2);
    assert.equal(windowBack.out,false);

    // Choosing a target doesn't discard anything. Leaving the desk does.
    await set('portail','crowd',true);
    await page.keyboard.press('Digit1');
    await page.keyboard.press('KeyQ');
    await page.keyboard.press('Digit2');
    await press(go);
    assert.match(await line(),/ordres en attente|queued orders/i);
    await shot('queued');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.hand-queue b').count(),2);
    await press(go);
    await press(confirm);
    assert.equal((await step(1)).out,true);
    assert.equal(await page.locator('.hand-queue b').count(),0);
    const outside=await step(70);
    assert.equal(outside.cam,'portail');
    assert.equal(outside.out,true);
    assert.equal(await page.evaluate(()=>window.__app.scene.sim.report().triggers),0);

    await set('portail','full',true);
    await press(go);
    assert.ok((await line()).includes(clock('5.9')));
    assert.equal(await page.locator('.trap').count(),6);
    await views('full');
    await page.locator('.trap').last().scrollIntoViewIfNeeded();
    assert.ok(await page.locator('.trap').last().evaluate(n=>{
      const r=n.getBoundingClientRect();
      return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    await press(confirm);
    await page.evaluate(()=>window.loseTargets(true));
    assert.equal((await step(90)).outcome,'gone');
    assert.equal((await step(100)).bolts,3);

    await set();
    await press(go);
    if(lang==='en') await press(confirm);
    else await page.mouse.click(x,y);
    assert.equal((await step(60)).phase,'going');
    await page.evaluate(()=>window.arrive());
    assert.equal((await step(22)).outcome,'pushed');
    assert.equal((await step(90)).bolts,3);
    await set();
    await page.keyboard.press('c');
    await page.locator(barn).focus();
    await page.keyboard.press('Enter');
    const changed=await step(3);
    assert.equal(changed.cam,'grange');
    assert.equal(changed.pick,null);
    assert.equal(changed.out,false);
    await set();
    await page.locator(go).focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    assert.ok((await step(1)).pick);
    await page.keyboard.press('Enter');
    assert.equal((await step(1)).phase,'going');
    await page.keyboard.press('Escape');
    const pause=await step(1);
    assert.ok(pause.paused);
    assert.equal((await step(30)).time,pause.time);
    await page.keyboard.press('Escape');
    assert.equal((await step(190)).bolts,2);
    console.log(lang,width,'window, retarget, lost target, shove and input checks passed');
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
