import { pages } from '../../server/utils.js';
import { MAX_BATCH_BYTES, MAX_PIXELS } from './limits.js';
import { workerTask } from './job.js';
import { openPdf, pdfProblem } from './pdfjs.js';

/** Render PDF pages to JPEG or PNG. PDF.js needs a page canvas, so this runs outside the worker. */
export function pdfToImagesTask(file, options) {
  return async context => {
    const { signal, update } = context;
    const task = openPdf(new Uint8Array(await file.arrayBuffer()));
    const canvas = document.createElement('canvas'), results = [];
    signal.addEventListener('abort', () => task.destroy().catch(() => {}), { once: true });
    try {
      const doc = await task.promise.catch(error => { throw new Error(`${file.name}: ${pdfProblem(error)}`); });
      const selected = pages(options.pages, doc.numPages);
      const extension = options.imageFormat === 'png' ? 'png' : 'jpg', base = file.name.replace(/\.[^.]+$/, '');
      const digits = String(selected.length).length;
      let total = 0;
      for (const [index, number] of selected.entries()) {
        signal.throwIfAborted();
        update({ message: `Drawing page ${index + 1} of ${selected.length}`, progress: Math.round(index / selected.length * 95) });
        const page = await doc.getPage(number + 1);
        const natural = page.getViewport({ scale: 1 });
        const scale = Math.min(options.dpi / 72, Math.sqrt(MAX_PIXELS / (natural.width * natural.height)));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, background: '#ffffff' }).promise;
        page.cleanup();
        const blob = await new Promise(resolve => canvas.toBlob(resolve, `image/${extension === 'png' ? 'png' : 'jpeg'}`, 0.9));
        if (!blob) throw new Error(`Page ${number + 1} could not be drawn. Try a lower resolution.`);
        total += blob.size;
        if (total > MAX_BATCH_BYTES) throw new Error('These images exceed the 300 MB browser limit. Choose fewer pages or a lower resolution.');
        // A leading counter keeps the chosen order, and keeps repeated pages apart.
        const name = `${base}-${String(index + 1).padStart(digits, '0')}-page-${number + 1}.${extension}`;
        results.push({ id: index, name, path: name, size: blob.size, blob, detail: `${canvas.width} × ${canvas.height}`, preview: true });
      }
      if (results.length < 2) return { results };
      return await workerTask({ tool: 'pack', results })(context);
    } finally {
      canvas.width = canvas.height = 1;
      await task.destroy().catch(() => {});
    }
  };
}
