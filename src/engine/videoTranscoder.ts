export interface TranscodeResult {
  url: string;
  durationSec?: number;
}

const CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB per chunk (safely below Cloud Run's 32 MB HTTP/1.1 body limit)
const MAX_CONCURRENT_TRANSCODES = 2;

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

/**
 * Uploads any video file (including large 4K iPhone .MOV / GoPro HEVC files > 100 MB)
 * in safe 6 MB chunks and transcodes it server-side into universal H.264 8-bit MP4.
 * Queues at most 2 concurrent conversions so importing 15+ clips never saturates RAM/CPU.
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
    // Small files (< 12 MB) can still use chunked upload for uniform progress & reliability
    onProgress?.(`Starting upload (${formatMb(file.size)})…`, 'uploading');

    const initRes = await fetch('/api/transcode-upload/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        totalSize: file.size,
      }),
    });

    // Graceful fallback if talking to an older local server without chunked upload routes
    if (initRes.status === 404) {
      onProgress?.(`Uploading & converting ${file.name}…`, 'converting');
      const legacyRes = await fetch('/api/transcode-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Filename': encodeURIComponent(file.name),
        },
        body: file,
      });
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

      const chunkRes = await fetch(`/api/transcode-upload/chunk/${encodeURIComponent(jobId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: chunk,
      });

      if (!chunkRes.ok) {
        const errBody = await chunkRes.json().catch(() => ({ error: `HTTP ${chunkRes.status}` }));
        throw new Error(errBody.error || `Chunk upload failed (HTTP ${chunkRes.status})`);
      }

      offset = end;
    }

    onProgress?.('Converting MOV/HEVC → H.264 MP4…', 'converting');

    const finishRes = await fetch(`/api/transcode-upload/finish/${encodeURIComponent(jobId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name }),
    });

    if (!finishRes.ok) {
      const errBody = await finishRes.json().catch(() => ({ error: `HTTP ${finishRes.status}` }));
      throw new Error(errBody.error || `Transcode failed (HTTP ${finishRes.status})`);
    }

    return (await finishRes.json()) as TranscodeResult;
  } finally {
    releaseTranscodeSlot();
  }
}
