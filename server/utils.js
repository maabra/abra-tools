// Shared by the server and the browser. Keep this file free of Node and DOM APIs.

export function number(value, min, max, fallback) {
  const n = value === undefined || value === null || value === '' ? fallback : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(max === Infinity ? `Enter a number of at least ${min}.` : `Enter a number between ${min} and ${max}.`);
  }
  return n;
}

/** Parse "3, 1-2" into zero-based page indexes. Order and repeats are preserved. */
export function pages(spec, count) {
  if (!spec?.trim()) return Array.from({ length: count }, (_, i) => i);
  const result = [];
  for (const part of spec.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error('Use page ranges like 1-3, 5, 8-10.');
    const first = Number(match[1]), last = Number(match[2] || match[1]);
    if (first < 1 || last < first || last > count) throw new Error(`Page range must be within 1–${count}.`);
    for (let page = first; page <= last; page++) result.push(page - 1);
    if (result.length > 5000) throw new Error('Select up to 5,000 pages at a time.');
  }
  return result;
}

export function twitterUrl(raw) {
  const hosts = ['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'];
  let url;
  try { url = new URL(String(raw).trim()); } catch { /* handled below */ }
  // Copied links often end in /video/1 or /photo/1.
  const path = url?.pathname.match(/^(\/[A-Za-z0-9_]+\/status\/\d+)(?:\/(?:video|photo)\/\d+)?\/?$/);
  if (!path || url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.includes(url.hostname)) {
    throw new Error('Use a public https://x.com/username/status/123 post link, or upload its MP4.');
  }
  return url.origin + path[1];
}

export function safeName(name) {
  return String(name).replace(/\\/g, '/').split('/').pop().replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-120) || 'file';
}

/** Validate start and duration against a source. An empty duration means "to the end". */
export function clipRange(options, total, longest = Infinity) {
  const start = number(options.start, 0, Infinity, 0);
  if (start >= total) throw new Error(`The start time must be before the end of the video (${total.toFixed(1)} seconds).`);
  const available = Math.min(longest, total - start);
  return { start, duration: Math.min(number(options.duration, 0.01, longest, available), available) };
}

/**
 * Split a size budget into video and audio bitrates.
 * The budget is also bounded by the source's own bitrate, so a file that is already small does not grow.
 */
export function videoBitrate({ cap, duration, wantsAudio, scale, originalRate }) {
  const allowed = cap * 8 / duration * 0.95;
  // Fewer pixels need fewer bits, though not proportionally fewer.
  const useful = Math.max(120_000, originalRate * 0.9 * (scale ** 1.5));
  const total = Math.min(allowed, useful);
  const audio = wantsAudio ? Math.min(96_000, total * 0.15) : 0;
  if (total - audio < 12_000) throw new Error('This size is too small for the video’s length. Increase the limit or use a shorter clip.');
  return { video: total - audio, audio };
}

/** Choose the next GIF size from how far the last attempt missed. Null when it cannot shrink further. */
export function nextGifSize({ width, fps, size, cap, minimum }) {
  if (width <= minimum.width && fps <= minimum.fps) return null;
  const nextFps = Math.max(minimum.fps, fps - 2);
  const factor = Math.sqrt(cap / size * fps / nextFps) * 0.95;
  return { fps: nextFps, width: Math.max(minimum.width, width * Math.min(0.95, Math.max(0.5, factor))) };
}
