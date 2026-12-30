import { describe, expect, it, vi } from 'vitest';

// Two modules that import each other only fail when the wrong one is loaded first. The page then stops before its first
// picture, while every other test, which happens to load them in another order, still passes.
const modules = import.meta.glob('../src/core/**/*.ts');

describe('the modules of the core', () => {
  it.each(Object.keys(modules))('%s can be the first one loaded', async (path) => {
    vi.resetModules();
    await expect(modules[path]!()).resolves.toBeDefined();
  });
});
