import { el } from '../engine/dom';
import { houseOpening, type HouseOpening } from '../render/world';
import type { View } from '../render/projection';
import './house-room.css';

/**
 * How a room of the house is entered from the yard. Nothing is laid over the picture: the room's own pane is lit on
 * the painting, as it is at night, and the house itself is what is pressed (scenes/day.ts tests the pointer against
 * its painting, rings it with light and names the room on the yard's bottom line). The light breathes while something
 * is left to do inside (`house-room-calls`).
 *
 * The button is that same room for the keyboard and for whoever cannot point at a painting: it stands on the roof,
 * where no door is, unseen until it has the focus, its words kept for a reader. On a phone held upright, where the
 * yard is too small to press, it is set out as a paper tag in the row under the desk (scenes/yard-things.css).
 * Whoever owns the view lays the rooms out at every frame (`layHouseRooms`).
 */
export function houseRoomMark(room: string, opening: HouseOpening, words: readonly HTMLElement[], open: () => void): HTMLButtonElement {
  const light = el('span', { class: 'house-light' });
  light.setAttribute('aria-hidden', 'true');
  return el('button', { class: 'house-room', data: { room, opening }, onClick: open }, [light, el('span', { class: 'house-words' }, [...words])]);
}

const paneOf = (view: View, room: HTMLElement) => houseOpening(view, room.dataset.opening === 'attic' ? 'attic' : 'kitchen');

/**
 * Stand each room's button on the roof for this view, in the window `frame` (stage coordinates), and its light on
 * its pane. Several rooms stand side by side, in the order of their panes. `over` is the room the pointer or the
 * focus is on; `aside` is the yard being built on, when the house is not for stepping into.
 */
export function layHouseRooms(rooms: readonly HTMLElement[], view: View, frame: { x: number; y: number }, over: HTMLElement | null = null, aside = false): void {
  const placed = rooms.map(room => ({ room, pane: paneOf(view, room) })).sort((a, b) => a.pane.x - b.pane.x);
  placed.forEach(({ room, pane }, index) => {
    const apart = (room.offsetWidth || 34) + 6;
    const x = pane.roof.x - frame.x + (index - (placed.length - 1) / 2) * apart, y = pane.roof.y - frame.y;
    const set = (name: string, value: string) => { if (room.style.getPropertyValue(name) !== value) room.style.setProperty(name, value); };
    set('left', Math.round(x) + 'px');
    set('top', Math.round(y) + 'px');
    set('--vx', (pane.x - frame.x - x).toFixed(1) + 'px');
    set('--vy', (pane.y - frame.y - y).toFixed(1) + 'px');
    set('--pane', (30 * view.zoom).toFixed(1) + 'px');
    room.classList.toggle('house-room-over', room === over);
    room.classList.toggle('house-room-aside', aside);
  });
}

/** The room a point of the house belongs to: the one whose pane is nearest. */
export function houseRoomNear<T extends HTMLElement>(rooms: readonly T[], view: View, sx: number, sy: number): T | null {
  let best: T | null = null, least = Infinity;
  for (const room of rooms) {
    const pane = paneOf(view, room), far = Math.hypot(pane.x - sx, pane.y - sy);
    if (far < least) { least = far; best = room; }
  }
  return best;
}
