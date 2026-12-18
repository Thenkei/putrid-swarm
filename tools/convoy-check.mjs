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
          for(const node of document.querySelectorAll('.escape-page button,.escape-cb input,.fuel-handle span,.escape-clue .escape-label,.escape-rubbing')){
            if(!node.getClientRects().length) continue;
            const r=node.getBoundingClientRect();
            const which=node.className || node.innerText;
            if(r.left< -1 || r.right>innerWidth+1 || r.height<43.9 || r.width<43.9 || node.scrollWidth>node.clientWidth+1)
              failures.push([which,r.toJSON(),node.scrollWidth,node.clientWidth]);
            if(!p.contains(node) && (r.top< -1 || r.bottom>innerHeight+1 || (r.right>rect.left+1 && r.bottom>rect.top+1)))
              failures.push(['clue',which,r.toJSON()]);
          }
          for(const node of document.querySelectorAll('.fuel-handle span,.escape-clue .escape-label')) {
            const r=node.getBoundingClientRect();
            const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            if(top?.closest('button')!==node.closest('button')) failures.push(['covered',node.innerText]);
          }
          const pump=document.querySelector('.fuel-handle span')?.getBoundingClientRect();
          const ticket=document.querySelector('[data-move=receipt] .escape-label')?.getBoundingClientRect();
          if(pump && ticket && ticket.right+2>pump.left) failures.push(['ticket covers pump',ticket.right,pump.left]);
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
    const before=await snapshot();
    await tap(btn('inspect'));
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
    const pump=page.locator('.fuel-handle');
    const pressure=()=>page.locator('.escape-pump output b').textContent();
    const gear=()=>page.evaluate(()=>window.__app.state.escapeGear);
    const back=()=>tap(page.locator('.escape-back:not(.escape-replay)'));
    const receipt=page.locator('.fuel-receipt');
    await load(station,11,flags,{orchard:'maimed'});
    assert.equal(await pump.count(),0);
    await tap(btn('brace'));
    await tap(pump);
    assert.equal(await pressure(),'2 / 5 bar');
    await tap(btn('receipt'));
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
    for(let i=0;i<4;i++)await tap(pump);
    assert.ok(await pump.isDisabled());
    assert.match(await pressure(),/^8 /);
    await shot('over');
    const bleed=page.locator('.escape-pump button:last-of-type');
    for(let i=0;i<3;i++)await tap(bleed);
    assert.equal(await pressure(),'5 / 5 bar');
    assert.ok(await bleed.isDisabled());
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
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
