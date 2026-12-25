<script setup>
defineProps({ part: { type: String, required: true } });
defineEmits(['change']);
const settings = defineModel({ type: Object, required: true });
const modes = [['organize', 'Organize pages'], ['merge', 'Merge PDFs'], ['extract', 'Extract pages'], ['each', 'Separate pages'], ['images', 'Pages to images'], ['compress', 'Shrink PDF']];
const notes = {
  organize: 'The checked pages become one PDF, in the order shown. Text stays sharp and selectable.',
  merge: 'PDFs are joined in the order above. Use the arrows to rearrange them.',
  extract: 'The chosen pages become one new PDF.',
  each: 'Every chosen page becomes its own PDF.',
  images: 'Every chosen page becomes a picture, for slides, chats or websites.',
  compress: 'Photos inside the PDF are made smaller. Text, drawings, links and forms stay as they are. PDFs without photos will not shrink.',
};
</script>

<template>
  <div v-if="part === 'modes'" class="segmented" role="radiogroup" aria-label="What to do with your PDFs">
    <label v-for="[value, label] in modes" :key="value" :class="{ active: settings.mode === value }"><input v-model="settings.mode" type="radio" name="pdf-mode" :value="value" @change="$emit('change')">{{ label }}</label>
  </div>
  <template v-else>
    <label v-if="['extract', 'each', 'images'].includes(settings.mode)">Pages to include<input v-model="settings.pages" placeholder="All pages, or e.g. 1-3, 5, 8-10"><span class="hint">Pages can be in any order, and can repeat.</span></label>
    <template v-if="settings.mode === 'images'">
      <label>Image format<select v-model="settings.imageFormat"><option value="jpeg">JPEG · Smaller</option><option value="png">PNG · Crisp text</option></select></label>
      <label>Resolution<select v-model.number="settings.dpi"><option :value="96">96 dpi · Screen</option><option :value="150">150 dpi · Balanced</option><option :value="300">300 dpi · Print</option></select></label>
    </template>
    <label v-if="settings.mode === 'compress'">How small?<select v-model="settings.compression"><option value="light">Gentle · Best quality</option><option value="balanced">Balanced · Good for sharing</option><option value="strong">Strong · Smallest file</option></select></label>
    <p class="hint settings-note">{{ notes[settings.mode] }}<template v-if="settings.mode !== 'compress' && settings.mode !== 'images'"> Forms, signatures and bookmarks may not survive.</template></p>
  </template>
</template>
