import { sprite } from '../engine/assets';

/** One file per eighth of a pedal turn, each trimmed to the figure: its bottom edge is the road contact. The four
 * painted quarters, and between each two the cel tools/vhs-postman.py draws along their optical flow. */
export const VHS_CYCLIST_CELS = ['epic_vhs_postman_0', 'epic_vhs_postman_01', 'epic_vhs_postman_1', 'epic_vhs_postman_12',
  'epic_vhs_postman_2', 'epic_vhs_postman_23', 'epic_vhs_postman_3', 'epic_vhs_postman_30'] as const;
/** The figure filled 245 of the 256 rows of the cel it replaces, so the cyclist keeps his size on the road. */
const CYCLIST_HEIGHT = 245 / 256;

/** Draw from the road contact. Phase is one full pedal revolution in [0, 1), or zero for reduced motion. */
export function drawVhsRoadProp(ctx: CanvasRenderingContext2D, kind: 'cart' | 'mail',
  x: number, y: number, size: number, phase: number): boolean {
  if (kind === 'cart') {
    const sheet = sprite('epic_vhs_road_props');
    if (!sheet) return false;
    const width = size * .93;
    const height = width * 182 / 248;
    ctx.drawImage(sheet.img, 516, 4, 248, 182, x - width / 2, y - height, width, height);
    return true;
  }
  // The bonus target is the old postman of the sleeve. Nobody else may ride in his place.
  const turn = phase - Math.floor(phase);
  // A missing in-between leaves the painted quarter it follows on screen.
  const cel = sprite(VHS_CYCLIST_CELS[Math.floor(turn * VHS_CYCLIST_CELS.length)]!) ?? sprite(VHS_CYCLIST_CELS[2 * Math.floor(turn * 4)]!);
  if (!cel) return false;
  const height = size * CYCLIST_HEIGHT;
  const width = height * cel.w / cel.h;
  ctx.drawImage(cel.img, x - width / 2, y - height, width, height);
  return true;
}
