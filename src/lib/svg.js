import { MAX_PIXELS } from './limits.js';

// SVG needs an HTML image decoder in browsers that cannot decode it in a worker.
// Loading SVG as an image disables scripts and external resource loading.
export async function rasterizeSvg(file) {
  if (!/\.svg$/i.test(file.name)) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height || width * height > MAX_PIXELS) throw new Error('This SVG exceeds the 40-megapixel limit or has no dimensions.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    canvas.width = canvas.height = 1;
    if (!blob) throw new Error('This SVG could not be drawn.');
    return new File([blob], file.name, { type: 'image/png', lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(url);
  }
}
