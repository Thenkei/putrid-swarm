import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { CHIEF_ENTRANCE, FOLLOWER_TURN, followerTurn, signalCel } from '../src/render/chief-entrance';
import layout from '../src/render/chief-cels.json';
import { pocketFrame } from '../src/render/whistle-pocket';

// The Chief's cutscenes on painted cels (tools/chief-cels.py): what the scenes rely on when they pick a cel.

const listing = manifest as unknown as Record<string, { file: string; w: number; h: number }>;

async function rgba(file: string) {
  return sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

/** Share of the ink of one picture's rows that another picture also inks: 1 when they lie exactly over each other. */
function overlap(a: Uint8Array, aw: number, b: Uint8Array, bw: number, rows: [number, number], cols: number) {
  let both = 0, either = 0;
  for (let y = rows[0]; y < rows[1]; y++) for (let x = 0; x < cols; x++) {
    const p = a[(y * aw + x) * 4 + 3]! > 127, q = b[(y * bw + x) * 4 + 3]! > 127;
    if (p && q) both++;
    if (p || q) either++;
  }
  return both / Math.max(1, either);
}

describe('the signal at the gate', () => {
  it('passes through every painted cel between the watch and the raised palm, in order', () => {
    const shown: number[] = [];
    for (let t = 0; t <= CHIEF_ENTRANCE.formed; t += 1 / 60) {
      const cel = signalCel(t);
      if (shown.at(-1) !== cel) shown.push(cel);
    }
    expect(shown).toEqual([0, 1, 2, 3, 4, 5]);
    expect(signalCel(CHIEF_ENTRANCE.watch)).toBe(0);
    expect(signalCel(CHIEF_ENTRANCE.signal - .01)).toBeLessThan(5);
    expect(signalCel(CHIEF_ENTRANCE.signal)).toBe(5);
  });

  it('keeps his boots planted on every cel of the signal', async () => {
    const { cellW, cellH, frames } = layout.signal;
    const atlas = await rgba(`public/assets/${listing.chief_signal_atlas!.file}`);
    expect(atlas.info.width).toBe(cellW * frames);
    // The boots and the foot of the shield: the lowest 70 rows of each cel, laid over the last (the raised palm).
    const cel = (i: number) => {
      const out = new Uint8Array(cellW * cellH * 4);
      for (let y = 0; y < cellH; y++) out.set(atlas.data.subarray((y * atlas.info.width + i * cellW) * 4, (y * atlas.info.width + (i + 1) * cellW) * 4), y * cellW * 4);
      return out;
    };
    const raised = cel(frames - 1);
    for (let i = 1; i < frames - 1; i++) expect(overlap(cel(i), cellW, raised, cellW, [cellH - 70, cellH], cellW)).toBeGreaterThan(.6);
  });
});

describe('the stragglers answering the order', () => {
  it('turns each one round on its painted cels instead of flipping it', () => {
    for (let rank = 0; rank < 3; rank++) {
      let turning = 0;
      for (let t = 0; t <= CHIEF_ENTRANCE.formed; t += 1 / 120) if (followerTurn(rank, t)) turning += 1 / 120;
      // Every straggler turns at least once, when it hears the order; none is left turning.
      expect(turning).toBeGreaterThan(FOLLOWER_TURN * .9);
      expect(followerTurn(rank, CHIEF_ENTRANCE.formed + 1)).toBeNull();
    }
  });
});

describe('the whistle into the pocket', () => {
  it('plays every frame from the lifted panel to the tucked one', () => {
    expect(pocketFrame(0)).toEqual({ frame: 0, toward: 0 });
    const end = pocketFrame(1);
    expect(end.frame + end.toward).toBeCloseTo(layout.pocket.frames - 1);
    let last = -1;
    for (let t = 0; t <= 1; t += .01) {
      const { frame, toward } = pocketFrame(t);
      expect(frame + toward).toBeGreaterThanOrEqual(last);
      last = frame + toward;
    }
  });

  it('starts and ends on the two panels the scene shows before and after it', async () => {
    const { cellW, cellH, columns, frames } = layout.pocket;
    const cels = await sharp('src/assets/chief-whistle-pocket-cels.webp').raw().toBuffer({ resolveWithObject: true });
    const panels = await sharp('src/assets/chief-whistle-pocket.webp').resize(cellW, cellH * 2, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    const diff = (frame: number, panel: number) => {
      let sum = 0;
      const left = frame % columns * cellW, top = Math.floor(frame / columns) * cellH;
      for (let y = 0; y < cellH; y += 3) for (let x = 0; x < cellW; x += 3) for (let c = 0; c < 3; c++) {
        sum += Math.abs(cels.data[((top + y) * cels.info.width + left + x) * cels.info.channels + c]! - panels.data[((panel * cellH + y) * cellW + x) * panels.info.channels + c]!);
      }
      return sum / (Math.ceil(cellH / 3) * Math.ceil(cellW / 3) * 3);
    };
    expect(diff(0, 0)).toBeLessThan(6);
    expect(diff(frames - 1, 1)).toBeLessThan(6);
  });
});
