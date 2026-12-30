import { expect, it, vi } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { TAPE_NIGHT } from '../src/core/tape';
import { LOCATION_IDS } from '../src/core/types';
import { drawOpened, drawPaper, drawPile, warmSearched } from '../src/scenes/searched';

vi.stubGlobal('Image', class { src = ''; naturalWidth = 1; decode = () => Promise.reject(new Error('not there')); });
vi.stubGlobal('Path2D', class {});

function brush() {
  const drawn = new Set<string>(), cut: number[] = [];
  const nothing = () => undefined;
  const c = { globalAlpha: 1, save: nothing, restore: nothing, translate: nothing, transform: nothing, clip: nothing,
    drawImage: (picture: { src: string }, left: number) => { drawn.add(picture.src.replace(/^.*\/|\.webp.*$/g, '')); cut.push(left); } };
  return { c: c as unknown as CanvasRenderingContext2D, drawn, cut };
}

it('paints what the search of eight spots leaves behind, each still searched in its place', () => {
  const painted = LOCATION_IDS.flatMap(id => LOCATIONS[id].spots.flatMap(({ key }) => {
    const { c, drawn } = brush();
    drawPile(c, id, key, 0);
    drawOpened(c, id, key, 7, 0, 1);
    return [...drawn].map(picture => `${id}/${key} ${picture}`);
  }));
  expect(painted.sort()).toEqual(['garage/toolchest searched-toolchest', 'hardware/timber searched-timber', 'police/desk searched-desk',
    'post/cage searched-cage', 'post/parcels searched-parcel', 'shed/drawers searched-drawer', 'townhall/boards searched-boards', 'townhall/sideboard searched-sideboard']);
});

it('keeps every drawer and the parcel shut until their search is made', () => {
  const { c, drawn } = brush();
  for (const id of LOCATION_IDS) for (const { key } of LOCATIONS[id].spots) drawOpened(c, id, key, 7, 0, 0);
  expect(drawn.size).toBe(0);
});

it('leaves the parcel shut on the day the slip and the sleeve lie on its lid', () => {
  const { c, drawn } = brush();
  drawOpened(c, 'post', 'parcels', TAPE_NIGHT, 0, 1);
  expect(drawn.size).toBe(0);
});

it('leaves one torn paper in each place, and never the same one twice', () => {
  const papers = LOCATION_IDS.map(id => {
    const { c, drawn, cut } = brush();
    for (const { key } of LOCATIONS[id].spots) drawPaper(c, id, key, 0, 1);
    expect([...drawn], id).toEqual(['searched-papers']);
    expect(cut, id).toHaveLength(1);
    return cut[0];
  });
  expect(new Set(papers).size).toBe(LOCATION_IDS.length);
});

it('does not hold a place back for a picture that cannot be had', async () => {
  await expect(warmSearched('shed')).resolves.toBeUndefined();
});
