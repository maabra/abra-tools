import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostingConfig } from './hosting.js';
import { JobQueue } from './jobs.js';
import { createApp } from './app.js';

const hosting = hostingConfig();
const production = process.env.NODE_ENV === 'production';
const queue = new JobQueue(await fs.mkdtemp(path.join(os.tmpdir(), 'abra-tools-')));
const dist = fileURLToPath(new URL('../dist', import.meta.url));

if (production) {
  await fs.access(path.join(dist, 'index.html')).catch(() => {
    console.error('The production build is missing. Run "npm run build" first.');
    process.exit(1);
  });
}
const app = createApp({ hosting, queue, dist: production ? dist : null });
if (!production) {
  const { createServer } = await import('vite');
  const vite = await createServer({ configLoader: 'native', server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

const server = app.listen(hosting.port, hosting.host, error => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${hosting.port} is already in use. Set PORT to another number.` : error);
    process.exit(1);
  }
  console.log(`Abra Tools is listening on http://${hosting.host}:${hosting.port}`);
});

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    server.close();
    server.closeAllConnections();
    await queue.close().catch(() => {});
    process.exit(0);
  });
}
