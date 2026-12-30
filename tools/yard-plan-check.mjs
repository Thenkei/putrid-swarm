// Run on a fresh Vite server: node tools/yard-plan-check.mjs URL [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
try {
  for (const [lang,rot] of [['fr',0],['en',1]]) {
    // The compact desk owns the optional routes and detour warnings.
    const viewport={width:880,height:780};
    const page = await browser.newPage({viewport,reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [key,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+key,v);
    },lang);
    await page.goto(url);
    await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    const shot = async name => { if (dir) await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'}); };
    let canvas;
    const point=(x,y)=>[canvas.x+x*canvas.width/1280,canvas.y+y*canvas.height/720];
    const move=(x,y,options)=>page.mouse.move(...point(x,y),options);
    const click=(x,y)=>page.mouse.click(...point(x,y));
    const scene = async (x,y,fixture='empty',bottom=false) => {
      await page.mouse.move(1,1);
      await page.evaluate(async ({rot,x,y,fixture,bottom}) => {
        const {newGame}=await import('/src/core/game.ts');
        const {DayScene}=await import('/src/scenes/day.ts');
        const {unproject}=await import('/src/render/projection.ts');
        const a=window.__app, base=newGame(11);
        const broken=fixture==='broken';
        const devices=['broken','intact','detour','risks'].includes(fixture) ? [{type:'spikes',id:1,facing:0,x:7,y:3,hp:broken?0:90,broken}] : [];
        const inventory=Object.fromEntries(Object.keys(base.inventory).map(k=>[k,fixture==='poor'?0:50]));
        const barricades={...base.yard.barricades};
        if (fixture==='detour' || fixture==='risks') devices.push({type:'fence',id:2,x:7,y:2,hp:0,broken:true,facing:0});
        if (fixture==='risks') {
          // (17,11) lies on the reverse path after the turn. Earlier tiles allow a safe forward exit.
          devices.push({type:'fence',id:3,x:17,y:11,hp:0,broken:true,facing:0});
          inventory.wood=2;
          barricades.portail={level:0,hp:35};
        }
        if (fixture==='door') barricades[rot?'arriere':'portail']={level:0,hp:35};
        if (fixture==='short') {
          devices.push({type:'spikes',id:1,x,y,hp:24,broken:false,facing:0});
          inventory.scrap=0;
        }
        a.state={...base,day:2,inventory,yard:{...base.yard,barricades,devices,nextDeviceId:10}};
        a.swap(new DayScene(a));
        const s=a.scene;
        Object.assign(s,{rot,cx:x+.5,cy:y+.5,zoom:1.35});
        const g=bottom ? unproject(s.view,530,605) : unproject(s.view,780,382);
        s.cx+=x+.5-g.gx; s.cy+=y+.5-g.gy;
      },{rot,x,y,fixture,bottom});
      canvas=await page.locator('#game').boundingBox();
      if (['detour','short','door'].includes(fixture)) {
        // Leave the toolbox open in repair mode. A plain click otherwise inspects.
        await page.keyboard.press('Digit1');
        await page.keyboard.press('Escape');
      }
    };
    const info=page.locator('.info-card'), back=page.locator('[data-door=arriere] .cover');
    const stock=()=>page.evaluate(()=>{const a=window.__app;return [a.state.inventory,a.state.hoursLeft,a.state.yard,localStorage.getItem('putrid-swarm.save.v1')];});
    const routes=()=>page.evaluate(()=>{
      const a=window.__app, ctx=a.canvas.getContext('2d'), set=ctx.setLineDash;
      let drawn=false;
      ctx.setLineDash=function(v) {
        if (v.length===2 && v[0]===8*a.scene.zoom && v[1]===7*a.scene.zoom) drawn=true;
        return set.call(this,v);
      };
      try { a.scene.render(ctx); return drawn; } finally {ctx.setLineDash=set;}
    });
    const checkCard=async (gx,gy) => {
      const [x,y]=point(gx,gy);
      const r=await info.boundingBox();
      assert.ok(r.x>=0 && r.x+r.width<=viewport.width && r.y>=0 && r.y+r.height<=viewport.height && r.height<125,JSON.stringify(r));
      assert.ok(r.y+r.height<y-45 || r.y>y+45,'clear of pointer');
      assert.ok(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)===window.__app.canvas,{x,y}));
    };
    await scene(7,16,'empty',true);
    await page.keyboard.press('Digit1');
    await move(400.4,540.2);
    await checkCard(400,540);
    await page.mouse.down();
    await move(659.6,669.8,{steps:10});
    await page.mouse.up();
    const [inv,hours,yard]=await stock();
    assert.equal(yard.devices.length,7);
    assert.equal(inv.wood,43);
    assert.ok(Math.abs(hours-11.3)<1e-8);
    assert.match(await info.innerText(),/7 .*42 min/is);
    assert.equal(await info.locator('.plan-done .res').textContent(),'7');
    assert.equal(await page.evaluate(()=>window.__app.scene.currentGhost().ghost),null);
    await shot('stroke');
    await move(530,605);
    assert.equal(await info.locator('.bad').count(),1,'returning to an occupied cell shows a real error');

    await scene(7,2,'intact');
    const before=await stock();
    await page.keyboard.press('Digit1');
    await move(780,382);
    assert.equal(await back.textContent(),'1');
    assert.equal(await back.getAttribute('data-next'),'0');
    assert.equal(await routes(),true);
    assert.equal(await info.locator('.yard-route-legend').count(),1);
    assert.match(await info.locator('.plan-detour').innerText(),/Arrière|Back/i);
    await shot('divert');
    await page.keyboard.press('t');
    assert.equal(await routes(),false);
    assert.equal(await info.locator('.yard-route-legend').count(),0);
    assert.equal(await back.getAttribute('data-next'),'0');
    assert.equal(await info.locator('.plan-detour').count(),1);
    assert.deepEqual(await stock(),before);
    await click(780,382);
    assert.equal(await back.textContent(),'0');
    assert.equal(await back.getAttribute('data-next'),null);
    await page.keyboard.press('Backspace');
    assert.equal(await back.textContent(),'1');
    await page.keyboard.press('Escape');
    assert.equal(await back.getAttribute('data-next'),null);

    await scene(5,2);
    await page.keyboard.press('Digit2');
    await move(780,382);
    assert.equal(await back.getAttribute('data-next'),null,'A diagonal past a board does not touch it');
    await scene(6,2);
    await page.keyboard.press('Digit2');
    await move(780,382);
    assert.equal(await back.getAttribute('data-next'),'1');
    assert.match(await info.innerText(),/07:30/);
    await shot('spikes');
    await click(780,382);
    assert.equal(await back.textContent(),'1');
    assert.equal(await page.locator('.topbar').innerText().then(s=>s.includes('07:30')),true);
    await page.keyboard.press('Escape');
    await page.locator('.tool-row button').first().click();
    await move(780,380);
    assert.equal(await back.getAttribute('data-next'),'0');
    assert.match(await info.locator('.plan-detour').innerText(),/Arrière|Back/i);
    await click(780,380);
    assert.equal(await back.textContent(),'0');

    await scene(7,3,'broken');
    const repair=page.locator('.tool-row button.btn-alert');
    await repair.hover();
    assert.equal(await back.getAttribute('data-next'),'1');
    await repair.click();
    assert.equal(await back.textContent(),'1');
    assert.equal(await back.getAttribute('data-next'),null);
    await scene(7,2,'detour');
    const original=await stock();
    await move(780,382);
    const warning=info.locator('.plan-detour');
    assert.match(await warning.innerText(),/Arrière|Back/i);
    assert.match(await info.innerText(),/Hors service|Broken/i);
    assert.match(await info.locator('.plan-end').innerText(),/07:03/);
    await page.keyboard.press('t');
    assert.equal(await routes(),true);
    await page.keyboard.press('t');
    assert.equal(await routes(),false);
    assert.match(await warning.innerText(),/Arrière|Back/i);
    await page.mouse.down();
    assert.match(await info.innerText(),/Échap|Esc/);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(await stock(),original);
    assert.equal(await page.locator('.device-survey').count(),0);
    await repair.hover();
    assert.match(await warning.innerText(),/Arrière|Back/i);
    await move(780,382);
    await page.keyboard.press('i');
    await page.locator('.device-survey[data-device="2"]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.device-survey').waitFor({state:'hidden'});
    await move(780,382);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await shot('held-repair');
    assert.deepEqual(await stock(),original);
    await page.mouse.up();
    assert.equal(await page.locator('.device-survey').count(),0,'A slow click still repairs');
    assert.equal(await back.textContent(),'0');
    const paid=await stock();
    assert.equal(paid[0].wood,49);
    assert.equal(paid[1],11.95);
    assert.equal(paid[2].devices[1].hp,140);
    assert.match(await page.locator('#toast').innerText(),/0 → 140/);
    await page.keyboard.press('Control+z');
    assert.deepEqual((await stock()).slice(0,3),original.slice(0,3));
    await page.mouse.down();
    await page.keyboard.press('Control+z');
    await page.mouse.up();
    await page.keyboard.press('Control+y');
    assert.deepEqual((await stock()).slice(0,3),paid.slice(0,3));

    await scene(7,16,'short');
    await move(780,382);
    const short=await stock();
    assert.equal(await info.locator('.plan-end,.repair-hint').count(),0);
    assert.match(await info.locator('.bad').innerText(),/manque|missing/i);
    await click(780,382);
    assert.deepEqual(await stock(),short);

    await scene(11,11,'door');
    const sector=rot?'arriere':'portail';
    const sill=await page.evaluate(async sector=>{
      const {doorSill}=await import('/src/render/world.ts');
      return doorSill(window.__app.scene.view,sector);
    },sector);
    await move(sill.x,sill.y-12);
    const gate=await stock();
    assert.equal(await page.evaluate(()=>window.__app.scene.hoverDoor),sector);
    assert.match(await info.innerText(),/07:15/);
    await page.mouse.down();
    await shot('door');
    assert.match(await info.innerText(),/Échap|Esc/);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(await stock(),gate);
    await click(sill.x,sill.y-12);
    const nailed=await stock();
    assert.equal(nailed[2].barricades[sector].hp,75);
    assert.equal(nailed[0].wood,49);
    assert.equal(nailed[1],11.75);

    await scene(7,2,'risks');
    const beforeSurvey=await stock();
    await page.locator('.repairs-open').click();
    for (const id of [2,3]) await page.locator(`[data-site="${id}"] .repair-more`).click();
    await page.locator('[data-site="portail"] .repair-site').click();
    const note=page.locator('.repair-note');
    await shot('survey-risks');
    assert.match(await note.innerText(),/manque|short/i);
    assert.doesNotMatch(await note.innerText(),/Break|Wagon/i);
    assert.match(await note.innerText(),/Arrière 1 → 0|Back 1 → 0/i);
    await page.locator('.repair-reset').click();
    assert.doesNotMatch(await note.innerText(),/manque|short|Break|Wagon|1 → 0/i);
    await page.keyboard.press('Escape');
    assert.deepEqual(await stock(),beforeSurvey);
    await scene(5,2,'poor');
    await page.keyboard.press('Digit2');
    await move(780,382);
    assert.equal(await info.locator('.bad').count(),1);
    assert.equal(await info.locator('.plan-end').count(),0);
    assert.equal(await page.locator('.cover[data-next]').count(),0);
    await scene(14,10);
    for(let i=1;i<=7;i++) {
      await page.keyboard.press('Digit'+i);
      await move(780,382);
      await checkCard(780,382);
      assert.doesNotMatch(await info.innerText(),/break|wagon/i);
    }
    await page.keyboard.press('Digit6');
    await shot('wagon');
    assert.deepEqual(errors,[]);
    console.log(lang,'stroke, cost, route switch, lost coverage, undo, spikes, dismantle, repairs, held click, survey, stock and seven placements without wagon forecasts OK');
    await page.close();
  }
} finally { await browser.close(); }
