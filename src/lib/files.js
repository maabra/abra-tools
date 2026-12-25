// Choosing, dropping and naming files.

/** Folder path of a file when it came from a folder, otherwise its name. */
export const pathOf = file => file.relativePath || file.webkitRelativePath || file.name;
/** Identity of a chosen file. Files made from an image carry the key of that image. */
export const keyOf = file => file.sourceKey || [pathOf(file), file.size, file.lastModified].join('|');

const isSystemFile = name => name.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(name);

async function readEntry(entry, parent, found) {
  const path = parent + entry.name;
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject)).catch(() => null);
    if (file) {
      if (parent) file.relativePath = path;
      found.push(file);
    }
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    // readEntries returns at most 100 entries per call.
    for (;;) {
      const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject)).catch(() => []);
      if (!batch.length) break;
      for (const child of batch) await readEntry(child, `${path}/`, found);
    }
  }
}

/** Files from a drop, including the contents of dropped folders. Call it synchronously in the event. */
export async function droppedFiles(transfer) {
  const entries = Array.from(transfer.items || [], item => item.kind === 'file' ? item.webkitGetAsEntry?.() : null).filter(Boolean);
  if (!entries.some(entry => entry.isDirectory)) return Array.from(transfer.files);
  const found = [];
  for (const entry of entries) await readEntry(entry, '', found);
  return found;
}

/** Split a selection into files a tool can use and visible files it cannot. */
export function sortFiles(list, matches) {
  const visible = Array.from(list).filter(file => !isSystemFile(file.name));
  return { usable: visible.filter(matches), rejected: visible.filter(file => !matches(file)) };
}

/**
 * Output names for a batch. `name` is unique without folders, for single downloads.
 * `path` keeps the folders, for the ZIP. Existing names win over numbered ones.
 */
export function outputName(source, extension, taken) {
  const parts = source.split('/').filter(part => part && part !== '..' && part !== '.');
  const base = parts.pop().replace(/\.[^.]+$/, '') || 'file';
  const unique = prefix => {
    for (let n = 1; ; n++) {
      const candidate = `${prefix}${base}${n > 1 ? `-${n}` : ''}.${extension}`;
      if (!taken.has(candidate.toLowerCase())) { taken.add(candidate.toLowerCase()); return candidate; }
    }
  };
  const name = unique('');
  return { name, path: parts.length ? unique(`${parts.join('/')}/`) : name };
}
