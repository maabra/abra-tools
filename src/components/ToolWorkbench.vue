<script setup>
import { computed, defineAsyncComponent, nextTick, onUnmounted, ref, watch } from 'vue';
import { LoaderCircle, ShieldCheck, UploadCloud, FolderOpen, Plus, WandSparkles, X } from '@lucide/vue';
import FileList from './FileList.vue';
import GifSettings from './GifSettings.vue';
import ImageSettings from './ImageSettings.vue';
import PdfSettings from './PdfSettings.vue';
import ResultList from './ResultList.vue';
import VideoSettings from './VideoSettings.vue';
import VideoSource from './VideoSource.vue';
import { jobExists, wakeServer } from '../lib/api.js';
import { keyOf, pathOf, sortFiles } from '../lib/files.js';
import { plural } from '../lib/format.js';
import { serverTask, useJob, workerTask } from '../lib/job.js';
import { MAX_BATCH_BYTES, MAX_FILES, MAX_UPLOAD_BYTES } from '../lib/limits.js';
import { rasterizeSvg } from '../lib/svg.js';
import { useVideoSource } from '../lib/video-source.js';
import { loadSettings, saveSettings } from '../tools.js';

const PdfOrganizer = defineAsyncComponent(() => import('./PdfOrganizer.vue'));
const props = defineProps({ tool: { type: Object, required: true } });
const emit = defineEmits(['close', 'busy']);
const { tool } = props;

const files = ref([]), settings = ref(loadSettings(tool)), problem = ref(''), converting = ref(false);
const organizer = ref({ loading: true, pages: [] });
const fileInput = ref(), folderInput = ref(), outcome = ref();
const { job, busy, error, start, cancel, clear } = useJob();
const video = useVideoSource({
  enabled: !tool.local, files, settings,
  applyDefaults(values, source) {
    values.start = 0;
    if (tool.id === 'video') { values.duration = source ? Number(source.duration.toFixed(3)) : ''; return; }
    values.duration = source ? Number(Math.min(60, source.duration).toFixed(3)) : '';
    values.width = source ? Math.min(1280, source.width) : '';
    values.fps = source ? Number(Math.min(30, source.fps || 15).toFixed(3)) : '';
  },
});
if (!tool.local) wakeServer();
watch(busy, value => emit('busy', value));
onUnmounted(() => emit('busy', false));
watch(settings, value => saveSettings(tool, value), { deep: true });

const organizing = computed(() => tool.id === 'pdf' && settings.value.mode === 'organize');
const hasInput = computed(() => files.value.length > 0 || (!tool.local && settings.value.url.trim() !== ''));
const ready = computed(() => hasInput.value && !converting.value && !video.pending.value
  && (!organizing.value || (!organizer.value.loading && organizer.value.pages.length > 0)));
const actionLabel = computed(() => ({
  video: 'Squeeze my video', gif: 'Make it a GIF', images: 'Squish my images',
  pdf: { organize: 'Save organized PDF', compress: 'Shrink my PDF', images: 'Make the images' }[settings.value.mode] || 'Work some PDF magic',
})[tool.id]);

