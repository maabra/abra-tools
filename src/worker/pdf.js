import { degrees, PDFDocument } from 'pdf-lib';
import { pages } from '../../server/utils.js';
import { outputName } from '../lib/files.js';
import { MAX_ORGANIZER_PAGES } from '../lib/limits.js';
import { compressImages } from './pdf-compress.js';

async function open(file) {
  try {
    return await PDFDocument.load(await file.arrayBuffer());
  } catch (error) {
    throw new Error(/encrypted/i.test(error.message)
      ? `${file.name} is password-protected. Unlock it before adding it.`
      : `${file.name} could not be read. It may be damaged.`);
  }
}
const toBlob = async doc => new Blob([await doc.save()], { type: 'application/pdf' });

/**
 * Copy pages in one call per document. PDF pages share fonts and images, and a separate
 * call for every page would store another copy of them each time.
 */
async function copyInto(out, doc, indices) {
  for (const page of await out.copyPages(doc, indices)) out.addPage(page);
}

async function organize({ files, options, add, report }) {
  const plan = options.organizedPages;
  if (!Array.isArray(plan) || !plan.length) throw new Error('Keep at least one page to create your PDF.');
  if (plan.length > MAX_ORGANIZER_PAGES) throw new Error('Organize up to 2,000 pages per batch.');
  const out = await PDFDocument.create(), used = [...new Set(plan.map(item => item.file))], ordered = new Array(plan.length);
  for (const [step, fileIndex] of used.entries()) {
    if (!files[fileIndex]) throw new Error('The page selection changed. Please check your pages and try again.');
    report(`Organizing pages from PDF ${step + 1} of ${used.length}`, Math.round(step / used.length * 85));
    const doc = await open(files[fileIndex]), count = doc.getPageCount();
    const positions = [...plan.keys()].filter(position => plan[position].file === fileIndex);
    if (positions.some(position => !(plan[position].page < count))) throw new Error('A selected page no longer exists. Add the PDF again.');
    const copies = await out.copyPages(doc, positions.map(position => plan[position].page));
    copies.forEach((page, i) => {
      const turn = page.getRotation().angle + plan[positions[i]].rotation;
      page.setRotation(degrees(((turn % 360) + 360) % 360));
      ordered[positions[i]] = page;
    });
  }
  ordered.forEach(page => out.addPage(page));
  report('Writing your PDF…', 90);
  add(await toBlob(out), { name: 'organized.pdf' });
}

async function merge({ files, add, report }) {
  const out = await PDFDocument.create();
  for (const [index, file] of files.entries()) {
    report(`Reading PDF ${index + 1} of ${files.length}`, Math.round(index / files.length * 85));
    const doc = await open(file);
    await copyInto(out, doc, doc.getPageIndices());
  }
  report('Writing your PDF…', 90);
  add(await toBlob(out), { name: 'merged.pdf' });
}

async function separate({ files, options, add, report }) {
  if (files.length !== 1) throw new Error('Select one PDF to separate.');
  const doc = await open(files[0]), selected = pages(options.pages, doc.getPageCount());
  const base = files[0].name.replace(/\.[^.]+$/, '');
  if (options.mode === 'extract') {
    const out = await PDFDocument.create();
    await copyInto(out, doc, selected);
    return add(await toBlob(out), { name: `${base}-extracted.pdf` });
  }
  const digits = String(selected.length).length;
  for (const [index, page] of selected.entries()) {
    report(`Copying page ${index + 1} of ${selected.length}`, Math.round(index / selected.length * 90));
    const out = await PDFDocument.create();
    await copyInto(out, doc, [page]);
    add(await toBlob(out), { name: `${base}-${String(index + 1).padStart(digits, '0')}-page-${page + 1}.pdf` });
  }
}

async function compress({ files, options, add, warn, report }) {
  const taken = new Set();
  for (const [index, file] of files.entries()) {
    const label = files.length > 1 ? ` in PDF ${index + 1} of ${files.length}` : '';
    let blob;
    try {
      const doc = await open(file);
      await compressImages(doc, options.compression, (done, count) => {
        report(`Shrinking photo ${done} of ${count}${label}`, Math.round((index + done / count) / files.length * 90));
      });
      blob = await toBlob(doc);
    } catch (error) { warn(error.message); continue; }
    if (blob.size >= file.size) {
      warn(`${file.name} has no photos that can be made smaller, so there is no new file for it.`);
      continue;
    }
    const { name } = outputName(file.name.replace(/\.[^.]+$/, '') + '-smaller.pdf', 'pdf', taken);
    add(blob, { name, original: file.size });
  }
}

const MODES = { organize, merge, extract: separate, each: separate, compress };
export function process(context) {
  const mode = MODES[context.options.mode];
  if (!mode) throw new Error('Unknown PDF mode.');
  return mode(context);
}
