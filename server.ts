import express from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import ffmpegStatic from 'ffmpeg-static';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const CACHE_DIR = path.join(os.tmpdir(), 'velostudio-preview-cache');
const EXPORT_DIR = path.join(os.tmpdir(), 'velostudio-render-exports');
fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(EXPORT_DIR, { recursive: true });

function resolveStaticFfmpegBin(): string {
  if (typeof ffmpegStatic === 'string' && ffmpegStatic.length > 0 && fs.existsSync(ffmpegStatic)) {
    return ffmpegStatic;
  }
  return 'ffmpeg';
}

const STATIC_FFMPEG_BIN = resolveStaticFfmpegBin();

type HardwareEncoderId =
  | 'h264_nvenc'
  | 'h264_amf'
  | 'h264_qsv'
  | 'h264_mf'
  | 'h264_videotoolbox'
  | 'libx264';

interface EncoderCapability {
  id: HardwareEncoderId;
  label: string;
  vendor: 'nvidia' | 'amd' | 'intel' | 'windows' | 'apple' | 'cpu';
  hardware: boolean;
  ffmpegBin: string;
}

interface GpuEncoderReport {
  gpuName: string | null;
  driverVersion: string | null;
  platform: string;
  nvencReady: boolean;
  hardwareReady: boolean;
  hasSystemFfmpeg: boolean;
  ffmpegVersion: string | null;
  nvencDiagnostic: string | null;
  activeEncoder: HardwareEncoderId;
  activeEncoderLabel: string;
  ffmpegBin: string;
  availableEncoders: EncoderCapability[];
  checkedAt: number;
}

function collectCandidateFfmpegBins(): string[] {
  const candidates: string[] = [];
  const add = (p?: string | null) => {
    if (!p) return;
    if (!candidates.includes(p)) candidates.push(p);
  };

  // Prefer system FFmpeg first because Windows/Linux system builds (Gyan.FFmpeg / distro) include NVENC/AMF/QSV/MF
  add('ffmpeg');
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const userProfile = process.env.USERPROFILE || '';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const winPaths = [
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'),
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      path.join(programFiles, 'ffmpeg', 'bin', 'ffmpeg.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe',
      path.join(userProfile, 'scoop', 'shims', 'ffmpeg.exe'),
      path.join(localAppData, 'VeloStudioPro', 'ffmpeg', 'bin', 'ffmpeg.exe'),
    ];
    for (const wp of winPaths) {
      if (fs.existsSync(wp)) add(wp);
    }

    // Also scan WinGet Packages directory directly so freshly installed Gyan.FFmpeg is detected immediately without restarting Node
    try {
      const wingetPkgs = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
      if (fs.existsSync(wingetPkgs)) {
        for (const pkgDir of fs.readdirSync(wingetPkgs)) {
          if (!/ffmpeg/i.test(pkgDir)) continue;
          const pkgRoot = path.join(wingetPkgs, pkgDir);
          const directBin = path.join(pkgRoot, 'bin', 'ffmpeg.exe');
          if (fs.existsSync(directBin)) add(directBin);
          try {
            for (const sub of fs.readdirSync(pkgRoot)) {
              const nestedBin = path.join(pkgRoot, sub, 'bin', 'ffmpeg.exe');
              if (fs.existsSync(nestedBin)) add(nestedBin);
            }
          } catch {
            // ignore unreadable subdir
          }
        }
      }
    } catch {
      // ignore WinGet scan errors
    }
  }
  add(STATIC_FFMPEG_BIN);
  return candidates;
}

function runQuickProbe(
  cmd: string,
  args: string[],
  timeoutMs = 3500
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let proc: ReturnType<typeof spawn>;
    try {
      proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      resolve({ ok: false, stdout: '', stderr: 'spawn-error' });
      return;
    }

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve({ ok: false, stdout, stderr: 'timeout' });
      }
    }, timeoutMs);

    proc.stdout?.on('data', (d) => {
      if (stdout.length < 4096) stdout += d.toString();
    });
    proc.stderr?.on('data', (d) => {
      if (stderr.length < 4096) stderr += d.toString();
    });
    proc.on('error', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, stdout, stderr });
      }
    });
    proc.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: code === 0, stdout, stderr });
      }
    });
  });
}

async function detectNvidiaGpuInfo(): Promise<{ gpuName: string | null; driverVersion: string | null }> {
  const res = await runQuickProbe(
    'nvidia-smi',
    ['--query-gpu=name,driver_version', '--format=csv,noheader'],
    2500
  );
  if (!res.ok || !res.stdout.trim()) {
    return { gpuName: null, driverVersion: null };
  }
  const firstLine = res.stdout.trim().split(/\r?\n/)[0] || '';
  const [name, driver] = firstLine.split(',').map((s) => s.trim());
  return {
    gpuName: name || null,
    driverVersion: driver || null,
  };
}

async function smokeTestEncoder(
  bin: string,
  encoder: HardwareEncoderId
): Promise<{ ok: boolean; stderr: string }> {
  // Use encoder-compatible pixel format and legacy/Maxwell-safe flags (e.g. GTX 960M requires -bf 0; QSV/AMF/MF require nv12)
  const useNv12 = encoder === 'h264_qsv' || encoder === 'h264_amf' || encoder === 'h264_mf';
  const extraArgs: string[] =
    encoder === 'h264_nvenc'
      ? ['-bf', '0', '-preset', 'fast']
      : encoder === 'h264_mf'
      ? ['-hw_encoding', 'true']
      : [];

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=256x256:d=0.1:r=30',
    '-frames:v',
    '1',
    '-pix_fmt',
    useNv12 ? 'nv12' : 'yuv420p',
    '-c:v',
    encoder,
    ...extraArgs,
    '-f',
    'null',
    '-',
  ];
  const res = await runQuickProbe(bin, args, 5000);
  return { ok: res.ok, stderr: res.stderr.trim() };
}

function formatNvencDiagnostic(
  rawErr: string,
  gpuName: string | null,
  driverVersion: string | null,
  hasSystemFfmpeg: boolean
): string {
  const err = rawErr.replace(/\s+/g, ' ').trim();
  if (/minimum required Nvidia driver|does not support the required nvenc API/i.test(err)) {
    const reqMatch = err.match(/(\d{3}\.\d{1,2})\s+or\s+newer/i);
    const reqVer = reqMatch ? reqMatch[1] : 'a newer version';
    return `NVIDIA driver ${driverVersion || 'installed'} is older than this FFmpeg build's NVENC API (requires driver ${reqVer}+). Update your NVIDIA driver or use Windows GPU / Intel Quick Sync if available.`;
  }
  if (/No NVENC capable devices found|Cannot load nvcuda|nvEncodeAPI/i.test(err)) {
    return `${gpuName || 'NVIDIA GPU'} did not expose NVENC to FFmpeg (driver ${driverVersion || 'unknown'}). Update your NVIDIA Game Ready Driver or ensure the laptop GPU is active.`;
  }
  if (/Unknown encoder|Encoder .* not found/i.test(err)) {
    return hasSystemFfmpeg
      ? 'Installed FFmpeg binary was built without h264_nvenc support. Install full Gyan.FFmpeg to enable NVENC.'
      : 'System FFmpeg with NVENC is not installed yet. Click "Install FFmpeg (GPU)" below or run winget install Gyan.FFmpeg.';
  }
  if (!hasSystemFfmpeg && !err) {
    return 'System FFmpeg with NVENC is not installed yet. Click "Install FFmpeg (GPU)" below or run winget install Gyan.FFmpeg.';
  }
  return err ? `NVENC probe reported: ${err.slice(0, 220)}` : 'NVENC hardware encoder unavailable on current driver.';
}

