import { defineConfig } from 'vite';

// Server samt Paketen als eine Datei: So braucht das Docker-Image kein node_modules.
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: 'server/main.ts', outDir: 'build/server', emptyOutDir: true, target: 'node22', rollupOptions: { output: { entryFileNames: 'main.mjs' } } },
});
