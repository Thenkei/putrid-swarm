// node tools/search-street.mjs from the repository root.
// One three-frame sheet per street. Cut at the actual wooden dividers,
// then pack equal 2:1 panels so the CSS steps never show a neighbouring frame.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const dest = 'src/assets/search-street';
const source = name => sharp(`art/raw/search-street/${name}.png`);
const width = 560;
const height = width / 2;
const encode = (image, name) => image.webp({ quality: 83, effort: 6 }).toFile(`${dest}/${name}.webp`);

await mkdir(dest, { recursive: true });
for (const name of ['shed', 'garage', 'grocery', 'post', 'police', 'townhall']) {
  const edges = [0, 512, name === 'shed' ? 992 : 1024, 1536];
  const frames = [];
  for (let i = 0; i < 3; i++) {
    const input = await source(name)
      .extract({ left: 0, top: edges[i], width: 1024, height: edges[i + 1] - edges[i] })
      .resize(width, height, { fit: 'cover' }).toBuffer();
    frames.push({ input, left: 0, top: i * height });
  }
  await encode(sharp({ create: { width, height: 3 * height, channels: 3, background: '#170f0b' } }).composite(frames), name);
}
await encode(source('lure').resize(width, height), 'lure');
