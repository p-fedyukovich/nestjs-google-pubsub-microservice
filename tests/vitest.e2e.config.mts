import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/e2e/**/*.spec.ts'],
    // All e2e suites share the same emulator topics and subscriptions.
    fileParallelism: false,
  },
});
