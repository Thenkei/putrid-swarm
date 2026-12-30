// node tools/convoy-check.mjs <Vite dev URL> [capture directory]
import {launch} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
try {
  for (const [lang, phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,
      reducedMotion:'reduce'});
    page.setDefaultTimeout(11000);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:lang==='fr'?'off':'on',volume:'0.01',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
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
    const start=['goodbye','load'];
    const pair=[...start,'leonie','cutters'];
    const station=[...pair,'tracks','rescue'];
    const barrier=[...station,'receipt','fill'];
    const bridge=[...barrier,'ledger','vouch'];
    const stops = {
      call: [], seat:start, boot:[...start,'leonie'], fork:pair, inspect:[...pair,'inspect'], forest:[...pair,'tracks'],
      station, ticket:[...station,'receipt'], barrier, bridge, crossing:[...bridge,'rail'],
    };
    const btn = move=>page.locator('[data-move='+move+']');
    const thing = name=>page.locator('.escape-hand[data-thing='+name+']');
    // What is painted is pressed on itself: the middle of its box may be a gap in it.
    const press = async name => {
      const at=await thing(name).evaluate(node=>{
        const box=node.getBoundingClientRect();
        for(let i=0;i<144;i++){
          const x=box.left+(i*5%12+.5)*box.width/12, y=box.top+((i*5/12|0)*7%12+.5)*box.height/12;
          if(document.elementFromPoint(x,y)===node) return [x,y];
        }
      });
      assert.ok(at,name+' cannot be reached');
      await (phone ? page.touchscreen.tap(...at) : page.mouse.click(...at));
    };
    const panel = page.locator('.escape-page');
    const issues=[];
    const clock = () => panel.locator('header span').textContent();
    const flags={'road:mail':1,'epic.moonPact':1};
    for (const [name,log] of Object.entries(stops)) {
      await load(log,11,flags);
      for (const size of sizes){
        await resize(size);
        await panel.evaluate(p=>p.scrollTop=0);
        const bad=await panel.evaluate(p=>{
          const rect=p.getBoundingClientRect();
          const failures=[];
          if(rect.x< -1 || rect.top< -1 || rect.bottom>innerHeight+1 || rect.right>innerWidth+1 ||
             p.scrollWidth>p.clientWidth+1 || (innerWidth>innerHeight && rect.width>innerWidth*.54))
            failures.push(['panel',rect.toJSON(),p.scrollWidth,p.clientWidth]);
          for(const node of document.querySelectorAll('.escape-page button,.escape-cb input,.escape-rubbing')){
            if(!node.getClientRects().length) continue;
            const r=node.getBoundingClientRect();
            const which=node.className || node.innerText;
            if(r.left< -1 || r.right>innerWidth+1 || r.height<43.9 || r.width<43.9 || node.scrollWidth>node.clientWidth+1)
              failures.push([which,r.toJSON(),node.scrollWidth,node.clientWidth]);
            if(!p.contains(node) && (r.top< -1 || r.bottom>innerHeight+1 || (r.right>rect.left+1 && r.bottom>rect.top+1)))
              failures.push(['clue',which,r.toJSON()]);
          }
          // The things themselves: whole beside the sheet, wide enough for a finger with what is given around them.
          const hands=[...document.querySelectorAll('.escape-hand')];
          for(const node of hands){
            const r=node.getBoundingClientRect(), key=node.dataset.thing;
            const around=parseFloat(getComputedStyle(node).strokeWidth)*r.width/node.getBBox().width;
            if(r.left<0 || r.top<0 || r.right>innerWidth || (key!=='tracks' && r.bottom>innerHeight) || (r.right>rect.left && r.bottom>rect.top))
              failures.push(['thing',key,r.toJSON()]);
            if(matchMedia('(pointer:coarse)').matches && Math.min(r.width,r.height)+around<43.9) failures.push(['thing too small',key,r.width+around,r.height+around]);
          }
          const box=key=>hands.find(n=>n.dataset.thing===key)?.getBoundingClientRect();
          const pump=box('pump'), ticket=box('receipt');
          if(pump && ticket && ticket.right+2>pump.left) failures.push(['ticket covers pump',ticket.right,pump.left]);
          // Nothing is written on a painting, but on the papers laid there.
          for(const node of p.parentElement.children)
            if(!node.matches('.escape-page,figure') && node.textContent.trim()) failures.push(['written on the picture',node.textContent]);
          return failures;
        });
        if(bad.length) issues.push({name,size,bad});
        if([390,480,1280].includes(size[0]) || ['fork','inspect','station','bridge'].includes(name)) await shot(name);
      }
    }
    console.log(lang,'layouts',issues.length,JSON.stringify(issues.slice(0,5)));
    if(issues.length)errors.push(...issues);
    await resize(phone ? [480,320] : [1280,720]);
    await load([],11,{});
    const cb=page.locator('.escape-voice');
    assert.equal(await cb.count(),2);
    const snapshot=()=>page.evaluate(()=>JSON.stringify([window.__app.state,localStorage.getItem('putrid-swarm.save.v1')]));
    const original=await snapshot();
    if(phone) {
      assert.ok(await cb.first().isDisabled());
      await tap(page.locator('.escape-jump'));
      assert.ok(await btn('goodbye').evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight+1));
    } else {
      await tap(cb.first());
      await page.waitForSelector('.escape-voice[style*="--playing"]');
      await tap(cb.last());
      await page.waitForSelector('.escape-voice:nth-last-child(1)[style*="--playing"]');
      assert.equal(await cb.first().getAttribute('aria-pressed'),'false');
      await tap(cb.last());
      assert.equal(await cb.last().getAttribute('aria-pressed'),'false');
    }
    assert.equal(await snapshot(),original);
    await tap(btn('goodbye'));
    await tap(btn('load'));
    assert.match(await btn('alone').innerText(),/10 min.*12 min/);
    await tap(btn('leonie'));
    assert.match(await panel.locator('.escape-cargo').textContent(),/Léonie/);
    assert.equal(await btn('cutters').locator('time').textContent(),'08:22');
    await tap(btn('cutters'));
    await tap(page.locator('.travel-skip'));
    await btn('inspect').waitFor();
    assert.match(await clock(),/08:22/);
    assert.equal(await btn('tracks').locator('time').count(),0);
    assert.equal(await btn('arrow').locator('time').count(),0);
    // What a thing is and what it costs stands on its line, lit with it.
    assert.match(await btn('inspect').innerText(),/\+3 min/);
    const lit=()=>page.locator('.place-shape').first().evaluate(n=>[...n.classList].slice(1).join());
    if(!phone){
      const sign=await thing('inspect').boundingBox();
      await page.mouse.move(sign.x+sign.width*.4,sign.y+sign.height*.14);
      assert.ok(await btn('inspect').evaluate(n=>n.classList.contains('is-pointed')),'the line answers to the thing');
      assert.equal(await lit(),'is-on');
      await page.mouse.move(5,5);
      assert.equal(await lit(),'');
      await page.keyboard.press('Tab');
      assert.ok(await btn('inspect').evaluate(n=>n===document.activeElement),'the first line is the first to be reached');
      assert.equal(await lit(),'is-on,is-focus');
    }
    const before=await snapshot();
    await press('inspect');
    assert.match(await clock(),/08:25/);
    assert.equal(await btn('tracks').locator('time').textContent(),'08:47');
    assert.equal(await btn('arrow').locator('time').textContent(),'09:15');
    assert.ok(await page.locator('.escape-rubbing').isVisible());
    await tap(page.locator('.escape-back'));
    assert.equal(await snapshot(),before);
    await load(['pack','marcel'],11,{});
    assert.equal(await btn('can').locator('time').textContent(),'08:12');
    assert.equal(await btn('can').locator('em').count(),0);
    const fast=[...start,'marcel','can','postal','siding','rush','vouch','rail'];
    await load(fast,9,flags);
    assert.match(await clock(),/11:00/);
    assert.ok(await btn('cross').isVisible());
    assert.match(await panel.locator('.escape-time').textContent(),/minute/);
    await load([...fast.slice(0,-2),'ledger','vouch','rail'],9,flags);
    assert.equal(await btn('cross').count(),0);
    assert.match(await clock(),/11:03/);
    console.log(lang,'tape, departure, inspection, rewind, legacy and 11:00 cutoff OK');
    const pump=thing('pump');
    const handle=page.locator('.escape-pump button').first();
    const pressure=()=>page.locator('.escape-pump output b').textContent();
    const gear=()=>page.evaluate(()=>window.__app.state.escapeGear);
    const back=()=>tap(page.locator('.escape-back:not(.escape-replay)'));
    const receipt=page.locator('.fuel-receipt');
    await load(station,11,flags,{orchard:'maimed'});
    assert.equal(await pump.count(),0);
    await tap(btn('brace'));
    await press('pump');
    assert.equal(await pressure(),'2 / 5 bar');
    await press('receipt');
    assert.equal(await pressure(),'2 / 5 bar');
    assert.match(await receipt.innerText(),/CB\s+21/);
    const taken=await snapshot();
    await tap(receipt);
    assert.match(await receipt.innerText(),/06:12/);
    await tap(receipt);
    assert.equal(await snapshot(),taken);
    await back();
    assert.equal(await receipt.count(),0);
    assert.equal(await pressure(),'2 / 5 bar');
    await back();
    assert.equal(await gear(),undefined);
    assert.equal(await pump.count(),0);
    await tap(btn('brace'));
    assert.equal(await pressure(),'0 / 5 bar');
    for(let i=0;i<4;i++)await (i%2 ? tap(handle) : press('pump'));
    assert.ok(await handle.isDisabled());
    assert.ok(await pump.evaluate(n=>getComputedStyle(n).pointerEvents==='none'),'the pump answers no more than its handle');
    assert.match(await pressure(),/^8 /);
    await shot('over');
    const bleed=page.locator('.escape-pump button:last-of-type');
    for(let i=0;i<3;i++)await tap(bleed);
    assert.equal(await pressure(),'5 / 5 bar');
    assert.ok(await bleed.isDisabled());
    assert.ok(await pump.evaluate(n=>getComputedStyle(n).pointerEvents==='none'));
    assert.ok(await btn('fill').isEnabled());
    await tap(btn('fill'));
    await tap(page.locator('.travel-skip'));
    await btn('vouch').waitFor();
    await back();
    assert.equal(await pressure(),'5 / 5 bar');
    await load([...start,'leonie','cutters','tracks','leave'],11,{}, {orchard:'maimed'});
    assert.match(await btn('brace').innerText(),/7 min/);
    await tap(btn('brace'));
    assert.ok(await pump.isVisible());

    const noTicket=[...pair,'tracks','leave','rush','pass'];
    await load(noTicket);
    assert.doesNotMatch(await page.locator('.escape-cb div').innerText(),/21|ticket|receipt/);
    const tuner=page.locator('.escape-cb input');
    const readout=page.locator('.escape-cb b');
    await tap(tuner);
    assert.equal(await tuner.inputValue(),'18');
    assert.equal((await gear()).dial,18);
    await tuner.press('Home');
    await tap(page.locator('.escape-cb button:first-of-type'));
    assert.equal(await tuner.inputValue(),'24');
    await tap(page.locator('.escape-cb button:last-of-type'));
    assert.equal(await tuner.inputValue(),'12');
    await tuner.press('End');
    for(let i=0;i<3;i++)await tuner.press('ArrowLeft');
    assert.match(await readout.innerText(),/21/);
    assert.match(await page.locator('.escape-cb div').textContent(),/train/);
    await shot('radio');
    await tap(btn('rail'));
    await back();
    assert.equal(await tuner.inputValue(),'21');
    await back();
    assert.equal(await gear(),undefined);
    await load([...start,'alone','tracks','leave']);
    assert.equal(await pump.count(),0);
    assert.ok(await btn('receipt').isVisible());
    for(const size of [[1280,720],[1162,646]]) {
      await resize(size);
      await load(bridge,11,flags,{escapeGear:{pressure:5,dial:21}});
      await shot('tuned');
      const spill=await panel.evaluate(p=>p.scrollHeight-p.clientHeight);
      assert.equal(spill,0,lang+' '+size.join('x')+' scrolled '+spill+'px with the receipt');
    }
    console.log(lang,'pressure, limits, receipt, strap, CB, rewind and full can OK');
    if(!phone){
      // Each stretch of the day is a road of its own, and the same one when it is driven again.
      const drive=(log,hours=11)=>page.evaluate(async ([log,hours,flags])=>{
        const [{RoadDrive},{countryArt,countryOf},{prepareRoad},{riverReady},{warmArt},{groundArt,travelArt}]=await Promise.all([
          import('/src/scenes/road-drive.ts'),import('/src/render/road-country.ts'),import('/src/render/country-road.ts'),
          import('/src/render/river.ts'),import('/src/engine/assets.ts'),import('/src/render/art-sets.ts')]);
        window.atStop(log,hours,flags);
        const state=window.__app.state, country=countryOf(state);
        await Promise.all([warmArt([...groundArt(),...countryArt(country),...travelArt()]),riverReady()]);
        prepareRoad(country);
        const canvas=Object.assign(document.createElement('canvas'),{width:320,height:180});
        const c=canvas.getContext('2d',{willReadFrequently:true});
        c.scale(.25,.25);
        const parked=new RoadDrive(state,false,undefined,document.createElement('div'),1.25,true);
        parked.render(c,'stop',parked.daylight(undefined,'stop'));
        return [...c.getImageData(0,0,320,180).data];
      },[log,hours,flags]);
      const day=[pair,[...pair,'tracks'],[...pair,'arrow'],[...pair,'postal'],station,[...start,'marcel','cutters','tracks','siding'],barrier,[...barrier,'vouch']];
      const roads=[];
      for(const log of day)roads.push(await drive(log));
      // In levels of 255, over the whole picture. A sprite is not sampled the same way to the pixel once it has been decoded.
      const apart=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
      const nearest=Math.min(...roads.flatMap((a,i)=>roads.slice(i+1).map(b=>apart(a,b))));
      const again=[];
      for(const i of [1,4,7])again.push(apart(await drive(day[i]),roads[i]));
      console.log(lang,day.length,'roads, the two most alike',nearest.toFixed(1),'apart, the same one again',Math.max(...again).toFixed(2));
      assert.ok(nearest>5,'two stretches of the day look the same');
      assert.ok(Math.max(...again)<.5,'the same stretch does not come back the same');
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
