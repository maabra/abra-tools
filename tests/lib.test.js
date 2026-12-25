import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { identify } from '../src/lib/animation.js';
import { droppedFiles, keyOf, outputName, sortFiles } from '../src/lib/files.js';
import { bytes, change, clock } from '../src/lib/format.js';
import { jpegOrientation, withoutExif } from '../src/lib/jpeg.js';

const frame = background => ({ create: { width: 8, height: 8, channels: 3, background } });
const still = sharp(frame('#f00'));
const animated = sharp([frame('#f00'), frame('#00f')].map(input => ({ ...input })), { join: { animated: true } });

test('image types come from the bytes, and only real animations are flagged', async () => {
  for (const format of ['gif', 'png', 'jpeg', 'webp', 'avif']) {
    assert.deepEqual(identify(await still.clone().toFormat(format).toBuffer()), { format, animated: false }, format);
  }
  for (const format of ['gif', 'webp']) {
    assert.deepEqual(identify(await animated.clone().toFormat(format).toBuffer()), { format, animated: true }, format);
  }
});
test('damaged and tiny files are unknown rather than an error', () => {
  for (const data of [[], [1], [0xff, 0xd8], [...Buffer.from('GIF89a')], [137, 80, 78, 71], [...Buffer.from('RIFF1234WEBP')]]) {
    assert.equal(identify(Uint8Array.from(data)).animated, false);
  }
});
test('JPEG orientation is read and EXIF can be removed', async () => {
  const turned = await still.clone().withMetadata({ orientation: 6 }).jpeg().toBuffer();
  assert.equal(jpegOrientation(turned), 6);
  const clean = Buffer.from(await withoutExif(turned).arrayBuffer());
  assert.equal(jpegOrientation(clean), 1);
  assert.equal((await sharp(clean).metadata()).width, 8);
  assert.equal(jpegOrientation(await still.clone().jpeg().toBuffer()), 1);
  assert.equal(jpegOrientation(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 9, 69, 120, 105, 102, 0])), 1);
});
test('output names stay unique without regard to case, and keep folders in the ZIP path', () => {
  const taken = new Set();
  assert.deepEqual(outputName('trip/a.png', 'webp', taken), { name: 'a.webp', path: 'trip/a.webp' });
  assert.deepEqual(outputName('trip/A.jpg', 'webp', taken), { name: 'A-2.webp', path: 'trip/A-2.webp' });
  assert.deepEqual(outputName('../../etc/b.png', 'png', taken), { name: 'b.png', path: 'etc/b.png' });
});
test('system files are ignored and unusable files are reported', () => {
  const list = [{ name: '.DS_Store' }, { name: 'Thumbs.db' }, { name: 'a.pdf' }, { name: 'b.txt' }];
  const { usable, rejected } = sortFiles(list, file => file.name.endsWith('.pdf'));
  assert.deepEqual([usable.length, rejected.length], [1, 1]);
});
test('dropped folders are read completely, including large ones', async () => {
  const fileEntry = name => ({ name, isFile: true, file: resolve => resolve(new File(['x'], name)) });
  const folder = (name, children) => ({
    name, isDirectory: true,
    createReader() { const rest = [...children]; return { readEntries: resolve => resolve(rest.splice(0, 100)) }; },
  });
  const entry = folder('trip', [...Array.from({ length: 150 }, (_, i) => fileEntry(`${i}.png`)), folder('day', [fileEntry('0.png')])]);
  const files = await droppedFiles({ items: [{ kind: 'file', webkitGetAsEntry: () => entry }], files: [] });
  assert.equal(files.length, 151);
  assert.equal(files.at(-1).relativePath, 'trip/day/0.png');
  assert.notEqual(keyOf(files[0]), keyOf(files.at(-1)));
});
test('sizes, times and changes are easy to read', () => {
  assert.deepEqual([bytes(12), bytes(1500), bytes(2_345_678)], ['12 B', '1.5 KB', '2.35 MB']);
  assert.deepEqual([clock(0), clock(59.96), clock(61.5)], ['0:00.0', '1:00.0', '1:01.5']);
  assert.deepEqual([change(100, 40), change(100, 150), change(100, 100), change(undefined, 1)], ['60% smaller', '50% larger', 'same size', '']);
});
