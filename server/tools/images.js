import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { number, safeName } from '../utils.js';

const PIXEL_LIMIT = { limitInputPixels: 100_000_000 };
const FORMATS = ['webp', 'avif', 'jpeg', 'png'];

// The web app handles images in the browser. This endpoint is kept for API clients.
export async function imagesTool(job, addResult) {
  const { files, options } = job;
  if (!files.length) throw new Error('Choose images first.');
  const quality = number(options.quality, 1, 100, 80);
  const width = Math.round(number(options.width, 16, 16000, 2400));
  const format = FORMATS.includes(options.format) ? options.format : 'webp';
  for (const [index, file] of files.entries()) {
    if (job.cancelled) throw new Error('Cancelled.');
    job.message = `Optimizing image ${index + 1} of ${files.length}`;
    job.progress = Math.round(index / files.length * 95);
    try {
      const metadata = await sharp(file.path, PIXEL_LIMIT).metadata();
      if ((metadata.pages || 1) > 1) throw new Error('Animated and multipage images are skipped to preserve their frames.');
      let pipeline = sharp(file.path, PIXEL_LIMIT).rotate().resize({ width, withoutEnlargement: true });
      if (format === 'jpeg') pipeline = pipeline.flatten({ background: '#ffffff' });
      const dest = path.join(job.dir, `${index}.${format}`);
      const encoding = format === 'png'
        ? { compressionLevel: 9, palette: true, quality }
        : { quality, ...(format === 'jpeg' ? {} : { effort: format === 'avif' ? 5 : 6 }) };
      await pipeline.toFormat(format, encoding).toFile(dest);
      const { size } = await fs.stat(dest);
      // Keep a smaller original only when its format and dimensions already match the request.
      if (size >= file.size && metadata.format === format && metadata.width <= width) await fs.copyFile(file.path, dest);
      const base = safeName(file.originalname).replace(/\.[^.]+$/, '');
      await addResult(dest, `${index + 1}-${base}.${format === 'jpeg' ? 'jpg' : format}`, { original: file.size });
    } catch (error) {
      job.warnings.push(`${safeName(file.originalname)}: ${error.message}`);
    }
  }
  if (!job.results.length) throw new Error(job.warnings.join('\n') || 'No supported images found.');
}
