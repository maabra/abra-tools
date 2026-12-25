import { spawn } from 'node:child_process';
import path from 'node:path';

const DEFAULT_TIMEOUT = 30 * 60 * 1000;

/**
 * Run an external program for a job. Resolves with its output.
 * `onLine` receives stdout lines, which FFmpeg uses for progress.
 * Program output goes to the server log on failure, never to the visitor: it contains local paths.
 */
export function run(job, bin, args, { timeout = DEFAULT_TIMEOUT, onLine, failure } = {}) {
  return new Promise((resolve, reject) => {
    if (job.cancelled) return reject(new Error('Cancelled.'));
    const child = spawn(bin, args, {
      windowsHide: true,
      env: { ...process.env, PYTHONPATH: path.resolve('.tools') + path.delimiter + (process.env.PYTHONPATH || '') },
    });
    job.child = child;
    let stdout = '', stderr = '', partial = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeout);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      if (!onLine) { stdout = (stdout + chunk).slice(-1_000_000); return; }
      const lines = (partial + chunk).split('\n');
      partial = lines.pop();
      lines.forEach(onLine);
    });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
    child.on('error', error => {
      clearTimeout(timer);
      job.child = null;
      reject(new Error(error.code === 'ENOENT'
        ? 'A program this job needs is missing on the server. For X / Twitter links, install yt-dlp (see README).'
        : 'The server could not start processing.'));
    });
    child.on('close', code => {
      clearTimeout(timer);
      job.child = null;
      if (job.cancelled) return reject(new Error('Cancelled.'));
      if (timedOut) return reject(new Error('Processing timed out. Try a shorter or smaller file.'));
      if (code === 0) return resolve(stdout);
      console.error(`[job ${job.id}] ${path.basename(bin)} exited with ${code}: ${stderr.trim()}`);
      reject(new Error(failure || 'This file could not be processed. It may be damaged, protected or in an unsupported format.'));
    });
  });
}
