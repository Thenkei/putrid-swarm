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
    const apples=[0,1].map(rot=>sprite(propSpriteKey('apple',rot)));
    window.alphas=[];
    ctx.drawImage=function(img,...args) {
      if(apples.some(apple=>img===apple.img || img===paintingImage(apple))) window.alphas.push(this.globalAlpha);
      return draw.call(this,img,...args);
    };
    window.cell=(x,y)=>project(a.scene.view,x+.5,y+.5);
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
  // Cancelling construction with the pointer still in the leaves restores the tree.
  await page.keyboard.press('Escape');
  assert.deepEqual(await sample(),[1,1,1]);
  await page.keyboard.press('Digit1');
  await page.mouse.move(380,90);
  assert.deepEqual(await sample(),[1,1,1]);
  // Earlier posts remain visible while the tip is well clear of the tree.
  for (const rot of [0,1]) {
    const x=rot ? 7 : 3, y=rot ? 14 : 10;
    const move=async offset=>{
      const p=await page.evaluate(([x,y])=>window.cell(x,y),[x+offset,y]);
      await page.mouse.move(p.x,p.y);
    };
    await page.evaluate(r=>window.yard(false,1,r),rot);
    const stock=()=>page.evaluate(()=>{
      const {state}=window.__app;
      return [state.inventory.wood,state.hoursLeft,state.yard.devices.length,localStorage.getItem('putrid-swarm.save.v1')];
    });
    const before=await stock();
    await page.keyboard.press('Digit1');
    await move(0);
    assert.deepEqual(await sample(),[.5,1,1]);
    await page.mouse.down();
    await move(3);
    await page.keyboard.press('Equal');
    await move(4);
    await shot('tree-stroke-'+rot);
    assert.deepEqual(await sample(),[.5,1,1],'Only the apple tree in front of the first post fades');
    const line=()=>page.evaluate(()=>{
      const s=window.__app.scene;
      return [s.mode.type,s.zoom,s.drag?.plan?.posts.map(p=>p.x)];
    });
    assert.deepEqual(await line(),['fence',1.2,[x,x+1,x+2,x+3,x+4]]);
    // A real French minus sends Digit6. It must zoom out without switching to the horn.
    await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit6',key:'-',cancelable:true})));
    assert.deepEqual(await line(),['fence',1,[x,x+1,x+2,x+3,x+4]]);
    if(!rot) {
      await move(5);
      await shot('tree-gap');
      assert.match(await page.locator('.info-card .plan-warning').first().innerText(),/1 case ignorée.*Impossible/);
    }
    assert.deepEqual(await stock(),before);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(await sample(),[1,1,1]);
    assert.deepEqual(await stock(),before);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(()=>window.yard(true,1));
  await page.locator('.yard-home').click();
  const dismantle=page.getByRole('button',{name:'Démonter',exact:true});
  await dismantle.click();
  await page.mouse.move(p.x,p.y);
  assert.deepEqual(await sample(),[1,1,1]);
  await page.keyboard.press('Escape');
  await page.mouse.move(p.x,p.y);
  await shot('tree-repair');
  assert.equal(await page.evaluate(()=>window.__app.scene.quickRepair),true);
  assert.deepEqual(await sample(),[.5,1,1]);
  const resources=()=>page.evaluate(()=>{
    const {state}=window.__app;
    return [state.yard.devices[0].hp,state.inventory.wood,state.hoursLeft,localStorage.getItem('putrid-swarm.save.v1')];
  });
  const before=await resources();
  await page.mouse.down();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await resources(),before,'Escape cancels the repair under the apple tree');
  assert.equal(await page.locator('.device-survey').count(),0);
  assert.deepEqual(await sample(),[.5,1,1]);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.waitForTimeout(540);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  assert.deepEqual((await resources()).slice(0,3),[140,before[1]-1,before[2]-.05]);
  assert.deepEqual(await sample(),[1,1,1]);
  await page.mouse.move(92,30);
  for(const rot of [0,1]) for(const hours of [12,6,1]) {
    await page.evaluate(([rot,hours])=>window.yard(false,1.28,rot,hours),[rot,hours]);
    await shot('house-'+rot+'-'+hours);
  }
  // Black ink stays black under shadows. A wash over the whole sunlit wall
  // would raise its red channel just like the intended reflection on glass.
  const samples=await page.evaluate(async()=>{
    const {facadeLight}=await import('/src/render/facade-light.ts');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=760;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const red=(x,y)=>ctx.getImageData(x,y,1,1).data[0];
    const out=[];
    for (const rot of [0,1]) for(const progress of [0,.5,.88]){
      ctx.fillStyle='black';
      ctx.fillRect(0,0,760,760);
      facadeLight(ctx,rot,progress,0,0);
      out.push({rot,progress,left:red(180,550),right:red(640,550),roof:red(430,230),
        glass:rot?red(563,514):red(536,363)});
    }
    return out;
  });
  for(const s of samples){
    assert.ok(Math.max(s.left,s.right,s.roof)<=1,'washed-out house '+JSON.stringify(s));
    if(s.progress===.88)assert.ok(s.glass>20,'missing sunset reflection '+JSON.stringify(s));
  }
  assert.deepEqual(errors,[]);
  console.log('Tree opacity, fence strokes, AZERTY zoom, gaps, cancellation, dismantling, repair, wall ink and sunset glass OK');
} finally { await browser.close(); }
