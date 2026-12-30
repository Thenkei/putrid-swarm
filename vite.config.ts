import { defineConfig } from 'vitest/config';
import pkg from './package.json';

export default defineConfig(({ mode }) => ({
  base: './',
  server: { watch: { ignored: ['**/release/**'] } },
  // package.json is the one place the version is written; the title screen reads it from here.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', sourcemap: mode !== 'demo' },
  // Style sheets come out empty in the tests, except those one of them reads as text.
  test: { environment: 'node', include: ['tests/**/*.test.ts'], css: { include: /\.css\?raw$/ } },
}));
