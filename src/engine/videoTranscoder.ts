export interface TranscodeResult {
  url: string;
  durationSec?: number;
  creationEpochMs?: number;
  creationSource?: 'quicktime-iso' | 'mvhd';
  gpsLat?: number;
  gpsLon?: number;
}

interface TranscodeJobStatus {
  jobId: string;
  status: 'queued' | 'converting' | 'done' | 'error';
  progressPct?: number;
  message?: string;
  url?: string;
  durationSec?: number;
  creationEpochMs?: number;
  creationSource?: 'quicktime-iso' | 'mvhd';
  gpsLat?: number;
  gpsLon?: number;
  error?: string;
}

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks for reliable upload over localhost & cloud proxies
const MAX_CONCURRENT_TRANSCODES = 2;
const POLL_INTERVAL_MS = 1000;
const MAX_POLL_DURATION_MS = 15 * 60 * 1000; // 15 minutes max for huge 4K ride clips

let activeJobs = 0;
const pendingQueue: Array<() => void> = [];

function acquireTranscodeSlot(): Promise<void> {
  if (activeJobs < MAX_CONCURRENT_TRANSCODES) {
    activeJobs += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    pendingQueue.push(() => {
      activeJobs += 1;
      resolve();
    });
  });
}

function releaseTranscodeSlot() {
  activeJobs = Math.max(0, activeJobs - 1);
  const next = pendingQueue.shift();
  if (next) next();
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3
): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, init);
      // Retry transient gateway/overload errors
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
        await sleep(800 * attempt);
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await sleep(800 * attempt);
      }
    }
  }

  // Distinguish between "server unreachable / stopped" vs transient error
  try {
    const health = await fetch('/api/health', { cache: 'no-store' });
    if (!health.ok) {
      throw new Error('Video conversion server returned an error — please click Fix Format to retry.');
    }
  } catch {
    throw new Error(
      'Cannot reach the VeloStudio conversion server. Make sure the app server is running, then click Fix Format.'
    );
  }

  throw lastError instanceof Error ? lastError : new Error('Network error during video conversion.');
}

/**
 * Uploads any video file (including large 4K iPhone .MOV / GoPro HEVC files > 100 MB)
 * in safe 4 MB chunks with automatic retries, triggers non-blocking server-side FFmpeg conversion,
 * and polls live progress until the universal H.264 8-bit MP4 preview is ready.
 */
