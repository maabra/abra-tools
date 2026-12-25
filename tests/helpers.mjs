import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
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

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

/** BROWSER_PATH wins, then Microsoft Edge on Windows, then the browser from "npx playwright install". */
export async function launchBrowser() {
  const { chromium } = await import('@playwright/test');
  return chromium.launch({ executablePath: process.env.BROWSER_PATH || (existsSync(EDGE) ? EDGE : undefined) });
}
export const openTool = (page, name) => page.getByRole('button').filter({ has: page.getByRole('heading', { name, exact: true }) }).click();
