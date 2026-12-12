import { describe, expect, it } from 'vitest';
import { DAWN_PLACES, PIN, dawnFrame, layMarks, onStage, type Box, type DawnPlace, type Mark } from '../src/scenes/dawn-finds';

const STAGE = { w: 1280, h: 720 };
/** Left of the report, above the night's caption. */
const ROOM: Box = { x: 6, y: 6, w: 800, h: 600 };
const frame = dawnFrame(STAGE, 1.07);
const mark = (place: DawnPlace, w = 220, h = 44): Mark => ({ at: onStage(frame, DAWN_PLACES[place]), w, h, side: DAWN_PLACES[place].side });
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const inside = (box: Box, room: Box) => box.x >= room.x && box.y >= room.y && box.x + box.w <= room.x + room.w && box.y + box.h <= room.y + room.h;

describe('the painting at dawn', () => {
  it('covers the stage and is held by its left edge', () => {
    const still = dawnFrame(STAGE, 1.03);
    expect(still.w / still.h).toBeCloseTo(1.5);
    expect(still.x).toBeCloseTo((1280 - 1280 * 1.03) * .1);
    expect(still.y).toBeLessThan(0);
    expect(still.y + still.h).toBeGreaterThan(720);
  });
});

describe('the marks of what the night left', () => {
  it('puts the pin of a lone mark on its place, its name on the side asked for', () => {
    const post = mark('post');
    const [laid] = layMarks([post], ROOM);
    expect(laid).toMatchObject({ side: 'right', x: post.at.x - PIN, y: post.at.y - 22 });
    const hulls = mark('house');
    const [left] = layMarks([hulls], { ...ROOM, w: 1200 });
    expect(left).toMatchObject({ side: 'left', x: hulls.at.x + PIN - hulls.w, y: hulls.at.y - 22 });
  });

  it('keeps a place painted under the report clear of it', () => {
    for (const place of ['house', 'door', 'path', 'shed'] as const) {
      const [laid] = layMarks([mark(place)], ROOM);
      expect(inside(laid!, ROOM)).toBe(true);
    }
  });

  it('runs the things of one place down the picture in the order given, none covering another', () => {
    const laid = layMarks([mark('house'), mark('house'), mark('house')], ROOM);
    expect(laid[0]!.y).toBeLessThan(laid[1]!.y);
    expect(laid[1]!.y).toBeLessThan(laid[2]!.y);
    expect(laid[1]!.y - laid[0]!.y).toBeGreaterThanOrEqual(44);
    expect(new Set(laid.map(box => box.x)).size).toBe(1);
  });

  it('runs them up when the foot of the room is in the way', () => {
    const laid = layMarks([mark('lane'), mark('lane'), mark('lane')], ROOM);
    for (const box of laid) expect(inside(box, ROOM)).toBe(true);
    expect(laid[1]!.y).toBeLessThan(laid[0]!.y);
    expect(laid[2]!.y).toBeLessThan(laid[1]!.y);
  });

  it('lays the fullest dawns of the week with every mark in the room and none within reach of another', () => {
    // What can lie there together, at most: the dawns of day 4, day 5 and day 7 (scenes/morning.ts).
    const dawns: DawnPlace[][] = [
      ['mailbox', 'shed', 'lane', 'house', 'house'],
      ['door', 'house', 'lane', 'house', 'post', 'house'],
      ['gate', 'house', 'pole', 'path', 'house', 'door'],
    ];
    // A desktop stage, then a phone held sideways, where the marks are drawn nearly twice as large; with the night's caption, then without.
    for (const [w, h] of [[250, 44], [340, 82]] as const) for (const room of [ROOM, { ...ROOM, h: 708 }]) for (const places of dawns) {
      const marks = places.map(place => mark(place, w, h));
      const laid = layMarks(marks, room);
      laid.forEach((box, i) => {
        expect(inside(box, room)).toBe(true);
        expect([box.w, box.h]).toEqual([w, h]);
        for (let j = 0; j < i; j++) expect(apart(box, laid[j]!), `${places[j]} and ${places[i]} at ${w}×${h}`).toBe(true);
      });
    }
  });

  it('moves a mark aside when its column is full, and keeps it in the picture when nothing is left', () => {
    const crowd = Array.from({ length: 16 }, () => mark('house'));
    const laid = layMarks(crowd, ROOM);
    for (const box of laid) expect(inside(box, ROOM)).toBe(true);
    laid.forEach((box, i) => { for (let j = 0; j < i; j++) expect(apart(box, laid[j]!)).toBe(true); });
    expect(new Set(laid.map(box => box.x)).size).toBeGreaterThan(1);
    for (const box of layMarks(Array.from({ length: 60 }, () => mark('house')), ROOM)) expect(inside(box, ROOM)).toBe(true);
  });
});
