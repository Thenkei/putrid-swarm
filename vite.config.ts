import { defineConfig } from 'vitest/config';
import pkg from './package.json';

export default defineConfig({
  base: './',
  // package.json is the one place the version is written; the title screen reads it from here.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', sourcemap: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
