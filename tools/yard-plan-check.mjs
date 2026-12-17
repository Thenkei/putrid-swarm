// Run on a fresh Vite server: node tools/yard-plan-check.mjs URL [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const browser = await launch();
try {
  for (const [lang,rot] of [['fr',0],['en',1]]) {
    const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [key,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+key,v);
    },lang);
    await page.goto(url);
    await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
    const shot = async name => { if (dir) await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'}); };
    const scene = async (x,y,fixture='empty',bottom=false) => {
      await page.mouse.move(900,200);
      await page.evaluate(async ({rot,x,y,fixture,bottom}) => {
        const {newGame}=await import('/src/core/game.ts');
        const {DayScene}=await import('/src/scenes/day.ts');
        const {unproject}=await import('/src/render/projection.ts');
        const a=window.__app, base=newGame(11);
        const broken=fixture==='broken';
        const devices=['broken','intact'].includes(fixture) ? [{type:'spikes',id:1,facing:0,x:8,y:3,hp:broken?0:90,broken}] : [];
        const inventory=Object.fromEntries(Object.keys(base.inventory).map(k=>[k,fixture==='poor'?0:50]));
        a.state={...base,day:2,inventory,yard:{...base.yard,devices,nextDeviceId:10}};
        a.swap(new DayScene(a));
        const s=a.scene;
        Object.assign(s,{rot,cx:x+.5,cy:y+.5,zoom:1.35});
        if (bottom) {
          const g=unproject(s.view,530,605);
          s.cx+=x+.5-g.gx; s.cy+=y+.5-g.gy;
        }
      },{rot,x,y,fixture,bottom});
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
    const checkCard=async (x,y) => {
      const r=await info.boundingBox();
      assert.ok(r.x>=292 && r.x+r.width<980 && r.y>=56 && r.y+r.height<=708 && r.height<125,JSON.stringify(r));
      assert.ok(r.y+r.height<y-45 || r.y>y+45,'clear of pointer');
      assert.ok(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)===window.__app.canvas,{x,y}));
    };
    await scene(7,16,'empty',true);
    await page.keyboard.press('Digit1');
    await page.mouse.move(400.4,540.2);
    await checkCard(400,540);
    await page.mouse.down();
    await page.mouse.move(659.6,669.8,{steps:10});
    await page.mouse.up();
    const [inv,hours,yard]=await stock();
    assert.equal(yard.devices.length,7);
    assert.equal(inv.wood,43);
    assert.ok(Math.abs(hours-11.3)<1e-8);
    assert.match(await info.innerText(),/7 .*42 min/is);
    assert.equal(await info.locator('.plan-done .res').textContent(),'7');
    assert.equal(await page.evaluate(()=>window.__app.scene.currentGhost().ghost),null);
    await shot('stroke');
    await page.mouse.move(530,605);
    assert.equal(await info.locator('.bad').count(),1,'returning to an occupied cell shows a real error');

    await scene(7,2,'intact');
    const before=await stock();
    await page.keyboard.press('Digit1');
    await page.mouse.move(780,382);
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
    await page.mouse.click(780,382);
    assert.equal(await back.textContent(),'0');
    assert.equal(await back.getAttribute('data-next'),null);
    await page.keyboard.press('Backspace');
    assert.equal(await back.textContent(),'1');
    await page.keyboard.press('Escape');
    assert.equal(await back.getAttribute('data-next'),null);

    await scene(5,2);
    await page.keyboard.press('Digit2');
    await page.mouse.move(780,382);
    assert.equal(await back.getAttribute('data-next'),'1');
    assert.match(await info.innerText(),/07:30/);
    await shot('spikes');
    await page.mouse.click(780,382);
    assert.equal(await back.textContent(),'1');
    assert.equal(await page.locator('.topbar').innerText().then(s=>s.includes('07:30')),true);
    await page.keyboard.press('Escape');
    await page.locator('.tool-row button').first().click();
    await page.mouse.move(780,380);
    assert.equal(await back.getAttribute('data-next'),'0');
    await page.mouse.click(780,380);
    assert.equal(await back.textContent(),'0');

    await scene(8,3,'broken');
    const repair=page.locator('.tool-row button.btn-alert');
    await repair.hover();
    assert.equal(await back.getAttribute('data-next'),'1');
    await repair.click();
    assert.equal(await back.textContent(),'1');
    assert.equal(await back.getAttribute('data-next'),null);
    await scene(5,2,'poor');
    await page.keyboard.press('Digit2');
    await page.mouse.move(780,382);
    assert.equal(await info.locator('.bad').count(),1);
    assert.equal(await info.locator('.plan-end').count(),0);
    assert.equal(await page.locator('.cover[data-next]').count(),0);
    await scene(14,10);
    for(let i=1;i<=7;i++) {
      await page.keyboard.press('Digit'+i);
      await page.mouse.move(780,382);
      await checkCard(780,382);
      assert.match(await info.innerText(),/break|wagon/i);
    }
    await page.keyboard.press('Digit6');
    await shot('wagon');
    assert.deepEqual(errors,[]);
    console.log(lang,'stroke, cost, route switch, lost coverage, undo, spikes, dismantle, repair, stock and seven wagon warnings OK');
    await page.close();
  }
} finally { await browser.close(); }
