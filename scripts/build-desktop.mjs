import { cpSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const clientDir = resolve(distDir, 'client');
const desktopDir = resolve(distDir, 'desktop');

await build({
  configFile: false,
  plugins: [react()],
  build: {
    target: ['es2020', 'safari14', 'ios14'],
    outDir: 'dist/desktop',
    rollupOptions: { input: 'desktop.html' },
  },
});

cpSync(desktopDir, distDir, { recursive: true });
cpSync(clientDir, distDir, { recursive: true });
rmSync(desktopDir, { recursive: true, force: true });
rmSync(clientDir, { recursive: true, force: true });
