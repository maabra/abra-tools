import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ffmpeg, inspect, SAFE_INPUT } from '../ffmpeg.js';
import { number, clipRange, safeName, twitterUrl, nextGifSize, videoBitrate } from '../utils.js';
import { run } from '../run.js';

const FETCH_FAILED = 'X did not let this video be downloaded. The post may be private, removed, age-restricted or have no video. Save the video and upload it here instead.';

async function download(job, link) {
  const url = twitterUrl(link);
  const input = path.join(job.dir, 'source.mp4');
  job.message = 'Fetching the public X / Twitter video…';
  const local = await fs.access(path.resolve('.tools/yt_dlp/__main__.py')).then(() => true, () => false);
  const custom = process.env.YTDLP_BIN;
  const [bin, prefix] = custom ? [custom, []] : local ? ['python', ['-m', 'yt_dlp']] : ['yt-dlp', []];
  await run(job, bin, [...prefix, '--ignore-config', '--no-playlist', '--no-warnings', '--max-filesize', '200M',
    '--socket-timeout', '25', '--no-part', '-f', 'best[ext=mp4]', '-o', input, '--', url], { timeout: 120_000, failure: FETCH_FAILED });
  // yt-dlp exits successfully without a file when the video is over --max-filesize.
  await fs.access(input).catch(() => { throw new Error('The linked video is over the 200 MB download limit. Save it and upload it here instead.'); });
  return input;
}

/** Find the video for a job: an upload, a source that was inspected earlier, or a post link. */
async function resolveInput(job, findJob) {
  const { files, options } = job;
  if (files.length > 1) throw new Error('Choose one video at a time.');
  if (files.length) { job.originalSize = files[0].size; job.sourceName = files[0].originalname; return files[0].path; }
  if (options.sourceId && job.tool !== 'inspect') {
    const source = findJob(options.sourceId);
    if (source?.tool !== 'inspect' || source.status !== 'done' || !source.source) {
      throw new Error('The video you added earlier has expired. Add it again or read the link again.');
    }
    const input = path.join(job.dir, 'source');
    // A hard link keeps the data available without duplicating up to 1 GB.
    await fs.link(source.source, input).catch(() => fs.copyFile(source.source, input));
    job.originalSize = source.originalSize;
    job.sourceName = source.sourceName;
    return input;
  }
  if (options.url) {
    const input = await download(job, options.url);
    job.originalSize = (await fs.stat(input)).size;
    return input;
  }
  throw new Error('Choose a video, or paste a public X / Twitter post link.');
}

/** Name a result after its source: "holiday.mov" becomes "holiday-smaller.mp4". */
const resultName = (job, ending, fallback) => job.sourceName ? safeName(job.sourceName).replace(/\.[^.]+$/, '') + ending : fallback;

/** Read a video once so the page can show its details and convert it repeatedly without another upload. */
export async function inspectTool(job, _addResult, findJob) {
  const input = await resolveInput(job, findJob);
  job.metadata = { ...await inspect(job, input), size: job.originalSize };
  const source = path.join(job.dir, 'inspected-source');
  await fs.rename(input, source);
  job.source = source;
}

