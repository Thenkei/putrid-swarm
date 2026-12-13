import { HOUSE_CENTER, PROPS, type PropKind } from '../core/map';
import { groundMatrix, project, type View } from './projection';
import { gardenBase, houseOffset, type Foot } from './registration';
import { contactShadow, shadowOutline } from './shadows';
import type { yardSun } from './sky';

type Brush = CanvasRenderingContext2D;
type Sun = ReturnType<typeof yardSun>;

// Round bases in ground cells. The dark core meets the rim, the wider patch
// lets the turf show through at the edge, including in the night cameras.
const bases = {
  well: .71, barrel: .4, mailbox: .14, rock: .73,
  apple: .47, oak: .57, bush: .68,
} as const;

/** Baked once per side, after the soil and plants. */
export function yardContacts(c: Brush, view: View) {
  c.save();
  c.transform(...groundMatrix(view));
  for (const prop of PROPS) {
    const kind = prop.kind;
    if (kind === 'car') continue;
    const x = prop.x + prop.w / 2, y = prop.y + prop.h / 2;
    if (kind === 'veg' || kind === 'woodpile') {
      const { halfWidth: w, halfDepth: d } = gardenBase(kind, view.rot);
      contactShadow(c, x, y, w + .44, d + .39, .53);
      // The planks meet the soil along both edges, not just at the centre.
      c.save();
      c.strokeStyle = '#21130b8a';
      c.shadowColor = '#1c0c06';
      c.shadowBlur = 3;
      c.lineWidth = .075;
      c.strokeRect(x - w, y - d, w * 2, d * 2);
      c.restore();
      for (const u of [-w, w]) for (const v of [-d, d]) contactShadow(c, x + u, y + v, .19, .19, .72);
    } else {
      const r = bases[kind];
      contactShadow(c, x, y, r + .38, r + .35, .43);
      contactShadow(c, x, y, r * 1.19, r * 1.19, .79);
    }
  }
  c.restore();

  // The actual masonry and projecting steps extend past the square collision footprint.
  const centre = project(view, HOUSE_CENTER.x, HOUSE_CENTER.y);
  const corners: readonly [number, number][] = view.rot
    ? [[54, 630], [96, 667], [160, 663], [160, 683], [249, 706], [278, 695], [414, 735], [721, 626]]
    : [[34, 660], [146, 686], [144, 719], [262, 745], [298, 729], [408, 739], [434, 729], [509, 737], [732, 656]];
  c.save();
  c.translate(centre.x, centre.y);
  c.scale(view.zoom, view.zoom);
  c.beginPath();
  for (const [x, y] of corners) {
    const { dx, lift } = houseOffset(view.rot, x, y);
    c.lineTo(dx, 1 - lift);
  }
  c.lineJoin = 'round';
  c.strokeStyle = '#26140d94';
  c.lineWidth = 3;
  c.shadowColor = '#190c06';
  c.shadowBlur = 10;
  c.stroke();
  c.restore();
}

/** The wheel contacts follow the same axles as the gravel tracks, even during the turn. */
export function wagonContact(c: Brush, x: number, y: number, yaw: number) {
  c.save();
  c.translate(x, y);
  c.rotate(yaw);
  contactShadow(c, 0, 0, 1.28, 2.12, .59);
  for (const axle of [-.95, .95]) {
    contactShadow(c, 0, axle * .76, .95, .99, .54);
    for (const side of [-.57, .57]) contactShadow(c, side, axle, .26, .37, .88);
  }
  c.restore();
}

const castOpacity: Partial<Record<PropKind, number>> = {
  well: .29, mailbox: .36, barrel: .29, bush: .17, oak: .29, apple: .26, rock: .18,
};

/** Lay the silhouette of an upright object down along the sunlight. Its width
 * lies across that ray on the isometric ground, even when the sun is due east. */
export function yardCast(c: Brush, kind: PropKind, key: string, x: number, y: number, h: number, foot: Foot, sun: Sun) {
  const opacity = castOpacity[kind];
  if (!opacity || !sun.strength) return;
  const shape = shadowOutline(key);
  if (!shape) return;
  const width = h * shape.width / shape.height;
  const distance = Math.hypot(sun.x, 2 * sun.y);
  if (!distance) return;
  c.save();
  c.globalAlpha *= opacity * sun.strength;
  c.transform(-2 * sun.y / distance, .5 * sun.x / distance, -sun.x, -sun.y, x, y);
  c.drawImage(shape, -foot[0] * width, -foot[1] * h, width, h);
  c.restore();
}
