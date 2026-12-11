/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { licenses } from './build/licenses';
import { serviceWorker } from './build/serviceWorker';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string; homepage: string };

export default defineConfig({
  define: {
    __CREATEIT_VERSION__: JSON.stringify(pkg.version),
    __CREATEIT_SOURCE__: JSON.stringify(pkg.homepage),
  },
  plugins: [react(), licenses(fileURLToPath(new URL('.', import.meta.url))), serviceWorker()],
  resolve: {
    alias: {
      '@core/api': fileURLToPath(new URL('./src/core/api/index.ts', import.meta.url)),
      '@kernel/api': fileURLToPath(new URL('./src/kernel/api/index.ts', import.meta.url)),
      '@ui/kit': fileURLToPath(new URL('./src/ui-kit/index.tsx', import.meta.url)),
    },
  },
  // The OpenCascade WebAssembly glue must not be pre-bundled, or its wasm lookup breaks.
  // replicad and opentype.js are only imported by the geometry worker, which Vite's dependency
  // scan does not see: discovered late, they make a fresh dev server reload the page.
  optimizeDeps: { exclude: ['replicad-opencascadejs'], include: ['replicad', 'opentype.js'] },
  worker: { format: 'es' },
  server: { port: 5173, strictPort: true },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/conformance/**/*.test.{ts,tsx}'],
    environment: 'node',
    testTimeout: 30_000,
  },
});
