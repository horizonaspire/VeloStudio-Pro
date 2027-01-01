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
fs.mkdirSync(CACHE_DIR, { recursive: true });

function resolveFfmpegBin(): string {
  if (typeof ffmpegStatic === 'string' && ffmpegStatic.length > 0 && fs.existsSync(ffmpegStatic)) {
    return ffmpegStatic;
  }
  return 'ffmpeg';
}

const FFMPEG_BIN = resolveFfmpegBin();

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
    return await new Promise<{ durationSec: number } & FfmpegContainerMetadata>((resolve, reject) => {
      // Universal browser-playable H.264 8-bit yuv420p + AAC + faststart MP4
      // Orientation-aware 1080p cap: Landscape 4K -> 1920x1080, Portrait 4K (iPhone 9:16) -> 1080x1920
      // Strips Apple QuickTime tmcd/mebx metadata tracks (-sn -dn) and normalizes 10-bit HDR MOV/HEVC
      const scaleFilter =
        "scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))':flags=lanczos,format=yuv420p";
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

      const proc = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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

      if (updated && beforeSha && afterGit.commitSha) {
        const diffRes = await runSafeProcess(
          'git',
          ['diff', '--name-only', beforeSha, afterGit.commitSha],
          cwd,
          10000
        );
        const changedFiles = diffRes.stdout.split('\n').map((s) => s.trim());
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

      res.json({
        ok: true,
        updated,
        version: readAppPackageVersion(),
        previousSha: beforeSha,
        currentSha: afterGit.commitSha,
        shortSha: afterGit.shortSha,
        commitMessage: afterGit.commitMessage,
        steps,
        requiresRestart: updated && process.env.NODE_ENV === 'production',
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
