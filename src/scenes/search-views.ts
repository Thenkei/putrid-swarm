import { LOCATION_IDS } from '../core/types';

// Register URLs only. A campaign visit loads just the painting in front of Hugo.
const portraits = import.meta.glob<string>('../assets/search-views/*.webp', { eager: true, import: 'default', query: '?url' });

// Keep the object in the short, wide crop used on phones and in the practice list.
const focus: Readonly<Record<string, number>> = {
  'shed.parcel-cache': 65, 'garage.workbench': 56, 'garage.storeroom': 38,
  'hardware.counter': 61, 'grocery.batteries': 56, 'grocery.trolley': 35,
  'post.sacks': 61, 'police.cell': 58, 'townhall.sideboard': 65, 'townhall.leaflets': 63,
};

export function placeOf(plate: string) {
  return LOCATION_IDS.find(id => plate === 'plate_loc_' + id || plate.startsWith('plate_loc_' + id + '_'));
}

export function searchView(plate: string, key: string): { src: string; position: string } | undefined {
  const place = placeOf(plate);
  if (!place) return;
  const spot = place + '.' + key;
  const src = portraits[`../assets/search-views/${spot}.webp`];
  if (src) return { src, position: `center ${focus[spot] ?? 50}%` };
}

let warm: HTMLImageElement | null = null;
/** Paints the close-up in advance as the pointer comes to its spot: the search then opens on a finished picture. */
export function warmView(plate: string, key: string): void {
  const view = searchView(plate, key);
  if (!view || warm?.getAttribute('src') === view.src) return;
  warm = new Image();
  warm.src = view.src;
  void warm.decode().catch(() => undefined);
}
