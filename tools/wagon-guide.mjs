// Optional drawing references for art/raw/wagon_2d_turn_0.png ... _5.png.
// Run node tools/wagon-guide.mjs from the repository root. Only the six 2×2
// sheets in node_modules/wagon-guide are written. No runtime atlas is needed.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

// Each pair gives the original turn index and front-wheel steering in radians.
const sheets = [
  [[0, 0], [18, -.56], [26, 0], [36, 0]],
  [[3, -.25], [6, -.56], [9, -.56], [12, -.56]],
  [[15, -.56], [21, -.56], [24, -.46], [26, .485]],
  [[28, .48], [30, .475], [32, .38], [34, .22]],
  [[37, .10], [38, .17], [39, .23], [40, .29]],
  [[42, .15], [45, .12], [48, .06], [51, 0]],
];
const scratch = resolve('node_modules/wagon-guide');
await mkdir(scratch, { recursive: true });
const server = await createServer({
  cacheDir: resolve(scratch, '.vite'),
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
});
let browser;
try {
  await server.listen();
  browser = await launch();
  const page = await browser.newPage();
  await page.route('**/guide', r => r.fulfill({ contentType: 'text/html', body: '<title>Wagon</title>' }));
  // Use local tyre studies from bake-wagon-turn.py when present.
  for (const file of ['car_tyre.webp', 'car_wheel_faces.webp']) {
    const path = resolve(scratch, file);
    if (existsSync(path)) await page.route('**/assets/sprites/' + file, r => r.fulfill({ path }));
  }
  await page.goto(server.resolvedUrls.local[0] + 'guide');
  for (const [i, sheet] of sheets.entries()) {
    const png = await page.evaluate(async poses => {
      const { pose } = await import('/tools/wagon-paint.mjs');
      const canvas = document.createElement('canvas');
      canvas.width = 1488;
      canvas.height = 1248;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      for (const [j, [frame, steer]] of poses.entries()) {
        pose(ctx, 372 + 744 * (j % 2), 465 + 624 * Math.floor(j / 2), 522, frame, steer);
      }
      return canvas.toDataURL().split(',')[1];
    }, sheet);
    await writeFile(resolve(scratch, 'guide' + i + '.png'), Buffer.from(png, 'base64'));
  }
  console.log('Wagon guides in', scratch);
} finally {
  await browser?.close();
  await server.close();
}
