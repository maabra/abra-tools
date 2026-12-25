# Abra Tools

A little workbench for your files: organize and shrink PDFs, squeeze videos, make real GIFs and optimize whole folders of images. No sign-ups, no watermarks.

**Try it at https://abra-tools.onrender.com**

| Tool | What it does | Where it runs |
| --- | --- | --- |
| **PDF playground** | Reorder, rotate, duplicate and remove pages. Merge, extract, separate and shrink PDFs. Turn photos into pages and pages into images. | Your browser |
| **Image squish** | Convert to WebP, AVIF, JPEG or PNG, resize, and fit a size limit. Compare before and after. | Your browser |
| **Video squeeze** | Trim a video and fit it under a size limit. | Processing server |
| **Actually a GIF** | Turn a video, a GIF or a public X / Twitter post into a real GIF. | Processing server |

Drop files anywhere on the page, or paste an image, and the right tool opens. Each tool has its own address, such as `/#images`. Preferences are kept in the browser.

## Run it

You need Node.js 22.12 or newer.

```
npm install
npm run dev
```

Open http://localhost:3000. On Windows you can double-click `start.cmd` instead, and use `npm.cmd` if PowerShell blocks `npm.ps1`.

For production, run `npm run build`, then `npm start` with `NODE_ENV=production`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` (`0.0.0.0` on Render) | Address to listen on. Local by design. |
| `PUBLIC_ORIGIN` | `RENDER_EXTERNAL_URL` | Full public address, such as `https://tools.example.com`. The API refuses other hosts and origins. |
| `YTDLP_BIN` | found automatically | Path to yt-dlp |

X / Twitter links need [yt-dlp](https://github.com/yt-dlp/yt-dlp). Install it for this project only with `python -m pip install --target .tools --upgrade yt-dlp`, or install it globally. X can block downloads; uploading the video always works. No account cookies are used.

## How it works

```
src/
  App.vue              Page, navigation, page-wide drop and paste
  tools.js             What each tool accepts, its default settings and what is remembered
  components/          Workbench, settings forms, PDF organizer, results
  lib/                 Jobs, server client, file handling, PDF.js, image helpers
  worker/              PDF, image, AVIF and ZIP work off the main thread
server/
  index.js  app.js     Startup and shutdown; HTTP routes and security headers
  jobs.js              Queue, cancellation and file cleanup
  tools/               Video and GIF processing, plus PDF and image endpoints
  utils.js             Validation shared by the server and the browser
```

To add a tool, describe it in `src/tools.js`, add a settings form, and handle it in `src/worker/` or `server/tools/`.

### PDFs

- Pages are copied, not turned into pictures, so text stays sharp. Forms, bookmarks, links between pages and signatures may not survive when pages are rearranged.
- Shrinking recompresses the JPEG photos inside a PDF and leaves everything else alone. Photos with masks, CMYK or other unusual color handling are skipped, so PDFs without ordinary photos do not get smaller.
- Photos added to the PDF tool become one-page PDFs, no larger than an A4 page on the long side.
- Password-protected PDFs must be unlocked first. The organizer handles up to 2,000 pages.

### Images

- Input depends on what the browser can open. Chrome, Edge and Firefox do not open HEIC or TIFF. Animated images are skipped so no frames are lost.
- Orientation is applied, and metadata such as location is removed. Images are never enlarged.
- With a size limit, quality is lowered first, then dimensions.
- ZIP files keep the folders you added.

### Videos and GIFs

- Videos become MP4 (H.264 and AAC) with two-pass encoding. The finished size is checked, and an oversized file is never returned. A generous limit does not make a small video larger on purpose, though already well compressed videos may not shrink.
- A video is uploaded once, when you add it. That copy is used for the preview and for every conversion.
- GIFs can be up to 60 seconds and 1280 px wide. With a size limit, width and frame rate are lowered only as needed.

### Limits and privacy

- PDFs and images never leave the browser: up to 200 files and 300 MB per batch, and 40 megapixels per image.
- Videos can be up to 1 GB, and linked videos up to 200 MB. Files on the server are deleted when a job is cancelled or fails, when you replace the video or close the tool, and otherwise one hour after finishing. Stopping the server deletes all of them; a crash can leave a folder in the system's temporary directory.
- Jobs run one at a time, with up to eight waiting and a 30-minute limit for each step.
- The server only opens ordinary video containers, never playlists, and has no accounts or quotas. Add authentication and rate limits before offering it to a wide audience.

## Test

```
npm test                      Unit and API tests, including real FFmpeg jobs
npm run build
npm run test:browser-local    PDF and image tools on a static server, with the API blocked
npm run test:smoke            Every API tool. Needs a running server.
npm run test:browser-video    Video and GIF tools. Needs a running server.
```

The browser tests use `BROWSER_PATH` if set, then Microsoft Edge on Windows, then the browser from `npx playwright install chromium`. Set `BASE_URL` to test a server at another address.

## Deploy to Render

Deploy everything as one Docker **Web Service**, so the page and the API share an address.

1. In Render choose New > Web Service and connect the repository. Select the Docker runtime and the health check path `/healthz`, and leave the Docker command empty.
2. Deploy and open the address. Render sets `PORT` and `RENDER_EXTERNAL_URL` itself.
3. For a custom domain, set `PUBLIC_ORIGIN` to its full address.

Alternatively use New > Blueprint with `render.yaml`, but not both for the same deployment.

Free instances sleep when idle and have little memory, so the first video job can be slow and very large videos can fail. Opening a video tool wakes the server early.

The `dist` folder also works on any static host. PDF and image tools need nothing else, but the video tools need the Node server under `/api` at the same address.
