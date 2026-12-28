// A view of the yard is made ready in two parts: its art is decoded (engine/assets.ts), then the ground and the woods
// are painted from it (engine/staged.ts). Both are spread over the frames of a black screen or of the scene before.

import { warmArt } from '../engine/assets';
import { DARK_BUDGET_MS, overFrames } from '../engine/staged';
import { groundArt } from './art-sets';
import type { View } from './projection';
import { worldSteps } from './world';

export async function prepareYard(art: Iterable<string>, views: readonly View[], budgetMs = DARK_BUDGET_MS): Promise<void> {
  // The ground first: painting it from undecoded art would decode it here, on the main thread.
  const ground = warmArt(groundArt());
  const rest = warmArt(art);
  await ground;
  await Promise.all([rest, overFrames(worldSteps(...views), budgetMs)]);
}
