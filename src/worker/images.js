import { number } from '../../server/utils.js';
import { identify } from '../lib/animation.js';
import { outputName } from '../lib/files.js';
import { MAX_PIXELS } from '../lib/limits.js';

const FORMATS = ['webp', 'avif', 'jpeg', 'png'];

async function decode(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { format, animated } = identify(bytes);
  if (animated) throw new Error('Animated images are skipped so no frames are lost. The GIF tool can shrink animated GIFs.');
  try {
    return { format, bitmap: await createImageBitmap(file, { imageOrientation: 'from-image' }) };
  } catch {
    if (/\.(tiff?|heic|heif|raw|cr2|nef|arw|dng)$/i.test(file.name)) {
      throw new Error('Your browser cannot open this format. Export it as PNG or JPEG first.');
    }
    throw new Error('This image could not be read. It may be damaged or in an unsupported format.');
  }
}

function draw(bitmap, width, height, format) {
  const canvas = new OffscreenCanvas(width, height), context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser does not support image processing. Try a current Chrome, Edge, Firefox or Safari.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  if (format === 'jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); }
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

async function encode(canvas, format, quality) {
  if (format === 'avif') {
    const { encodeAvif } = await import('./avif.js');
    return encodeAvif(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height), quality);
  }
  const type = `image/${format}`;
  const blob = await canvas.convertToBlob({ type, quality: quality / 100 });
  if (blob.type !== type) throw new Error(`Your browser cannot create ${format.toUpperCase()} files. Try PNG or JPEG.`);
  return blob;
}

/** Find the best quality that fits the limit. Returns the smallest attempt when none does. */
async function encodeWithin(canvas, format, quality, limit) {
  let best = await encode(canvas, format, quality);
  if (best.size <= limit || format === 'png') return best;
  let low = 10, high = quality - 1, fitting = null;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2), attempt = await encode(canvas, format, middle);
    if (attempt.size <= limit) { fitting = attempt; low = middle + (format === 'avif' ? 8 : 3); }
    else { if (attempt.size < best.size) best = attempt; high = middle - 1; }
  }
  return fitting || best;
}

async function convert(file, options) {
  const { bitmap, format: original } = await decode(file);
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('This image exceeds the 40-megapixel browser limit.');
    const format = options.format === 'same' ? (FORMATS.includes(original) ? original : 'webp') : options.format;
    if (!FORMATS.includes(format)) throw new Error('Unsupported output format.');
    let scale = Math.min(1, options.width / bitmap.width, options.height / bitmap.height);
    for (let attempt = 0; ; attempt++) {
      const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = draw(bitmap, width, height, format);
      const blob = await encodeWithin(canvas, format, options.quality, options.limit);
      canvas.width = canvas.height = 1;
      if (blob.size <= options.limit) return { blob, format, width, height };
      if (attempt === 7 || Math.max(width, height) <= 16) throw new Error('This image cannot fit the size limit. Try a larger limit.');
      scale *= Math.min(0.85, Math.max(0.35, Math.sqrt(options.limit / blob.size) * 0.95));
    }
  } finally {
    bitmap.close();
  }
}

export async function process({ files, options, paths, originalSizes, add, warn, report }) {
  const settings = {
    format: options.format,
    width: number(options.width, 16, 16000, 16000),
    height: number(options.height, 16, 16000, 16000),
    quality: Math.round(number(options.quality, 1, 100, 80)),
    limit: options.limit ? number(options.targetKb, 1, 100_000, 500) * 1000 : Infinity,
  };
  const taken = new Set();
  for (const [index, file] of files.entries()) {
    report(`Optimizing image ${index + 1} of ${files.length}`, Math.round(index / files.length * 95));
    let result;
    try { result = await convert(file, settings); } catch (error) { warn(`${paths[index]}: ${error.message}`); continue; }
    const { blob, format, width, height } = result;
    add(blob, {
      ...outputName(paths[index], format === 'jpeg' ? 'jpg' : format, taken),
      original: originalSizes[index], source: index, detail: `${width} × ${height}`, preview: true,
    });
  }
}
