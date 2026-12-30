import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { BOSS } from '../src/core/data/enemies';
import { readingSeconds } from '../src/engine/voice';
import { MECHANIC_MOVES, mechanicMoveCel, mechanicPace, type MechanicMoveName } from '../src/scenes/mechanic-visit';

// The Mechanic's visit card plays painted moves between its six paintings (tools/mechanic-visit-cels.py) where it
// used to warp strips of them. What the card relies on when it picks a cel.

const { cellW, cellH, moves } = MECHANIC_MOVES;
const names = Object.keys(moves) as MechanicMoveName[];

async function pixels(file: string) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

type Picture = Awaited<ReturnType<typeof pixels>>;

/** Mean absolute difference per channel between a cel of one sheet and a cel of another, over a box of the cel. */
function difference(a: Picture, ax: number, ay: number, b: Picture, bx: number, by: number, box = [0, 0, cellW, cellH]) {
  const [x0, y0, x1, y1] = box as [number, number, number, number];
  let sum = 0, count = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = ((ay * cellH + y) * a.width + ax * cellW + x) * 3, q = ((by * cellH + y) * b.width + bx * cellW + x) * 3;
    for (let c = 0; c < 3; c++) sum += Math.abs(a.data[p + c]! - b.data[q + c]!);
    count += 3;
  }
  return sum / count;
}

describe('the painted moves of the Mechanic\'s visit', () => {
  it('lists one start time per cel, in order, all before the painting the move ends on', () => {
    for (const name of names) {
      const move = moves[name];
      expect(move.times).toHaveLength(move.cels);
      expect(move.times[0]).toBeGreaterThanOrEqual(0);
      for (let i = 1; i < move.times.length; i++) expect(move.times[i]).toBeGreaterThan(move.times[i - 1]!);
      expect(move.times.at(-1)).toBeLessThan(move.end);
    }
  });

  it('plays every cel once, then hands over to the painting', () => {
    for (const name of names) {
      const move = moves[name];
      const shown: (number | null)[] = [];
      for (let t = -.05; t <= move.end + .2; t += 1 / 120) {
        const cel = mechanicMoveCel(move, t);
        if (shown.at(-1) !== cel) shown.push(cel);
      }
      const cels = Array.from({ length: move.cels }, (_, i) => i);
      expect(shown).toEqual([null, ...cels, null]);
    }
  });

  it('keeps the timing of the scene: the chain settles as the links pull tight, the pencil within its stroke', () => {
    // The chain is hauled for BOSS.mechanic.chainSeconds, then settles for .36 s (CHAIN_SETTLE).
    expect(moves.chain.end).toBeCloseTo(BOSS.mechanic.chainSeconds + .36, 5);
    // When the caption says the links pull tight, the chain is past the bottom of its swing.
    expect(mechanicMoveCel(moves.chain, BOSS.mechanic.chainSeconds)).toBeGreaterThanOrEqual(moves.chain.cels - 2);
    expect(moves.springs.end).toBe(moves.scrap.end);
    expect(moves.invoice.end).toBeCloseTo(.55, 5);
  });

  it('starts and ends each move on the painting beside it, and never slides what does not move', async () => {
    const sheet = await pixels('src/assets/mechanic-workshop-moves.webp');
    const painting = await pixels('src/assets/mechanic-workshop.webp');
    expect(sheet.width).toBe(cellW * Math.max(...names.map(name => moves[name].cels)));
    expect(sheet.height).toBe(cellH * names.length);
    const at = { drag: [1, 0], taut: [2, 0], springs: [0, 1], scrap: [1, 1], invoice: [2, 1] } as const;
    const ends: Record<MechanicMoveName, keyof typeof at> = { chain: 'taut', springs: 'springs', scrap: 'scrap', invoice: 'invoice' };
    for (const name of names) {
      const { row, cels } = moves[name];
      const [px, py] = at[ends[name]];
      // The last cel is a step from the painting that follows it, not a different picture.
      expect(difference(sheet, cels - 1, row, painting, px, py)).toBeLessThan(20);
    }
    // The wall, the window and the shelves beside the chain hold still: they are the two paintings, mixed.
    const [dx, dy] = at.drag, [tx, ty] = at.taut;
    for (let cel = 0; cel < moves.chain.cels; cel++) {
      for (const box of [[0, 60, 220, 460], [560, 0, 690, 460]]) {
        const nearer = Math.min(difference(sheet, cel, moves.chain.row, painting, dx, dy, box), difference(sheet, cel, moves.chain.row, painting, tx, ty, box));
        expect(nearer).toBeLessThan(9);
      }
    }
    // The first chain cel follows the dragged painting closely.
    expect(difference(sheet, 0, moves.chain.row, painting, dx, dy)).toBeLessThan(16);
  });
});

describe('the pace of the Mechanic\'s visit', () => {
  const words = {
    stop: 'Une paume noire de cambouis vous barre le passage. « Bougez pas. »', drag: 'La chaîne du palan racle le fer.',
    taut: 'Les maillons se tendent. Silence.', gift: 'Du bout des doigts, il fait rouler un ressort vers vous.', invoice: 'Un trait de crayon sur le carbone.',
  };

  it('leaves every caption up for as long as it takes to read', () => {
    const { chainStart, silence, handover, invoice } = mechanicPace(words, new Set());
    expect(chainStart).toBeCloseTo(readingSeconds(words.stop), 5);
    expect(silence - chainStart).toBeCloseTo(readingSeconds(words.drag), 5);
    expect(handover - silence).toBeCloseTo(readingSeconds(words.taut), 5);
    expect(invoice - handover).toBeCloseTo(readingSeconds(words.gift), 5);
  });

  it('never holds the chain back for its words', () => {
    for (const known of [new Set<string>(), new Set(Object.values(words))]) {
      const { chainStart, chainStill } = mechanicPace(words, known);
      expect(chainStill - chainStart).toBeCloseTo(BOSS.mechanic.chainSeconds, 5);
    }
  });

  it('holds what has been read before for no longer than its picture', () => {
    const first = mechanicPace(words, new Set()), again = mechanicPace(words, new Set(Object.values(words)));
    expect(again.silence).toBe(again.chainStill);
    expect(again.invoice).toBeCloseTo(1.35 + BOSS.mechanic.chainSeconds + 1.15 + 1.5, 5);
    // Another gift than last time is new, and is held.
    const other = mechanicPace({ ...words, gift: words.gift + ' Encore.' }, new Set(Object.values(words)));
    expect(other.handover).toBe(again.handover);
    expect(other.invoice - other.handover).toBeGreaterThan(first.invoice - first.handover);
  });
});
