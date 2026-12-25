<script setup>
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ArrowLeft, ArrowRight, Copy, GripVertical, RotateCw, Trash2, Undo2, X, ZoomIn } from '@lucide/vue';
import PdfPagePreview from './PdfPagePreview.vue';
import { MAX_BATCH_BYTES, MAX_ORGANIZER_PAGES } from '../lib/limits.js';
import { createPdfWorker, openPdf, pdfProblem } from '../lib/pdfjs.js';

const props = defineProps({ files: { type: Array, required: true }, disabled: Boolean });
const emit = defineEmits(['change']);

const rows = ref([]), documents = shallowRef(new Map()), loading = ref(false), errors = ref([]), history = ref([]);
const draggedId = ref(null), targetId = ref(null), zoom = ref(null), dialog = ref(), grid = ref();
const kept = computed(() => rows.value.filter(row => row.included).length);
const locked = computed(() => props.disabled || loading.value);
let version = 0, counter = 0, worker;
const opening = new Set(), handles = new Map();

const newRow = (file, page) => ({ id: ++counter, file, page, rotation: 0, included: true });
const pagesOf = (file, doc) => Array.from({ length: doc.numPages }, (_, page) => newRow(file, page));

function publish() {
  const pages = rows.value.filter(row => row.included)
    .map(row => ({ file: props.files.indexOf(row.file), page: row.page, rotation: row.rotation }));
  emit('change', { loading: loading.value, pages });
}

/** Make a change that Undo can take back. */
function edit(change) {
  if (locked.value) return;
  history.value.push(rows.value.map(row => ({ ...row })));
  if (history.value.length > 30) history.value.shift();
  change();
  publish();
}
function undo() {
  if (!history.value.length || locked.value) return;
  rows.value = history.value.pop();
  publish();
}
const includeAll = included => edit(() => rows.value.forEach(row => { row.included = included; }));
const rotateAll = () => edit(() => rows.value.forEach(row => { row.rotation = (row.rotation + 90) % 360; }));
const toggle = row => edit(() => { row.included = !row.included; });
const rotate = row => edit(() => { row.rotation = (row.rotation + 90) % 360; });
const remove = row => edit(() => { rows.value = rows.value.filter(other => other.id !== row.id); });
const duplicate = index => {
  if (rows.value.length >= MAX_ORGANIZER_PAGES) return;
  edit(() => rows.value.splice(index + 1, 0, { ...rows.value[index], id: ++counter }));
};
const reset = () => edit(() => {
  rows.value = props.files.flatMap(file => documents.value.has(file) ? pagesOf(file, documents.value.get(file)) : []);
});
function move(from, to) {
  if (from < 0 || to < 0 || from >= rows.value.length || to >= rows.value.length || from === to) return;
  edit(() => rows.value.splice(to, 0, rows.value.splice(from, 1)[0]));
}
/** Moving a page in the document can drop its focus, which would end keyboard sorting after one step. */
async function moveWithKeyboard(event, from, to) {
  const card = event.currentTarget;
  move(from, to);
  await nextTick();
  card.focus();
  card.scrollIntoView({ block: 'nearest' });
}

function dragStart(event, row) {
  draggedId.value = row.id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', String(row.id));
}
function dragOver(event, row) {
  if (draggedId.value === null) return;
  event.preventDefault();
  targetId.value = row.id;
  // Browsers do not reliably scroll an inner area while dragging.
  const { top, bottom } = grid.value.getBoundingClientRect();
  if (event.clientY < top + 60) grid.value.scrollTop -= 14;
  else if (event.clientY > bottom - 60) grid.value.scrollTop += 14;
}
function drop(event, index) {
  if (draggedId.value === null) return;
  event.preventDefault();
  move(rows.value.findIndex(row => row.id === draggedId.value), index);
  dragEnd();
}
function dragEnd() { draggedId.value = targetId.value = null; }
function enlarge(row) {
  zoom.value = row;
  dialog.value.showModal();
}

/** Open added files and close removed ones. Edits to the pages of other files are kept. */
async function load() {
  const token = ++version, current = new Set(props.files), docs = new Map(documents.value);
  loading.value = true;
  errors.value = [];
  history.value = [];
  dialog.value?.close();
  for (const task of opening) task.destroy().catch(() => {});
  opening.clear();
  for (const file of [...docs.keys()]) {
    if (current.has(file)) continue;
    docs.delete(file);
    handles.get(file)?.destroy().catch(() => {});
    handles.delete(file);
  }
  rows.value = rows.value.filter(row => current.has(row.file));
  documents.value = docs;
  publish();
  const tooLarge = props.files.reduce((total, file) => total + file.size, 0) > MAX_BATCH_BYTES;
  for (const file of tooLarge ? [] : props.files) {
    if (token !== version) return;
    if (docs.has(file)) continue;
    let task;
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      if (token !== version) return;
      worker ||= createPdfWorker();
      task = openPdf(data, worker);
      opening.add(task);
      const doc = await task.promise;
      opening.delete(task);
      if (token !== version) { await task.destroy(); return; }
      if (rows.value.length + doc.numPages > MAX_ORGANIZER_PAGES) throw new Error('The visual organizer supports up to 2,000 pages per batch.');
      docs.set(file, doc);
      handles.set(file, task);
      documents.value = new Map(docs);
      rows.value.push(...pagesOf(file, doc));
      publish();
    } catch (error) {
      if (token !== version) return;
      errors.value.push(`${file.name}: ${pdfProblem(error)}`);
      opening.delete(task);
      await task?.destroy().catch(() => {});
    }
  }
  if (token !== version) return;
  loading.value = false;
  publish();
}
watch(() => props.files.slice(), load, { immediate: true });
onUnmounted(() => {
  version++;
  Promise.allSettled([...opening, ...handles.values()].map(task => task.destroy())).then(() => worker?.destroy());
});
</script>

