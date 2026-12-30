// node --import tsx tools/week-book-check.mjs [dev | URL | built game directory] [captures] [--demo] [--lang=fr|en]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newGame, clockLabel, travelTo } from '../src/core/game.ts';
import { mechanicAtBench } from '../src/core/mechanic-hours.ts';
import { answerIncident, incidents, incidentIds, tonightPlan } from '../src/core/week.ts';
import { prepareWatch, approachCounts, watchFor } from '../src/core/watch.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4976,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
// The game is played on a computer: a small window, the usual screens, a large one.
const layouts = [[1024,640],[1366,768],[1920,1080],[1280,720]];
const only = process.argv.find(arg=>arg.startsWith('--lang='))?.slice(7);

function game(id, hoursLeft=12, stock={}, extra={}) {
  const base = newGame(57), day = incidents[id];
  const flags = {'week.version':1,['week.date.'+id]:day,...extra};
  if (day>=4) Object.assign(flags,{'week.date.visitor':1,'week.answer.visitor':2,'siren:night':day,'siren:approach':2});
  if (day===6) Object.assign(flags,{'week.date.fuse':4,'week.answer.fuse':1});
  const state = {...base,day,hoursLeft,flags,inventory:{...base.inventory,...stock}};
  if (id==='tracks') return prepareWatch(state,'wire','grange');
  if (id==='flood') return prepareWatch(state,'chimes','grange');
  return state;
}

