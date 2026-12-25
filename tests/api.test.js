import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { hostingConfig } from '../server/hosting.js';
import { JobQueue } from '../server/jobs.js';
import { makeVideo } from './helpers.mjs';

let base, server, queue, root, scratch, video;
before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'abra-api-'));
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'abra-fixtures-'));
  queue = new JobQueue(root);
  server = createApp({ hosting: hostingConfig({}), queue, dist: null }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  await makeVideo(path.join(scratch, 'clip.mp4'), { seconds: 4, sound: true });
  video = await fs.readFile(path.join(scratch, 'clip.mp4'));
});
after(async () => {
  server.close();
  await queue.close();
  await fs.rm(scratch, { recursive: true, force: true });
  await assert.rejects(fs.access(root), 'closing the queue removes every temporary file');
});

async function post(tool, files = [], options = {}) {
  const form = new FormData();
  form.append('tool', tool);
  for (const [key, value] of Object.entries(options)) form.append(key, value);
  for (const [name, data] of files) form.append('files', new Blob([data]), name);
  const response = await fetch(`${base}/api/jobs`, { method: 'POST', body: form });
  return { status: response.status, body: await response.json() };
}
async function finish(id) {
  for (;;) {
    const job = await (await fetch(`${base}/api/jobs/${id}`)).json();
    if (!['queued', 'processing'].includes(job.status)) return job;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}
const process = async (...args) => finish((await post(...args)).body.id);

test('unknown tools, jobs and routes return clear JSON errors', async () => {
  assert.equal((await post('constructor', [['a.txt', 'x']])).status, 400);
  assert.deepEqual(await fs.readdir(root), [], 'rejected uploads are deleted');
  const missing = await fetch(`${base}/api/jobs/nope`);
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).error, /expired/);
  assert.equal((await fetch(`${base}/api/nothing`)).status, 404);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
});

test('requests for another host are refused', async () => {
  const status = await new Promise((resolve, reject) => {
    http.get(`${base}/api/jobs/x`, { headers: { Host: 'evil.example' } }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(status, 403);
});

test('playlists cannot make FFmpeg read other files', async () => {
  const target = path.join(scratch, 'clip.mp4');
  const playlists = {
    'list.m3u8': `#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nfile://${target}\n#EXT-X-ENDLIST\n`,
    'list.mp4': `ffconcat version 1.0\nfile '${target}'\n`,
  };
  for (const [name, text] of Object.entries(playlists)) {
    const job = await process('inspect', [[name, text]]);
    assert.equal(job.status, 'error', name);
    assert.ok(!job.message.includes(root), 'errors do not reveal server paths');
  }
});

test('an inspected video can be previewed, trimmed twice and then deleted', async () => {
  const source = await process('inspect', [['clip.mp4', video]]);
  assert.equal(source.metadata.width, 320);
  assert.equal(source.metadata.size, video.length);
  const range = await fetch(`${base}/api/jobs/${source.id}/source`, { headers: { Range: 'bytes=0-9' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('x-content-type-options'), 'nosniff');

  const squeezed = await process('video', [], { sourceId: source.id, target: '1', start: '1', duration: '2' });
  assert.equal(squeezed.status, 'done', squeezed.message);
  assert.match(squeezed.results[0].detail, /320 × 240 · 2\.\d s/);
  const gif = await process('gif', [], { sourceId: source.id, start: '1', duration: '2', speed: '2', fps: '10', width: '100', limit: 'false' });
  assert.equal(gif.status, 'done', gif.message);
  assert.match(gif.results[0].detail, /100 × 75 · 10 fps · 1\.0 s/);

  await fetch(`${base}/api/jobs/${source.id}`, { method: 'DELETE' });
  assert.equal((await fetch(`${base}/api/jobs/${source.id}`)).status, 404);
  await assert.rejects(fs.access(path.join(root, source.id)));
});

test('GIFs and recordings without a stored duration can be converted', async () => {
  const gif = await process('gif', [['clip.mp4', video]], { width: '80', fps: '5', limit: 'false' });
  const bytes = Buffer.from(await (await fetch(`${base}/api/jobs/${gif.id}/files/0`)).arrayBuffer());
  const source = await process('inspect', [['animation.gif', bytes]]);
  assert.equal(source.status, 'done', source.message);
  assert.ok(Math.abs(source.metadata.duration - 4) < 0.3, `${source.metadata.duration}`);
  const again = await process('gif', [], { sourceId: source.id, width: '40' });
  assert.equal(again.status, 'done', again.message);
});

test('a generous limit does not inflate a small video', async () => {
  const job = await process('video', [['clip.mp4', video]], { target: '50' });
  assert.equal(job.status, 'done', job.message);
  assert.ok(job.results[0].size < video.length * 1.1, `${job.results[0].size} vs ${video.length}`);
});

test('results are named after their source, in any alphabet', async () => {
  const job = await process('gif', [['Привет ünï.mp4', video]], { width: '32', fps: '2', limit: 'false' });
  assert.equal(job.results[0].name, 'Привет ünï.gif');
});

test('a start time after the end is explained', async () => {
  const job = await process('gif', [['clip.mp4', video]], { start: '10' });
  assert.equal(job.status, 'error');
  assert.match(job.message, /before the end/);
});

test('queued and running jobs can be cancelled, and their files are removed', async () => {
  const jobs = await Promise.all([1, 2].map(() => post('video', [['clip.mp4', video]], { target: '1' })));
  for (const { body } of jobs) await fetch(`${base}/api/jobs/${body.id}`, { method: 'DELETE' });
  for (const { body } of jobs) assert.equal((await finish(body.id)).status, 'cancelled');
  await new Promise(resolve => setTimeout(resolve, 200));
  for (const { body } of jobs) await assert.rejects(fs.access(path.join(root, body.id)));
});

test('finished jobs expire after an hour', async () => {
  const job = await process('inspect', [['clip.mp4', video]]);
  await queue.sweep(Date.now() + 61 * 60 * 1000);
  assert.equal(queue.get(job.id), undefined);
});
