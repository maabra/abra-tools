<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps({ document: Object, page: Number, rotation: { type: Number, default: 0 }, large: Boolean });
const host = ref(), canvas = ref(), visible = ref(false), failure = ref(''), rendering = ref(true);
let observer, task, version = 0;

/** Shrinking a canvas frees its memory, which matters with hundreds of pages. */
function release() {
  version++;
  task?.cancel();
  if (canvas.value) canvas.value.width = canvas.value.height = 1;
}
async function draw() {
  if (!visible.value) { release(); rendering.value = true; return; }
  if (!canvas.value || !props.document) return;
  const token = ++version;
  task?.cancel();
  rendering.value = true;
  failure.value = '';
  try {
    const page = await props.document.getPage(props.page + 1);
    if (token !== version) return;
    const rotation = (page.rotate + props.rotation) % 360, natural = page.getViewport({ scale: 1, rotation });
    const density = Math.min(2, window.devicePixelRatio || 1);
    const fit = Math.min((props.large ? 850 : 230) / natural.width, (props.large ? 1050 : 290) / natural.height, 2);
    const viewport = page.getViewport({ scale: fit * density, rotation });
    canvas.value.width = Math.ceil(viewport.width);
    canvas.value.height = Math.ceil(viewport.height);
    task = page.render({ canvas: canvas.value, canvasContext: canvas.value.getContext('2d'), viewport });
    await task.promise;
    if (token === version) rendering.value = false;
  } catch (error) {
    if (token !== version || error.name === 'RenderingCancelledException') return;
    failure.value = 'Preview unavailable. The original page can still be exported.';
    rendering.value = false;
  }
}
watch(() => [props.document, props.page, props.rotation, visible.value], draw);
onMounted(() => {
  observer = new IntersectionObserver(entries => { visible.value = entries.at(-1).isIntersecting; }, { rootMargin: '250px' });
  observer.observe(host.value);
});
onUnmounted(() => { observer?.disconnect(); release(); });
</script>

<template>
  <div ref="host" class="pdf-preview">
    <canvas v-show="!failure" ref="canvas" aria-hidden="true"></canvas>
    <span v-if="failure" class="hint">{{ failure }}</span>
    <span v-else-if="rendering" class="preview-status">Rendering page…</span>
  </div>
</template>
