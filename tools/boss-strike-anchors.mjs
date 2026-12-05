#!/usr/bin/env node
// The picture the Mechanic's blow starts on is not a painting: it is his `x` painting with the hoist overlay of
// src/render/mob-signatures.ts at full pull (the load hauled up, the chain taut), which is what the game shows at
// the end of his wind-up. This draws it through that very function, at the painting's own resolution and before
// the mirror the game applies, centred on a canvas MARGIN px wider on every side, for tools/boss-strikes.py.
// The Factrice's arrival ends on her `x` painting (the parcel thrust out) with the registered letter, which tools/boss-acts.py
// paints her stop toward: that is drawn through drawEnemy itself, as the close-up draws it once she has stopped,
// at the size of the acts' cels (STANDING px tall), with its ground point and that size in a .json beside it.
//   PS_URL=http://localhost:<port>/ node tools/boss-strike-anchors.mjs     (with `npx vite --port <port>` running)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'art', 'refs', 'strike-anchors');
const URL = process.env.PS_URL ?? 'http://localhost:5173/';
export const MARGIN = 100;
mkdirSync(OUT, { recursive: true });

const browser = await launch();
try {
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('putrid-swarm.warned', '1'));
  await page.goto(URL);
  const images = await page.evaluate(async (margin) => {
    const { drawHoist } = await import('/src/render/mob-signatures.ts');
    const result = {};
    for (const view of ['front', 'back']) {
      const img = new Image();
      img.src = `/assets/sprites/boss_mechanic_${view}_x.webp`;
      await img.decode();
      const w = img.naturalWidth, h = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w + 2 * margin;
      canvas.height = h + 2 * margin;
      const ctx = canvas.getContext('2d');
      ctx.translate(margin + w / 2, margin + h);
      drawHoist(ctx, view === 'front', w, h, { kind: 'hoist', time: 1, force: 1 }, () => ctx.drawImage(img, -w / 2, -h, w, h));
      result[view] = canvas.toDataURL('image/png');
    }
    return result;
  }, MARGIN);
  // Long after her stop (`age`), so the close-up holds the picture its painted stop ends on (src/render/infected.ts,
  // paintedArrival): run it again after a repaint of that stop, then bake again.
  const letters = await page.evaluate(async (standing) => {
    const assets = await import('/src/engine/assets.ts');
    if (!assets.sprite('boss_mail_front_a')) await assets.loadAssets(() => {});
    const { drawEnemy } = await import('/src/render/infected.ts');
    const { ENEMIES } = await import('/src/core/data/enemies.ts');
    const { project } = await import('/src/render/projection.ts');
    const result = {};
    for (const [view, fy] of [['front', 1], ['back', -1]]) {
      const def = ENEMIES.mail;
      const e = { id: 5, type: 'mail', def, x: 9, y: 11, fx: 0, fy, hp: def.hp, target: 'portail', action: 'idle', crawlLog: null, crawlDepth: 0,
        travel: 0, moveSpeed: def.speed, actionSeconds: 0, blowRecovery: 0, gripTarget: null, nettedFor: 0, stunnedFor: 0, hasteFor: 0,
        lureFor: 0, lureDevice: null, lit: false, shielded: false, windup: 0, cooldown: 1, hitFlash: 0, offsetX: 0, offsetY: 0,
        trampled: new Set(), boss: null, alive: true };
      const canvas = document.createElement('canvas');
      canvas.width = 700; canvas.height = 420;
      const ctx = canvas.getContext('2d');
      const draw = ctx.drawImage.bind(ctx);
      let calls = 0;
      // The first blit is the contact shadow on the ground, which is not the painting.
      ctx.drawImage = (...args) => (calls++ === 0 ? undefined : draw(...args));
      const view_ = { rot: 0, zoom: standing / 76, cx: 9, cy: 11, x: 0, y: 0, w: 700, h: 420 };
      const entrance = { id: 5, walking: false, bracing: 1, age: 9, gesture: { kind: 'registered', time: .62, force: 1 } };
      drawEnemy(ctx, view_, { time: 3, night: false, devices: [], entrance }, e);
      const p = project(view_, 9, 11);
      result[view] = { url: canvas.toDataURL('image/png'), x: p.x, y: p.y + 3 * view_.zoom, standing };
    }
    return result;
  }, 220);
  for (const [view, { url, ...meta }] of Object.entries(letters)) {
    const path = join(OUT, `mail_${view}_registered.png`);
    writeFileSync(path, Buffer.from(url.split(',')[1], 'base64'));
    writeFileSync(path.replace(/\.png$/, '.json'), JSON.stringify(meta) + '\n');
    console.log(`✓ ${path.slice(ROOT.length + 1)}`);
  }
  for (const [view, url] of Object.entries(images)) {
    const path = join(OUT, `mechanic_${view}_hoist.png`);
    writeFileSync(path, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`✓ ${path.slice(ROOT.length + 1)}`);
  }
} finally {
  await browser.close();
}
