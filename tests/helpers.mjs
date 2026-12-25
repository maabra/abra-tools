import { spawn } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

/** Generate a small test video. The extension of `file` chooses the container. */
export function makeVideo(file, { size = '320x240', rate = 15, seconds = 3, sound = false, codec = 'libx264' } = {}) {
  const args = ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=${rate}`,
    ...(sound ? ['-f', 'lavfi', '-i', 'sine=frequency=440'] : []),
    '-t', `${seconds}`, '-c:v', codec, '-pix_fmt', 'yuv420p', file];
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('error', reject);
    child.on('exit', code => code ? reject(new Error('Could not create the test video')) : resolve());
  });
}
