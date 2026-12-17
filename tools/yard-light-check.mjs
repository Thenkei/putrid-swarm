// Run against a Vite dev server. Observe the actual opacity of all three apple trees.
import { launch } from './browser.mjs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width:1280, height:720 }, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    for (const [k,v] of Object.entries({warned:'1',coach:'1',lang:'fr',sound:'off'})) localStorage.setItem('putrid-swarm.'+k,v);
  });
  await page.goto(url);
  await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});
  const shot = async name => {
    await page.waitForTimeout(300);
    if(dir) await page.screenshot({path:dir+'/'+name+'.png'});
  };
  await page.evaluate(async () => {
    const { newCampaign } = await import('/src/core/game.ts');
    const { DayScene } = await import('/src/scenes/day.ts');
    const { propSpriteKey, project } = await import('/src/render/world.ts');
    const { sprite, paintingImage } = await import('/src/engine/assets.ts');
    const a=window.__app, base=newCampaign(11);
    const ctx=document.querySelector('#game').getContext('2d');
    const draw=ctx.drawImage;
    const apple=sprite(propSpriteKey('apple',0));
    window.alphas=[];
    ctx.drawImage=function(img,...args) {
      if(img===apple.img || img===paintingImage(apple)) window.alphas.push(this.globalAlpha);
      return draw.call(this,img,...args);
    };
    window.yard = (damaged, zoom, rot=0, hoursLeft=12) => {
      const devices = damaged ? [{id:90,x:3,y:10,type:'fence',facing:0,hp:1,broken:false}] : [];
      a.state={...base,day:2,hoursLeft,yard:{...base.yard,devices}};
      a.swap(new DayScene(a));
      Object.assign(a.scene,{zoom,rot,cx:zoom===1?7:11,cy:zoom===1?10:11});
      return project(a.scene.view,3.5,10.5);
    };
  });
  const sample=()=>page.evaluate(async()=>{
    window.alphas=[];
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return window.alphas.slice(-3).sort();
  });
  const p=await page.evaluate(()=>window.yard(false,1));
  await page.mouse.move(p.x,p.y);
  await shot('tree-idle');
  assert.deepEqual(await sample(),[1,1,1]);
  await page.keyboard.press('Digit1');
  await shot('tree-build');
  assert.deepEqual(await sample(),[.5,1,1]);
  await page.mouse.move(380,90);
  assert.deepEqual(await sample(),[1,1,1]);
  await page.evaluate(()=>window.yard(true,1));
  await page.mouse.move(p.x,p.y);
  await shot('tree-repair');
  assert.equal(await page.evaluate(()=>window.__app.scene.quickRepair),true);
  assert.deepEqual(await sample(),[.5,1,1]);
  await page.mouse.click(p.x,p.y);
  await page.waitForFunction(()=>window.__app.state.yard.devices[0].hp>1);
  assert.deepEqual(await sample(),[1,1,1]);
  await page.mouse.move(92,30);
  for(const rot of [0,1]) for(const hours of [12,6,1]) {
    await page.evaluate(([rot,hours])=>window.yard(false,1.28,rot,hours),[rot,hours]);
    await shot('house-'+rot+'-'+hours);
  }
  assert.deepEqual(errors,[]);
  console.log('Opaque idle, local construction, repair, restored opacity and both house angles OK');
} finally { await browser.close(); }