export async function uploadAndTranscodeVideo(
  file: File,
  onProgress?: (statusText: string, phase: 'uploading' | 'converting') => void
): Promise<TranscodeResult> {
  if (activeJobs >= MAX_CONCURRENT_TRANSCODES) {
    onProgress?.(`Queued for H.264 conversion (${formatMb(file.size)})…`, 'uploading');
  }
  await acquireTranscodeSlot();

  try {
    onProgress?.(`Starting upload (${formatMb(file.size)})…`, 'uploading');

    const initRes = await fetchWithRetry('/api/transcode-upload/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        totalSize: file.size,
      }),
    });

    // Graceful fallback if talking to an older server without chunked upload routes
    if (initRes.status === 404) {
      onProgress?.(`Uploading & converting ${file.name}…`, 'converting');
      const legacyRes = await fetchWithRetry(
        '/api/transcode-preview',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Filename': encodeURIComponent(file.name),
          },
          body: file,
        },
        1
      );
      if (!legacyRes.ok) {
        const errBody = await legacyRes.json().catch(() => ({ error: `HTTP ${legacyRes.status}` }));
        throw new Error(errBody.error || `Transcode HTTP ${legacyRes.status}`);
      }
      return (await legacyRes.json()) as TranscodeResult;
    }

    if (!initRes.ok) {
      const errBody = await initRes.json().catch(() => ({ error: `HTTP ${initRes.status}` }));
      throw new Error(errBody.error || `Upload init failed (HTTP ${initRes.status})`);
    }

    const { jobId } = (await initRes.json()) as { jobId: string };
    const totalBytes = Math.max(1, file.size);
    let offset = 0;

    while (offset < file.size) {
      const end = Math.min(file.size, offset + CHUNK_SIZE_BYTES);
      const chunk = file.slice(offset, end);
      const pct = Math.min(99, Math.round((offset / totalBytes) * 100));
      onProgress?.(
        `Uploading ${pct}% (${formatMb(offset)} / ${formatMb(file.size)})…`,
        'uploading'
      );

      const chunkRes = await fetchWithRetry(
        `/api/transcode-upload/chunk/${encodeURIComponent(jobId)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
          },
          body: chunk,
        }
      );

      if (!chunkRes.ok) {
        const errBody = await chunkRes.json().catch(() => ({ error: `HTTP ${chunkRes.status}` }));
        throw new Error(errBody.error || `Chunk upload failed (HTTP ${chunkRes.status})`);
      }

      offset = end;
    }

    onProgress?.('Converting MOV/HEVC → H.264 MP4…', 'converting');

    const finishRes = await fetchWithRetry(
      `/api/transcode-upload/finish/${encodeURIComponent(jobId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name }),
      }
    );

    if (!finishRes.ok) {
      const errBody = await finishRes.json().catch(() => ({ error: `HTTP ${finishRes.status}` }));
      throw new Error(errBody.error || `Transcode failed (HTTP ${finishRes.status})`);
    }

    const finishData = (await finishRes.json()) as TranscodeJobStatus & Partial<TranscodeResult>;

    // Backwards-compatible: if server already completed synchronously and returned url
    if (finishData.url && (!finishData.status || finishData.status === 'done')) {
      return {
        url: finishData.url,
        durationSec: finishData.durationSec,
        creationEpochMs: finishData.creationEpochMs,
        creationSource: finishData.creationSource,
        gpsLat: finishData.gpsLat,
        gpsLon: finishData.gpsLon,
      };
    }

    if (finishData.status === 'error') {
      throw new Error(finishData.error || 'Video conversion failed.');
    }

    // Poll async server job until done so long 4K conversions never time out the HTTP socket
    const pollStart = Date.now();
    let consecutivePollErrors = 0;

    while (Date.now() - pollStart < MAX_POLL_DURATION_MS) {
      await sleep(POLL_INTERVAL_MS);

      let statusRes: Response;
      try {
        statusRes = await fetch(`/api/transcode-upload/status/${encodeURIComponent(jobId)}`, {
          cache: 'no-store',
        });
        consecutivePollErrors = 0;
      } catch {
        consecutivePollErrors += 1;
        if (consecutivePollErrors >= 6) {
          throw new Error(
            'Lost connection to the VeloStudio conversion server. Please check that the server is running and click Fix Format.'
          );
        }
        continue;
      }

      if (!statusRes.ok) {
        const errBody = await statusRes.json().catch(() => ({ error: `HTTP ${statusRes.status}` }));
        throw new Error(errBody.error || `Conversion status error (HTTP ${statusRes.status})`);
      }

      const job = (await statusRes.json()) as TranscodeJobStatus;

      if (job.status === 'done' && job.url) {
        return {
          url: job.url,
          durationSec: job.durationSec,
          creationEpochMs: job.creationEpochMs,
          creationSource: job.creationSource,
          gpsLat: job.gpsLat,
          gpsLon: job.gpsLon,
        };
      }
      if (job.status === 'error') {
        throw new Error(job.error || 'FFmpeg could not convert this video clip.');
      }

      if (typeof job.progressPct === 'number' && job.progressPct > 0) {
        onProgress?.(`Converting MOV/HEVC → H.264 MP4 (${job.progressPct}%)…`, 'converting');
      } else if (job.message) {
        onProgress?.(job.message, 'converting');
      }
    }

    throw new Error('Video conversion timed out after 15 minutes.');
  } finally {
    releaseTranscodeSlot();
  }
}