<template>
  <section class="pdf-organizer" aria-label="Visual PDF organizer">
    <div class="organizer-heading">
      <div><h3>Your pages, at a glance.</h3><p>{{ kept }} of {{ rows.length }} pages kept · {{ files.length }} document{{ files.length === 1 ? '' : 's' }}</p></div>
      <span class="hand-note">drag a page. make it yours.</span>
    </div>
    <div class="organizer-toolbar">
      <button type="button" class="button small" :disabled="locked" @click="includeAll(true)">Keep all</button>
      <button type="button" class="button small" :disabled="locked" @click="includeAll(false)">Uncheck all</button>
      <button type="button" class="button small" :disabled="locked" @click="rotateAll"><RotateCw :size="15"/> Rotate all</button>
      <button type="button" class="button small" :disabled="locked || !history.length" @click="undo"><Undo2 :size="15"/> Undo</button>
      <button type="button" class="button small" :disabled="locked" @click="reset">Reset pages</button>
    </div>
    <p class="hint">Drag pages into order, or select one and press Alt with an arrow key. Unchecked pages are left out.</p>
    <p v-if="loading" class="hint" role="status">Reading PDF pages on your device…</p>
    <div v-for="message in errors" :key="message" class="alert" role="alert">{{ message }}</div>
    <div ref="grid" class="pdf-page-grid" role="list" aria-label="PDF pages in output order">
      <article v-for="(row, i) in rows" :key="row.id" role="listitem" tabindex="0" class="pdf-page-card"
        :class="{ excluded: !row.included, dragged: draggedId === row.id, target: targetId === row.id && draggedId !== row.id }"
        :aria-label="`Output position ${i + 1}, ${row.file.name}, page ${row.page + 1}`" :draggable="!locked"
        @dragstart="dragStart($event, row)" @dragend="dragEnd" @dragover="dragOver($event, row)" @drop="drop($event, i)"
        @keydown.alt.left.prevent="moveWithKeyboard($event, i, i - 1)" @keydown.alt.right.prevent="moveWithKeyboard($event, i, i + 1)">
        <div class="pdf-page-top">
          <label><input type="checkbox" :checked="row.included" :disabled="locked" :aria-label="`Keep ${row.file.name} page ${row.page + 1}`" @change="toggle(row)"> {{ i + 1 }}</label>
          <GripVertical :size="16" aria-hidden="true"/>
        </div>
        <button class="pdf-thumb-button" type="button" :aria-label="`Preview ${row.file.name} page ${row.page + 1}`" @click="enlarge(row)">
          <PdfPagePreview :document="documents.get(row.file)" :page="row.page" :rotation="row.rotation"/>
          <span class="zoom-cue"><ZoomIn :size="14"/></span>
        </button>
        <div class="pdf-page-caption">
          <strong :title="row.file.name">{{ row.file.name }}</strong>
          <span>Source page {{ row.page + 1 }}<template v-if="row.rotation"> · +{{ row.rotation }}°</template><template v-if="!row.included"> · Left out</template></span>
        </div>
        <div class="pdf-page-actions">
          <button type="button" title="Move left" :disabled="locked || i === 0" :aria-label="`Move page at position ${i + 1} left`" @click="move(i, i - 1)"><ArrowLeft :size="16"/></button>
          <button type="button" title="Move right" :disabled="locked || i === rows.length - 1" :aria-label="`Move page at position ${i + 1} right`" @click="move(i, i + 1)"><ArrowRight :size="16"/></button>
          <button type="button" title="Rotate" :disabled="locked" :aria-label="`Rotate page at position ${i + 1}`" @click="rotate(row)"><RotateCw :size="16"/></button>
          <button type="button" title="Duplicate" :disabled="locked" :aria-label="`Duplicate page at position ${i + 1}`" @click="duplicate(i)"><Copy :size="16"/></button>
          <button type="button" title="Remove" :disabled="locked" :aria-label="`Remove page at position ${i + 1}`" @click="remove(row)"><Trash2 :size="16"/></button>
        </div>
      </article>
    </div>
    <p v-if="!loading && !kept && rows.length" class="alert">Keep at least one page to create your PDF.</p>
    <dialog ref="dialog" class="sheet" aria-label="Page preview" @click="$event.target === dialog && dialog.close()" @close="zoom = null">
      <template v-if="zoom">
        <div class="sheet-heading"><strong>{{ zoom.file.name }} · Page {{ zoom.page + 1 }}</strong><button type="button" class="icon-btn" aria-label="Close page preview" @click="dialog.close()"><X/></button></div>
        <PdfPagePreview :document="documents.get(zoom.file)" :page="zoom.page" :rotation="zoom.rotation" large/>
      </template>
    </dialog>
  </section>
</template>