let cachedGpuReport: GpuEncoderReport | null = null;
let pendingGpuProbe: Promise<GpuEncoderReport> | null = null;

async function detectHardwareEncoders(forceRefresh = false): Promise<GpuEncoderReport> {
  if (!forceRefresh && cachedGpuReport) return cachedGpuReport;
  if (!forceRefresh && pendingGpuProbe) return pendingGpuProbe;

  pendingGpuProbe = (async () => {
    const [nvidiaInfo] = await Promise.all([detectNvidiaGpuInfo()]);
    const bins = collectCandidateFfmpegBins();

    // Determine which candidate FFmpeg binaries actually exist and execute
    const workingBins: Array<{ bin: string; version: string | null; isSystem: boolean }> = [];
    for (const bin of bins) {
      const check = await runQuickProbe(bin, ['-version'], 2500);
      if (check.ok) {
        const firstLine = (check.stdout || '').split(/\r?\n/)[0] || '';
        const verMatch = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
        workingBins.push({
          bin,
          version: verMatch ? verMatch[1] : null,
          isSystem: bin !== STATIC_FFMPEG_BIN,
        });
      }
    }
    if (workingBins.length === 0) {
      workingBins.push({ bin: STATIC_FFMPEG_BIN, version: null, isSystem: false });
    }

    const hasSystemFfmpeg = workingBins.some((b) => b.isSystem);
    const primaryVersion = workingBins[0]?.version || null;

    const hwCandidates: Array<{
      id: HardwareEncoderId;
      label: string;
      vendor: EncoderCapability['vendor'];
    }> = [
      { id: 'h264_nvenc', label: 'NVIDIA NVENC (H.264 GPU)', vendor: 'nvidia' },
      { id: 'h264_amf', label: 'AMD AMF (H.264 GPU)', vendor: 'amd' },
      { id: 'h264_qsv', label: 'Intel Quick Sync (H.264 GPU)', vendor: 'intel' },
      { id: 'h264_mf', label: 'Windows GPU Hardware (MediaFoundation)', vendor: 'windows' },
      { id: 'h264_videotoolbox', label: 'Apple VideoToolbox (H.264 GPU)', vendor: 'apple' },
    ];

    const available: EncoderCapability[] = [];
    let lastNvencErr = '';

    for (const cand of hwCandidates) {
      if (cand.id === 'h264_videotoolbox' && process.platform !== 'darwin') continue;
      if (cand.id === 'h264_mf' && process.platform !== 'win32') continue;
      if (cand.id === 'h264_amf' && process.platform === 'darwin') continue;
      if (cand.id === 'h264_nvenc' && process.platform === 'darwin') continue;

      for (const wb of workingBins) {
        const result = await smokeTestEncoder(wb.bin, cand.id);
        if (result.ok) {
          available.push({
            id: cand.id,
            label: cand.label,
            vendor: cand.vendor,
            hardware: true,
            ffmpegBin: wb.bin,
          });
          break;
        } else if (cand.id === 'h264_nvenc' && result.stderr && !lastNvencErr) {
          lastNvencErr = result.stderr;
        }
      }
    }

    const defaultCpuBin = workingBins[0]?.bin || STATIC_FFMPEG_BIN;
    available.push({
      id: 'libx264',
      label: 'CPU H.264 (libx264 CFR)',
      vendor: 'cpu',
      hardware: false,
      ffmpegBin: defaultCpuBin,
    });

    const nvencReady = available.some((e) => e.id === 'h264_nvenc');
    const nvencDiagnostic =
      !nvencReady && nvidiaInfo.gpuName
        ? formatNvencDiagnostic(
            lastNvencErr,
            nvidiaInfo.gpuName,
            nvidiaInfo.driverVersion,
            hasSystemFfmpeg
          )
        : null;

    const best = available[0];
    const report: GpuEncoderReport = {
      gpuName: nvidiaInfo.gpuName,
      driverVersion: nvidiaInfo.driverVersion,
      platform: process.platform,
      nvencReady,
      hardwareReady: available.some((e) => e.hardware),
      hasSystemFfmpeg,
      ffmpegVersion: primaryVersion,
      nvencDiagnostic,
      activeEncoder: best.id,
      activeEncoderLabel: best.label,
      ffmpegBin: best.ffmpegBin,
      availableEncoders: available,
      checkedAt: Date.now(),
    };

    cachedGpuReport = report;
    pendingGpuProbe = null;
    return report;
  })();

  return pendingGpuProbe;
}

function getPreferredFfmpegBinSync(): string {
  return cachedGpuReport?.ffmpegBin || STATIC_FFMPEG_BIN;
}

// Limit concurrent FFmpeg encodes on the server so importing 15+ MOV clips never causes OOM
const MAX_SERVER_FFMPEG_JOBS = 2;
let activeServerFfmpegJobs = 0;
const serverFfmpegQueue: Array<() => void> = [];

function acquireServerFfmpegSlot(): Promise<void> {
  if (activeServerFfmpegJobs < MAX_SERVER_FFMPEG_JOBS) {
    activeServerFfmpegJobs += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    serverFfmpegQueue.push(() => {
      activeServerFfmpegJobs += 1;
      resolve();
    });
  });
}

function releaseServerFfmpegSlot() {
  activeServerFfmpegJobs = Math.max(0, activeServerFfmpegJobs - 1);
  const next = serverFfmpegQueue.shift();
  if (next) next();
}

// Cleanup old cached preview videos (> 14 days unused) so multi-day projects never lose clips mid-edit
function pruneOldCacheFiles() {
  try {
    const now = Date.now();
    const maxAgeMs = 14 * 24 * 60 * 60 * 1000;
    for (const file of fs.readdirSync(CACHE_DIR)) {
      const fp = path.join(CACHE_DIR, file);
      const st = fs.statSync(fp);
      if (now - st.mtimeMs > maxAgeMs) {
        fs.unlinkSync(fp);
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

interface FfmpegContainerMetadata {
  creationEpochMs?: number;
  creationSource?: 'quicktime-iso' | 'mvhd';
  gpsLat?: number;
  gpsLon?: number;
}

function parseIsoTimestampMs(raw: string): number | null {
  const normalized = raw.trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms) || ms < 1_104_537_600_000 || ms > 2_366_841_600_000) return null;
  return ms;
}

function parseFfmpegContainerMetadata(stderrHead: string): FfmpegContainerMetadata {
  const out: FfmpegContainerMetadata = {};

  // Priority 1: Apple QuickTime timezone-aware creationdate
  const qtDateMatch = stderrHead.match(
    /com\.apple\.quicktime\.creationdate\s*:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)/i
  );
  if (qtDateMatch) {
    const ms = parseIsoTimestampMs(qtDateMatch[1].replace(' ', 'T'));
    if (ms !== null) {
      out.creationEpochMs = ms;
      out.creationSource = 'quicktime-iso';
    }
  }

  // Priority 2: Container creation_time (mvhd / matroska / mp4)
  if (!out.creationEpochMs) {
    const ctMatch = stderrHead.match(
      /\bcreation_time\s*:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)/i
    );
    if (ctMatch) {
      const ms = parseIsoTimestampMs(ctMatch[1].replace(' ', 'T'));
      if (ms !== null) {
        out.creationEpochMs = ms;
        out.creationSource = 'mvhd';
      }
    }
  }

  // GPS coordinates from com.apple.quicktime.location.ISO6709 or location / location-eng
  const locMatch = stderrHead.match(
    /(?:com\.apple\.quicktime\.location\.ISO6709|location(?:-eng)?)\s*:\s*([+-]\d{1,2}\.\d{3,8})([+-]\d{1,3}\.\d{3,8})/i
  );
  if (locMatch) {
    const lat = parseFloat(locMatch[1]);
    const lon = parseFloat(locMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180 &&
      (Math.abs(lat) > 0.001 || Math.abs(lon) > 0.001)
    ) {
      out.gpsLat = lat;
      out.gpsLon = lon;
    }
  }

  return out;
}

