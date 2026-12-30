// node --import tsx tools/opening-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { clockLabel, newCampaign } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4965, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[320,568],[360,640],[390,844],[480,320],[568,320],[740,360],[844,390],[640,480],
  [600,720],[768,1024],[820,600],[960,540],[1280,720],[1920,1080]];
const saveKey = 'putrid-swarm.save.v1';
const home = newCampaign(2616);
const saved = JSON.stringify({ ...home, hoursLeft: 9.5, where:'shed', checkpoints:[{ moment:'morning', state:home }] });

function issues(touch) {
  const bad = [], boxes = [];
  for (const n of document.querySelectorAll('.notice-card button, .title-desk button, .crt-volume output, .intro button, .reading .intro-transcript, .crt-note:not(:empty), .crt-confirm, .crt-version')) {
    if (!n.getClientRects().length || getComputedStyle(n).visibility === 'hidden') continue;
    const b = n.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    if (b.left<-.8 || b.top<-.8 || b.right>innerWidth+.8 || b.bottom>innerHeight+.8
        || (n.matches('button') && ((!n.contains(hit) && !n.disabled) || n.scrollWidth > n.clientWidth+1
          || (touch && (b.width<43.8 || b.height<43.8)))))
      bad.push([n.innerText.slice(0,35),b.toJSON(),hit?.className]);
    for (const [other,r] of boxes) {
      if (Math.min(b.right,r.right)-Math.max(b.left,r.left)>1 && Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1)
        bad.push([n.innerText.slice(0,20),'over',other.innerText.slice(0,20)]);
    }
    boxes.push([n,b]);
  }
  return bad;
}

