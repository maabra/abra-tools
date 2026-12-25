<script setup>
const settings = defineModel({ type: Object, required: true });
</script>

<template>
  <label>Width (pixels)<input v-model="settings.width" type="number" min="1" max="1280" placeholder="Same as the video"></label>
  <label>Frames per second<input v-model="settings.fps" type="number" min="0.1" max="60" step="any" placeholder="Same as the video"></label>
  <label>Speed<select v-model.number="settings.speed"><option :value="0.5">0.5× · Slow motion</option><option :value="1">1× · Normal</option><option :value="1.5">1.5× · Faster</option><option :value="2">2× · Double</option></select></label>
  <div class="field">
    <label class="checkbox"><input v-model="settings.limit" type="checkbox"> Keep the GIF under a size limit</label>
    <div v-if="settings.limit" class="with-unit"><input v-model.number="settings.target" type="number" min="0.1" max="100" step="0.1" required aria-label="Maximum size (MB)"><span>MB</span></div>
    <span class="hint">{{ settings.limit ? 'Width and frame rate are lowered only if needed.' : 'Long or wide GIFs can get very large.' }}</span>
  </div>
</template>
