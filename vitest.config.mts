import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Vitest runs the ESM-only NestJS 12 packages natively. SWC compiles the
// TypeScript sources so that decorator metadata is emitted (esbuild/oxc
// don't emit it).
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['lib/**/*.spec.ts'],
  },
});
