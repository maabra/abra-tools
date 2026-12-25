<script setup>
const settings = defineModel({ type: Object, required: true });
</script>

<template>
  <div class="field">
    <label for="video-target">Maximum file size</label>
    <div class="with-unit"><input id="video-target" v-model.number="settings.target" type="number" min="0.1" max="1000" step="0.1" required><span>MB</span></div>
    <div class="presets"><button v-for="size in [8, 20, 50, 100]" :key="size" type="button" :class="{ active: settings.target === size }" :aria-pressed="settings.target === size" @click="settings.target = size">{{ size }} MB</button></div>
  </div>
  <label>Maximum video width<select v-model.number="settings.width"><option :value="1920">1920 px · Full HD</option><option :value="1280">1280 px · Balanced</option><option :value="854">854 px · Smaller</option><option :value="480">480 px · Compact</option></select><span class="hint">Small size limits can lower the width further. The result is an MP4.</span></label>
  <label class="checkbox"><input v-model="settings.mute" type="checkbox"> Remove the sound for a smaller file</label>
</template>
