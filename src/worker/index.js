import { zipSync } from 'fflate';
import { MAX_BATCH_BYTES } from '../lib/limits.js';

const report = (message, progress) => self.postMessage({ type: 'progress', message, progress });

async function pack(results) {
  // A null prototype keeps unusual filenames such as __proto__ as plain keys.
  const entries = Object.create(null);
  for (const result of results) entries[result.path] = new Uint8Array(await result.blob.arrayBuffer());
  return new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' });
}

self.onmessage = async ({ data }) => {
  const { tool, files = [], options = {} } = data;
  const results = data.results || [], warnings = [];
  let total = 0;
  const add = (blob, { name, path = name, ...extra }) => {
    total += blob.size;
    if (total > MAX_BATCH_BYTES) throw new Error('Outputs exceed the 300 MB browser limit. Process fewer files at once.');
    results.push({ id: results.length, name, path, size: blob.size, blob, ...extra });
  };
  try {
    if (tool !== 'pack') {
      if (!files.length) throw new Error('Choose files first.');
      if (files.reduce((sum, file) => sum + file.size, 0) > MAX_BATCH_BYTES) throw new Error('Choose up to 300 MB of files per batch.');
      const { process } = tool === 'pdf' ? await import('./pdf.js') : await import('./images.js');
      await process({ files, options, paths: data.paths, originalSizes: data.originalSizes, add, warn: text => warnings.push(text), report });
      if (!results.length) throw new Error(warnings.splice(0).join('\n') || 'There was nothing to process.');
    }
    let zip;
    if (results.length > 1) {
      report('Packing your downloads…', 96);
      zip = await pack(results);
    }
    self.postMessage({ type: 'done', results, warnings, zip });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message || 'Processing failed. Try smaller files.', warnings });
  }
};
