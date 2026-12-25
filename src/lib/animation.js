// Find animated images before drawing them, so extra frames are never lost silently.

const text = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));

function gifIsAnimated(bytes) {
  let offset = 13 + (bytes[10] & 0x80 ? 3 << ((bytes[10] & 7) + 1) : 0), frames = 0;
  const skipBlocks = () => { while (bytes[offset]) offset += bytes[offset] + 1; offset++; };
  while (offset < bytes.length) {
    const kind = bytes[offset++];
    if (kind === 0x21) { offset++; skipBlocks(); }
    else if (kind === 0x2c) {
      if (++frames > 1) return true;
      const flags = bytes[offset + 8];
      offset += 10 + (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
      skipBlocks();
    } else break;
  }
  return false;
}

function pngIsAnimated(bytes, view) {
  for (let offset = 8; offset + 12 <= bytes.length;) {
    if (text(bytes, offset + 4, offset + 8) === 'acTL') return true;
    offset += view.getUint32(offset) + 12;
  }
  return false;
}

function webpIsAnimated(bytes, view) {
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const length = view.getUint32(offset + 4, true), kind = text(bytes, offset, offset + 4);
    if (kind === 'ANIM' || (kind === 'VP8X' && bytes[offset + 8] & 2)) return true;
    offset += 8 + length + (length % 2);
  }
  return false;
}

/** Read the real type of an image from its bytes. Unknown types have an empty format. */
export function identify(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (text(bytes, 0, 4) === 'GIF8') return { format: 'gif', animated: gifIsAnimated(bytes) };
  if (bytes[0] === 137 && text(bytes, 1, 4) === 'PNG') return { format: 'png', animated: pngIsAnimated(bytes, view) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { format: 'jpeg', animated: false };
  if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 12) === 'WEBP') return { format: 'webp', animated: webpIsAnimated(bytes, view) };
  if (text(bytes, 4, 8) === 'ftyp') {
    const brands = text(bytes, 8, Math.min(64, bytes.length));
    if (brands.includes('avis')) return { format: 'avif', animated: true };
    if (brands.includes('avif')) return { format: 'avif', animated: false };
  }
  return { format: '', animated: false };
}