async function runFfmpegTranscode(
  inputPath: string,
  outputPath: string,
  onProgress?: (pct: number) => void
): Promise<{ durationSec: number } & FfmpegContainerMetadata> {
  await acquireServerFfmpegSlot();
  try {
    const gpuReport = await detectHardwareEncoders();
    const nvencCap = gpuReport.availableEncoders.find((e) => e.id === 'h264_nvenc');

    const runWithEncoder = (
      bin: string,
      useNvenc: boolean
    ): Promise<{ durationSec: number } & FfmpegContainerMetadata> =>
      new Promise<{ durationSec: number } & FfmpegContainerMetadata>((resolve, reject) => {
        // Universal browser-playable H.264 8-bit yuv420p + AAC + faststart MP4
        // Orientation-aware 1080p cap: Landscape 4K -> 1920x1080, Portrait 4K (iPhone 9:16) -> 1080x1920
        // Strips Apple QuickTime tmcd/mebx metadata tracks (-sn -dn) and normalizes 10-bit HDR MOV/HEVC
        const scaleFilter =
          "scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))':flags=lanczos,format=yuv420p";
        // Short 1-second GOP (-g 30) and zero B-frames (-bf 0) enable instant, zero-stutter single-frame seeking during scrubbing & export
        const videoCodecArgs = useNvenc
          ? ['-c:v', 'h264_nvenc', '-preset', 'medium', '-rc', 'vbr', '-cq', '23', '-bf', '0', '-g', '30', '-b:v', '0']
          : [
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '23',
              '-profile:v',
              'high',
              '-level',
              '4.2',
              '-bf',
              '0',
              '-g',
              '30',
              '-keyint_min',
              '30',
              '-sc_threshold',
              '0',
            ];

        const args = [
          '-y',
          '-err_detect',
          'ignore_err',
          '-i',
          inputPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-sn',
          '-dn',
          ...videoCodecArgs,
          '-pix_fmt',
          'yuv420p',
          '-vf',
          scaleFilter,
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

        const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        let stderrHead = '';
        let stderrTail = '';
        let parsedDurationSec = 0;
        let lastReportedPct = -1;

        proc.stderr.on('data', (chunk) => {
          const text = chunk.toString();
          if (stderrHead.length < 16384) {
            stderrHead += text;
          }
          stderrTail = (stderrTail + text).slice(-6000);

          if (parsedDurationSec === 0) {
            const dm = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
            if (dm) {
              parsedDurationSec =
                parseInt(dm[1], 10) * 3600 + parseInt(dm[2], 10) * 60 + parseFloat(dm[3]);
            }
          }

          if (parsedDurationSec > 0 && onProgress) {
            const tm = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
            if (tm) {
              const curSec =
                parseInt(tm[1], 10) * 3600 + parseInt(tm[2], 10) * 60 + parseFloat(tm[3]);
              const pct = Math.max(1, Math.min(99, Math.round((curSec / parsedDurationSec) * 100)));
              if (pct !== lastReportedPct) {
                lastReportedPct = pct;
                onProgress(pct);
              }
            }
          }
        });
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
          if (code !== 0) {
            reject(new Error(`FFmpeg transcode failed (code ${code}): ${stderrTail.slice(-400)}`));
            return;
          }
          let durationSec = parsedDurationSec;
          if (durationSec === 0) {
            const m = stderrTail.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
            if (m) {
              durationSec = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
            }
          }
          const meta = parseFfmpegContainerMetadata(stderrHead);
          resolve({ durationSec, ...meta });
        });
      });

    if (nvencCap) {
      try {
        return await runWithEncoder(nvencCap.ffmpegBin, true);
      } catch {
        // Clean automatic fallback to CPU libx264 if NVENC rejects an exotic input format
      }
    }
    return await runWithEncoder(getPreferredFfmpegBinSync(), false);
  } finally {
    releaseServerFfmpegSlot();
  }
}

function parseGitHubRepoSlug(raw: unknown): { owner: string; repo: string; slug: string } | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Accept full GitHub HTTPS or SSH URLs and normalize to owner/repo
  const httpsMatch = cleaned.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?$/i);
  const sshMatch = cleaned.match(/^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (httpsMatch) {
    cleaned = `${httpsMatch[1]}/${httpsMatch[2]}`;
  } else if (sshMatch) {
    cleaned = `${sshMatch[1]}/${sshMatch[2]}`;
  }

  const parts = cleaned.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length !== 2) return null;
  const [owner, rawRepo] = parts;
  const repo = rawRepo.replace(/\.git$/i, '');
  const segPattern = /^[a-zA-Z0-9._-]{1,100}$/;
  if (!segPattern.test(owner) || !segPattern.test(repo)) return null;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return null;
  return { owner, repo, slug: `${owner}/${repo}` };
}

function parseSafeGitBranch(raw: unknown): string {
  if (typeof raw !== 'string') return 'main';
  const branch = raw.trim();
  if (!branch) return 'main';
  if (
    !/^[a-zA-Z0-9._/-]{1,80}$/.test(branch) ||
    branch.startsWith('-') ||
    branch.startsWith('/') ||
    branch.endsWith('/') ||
    branch.includes('..') ||
    branch.includes('@{')
  ) {
    return 'main';
  }
  return branch;
}

function isLoopbackLocalRequest(req: express.Request): boolean {
  if (req.headers['x-forwarded-for']) return false;
  const remote = req.socket?.remoteAddress || '';
  const isLoopbackIp =
    remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  const hostHeader = String(req.headers.host || '').toLowerCase();
  const isLocalHost =
    hostHeader === 'localhost' ||
    hostHeader.startsWith('localhost:') ||
    hostHeader === '127.0.0.1' ||
    hostHeader.startsWith('127.0.0.1:') ||
    hostHeader === '[::1]' ||
    hostHeader.startsWith('[::1]:');
  return isLoopbackIp && isLocalHost;
}

