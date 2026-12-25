import ffmpegPath from 'ffmpeg-static';
import probe from 'ffprobe-static';
import { run } from './run.js';
import { hasDuration, videoMetadata } from './media-info.js';

// Uploads are untrusted. Without these limits FFmpeg also opens playlists (HLS, concat, DASH),
// which can point at other files on this server or at network addresses.
const CONTAINERS = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,mpegvideo,flv,asf,ogg,gif,m4v,h264,hevc';
export const SAFE_INPUT = ['-protocol_whitelist', 'file,pipe', '-format_whitelist', CONTAINERS];

export async function inspect(job, input) {
  const output = await run(job, probe.path, ['-v', 'error', ...SAFE_INPUT, '-show_format', '-show_streams', '-of', 'json', input], {
    timeout: 60_000,
    failure: 'This file could not be read as a video. It may be damaged or in an unsupported format.',
  });
  const data = JSON.parse(output);
  if (!hasDuration(data)) data.format = { ...data.format, duration: await measureDuration(job, input) };
  return videoMetadata(data);
}

/** GIFs and browser screen recordings often carry no duration, so read it from the last packets. */
async function measureDuration(job, input) {
  const output = await run(job, probe.path, ['-v', 'error', ...SAFE_INPUT, '-select_streams', 'v:0',
    '-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0', input], { timeout: 120_000 });
  let end = 0;
  for (const line of output.trim().split('\n').slice(-500)) {
    const [time, length] = line.split(',').map(Number);
    if (Number.isFinite(time)) end = Math.max(end, time + (Number.isFinite(length) ? length : 0));
  }
  return end;
}

/** Run FFmpeg and report real progress between `from` and `to` percent, from the encoded time. */
export function ffmpeg(job, args, { seconds, from, to }) {
  job.progress = Math.round(from);
  return run(job, ffmpegPath, ['-y', '-nostdin', '-v', 'error', '-progress', 'pipe:1', '-nostats', ...args], {
    onLine(line) {
      const match = /^out_time_us=(\d+)/.exec(line);
      if (!match) return;
      const done = Math.min(1, Number(match[1]) / 1e6 / seconds);
      job.progress = Math.max(job.progress, Math.round(from + (to - from) * done));
    },
  });
}
