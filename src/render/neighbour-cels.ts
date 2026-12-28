import cels from './neighbour-cels.json';

/**
 * One registration for both painted sheets of the man across the street. tools/neighbour-cels.mjs bakes every
 * pose with its boots on the `feet` row and its body on the `anchor` column, then measures the rest on the
 * baked cels, so no pose carries an offset of its own and nothing here is set by eye.
 */
export const NEIGHBOUR_CELS = cels;

export type NeighbourSheet = 'walk' | 'gestures';

/** Top-left corner of the square cel that holds his anchor at (feetX, feetY), and its side, on the canvas. */
export function celPlace(feetX: number, feetY: number) {
  const { cel, anchor, feet, scale } = cels;
  return { x: feetX - anchor * scale, y: feetY - feet * scale, size: cel * scale };
}

/** Canvas pixels from the path up to the highest painted pixel of a pose. */
export function poseReach(sheet: NeighbourSheet, frame: number) {
  return (cels.feet - cels[sheet].tops[frame]!) * cels.scale;
}

/** The palm that lifts the washing, from the point he stands on: canvas pixels ahead of it and above it. */
export function palmReach() {
  const [x, y] = cels.gestures.palm as [number, number];
  return { ahead: (x - cels.anchor) * cels.scale, above: (cels.feet - y) * cels.scale };
}
