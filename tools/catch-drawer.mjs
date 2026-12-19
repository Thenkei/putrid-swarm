/** Catches the till's drawer on both of its good jumps, as a steady hand would. */
export async function catchTwice(page) {
  for (let i = 0; i < 2; i++) await page.evaluate(() => new Promise((resolve, reject) => {
    const started = performance.now();
    const tick = () => {
      const needle = document.querySelector('.catch-needle'), band = document.querySelector('.catch-band'), grab = document.querySelector('.catch-action');
      if (!needle || !band || !grab) return reject(new Error('no catch track'));
      const at = parseFloat(needle.style.getPropertyValue('--needle')) / 100;
      const start = parseFloat(band.style.getPropertyValue('--band-start')) / 100, size = parseFloat(band.style.getPropertyValue('--band-size')) / 100;
      if (at > start + size * .3 && at < start + size * .7) { grab.click(); return resolve(); }
      if (performance.now() - started > 20000) return reject(new Error('the drawer never came by'));
      requestAnimationFrame(tick);
    };
    tick();
  }));
}
