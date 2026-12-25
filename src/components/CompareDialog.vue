<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import { X } from '@lucide/vue';
import { bytes } from '../lib/format.js';

const props = defineProps({ result: { type: Object, required: true } });
const emit = defineEmits(['close']);
const dialog = ref(), position = ref(50), beforeUrl = URL.createObjectURL(props.result.before);
onMounted(() => dialog.value.showModal());
onUnmounted(() => URL.revokeObjectURL(beforeUrl));
</script>

<template>
  <dialog ref="dialog" class="sheet compare-sheet" aria-labelledby="compare-title" @close="emit('close')" @click="$event.target === dialog && dialog.close()">
    <div class="sheet-heading"><strong id="compare-title">{{ result.name }}</strong><button type="button" class="icon-btn" aria-label="Close comparison" @click="dialog.close()"><X/></button></div>
    <div class="compare" :style="{ '--split': `${position}%` }">
      <img :src="result.url" alt="Optimized image">
      <img class="compare-before" :src="beforeUrl" alt="Original image">
      <span class="compare-line" aria-hidden="true"></span>
      <input v-model.number="position" type="range" min="0" max="100" step="0.1" aria-label="Slide between the original and the optimized image">
    </div>
    <div class="compare-labels"><span>Original · {{ bytes(result.original) }}</span><span>Optimized · {{ bytes(result.size) }}</span></div>
  </dialog>
</template>
