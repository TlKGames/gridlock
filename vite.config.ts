import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

const SERVER_PORT = Number(process.env.GRIDLOCK_PORT ?? 5228);

// A git worktree usually links node_modules to the main checkout's (a junction or symlink).
// Vite's default dependency cache, node_modules/.vite, would then be one folder shared by every
// checkout's dev server: each re-bundles three.js into it with new chunk names, and a browser that
// mixes cached and fresh files ends up with two copies of three (glb models load with no parts).
// So each checkout keeps its own cache, and may serve files from node_modules' real folder.
const HERE = fileURLToPath(new URL('.', import.meta.url));
const MODULES = realpathSync(`${HERE}node_modules`);

export default defineConfig({
  root: 'src/client',
  publicDir: false,
  worker: { format: 'es' },
  cacheDir: `${HERE}.vite`,
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // three.js in a file of its own: it changes only when the package does, so it stays cached
        // through game updates instead of riding in whichever chunk the menu or the game puts it in.
        manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined),
      },
    },
  },
  server: {
    port: 5229,
    strictPort: true,
    host: true,
    fs: { allow: [searchForWorkspaceRoot(HERE), MODULES] },
    proxy: {
      '/ws': { target: `ws://localhost:${SERVER_PORT}`, ws: true },
      '/api': { target: `http://localhost:${SERVER_PORT}` },
      '/radio': { target: `http://localhost:${SERVER_PORT}` },
      '/soundtrack': { target: `http://localhost:${SERVER_PORT}` },
    },
  },
});