async function add(list) {
  if (busy.value || converting.value) return;
  clear();
  problem.value = '';
  const { usable, rejected } = sortFiles(list, tool.matches), problems = [];
  if (rejected.length) problems.push(rejected.length === 1 ? `${rejected[0].name} does not fit this tool and was skipped.` : `${rejected.length} files do not fit this tool and were skipped.`);
  const known = new Set(files.value.map(keyOf));
  let fresh = usable.filter(file => {
    if (!file.size) { problems.push(`${file.name} is empty and was skipped.`); return false; }
    if (!tool.local && file.size > MAX_UPLOAD_BYTES) { problems.push(`${file.name} is over the 1 GB limit.`); return false; }
    return !known.has(keyOf(file)) && known.add(keyOf(file));
  });
  if (!tool.multiple) {
    if (fresh.length > 1) problems.push('Videos are processed one at a time, so only the first one was added.');
    if (fresh.length) files.value = [fresh[0]];
  } else {
    if (files.value.length + fresh.length > MAX_FILES) {
      problems.push(`Up to ${MAX_FILES} files fit in one batch, so some were left out.`);
      fresh = fresh.slice(0, MAX_FILES - files.value.length);
    }
    if (tool.id === 'pdf') fresh = await photosToPages(fresh, problems);
    files.value = [...files.value, ...fresh];
    if (files.value.reduce((sum, file) => sum + file.size, 0) > MAX_BATCH_BYTES) problems.push('These files are over 300 MB together. Remove some to continue.');
  }
  problem.value = problems.join('\n');
}
/** PDF modes work on PDFs, so photos become one-page PDFs as they are added. */
async function photosToPages(list, problems) {
  if (list.every(tool.isPdf)) return list;
  converting.value = true;
  try {
    const { imageToPdf } = await import('../lib/image-pdf.js'), converted = [];
    for (const file of list) {
      if (tool.isPdf(file)) { converted.push(file); continue; }
      try { converted.push(await imageToPdf(file)); } catch (failure) { problems.push(`${file.name}: ${failure.message}`); }
    }
    return converted;
  } finally {
    converting.value = false;
  }
}
function pick(event) {
  add(event.target.files);
  // Lets the same file be chosen again after it was removed.
  event.target.value = '';
}
function changeFiles(next) {
  clear();
  problem.value = '';
  files.value = next;
}

async function submit() {
  problem.value = '';
  if (!hasInput.value) { problem.value = 'Add a file to get started.'; return; }
  if (!ready.value) return;
  if (tool.id === 'pdf' && ['extract', 'each', 'images'].includes(settings.value.mode) && files.value.length !== 1) {
    problem.value = 'This works on one PDF at a time. Remove the others, or merge them first.';
    return;
  }
  await start(tool.local ? localTask() : videoTask());
  await nextTick();
  outcome.value?.scrollIntoView({ block: 'nearest' });
}
function videoTask() {
  const chosen = [...files.value], fields = { tool: tool.id, ...settings.value };
  return async context => {
    // Reuse the copy on the server. When it has expired, the file or link is simply sent again.
    const id = video.sourceId.value, sourceId = id && await jobExists(id, context.signal) ? id : '';
    return serverTask({ ...fields, sourceId }, sourceId ? [] : chosen)(context);
  };
}
function localTask() {
  // Plain copies: reactive objects cannot be sent to a worker.
  const chosen = [...files.value], options = { ...settings.value };
  if (organizing.value) options.organizedPages = organizer.value.pages.map(page => ({ ...page }));
  return async context => {
    if (tool.id === 'pdf' && options.mode === 'images') {
      const { pdfToImagesTask } = await import('../lib/pdf-images.js');
      return pdfToImagesTask(chosen[0], options)(context);
    }
    const prepared = [];
    // A file that fails here gets its own message from the worker.
    for (const file of chosen) prepared.push(tool.id === 'images' ? await rasterizeSvg(file).catch(() => file) : file);
    const result = await workerTask({ tool: tool.id, files: prepared, options, paths: chosen.map(pathOf), originalSizes: chosen.map(file => file.size) })(context);
    for (const item of result.results) if (item.source !== undefined) item.before = prepared[item.source];
    return result;
  };
}
defineExpose({ add, get hasFiles() { return files.value.length > 0; } });
</script>

