<script setup>
const settings = defineModel({ type: Object, required: true });
const notes = {
  webp: 'WebP is small and works in every current browser.',
  avif: 'AVIF is usually the smallest, but takes the longest to make.',
  jpeg: 'JPEG has no transparency. Clear areas become white.',
  png: 'PNG keeps every detail, so photos can get larger.',
  same: 'Each image keeps its own format. Formats a browser cannot write become WebP.',
};
</script>

<template>
  <label>Output format<select v-model="settings.format"><option value="webp">WebP · Great all-rounder</option><option value="avif">AVIF · Smallest, slower</option><option value="jpeg">JPEG · Works everywhere</option><option value="png">PNG · Lossless</option><option value="same">Keep original format</option></select><span class="hint">{{ notes[settings.format] }}</span></label>
  <label>Quality · {{ settings.format === 'png' ? 'lossless' : `${settings.quality}%` }}<input v-model.number="settings.quality" type="range" min="1" max="100" :disabled="settings.format === 'png'"><span class="hint">Lower is smaller. Higher keeps more detail.</span></label>
  <label>Maximum width (pixels)<input v-model="settings.width" type="number" min="16" max="16000" placeholder="No limit"></label>
  <label>Maximum height (pixels)<input v-model="settings.height" type="number" min="16" max="16000" placeholder="No limit"></label>
  <div class="field">
    <label class="checkbox"><input v-model="settings.limit" type="checkbox"> Keep each image under a size limit</label>
    <div v-if="settings.limit" class="with-unit"><input v-model.number="settings.targetKb" type="number" min="1" max="100000" required aria-label="Maximum size of each image (KB)"><span>KB</span></div>
  </div>
  <p class="hint settings-note">Proportions are kept and small images are never enlarged. Hidden details such as location are removed.</p>
</template>
