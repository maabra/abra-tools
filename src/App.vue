<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { ArrowRight, ArrowUpRight, Check, CircleHelp, Menu, ShieldCheck, UploadCloud, WandSparkles, X } from '@lucide/vue';
import ToolIllustration from './components/ToolIllustration.vue';
import ToolWorkbench from './components/ToolWorkbench.vue';
import { droppedFiles } from './lib/files.js';
import { findTool, suggestTool, tools } from './tools.js';

const TITLE = document.title;
const selected = ref(null), busy = ref(false), menuOpen = ref(false), draggingFiles = ref(false), notice = ref('');
const workbench = ref(), help = ref();
const current = computed(() => findTool(selected.value));
const toolInAddress = () => findTool(location.hash.slice(1))?.id;

function revealWorkbench() {
  const section = document.querySelector('#workbench');
  section?.scrollIntoView({ block: 'start' });
  section?.querySelector('h2')?.focus({ preventScroll: true });
}
async function open(id) {
  if (busy.value) return;
  notice.value = '';
  menuOpen.value = false;
  selected.value = id;
  if (toolInAddress() !== id) history.pushState(null, '', `#${id}`);
  await nextTick();
  revealWorkbench();
}
async function close() {
  if (busy.value) return;
  const id = selected.value;
  selected.value = null;
  if (toolInAddress()) history.pushState(null, '', location.pathname + location.search);
  await nextTick();
  if (id) document.querySelector(`[data-tool="${id}"]`)?.focus();
}
/** Follow the address, so tools can be linked to and the back button works. */
function followAddress() {
  const id = toolInAddress();
  if (busy.value) {
    if (id !== selected.value) history.replaceState(null, '', `#${selected.value}`);
  } else if (id) {
    if (id !== selected.value) open(id);
  } else if (!location.hash) selected.value = null;
}
watch(current, tool => { document.title = tool ? `${tool.name} · Abra Tools` : TITLE; });

/** Accept files anywhere on the page. Without an open tool, the first file picks one. */
async function receive(files) {
  if (busy.value || !files.length) return;
  notice.value = '';
  if (!selected.value || (!workbench.value.hasFiles && !files.some(current.value.matches))) {
    const id = files.map(suggestTool).find(Boolean);
    if (!id && !selected.value) { notice.value = 'None of the tools can use this file. Try a PDF, a video or an image.'; return; }
    if (id) await open(id);
  }
  workbench.value.add(files);
}
let dragDepth = 0;
const carriesFiles = event => event.dataTransfer?.types.includes('Files');
const listeners = {
  hashchange: followAddress,
  popstate: followAddress,
  dragenter(event) { if (carriesFiles(event)) { event.preventDefault(); dragDepth++; draggingFiles.value = !busy.value; } },
  dragleave(event) { if (carriesFiles(event) && --dragDepth <= 0) { dragDepth = 0; draggingFiles.value = false; } },
  dragover(event) { if (carriesFiles(event)) { event.preventDefault(); event.dataTransfer.dropEffect = busy.value ? 'none' : 'copy'; } },
  async drop(event) {
    if (!carriesFiles(event)) return;
    // Without this, the browser would leave the page and open the file.
    event.preventDefault();
    dragDepth = 0;
    draggingFiles.value = false;
    receive(await droppedFiles(event.dataTransfer));
  },
  paste(event) {
    const files = Array.from(event.clipboardData?.files || []);
    if (files.length) { event.preventDefault(); receive(files); }
  },
  beforeunload(event) { if (busy.value) event.preventDefault(); },
};
onMounted(() => {
  for (const [name, listener] of Object.entries(listeners)) window.addEventListener(name, listener);
  followAddress();
});
onUnmounted(() => { for (const [name, listener] of Object.entries(listeners)) window.removeEventListener(name, listener); });
</script>