<template>
  <section id="workbench" class="workbench" :class="tool.color" :aria-label="tool.name">
    <div class="bench-heading">
      <h2 tabindex="-1"><component :is="tool.icon" :size="27"/> {{ tool.name }}</h2>
      <button type="button" class="icon-btn" :disabled="busy" aria-label="Close tool" @click="emit('close')"><X/></button>
    </div>
    <form @submit.prevent="submit">
      <fieldset :disabled="busy">
        <PdfSettings v-if="tool.id === 'pdf'" v-model="settings" part="modes" @change="clear"/>
        <div v-if="!tool.local" class="field url-input">
          <label for="post-link">X / Twitter post link <span class="muted">or add a video below</span></label>
          <input id="post-link" v-model="settings.url" type="url" inputmode="url" placeholder="https://x.com/username/status/…" :disabled="files.length > 0">
        </div>
        <div class="dropzone" :class="{ compact: files.length }">
          <span class="upload-icon"><LoaderCircle v-if="converting" class="spin" :size="28"/><UploadCloud v-else :size="files.length ? 22 : 31"/></span>
          <h3>{{ converting ? 'Turning photos into pages…' : files.length ? (tool.multiple ? 'Room for more' : 'Changed your mind?') : tool.drop }}</h3>
          <div class="browse-actions">
            <button type="button" class="button small" :disabled="converting" @click="fileInput.click()"><Plus :size="16"/> {{ files.length ? (tool.multiple ? 'Add files' : 'Replace video') : 'Choose files' }}</button>
            <button v-if="tool.folders" type="button" class="button small" @click="folderInput.click()"><FolderOpen :size="16"/> {{ files.length ? 'Add folder' : 'Choose folder' }}</button>
          </div>
          <span v-if="!files.length" class="hint">{{ tool.formats }}</span>
          <input ref="fileInput" type="file" hidden :accept="tool.accept" :multiple="tool.multiple" @change="pick">
          <input v-if="tool.folders" ref="folderInput" type="file" hidden multiple webkitdirectory @change="pick">
        </div>
        <p v-if="problem" class="alert" role="alert">{{ problem }}</p>
        <FileList v-if="files.length" :files="files" :sortable="tool.id === 'pdf' && settings.mode === 'merge'" @update="changeFiles"/>
        <PdfOrganizer v-if="organizing && files.length" :files="files" :disabled="busy" @change="organizer = $event; clear()"/>
        <VideoSource v-if="!tool.local" v-model="settings" :video="video" :limit="tool.id === 'gif' ? 60 : Infinity"/>
        <div class="settings-grid">
          <PdfSettings v-if="tool.id === 'pdf'" v-model="settings" part="options"/>
          <VideoSettings v-else-if="tool.id === 'video'" v-model="settings"/>
          <GifSettings v-else-if="tool.id === 'gif'" v-model="settings"/>
          <ImageSettings v-else v-model="settings"/>
        </div>
      </fieldset>
      <div class="bench-footer">
        <span><ShieldCheck :size="18"/> {{ tool.local ? 'Processed in your browser. Your files are never uploaded.' : 'Processed on the server. Deleted when you close the tool, or within an hour.' }}</span>
        <button v-if="busy" class="button" type="button" @click="cancel"><X :size="17"/> Cancel</button>
        <button v-else class="button ink" type="submit" :disabled="hasInput && !ready"><WandSparkles :size="18"/> {{ actionLabel }}</button>
      </div>
    </form>
    <p v-if="error" class="alert" role="status">{{ error }}</p>
    <div v-if="busy && job" class="progress-panel">
      <LoaderCircle class="spin" :size="22"/>
      <div>
        <strong role="status">{{ job.message }}</strong>
        <div class="progress-track" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="job.progress"><span :style="{ width: `${Math.max(3, job.progress)}%` }"></span></div>
        <p class="hint">{{ tool.local ? 'Working on your device. You can cancel at any time.' : 'Keep this tab open. You can cancel at any time.' }}</p>
      </div>
    </div>
    <div ref="outcome">
      <p v-if="job?.status === 'error'" class="alert" role="alert">{{ job.message }}</p>
      <ResultList v-if="job?.status === 'done'" :job="job" :tool="tool"/>
      <div v-if="!busy && job?.warnings.length" class="alert warnings" role="status">
        <strong>{{ plural(job.warnings.length, 'note') }} about your files</strong>
        <p v-for="warning in job.warnings" :key="warning">{{ warning }}</p>
      </div>
    </div>
  </section>
</template>
