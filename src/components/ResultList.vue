<script setup>
import { computed, ref } from 'vue';
import { Check, Columns2, Download, FileText } from '@lucide/vue';
import CompareDialog from './CompareDialog.vue';
import { bytes, change, plural } from '../lib/format.js';

const props = defineProps({ job: { type: Object, required: true }, tool: { type: Object, required: true } });
const compared = ref(null);
const sum = key => props.job.results.reduce((total, result) => total + result[key], 0);
const summary = computed(() => {
  const { results } = props.job;
  if (results.length < 2) return '';
  const size = sum('size'), original = results.every(result => result.original) ? sum('original') : 0;
  return original ? `${plural(results.length, 'file')} · ${bytes(original)} → ${bytes(size)} · ${change(original, size)}` : `${plural(results.length, 'file')} · ${bytes(size)}`;
});
/** A GIF is normally larger than its video, so only good news is worth a comparison. */
const saving = result => props.tool.id === 'gif' && result.size >= result.original ? '' : change(result.original, result.size);
const heading = computed(() => {
  const { results } = props.job;
  return results.every(result => result.original && result.size < result.original) ? 'A little lighter. All yours.' : 'All done. All yours.';
});
</script>

<template>
  <div class="results">
    <div class="results-heading">
      <div><h3><Check :size="22"/> {{ heading }}</h3><p v-if="summary">{{ summary }}</p></div>
      <a v-if="job.zipUrl" class="button ink" :href="job.zipUrl" download="abra-tools.zip"><Download :size="17"/> Download ZIP</a>
      <a v-else class="button ink" :href="job.results[0].url" :download="job.results[0].name"><Download :size="17"/> Download</a>
    </div>
    <img v-if="tool.id === 'gif'" class="result-preview" :src="job.results[0].viewUrl" alt="Preview of your GIF">
    <video v-else-if="tool.id === 'video'" class="result-preview" :src="job.results[0].viewUrl" controls playsinline preload="metadata" aria-label="Preview of your smaller video"></video>
    <ul>
      <li v-for="result in job.results" :key="result.id" class="result-row">
        <img v-if="result.preview" class="result-thumb" :src="result.url" alt="" loading="lazy" decoding="async"><FileText v-else :size="19"/>
        <div><strong>{{ result.path || result.name }}</strong><span>{{ [bytes(result.size), saving(result), result.detail].filter(Boolean).join(' · ') }}</span></div>
        <button v-if="result.before" type="button" class="button small" :aria-label="`Compare ${result.name} with the original`" @click="compared = result"><Columns2 :size="15"/><span class="wide-only">Compare</span></button>
        <a class="icon-btn" :href="result.url" :download="result.name" :aria-label="`Download ${result.name}`"><Download :size="20"/></a>
      </li>
    </ul>
    <CompareDialog v-if="compared" :result="compared" @close="compared = null"/>
  </div>
</template>
