import { reduceMotion } from './motion';
import './readability.css';

export interface Readability {
  readonly size: 'normal' | 'large';
  readonly contrast: boolean;
  /** False follows the system. The game never overrides an OS request for less motion. */
  readonly reduceMotion: boolean;
}

const storageKey = 'putrid-swarm.readability';
function load(): Readability {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    return {
      size: saved?.size === 'large' ? 'large' : 'normal',
      contrast: saved?.contrast === true,
      reduceMotion: saved?.reduceMotion === true,
    };
  } catch {
    return { size: 'normal', contrast: false, reduceMotion: false };
  }
}

let current = load();
export const getReadability = (): Readability => current;

function apply(): void {
  reduceMotion(current.reduceMotion);
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.textSize = current.size;
  root.toggleAttribute('data-high-contrast', current.contrast);
}

export function setReadability(update: Partial<Readability>): void {
  current = { ...current, ...update };
  apply();
  try {
    localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    // Keep the new settings for this session when persistent storage is blocked.
  }
}

apply();
