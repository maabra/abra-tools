import test from 'node:test';
import assert from 'node:assert/strict';
import { clipRange, nextGifSize, number, pages, safeName, twitterUrl, videoBitrate } from '../server/utils.js';

test('page ranges preserve explicit order and repeats', () => assert.deepEqual(pages('3, 1-2, 3', 3), [2, 0, 1, 2]));
test('empty range selects all pages', () => assert.deepEqual(pages('', 3), [0, 1, 2]));
test('invalid page ranges fail before copying', () => {
  for (const value of ['0', '4', '3-1', '1,,2', '-1', '2.5', '1-99999999']) assert.throws(() => pages(value, 3));
});
test('repeated ranges cannot grow without limit', () => assert.throws(() => pages(Array(100).fill('1-100').join(','), 100), /5,000/));
test('limits reject nonfinite and out of range numbers', () => {
  for (const value of ['NaN', 'Infinity', -1, 1001]) assert.throws(() => number(value, 0.1, 1000, 8));
  assert.equal(number('', 0.1, 1000, 8), 8);
  assert.equal(number(null, 0.1, 1000, 8), 8);
});
test('Twitter links restricted to public post URLs', () => {
  assert.equal(twitterUrl('https://x.com/alice/status/123?s=20'), 'https://x.com/alice/status/123');
  assert.equal(twitterUrl(' https://mobile.twitter.com/alice/status/123/video/1 '), 'https://mobile.twitter.com/alice/status/123');
  for (const url of ['http://x.com/a/status/1', 'https://127.0.0.1/a/status/1', 'https://x.com.evil.com/a/status/1', 'https://x.com:4430/a/status/1', 'https://u:p@x.com/a/status/1', 'https://x.com/a/status/1/other', 'not a link', '']) {
    assert.throws(() => twitterUrl(url), /Use a public/);
  }
});
test('download filenames cannot traverse paths', () => assert.equal(safeName('../../a\\b.jpg'), 'b.jpg'));

test('clip ranges stay inside the source', () => {
  assert.deepEqual(clipRange({}, 100, 60), { start: 0, duration: 60 });
  assert.deepEqual(clipRange({ start: '95', duration: '20' }, 100, 60), { start: 95, duration: 5 });
  assert.deepEqual(clipRange({ start: '', duration: '' }, 100), { start: 0, duration: 100 });
  assert.throws(() => clipRange({ start: '100' }, 100), /before the end/);
  assert.throws(() => clipRange({ duration: '61' }, 100, 60), /between/);
  assert.throws(() => clipRange({ duration: '0' }, 100), /at least/);
});
test('video bitrates follow the limit, and never exceed what the source needs', () => {
  const base = { duration: 10, wantsAudio: true, scale: 1, originalRate: 10e6 };
  const tight = videoBitrate({ ...base, cap: 1e6 });
  assert.ok((tight.video + tight.audio) * 10 / 8 <= 1e6);
  const generous = videoBitrate({ ...base, cap: 1e9 });
  assert.ok(generous.video + generous.audio <= 10e6);
  assert.throws(() => videoBitrate({ ...base, cap: 1e4 }), /too small/);
});
test('GIF retries shrink towards the limit and stop at the minimum', () => {
  const minimum = { width: 64, fps: 5 };
  const next = nextGifSize({ width: 640, fps: 15, size: 20e6, cap: 5e6, minimum });
  assert.ok(next.width >= 320 && next.width < 400);
  assert.equal(next.fps, 13);
  assert.equal(nextGifSize({ width: 64, fps: 5, size: 2, cap: 1, minimum }), null);
});
