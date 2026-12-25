import { FileText, Film, Image, Sparkles } from '@lucide/vue';

const IMAGE = /\.(jpe?g|png|webp|avif|gif|svg|bmp|ico|tiff?|hei[cf])$/i;
const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|mpe?g|ts|flv|wmv|3gp|ogv)$/i;
const isPdf = file => /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
const isImage = file => IMAGE.test(file.name) || file.type.startsWith('image/');
const isVideo = file => VIDEO.test(file.name) || file.type.startsWith('video/');
const isGif = file => /\.gif$/i.test(file.name) || file.type === 'image/gif';

const IMAGE_TYPES = '.jpg,.jpeg,.png,.webp,.avif,.gif,.svg,.bmp,.ico,.tif,.tiff,.heic,.heif';
const VIDEO_TYPES = 'video/*,.mkv,.mov,.webm,.mp4,.avi';

/**
 * Everything that differs between the tools, apart from their settings forms.
 * `remember` lists the settings kept between visits. File-specific settings are not kept.
 */
export const tools = [
  {
    id: 'pdf', name: 'PDF playground', short: 'PDF', icon: FileText, color: 'peach', local: true, multiple: true,
    description: 'Bring pages together. Give them some space. Shrink them.', action: 'Organize & convert',
    accept: `.pdf,${IMAGE_TYPES}`, matches: file => isPdf(file) || isImage(file), isPdf,
    drop: 'Drop your PDFs or photos right here', formats: 'PDFs, plus photos as pages · up to 200 files, 300 MB together',
    settings: { mode: 'organize', pages: '', imageFormat: 'jpeg', dpi: 150, compression: 'balanced' },
    remember: ['imageFormat', 'dpi', 'compression'],
  },
  {
    id: 'video', name: 'Video squeeze', short: 'Video', icon: Film, color: 'lavender', local: false, multiple: false,
    description: 'Keep the good stuff. Lose the extra megabytes.', action: 'Shrink a video',
    accept: VIDEO_TYPES, matches: isVideo,
    drop: 'Drop your video right here', formats: 'MP4, MOV, WebM, MKV & more · one video, up to 1 GB',
    settings: { url: '', target: 8, width: 1280, mute: false, start: 0, duration: '' },
    remember: ['target', 'width', 'mute'],
  },
  {
    id: 'gif', name: 'Actually a GIF', short: 'GIF', icon: Sparkles, color: 'yellow', local: false, multiple: false,
    description: 'Turn those Twitter “GIFs” into the real thing.', action: 'Make a GIF',
    accept: `${VIDEO_TYPES},.gif`, matches: file => isVideo(file) || isGif(file),
    drop: 'Drop your video right here', formats: 'MP4, MOV, WebM, GIF & more · one video, up to 1 GB',
    settings: { url: '', start: 0, duration: '', width: '', fps: '', speed: 1, limit: true, target: 5 },
    remember: ['speed', 'limit', 'target'],
  },
  {
    id: 'images', name: 'Image squish', short: 'Images', icon: Image, color: 'mint', local: true, multiple: true, folders: true,
    description: 'One photo or a whole folder. Less weight, more wow.', action: 'Optimize images',
    accept: IMAGE_TYPES, matches: isImage,
    drop: 'Drop your images or folders right here', formats: 'JPG, PNG, WebP, AVIF, SVG & BMP · up to 200 files, 300 MB together',
    settings: { format: 'webp', width: 2400, height: '', quality: 80, limit: false, targetKb: 500 },
    remember: ['format', 'width', 'height', 'quality', 'limit', 'targetKb'],
  },
];

export const findTool = id => tools.find(tool => tool.id === id);

/** The natural tool for a file dropped on the page when no tool is open. */
export function suggestTool(file) {
  if (isPdf(file)) return 'pdf';
  if (isGif(file)) return 'gif';
  if (isVideo(file)) return 'video';
  return isImage(file) ? 'images' : null;
}

const storageKey = id => `abra-tools:${id}`;

export function loadSettings(tool) {
  const settings = { ...tool.settings };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(tool.id))) || {};
    for (const key of tool.remember) {
      const fits = typeof saved[key] === typeof settings[key] || saved[key] === '' || (settings[key] === '' && typeof saved[key] === 'number');
      if (fits) settings[key] = saved[key];
    }
  } catch { /* Private browsing or damaged data: use the defaults. */ }
  return settings;
}
export function saveSettings(tool, settings) {
  try {
    localStorage.setItem(storageKey(tool.id), JSON.stringify(Object.fromEntries(tool.remember.map(key => [key, settings[key]]))));
  } catch { /* Settings are a convenience, so a full or blocked storage is fine. */ }
}