<template>
  <div class="page-shell">
    <a class="skip-link" href="#tools">Skip to the tools</a>
    <header class="header">
      <a href="#" class="brand" @click.prevent="close">
        <span class="brand-icon"><WandSparkles :size="24"/></span>Abra<span class="brand-light">&nbsp;Tools</span><span class="brand-dot" aria-hidden="true">&#10035;</span>
      </a>
      <nav id="site-menu" :class="{ show: menuOpen }" aria-label="Main">
        <a href="#tools" @click="menuOpen = false">The toolbox</a>
        <button type="button" @click="menuOpen = false; help.showModal()">How it works <CircleHelp :size="16"/></button>
      </nav>
      <span class="local-badge"><span></span> No sign-ups, no watermarks</span>
      <button type="button" class="mobile-menu" aria-label="Menu" aria-controls="site-menu" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen"><Menu/></button>
    </header>
    <main>
      <section class="hero">
        <h1>Your files.<br>A little <span class="magic-word">lighter.<svg viewBox="0 0 400 25" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4 12 Q160 -2 395 9 M20 22 Q200 7 370 18"/></svg></span></h1>
        <div class="hero-bottom">
          <a class="button ink" href="#tools">Find your tool <ArrowRight :size="18"/></a>
          <span class="hand-note">or drop a file anywhere</span>
        </div>
        <ToolIllustration kind="hero" class="hero-art"/>
      </section>
      <section id="tools" class="toolbox" aria-label="The toolbox">
        <div class="cards">
          <button v-for="(tool, i) in tools" :key="tool.id" type="button" :data-tool="tool.id" :class="['tool-card', tool.color, { chosen: selected === tool.id }]"
            :disabled="busy && selected !== tool.id" :aria-pressed="selected === tool.id" @click="open(tool.id)">
            <span class="card-top"><span class="tool-number">0{{ i + 1 }}</span><ArrowUpRight class="card-arrow" :size="22"/></span>
            <span class="card-doodle"><ToolIllustration :kind="tool.id"/></span>
            <h2>{{ tool.name }}</h2>
            <span class="card-text">{{ tool.description }}</span>
            <span class="card-action">{{ tool.action }} <ArrowRight :size="17"/></span>
          </button>
        </div>
        <p v-if="notice" class="alert" role="alert">{{ notice }}</p>
      </section>
      <ToolWorkbench v-if="current" :key="current.id" ref="workbench" :tool="current" @close="close" @busy="busy = $event"/>
      <section class="why">
        <h2>Small tools.<br>Thoughtfully made.</h2>
        <div class="why-item"><ShieldCheck :size="25"/><h3>Your files, your business.</h3><p>PDFs and images stay on your device. Video and GIF jobs use the server.</p></div>
        <div class="why-item"><WandSparkles :size="25"/><h3>Less fiddling. More doing.</h3><p>Sensible defaults. Extra control when you want it.</p></div>
      </section>
    </main>
    <footer>
      <a href="#" class="brand small-brand" @click.prevent="close">Abra<span class="brand-light">&nbsp;Tools</span><span class="brand-dot" aria-hidden="true">&#10035;</span></a>
      <button type="button" @click="help.showModal()">The small print <ArrowUpRight :size="15"/></button>
    </footer>

    <div v-if="draggingFiles" class="drop-veil" aria-hidden="true"><div><UploadCloud :size="42"/><strong>Drop it anywhere</strong><span>{{ current ? `Adds to ${current.name}` : 'The right tool opens by itself' }}</span></div></div>
    <dialog ref="help" class="sheet help-sheet" aria-labelledby="help-title" @click="$event.target === help && help.close()">
      <div class="sheet-heading"><h2 id="help-title">A quick note from the workbench</h2><button type="button" class="icon-btn" aria-label="Close help" @click="help.close()"><X/></button></div>
      <ol>
        <li><strong>Add files.</strong> Drop them anywhere, choose them, or paste an image. The right tool opens by itself.</li>
        <li><strong>Adjust if you like.</strong> The defaults suit most files. Your preferences are kept in this browser.</li>
        <li><strong>Press the magic button.</strong> Download files one by one, or a batch as a ZIP.</li>
      </ol>
      <h3>Where your files go</h3>
      <p>PDFs and images are processed in your browser and are never uploaded. Their downloads last until you change files, switch tools or close the page.</p>
      <p>Videos and GIFs are uploaded to the processing server as soon as you add them. They are deleted when you replace them or close the tool, and otherwise within an hour of finishing.</p>
      <h3>Good to know</h3>
      <p>1 MB means 1,000,000 bytes. Size limits are checked on the finished file, and very small limits may be impossible.</p>
      <p>PDF pages are copied, not turned into pictures. Forms, bookmarks and signatures may not survive when pages are rearranged.</p>
      <p>X / Twitter links work for public posts only, and X sometimes blocks them. Uploading the video always works.</p>
      <button type="button" class="button small" @click="help.close()">Got it <Check :size="16"/></button>
    </dialog>
  </div>
</template>