try {
  // One language helps everybody, the other keeps what it finds.
  for (const [lang, helps] of [['fr',true],['en',false]].filter(([lang])=>!only || lang===only)) {
    const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
    page.setDefaultTimeout(60000);
    page.on('pageerror', e=>errors.push(e.message));
    page.on('response', r=>{if (r.status()>=400 && /week-(clues|repaired|gate)/.test(r.url())) errors.push(r.url())});
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({lang,coach:'1',sound:'off',warned:'1'})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    const press = q => page.locator(q).click();
    const shot = async name=>{ if(dir) await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'}); };
    const saved = () => page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    await page.goto(url);
    const resume = async s=>{
      if (s) await page.evaluate(s=>localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(s)),s);
      await page.reload();
      await press('[data-menu-item=continue]');
      // The notebook of the week is among the works of the House panel.
      await press('.yard-home');
      await page.locator('[data-incident]').waitFor();
      await page.evaluate(()=>document.fonts.ready);
    };
    // Where the card, its title and its photograph are: one page from the question to its outcome.
    const places = () => page.locator('.case-book').evaluate(book=>[book,...book.querySelectorAll('h2,.case-page .case-photo')]
      .map(node=>{ const {left,top,width,height}=node.getBoundingClientRect(); return [left,top,width,height].map(Math.round); }));
    const inspect = async id=>{
      await press('[data-incident='+id+']');
      assert.equal(await page.locator('.case-choice:visible').count(),0);
      if (id==='visitor') await shot('before');
      const opened=await places();
      await press('.week-picture');
      assert.equal(await page.locator('.case-choice:visible').count(),2);
      assert.deepEqual(await places(),opened,id+': the page moved when its photograph was examined');
    };
    const layout = async (id,width,height)=>{
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const issues = await page.locator('.case-book').evaluate(node=>{
        const bad = [], rect = el=>el.getBoundingClientRect();
        const frame = rect(node);
        if (node.scrollWidth>node.clientWidth+1) bad.push('horizontal overflow');
        for (const item of node.querySelectorAll('.week-close,.case-choice,.week-picture')) {
          const b = rect(item);
          if (b.height<44 || b.width<44 || b.bottom>frame.bottom+1 || b.top<frame.top ||
            !item.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))) bad.push(item.className+' '+b.bottom+' in '+frame.bottom);
        }
        return bad;
      });
      if (issues.length) {
        errors.push([lang,id,width,issues]);
        await shot('issue-'+id+'-'+width);
      }
    };
    const demo = process.argv.includes('--demo');
    for (const id of incidentIds) {
      if (demo && incidents[id]>2) continue;
      const answer=helps?'help':'keep';
      const state=game(id,id==='tow' && !helps ? 6 : 12);
      const next=answerIncident(state,id,answer);
      const [width,height]=[1280,720];
      await page.setViewportSize({width,height});
      await resume(state);
      const before=await saved();
      await inspect(id);
      await page.locator('.case-print').first().evaluate(async el=>{
        const image=new Image();
        image.src=getComputedStyle(el).backgroundImage.split('"')[1];
        await image.decode();
        if (image.naturalWidth!==1024 || image.naturalHeight!==1536) throw Error('Missing clues');
      });
      await shot(id);
      for (const [w,h] of layouts) await layout(id,w,h);
      if (id==='tracks') await shot('hedge');
      if (id==='parcel') {
        await page.keyboard.press('Escape');
        await page.locator('.case-book').waitFor({state:'detached'});
        assert.deepEqual(await saved(),before,'reading costs nothing');
        await inspect(id);
      }
      for (const pick of ['help','keep']) {
        const proposed=answerIncident(state,id,pick);
        const choice=page.locator('[data-answer='+pick+']');
        const text=await choice.innerText();
        if (id==='tow') {
          const actual=travelTo(proposed,'garage').value.state;
          assert.ok(text.includes(clockLabel(actual.hoursLeft)));
          assert.equal(/sur place|at his bench/i.test(text),mechanicAtBench(actual));
        }
        if (id==='fuse') {
          const delay = tonightPlan(state.day,proposed).waves[0].groups.find(g=>g.type==='dog').delay;
          assert.ok(text.includes(delay+' s'));
        }
        const rig=watchFor(state,state.day);
        if (rig) {
          const count = s=>approachCounts(s)(rig.sector,rig.kind);
          if (count(state) === count(proposed)) assert.equal(await choice.locator('.case-rig').count(),0);
          else assert.ok(text.includes(count(state)+' → '+count(proposed)),text);
        }
      }
      await page.setViewportSize({width,height});
      const asked=await places();
      if (id==='tow' && !helps) {
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.activeElement.dataset.answer),answer);
        await page.keyboard.press('Enter');
      } else await press('[data-answer='+answer+']');
      await page.locator('[data-entry='+id+']').waitFor();
      const committed=await saved();
      assert.equal(committed.flags['week.answer.'+id],helps?1:2);
      assert.equal(committed.hoursLeft,next.hoursLeft);
      assert.deepEqual(committed.inventory,next.inventory);
      assert.equal(await page.locator('.case-choice').count(),0);
      assert.ok((await page.locator('.case-book header').innerText()).includes(clockLabel(next.hoursLeft)));
      assert.deepEqual(await places(),asked,id+': the page moved when it was answered');
      // The photograph of what he mends or shuts shows it so, and only once he has done it.
      const mended=page.locator('.case-page .case-mended');
      assert.equal(await mended.count(),['tow','fuse','tracks'].includes(id)?1:0);
      if (await mended.count()) {
        await page.waitForFunction(shown=>getComputedStyle(document.querySelector('.case-page .case-mended')).opacity===shown,helps?'1':'0');
        await mended.evaluate(async (el,size)=>{
          const image=new Image();
          image.src=getComputedStyle(el).backgroundImage.split('"')[1];
          await image.decode();
          if (image.naturalWidth!==size || image.naturalHeight!==384) throw Error('Missing mended photographs');
        },id==='tracks'?512:1024);
        await shot(id+'-answered');
      }
      if (id==='flood') {
        await shot('notebook');
        await resume();
        await press('[data-incident=log]');
        assert.deepEqual(await page.locator('[data-entry]').evaluateAll(nodes=>nodes.map(el=>el.dataset.entry)),['flood','fuse','visitor']);
        assert.equal(await page.locator('.case-choice').count(),0);
        assert.equal(await page.locator('[data-entry=fuse] .case-mended').count(),1,'the notebook keeps the box as he left it');
      }
      await press('.week-close');
      await page.locator('[data-incident=log]').waitFor();
    }
    for (const [id,state,needle] of [
      ['visitor',game('visitor',.1),'9 min'],
      ['toll',game('toll',12,{wood:1}),'1 / 2'],
      ['parcel',game('parcel',12,{},{'road:mail':1}),lang==='fr'?'déjà connu':'already known'],
    ]) {
      if (demo && incidents[id]>2) continue;
      await page.setViewportSize({width:1280,height:720});
      await resume(state);
      await inspect(id);
      assert.ok((await page.locator('[data-answer=help]').innerText()).includes(needle),needle);
      assert.equal(await page.locator('[data-answer=help]').isDisabled(),id!=='parcel');
      await shot(id+'-limited');
      await press('[data-answer=keep]');
      assert.equal((await saved()).flags['week.answer.'+id],2);
    }
    await page.close();
    console.log(lang,'week decisions, costs, notebook and window sizes checked');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
