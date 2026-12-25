import path from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig, normalizePath } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

// PDF.js loads these at run time from /pdfjs/<name>/. The plugin keeps the source folders,
// so "node_modules/pdfjs-dist" has to be stripped.
const pdfjsAssets = ['cmaps', 'standard_fonts', 'wasm'].map(name => ({
  src: normalizePath(path.resolve('node_modules/pdfjs-dist', name)),
  dest: 'pdfjs',
  rename: { stripBase: 2 },
}));

export default defineConfig({
  plugins: [vue(), viteStaticCopy({ targets: pdfjsAssets })],
  worker: { format: 'es' },
  optimizeDeps: {
    exclude: ['@jsquash/avif'],
    // Found late, inside the worker, these would reload the page during the first job.
    include: ['fflate', 'pdf-lib', 'pdfjs-dist'],
  },
});
