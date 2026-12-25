<script setup>
import { computed } from 'vue';
import { ArrowDown, ArrowUp, FileText, X } from '@lucide/vue';
import { keyOf, pathOf } from '../lib/files.js';
import { bytes, plural } from '../lib/format.js';

const props = defineProps({ files: { type: Array, required: true }, sortable: Boolean });
const emit = defineEmits(['update']);
const total = computed(() => props.files.reduce((sum, file) => sum + file.size, 0));

const remove = index => emit('update', props.files.filter((_, i) => i !== index));
function move(index, step) {
  const next = [...props.files];
  next.splice(index + step, 0, next.splice(index, 1)[0]);
  emit('update', next);
}
</script>

<template>
  <div class="file-list">
    <div class="file-summary"><span>{{ plural(files.length, 'file') }} · {{ bytes(total) }}</span><button type="button" class="text-btn" @click="emit('update', [])">Clear all</button></div>
    <ul>
      <li v-for="(file, i) in files" :key="keyOf(file)" class="file-row">
        <FileText :size="18"/><span class="filename" :title="pathOf(file)">{{ pathOf(file) }}</span><span class="muted">{{ bytes(file.size) }}</span>
        <template v-if="sortable">
          <button type="button" class="icon-btn" :disabled="i === 0" aria-label="Move PDF up" @click="move(i, -1)"><ArrowUp :size="16"/></button>
          <button type="button" class="icon-btn" :disabled="i === files.length - 1" aria-label="Move PDF down" @click="move(i, 1)"><ArrowDown :size="16"/></button>
        </template>
        <button type="button" class="icon-btn" aria-label="Remove file" :title="`Remove ${file.name}`" @click="remove(i)"><X :size="16"/></button>
      </li>
    </ul>
  </div>
</template>
