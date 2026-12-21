import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } } },
  test: { environment: 'node' },
});
