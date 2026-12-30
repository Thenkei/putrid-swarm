// node --import tsx tools/notebook-check.mjs [dev | URL | extracted game] [screenshots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'touch,mouse,week,full'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path==='dev' ? await createServer({ server: { host, port: 4965, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[320,568],[360,640],[390,844],[480,320],[568,320],[740,360],[844,390],[640,480],[768,1024],[821,491],[960,540],[1280,720]];
const saveKey = 'putrid-swarm.save.v1';
const base = { ...newCampaign(2616), journal: [{ id:'opening', day:1, night:false }] };
const fixtures = {
  story: { ...base, day:2, flags:{ 'road:asked':1, 'epic.found.dial':1, 'epic.garageTracing':1 },
    locations:{ ...base.locations, shed:{...base.locations.shed,covered:[0]}, hardware:{...base.locations.hardware,covered:[0]} },
    checkpoints:[{ moment:'morning', state:base }] },
  week: { ...base, day:7, hoursLeft:2, flags:{ 'road:mail':1, 'road:asked':1, 'epic.found.dial':1,
    'epic.found.rope':1, 'epic.found.table':1, 'epic.found.cone':1 },
    journal:['found.cone','opening','road:mail','road:asked','found.dial','found.rope','refuge.pillow','found.table']
      .map((id,day)=>({id,day,night:day===4})) },
};

function issues() {
  const book = document.querySelector('.field-notebook');
  const viewer = book.querySelector('.notebook-viewer[open]');
  const nodes = viewer ? viewer.querySelectorAll('footer button, .notebook-detail') : book.querySelectorAll(
    '.notebook-close,.notebook-lookup,.notebook-index button[aria-pressed=true],.notebook-write,.notebook-query,.notebook-filters button');
  const bad = [];
  for (const n of nodes) {
    if (!n.getClientRects().length) continue;
    const b = n.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    if (!n.contains(hit) || b.left<-1 || b.top<-1 || b.right>innerWidth+1 || b.bottom>innerHeight+1
        || b.width<43.8 || b.height<43.8 || (n.matches('button') && n.scrollWidth > n.clientWidth+1))
      bad.push([n.innerText, b.toJSON(),hit?.className]);
  }
  for(const n of book.querySelectorAll('.notebook-leaf:not(.notebook-outgoing), .notebook-catalog, .notebook-results, textarea')) {
    if(n.scrollWidth>n.clientWidth+1 || (n.matches('textarea') && n.scrollHeight>n.clientHeight+1)) bad.push([n.className,n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight]);
  }
  return bad;
}