async function tour(lang, touch) {
  const first = touch ? [390,844] : [1280,720];
  const sizes = touch ? layouts : [layouts[3], ...layouts.slice(-3)];
  const page = await browser.newPage({ locale:lang, hasTouch:touch, isMobile:touch, reducedMotion:touch?'reduce':'no-preference',
    viewport:{width:first[0],height:first[1]} });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(25000);
  const menu = id => '[data-menu-item="'+id+'"]';
  const tap = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const press = key => page.keyboard.press(key);
  const focus = () => page.evaluate(()=>document.activeElement?.dataset.menuItem);
  const ready = selector => page.locator(selector).waitFor({timeout:75000});
  const resize = async ([width,height]) => {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const assess = async (label, size) => {
    const bad = await page.evaluate(issues,touch);
    if (dir && (bad.length || [390,480,640,1280].includes(size[0])))
      await page.screenshot({path:dir+'/'+lang+size[0]+'-'+label+'.png'});
    if (bad.length) errors.push([lang,size,label,bad]);
  };
  const check = async label => {
    for (const size of sizes) { await resize(size); await assess(label,size); }
    await resize(first);
  };
  const boot = async () => {
    if (touch) await tap('.gate button');
    await ready(menu('start'));
    assert.equal(await page.locator('.notice').count(),0);
    await page.waitForTimeout(300);
  };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    if (touch) { await check('touch'); await tap('.gate button'); }
    await ready('.notice button');
    await page.waitForTimeout(300);
    await check('notice');
    if (touch) await tap('.notice button'); else await press('Enter');
    await ready(menu('start'));
    await page.waitForTimeout(300);
    await check('desk');
    assert.equal(await page.locator(menu('continue')).count(), 0, 'No continue without a save');
    assert.deepEqual(await page.locator('.menu button').evaluateAll(nodes=>nodes.map(b=>b.dataset.menuItem)),['start','options']);
    await tap(menu('options'));
    await ready('.crt-version');
    await check('options');
    await tap(menu('language'));
    assert.notEqual(await page.locator('html').getAttribute('lang'),lang);
    await tap(menu('language'));
    await page.locator(menu('music')).focus();
    const music=await page.locator(menu('music')).getAttribute('aria-pressed');
    await press('ArrowRight');
    assert.notEqual(await page.locator(menu('music')).getAttribute('aria-pressed'),music);
    assert.match(await page.locator(menu('music')).innerText(),lang==='fr'?/coupée$/i:/off$/i,'the music is feminine in French');
    await press('ArrowLeft');
    assert.equal(await page.locator(menu('music')).getAttribute('aria-pressed'),music);
    await tap(menu('volume'));
    assert.match(await page.locator('.crt-volume').innerText(),/75/);
    if (touch) await tap(menu('volume-up')); else await press('ArrowRight');
    assert.match(await page.locator('.crt-volume').innerText(),/100/);
    await press('Escape');
    assert.equal(await focus(),'options');
    await press('Home');
    assert.equal(await focus(),'start');
    await press('ArrowDown');
    assert.equal(await focus(),'options');
    if (touch) {
      const [x,y] = await page.locator('#game').evaluate(canvas=>{
        const b=canvas.getBoundingClientRect();
        return [b.x+b.width*867/1280,b.y+b.height*484/720];
      });
      await page.touchscreen.tap(x,y);
      await ready('.title-desk.off');
      await tap('.crt-return');
      assert(!await page.locator('.title-desk.off').count());
      await tap(menu('start'));
    } else { await press('ArrowUp'); await press('Enter'); }
    await ready('.intro-read');
    await page.waitForTimeout(580);
    await assess('news',first);
    if (touch) await tap('.intro-read');
    else { await page.locator('.intro-read').focus(); await press('Space'); }
    await ready('.intro.reading');
    await check('bulletin');
    assert((await page.locator('.intro-transcript').innerText()).length>200);
    await tap('.intro-transcript');
    assert(await page.locator('.intro.reading').count());
    if (touch) await tap('.intro-read'); else { await page.locator('.intro-read').focus(); await press('Enter'); }
    assert.equal(await page.locator('.intro.reading').count(),0);
    await page.waitForFunction(()=>document.querySelector('.intro .caption')?.innerText.length>12);
    await tap('.intro .skip');
    await ready('.intro[data-phase=smoke]');
    await assess('smoke',first);
    await tap('.intro .skip');
    await ready('.intro[data-phase=later]');
    await tap('.intro .skip');
    await ready('.yard-desk');
    assert.equal(await page.locator('#stage[data-opening]').count(),0);
    const seed = await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).seed, saveKey);
    await page.reload();
    await boot();
    await page.locator(menu('start')).dblclick();
    await tap(menu('continue'));
    await ready('.yard-desk');
    assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).seed, saveKey),seed);
    await page.evaluate(([key,raw])=>{
      localStorage.setItem(key,raw);
      localStorage.setItem('putrid-swarm.endings','["finale.dawn"]');
    },[saveKey,saved]);
    await page.reload();
    await boot();
    await ready(menu('rewind'));
    await press('Home');
    assert.equal(await focus(),'continue');
    assert((await page.locator('.crt-note').innerText()).includes(clockLabel(9.5)));
    await check('resume');
    await tap(menu('options'));
    await check('prefs');
    await tap(menu('back'));
    for (const size of sizes) {
      await resize(size);
      const b = await page.locator(menu('start')).boundingBox();
      await tap(menu('start'));
      await assess('confirm',size);
      const next = await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.dataset.menuItem,[b.x+b.width/2,b.y+b.height/2]);
      if (next !== 'keep') errors.push([lang,size,'second tap',next]);
      await tap(menu('keep'));
    }
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),saveKey),saved);
    await tap('.crt-endings');
    await ready('.ending-album[open]');
    await press('Escape');
    await ready(menu('start'));
    await tap(menu('credits'));
    await ready('.credits');
    console.log(lang, sizes.length, 'layouts, intro, volume, continue, save protection, album');
  } finally { await page.close(); }
}

try {
  await tour('fr',true);
  await tour('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
