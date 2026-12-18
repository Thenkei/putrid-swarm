import { DEVICES } from '../core/data/devices';
import { sectorOf } from '../core/map';
import type { DeviceRuntime } from '../core/night';
import type { DeviceTypeId, SectorId } from '../core/types';
import { fmt, line as L, S } from '../engine/i18n';

/** Count a catch once per activation. A kill is also a hit. */
export function trapEffect(type: DeviceTypeId, n: number, kills: number, detail = false): string {
  if (!n && (type === 'log' || type === 'spikes' || type === 'net')) return L('À vide', 'Missed');
  const stopped = fmt(L('{n} {n:arrêté|arrêtés}', '{n} stopped'), { n: kills });
  if (kills && n === kills) return stopped;
  const effect = type === 'horn' ? L('{n} {n:attiré|attirés}', '{n} lured')
    : type === 'barrier' ? L('{n} {n:retenu|retenus}', '{n} blocked')
    : type === 'floodlight' ? L('{n} {n:éclairé|éclairés}', '{n} lit')
    : type === 'net' ? L('{n} pris', '{n} netted')
    : L('{n} {n:touché|touchés}', '{n} hit');
  return fmt(effect, { n }) + (detail && kills ? ' · ' + stopped : '');
}

export function visibleEffect(device: DeviceRuntime, now: number, detail = false): string {
  const shot = device.activation;
  if (!shot || now < shot.updatedAt) return '';
  if (shot.refused) return L('Pli refusé', 'Mail refused');
  // A horn can still attract someone well after the player pressed its key.
  if (shot.contacts?.size === 0 && device.state === 'active') return '';
  return trapEffect(device.type, shot.contacts?.size ?? shot.hits, shot.kills, detail);
}

/** Let the latest result follow the feed when it changes monitors. Use
 * simulation time so a pause or a story insert never consumes the message.
 * The practice camera follows a whole route, including automatic traps on any side. */
export function recentTrap(devices: readonly DeviceRuntime[], now: number, sector?: SectorId) {
  let newest: DeviceRuntime | null = null;
  let latest = now - 3;
  for (const device of devices) {
    const shot = device.activation;
    if (!shot || (sector && (shot.auto || sectorOf(device.x, device.y) !== sector))) continue;
    let at = shot.updatedAt;
    if (shot.contacts?.size === 0) {
      if (device.state !== 'rearming') continue;
      at += DEVICES[device.type].activeSeconds;
    }
    if (at < latest || now < at) continue;
    latest = at;
    newest = device;
  }
  return newest;
}

export function trapMessage(device: DeviceRuntime, now: number) {
  return S().device[device.type].name + ' · ' + visibleEffect(device, now, true);
}
