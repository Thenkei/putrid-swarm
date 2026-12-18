// node --import tsx tools/projection-check.mjs [dev | URL] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';

const [path, dir] = process.argv.slice(2);
const dev = !path || path === 'dev';
const server = dev ? await createServer({ server: { host:'127.0.0.1', port:4977, hmr:false, open:false } }) : null;
if (server) await server.listen();
const url = server ? server.resolvedUrls.local[0] : path;
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];

async function show(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const sizes = !dev ? [size] : touch
    ? [[320,568],[360,640],[768,1024],[480,320],[568,320],[640,360],[844,390],size]
    : [[800,600],[900,540],[1920,1080],size];
  const page = await browser.newPage({ viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference' });
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(14000);
  const act = control => {
    const target = typeof control === 'string' ? page.locator(control) : control;
    return touch ? target.tap() : target.click();
  };
  const button = (fr,en) => page.getByRole('button',{name:touch?fr:en,exact:true});
  const shot = async name => {
    if(dir)await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+name+'.png'});
  };
  const flags=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags);
  const check=async name=>{
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(170);
      const issues=await page.locator('.epic-night').evaluate(root=>{
        const out=[];
        const nodes=root.querySelectorAll('.lived-top button, .vhs-objects button, .lived-choices button, .epic-actions button, .vhs-track, .vhs-counter, .vhs-lane span');
        for (const n of nodes){
          if(!n.getClientRects().length)continue;
          const b=n.getBoundingClientRect();
          const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
          if(b.x < -1 || b.y < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1
              || n.scrollWidth > n.clientWidth+2 || n.scrollHeight>n.clientHeight+2
              || (n.tagName==='BUTTON' && (!n.contains(hit) || b.height<39))){
            out.push([n.className,n.innerText, Math.round(b.x),Math.round(b.y),hit?.className]);
          }
        }
        return out;
      });
      if(issues.length)errors.push({lang,name,width,issues});
      await shot(name);
    }
  };
  const state={...newGame(54),day:4,where:'home',hoursLeft:0,orchard:touch?'spared':'maimed',
    flags:{'epic.vhs':1,'epic.moped':1,'epic.spent':1}};
  try {
    await page.addInitScript(({lang,state})=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang,'save.v1':JSON.stringify(state)}))
        localStorage.setItem('putrid-swarm.'+k,v);
    },{lang,state});
    await page.goto(url);
    if(touch)await act('.gate button');
    await act('[data-menu-item=continue]');
    await act(button('Attendre la nuit','Wait for night'));
    await act(button('Prendre le poste','Take the desk'));
    const controls=page.locator('.vhs-object');
    await controls.first().waitFor({timeout:60000});
    await page.waitForTimeout(700);
    await check('intro');
    await act(controls.first());
    assert.equal((await flags())['epic.found.signature'],1);
    await shot('dedication');
    await act('.vhs-objects .sleeve-open');
    await page.locator('.sleeve-view').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.sleeve-view').waitFor({state:'detached'});
    await act(controls.last());
    assert.equal((await flags())['epic.found.rewind'],1);
    await check('label');
    // The wing runner first appears in the middle third of the screen.
    // Measure the actual contact shadow, then press the actor above it.
    await page.evaluate(()=>{
      const ellipse=CanvasRenderingContext2D.prototype.ellipse;
      CanvasRenderingContext2D.prototype.ellipse=function(x,y,rx,ry,...args){
        if(this.canvas.matches?.('.vhs-track') && x>320 && x<450 && rx===4*ry && rx>3){
          window.wing={x,y:y-1-rx/.52};
        }
        return ellipse.call(this,x,y,rx,ry,...args);
      };
    });
    await act(button('Lecture ▶','Play ▶'));
    const pad=page.locator('.vhs-lanes');
    await pad.waitFor();
    await page.waitForFunction(()=>window.wing);
    const wing=await page.locator('.vhs-track').evaluate(canvas=>{
      const r=canvas.getBoundingClientRect();
      return {x:r.x+r.width*window.wing.x/canvas.width,y:r.y+r.height*window.wing.y/canvas.height};
    });
    if(touch)await page.touchscreen.tap(wing.x,wing.y);
    else await page.mouse.click(wing.x,wing.y);
    await page.locator('.vhs-lane[aria-pressed=true][data-lane="-1"]').waitFor({timeout:2000});
    await act('.vhs-lane[data-lane="0"]');
    const status=page.locator('.epic-night .lived-note');
    await status.filter({hasText:/^[1-9]\d* pts/}).waitFor();
    await act('.epic-night .notebook-open');
    await page.locator('.field-notebook').waitFor();
    const held=await status.innerText();
    await page.waitForTimeout(650);
    assert.equal(await status.innerText(),held);
    await page.keyboard.press('Escape');
    await page.locator('.field-notebook').waitFor({state:'detached'});
    const b=await pad.boundingBox();
    const x=b.x+b.width*.16, y=b.y+b.height*.48;
    const cdp=touch ? await page.context().newCDPSession(page) : null;
    const drag=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y}]});
    if(touch) await drag('touchStart',x);
    else { await page.mouse.move(x,y); await page.mouse.down(); }
    const selected=async lane=>page.locator('.vhs-lane[aria-pressed=true][data-lane="'+lane+'"]').waitFor({timeout:2000});
    await selected(-1);
    if(touch)await drag('touchMove',x+b.width*.67);
    else await page.mouse.move(x+b.width*.67,y,{steps:5});
    await selected(1);
    if(touch) { await drag('touchEnd'); await cdp.detach(); }
    else await page.mouse.up();
    await page.waitForTimeout(250);
    await selected(1);
    await act('.vhs-auto');
    await page.locator('.vhs-auto[aria-pressed=true]').waitFor({timeout:2000});
    await page.locator('.vhs-lane.blocked').waitFor();
    await check('film');
    await page.locator('.vhs-gate').waitFor({timeout:55000});
    await page.locator('.vhs-label:enabled').waitFor();
    assert.equal((await flags())['epic.found.stuntDouble'],1);
    assert.equal((await flags())['epic.tapeOutcome'],undefined);
    const score=(await flags())['epic.vhsScore'];
    assert.ok(score>0);
    const reel=page.locator('.epic-night .vhs-strip');
    const stills=await reel.locator('canvas').evaluateAll(nodes=>new Set(nodes.map(n=>n.toDataURL())).size);
    assert.equal(stills,4);
    const deltas=await reel.locator('figcaption').allTextContents();
    assert.equal(deltas.reduce((sum,n)=>sum+parseInt(n),0),score);
    await page.waitForTimeout(900);
    await check('gate');
    await act('.vhs-label');
    await shot('reread');
    await act(button('Avancer','Wind on'));
    await page.waitForTimeout(1100);
    await check('snow');
    assert.equal((await flags())['epic.tapeOutcome'],undefined);
    await act(button('Rembobiner','Rewind'));
    await page.locator('.vhs-room').waitFor();
    assert.equal((await flags())['epic.tapeOutcome'],1);
    await page.waitForTimeout(2200);
    await shot('rewound');
    await act(button('Reprendre la veille','Back to the desk'));
    await page.locator('.epic-night').waitFor({state:'detached'});
    console.log(lang,'OK label, signature, sleeve, lane tap and drag, notebook, cart, postman, gate, rewind');
  } catch(e) { await shot('error'); console.log(JSON.stringify(errors)); throw e; }
  finally {await page.close();}
}
try {
  await show('fr',true);
  await show('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); if(server) await server.close(); }
