// Run against a fresh Vite dev server: node tools/yard-gestures-check.mjs URL [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const browser = await launch();
try {
  for (const [lang, width, height, phone] of [['fr', 1280, 720, false], ['fr', 390, 844, true], ['en', 844, 390, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(lang => {
      for (const [k,v] of Object.entries({ lang, coach:'1', warned:'1', sound:'off' })) localStorage.setItem('putrid-swarm.' + k, v);
    }, lang);
    await page.goto(url);
    if (phone) await page.locator('.gate button').click();
    await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout:90000 });
    const overview = await page.evaluate(async () => {
      const { newGame } = await import('/src/core/game.ts');
      const { DayScene } = await import('/src/scenes/day.ts');
      const a = window.__app, day = newGame(11);
      a.state = { ...day, day: 2, yard: { ...day.yard, devices: [] } };
      a.swap(new DayScene(a));
      await document.fonts.ready;
      return a.scene.view;
    });
    const press = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
    const shot = async name => { if (dir) await page.screenshot({path:dir + '/' + width + '-' + name + '.png'}); };
    const view = () => page.evaluate(() => window.__app.scene.view);
    const hand = () => page.evaluate(() => {
      const { state, scene } = window.__app;
      return [scene.mode, scene.facing, scene.rot, scene.showRoutes, state.inventory, state.hoursLeft, state.yard];
    });
    const ground = (x, y) => page.evaluate(async ([x, y]) => {
      const { unproject } = await import('/src/render/projection.ts');
      return unproject(window.__app.scene.view, x, y);
    }, [x, y]);
    const aligned = (a,b) => assert.ok(Math.hypot(a.gx - b.gx, a.gy - b.gy) < .02, JSON.stringify({a,b}));
    await press('.dev-card:first-of-type');
    const routes = (await hand())[3];
    await press('.view-tools [aria-pressed]');
    if (phone) await press('.yard-turn');
    else await page.keyboard.press('f');
    await shot('build');
    const before = await hand();
    assert.equal(before[0].type, 'fence');
    assert.equal(before[1], 3); // Palisade clockwise from facing 0.
    assert.equal(before[3], !routes);
    for (const box of await page.locator('.view-tools button:visible').evaluateAll(nodes => nodes.map(n => {
      const r = n.getBoundingClientRect();
      return [r.left, r.right, r.height, n.scrollWidth - n.clientWidth];
    }))) {
      assert.ok(box[0] >= 0 && box[1] <= width && box[3] <= 1, JSON.stringify({width,box}));
      if (width < height) assert.ok(box[2] >= 43, JSON.stringify({width,box}));
    }
    await press(width < height ? '.yard-help' : '.guide-toggle');
    await page.waitForTimeout(180); // Let the browser's tap highlight fade.
    await shot('guide');
    await page.keyboard.press('Equal');
    assert.deepEqual(await view(), overview);
    await page.keyboard.press('Home');
    assert.deepEqual(await view(), overview);
    const guide = page.locator('.yard-guide-sheet');
    assert.match(await guide.innerText(), phone ? /Deux doigts|Two fingers/ : /Origine/);
    assert.ok(await guide.evaluate(g => {
      const r = g.getBoundingClientRect(), body = g.querySelector('.yard-guide-sections');
      return r.top >= 0 && r.bottom <= innerHeight && body.scrollWidth <= body.clientWidth + 1;
    }), 'Guide inside screen ' + width);
    await press('.yard-guide-sheet button');
    assert.deepEqual(await hand(), before);

    if (phone) {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints});
      const rect = await page.locator('#game').boundingBox();
      const finger = (id,x,y) => ({id, x:rect.x+x*rect.width/1280, y:rect.y+y*rect.height/720});
      for (const rot of [0,1]) {
        if (rot) await press('.view-tools button:first-child');
        const original = await hand(), center = await ground(750, 380);
        const first = finger(1,650,380), second = finger(2,850,380);
        await touch('touchStart', first);
        await touch('touchMove', {...first, x:first.x + 1});
        assert.deepEqual(await hand(), original, 'Finger jitter before a pinch');
        await touch('touchMove', first);
        await touch('touchStart', first, second);
        const left = finger(1,570,350), right = finger(2,890,350);
        await touch('touchMove', left, right);
        const after = await view();
        assert.ok(Math.abs(after.zoom - overview.zoom * 1.6) < .005, JSON.stringify({width,rot,after}));
        aligned(center, await ground(730,350));
        await shot('pinch' + rot);
        // Release either finger first, drag the survivor and then tap the toolbar.
        await touch('touchEnd', rot ? left : right);
        await touch('touchMove', rot ? finger(1,530,320) : finger(2,935,320));
        await touch('touchEnd');
        assert.deepEqual(await view(), after);
        assert.deepEqual(await hand(), original);
        await press('.yard-recenter');
        assert.deepEqual(await view(), {...overview,rot});
        assert.deepEqual(await hand(), original);
      }
      // Both fingers move the same distance. The browser reports them one after the other.
      // A transient span change at either zoom limit must not change the final scale.
      for (const limit of [.62, 1.5]) {
        await page.evaluate(zoom => Object.assign(window.__app.scene,{zoom}), limit);
        const point = await ground(750, 370);
        const a = finger(1,650,370), b = finger(2,850,370);
        const dx = limit < 1 ? 40 : -40;
        await touch('touchStart', a);
        await touch('touchStart', a, b);
        await touch('touchMove', finger(1,650+dx,370), b);
        await touch('touchMove', finger(1,650+dx,370), finger(2,850+dx,370));
        await touch('touchEnd');
        const v = await view();
        assert.ok(Math.abs(v.zoom-limit) < .001, JSON.stringify({limit,v}));
        aligned(point, await ground(750+dx,370));
        await press('.yard-recenter');
      }
      const note = page.locator('.info-card');
      const box = await note.boundingBox();
      if (width > height) {
        const original = await hand();
        await page.touchscreen.tap(box.x + box.width/2, box.y + box.height/2);
        assert.deepEqual(await hand(), original, 'A tap on the visible card cannot build through it');
        assert.ok(Math.abs((await note.boundingBox()).y - box.y) > 150, 'The note reveals the ground');
      } else {
        const toolbar = await page.locator('.view-tools').boundingBox();
        assert.ok(box.y >= toolbar.y + toolbar.height && box.y + box.height <= height, 'The card sits below the yard');
      }
      // A single tap still builds just one post. Pinching on that same post must neither
      // repair it nor dismantle it, even when the corresponding action is available.
      await page.evaluate(() => Object.assign(window.__app.scene, {cx:7.5, cy:16.5, zoom:1.18}));
      const plot = finger(1,780,382);
      await touch('touchStart', plot);
      await touch('touchEnd');
      assert.deepEqual((await hand())[6].devices.map(d => [d.type,d.x,d.y,d.facing]), [['fence',7,16,3]]);
      assert.equal(await note.locator('.plan-done .res').textContent(), '1');
      await shot('placed');
      for (const dismantle of [false,true]) {
        await page.evaluate(async () => {
          const { DayScene } = await import('/src/scenes/day.ts');
          const a = window.__app;
          const yard = a.state.yard;
          a.state = {...a.state, yard:{...yard,devices:yard.devices.map(d => ({...d,hp:1}))}};
          a.swap(new DayScene(a));
          Object.assign(a.scene,{cx:7.5,cy:16.5,zoom:1.18});
        });
        if (dismantle) await page.locator('.tool-row button').first().tap();
        const original = await hand();
        assert.equal(original[0].kind,dismantle ? 'dismantle' : 'idle');
        const py = await page.evaluate(() => {
          const scene = window.__app.scene;
          for(let y=367; y<=382; y++) {
            scene.updateHover({x:780,y,overCanvas:true,down:false});
            if (scene.hoverDevice && scene.quickRepair) return y;
          }
          return null;
        });
        assert.ok(py, 'A visible, damaged fence');
        const post = finger(1,780,py), other = finger(2,550,py);
        await touch('touchStart', post);
        await touch('touchStart', post, other);
        await touch('touchMove', post, finger(2,645,py));
        await touch('touchEnd');
        assert.ok((await view()).zoom < 1.18);
        assert.deepEqual(await hand(), original);
        await page.evaluate(() => Object.assign(window.__app.scene, {cx:7.5,cy:16.5,zoom:1.18}));
        await touch('touchStart', post);
        await touch('touchEnd');
        const devices = (await hand())[6].devices;
        assert.ok(dismantle ? !devices.length : devices[0].hp > 1, 'Single tap performs the action');
      }
      await cdp.detach();
    } else {
      await page.mouse.move(656, 366);
      const origin = await ground(656,366);
      await page.keyboard.press('Equal');
      assert.ok((await view()).zoom > overview.zoom);
      aligned(origin, await ground(656,366));
      await page.keyboard.press('Minus');
      aligned(origin, await ground(656,366));
      await page.keyboard.press('Digit0');
      assert.deepEqual(await view(), overview);
      await page.mouse.down({button:'right'});
      await page.mouse.move(720,394);
      await page.mouse.up({button:'right'});
      assert.notEqual((await view()).cx, overview.cx);
      await press('.yard-recenter');
      assert.deepEqual(await hand(), before);
      assert.deepEqual(await view(), overview);
      await page.keyboard.press('Digit2');
      await page.keyboard.press('NumpadAdd');
      await page.mouse.move(662,432);
      const trap = await hand();
      await page.mouse.down();
      await page.keyboard.press('Home');
      await page.mouse.up();
      assert.deepEqual(await hand(), trap);
      assert.deepEqual(await view(), overview);
    }
    assert.deepEqual(errors, []);
    console.log(lang, width, 'view, guide, rotation, zoom anchor and build safety OK');
    await page.close();
  }
} finally { await browser.close(); }
