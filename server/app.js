import express from 'express';
import multer from 'multer';
import { ZipArchive } from 'archiver';
import { promises as fs } from 'node:fs';
import { allowedRequest } from './hosting.js';
import { isTool } from './jobs.js';

const UPLOAD_LIMITS = { fileSize: 1024 ** 3, files: 200, fields: 30, fieldSize: 10_000 };

// 'wasm-unsafe-eval' is for the AVIF encoder; blob: covers previews, results and PDF.js.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "media-src 'self' blob:", "font-src 'self' blob: data:",
  "connect-src 'self' blob: data:", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'",
  "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export function createApp({ hosting, queue, dist }) {
  const app = express();
  const upload = multer({ dest: queue.root, limits: UPLOAD_LIMITS, defParamCharset: 'utf8' });
  const discard = files => Promise.all((files || []).map(file => fs.rm(file.path, { force: true }).catch(() => {})));
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    // Vite's development client needs inline scripts and a websocket.
    if (dist) res.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    next();
  });
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  // Hosted requests use the explicitly configured public origin. Keep local access local.
  app.use('/api', (req, res, next) => {
    if (!allowedRequest(hosting, req.hostname, req.headers.origin, req.headers.host)) {
      return res.status(403).json({ error: 'This host or request origin is not allowed. Check PUBLIC_ORIGIN.' });
    }
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.post('/api/jobs', (req, res, next) => {
    if (queue.full) return res.status(429).json({ error: 'The queue is full. Please try again shortly.' });
    next();
  }, upload.array('files', UPLOAD_LIMITS.files), async (req, res) => {
    const { tool, ...options } = req.body || {};
    if (!isTool(tool)) {
      await discard(req.files);
      return res.status(400).json({ error: 'Unknown tool.' });
    }
    const job = await queue.add(tool, options, req.files || []);
    res.json({ id: job.id });
  });

  app.param('id', (req, res, next, id) => {
    req.job = queue.get(id);
    if (!req.job && req.method !== 'DELETE') return res.status(404).json({ error: 'This job has expired. Run the tool again.' });
    next();
  });
  const finished = (req, res, next) => req.job.status === 'done' ? next() : res.status(404).json({ error: 'These files are not available.' });

  app.get('/api/jobs/:id', (req, res) => res.json(queue.describe(req.job)));
  app.delete('/api/jobs/:id', async (req, res) => {
    await queue.remove(req.params.id);
    res.json({ ok: true });
  });
  app.get('/api/jobs/:id/files/:index', finished, (req, res) => {
    const index = Number(req.params.index), result = req.job.results[index];
    if (!result) return res.status(404).json({ error: 'File not found.' });
    // Inline display is only for formats this server produced itself.
    if (req.query.view === '1' && /\.(gif|mp4)$/.test(result.name)) return res.sendFile(req.job.paths[index], { dotfiles: 'allow' });
    res.download(req.job.paths[index], result.name, { dotfiles: 'allow' });
  });
  app.get('/api/jobs/:id/source', finished, (req, res) => {
    if (!req.job.source) return res.status(404).json({ error: 'File not found.' });
    // The bytes are untrusted: the fixed type and nosniff stop a browser from treating them as a page.
    res.type('video/mp4').sendFile(req.job.source, { dotfiles: 'allow' });
  });
  app.get('/api/jobs/:id/zip', finished, (req, res) => {
    res.attachment('abra-tools.zip');
    const archive = new ZipArchive({ zlib: { level: 0 } });
    archive.on('error', () => res.destroy());
    res.on('close', () => archive.abort());
    archive.pipe(res);
    req.job.results.forEach((result, i) => archive.file(req.job.paths[i], { name: result.name }));
    archive.finalize();
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  if (dist) {
    app.use('/assets', express.static(`${dist}/assets`, { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist));
  }

  app.use(async (error, req, res, next) => {
    await discard(req.files);
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError) return res.status(413).json({ error: 'Upload limit exceeded: up to 200 files, 1 GB per file.' });
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server. Please try again.' : 'The request could not be read.' });
  });
  return app;
}
