// Export the four independent, full-height paintings on each sheet.
// node tools/search-views.mjs [sheet ...] from the repository root.
import { readFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const sheets = JSON.parse(await readFile('tools/search-views.json', 'utf8'));
const dest = 'src/assets/search-views';
await mkdir(dest, { recursive: true });
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(sheets)) {
  const keys = sheets[name];
  if (!keys || keys.length !== 4) throw Error('Expected four views in ' + name);
  const source = sharp(`art/raw/search-views/${name}.png`);
  const { width, height } = await source.metadata();
  if (width * 2 !== height * 3) throw Error('Expected a 3:2 sheet for ' + name);
  const cell = width / 4;
  // Leave the narrow ink seams on the sheet, outside the playable frames.
  const bleed = Math.round(cell * .024);
  for (const [i, key] of keys.entries()) {
    // The siren's box has a painting of its own: tools/siren-box.py cuts its view from it.
    if (key === 'townhall.siren') continue;
    await source.clone().extract({ left: cell * i + bleed, top: 0, width: cell - bleed * 2, height })
      .resize(304).webp({ quality: 82, effort: 6 }).toFile(`${dest}/${key}.webp`);
  }
  console.log(name, keys.join(' '));
}