function runSafeProcess(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs = 30000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
      reject(new Error(`Command timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    proc.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

function readAppPackageVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
    return typeof parsed.version === 'string' && parsed.version ? parsed.version : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

async function readLocalGitInfo(cwd: string) {
  const hasGit = fs.existsSync(path.join(cwd, '.git'));
  if (!hasGit) {
    return {
      hasGit: false,
      branch: null as string | null,
      commitSha: null as string | null,
      shortSha: null as string | null,
      commitDate: null as string | null,
      commitMessage: null as string | null,
      detectedGithubRepo: null as string | null,
      dirty: false,
    };
  }

  try {
    const [headRes, branchRes, logRes, remoteRes, statusRes] = await Promise.all([
      runSafeProcess('git', ['rev-parse', 'HEAD'], cwd, 5000),
      runSafeProcess('git', ['rev-parse', '--abbrev-ref', 'HEAD'], cwd, 5000),
      runSafeProcess('git', ['log', '-1', '--format=%cI%n%s'], cwd, 5000),
      runSafeProcess('git', ['remote', 'get-url', 'origin'], cwd, 5000),
      runSafeProcess('git', ['status', '--porcelain'], cwd, 5000),
    ]);

    const commitSha = headRes.code === 0 ? headRes.stdout : null;
    const branch = branchRes.code === 0 && branchRes.stdout !== 'HEAD' ? branchRes.stdout : null;
    const logLines = logRes.code === 0 ? logRes.stdout.split('\n') : [];
    const parsedRemote = remoteRes.code === 0 ? parseGitHubRepoSlug(remoteRes.stdout) : null;

    return {
      hasGit: true,
      branch,
      commitSha,
      shortSha: commitSha ? commitSha.slice(0, 7) : null,
      commitDate: logLines[0] || null,
      commitMessage: logLines[1] || null,
      detectedGithubRepo: parsedRemote?.slug ?? null,
      dirty: statusRes.code === 0 && statusRes.stdout.length > 0,
    };
  } catch {
    return {
      hasGit: false,
      branch: null,
      commitSha: null,
      shortSha: null,
      commitDate: null,
      commitMessage: null,
      detectedGithubRepo: null,
      dirty: false,
    };
  }
}

async function fetchGitHubLatestInfo(owner: string, repo: string, branch: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VeloStudio-Pro-Updater/1.0',
    };
    const commitUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`;
    const commitResp = await fetch(commitUrl, { headers, signal: controller.signal });
    if (!commitResp.ok) {
      const reason =
        commitResp.status === 404
          ? `Repository "${owner}/${repo}" or branch "${branch}" was not found (or is private).`
          : commitResp.status === 403
          ? 'GitHub API rate limit reached. Try again in a few minutes.'
          : `GitHub returned HTTP ${commitResp.status}.`;
      return { ok: false as const, error: reason };
    }
    const commitData = (await commitResp.json()) as {
      sha?: string;
      html_url?: string;
      commit?: {
        message?: string;
        committer?: { date?: string };
        author?: { date?: string; name?: string };
      };
    };

    let releaseTag: string | null = null;
    let releaseUrl: string | null = null;
    try {
      const relUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`;
      const relResp = await fetch(relUrl, { headers, signal: controller.signal });
      if (relResp.ok) {
        const relData = (await relResp.json()) as { tag_name?: string; html_url?: string };
        releaseTag = relData.tag_name ?? null;
        releaseUrl = relData.html_url ?? null;
      }
    } catch {
      // Optional release metadata
    }

    const sha = typeof commitData.sha === 'string' ? commitData.sha : '';
    const fullMessage = commitData.commit?.message ?? '';
    const fallbackHtmlUrl = `https://github.com/${owner}/${repo}/commits/${encodeURIComponent(branch)}`;
    const safeCommitHtmlUrl =
      typeof commitData.html_url === 'string' && commitData.html_url.startsWith('https://github.com/')
        ? commitData.html_url
        : fallbackHtmlUrl;
    const safeReleaseUrl =
      typeof releaseUrl === 'string' && releaseUrl.startsWith('https://github.com/')
        ? releaseUrl
        : null;

    return {
      ok: true as const,
      repo: `${owner}/${repo}`,
      branch,
      sha,
      shortSha: sha.slice(0, 7),
      message: fullMessage.split('\n')[0] || 'Latest commit',
      date: commitData.commit?.committer?.date || commitData.commit?.author?.date || null,
      author: commitData.commit?.author?.name || null,
      htmlUrl: safeCommitHtmlUrl,
      releaseTag,
      releaseUrl: safeReleaseUrl,
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Unable to reach GitHub.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, transcoder: 'ffmpeg-h264', version: readAppPackageVersion() });
  });

  // Check local version, local git status, and optional GitHub repository latest commit
  app.get('/api/app-update/status', async (req, res) => {
    const cwd = process.cwd();
    const version = readAppPackageVersion();
    const localMachine = isLoopbackLocalRequest(req);
    const localGit = await readLocalGitInfo(cwd);
    const requestedRepo = parseGitHubRepoSlug(req.query.repo);
    const targetRepo =
      requestedRepo ??
      (localGit.detectedGithubRepo ? parseGitHubRepoSlug(localGit.detectedGithubRepo) : null);
    const branch = parseSafeGitBranch(
      typeof req.query.branch === 'string' && req.query.branch.trim()
        ? req.query.branch
        : localGit.branch || 'main'
    );

    let github: Awaited<ReturnType<typeof fetchGitHubLatestInfo>> | null = null;
    if (targetRepo) {
      github = await fetchGitHubLatestInfo(targetRepo.owner, targetRepo.repo, branch);
    }

    const updateAvailable = Boolean(
      github &&
        github.ok &&
        github.sha &&
        localGit.commitSha &&
        github.sha !== localGit.commitSha
    );

    res.json({
      version,
      environment: localMachine ? 'local-computer' : 'cloud-hosted',
      canLocalGitPull: localMachine && localGit.hasGit,
      localGit: {
        hasGit: localGit.hasGit,
        branch: localGit.branch,
        commitSha: localGit.commitSha,
        shortSha: localGit.shortSha,
        commitDate: localGit.commitDate,
        commitMessage: localGit.commitMessage,
        detectedGithubRepo: localGit.detectedGithubRepo,
        dirty: localGit.dirty,
      },
      github,
      updateAvailable,
      checkedAt: new Date().toISOString(),
    });
  });

  // Pull latest update from GitHub strictly when running locally on the user's computer
  app.post('/api/app-update/apply', express.json({ limit: '64kb' }), async (req, res) => {
    if (!isLoopbackLocalRequest(req)) {
      res.status(403).json({
        ok: false,
        error:
          'Direct git pull updates are only enabled when VeloStudio Pro is running locally on your computer (http://localhost:3000). On hosted builds, refresh via Studio / PWA update.',
      });
      return;
    }

    const cwd = process.cwd();
    const localGit = await readLocalGitInfo(cwd);
    if (!localGit.hasGit) {
      res.status(400).json({
        ok: false,
        error:
          'This local folder is not connected to a Git repository yet. Clone your GitHub repo locally (or run Install-Local-From-GitHub.bat from the Desktop Kit) to enable 1-click GitHub updates.',
      });
      return;
    }

    const branch = parseSafeGitBranch(req.body?.branch || localGit.branch || 'main');
    const steps: string[] = [];

    try {
      if (localGit.dirty) {
        const stashLabel = `velostudio-auto-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
        const stashRes = await runSafeProcess(
          'git',
          [
            '-c',
            'user.name=VeloStudio Updater',
            '-c',
            'user.email=updater@velostudio.local',
            'stash',
            'push',
            '-u',
            '-m',
            stashLabel,
          ],
          cwd,
          20000
        );
        if (stashRes.code !== 0) {
          res.status(409).json({
            ok: false,
            error:
              stashRes.stderr ||
              'Local uncommitted changes could not be auto-stashed. Run `git stash -u` in your app folder and try again.',
            steps,
          });
          return;
        }
        steps.push('Safely stashed local uncommitted changes (e.g. package-lock.json)');
      }

      const fetchRes = await runSafeProcess('git', ['fetch', 'origin', branch], cwd, 45000);
      if (fetchRes.code !== 0) {
        res.status(500).json({
          ok: false,
          error: fetchRes.stderr || 'git fetch failed. Check your internet connection and GitHub credentials.',
          steps,
        });
        return;
      }
      steps.push(`Fetched latest commits from origin/${branch}`);

      const beforeSha = localGit.commitSha;
      const pullRes = await runSafeProcess('git', ['pull', '--ff-only', 'origin', branch], cwd, 60000);
      if (pullRes.code !== 0) {
        res.status(409).json({
          ok: false,
          error:
            pullRes.stderr ||
            'Could not fast-forward pull from GitHub. Your local branch may have diverged from origin.',
          steps,
        });
        return;
      }

      const afterGit = await readLocalGitInfo(cwd);
      const updated = Boolean(afterGit.commitSha && afterGit.commitSha !== beforeSha);
      steps.push(
        updated
          ? `Updated from ${beforeSha?.slice(0, 7) ?? 'prev'} to ${afterGit.shortSha}`
          : 'Already up to date with GitHub'
      );

      let serverChanged = false;
      if (updated && beforeSha && afterGit.commitSha) {
        const diffRes = await runSafeProcess(
          'git',
          ['diff', '--name-only', beforeSha, afterGit.commitSha],
          cwd,
          10000
        );
        const changedFiles = diffRes.stdout.split('\n').map((s) => s.trim());
        serverChanged = changedFiles.includes('server.ts');
        const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

        if (changedFiles.includes('package.json') || changedFiles.includes('package-lock.json')) {
          const installRes = await runSafeProcess(
            npmCmd,
            ['install', '--no-audit', '--no-fund', '--legacy-peer-deps'],
            cwd,
            180000
          );
          if (installRes.code !== 0) {
            res.status(500).json({
              ok: false,
              error: installRes.stderr || 'Updated code from GitHub, but npm install failed.',
              steps,
            });
            return;
          }
          steps.push('Installed updated dependencies');
        }

        if (process.env.NODE_ENV === 'production') {
          const buildRes = await runSafeProcess(npmCmd, ['run', 'build'], cwd, 180000);
          if (buildRes.code !== 0) {
            res.status(500).json({
              ok: false,
              error: buildRes.stderr || 'Pulled latest code, but production build failed.',
              steps,
            });
            return;
          }
          steps.push('Rebuilt production bundle');
        }
      }

      if (serverChanged) {
        steps.push('Backend server updated — close & relaunch VeloStudio Pro to activate new GPU/render engine');
      }

      res.json({
        ok: true,
        updated,
        version: readAppPackageVersion(),
        previousSha: beforeSha,
        currentSha: afterGit.commitSha,
        shortSha: afterGit.shortSha,
        commitMessage: afterGit.commitMessage,
        steps,
        requiresRestart: updated && (serverChanged || process.env.NODE_ENV === 'production'),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unexpected error while updating from GitHub.',
        steps,
      });
    }
  });

  // Chunked upload session & async background transcode tracker for large 4K MOV/HEVC files
  const chunkUploads = new Map<string, { inputPath: string; outputPath: string; createdAt: number }>();
  type TranscodeJobState = {
    jobId: string;
    status: 'queued' | 'converting' | 'done' | 'error';
    progressPct: number;
    message: string;
    url?: string;
    durationSec?: number;
    creationEpochMs?: number;
    creationSource?: 'quicktime-iso' | 'mvhd';
    gpsLat?: number;
    gpsLon?: number;
    error?: string;
    updatedAt: number;
  };
  const transcodeJobs = new Map<string, TranscodeJobState>();

  function pruneOldTranscodeJobs() {
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [id, job] of transcodeJobs.entries()) {
      if (job.updatedAt < cutoff) transcodeJobs.delete(id);
    }
  }

  app.post('/api/transcode-upload/init', express.json({ limit: '1mb' }), (req, res) => {
    pruneOldCacheFiles();
    pruneOldTranscodeJobs();
    const rawName = typeof req.body?.filename === 'string' ? req.body.filename : 'ride_video.mp4';
    const safeExt = path.extname(rawName).replace(/[^a-zA-Z0-9.]/g, '') || '.mp4';
    const jobId = crypto.randomBytes(10).toString('hex');
    const inputPath = path.join(CACHE_DIR, `in_${jobId}${safeExt}`);
    const outputPath = path.join(CACHE_DIR, `out_${jobId}.mp4`);
    try {
      fs.writeFileSync(inputPath, Buffer.alloc(0));
      chunkUploads.set(jobId, { inputPath, outputPath, createdAt: Date.now() });
      res.json({ jobId });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not initialize upload buffer.',
      });
    }
  });

  app.post('/api/transcode-upload/chunk/:jobId', (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{20}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid upload job ID.' });
      return;
    }
    const session = chunkUploads.get(jobId);
    if (!session || !fs.existsSync(session.inputPath)) {
      res.status(404).json({ error: 'Upload session expired or not found.' });
      return;
    }
    const ws = fs.createWriteStream(session.inputPath, { flags: 'a' });
    let aborted = false;
    req.on('aborted', () => {
      aborted = true;
      ws.destroy();
    });
    req.pipe(ws);
    ws.on('error', (err) => {
      if (!res.headersSent) {
        res.status(500).json({ error: `Chunk write error: ${err.message}` });
      }
    });
    ws.on('finish', () => {
      if (aborted || res.headersSent) return;
      try {
        const stat = fs.statSync(session.inputPath);
        res.json({ ok: true, receivedBytes: stat.size });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Could not verify chunk size.',
        });
      }
    });
  });

  // Non-blocking finish endpoint: starts FFmpeg in background and returns immediately (prevents 60s HTTP timeout / Failed to fetch)
  app.post('/api/transcode-upload/finish/:jobId', express.json({ limit: '1mb' }), (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{20}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid upload job ID.' });
      return;
    }
    // If finish is retried after network blip, return existing job state cleanly
    const existing = transcodeJobs.get(jobId);
    if (existing) {
      res.status(202).json(existing);
      return;
    }
    const session = chunkUploads.get(jobId);
    chunkUploads.delete(jobId);
    if (!session || !fs.existsSync(session.inputPath)) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }
    let stat: fs.Stats;
    try {
      stat = fs.statSync(session.inputPath);
    } catch {
      res.status(404).json({ error: 'Uploaded video file could not be read.' });
      return;
    }
    if (stat.size < 1024) {
      fs.unlink(session.inputPath, () => {});
      res.status(400).json({ error: 'Uploaded video file is empty or too small.' });
      return;
    }

    const job: TranscodeJobState = {
      jobId,
      status: 'queued',
      progressPct: 0,
      message: 'Queued for H.264 conversion…',
      updatedAt: Date.now(),
    };
    transcodeJobs.set(jobId, job);

    // Run FFmpeg asynchronously so HTTP requests never hang or time out
    void (async () => {
      try {
        job.status = 'converting';
        job.message = 'Converting MOV/HEVC → H.264 MP4…';
        job.updatedAt = Date.now();

        const transcodeOut = await runFfmpegTranscode(
          session.inputPath,
          session.outputPath,
          (pct) => {
            job.status = 'converting';
            job.progressPct = pct;
            job.message = `Converting MOV/HEVC → H.264 MP4 (${pct}%)…`;
            job.updatedAt = Date.now();
          }
        );

        fs.unlink(session.inputPath, () => {});
        job.status = 'done';
        job.progressPct = 100;
        job.message = 'Conversion complete';
        job.url = `/api/preview-media/${jobId}.mp4`;
        job.durationSec = transcodeOut.durationSec;
        job.creationEpochMs = transcodeOut.creationEpochMs;
        job.creationSource = transcodeOut.creationSource;
        job.gpsLat = transcodeOut.gpsLat;
        job.gpsLon = transcodeOut.gpsLon;
        job.updatedAt = Date.now();
      } catch (err) {
        fs.unlink(session.inputPath, () => {});
        fs.unlink(session.outputPath, () => {});
        job.status = 'error';
        job.error = err instanceof Error ? err.message : 'Failed to transcode video format.';
        job.message = job.error;
        job.updatedAt = Date.now();
      }
    })();

    res.status(202).json(job);
  });

  app.get('/api/transcode-upload/status/:jobId', (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{20}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid upload job ID.' });
      return;
    }
    const job = transcodeJobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Conversion job expired or server restarted.' });
      return;
    }
    res.json(job);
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
    // Touch mtime opportunistically (at most once per hour) so active project clips stay fresh in cache
    if (Date.now() - stat.mtimeMs > 60 * 60 * 1000) {
      try {
        const nowDate = new Date();
        fs.utimesSync(filePath, nowDate, nowDate);
      } catch {
        // ignore utimes errors on read-only filesystems
      }
    }
    const range = req.headers.range;

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    const pipeSafely = (stream: fs.ReadStream) => {
      stream.on('error', () => {
        if (!res.headersSent) res.status(500);
        res.end();
      });
      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.pipe(res);
    };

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
        pipeSafely(fs.createReadStream(filePath, { start, end }));
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    pipeSafely(fs.createReadStream(filePath));
  });

  // =================== HARDWARE GPU & FRAME-ACCURATE CFR MP4 RENDER API ===================
  // Warm up GPU encoder detection asynchronously on server boot
  void detectHardwareEncoders();

  function pruneOldExportFiles() {
    try {
      const cutoff = Date.now() - 2 * 60 * 60 * 1000;
      for (const file of fs.readdirSync(EXPORT_DIR)) {
        const fp = path.join(EXPORT_DIR, file);
        const st = fs.statSync(fp);
        if (st.mtimeMs < cutoff) {
          fs.unlinkSync(fp);
        }
      }
    } catch {
      // ignore cleanup errors
    }
  }

  function resolveConfinedExportPath(fileName: string): string {
    const safeBase = path.basename(fileName);
    const resolved = path.resolve(EXPORT_DIR, safeBase);
    const rootWithSep = path.resolve(EXPORT_DIR) + path.sep;
    if (!resolved.startsWith(rootWithSep)) {
      throw new Error('Invalid export path.');
    }
    return resolved;
  }

  function sanitizeDownloadMp4Name(raw: unknown): string {
    const base = typeof raw === 'string' ? raw.trim() : 'VeloStudio_Export.mp4';
    const cleaned = base
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 120);
    if (!cleaned) return 'VeloStudio_Export.mp4';
    return cleaned.toLowerCase().endsWith('.mp4') ? cleaned : `${cleaned}.mp4`;
  }

  interface RenderExportSession {
    jobId: string;
    proc: ReturnType<typeof spawn>;
    videoOnlyPath: string;
    audioPath: string | null;
    finalPath: string;
    fileName: string;
    ffmpegBin: string;
    encoderUsed: HardwareEncoderId;
    encoderLabel: string;
    fps: number;
    frameCount: number;
    stderrTail: string;
    exitPromise: Promise<number | null>;
    finished: boolean;
    cancelled: boolean;
    createdAt: number;
    lastActivityAt: number;
  }

  const renderExportSessions = new Map<string, RenderExportSession>();
  const completedExportFiles = new Map<string, { path: string; fileName: string; createdAt: number }>();

  function pruneStaleRenderSessions() {
    const staleCutoff = Date.now() - 3 * 60 * 1000;
    for (const [id, sess] of renderExportSessions.entries()) {
      if (sess.lastActivityAt < staleCutoff || sess.proc.exitCode !== null) {
        sess.cancelled = true;
        try {
          sess.proc.stdin?.destroy();
          sess.proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        renderExportSessions.delete(id);
        fs.unlink(sess.videoOnlyPath, () => {});
        if (sess.audioPath) fs.unlink(sess.audioPath, () => {});
        fs.unlink(sess.finalPath, () => {});
      }
    }
  }

  app.get('/api/gpu-encoders', async (req, res) => {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const report = await detectHardwareEncoders(refresh);
    const isLocalComputer = isLoopbackLocalRequest(req);
    res.json({
      ...report,
      environment: isLocalComputer ? 'local-computer' : 'cloud-hosted',
    });
  });

  // Loopback-only 1-click local Windows FFmpeg installer (winget Gyan.FFmpeg) — no user input passed to process
  let installingLocalFfmpeg = false;
  app.post('/api/install-local-ffmpeg', async (req, res) => {
    if (!isLoopbackLocalRequest(req)) {
      res.status(403).json({
        ok: false,
        error: 'Local FFmpeg installation is only allowed when running on your local computer (localhost).',
      });
      return;
    }
    if (process.platform !== 'win32') {
      res.status(400).json({
        ok: false,
        error: 'Automatic winget FFmpeg install is only supported on Windows. Install ffmpeg via Homebrew (macOS) or apt (Linux).',
      });
      return;
    }
    if (installingLocalFfmpeg) {
      res.status(409).json({ ok: false, error: 'FFmpeg installation is already in progress…' });
      return;
    }

    installingLocalFfmpeg = true;
    try {
      const wingetCheck = await runQuickProbe('winget', ['--version'], 4000);
      if (!wingetCheck.ok) {
        res.status(400).json({
          ok: false,
          error: 'Windows Package Manager (winget) was not found. Download FFmpeg from https://www.gyan.dev/ffmpeg/builds/ and extract to C:\\ffmpeg\\bin.',
        });
        return;
      }

      const installRes = await runQuickProbe(
        'winget',
        [
          'install',
          '-e',
          '--id',
          'Gyan.FFmpeg',
          '--accept-source-agreements',
          '--accept-package-agreements',
        ],
        180000
      );

      // Re-scan WinGet Packages & Links immediately so new FFmpeg activates without restarting server
      const freshReport = await detectHardwareEncoders(true);
      res.json({
        ok: installRes.ok || freshReport.hasSystemFfmpeg,
        message: freshReport.nvencReady
          ? `FFmpeg installed and NVIDIA NVENC (${freshReport.gpuName || 'GPU'}) is now active!`
          : freshReport.hardwareReady
          ? `FFmpeg installed! Activated ${freshReport.activeEncoderLabel}.`
          : freshReport.hasSystemFfmpeg
          ? `System FFmpeg (${freshReport.ffmpegVersion || 'ready'}) detected. ${freshReport.nvencDiagnostic || ''}`
          : installRes.stderr || 'winget finished — click Re-scan GPU or restart VeloStudio Pro.',
        report: {
          ...freshReport,
          environment: 'local-computer',
        },
      });
    } finally {
      installingLocalFfmpeg = false;
    }
  });

  app.post('/api/render-export/start', express.json({ limit: '1mb' }), async (req, res) => {
    pruneOldExportFiles();
    pruneStaleRenderSessions();

    // Limit concurrent active renders to protect RAM/GPU
    if (renderExportSessions.size >= 2) {
      res.status(429).json({
        error: 'Another export render is already running. Please wait or cancel it first.',
      });
      return;
    }

    const rawW = Number(req.body?.width) || 1920;
    const rawH = Number(req.body?.height) || 1080;
    const width = Math.max(320, Math.min(3840, Math.round(rawW / 2) * 2));
    const height = Math.max(320, Math.min(3840, Math.round(rawH / 2) * 2));
    const rawFps = Number(req.body?.fps) || 30;
    const fps = rawFps === 60 ? 60 : rawFps === 24 ? 24 : 30;
    const rawBitrate = Number(req.body?.bitrateMbps);
    const bitrateMbps = Number.isFinite(rawBitrate)
      ? Math.max(4, Math.min(60, Math.round(rawBitrate)))
      : width >= 2160 || height >= 2160
      ? 35
      : fps === 60
      ? 20
      : 14;
    const requestedEncoder = String(req.body?.encoder || 'auto');
    const fileName = sanitizeDownloadMp4Name(req.body?.fileName);

    const report = await detectHardwareEncoders();
    let chosen: EncoderCapability | undefined;

    if (requestedEncoder === 'cpu' || requestedEncoder === 'libx264') {
      chosen = report.availableEncoders.find((e) => e.id === 'libx264');
    } else if (requestedEncoder === 'nvenc' || requestedEncoder === 'h264_nvenc') {
      chosen =
        report.availableEncoders.find((e) => e.id === 'h264_nvenc') ||
        report.availableEncoders[0];
    } else {
      chosen = report.availableEncoders[0];
    }

    if (!chosen) {
      chosen = {
        id: 'libx264',
        label: 'CPU H.264 (libx264 CFR)',
        vendor: 'cpu',
        hardware: false,
        ffmpegBin: STATIC_FFMPEG_BIN,
      };
    }

    const jobId = crypto.randomBytes(12).toString('hex');
    const videoOnlyPath = resolveConfinedExportPath(`render_${jobId}_video.mp4`);
    const finalPath = resolveConfinedExportPath(`render_${jobId}_final.mp4`);

    const buildFfmpegArgs = (cap: EncoderCapability): string[] => {
      let codecArgs: string[];
      let targetPixFmt = 'yuv420p';
      if (cap.id === 'h264_nvenc') {
        codecArgs = [
          '-c:v',
          'h264_nvenc',
          '-preset',
          'medium',
          '-rc',
          'vbr',
          '-cq',
          '19',
          '-bf',
          '0',
          '-b:v',
          `${bitrateMbps}M`,
          '-maxrate',
          `${Math.round(bitrateMbps * 1.5)}M`,
          '-bufsize',
          `${bitrateMbps * 2}M`,
          '-profile:v',
          'high',
        ];
      } else if (cap.id === 'h264_amf') {
        targetPixFmt = 'nv12';
        codecArgs = [
          '-c:v',
          'h264_amf',
          '-quality',
          'balanced',
          '-b:v',
          `${bitrateMbps}M`,
          '-maxrate',
          `${Math.round(bitrateMbps * 1.5)}M`,
        ];
      } else if (cap.id === 'h264_qsv') {
        targetPixFmt = 'nv12';
        codecArgs = [
          '-c:v',
          'h264_qsv',
          '-preset',
          'medium',
          '-b:v',
          `${bitrateMbps}M`,
        ];
      } else if (cap.id === 'h264_mf') {
        targetPixFmt = 'nv12';
        codecArgs = [
          '-c:v',
          'h264_mf',
          '-hw_encoding',
          'true',
          '-rate_control',
          'cbr',
          '-b:v',
          `${bitrateMbps}M`,
        ];
      } else if (cap.id === 'h264_videotoolbox') {
        codecArgs = [
          '-c:v',
          'h264_videotoolbox',
          '-b:v',
          `${bitrateMbps}M`,
        ];
      } else {
        codecArgs = [
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '18',
          '-profile:v',
          'high',
          '-maxrate',
          `${Math.round(bitrateMbps * 1.5)}M`,
          '-bufsize',
          `${bitrateMbps * 2}M`,
        ];
      }

      // Omit legacy -vsync (removed in FFmpeg 8.0); -framerate + -r guarantees exact CFR across FFmpeg 4.x–8.x
      return [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        String(fps),
        '-i',
        'pipe:0',
        '-vf',
        `scale=${width}:${height}:flags=fast_bilinear,format=${targetPixFmt}`,
        ...codecArgs,
        '-pix_fmt',
        targetPixFmt,
        '-r',
        String(fps),
        '-g',
        String(fps * 2),
        '-movflags',
        '+faststart',
        videoOnlyPath,
      ];
    };

    const spawnRenderEncoder = (cap: EncoderCapability) => {
      const proc = spawn(cap.ffmpegBin, buildFfmpegArgs(cap), {
        stdio: ['pipe', 'ignore', 'pipe'],
        windowsHide: true,
      });
      // Prevent unhandled EPIPE error crashes if FFmpeg closes stdin early
      proc.stdin?.on('error', () => {});
      let spawnErr = '';
      const exitPromise = new Promise<number | null>((resolve) => {
        proc.on('error', (e) => {
          spawnErr = e.message;
          resolve(-1);
        });
        proc.on('close', (code) => resolve(code));
      });
      let stderrTail = '';
      proc.stderr?.on('data', (d) => {
        stderrTail = (stderrTail + d.toString()).slice(-4000);
      });
      return { proc, exitPromise, getStderr: () => (stderrTail || spawnErr).trim() };
    };

    let activeCap = chosen;
    let launched = spawnRenderEncoder(activeCap);

    // Brief 120ms health check: if hardware encoder immediately rejects flags on startup, seamlessly fall back to libx264
    await new Promise((r) => setTimeout(r, 120));
    if (launched.proc.exitCode !== null && activeCap.id !== 'libx264') {
      const cpuFallback: EncoderCapability = report.availableEncoders.find(
        (e) => e.id === 'libx264'
      ) || {
        id: 'libx264',
        label: 'CPU H.264 (libx264 CFR)',
        vendor: 'cpu',
        hardware: false,
        ffmpegBin: STATIC_FFMPEG_BIN,
      };
      activeCap = cpuFallback;
      launched = spawnRenderEncoder(activeCap);
      await new Promise((r) => setTimeout(r, 120));
    }

    if (launched.proc.exitCode !== null) {
      res.status(500).json({
        error: `FFmpeg failed to start (${activeCap.label}): ${launched.getStderr() || `exit code ${launched.proc.exitCode}`}`,
      });
      return;
    }

    const nowTs = Date.now();
    const session: RenderExportSession = {
      jobId,
      proc: launched.proc,
      videoOnlyPath,
      audioPath: null,
      finalPath,
      fileName,
      ffmpegBin: activeCap.ffmpegBin,
      encoderUsed: activeCap.id,
      encoderLabel: activeCap.label,
      fps,
      frameCount: 0,
      stderrTail: launched.getStderr(),
      exitPromise: launched.exitPromise,
      finished: false,
      cancelled: false,
      createdAt: nowTs,
      lastActivityAt: nowTs,
    };

    launched.proc.stderr?.on('data', (d) => {
      session.stderrTail = (session.stderrTail + d.toString()).slice(-4000);
    });

    renderExportSessions.set(jobId, session);

    res.json({
      ok: true,
      jobId,
      encoderUsed: activeCap.id,
      encoderLabel: activeCap.label,
      hardware: activeCap.hardware,
      gpuName: report.gpuName,
      width,
      height,
      fps,
    });
  });

  app.post(
    '/api/render-export/:jobId/frames',
    express.raw({ type: 'application/octet-stream', limit: '45mb' }),
    async (req, res) => {
      const jobId = String(req.params.jobId || '');
      if (!/^[a-f0-9]{24}$/.test(jobId)) {
        res.status(400).json({ error: 'Invalid render job ID.' });
        return;
      }
      const session = renderExportSessions.get(jobId);
      if (!session || session.cancelled || session.finished) {
        res.status(404).json({ error: 'Render session not found or already closed.' });
        return;
      }
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length < 4) {
        res.status(400).json({ error: 'Missing binary frame batch payload.' });
        return;
      }
      if (!session.proc.stdin || session.proc.stdin.destroyed || session.proc.exitCode !== null) {
        res.status(500).json({
          error: `FFmpeg encoder stopped unexpectedly: ${session.stderrTail.slice(-300)}`,
        });
        return;
      }

      try {
        // Parse packed frame batch: [uint32BE byteLen][jpeg bytes]...
        let offset = 0;
        let writtenInBatch = 0;
        while (offset + 4 <= body.length) {
          const frameLen = body.readUInt32BE(offset);
          offset += 4;
          if (frameLen === 0 || offset + frameLen > body.length) {
            break;
          }
          const frameSlice = body.subarray(offset, offset + frameLen);
          offset += frameLen;

          const canContinue = session.proc.stdin.write(frameSlice);
          writtenInBatch += 1;
          session.frameCount += 1;
          if (!canContinue) {
            await new Promise<void>((resolve, reject) => {
              const stdin = session.proc.stdin!;
              const onDrain = () => {
                cleanup();
                resolve();
              };
              const onError = (err: Error) => {
                cleanup();
                reject(err);
              };
              const onClose = () => {
                cleanup();
                reject(new Error('FFmpeg stdin closed early.'));
              };
              const cleanup = () => {
                stdin.off('drain', onDrain);
                stdin.off('error', onError);
                stdin.off('close', onClose);
              };
              stdin.once('drain', onDrain);
              stdin.once('error', onError);
              stdin.once('close', onClose);
            });
          }
        }

        session.lastActivityAt = Date.now();
        res.json({ ok: true, batchFrames: writtenInBatch, totalFrames: session.frameCount });
      } catch (err) {
        const ffmpegDetail = session.stderrTail.trim().slice(-300);
        const msg = err instanceof Error ? err.message : 'Frame encode write failed.';
        res.status(500).json({
          error: ffmpegDetail ? `${msg} — FFmpeg: ${ffmpegDetail}` : msg,
        });
      }
    }
  );

  app.post('/api/render-export/:jobId/audio', (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{24}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    const session = renderExportSessions.get(jobId);
    if (!session || session.cancelled) {
      res.status(404).json({ error: 'Render session not found.' });
      return;
    }

    const audioPath = resolveConfinedExportPath(`render_${jobId}_audio.wav`);
    const ws = fs.createWriteStream(audioPath);
    let receivedBytes = 0;
    const maxBytes = 250 * 1024 * 1024;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      receivedBytes += chunk.length;
      if (receivedBytes > maxBytes) {
        aborted = true;
        ws.destroy();
        fs.unlink(audioPath, () => {});
        if (!res.headersSent) {
          res.status(413).json({ error: 'Audio mix exceeds 250 MB limit.' });
        }
      }
    });
    req.on('aborted', () => {
      aborted = true;
      ws.destroy();
      fs.unlink(audioPath, () => {});
    });
    req.pipe(ws);
    ws.on('error', (err) => {
      fs.unlink(audioPath, () => {});
      if (!res.headersSent) {
        res.status(500).json({ error: `Audio upload failed: ${err.message}` });
      }
    });
    ws.on('finish', () => {
      if (aborted || res.headersSent) return;
      session.audioPath = audioPath;
      res.json({ ok: true, bytes: receivedBytes });
    });
  });

  app.post('/api/render-export/:jobId/finish', async (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{24}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    const session = renderExportSessions.get(jobId);
    if (!session) {
      res.status(404).json({ error: 'Render session not found.' });
      return;
    }
    session.finished = true;

    try {
      if (session.proc.stdin && !session.proc.stdin.destroyed) {
        session.proc.stdin.end();
      }
      const code = await session.exitPromise;
      if (code !== 0 || !fs.existsSync(session.videoOnlyPath)) {
        throw new Error(
          `FFmpeg render failed (code ${code}): ${session.stderrTail.slice(-350)}`
        );
      }

      let deliverablePath = session.videoOnlyPath;

      if (session.audioPath && fs.existsSync(session.audioPath)) {
        const muxArgs = [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          session.videoOnlyPath,
          '-i',
          session.audioPath,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-ac',
          '2',
          '-shortest',
          '-movflags',
          '+faststart',
          session.finalPath,
        ];
        const muxExit = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
          const mp = spawn(session.ffmpegBin, muxArgs, {
            stdio: ['ignore', 'ignore', 'pipe'],
            windowsHide: true,
          });
          let errText = '';
          mp.stderr?.on('data', (d) => {
            errText = (errText + d.toString()).slice(-2000);
          });
          mp.on('error', () => resolve({ code: -1, stderr: 'mux-spawn-error' }));
          mp.on('close', (c) => resolve({ code: c, stderr: errText }));
        });

        fs.unlink(session.audioPath, () => {});
        if (muxExit.code === 0 && fs.existsSync(session.finalPath)) {
          fs.unlink(session.videoOnlyPath, () => {});
          deliverablePath = session.finalPath;
        }
      }

      const stat = fs.statSync(deliverablePath);
      completedExportFiles.set(jobId, {
        path: deliverablePath,
        fileName: session.fileName,
        createdAt: Date.now(),
      });
      renderExportSessions.delete(jobId);

      res.json({
        ok: true,
        jobId,
        downloadUrl: `/api/render-export/${jobId}/download`,
        fileName: session.fileName,
        encoderUsed: session.encoderUsed,
        encoderLabel: session.encoderLabel,
        frameCount: session.frameCount,
        sizeBytes: stat.size,
      });
    } catch (err) {
      renderExportSessions.delete(jobId);
      fs.unlink(session.videoOnlyPath, () => {});
      if (session.audioPath) fs.unlink(session.audioPath, () => {});
      fs.unlink(session.finalPath, () => {});
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to finalize rendered MP4.',
      });
    }
  });

  app.post('/api/render-export/:jobId/cancel', (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{24}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    const session = renderExportSessions.get(jobId);
    if (session) {
      session.cancelled = true;
      try {
        session.proc.stdin?.destroy();
        session.proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      renderExportSessions.delete(jobId);
      fs.unlink(session.videoOnlyPath, () => {});
      if (session.audioPath) fs.unlink(session.audioPath, () => {});
      fs.unlink(session.finalPath, () => {});
    }
    res.json({ ok: true });
  });

  app.get('/api/render-export/:jobId/download', (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9]{24}$/.test(jobId)) {
      res.status(400).end();
      return;
    }
    const entry = completedExportFiles.get(jobId);
    if (!entry || !fs.existsSync(entry.path)) {
      res.status(404).json({ error: 'Rendered MP4 file expired or not found.' });
      return;
    }
    const safeResolved = resolveConfinedExportPath(path.basename(entry.path));
    if (safeResolved !== path.resolve(entry.path)) {
      res.status(403).end();
      return;
    }
    const stat = fs.statSync(safeResolved);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadMp4Name(entry.fileName)}"`);
    fs.createReadStream(safeResolved).pipe(res);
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

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeloStudio Pro server running on http://localhost:${PORT}`);
  });
  server.requestTimeout = 0;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 120000;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
