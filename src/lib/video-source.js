import { computed, onScopeDispose, ref, watch } from 'vue';
import { twitterUrl } from '../../server/utils.js';
import { deleteJob, postJob, waitForJob } from './api.js';

/**
 * Upload or fetch the chosen video once, read its details and fill in the settings.
 * The server keeps that copy, so converting again with other settings needs no new upload.
 */
export function useVideoSource({ enabled, files, settings, applyDefaults }) {
  const source = ref(null), sourceId = ref(''), pending = ref(false), message = ref(''), error = ref(''), localUrl = ref('');
  let controller;

  function release() {
    controller?.abort();
    controller = null;
    if (sourceId.value) deleteJob(sourceId.value);
    if (localUrl.value) URL.revokeObjectURL(localUrl.value);
    source.value = null;
    sourceId.value = localUrl.value = error.value = '';
    pending.value = false;
  }
  function defaults() {
    if (source.value) applyDefaults(settings.value, source.value);
  }

  async function inspect(file, url) {
    const { signal } = controller = new AbortController();
    const update = patch => { message.value = patch.message; };
    pending.value = true;
    message.value = file ? 'Uploading once to read the video’s details…' : 'Reading the linked video…';
    let id;
    try {
      // Wait for typing to stop before fetching a link.
      if (!file) await new Promise(resolve => setTimeout(resolve, 700));
      signal.throwIfAborted();
      id = await postJob({ tool: 'inspect', url }, file ? [file] : [], {
        signal,
        onProgress: file ? percent => update({ message: percent < 100 ? `Uploading once to read the video’s details · ${percent}%` : 'Reading the video’s details…' }) : undefined,
      });
      const job = await waitForJob(id, { signal, onUpdate: update });
      source.value = job.metadata;
      sourceId.value = id;
      defaults();
    } catch (problem) {
      if (id) deleteJob(id);
      if (signal.aborted) return;
      error.value = problem.message;
    }
    pending.value = false;
  }

  function refresh() {
    release();
    if (!enabled) return;
    const file = files.value[0], link = settings.value.url.trim();
    applyDefaults(settings.value, null);
    if (file) {
      localUrl.value = URL.createObjectURL(file);
      inspect(file, '');
    } else if (link) {
      try { inspect(null, twitterUrl(link)); } catch (problem) { error.value = problem.message; }
    }
  }
  watch([() => settings.value.url, () => files.value[0]], refresh);
  onScopeDispose(release);

  const previewUrl = computed(() => localUrl.value || (sourceId.value ? `/api/jobs/${sourceId.value}/source` : ''));
  return { source, sourceId, pending, message, error, previewUrl, refresh, defaults };
}
