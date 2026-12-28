import type { DrivewayImpact } from '../core/driveway';
import type { YardState } from '../core/types';
import { dayDeviceVisual, type Particle } from './world';

/** Both the real departure and the scrubber read the instant of contact from the same swept cells. */
export function drivewayDevices(yard: YardState, impacts: ReadonlyMap<number, DrivewayImpact>, elapsed: number, particles: Particle[]) {
  return yard.devices.map(device => {
    const hit = impacts.get(device.id);
    if (!hit) return dayDeviceVisual(device);
    const age = elapsed - hit.at;
    if (age < 0) return dayDeviceVisual(device);
    // Planks and beams go down along their length; a mast or a lamp throws its grit up from the foot.
    const timber = device.type === 'fence' || device.type === 'barrier' || device.type === 'log';
    if (age < .4) particles.push(hit.after.broken
      ? { kind: 'burst', x: device.x + .5, y: device.y + .5, age, life: .4, facing: device.facing, ...(timber && { rig: 'barrier' as const }) }
      : { kind: 'dust', x: device.x + .5, y: device.y + .5, age, life: .4, radius: .62 });
    const visual = dayDeviceVisual(hit.after);
    if (!hit.after.broken && age < .32) {
      const t = 1 - (1 - age / .32) ** 2;
      return { ...visual, x: device.x + (visual.x - device.x) * t, y: device.y + (visual.y - device.y) * t,
        placementLift: 9 * Math.sin(Math.PI * t) };
    }
    return visual;
  });
}
