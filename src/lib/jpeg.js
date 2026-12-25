/** Visit the marker segments before the image data. Return true from `visit` to stop. */
function segments(bytes, visit) {
  for (let offset = 2; offset + 4 <= bytes.length && bytes[offset] === 0xff;) {
    const marker = bytes[offset + 1], length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xda || length < 2) return offset;
    if (visit(marker, offset, length + 2)) return offset;
    offset += length + 2;
  }
  return -1;
}

/** EXIF orientation, 1 to 8. Returns 1 when it is missing or unreadable. */
export function jpegOrientation(bytes) {
  let orientation = 1;
  segments(bytes, (marker, offset, length) => {
    if (marker !== 0xe1 || String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)) !== 'Exif') return false;
    try {
      const view = new DataView(bytes.buffer, bytes.byteOffset + offset + 10, length - 10);
      const little = view.getUint16(0) === 0x4949, start = view.getUint32(4, little);
      for (let i = 0; i < view.getUint16(start, little); i++) {
        const entry = start + 2 + i * 12;
        if (view.getUint16(entry, little) === 0x0112) orientation = view.getUint16(entry + 8, little);
      }
    } catch { /* A damaged EXIF block means no orientation. */ }
    return true;
  });
  return orientation >= 1 && orientation <= 8 ? orientation : 1;
}

/** Remove EXIF. PDF viewers ignore EXIF orientation, so browsers must not apply it either. */
export function withoutExif(bytes) {
  const parts = [bytes.subarray(0, 2)];
  const end = segments(bytes, (marker, offset, length) => {
    if (marker !== 0xe1) parts.push(bytes.subarray(offset, offset + length));
    return false;
  });
  if (end < 0) return bytes;
  return new Blob([...parts, bytes.subarray(end)], { type: 'image/jpeg' });
}
