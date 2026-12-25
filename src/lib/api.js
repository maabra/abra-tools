// Client for the processing server. Used only by the video and GIF tools.

const pause = (ms, signal) => new Promise((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  signal?.addEventListener('abort', stop, { once: true });
});

/** Hosted servers may be asleep. Waking one early hides most of the wait. */
export const wakeServer = () => fetch('/healthz').catch(() => {});

export const deleteJob = id => fetch(`/api/jobs/${id}`, { method: 'DELETE' }).catch(() => {});

/** Whether the server still has a job. Files are kept for an hour, or until it restarts. */
export const jobExists = (id, signal) => fetch(`/api/jobs/${id}`, { signal }).then(response => response.ok, () => false);

/** Upload a job and resolve with its id. XMLHttpRequest is used because fetch has no upload progress. */
export function postJob(fields, files, { signal, onProgress }) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value ?? ''));
  for (const file of files) form.append('files', file, file.name);
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/jobs');
    request.responseType = 'json';
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress?.(Math.round(event.loaded / event.total * 100));
    };
    request.onload = () => {
      const { id, error } = request.response || {};
      if (request.status === 200 && id) resolve(id);
      else reject(new Error(error || 'The processing server is not available. PDF and image tools still work.'));
    };
    request.onerror = () => reject(new Error('Cannot reach the processing server. Please try again shortly.'));
    request.onabort = () => reject(signal.reason);
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener('abort', () => request.abort(), { once: true });
    request.send(form);
  });
}

/** Follow a job until it is done. Survives short connection problems, but not a lost job. */
export async function waitForJob(id, { signal, onUpdate }) {
  for (let failures = 0; ;) {
    let response, job;
    try {
      response = await fetch(`/api/jobs/${id}`, { signal });
      job = await response.json();
    } catch {
      signal.throwIfAborted();
      if (++failures > 20) throw new Error('The connection to the processing server was lost. Please try again.');
      onUpdate({ message: 'Connection lost. Retrying…' });
      await pause(3000, signal);
      continue;
    }
    failures = 0;
    if (response.status === 404) throw new Error('The processing server restarted and lost this job. Please run it again.');
    if (!response.ok) throw new Error(job.error || 'The processing server had a problem. Please try again.');
    if (job.status === 'done') return job;
    if (job.status === 'error' || job.status === 'cancelled') throw new Error(job.message);
    onUpdate({ message: job.message, progress: job.progress });
    await pause(700, signal);
  }
}
