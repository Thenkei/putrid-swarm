import { trapOpening } from '../core/camera-priority';
import { DEVICES } from '../core/data/devices';
import type { DeviceRuntime, NightSim, Opportunity } from '../core/night';
import { line, S } from '../engine/i18n';
import type { Sfx } from '../engine/audio';
import { trapKeyLabels } from '../engine/keys';
import { floodlightOutput } from '../render/lighting';
import type { DeviceVisual, Light } from '../render/world';

export const TRIGGER_SOUND: Readonly<Record<string, Sfx>> = { spikes: 'spikes', log: 'log', net: 'net', barrier: 'barrier', horn: 'horn', floodlight: 'floodlight' };

/** Count those in triggering range, not predicted hits or kills. */
export function trapTargets({targets, group}: Opportunity): string {
  if (group) return line('Groupe', 'Group') + ' ×' + targets;
  return targets === 1 ? line('1 cible', '1 target') : targets + line(' cibles', ' targets');
}

export const trapCue = (shot: Opportunity) => shot.targets > 1 || shot.group ? trapTargets(shot) : S().night.now;

/** Same cues, rearming, log contact and lighting at the desk and during a dry run. */
export function trapVisuals(sim: NightSim, keyed: readonly DeviceRuntime[], cues: boolean, hover: number | null, tail = 0, queued?: ReadonlySet<number>): DeviceVisual[] {
  const labels = trapKeyLabels();
  return sim.devices.map((d) => {
    const def = DEVICES[d.type];
    const slot = keyed.findIndex((k) => k.id === d.id);
    const label = slot >= 0 ? labels[slot] : undefined;
    const outroMotion = d.type === 'log' || d.type === 'horn' ? tail : 0;
    return {
      id: d.id,
      type: d.type,
      x: d.x,
      y: d.y,
      facing: d.facing,
      state: d.state,
      activeAge: d.state === 'active' ? Math.min(def.activeSeconds, def.activeSeconds - d.timer + outroMotion) : 0,
      ...(d.logTarget && (d.state === 'active' || d.state === 'broken') && { logTarget: d.logTarget }),
      hpRatio: Math.max(0, d.hp / def.maxHp),
      rearm: d.state === 'rearming' ? 1 - d.timer / def.rearmSeconds : 0,
      highlight: d.id === hover,
      cue: cues && slot >= 0 && !!trapOpening(sim, d.id, queued),
      ...(label ? { label } : {}),
    };
  });
}

export function addTrapLights(sim: NightSim, lights: Light[]): void {
  for (const device of sim.devices) {
    if (device.state === 'broken') continue;
    if (device.type === 'floodlight' && device.state === 'active') {
      // The lamp warms up across its full working range from the moment it switches on.
      const def = DEVICES.floodlight;
      lights.push({ gx: device.x + 0.5, gy: device.y + 0.5, radius: def.radius, ...floodlightOutput(def.activeSeconds - device.timer) });
    }
    else if (device.state === 'active') lights.push({ gx: device.x + 0.5, gy: device.y + 0.5, radius: 1.6, color: 'rgba(255,180,90,0.6)' });
    else if (device.state === 'armed') lights.push({ gx: device.x + 0.5, gy: device.y + 0.5, radius: 0.9, color: 'rgba(255,170,70,0.35)', lift: 20 });
  }
}
