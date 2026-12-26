import { PROPS, type PropKind } from '../core/map';
import type { DeviceTypeId } from '../core/types';
import { deviceArt, devicePose, timberLean } from './defenses';
import type { DeviceVisual } from './world';
import { groundMatrix, type Point, type View } from './projection';
import { gardenBase, type Foot } from './registration';
import { castSilhouette, contactShadow, shadowOutline } from './shadows';
import { BUILD_SEAT } from './yard-work';
import { daylightAt, type yardSun } from './sky';
import { RAIL_HEIGHT } from './rail-load';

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
}

/** The wheel contacts follow the same axles as the gravel tracks, even during the turn. */
export function wagonContact(c: Brush, x: number, y: number, yaw: number, progress?: number) {
  c.save();
  c.translate(x, y);
  if (progress !== undefined) {
    const { shadowX, shadowY, twilight } = daylightAt(progress);
    // The high rack throws the longest, softest part of the shadow. Keep
    // the dense contact under the chassis as the sun moves around the lot.
    c.save();
    c.globalAlpha *= 1 - twilight;
    for (let i = 1; i <= 4; i++) {
      c.save();
      c.translate(shadowX * i * .067, shadowY * i * .067);
      c.rotate(yaw);
      contactShadow(c, 0, -i * .085, 1.16, 2.15 - i * .16, .29 - .025 * i);
      c.restore();
    }
    c.restore();
  }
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
  castSilhouette(c, shape, x, y, h, false, opacity * sun.strength, sun, foot);
}

const dayOpacity: Record<DeviceTypeId, number> = {
  fence: .37, spikes: 0, barrier: .39, log: .4, net: .44, floodlight: .48, horn: .38,
};

// The two trestles stand on different rows of the painted log frame.
const logFit = { shearY: 0, scaleY: 1, support: { slope: .42, interceptPerHeight: .015, ends: [-.31, .31] } } as const;

export function deviceSunCast(c: Brush, view: View, device: DeviceVisual, { x, y }: Point, sun: Sun, sink = 0) {
  const { type, facing } = device;
  if (!dayOpacity[type]) return;
  const { zoom, rot } = view;
  const seated = device.assemblyAge === undefined ? 1 : Math.min(1, device.assemblyAge / BUILD_SEAT);
  const alpha = dayOpacity[type] * sun.strength * seated;
  const deep = type === 'fence' && facing === 3;
  const art = deviceArt(type, deep ? 2 : facing, devicePose(device), rot);
  const lean = type === 'fence' && device.hpRatio > 0 ? timberLean(device.hpRatio, art.rear ? -1 : 1) : null;
  const h = art.h * zoom * (lean?.scale ?? 1);
  const scale = 1 - sink / RAIL_HEIGHT;
  const ray = lean ? { x: scale * (sun.x - lean.shear * (art.flip ? -1 : 1)), y: scale * sun.y } : sun;
  const foot = (dx: number, dy: number) => contactShadow(c, x + dx, y + dy, 10 * zoom, 5 * zoom, .62);
  if (type === 'fence' && (facing === 2 || deep)) {
    // Seen end-on the posts overlap. Project the broad face along the installed axis instead.
    for (const side of [-1, 1]) foot(deep ? 0 : side * 22 * zoom, deep ? side * 13 * zoom : 0);
    const face = shadowOutline(art.key);
    if (!face || !alpha) return;
    c.save();
    c.globalAlpha *= alpha;
    c.transform(deep ? 0 : 1, deep ? .5 : 0, -ray.x, -ray.y, x, y);
    c.drawImage(face, -26 * zoom, -art.foot[1] * h, 52 * zoom, h);
    c.restore();
    return;
  }
  const fit = type === 'log' ? logFit : art.fit;
  if (fit?.support) {
    const { slope, interceptPerHeight, ends } = fit.support;
    for (const u of ends) foot((art.flip ? -u : u) * h, (slope * u + interceptPerHeight) * h);
  } else {
    foot(0, 0);
  }
  const shape = shadowOutline(art.key);
  if (shape && alpha) castSilhouette(c, shape, x, y, h, art.flip, alpha, ray, art.foot, fit);
}