async function play(which) {
  const touch = which !== 'mouse', week = which === 'week', lang = which === 'mouse' ? 'en' : 'fr';
  const home = touch ? {width:390,height:844} : {width:1280,height:720};
  const page = await browser.newPage({ viewport:home, hasTouch:touch, isMobile:touch, locale:lang,
    reducedMotion:touch?'reduce':'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15500);
  page.setDefaultNavigationTimeout(90000);
  const tap = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if (dir) await page.screenshot({path:dir+'/'+which+'-'+label+'.png'}); };
  const read = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)), saveKey);
  const press = key => page.keyboard.press(key);
  const see = q => page.locator(q).waitFor();
  const entry = '.notebook-leaf:not(.notebook-outgoing) ';
  const day = () => page.locator('.notebook-index button[aria-pressed=true]').getAttribute('data-day');
  const lookup = '.notebook-lookup', write = '.notebook-write', close = '.notebook-close', shelf = '.notebook-shelf';
  const search = page.locator('.notebook-query');
  const query = '.notebook-results button';
  const note = page.locator(entry+'textarea').first();
  const text = 'Gérard avant 14 h, les clefs, penser à la corde au verger. '.repeat(5)+'fin du message';
  const check = async label => {
    for(const [width,height] of layouts) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const bad = await page.evaluate(issues);
      if (bad.length || [320,390,480,1280].includes(width)) await shot(label+'-'+width);
      assert.deepEqual(bad,[],label+' '+width+' '+JSON.stringify(bad));
    }
    await page.setViewportSize(home);
  };
  const resume = async () => {
    if(touch) await tap('.gate button');
    await tap('[data-menu-item=continue]');
    await tap(shelf);
    await see('.field-notebook[open]');
    await page.evaluate(()=>document.fonts.ready);
    if(!touch) await page.locator('.field-notebook').evaluate(dialog=>Promise.all(
      dialog.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));
  };
  await page.addInitScript(({initial,lang})=>{
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded','1');
    const data={warned:1,coach:1,sound:'off',lang,'save.v1':JSON.stringify(initial)};
    for(const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{initial:week?fixtures.week:fixtures.story, lang});
  try {
    await page.goto(url);
    await resume();
    const initial = await read();
    if(week) {
      assert.equal(await day(),'7');
      await check('page');
      await tap(lookup);
      await check('index');
      await tap('[data-kind=pictures]');
      await see('.notebook-gallery .notebook-result:first-child figure');
      await check('pictures');
      await tap('[data-kind=all]');
      await search.fill('nuit ENCOCHE');
      assert.equal(await page.locator(query).count(),1);
      await tap(query);
      assert.equal(await day(),'4');
      await see('.notebook-match[data-entry="found.dial"]');
      await tap(lookup);
      assert.equal(await search.inputValue(),'nuit ENCOCHE');
      await search.fill('sans date');
      await tap(query);
      assert.equal(await day(),'0');
      await tap(write);
      assert.equal(await day(),'7');
      await note.fill(text);
      await check('ink');
      await tap(close);
      assert.equal((await read()).journal.at(-1).words,text);
      return;
    }
    await see('.outing-notes');
    await shot('leads');
    const folded='.outing-notes [data-entry="trip.2"]';
    assert.ok(!(await page.locator(folded).isVisible()));
    assert.equal(await page.locator('.outing-notes [data-entry]:visible').count(),2);
    await tap('.notebook-more');
    await see(folded);
    await tap('.notebook-more');
    await tap(lookup);
    await tap(query+'[data-line="trip.2"]');
    await see(folded+'.notebook-match');
    assert.equal(await page.locator('.notebook-more').getAttribute('aria-expanded'),'true');
    assert.deepEqual(await read(),initial);
    await shot('unfolded');
    if(touch) await tap(lookup);
    else {
      await press('/');
      await see('.notebook-query:focus');
      await press('ArrowDown');
      await see(query+':first-child:focus');
      await press('ArrowUp');
      await see('.notebook-query:focus');
      await press('Escape');
      await press('Control+f');
      await see('.notebook-query:focus');
    }
    await tap('.notebook-query');
    await see('.notebook-query:focus');
    await search.fill('gerard');
    await tap(query+'[data-line="road:asked"]');
    await see('.notebook-match[data-entry="road:asked"]');
    await tap(lookup);
    await search.fill('');
    await tap('[data-kind=pictures]');
    assert.equal(await page.locator(query).count(),2);
    await see('.notebook-gallery .notebook-result canvas');
    await see('.notebook-gallery .notebook-result .notebook-crop img');
    await shot('gallery');
    if(!touch) {
      await press('Control+f');
      await press('ArrowDown');
      await press('ArrowRight');
      await see(query+':nth-child(2):focus');
      await press('ArrowLeft');
      await see(query+':first-child:focus');
    }
    for(const id of ['found.dial','garage.tracing.0']) {
      await tap(query+'[data-line="'+id+'"]');
      const loupe=entry+'[data-entry="'+id+'"] .notebook-loupe';
      await tap(loupe);
      await see('.notebook-viewer[open]');
      const detail=page.locator('.notebook-detail');
      const size=await detail.locator('canvas').evaluate(n=>[n.width,n.height]);
      if(id==='found.dial') {
        const original=await page.locator(entry+'[data-entry="found.dial"] img').evaluate(n=>[n.naturalWidth,n.naturalHeight]);
        assert.deepEqual(size,[Math.round(original[0]*.16),Math.round(original[1]*.19)]);
        if(touch) await check('zoom');
      } else assert.deepEqual(size,[1440,520]);
      if(touch) await detail.tap(); else await press('=');
      assert.equal(await detail.getAttribute('data-zoom'),'2');
      await shot(id+'-zoom');
      if(!touch) {
        const b=await detail.boundingBox();
        const point=[b.x+b.width/2,b.y+b.height/2];
        const before=await detail.evaluate(n=>n.scrollLeft);
        await page.mouse.move(...point);
        await page.mouse.down();
        await page.mouse.move(point[0]-75,point[1],{steps:6});
        await page.mouse.up();
        assert.ok(await detail.evaluate(n=>n.scrollLeft)>before+65, 'drag moves the enlarged picture');
        assert.equal(await detail.getAttribute('data-zoom'),'2','dragging does not also zoom');
      }
      await press('0');
      assert.equal(await detail.getAttribute('data-zoom'),'1');
      await press('Escape');
      await see(loupe+':focus');
      await tap(lookup);
      await see('[data-kind=pictures][aria-pressed=true]');
    }
    assert.deepEqual(await read(),initial);
    await tap('[data-kind=ink]');
    assert.equal(await page.locator(query).count(),0);
    await tap(write);
    await note.fill(text);
    await press('ArrowLeft');
    assert.equal(await day(),'2');
    await tap(close);
    assert.equal((await read()).journal.at(-1).words,text);

    await page.reload();
    await resume();
    await tap(lookup);
    await tap('[data-kind=ink]');
    await search.fill('fin du message');
    await tap(query);
    assert.equal(await note.inputValue(), text);
    await tap(entry+'textarea');
    await see(entry+'textarea:focus');
    await note.fill('14 h chez Gérard');
    await tap(close);
    await tap('.topbar .icon-btn');
    await tap('[data-menu-item=rewind]');
    await tap('.rewind-list [data-day="1"][data-moment=morning]');
    await tap('.rewind-sheet .btn-primary');
    await tap(shelf);
    assert.equal(await day(),'1');
    await tap(lookup);
    await tap('[data-kind=pictures]');
    assert.equal(await page.locator(query).count(),0);
    await tap('[data-kind=ink]');
    await tap(query);
    assert.equal(await note.inputValue(),'14 h chez Gérard');
    assert.equal(await day(),'2');
    await note.fill('');
    await tap(lookup);
    assert.equal(await page.locator(query).count(),0);
    await press('Escape');
    await see('.field-notebook[open]');
    await tap('.notebook-index [data-day="1"]');
    const before = await read();
    assert.ok(!before.journal.some(line=>line.words!==undefined));
    await tap('.notebook-trip[data-place=shed]');
    await see('[data-pin=shed][aria-pressed=true]');
    await see('.map-actions .btn-primary:enabled');
    assert.deepEqual(await read(),before,'Looking up a destination must not leave the yard');
    await page.waitForTimeout(500);
    await shot('trip');
    await tap('.pin.home');
    await see('.yard-desk .topbar');
    assert.equal((await read()).hoursLeft,before.hoursLeft);
  } finally { await page.close(); }
}

// The last day's notebook, every find in it, with the mouse in a window of the stage's size and in a larger one.
async function playFull(viewport) {
  const found = ['dial','latch','hob','table','tongs','paper','signature','rewind','ashtray','shade','coat'].map(id=>'found.'+id);
  const state = { ...base, day:7, hoursLeft:2, flags:{ 'road:asked':1, 'epic.garageTracing':3, ...Object.fromEntries(found.map(id=>['epic.'+id,1])) },
    journal:['opening','road:asked','garage.tracing.0','garage.tracing.1',...found].map((id,i)=>({id,day:1+i%7,night:false})) };
  // With the motion on: it is the cover, lifted as the notebook opens, that gave the book something to slide by.
  const page = await browser.newPage({ viewport, locale:'fr', reducedMotion:'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15500);
  page.setDefaultNavigationTimeout(90000);
  const book = page.locator('.field-notebook[open]'), field = page.locator('.notebook-query'), bad = [];
  const shot = async label => { if (dir) await page.screenshot({path:dir+'/full-'+viewport.width+'-'+label+'.png'}); };
  await page.addInitScript(state=>{
    const data={warned:1,coach:1,sound:'off',lang:'fr','save.v1':JSON.stringify(state)};
    for(const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },state);
  try {
    await page.goto(url);
    await page.locator('[data-menu-item=continue]').click();
    const open = async () => {
      await page.locator('.notebook-shelf').click();
      await book.waitFor();
      await book.evaluate(n=>Promise.all(n.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
    };
    await open();
    // The writing field takes the focus at the foot of the page: the book stays where it lies, its cover and its tabs in sight.
    await page.locator('.notebook-write').click();
    await page.locator('.notebook-leaf:not(.notebook-outgoing) textarea:focus').waitFor();
    await page.waitForTimeout(300);
    const slid = await book.evaluate(n=>n.scrollTop);
    if (slid) bad.push('the book slides up by '+slid+' as the writing starts');
    await shot('write');
    // Whoever opens the index types at once. No letter is a shortcut in there, the one that shuts the notebook least of all.
    await page.locator('.notebook-lookup').click();
    await page.keyboard.type('nuit');
    await page.waitForTimeout(300);
    if (!await book.count()) {
      bad.push('a letter typed in the index shuts the notebook');
      await open();
      await page.locator('.notebook-lookup').click();
    } else if (await field.inputValue()!=='nuit') bad.push('the index took '+JSON.stringify(await field.inputValue())+' for nuit');
    await field.fill('');
    // As many pictures as there are, each one whole: the list scrolls, its rows do not shrink into one another.
    await page.locator('[data-kind=pictures]').click();
    await page.locator('.notebook-gallery .notebook-result').nth(8).waitFor();
    await page.waitForTimeout(300);
    const covered = await page.locator('.notebook-gallery .notebook-result').evaluateAll(cards=>{
      const boxes=cards.map(card=>card.getBoundingClientRect());
      return cards.filter((_,i)=>boxes.some((b,j)=>j>i&&b.top<boxes[i].bottom-1&&b.bottom>boxes[i].top+1&&b.left<boxes[i].right-1&&b.right>boxes[i].left+1)).length;
    });
    if (covered) bad.push(covered+' pictures of the index covered by the next row');
    await shot('pictures');
    assert.deepEqual(bad,[],viewport.width+' '+bad.join('; '));
  } finally { await page.close(); }
}

try {
  for (const which of cases.split(',')) {
    if (which==='full') for (const viewport of [{width:1280,height:720},{width:1920,height:1080}]) await playFull(viewport);
    else await play(which);
    assert.deepEqual(errors,[]);
    console.log(which+' notebook OK');
  }
} finally { await browser.close(); await server?.close(); }
