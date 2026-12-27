// In a fresh profile, read what the scout heard and follow it into the yard.
// node --import tsx tools/approach-check.mjs [dev | URL] [capture directory] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { LOOKOUT, QUIET_RADIO, lookoutFor } from '../src/core/radio.ts';
import { briefingFor } from '../src/core/shed.ts';
import { prepareWatch } from '../src/core/watch.ts';
import { cameraView, project } from '../src/render/projection.ts';
import { launch } from './browser.mjs';

const [path='dev', dir, cases='radio,baker,partial,info,lost,chief'] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const server=path==='dev' ? await createServer({server:{host:'127.0.0.1',port:4991,hmr:false,open:false}}) : null;
await server?.listen();
const url=server?.resolvedUrls.local[0] ?? path;
const browser=await launch();
const errors=[];
const touchLayouts=[[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[960,540]];
const desktopLayouts=[[1024,768],[1280,720],[1366,768],[1920,1080]];

function checkLayout() {
  const issues=[];
  for(const node of document.querySelectorAll('.approach-report dialog[open], .approach-report dialog[open] button')) {
    const b=node.getBoundingClientRect();
    const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    // The chosen hedge has a pin outside its label. Only its text must fit inside the button.
    const extra=node.matches('.brief-row[data-edge=top][aria-pressed=true]')?11:0;
    if(!node.contains(hit)||node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+extra+1||b.width<40||b.height<40)
      issues.push([node.className,node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight,b.width,b.height,hit?.className]);
  }
  return issues;
}

function saved(which) {
  const day=which==='baker'?5:which==='chief'?6:7;
  const base={...newCampaign(83),day,orchard:'spared',shed:'freed',intel:['tonight','chief']};
  if(which==='baker')return {...base,flags:{...base.flags,'siren:night':day,'siren:approach':2,'siren:hung':day,'siren:call':1}};
  if(day!==7) return base;
  const call={caller:'ham',secret:false,at:.67,phase:.7,news:.27,baker:.4};
  const answer=which==='info'?'info':'stay';
  const sighted=which==='lost'?[]:which==='partial'?['arriere','grange']:LOOKOUT[answer].marks.map(m=>m.sector);
  const state={...base,radio:{...QUIET_RADIO,call,stage:'done',ending:'trusted',answer,sighted}};
  if(which==='partial') return prepareWatch(state,'chimes','grange');
  return state;
}

async function play(which) {
  const state=saved(which);
  const phone=which!=='radio', lang=which==='baker'||which==='info'?'en':'fr';
  const size=phone?[390,844]:[1280,720];
  const page=await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:phone,isMobile:phone,reducedMotion:phone?'reduce':'no-preference'});
  page.setDefaultTimeout(16000);
  const tap=q=>phone?page.locator(q).tap():page.locator(q).click();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+which+'-'+label+'.png'})};
  const resize=async ([width,height])=>{await page.setViewportSize({width,height});await page.waitForTimeout(100)};
  const summary='.evening-report > summary';
  const active='.view-tools [data-trail]';
  const reveal=async()=>{
    if(!await page.locator(summary).isVisible())await tap(phone?'.tonight-toggle':'.yard-home');
  };
  const open=async()=>{await reveal();await tap(summary);await page.locator('.brief-row[aria-pressed=true]').waitFor()};
  const budget=()=>page.evaluate(()=>{
    const {hoursLeft,inventory,yard}=JSON.parse(localStorage.getItem('putrid-swarm.save.v1'));
    return [hoursLeft,inventory,yard];
  });
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(({state,lang})=>{
    const data={warned:1,coach:1,sound:'off',lang,'save.v1':JSON.stringify(state)};
    for(const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{state,lang});
  try {
    await page.goto(url,{timeout:60000});
    if(phone)await tap('.gate button');
    await tap('[data-menu-item=continue]');
    await page.locator('.yard-desk .topbar').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const before=await budget();
    if(which==='lost'){
      assert.equal(await page.locator(summary).count(),0);
      assert.match(await page.locator('.tonight').innerText(),/radio a tout mangé/i);
      return;
    }
    if(which==='chief'){
      await reveal();
      await tap(summary);
      await page.locator('.held-sheet[open] .brief-figures').waitFor();
      assert.equal(await page.locator('.approach-map').count(),0);
      return;
    }
    await open();
    await page.waitForTimeout(360);
    const scout=lookoutFor(state), rows=scout?.rows ?? briefingFor(state).sectors;
    assert.equal(await page.locator('.brief-row').count(),rows.length);
    if(which==='partial')assert.match(await page.locator('.approach-legend').innerText(),/2 haies/);
    const pin=id=>'.brief-row[data-sector='+id+']';
    const kind=id=>'.approach-kind[data-type='+id+']';
    const selected=async q=>assert.equal(await page.locator(q).getAttribute('aria-pressed'),'true');
    for(const row of rows) {
      await tap(pin(row.sector));
      await selected(pin(row.sector));
      assert.equal(await page.locator(pin(row.sector)+' b').innerText(),String(row.total));
      assert.equal(await page.locator('.approach-kind').count(),row.kinds.length);
      assert.equal(await page.locator('.approach-boss').isVisible(),!!row.boss);
      for(const {type,count} of row.kinds) {
        await tap(kind(type));
        await selected(kind(type));
        assert.equal(await page.locator(kind(type)+' b').innerText(),'×'+count);
        if(phone)assert.ok(await page.locator('.approach-trace').evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)));
        else {
          assert.equal(await page.locator('.view-tools, .approach-trace').count(),0);
          const sector=await page.locator(pin(row.sector)+' span').textContent();
          const enemy=await page.locator(kind(type)+' span').textContent();
          assert.equal(await page.locator('.approach-notes strong').textContent(),sector+' · '+enemy);
        }
      }
      if(['radio','baker'].includes(which) && row.kinds.length>=4) {
        for(const layout of phone?touchLayouts:desktopLayouts) {
          await resize(layout);
          const issues=await page.evaluate(checkLayout);
          if(issues.length)await shot('failed-'+layout[0]);
          assert.deepEqual(issues,[],which+' '+row.sector+' '+layout);
          if([320,480,1280].includes(layout[0]))await shot(row.sector+'-'+layout[0]);
        }
        await resize(size);
      }
    }
    const where=which==='baker'?'verger':which==='info'?'portail':'grange';
    const type=which==='baker'?'deer':which==='info'?'runner':'dog';
    await tap(pin(where));
    await tap(kind(type));
    const note=await page.locator('.approach-notes').innerText();
    if(which==='radio')assert.match(note,/Grange · Rôdeur/i);
    if(which==='partial')assert.match(note,/jusqu’à 2 arrêts/);
    await shot('paper');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.matches('.evening-report summary'));
    assert.equal(await page.locator(active).count(),0);
    await open();
    await selected(pin(where)); await selected(kind(type));
    if(phone) {
      await tap('.approach-go');
      await page.locator(active+'[data-trail='+where+'][data-kind='+type+']').waitFor();
    } else {
      await page.locator('.approach-go').press('Enter');
      await page.locator('.yard-home[aria-expanded=false]').waitFor();
      assert.match(await page.locator('.info-card').innerText(),/Porte · Grange/i);
      assert.equal(await page.locator('.view-tools, .approach-trace').count(),0);
      if(server) {
        const view=await page.evaluate(()=>window.__app.scene.view);
        assert.deepEqual(view,cameraView(where,{x:0,y:0,w:1280,h:720},view.zoom));
      }
    }
    await page.waitForTimeout(340);
    await shot('yard');
    await page.keyboard.press('r');
    await open();
    if(phone) { await selected(pin(where)); await selected(kind(type)); }
    else assert.equal(await page.locator('.approach-trace').count(),0);
    await shot('turned');
    await tap('.approach-report .held-back');
    await page.waitForFunction(()=>document.activeElement?.matches('.evening-report summary'));
    if(!phone) {
      await page.keyboard.press('Escape');
      await page.keyboard.press('r');
      await page.keyboard.press('Digit2');
      await page.locator('.dev-card.sel').waitFor();
      if(server) {
        const view=await page.evaluate(()=>window.__app.scene.view);
        const p=project(view,10.5,5.5);
        await page.mouse.move(p.x,p.y);
        assert.ok(await page.evaluate(()=>!window.__app.scene.showRoutes && !window.__app.scene.trailPreview));
        assert.doesNotMatch(await page.locator('.info-card').innerText(),/Rôdeur →/);
        await shot('new-trap');
        assert.deepEqual(await budget(),before,'reading and previewing spend nothing');
        await page.mouse.click(p.x,p.y);
        const built=(await budget())[2].devices;
        assert.equal(built.length,before[2].devices.length+1);
        assert.equal(built.at(-1).type,'spikes');
        await page.keyboard.press('Backspace');
      }
      await page.keyboard.press('Escape');
      await page.keyboard.press('t');
      assert.equal(await page.locator('.view-tools, .approach-trace').count(),0);
      assert.deepEqual(await budget(),before);
      return;
    }
    await selected(active);
    await tap(active);
    assert.equal(await page.locator(active).count(),0);
    assert.equal(await page.locator('.view-tools [aria-pressed]').getAttribute('aria-pressed'),'false');
    await page.keyboard.press('t');
    await selected('.view-tools [aria-pressed]');
    await page.keyboard.press('t');
    assert.equal(await page.locator('.view-tools [aria-pressed]').getAttribute('aria-pressed'),'false');
    await open(); await tap('.approach-go');
    await page.locator(active).waitFor();
    await page.keyboard.press('0');
    assert.equal(await page.locator(active).count(),0);
    if(which==='baker'){
      await tap('.siren-forecast[data-siren-route=verger]');
      await page.locator(active+'[data-trail=verger][data-kind=shambler]').waitFor();
      await tap('[data-door=portail] .door-location');
      assert.equal(await page.locator(active).count(),0);
    }
    assert.deepEqual(await budget(),before);
  } catch(e) { await shot('error'); throw e; }
  finally {await page.close()}
}

try {
  for(const which of cases.split(',')){await play(which);console.log(which,'OK')}
  assert.deepEqual(errors,[]);
} finally {await browser.close();await server?.close()}