export async function videoTool(job, addResult, findJob) {
  const { options } = job;
  const input = await resolveInput(job, findJob);
  const meta = await inspect(job, input);
  const { start, duration } = clipRange(options, meta.duration);
  const cap = number(options.target, 0.1, 1000, 8) * 1e6;
  const maxWidth = Math.round(number(options.width, 160, 3840, 1280));
  const wantsAudio = meta.audio && options.mute !== 'true';
  const dest = path.join(job.dir, 'video.mp4');
  let { video: rate, audio } = videoBitrate({
    cap, duration, wantsAudio, scale: Math.min(1, maxWidth / meta.width),
    originalRate: job.originalSize * 8 / meta.duration,
  });

  for (let attempt = 0; ; attempt++) {
    const width = Math.min(maxWidth, rate < 200_000 ? 480 : rate < 500_000 ? 854 : maxWidth);
    const base = [...SAFE_INPUT, '-ss', `${start}`, '-t', `${duration}`, '-i', input, '-map', '0:v:0',
      '-vf', `scale=w='min(${width},iw)':h=-2:force_divisible_by=2`, '-c:v', 'libx264', '-preset', 'slow',
      '-b:v', `${Math.floor(rate)}`, '-pix_fmt', 'yuv420p', '-threads', '2', '-passlogfile', path.join(job.dir, 'pass')];
    // The first attempt nearly always fits, so it owns most of the bar.
    const from = [2, 90, 95][attempt], span = [88, 5, 4][attempt];
    const retry = attempt ? ' · adjusting size' : '';
    job.message = `Analyzing video · pass 1 of 2${retry}`;
    await ffmpeg(job, [...base, '-pass', '1', '-an', '-f', 'null', os.platform() === 'win32' ? 'NUL' : '/dev/null'],
      { seconds: duration, from, to: from + span * 0.35 });
    job.message = `Encoding video · pass 2 of 2${retry}`;
    await ffmpeg(job, [...base, '-pass', '2', ...(audio ? ['-map', '0:a:0?', '-c:a', 'aac', '-b:a', `${Math.floor(audio)}`] : ['-an']),
      '-movflags', '+faststart', dest], { seconds: duration, from: from + span * 0.35, to: from + span });
    const { size } = await fs.stat(dest);
    if (size <= cap) break;
    if (attempt === 2) throw new Error('This limit could not be met. Try a larger target or a shorter clip. No oversized file has been returned.');
    rate *= cap / size * 0.92;
  }
  const output = await inspect(job, dest);
  const trimmed = duration < meta.duration - 0.05;
  await addResult(dest, resultName(job, '-smaller.mp4', 'smaller-video.mp4'), {
    original: trimmed ? undefined : job.originalSize,
    detail: `${output.width} × ${output.height} · ${output.duration.toFixed(1)} s`,
  });
  if (!trimmed && job.results[0].size >= job.originalSize) {
    job.warnings.push('This video was already well compressed, so the new file is not smaller. Lower the size limit or width to shrink it further.');
  }
}

export async function gifTool(job, addResult, findJob) {
  const { options } = job;
  const input = await resolveInput(job, findJob);
  const meta = await inspect(job, input);
  const speed = number(options.speed, 0.25, 4, 1);
  const { start, duration } = clipRange(options, meta.duration, 60);
  const cap = options.limit === 'true' ? number(options.target, 0.1, 100, 5) * 1e6 : Infinity;
  let width = number(options.width, 1, 1280, Math.min(1280, meta.width));
  let fps = number(options.fps, 0.1, 60, Math.min(30, meta.fps || 15));
  width = Math.min(width, meta.width);
  const minimum = { width: Math.min(64, width), fps: Math.min(5, fps, meta.fps || fps) };
  const dest = path.join(job.dir, 'animation.gif');

  for (let attempt = 0; ; attempt++) {
    job.message = `Drawing GIF frames${attempt ? ' · reducing size' : ''}`;
    const from = attempt ? Math.min(94, 60 + attempt * 8) : 2, to = attempt ? Math.min(98, from + 8) : 60;
    const filters = [speed === 1 ? '' : `setpts=PTS/${speed}`, `fps=${fps}`, `scale=w='min(${Math.round(width)},iw)':h=-1:flags=lanczos`].filter(Boolean).join(',');
    await ffmpeg(job, [...SAFE_INPUT, '-ss', `${start}`, '-t', `${duration}`, '-i', input, '-filter_complex',
      `${filters},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3`,
      '-an', '-loop', '0', '-threads', '2', dest], { seconds: duration / speed, from, to });
    const { size } = await fs.stat(dest);
    if (size <= cap) break;
    const next = nextGifSize({ width, fps, size, cap, minimum });
    if (!next || attempt === 8) throw new Error('This GIF cannot fit the limit. Try a shorter clip or a larger size limit.');
    ({ width, fps } = next);
  }
  const output = await inspect(job, dest);
  await addResult(dest, resultName(job, '.gif', 'actual-animation.gif'), {
    original: job.originalSize,
    detail: `${output.width} × ${output.height} · ${Number(fps.toFixed(1))} fps · ${(duration / speed).toFixed(1)} s`,
  });
}
