import express from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const CACHE_DIR = path.join(os.tmpdir(), 'velostudio-preview-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

// Cleanup old cached preview videos (> 3 hours old)
function pruneOldCacheFiles() {
  try {
    const now = Date.now();
    for (const file of fs.readdirSync(CACHE_DIR)) {
      const fp = path.join(CACHE_DIR, file);
      const st = fs.statSync(fp);
      if (now - st.mtimeMs > 3 * 60 * 60 * 1000) {
        fs.unlinkSync(fp);
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

function runFfmpegTranscode(inputPath: string, outputPath: string): Promise<{ durationSec: number }> {
  return new Promise((resolve, reject) => {
    // Universal browser-playable H.264 Baseline/Main yuv420p + AAC + faststart MP4
    const args = [
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '21',
      '-profile:v',
      'high',
      '-level',
      '4.2',
      '-pix_fmt',
      'yuv420p',
      '-vf',
      "scale='min(1920,iw)':-2:flags=lanczos",
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      outputPath,
    ];

    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`FFmpeg transcode failed (code ${code}): ${stderr.slice(-400)}`));
        return;
      }
      // Parse duration from stderr if present
      let durationSec = 0;
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) {
        durationSec = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
      }
      resolve({ durationSec });
    });
  });
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, transcoder: 'ffmpeg-h264' });
  });

  // Stream raw uploaded video file to disk & transcode to universal browser-ready H.264 MP4
  app.post('/api/transcode-preview', (req, res) => {
    pruneOldCacheFiles();
    const rawHeader = String(req.headers['x-filename'] || req.headers['x-file-name'] || 'ride_video.mp4');
    let decodedName = rawHeader;
    try {
      decodedName = decodeURIComponent(rawHeader);
    } catch {
      decodedName = rawHeader;
    }
    const safeExt = path.extname(decodedName).replace(/[^a-zA-Z0-9.]/g, '') || '.mp4';
    const jobId = crypto.randomBytes(10).toString('hex');
    const inputPath = path.join(CACHE_DIR, `in_${jobId}${safeExt}`);
    const outputPath = path.join(CACHE_DIR, `out_${jobId}.mp4`);

    const ws = fs.createWriteStream(inputPath);
    let aborted = false;

    req.on('aborted', () => {
      aborted = true;
      ws.destroy();
      fs.unlink(inputPath, () => {});
    });

    req.pipe(ws);

    ws.on('error', (err) => {
      fs.unlink(inputPath, () => {});
      if (!res.headersSent) {
        res.status(500).json({ error: `Upload stream error: ${err.message}` });
      }
    });

    ws.on('finish', async () => {
      if (aborted) return;
      try {
        const stat = fs.statSync(inputPath);
        if (stat.size < 1024) {
          fs.unlink(inputPath, () => {});
          res.status(400).json({ error: 'Uploaded video file is empty or too small.' });
          return;
        }
        const { durationSec } = await runFfmpegTranscode(inputPath, outputPath);
        fs.unlink(inputPath, () => {});
        res.json({
          id: jobId,
          url: `/api/preview-media/${jobId}.mp4`,
          durationSec,
        });
      } catch (err) {
        fs.unlink(inputPath, () => {});
        fs.unlink(outputPath, () => {});
        if (!res.headersSent) {
          res.status(500).json({
            error: err instanceof Error ? err.message : 'Failed to transcode video format.',
          });
        }
      }
    });
  });

  // Import & optionally transcode a direct video URL (validating http/https only)
  app.post('/api/import-video-url', express.json({ limit: '1mb' }), async (req, res) => {
    pruneOldCacheFiles();
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Please enter a valid http:// or https:// video URL.' });
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Only http and https video links are supported.' });
      return;
    }

    // Normalize common cloud share links (Google Drive, Dropbox) to direct media streams
    let fetchTarget = parsed.toString();
    const driveMatch = fetchTarget.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) {
      fetchTarget = `https://drive.google.com/uc?export=download&confirm=t&id=${driveMatch[1]}`;
    } else if (/dropbox\.com/i.test(parsed.hostname)) {
      const dbUrl = new URL(fetchTarget);
      dbUrl.searchParams.set('dl', '1');
      fetchTarget = dbUrl.toString();
    }

    const jobId = crypto.randomBytes(10).toString('hex');
    const outputPath = path.join(CACHE_DIR, `out_${jobId}.mp4`);
    try {
      const { durationSec } = await runFfmpegTranscode(fetchTarget, outputPath);
      const base = decodeURIComponent(path.basename(parsed.pathname) || 'Imported_Video.mp4');
      const filename = base.includes('.') ? base : `${base || 'Imported_Video'}.mp4`;
      res.json({
        id: jobId,
        url: `/api/preview-media/${jobId}.mp4`,
        durationSec,
        filename,
        name: filename,
      });
    } catch (err) {
      fs.unlink(outputPath, () => {});
      res.status(422).json({
        error:
          err instanceof Error
            ? `Could not load video from link: ${err.message}`
            : 'Could not decode video from link.',
      });
    }
  });

  // Range-capable streaming endpoint for transcoded H.264 MP4 preview clips
  app.get('/api/preview-media/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_-]+\.mp4$/.test(safeName)) {
      res.status(400).end();
      return;
    }
    const filePath = path.join(CACHE_DIR, `out_${safeName}`);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (start >= total || end < start) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(filePath).pipe(res);
  });

  // Mount Vite middleware in development, or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Since HMR/WebSocket is disabled in middleware mode, serve a clean,
    // WebSocket-free /@vite/client shim so CSS injection and React Fast Refresh
    // imports work without ever throwing "WebSocket closed without opened."
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function injectQuery(url) {
  return url;
}

export function createHotContext() {
  const data = {};
  return {
    get data() { return data; },
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeloStudio Pro server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
