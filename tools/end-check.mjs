// node --import tsx tools/end-check.mjs [dev | URL | extracted game] [screenshots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign, startNight, concludeNight } from '../src/core/game.ts';
import { NightSim } from '../src/core/night.ts';
import { build } from '../src/core/yard.ts';
import { trackCell } from '../src/core/night-tracks.ts';
import { project } from '../src/render/projection.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'retry,touch,plain,reset,orchard,recaps'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const dev = path === 'dev';
const server = dev ? await createServer({ server: { host, port: 4996, hmr: false, open: false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[320,568],[360,640],[390,844],[480,320],[568,320],[740,360],[844,390],[640,480],[768,1024],[960,540],[1024,768],[1152,648],[1280,720]];
const saveKey = 'putrid-swarm.save.v1';
const morning = { ...newCampaign(11), day: 2, shells: 2, totals: { kills: 35, triggers: 3, searches: 1 } };
const night = startNight(morning).value;
const sim = new NightSim(2, night.yard, night.seed, null, null, null, null, null, night.shells, night);
for (let i=0; i<24000 && sim.outcome==='ongoing'; i++) {
  sim.step(1/60);
  sim.drainEvents();
}
const lost = { ...concludeNight(night,sim), checkpoints: [{ moment: 'morning', state: morning }, { moment: 'night', state: night }] };
const orchard = { ...morning, phase: 'lost', orchard: 'cut', fate: 'bled' };

function layoutIssues() {
  const issues = [];
  const visible = node => {
    const b = node.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    if (!node.contains(hit) || b.x<-.8 || b.y<-.8 || b.right>innerWidth+.8 || b.bottom>innerHeight+.8
      || b.width<43.9 || b.height<43.9 || node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1)
      issues.push([node.innerText,b.toJSON(),hit?.className]);
  };
  const dialog = document.querySelector('.end-confirm[open]');
  if (dialog) {
    dialog.querySelectorAll('button').forEach(visible);
    if (dialog.scrollHeight>dialog.clientHeight+1) issues.push('confirmation clipped');
    return issues;
  }
  document.querySelectorAll('.end button').forEach(visible);
  const details = document.querySelector('.end-details');
  if (details.scrollWidth>details.clientWidth+1 || details.clientHeight<110) issues.push(['story',details.scrollWidth,details.clientWidth,details.clientHeight]);
  const record=details.querySelector('.jam-record');
  if (record && Number(getComputedStyle(record).opacity)<.99) issues.push('record disappeared on resize');
  if (record && record.getBoundingClientRect().bottom > details.getBoundingClientRect().bottom+1) issues.push('score below fold');
  // The stamp leans over the title without covering a letter of it, accent included.
  const stamp = document.querySelector('.end-new')?.getBoundingClientRect();
  if (stamp) {
    const title = document.querySelector('.end h1'), text = title.firstChild, style = getComputedStyle(title);
    const pen = document.createElement('canvas').getContext('2d'), range = document.createRange();
    pen.font = style.fontWeight+' '+parseFloat(style.fontSize)*title.getBoundingClientRect().height/title.offsetHeight+'px '+style.fontFamily;
    for (let i=0; i<text.length; i++) {
      range.setStart(text,i); range.setEnd(text,i+1);
      const letter = range.getBoundingClientRect(), ink = pen.measureText(text.data[i].toUpperCase());
      const top = letter.y+(letter.height+ink.fontBoundingBoxAscent-ink.fontBoundingBoxDescent)/2-ink.actualBoundingBoxAscent;
      if (text.data[i].trim() && letter.right>stamp.x && letter.x<stamp.right && top<stamp.bottom-1)
        issues.push('stamp over the title: '+text.data[i]+' '+(stamp.bottom-top).toFixed(1));
    }
  }
  if (innerHeight>innerWidth) {
    const art = document.querySelector('#game').getBoundingClientRect();
    const page = document.querySelector('.end').getBoundingClientRect();
    if (Math.abs(art.y)>.8 || Math.abs(art.bottom-page.top)>.8 || Math.abs(art.width-innerWidth)>.8)
      issues.push(['art',art.toJSON(),page.toJSON()]);
  }
  return issues;
}

async function test(which) {
  const mobile = ['touch','reset','orchard'].includes(which);
  const lang = ['plain','reset'].includes(which) ? 'en' : 'fr';
  const base = mobile ? [390,844] : [1280,720];
  const page = await browser.newPage({ viewport: {width:base[0],height:base[1]}, hasTouch:mobile, isMobile:mobile,
    reducedMotion:mobile?'reduce':'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(16000);
  const tap = q => mobile ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if(dir) await page.screenshot({path:dir+'/'+which+'-'+label+'.png'}); };
  const read = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),saveKey);
  const check = async (label,[width,height]) => {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    if(label==='confirm' || label==='new') await page.locator('.end-confirm .btn-primary:enabled').waitFor();
    await shot(label+'-'+width);
    assert.deepEqual(await page.evaluate(layoutIssues),[],which+' '+label+' '+width);
  };
  const initial = which === 'orchard' ? orchard : lost;
  await page.addInitScript(({initial,lang})=>{
    const data={warned:1,coach:1,sound:'off',lang,'save.v1':JSON.stringify(initial),endings:JSON.stringify(['finale.desk','orchard.bled'])};
    for (const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{initial,lang});
  try {
    await page.goto(url);
    if (mobile) await tap('.gate button');
    await tap('[data-menu-item=continue]');
    await page.locator('.end-actions').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(1000);
    const before = await read();
    const counts = await page.locator('.end-stats b').allTextContents();
    assert.deepEqual(counts.map(Number),[which==='orchard'?2:1,initial.totals.kills,initial.totals.triggers,initial.totals.searches]);
    if (which === 'orchard') {
      assert.equal(await page.locator('.traces-open').count(),0);
      for(const size of [[320,568],[480,320],[390,844]]) await check('bled',size);
      await tap('.end-actions .btn-primary');
      await page.locator('.orchard-scene').waitFor();
      assert.equal((await read()).phase,'morning');
      return;
    }
    assert.equal(before.phase,'lost');
    assert.equal(await page.locator('.end-actions button').count(),6);
    if (which === 'recaps') {
      await recapSeries(page,check);
      return;
    }

    for (const size of (which==='plain' ? [base] : layouts)) await check('house',size);
    await check('house',base);
    const reset = page.getByRole('button',{name:lang==='fr'?'Nouvelle partie':'New game',exact:true});
    await reset.click();
    const dialog = page.locator('.end-confirm[open]');
    await dialog.waitFor();
    assert.ok(await dialog.locator('button').first().evaluate(n=>n===document.activeElement));
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.deepEqual(await read(),before);
    assert.ok(await reset.evaluate(n=>n===document.activeElement));
    if (which==='reset') {
      await reset.click();
      for(const size of [[480,320],[320,568],[390,844]]) await check('new',size);
      await tap('.end-confirm .btn-primary');
      await page.locator('.yard-frame').waitFor();
      const fresh = await read();
      assert.notEqual(fresh.seed,before.seed);
      assert.equal(fresh.day,1);
      assert.ok(fresh.checkpoints.every(p=>p.state.seed===fresh.seed));
      assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.endings'))),['finale.desk','orchard.bled']);
      return;
    }
    // The hedge itself isn't buildable. On touch, stop farther in where a trap will fit.
    const step = mobile ? 8 : 1;
    if (which==='plain') {
      await page.getByRole('button',{name:'Take the day again'}).click();
    } else {
      await tap('.traces-open');
      await page.locator('.traces-seek').fill(String(step));
      await tap('.traces-visit');
      await dialog.waitFor();
      assert.match(await dialog.innerText(),/07:00/);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      assert.equal(await page.locator('.traces-seek').inputValue(),String(step));
      assert.deepEqual(await read(),before);
      await tap('.traces-visit');
      for(const size of [[480,320],[320,568],base]) await check('confirm',size);
      await tap('.end-confirm .btn-primary');
    }
    await page.locator('.yard-frame').waitFor();
    await page.waitForTimeout(450);
    await shot('yard');
    const saved = await read();
    assert.equal(saved.phase,'day');
    assert.equal(saved.seed,morning.seed);
    assert.equal(saved.day,2);
    assert.equal(saved.shells,2);
    assert.equal(saved.hoursLeft,morning.hoursLeft);
    assert.deepEqual(saved.yard,morning.yard);
    assert.deepEqual(saved.inventory,morning.inventory);
    assert.deepEqual(saved.checkpoints.map(p=>p.moment),['morning']);
    assert.equal(saved.lastNight,morning.lastNight);
    const mark = page.locator('[data-footprints]');
    if (which==='plain') assert.equal(await mark.count(),0);
    else {
      assert.match(await page.locator('.info-card').innerText(),/essai précédent/);
      assert.equal(await page.locator('.topbar .required,.dev-card.inspected').count(),0);
      const expected = before.lastNight.tracks.find(t=>t.finish==='inside');
      assert.equal(await mark.getAttribute('data-footprints'),expected.type);
      const p=trackCell(expected.cells[step]);
      if (dev) {
        const {view,footprints} = await page.evaluate(()=>({view:window.__app.scene.view,footprints:window.__app.scene.footprints}));
        assert.deepEqual(footprints.track,expected);
        assert.equal(footprints.step,step);
        const point=project(view,p.x+.5,p.y+.5);
        assert.ok(point.x>310&&point.x<970&&point.y>110&&point.y<680);
      }
      let beforeClearing=saved;
      if (mobile) {
        const wanted=build(saved,'spikes',p.x,p.y);
        assert.equal(wanted.ok,true);
        await tap('.dev-card[title="2"]');
        const b=await page.locator('#game').boundingBox();
        // The circle is midway between the two panels on the 1280 × 720 stage.
        await page.touchscreen.tap(b.x+b.width*636/1280,b.y+b.height*382/720);
        await page.locator('.plan-done').waitFor();
        beforeClearing=await read();
        assert.deepEqual(beforeClearing.yard,wanted.value.yard);
        assert.deepEqual(beforeClearing.inventory,wanted.value.inventory);
        assert.equal(beforeClearing.hoursLeft,saved.hoursLeft-.5);
        await shot('placed');
      }
      await tap('[data-footprints]');
      assert.equal(await mark.count(),0);
      assert.deepEqual(await read(),beforeClearing);
    }
    return saved;
  } catch(e) { await shot('error'); throw e; }
  finally { await page.close(); }
}

async function recapSeries(page, check) {
  // Exercise art and controls of the other recaps in the same loaded game.
  await page.evaluate(async () => {
    const {EndScene}=await import('/src/scenes/end.ts');
    const {recordAfter}=await import('/src/core/finale.ts');
    const app=window.__app, original=app.state;
    window.recap = (fate,liftFailure) => {
      const song = fate==='song';
      const result={mode:'soft',mown:740,score:105,hits:32,best:21,perfect:12,full:true};
      const day=({horn:4,bitten:4,werewolves:6,outside:6,charred:5,song:7})[fate]??original.day;
      const state={...original,fate:song?null:fate,day,phase:song?'held':'lost'};
      if(['bled','throat','turned'].includes(fate))state.orchard='cut';
      if(fate==='bitten')state.shed='waiting';
      if(fate==='horn'||fate==='lift')state.where='garage';
      if(song){
        state.lastNight={...state.lastNight,night:7,survived:true};
        state.orchard='maimed';
        state.totals={kills:425,triggers:123,searches:27};
        state.radio={...state.radio,stage:'done',ending:'silence',call:{caller:'ham',secret:false,at:.3,phase:0,news:0,baker:null}};
      }
      app.state=state;
      const options={firstTime:true,liftFailure};
      if(song) options.song={result,record:recordAfter({mown:539,best:11,score:82},result)};
      app.swap(new EndScene(app,options));
    };
  });
  const cause = 'La sangle était trop tendue quand la caisse a buté.';
  await page.evaluate(message=>window.recap('lift',message),cause);
  const skip=page.locator('.ending-skip');
  await skip.focus();
  assert.ok(await page.locator('.end').isHidden());
  await page.keyboard.press('Space');
  await page.locator('.end-actions').waitFor();
  assert.ok(await page.locator('.end h1').evaluate(n=>n===document.activeElement));
  assert.equal(await page.locator('.lift-cause').innerText(),cause);
  for (const fate of ['lift','horn','charred','werewolves','outside','throat','turned','bled','bitten','song']) {
    await page.evaluate(fate=>window.recap(fate),fate);
    await page.locator('.end.stamped').waitFor();
    assert.equal(await page.locator('.lift-cause').count(),0,'no last gesture on a reloaded ending');
    await page.locator('.end').evaluate(n=>Promise.all(n.getAnimations({subtree:true}).map(a=>a.finished)));
    for(const size of [[320,568],[480,320],[390,844],[1280,720]]) {
      await check(fate,size);
      if(fate==='song') {
        const panel = page.locator('.end-details');
        await panel.evaluate(n=>{ n.scrollTop=n.scrollHeight; });
        const bottom=await page.locator('.end-arm').boundingBox();
        const bounds=await panel.boundingBox();
        assert.ok(bottom.y+bottom.height<=bounds.y+bounds.height+1,'all stats reachable');
        await panel.evaluate(n=>{ n.scrollTop=0; });
      }
    }
  }
}

try {
  const results={};
  for(const which of cases.split(',')){
    if (which==='recaps'&&!dev) continue;
    results[which]=await test(which);
    console.log(which,'OK');
  }
  if(results.plain && results.retry) assert.deepEqual(results.plain,results.retry,'both retries restore the same campaign');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
