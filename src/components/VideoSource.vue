<script setup>
import { computed, ref, watch } from 'vue';
import { LoaderCircle, RotateCcw } from '@lucide/vue';
import { bytes, clock } from '../lib/format.js';

/** Details of the added video, with a preview for choosing where the clip starts and ends. */
const props = defineProps({ video: { type: Object, required: true }, limit: { type: Number, required: true } });
const settings = defineModel({ type: Object, required: true });
const { source, pending, message, error, previewUrl, refresh, defaults } = props.video;
const player = ref(), playable = ref(true);
watch(previewUrl, () => { playable.value = true; });

const MINIMUM = 0.1;
const round = seconds => Number(seconds.toFixed(3));
const total = computed(() => source.value?.duration || 0);
const start = computed(() => Math.min(total.value, Math.max(0, Number(settings.value.start) || 0)));
const end = computed(() => Math.min(total.value, start.value + (Number(settings.value.duration) || Math.min(props.limit, total.value))));
const percent = seconds => `${total.value ? seconds / total.value * 100 : 0}%`;

function setRange(from, to) {
  settings.value.start = round(from);
  settings.value.duration = round(to - from);
}
function setStart(value) {
  const from = Math.max(0, Math.min(Number(value), total.value - MINIMUM));
  // Past the current end, the clip keeps its length instead of vanishing.
  const to = from > end.value - MINIMUM ? Math.min(total.value, from + (end.value - start.value)) : Math.min(end.value, from + props.limit);
  setRange(from, to);
  seek(from);
}
function setEnd(value) {
  const to = Math.min(total.value, Math.max(Number(value), MINIMUM));
  const from = to < start.value + MINIMUM ? Math.max(0, to - (end.value - start.value)) : Math.max(start.value, to - props.limit);
  setRange(from, to);
  seek(to);
}
function seek(seconds) {
  if (player.value && playable.value) { player.value.pause(); player.value.currentTime = seconds; }
}
</script>

<template>
  <div class="video-source" aria-live="polite">
    <p v-if="pending" class="source-status" role="status"><LoaderCircle class="spin" :size="17"/> {{ message }}</p>
    <div v-if="error" class="alert" role="alert">{{ error }} <button type="button" class="button small" @click="refresh">Try again</button></div>
    <template v-if="source">
      <div class="source-heading">
        <div><strong>Source detected</strong><p>{{ source.duration.toFixed(1) }} seconds · {{ source.width }} × {{ source.height }} px · {{ source.fps ? `${Number(source.fps.toFixed(2))} fps` : 'frame rate unknown' }} · {{ bytes(source.size || 0) }}</p></div>
        <button type="button" class="button small" @click="defaults"><RotateCcw :size="14"/> Reset to source</button>
      </div>
      <video v-if="playable && previewUrl" ref="player" class="source-player" :src="previewUrl" controls muted playsinline preload="metadata" aria-label="Preview of your video" @error="playable = false"></video>
      <p v-else class="hint">Your browser cannot preview this format, but it can still be converted.</p>
      <div class="trim">
        <div class="trim-track" :style="{ '--from': percent(start), '--to': percent(end) }">
          <input type="range" min="0" :max="total" step="0.01" :value="start" aria-label="Clip start" :aria-valuetext="clock(start)" @input="setStart($event.target.value)">
          <input type="range" min="0" :max="total" step="0.01" :value="end" aria-label="Clip end" :aria-valuetext="clock(end)" @input="setEnd($event.target.value)">
        </div>
        <div class="trim-info">
          <span>{{ clock(start) }} – {{ clock(end) }} · {{ (end - start).toFixed(1) }} s clip</span>
          <span v-if="playable && previewUrl" class="trim-buttons"><button type="button" class="text-btn" @click="setStart(player.currentTime)">Start here</button><button type="button" class="text-btn" @click="setEnd(player.currentTime)">End here</button></span>
        </div>
      </div>
      <div class="settings-grid trim-fields">
        <label>Start time (seconds)<input v-model="settings.start" type="number" min="0" :max="Math.max(0, total - 0.01)" step="any" required></label>
        <label>Duration (seconds)<input v-model="settings.duration" type="number" min="0.01" :max="limit === Infinity ? undefined : limit" step="any" placeholder="To the end"></label>
      </div>
      <p v-if="limit !== Infinity" class="hint">GIFs can be up to {{ limit }} seconds long.</p>
    </template>
    <p v-else-if="!pending && !error" class="hint">Add a video to preview it and choose the part to keep.</p>
  </div>
</template>
