import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  root: frontendRoot,
  test: {
    environment: 'jsdom',
    setupFiles: [path.join(frontendRoot, 'tests', 'setup.js')],
    globals: true,
  },
});
