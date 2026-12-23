import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // works under any path
  server: { fs: { allow: ['..'] } }, // the page imports the engine from ../src
  build: { chunkSizeWarningLimit: 1500 }, // the Stellar SDK, loaded only when a test starts
});
