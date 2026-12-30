// How a short text ends: a word or two left alone under much longer lines read as a mistake.
import assert from 'node:assert/strict';

/** Every text matched is told in full lines, its last one included. A text of several lines balances them
 * (`text-wrap: balance`): `pretty`, the rule of the whole page, still leaves two short words by themselves. */
export async function endsInFullLines(page, selector) {
  const scraps = await page.locator(selector).evaluateAll(nodes => nodes.flatMap(node => {
    const words = document.createRange(), lines = [];
    words.selectNodeContents(node);
    for (const { left, right, bottom, width, height } of words.getClientRects()) {
      const line = lines.find(line => Math.abs(line.bottom - bottom) < height / 2);
      if (line) Object.assign(line, { left: Math.min(line.left, left), right: Math.max(line.right, right) });
      else if (width) lines.push({ left, right, bottom });
    }
    const wide = lines.map(line => line.right - line.left);
    return wide.length > 1 && wide.at(-1) < .3 * Math.max(...wide) ? [node.textContent.trim()] : [];
  }));
  assert.deepEqual(scraps, [], 'a last line left almost empty');
}
