import { promises as fs } from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { pages } from '../utils.js';

// The web app handles PDFs in the browser. This endpoint is kept for API clients.
export async function pdfTool(job, addResult) {
  const { files, options } = job;
  if (!files.length) throw new Error('Choose at least one PDF.');
  const save = async (doc, name) => {
    const dest = path.join(job.dir, `${job.results.length}.pdf`);
    await fs.writeFile(dest, await doc.save());
    await addResult(dest, name);
  };
  const open = async file => PDFDocument.load(await fs.readFile(file.path));

  if (options.mode === 'merge') {
    const out = await PDFDocument.create();
    for (const file of files) {
      job.message = `Reading ${file.originalname}`;
      const doc = await open(file);
      for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page);
    }
    return save(out, 'merged.pdf');
  }
  if (files.length !== 1) throw new Error('Select one PDF to separate.');
  const doc = await open(files[0]);
  const selected = pages(options.pages, doc.getPageCount());
  const groups = options.mode === 'each' ? selected.map(page => [page]) : [selected];
  for (const [index, group] of groups.entries()) {
    const out = await PDFDocument.create();
    for (const page of await out.copyPages(doc, group)) out.addPage(page);
    await save(out, options.mode === 'each' ? `${index + 1}-page-${group[0] + 1}.pdf` : 'extracted-pages.pdf');
  }
}
