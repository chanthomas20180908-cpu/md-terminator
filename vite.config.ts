import { defineConfig } from 'vite';

// The native app shares dist/ with the standalone reader.
export default defineConfig({ build: { emptyOutDir: false } });
