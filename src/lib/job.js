import { onScopeDispose, ref } from 'vue';
import { deleteJob, postJob, waitForJob } from './api.js';

/**
 * One piece of work at a time, with progress, cancellation and results.
 * Results hold download URLs that stay valid until the next `clear` or `start`.
 */
export function useJob() {
  const job = ref(null), busy = ref(false), error = ref('');
  let controller, urls = [];

  function clear() {
    urls.forEach(url => URL.revokeObjectURL(url));
    urls = [];
    if (job.value?.serverId) deleteJob(job.value.serverId);
    job.value = null;
    error.value = '';
  }
  function link(blob) {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return url;
  }

  async function start(task) {
    controller?.abort();
    clear();
    const current = controller = new AbortController(), { signal } = current;
    busy.value = true;
    job.value = { status: 'processing', progress: 0, message: 'Getting the workbench ready…', results: [], warnings: [] };
    try {
      const { zip, results, ...outcome } = await task({
        signal,
        update: patch => { if (!signal.aborted) Object.assign(job.value, patch); },
      });
      if (signal.aborted) return;
      job.value = {
        status: 'done', warnings: [], ...outcome,
        results: results.map(result => ({ ...result, url: result.url || link(result.blob) })),
        zipUrl: zip ? link(zip) : outcome.zipUrl,
      };
    } catch (problem) {
      if (!signal.aborted) job.value = { status: 'error', message: problem.message, results: [], warnings: problem.warnings || [] };
    } finally {
      if (controller === current) { busy.value = false; controller = null; }
    }
  }
  function cancel() {
    controller?.abort();
    controller = null;
    busy.value = false;
    clear();
    error.value = 'Processing cancelled.';
  }
  onScopeDispose(() => { controller?.abort(); clear(); });
  return { job, busy, error, start, cancel, clear };
}

/** Process files in a dedicated worker. Aborting terminates it immediately. */
export function workerTask(message) {
  return ({ signal, update }) => new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('../worker/index.js', import.meta.url), { type: 'module' });
    const end = (settle, value) => { worker.terminate(); settle(value); };
    signal.addEventListener('abort', () => end(reject, signal.reason), { once: true });
    worker.onerror = () => end(reject, new Error('Browser processing failed. Try smaller files or a current browser.'));
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') update({ message: data.message, progress: data.progress });
      else if (data.type === 'done') end(resolve, { results: data.results, warnings: data.warnings, zip: data.zip });
      else end(reject, Object.assign(new Error(data.message), { warnings: data.warnings }));
    };
    worker.postMessage(message);
  });
}

/** Process one video on the server. */
export function serverTask(fields, files) {
  return async ({ signal, update }) => {
    if (files.length) update({ message: 'Uploading · 0%' });
    const id = await postJob(fields, files, {
      signal,
      onProgress: files.length ? percent => update({ message: `Uploading · ${percent}%`, progress: percent }) : undefined,
    });
    try {
      update({ message: 'Getting the workbench ready…', progress: 0 });
      const done = await waitForJob(id, { signal, onUpdate: update });
      const results = done.results.map(result => ({
        ...result,
        url: `/api/jobs/${id}/files/${result.id}`,
        viewUrl: `/api/jobs/${id}/files/${result.id}?view=1`,
      }));
      return { serverId: id, results, warnings: done.warnings };
    } catch (problem) {
      deleteJob(id);
      throw problem;
    }
  };
}
