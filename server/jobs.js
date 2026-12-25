import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pdfTool } from './tools/pdf.js';
import { imagesTool } from './tools/images.js';
import { gifTool, inspectTool, videoTool } from './tools/video.js';

const TOOLS = { pdf: pdfTool, images: imagesTool, video: videoTool, gif: gifTool, inspect: inspectTool };
const MAX_QUEUED = 8;
const MAX_JOBS = 100;
const LIFETIME = 60 * 60 * 1000;

export const isTool = name => Object.hasOwn(TOOLS, name);
const removeFiles = files => Promise.all(files.map(file => fs.rm(file.path, { force: true }).catch(() => {})));

/** Runs jobs one at a time and owns every file they create under `root`. */
export class JobQueue {
  #jobs = new Map();
  #queue = [];
  #active = false;

  constructor(root) {
    this.root = root;
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }

  /** Finished jobs make room for new ones, so only waiting work can fill the queue. */
  get full() {
    if (this.#queue.length >= MAX_QUEUED) return true;
    return this.#jobs.size >= MAX_JOBS && ![...this.#jobs.values()].some(job => job.finished);
  }

  get(id) { return this.#jobs.get(id); }

  async add(tool, options, files) {
    if (this.#jobs.size >= MAX_JOBS) {
      const oldest = [...this.#jobs.values()].filter(job => job.finished).sort((a, b) => a.finished - b.finished)[0];
      if (oldest) await this.remove(oldest.id);
    }
    const id = randomUUID();
    const job = {
      id, tool, options, files, dir: path.join(this.root, id), status: 'queued', message: 'Waiting for the workbench…',
      progress: 0, results: [], paths: [], warnings: [],
    };
    await fs.mkdir(job.dir);
    this.#jobs.set(id, job);
    this.#queue.push(job);
    this.#drain();
    return job;
  }

  /** The state a visitor may see. Paths and options stay on the server. */
  describe(job) {
    const ahead = this.#queue.indexOf(job);
    const waiting = job.status === 'queued' && ahead >= 0;
    const { id, status, progress, results, warnings, metadata } = job;
    const message = waiting ? `Waiting for the workbench · ${ahead + 1} ${ahead ? 'jobs' : 'job'} ahead` : job.message;
    return { id, status, message, progress, results, warnings, metadata };
  }

  /** Stop a job if it is still going, and delete its files right away. */
  async remove(id) {
    const job = this.#jobs.get(id);
    if (!job) return;
    if (job.finished) {
      this.#jobs.delete(id);
      await fs.rm(job.dir, { recursive: true, force: true }).catch(() => {});
      return;
    }
    job.cancelled = true;
    job.status = 'cancelled';
    job.message = 'Cancelled.';
    job.child?.kill('SIGKILL');
    const position = this.#queue.indexOf(job);
    if (position >= 0) {
      this.#queue.splice(position, 1);
      await this.#finish(job);
    }
  }

  async #finish(job) {
    await removeFiles(job.files);
    if (job.status !== 'done') await fs.rm(job.dir, { recursive: true, force: true }).catch(() => {});
    job.finished = Date.now();
  }

  async #drain() {
    if (this.#active) return;
    this.#active = true;
    while (this.#queue.length) {
      const job = this.#queue.shift();
      job.status = 'processing';
      job.message = 'Getting started…';
      try {
        await TOOLS[job.tool](job, (...args) => this.#addResult(job, ...args), id => this.get(id));
        if (job.cancelled) throw new Error('Cancelled.');
        Object.assign(job, { status: 'done', progress: 100, message: 'Your files are ready!' });
      } catch (error) {
        Object.assign(job, { status: job.cancelled ? 'cancelled' : 'error', message: error.message });
      }
      await this.#finish(job);
    }
    this.#active = false;
  }

  async #addResult(job, file, name, extra = {}) {
    const { size } = await fs.stat(file);
    job.results.push({ id: job.results.length, name, size, ...extra });
    job.paths.push(file);
  }

  async sweep(now = Date.now()) {
    for (const job of [...this.#jobs.values()]) {
      if (job.finished && now - job.finished > LIFETIME) await this.remove(job.id);
    }
  }

  /** Stop everything and delete all temporary files. */
  async close() {
    clearInterval(this.sweeper);
    await Promise.all([...this.#jobs.keys()].map(id => this.remove(id)));
    await fs.rm(this.root, { recursive: true, force: true, maxRetries: 3 });
  }
}
