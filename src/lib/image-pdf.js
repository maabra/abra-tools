import { PDFDocument } from 'pdf-lib';
import { identify } from './animation.js';
import { keyOf } from './files.js';
import { jpegOrientation } from './jpeg.js';
import { MAX_PIXELS } from './limits.js';
import { rasterizeSvg } from './svg.js';

const LONG_EDGE = 842; // A4 height in points
const POINTS_PER_PIXEL = 0.75; // 96 pixels per inch, so small images are not blown up

async function redraw(file) {
  const bitmap = await createImageBitmap(await rasterizeSvg(file), { imageOrientation: 'from-image' })
    .catch(() => { throw new Error('Your browser cannot read this image. Export it as PNG or JPEG first.'); });
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('This image exceeds the 40-megapixel limit.');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    canvas.width = canvas.height = 1;
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

/** Make a one-page PDF from an image, so photos and scans work in every PDF mode. */
export async function imageToPdf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { format } = identify(bytes), doc = await PDFDocument.create();
  let image;
  // Upright JPEG and PNG data goes in unchanged. Everything else is drawn first.
  try {
    if (format === 'jpeg' && jpegOrientation(bytes) === 1) image = await doc.embedJpg(bytes);
    else if (format === 'png') image = await doc.embedPng(bytes);
  } catch { /* Unusual files can still be drawn by the browser. */ }
  image ||= await doc.embedJpg(await redraw(file));
  const scale = Math.min(POINTS_PER_PIXEL, LONG_EDGE / Math.max(image.width, image.height));
  const width = image.width * scale, height = image.height * scale;
  doc.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  const pdf = new File([await doc.save()], file.name.replace(/\.[^.]+$/, '') + '.pdf', { type: 'application/pdf', lastModified: file.lastModified });
  pdf.sourceKey = keyOf(file);
  return pdf;
}
