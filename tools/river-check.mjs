// node tools/river-check.mjs <Vite dev URL> [capture directory]
import {launch} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
try {
  for (const [lang, phone] of [['fr',false],['en',true]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,
      reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(11000);
    page.on('pageerror', e=>errors.push(e.message));
    page.on('console',m=>{ if(m.type()==='error')errors.push(m.text()); });
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:lang==='en'?'off':'on',volume:'0.01',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url,{timeout:60000});
    if (phone) await page.locator('.gate button').tap();
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const tap = node => phone ? node.tap() : node.click();
    const shot = name => dir && page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+name+'.png'});
    const resize = async ([width,height]) => {
      await page.setViewportSize({width,height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const sizes = phone ? [[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[1024,768]] :
      [[1280,720],[960,540],[1162,646],[1440,900]];
    await page.evaluate(async () => {
      const {newCampaign}=await import('/src/core/game.ts');
      const {EscapeScene}=await import('/src/scenes/escape.ts');
      const {route}=await import('/src/core/escape.ts');
      const app=window.__app;
      window.atStop = (log=[],hoursLeft=11,flags={},overrides={})=>{
        app.state={...newCampaign(5),phase:'escape',day:7,hoursLeft,flags,escape:log,...overrides};
        app.swap(new EscapeScene(app));
        return route(hoursLeft,log,app.state);
      };
    });
    const load = (log,hours,flags,changes)=>page.evaluate(args=>window.atStop(...args),[log,hours,flags,changes]);
    const btn=move=>page.locator('[data-move='+move+']');
    const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    const back=()=>tap(page.locator('.escape-back:not(.escape-replay)'));
    const ready=()=>page.waitForFunction(()=>!window.__app.pendingScene && window.__app.fade===0);
    const start=['goodbye','load','leonie'];
    const road=[...start,'cutters','tracks'];
    const rescue=[...road,'rescue','receipt','fill','vouch','rail'];
    const leave=[...road,'leave','fill','pass','rail'];
    const blocked=[...start,'can','tracks','leave','rush','pass','rail'];
    const dry=[...road,'rescue','brace','receipt'];
    const empty=[...dry,'rush','ledger','vouch','rail'];
    const cases=[
      ['ferry',rescue,11,'cross'],['skiff',rescue,9,'guide'],['chain',leave,9,'cut'],
      ['chain',blocked,9,null],['tracks',[...rescue,'cross'],11,null],
      ['ferry',empty,11,null],['skiff',empty,9,null],
    ];
    const paper=page.locator('.escape-register');
    const barrier=rescue.slice(0,-2);
    for(const id of ['leonie','marcel']){
      const entry=barrier.map(m=>m==='leonie'?id:m);
      await load(entry);
      await tap(btn('ledger'));
      assert.equal(await paper.getAttribute('data-status'),id==='leonie'?'cleared':'isolated');
      assert.match(await paper.textContent(),id==='leonie'?/Léonie/:/Marcel/);
      assert.match(await btn('drop').textContent(),id==='leonie'?/Léonie/:/Marcel/);
      for(const size of sizes){
        await resize(size);
        await shot('register-'+id);
        assert.ok(await paper.evaluate(n=>{
          const r=n.getBoundingClientRect(), p=document.querySelector('.escape-page').getBoundingClientRect();
          return r.top>=0 && r.left>=0 && (r.right<p.x || r.bottom<p.y);
        }),id+' '+size.join('x'));
      }
      await back();
      assert.equal(await paper.count(),0);
      assert.deepEqual((await save()).escape,entry);
    }
    await load([...road,'leave','fill']);
    assert.equal(await btn('ledger').count(),0);
    const bank=()=>page.locator('.escape').getAttribute('data-bank');
    for(const [scene,log,hours,move] of cases){
      const stranded=log===empty;
      const r=await load(log,hours,{},stranded ? {orchard:'maimed',escapeGear:{pressure:3,dial:21}}:{});
      assert.ok(r,log.join(','));
      assert.equal(await bank(),scene);
      assert.equal(await page.locator('.escape-station-back').count(),Number(stranded));
      assert.equal(await page.locator('[data-move=cross],[data-move=cut],[data-move=guide]').count(),Number(!!move));
      if(move)assert.ok(await btn(move).isVisible());
      if(stranded)assert.equal(await page.locator('.escape-time').count(),0);
      if(scene==='ferry' && !stranded)await page.waitForTimeout(330);
      // Beside the log the painting stops short of the stage. It is in the dark by then, on the stage itself: the page
      // thins out first on the way to the black.
      if(!phone && scene!=='skiff')assert.ok(await page.evaluate(async()=>{
        await new Promise(requestAnimationFrame);
        const canvas=document.querySelector('#game'), k=canvas.width/1280, ink=canvas.getContext('2d');
        const edge=1280*(1-91/836);
        const light=x=>{
          const d=ink.getImageData(Math.round(x*k),0,Math.round(4*k),canvas.height).data;
          return d.reduce((n,v,i)=>i%4===3?n:n+v,0)/d.length*4/3;
        };
        return Math.abs(light(edge-10)-light(edge+6))<3;
      }),scene+' ends on a bare edge');
      for(const size of sizes){
        await resize(size);
        await page.locator('.escape-page').evaluate(p=>p.scrollTop=0);
        const bad=await page.locator('.escape-page').evaluate(p=>{
          const rect=p.getBoundingClientRect();
          return p.scrollWidth>p.clientWidth+1 || rect.top< -1 || rect.bottom>innerHeight+1 ||
            [...p.querySelectorAll('button')].filter(n=>n.getClientRects().length).some(n=>{
              const r=n.getBoundingClientRect();
              return r.width<43.9 || r.height<43.9 || n.scrollWidth>n.clientWidth+1;
            });
        });
        assert.ok(!bad,[lang,scene,log,size].join(' '));
        if(scene==='tracks'){
          const prints=page.locator('.escape-tracks');
          const snap=await save();
          await tap(prints);
          assert.equal(await prints.getAttribute('aria-expanded'),'true');
          assert.ok(await page.locator('.escape-evidence').isVisible());
          if([320,390,480,1280].includes(size[0])) await shot('tyres');
          await tap(prints);
          assert.deepEqual(await save(),snap);
        }
        if([320,390,480,844,1280].includes(size[0]))await shot(scene+(stranded?'-dry':log===blocked?'-locked':''));
      }
      if(stranded){
        await tap(page.locator('.escape-station-back'));
        await btn('fill').waitFor();
        const restored=await save();
        assert.deepEqual(restored.escape,dry);
        assert.equal(restored.hoursLeft,hours);
        assert.deepEqual(restored.escapeGear,{pressure:3});
        assert.match(await page.locator('.escape-pump output b').textContent(),/^3 /);
        assert.ok(await page.locator('.fuel-receipt').isVisible());
        await back();
        assert.deepEqual((await save()).escape,dry.slice(0,-1));
      }
    }
    await resize(phone ? [390,844]:[1280,720]);
    for(const [scene,log,hours,move] of cases.slice(0,3)){
      await load(log,hours);
      await tap(btn(move));
      await page.locator('[data-passage='+move+']').waitFor();
      await ready();
      const committed=await save();
      assert.deepEqual(committed.escape,[...log,move]);
      if(!phone){
        // Freeze only this insert so that screenshots can be inspected at the
        // shackle, the two axles and the instant the wagon brakes.
        await page.evaluate(()=>{
          const trip=window.__app.scene;
          window.framePassage=trip.update.bind(trip);
          trip.update=()=>{};
        });
        for(const t of move==='cut'?[.54,.87,1.52,2.4,3.8]:[.6,1.3,1.9,2.9]){
          await page.evaluate(t=>{
            const trip=window.__app.scene;
            window.framePassage(t-trip.elapsed);
          },t);
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          await shot(move+'-'+String(t).replace('.','_'));
        }
        if(move==='guide')await page.keyboard.press('Space');
        else if(move==='cross')await page.evaluate(()=>window.framePassage(1));
        else await tap(page.locator('.travel-skip'));
      }else{
        await shot(move+'-still');
        await tap(page.locator('.travel-skip'));
      }
      await btn('silence').waitFor();
      await ready();
      assert.equal(await bank(),'tracks');
      assert.deepEqual(await save(),committed);
      // On the painting this time, on the track itself.
      const track=await page.locator('.escape-hand[data-thing=tracks]').boundingBox();
      await (phone ? page.touchscreen : page.mouse)[phone ? 'tap' : 'click'](track.x+track.width*.17,track.y+track.height*.8);
      const clue=await page.locator('.escape-evidence').innerText();
      assert.match(clue,move==='cross'?/camion|lorry/:/gué|ford/);
      assert.deepEqual(await save(),committed);
      await back();
      assert.equal(await bank(),scene);
      assert.deepEqual((await save()).escape,log);
      console.log(lang,move,'commit, film, arrival, rewind OK');
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
