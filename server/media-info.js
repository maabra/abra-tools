export function frameRate(value) {
  if (value == null || value === '') return null;
  const parts = String(value).split('/').map(Number);
  const rate = parts.length === 2 ? parts[0] / parts[1] : parts.length === 1 ? parts[0] : NaN;
  return Number.isFinite(rate) && rate > 0 && rate <= 1000 ? rate : null;
}

const videoStream = data => data.streams?.find(stream => stream.codec_type === 'video' && !stream.disposition?.attached_pic);
const durationOf = (video, format) => [Number(video?.duration), Number(format?.duration)].find(n => Number.isFinite(n) && n > 0);

export const hasDuration = data => durationOf(videoStream(data), data.format) !== undefined;

/** Turn ffprobe JSON into the details the tools need, as the video is displayed. */
export function videoMetadata(data) {
  const video = videoStream(data);
  if (!video) throw new Error('This file does not contain a video stream.');
  const duration = durationOf(video, data.format);
  if (!duration) throw new Error('The duration of this video could not be read.');
  let width = Number(video.width), height = Number(video.height);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new Error('The dimensions of this video could not be read.');
  }
  const rotation = Number(video.side_data_list?.find(item => item.rotation != null)?.rotation ?? video.tags?.rotate ?? 0);
  if (Math.abs(Math.round(rotation / 90)) % 2 === 1) [width, height] = [height, width];
  return {
    duration, width, height,
    fps: frameRate(video.avg_frame_rate) || frameRate(video.r_frame_rate),
    audio: data.streams.some(stream => stream.codec_type === 'audio'),
  };
}
