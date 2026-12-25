import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib';
import { withoutExif } from '../lib/jpeg.js';

export const LEVELS = {
  light: { quality: 0.8, edge: 2400 },
  balanced: { quality: 0.65, edge: 1700 },
  strong: { quality: 0.45, edge: 1200 },
};
const name = text => PDFName.of(text);

/** Number of color channels, or 0 for color spaces that a browser canvas would change. */
function channels(context, colorSpace) {
  const space = context.lookup(colorSpace);
  if (space === name('DeviceRGB')) return 3;
  if (space === name('DeviceGray')) return 1;
  if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) {
    const count = space.lookup(1)?.dict?.lookup(name('N'));
    return count instanceof PDFNumber && [1, 3].includes(count.asNumber()) ? count.asNumber() : 0;
  }
  return 0;
}

function isJpeg(context, dict) {
  let filter = context.lookup(dict.get(name('Filter')));
  if (filter instanceof PDFArray) filter = filter.size() === 1 ? filter.lookup(0) : null;
  return filter === name('DCTDecode');
}

/** Photos that can be recompressed safely. Masks and unusual color handling are left alone. */
function findPhotos(context) {
  const images = [], masks = new Set();
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(name('Subtype')) !== name('Image')) continue;
    for (const key of ['SMask', 'Mask']) {
      const mask = object.dict.get(name(key));
      if (mask instanceof PDFRef) masks.add(mask.toString());
    }
    images.push([ref, object]);
  }
  return images.filter(([ref, { dict }]) => {
    if (masks.has(ref.toString()) || !isJpeg(context, dict) || !channels(context, dict.get(name('ColorSpace')))) return false;
    if (dict.has(name('Decode')) || dict.lookup(name('Mask')) instanceof PDFArray) return false;
    const soft = dict.lookup(name('SMask'));
    return !soft?.dict?.has(name('Matte'));
  });
}

async function shrink(context, stream, { quality, edge }) {
  const original = stream.getContents();
  const jpeg = withoutExif(original);
  const bitmap = await createImageBitmap(jpeg instanceof Blob ? jpeg : new Blob([jpeg], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
  try {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height), drawing = canvas.getContext('2d');
    drawing.imageSmoothingQuality = 'high';
    drawing.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    canvas.width = canvas.height = 1;
    if (blob.size >= original.length * 0.95) return null;
    const dict = PDFDict.fromMapWithContext(new Map(stream.dict.asMap()), context);
    dict.set(name('Width'), PDFNumber.of(width));
    dict.set(name('Height'), PDFNumber.of(height));
    dict.set(name('BitsPerComponent'), PDFNumber.of(8));
    dict.set(name('Filter'), name('DCTDecode'));
    dict.delete(name('DecodeParms'));
    // The canvas always writes three channels, so gray photos need a matching color space.
    if (channels(context, dict.get(name('ColorSpace'))) === 1) dict.set(name('ColorSpace'), name('DeviceRGB'));
    return PDFRawStream.of(dict, new Uint8Array(await blob.arrayBuffer()));
  } finally {
    bitmap.close();
  }
}

/** Recompress the JPEG photos inside a PDF. Text, drawings, links and forms are not touched. */
export async function compressImages(doc, level, onProgress) {
  const settings = LEVELS[level] || LEVELS.balanced, photos = findPhotos(doc.context);
  for (const [index, [ref, stream]] of photos.entries()) {
    onProgress(index + 1, photos.length);
    // A photo that the browser cannot decode simply stays as it is.
    const smaller = await shrink(doc.context, stream, settings).catch(() => null);
    if (smaller) doc.context.assign(ref, smaller);
  }
}
