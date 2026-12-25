import { getDocument, GlobalWorkerOptions, PDFWorker } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;
export const createPdfWorker = () => new PDFWorker();

/** Open a PDF with PDF.js. Await `.promise`, and call `.destroy()` when finished with the document. */
export function openPdf(data, worker) {
  const task = getDocument({
    data, worker, isEvalSupported: false, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/',
  });
  // Password-protected PDFs must be unlocked first; do not leave a pending password prompt.
  task.onPassword = update => update(new Error('Password-protected PDF.'));
  return task;
}

export function pdfProblem(error) {
  if (error.name === 'PasswordException' || /password|destroyed/i.test(error.message)) return 'Unlock this PDF before adding it.';
  if (error.name === 'InvalidPDFException') return 'This does not look like a valid PDF.';
  return error.message;
}
