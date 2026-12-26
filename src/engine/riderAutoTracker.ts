import type { RiderTracker, RideTelemetry, TrackerKeyframe, VideoClip } from '../types/studio';
import { computeTimelinePlacements } from './telemetryParser';

export interface AutoTrackOptions {
  tracker: RiderTracker;
  clips: VideoClip[];
  videoElements: Map<string, HTMLVideoElement>;
  ride: RideTelemetry;
  syncOffsetMs: number;
  onProgress?: (progress01: number, label: string) => void;
  signal?: AbortSignal;
}

export interface AutoTrackResult {
  keyframes: TrackerKeyframe[];
  anchorKeyframe: TrackerKeyframe;
  usedOpticalVideo: boolean;
}

const ANALYSIS_W = 320;
const ANALYSIS_H = 180;
const PATCH_HALF_W = 14;
const PATCH_HALF_H = 18;
const SEARCH_RAD_X = 24;
const SEARCH_RAD_Y = 16;

function waitForVideoSeek(vid: HTMLVideoElement, targetSec: number): Promise<boolean> {
  return new Promise((resolve) => {
    const clamped =
      Number.isFinite(vid.duration) && vid.duration > 0
        ? Math.max(0, Math.min(vid.duration - 0.03, targetSec))
        : Math.max(0, targetSec);

    if (Math.abs(vid.currentTime - clamped) < 0.015 && vid.readyState >= 2) {
      resolve(true);
      return;
    }

    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      vid.removeEventListener('seeked', onSeeked);
      vid.removeEventListener('error', onError);
      window.clearTimeout(timer);
      resolve(ok);
    };
    const onSeeked = () => done(true);
    const onError = () => done(false);
    const timer = window.setTimeout(() => done(vid.readyState >= 2), 650);

    vid.addEventListener('seeked', onSeeked, { once: true });
    vid.addEventListener('error', onError, { once: true });
    try {
      vid.currentTime = clamped;
    } catch {
      done(false);
    }
  });
}

function extractPatch(
  pixels: Uint8ClampedArray,
  cx: number,
  cy: number,
  w: number,
  h: number
): Float32Array {
  const pw = PATCH_HALF_W * 2 + 1;
  const ph = PATCH_HALF_H * 2 + 1;
  // Store R, G, B, and horizontal luminance edge gradient for robust jersey/helmet lock
  const out = new Float32Array(pw * ph * 4);
  let k = 0;
  for (let dy = -PATCH_HALF_H; dy <= PATCH_HALF_H; dy++) {
    const py = Math.max(0, Math.min(h - 1, cy + dy));
    for (let dx = -PATCH_HALF_W; dx <= PATCH_HALF_W; dx++) {
      const px = Math.max(0, Math.min(w - 1, cx + dx));
      const pxR = Math.min(w - 1, px + 1);
      const idx = (py * w + px) * 4;
      const idxR = (py * w + pxR) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const lumaR =
        0.299 * pixels[idxR] + 0.587 * pixels[idxR + 1] + 0.114 * pixels[idxR + 2];
      out[k++] = r;
      out[k++] = g;
      out[k++] = b;
      out[k++] = (lumaR - luma) * 1.4;
    }
  }
  return out;
}

function matchPatchInFrame(
  pixels: Uint8ClampedArray,
  template: Float32Array,
  predX: number,
  predY: number,
  w: number,
  h: number
): { x: number; y: number; confidence: number } {
  const pw = PATCH_HALF_W * 2 + 1;
  const ph = PATCH_HALF_H * 2 + 1;

  // Coarse 2px stride search followed by 1px local refinement
  let bestX = predX;
  let bestY = predY;
  let bestCost = Number.POSITIVE_INFINITY;

  const evalCandidate = (candX: number, candY: number, stride: number): number => {
    let cost = 0;
    let count = 0;
    for (let dy = -PATCH_HALF_H; dy <= PATCH_HALF_H; dy += stride) {
      const py = candY + dy;
      if (py < 0 || py >= h) continue;
      const ty = dy + PATCH_HALF_H;
      for (let dx = -PATCH_HALF_W; dx <= PATCH_HALF_W; dx += stride) {
        const px = candX + dx;
        if (px < 0 || px >= w) continue;
        const tx = dx + PATCH_HALF_W;
        const tIdx = (ty * pw + tx) * 4;
        const pIdx = (py * w + px) * 4;
        const pIdxR = (py * w + Math.min(w - 1, px + 1)) * 4;

        // Emphasize center pixels (cyclist torso/helmet) over background corners
        const normD2 = (dx * dx) / (PATCH_HALF_W * PATCH_HALF_W) + (dy * dy) / (PATCH_HALF_H * PATCH_HALF_H);
        const weight = normD2 < 0.55 ? 1.35 : 0.72;

        const r = pixels[pIdx];
        const g = pixels[pIdx + 1];
        const b = pixels[pIdx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const lumaR =
          0.299 * pixels[pIdxR] + 0.587 * pixels[pIdxR + 1] + 0.114 * pixels[pIdxR + 2];
        const grad = (lumaR - luma) * 1.4;

        const diff =
          Math.abs(r - template[tIdx]) +
          Math.abs(g - template[tIdx + 1]) +
          Math.abs(b - template[tIdx + 2]) +
          Math.abs(grad - template[tIdx + 3]) * 0.85;
        cost += diff * weight;
        count += weight;
      }
    }
    if (count === 0) return Number.POSITIVE_INFINITY;
    // Mild distance prior keeps lock steady against similar riders nearby
    const distPen = Math.hypot(candX - predX, candY - predY) * 0.35;
    return cost / count + distPen;
  };

  const minX = Math.max(PATCH_HALF_W, Math.round(predX - SEARCH_RAD_X));
  const maxX = Math.min(w - PATCH_HALF_W - 1, Math.round(predX + SEARCH_RAD_X));
  const minY = Math.max(PATCH_HALF_H, Math.round(predY - SEARCH_RAD_Y));
  const maxY = Math.min(h - PATCH_HALF_H - 1, Math.round(predY + SEARCH_RAD_Y));

  for (let cy = minY; cy <= maxY; cy += 2) {
    for (let cx = minX; cx <= maxX; cx += 2) {
      const c = evalCandidate(cx, cy, 2);
      if (c < bestCost) {
        bestCost = c;
        bestX = cx;
        bestY = cy;
      }
    }
  }

  // Sub-region 1px refinement around best coarse candidate
  const refX0 = Math.max(PATCH_HALF_W, bestX - 2);
  const refX1 = Math.min(w - PATCH_HALF_W - 1, bestX + 2);
  const refY0 = Math.max(PATCH_HALF_H, bestY - 2);
  const refY1 = Math.min(h - PATCH_HALF_H - 1, bestY + 2);
  bestCost = Number.POSITIVE_INFINITY;

  for (let cy = refY0; cy <= refY1; cy += 1) {
    for (let cx = refX0; cx <= refX1; cx += 1) {
      const c = evalCandidate(cx, cy, 1);
      if (c < bestCost) {
        bestCost = c;
        bestX = cx;
        bestY = cy;
      }
    }
  }

  // Convert cost (~15..160) to 0..1 confidence
  const confidence = Math.max(0, Math.min(1, 1 - (bestCost - 18) / 145));
  return { x: bestX, y: bestY, confidence };
}

function smoothAndSimplifyKeyframes(
  raw: TrackerKeyframe[],
  anchor: TrackerKeyframe
): TrackerKeyframe[] {
  if (raw.length <= 2) return raw;
  const sorted = [...raw].sort((a, b) => a.timeSec - b.timeSec);

  // 3-tap binomial smoothing pass (keeping endpoints and anchor pinned)
  const smoothed: TrackerKeyframe[] = sorted.map((kf, idx) => {
    if (idx === 0 || idx === sorted.length - 1 || Math.abs(kf.timeSec - anchor.timeSec) < 0.05) {
      return kf;
    }
    const prev = sorted[idx - 1];
    const next = sorted[idx + 1];
    return {
      timeSec: kf.timeSec,
      x: Number((prev.x * 0.25 + kf.x * 0.5 + next.x * 0.25).toFixed(4)),
      y: Number((prev.y * 0.25 + kf.y * 0.5 + next.y * 0.25).toFixed(4)),
    };
  });

  // Keep cleanly spaced Bezier waypoints (~0.45s minimum or significant direction bend)
  const simplified: TrackerKeyframe[] = [smoothed[0]];
  for (let i = 1; i < smoothed.length - 1; i++) {
    const curr = smoothed[i];
    const lastKept = simplified[simplified.length - 1];
    const isAnchor = Math.abs(curr.timeSec - anchor.timeSec) < 0.06;
    const dist = Math.hypot(curr.x - lastKept.x, curr.y - lastKept.y);
    const dt = curr.timeSec - lastKept.timeSec;
    if (isAnchor || dist >= 0.012 || dt >= 0.9) {
      simplified.push(curr);
    }
  }
  simplified.push(smoothed[smoothed.length - 1]);
  return simplified;
}

/**
 * Generates smooth telemetry-coupled rider tracking when only demo footage is present.
 */
function buildTelemetryAssistedTrack(
  anchor: TrackerKeyframe,
  startSec: number,
  endSec: number,
  ride: RideTelemetry,
  syncOffsetMs: number
): TrackerKeyframe[] {
  const span = Math.max(0.5, endSec - startSec);
  const stepSec = Math.max(0.35, Math.min(0.85, span / 14));
  const out: TrackerKeyframe[] = [];

  const sampleAt = (tlSec: number) => {
    const rTime = Math.max(0, Math.min(ride.summary.durationSec, tlSec + syncOffsetMs / 1000));
    const idx = Math.min(
      Math.max(0, ride.samples.length - 1),
      Math.max(
        0,
        Math.floor((rTime / Math.max(1, ride.summary.durationSec)) * Math.max(0, ride.samples.length - 1))
      )
    );
    return ride.samples[idx];
  };

  const anchorSample = sampleAt(anchor.timeSec);
  const baseSpeed = anchorSample?.speedKph ?? 32;
  const baseGrade = anchorSample?.gradePct ?? 0;

  for (let t = startSec; t <= endSec + 0.01; t += stepSec) {
    const clampedT = Math.min(endSec, Number(t.toFixed(2)));
    const dt = clampedT - anchor.timeSec;
    const s = sampleAt(clampedT);
    const spdDelta = ((s?.speedKph ?? baseSpeed) - baseSpeed) / 100;
    const gradeDelta = ((s?.gradePct ?? baseGrade) - baseGrade) / 100;
    const swayX = Math.sin(dt * 0.85) * 0.018 + spdDelta * 0.06;
    const swayY = Math.cos(dt * 0.6) * 0.008 - gradeDelta * 0.04;
    out.push({
      timeSec: clampedT,
      x: Number(Math.max(0.06, Math.min(0.94, anchor.x + swayX)).toFixed(4)),
      y: Number(Math.max(0.08, Math.min(0.92, anchor.y + swayY)).toFixed(4)),
    });
  }

  // Ensure exact anchor keyframe is included cleanly
  const nearIdx = out.findIndex((k) => Math.abs(k.timeSec - anchor.timeSec) < stepSec * 0.55);
  if (nearIdx >= 0) {
    out[nearIdx] = { ...anchor };
  } else {
    out.push({ ...anchor });
    out.sort((a, b) => a.timeSec - b.timeSec);
  }
  return out;
}

/**
 * Automatic 1-Keyframe Optical Rider Tracker.
 * Starts from a single user-pinned keyframe and tracks the cyclist forward & backward
 * across the clip using RGB+gradient patch matching (with telemetry-assisted fallback on demo clips).
 */
export async function autoTrackRiderFromSingleKeyframe({
  tracker,
  clips,
  videoElements,
  ride,
  syncOffsetMs,
  onProgress,
  signal,
}: AutoTrackOptions): Promise<AutoTrackResult> {
  const baseAnchor: TrackerKeyframe =
    tracker.anchorKeyframe ??
    tracker.keyframes[0] ?? {
      timeSec: tracker.startTimeSec,
      x: 0.5,
      y: 0.45,
    };

  const anchor: TrackerKeyframe = {
    timeSec: Math.max(tracker.startTimeSec, Math.min(tracker.endTimeSec, baseAnchor.timeSec)),
    x: baseAnchor.x,
    y: baseAnchor.y,
  };

  const { placements } = computeTimelinePlacements(clips);
  const placementAt = (tlSec: number) =>
    placements.find((p) => tlSec >= p.timelineStartSec && tlSec <= p.timelineEndSec) ??
    placements[0];

  const anchorPlacement = placementAt(anchor.timeSec);
  const anchorVid = anchorPlacement ? videoElements.get(anchorPlacement.clip.id) : undefined;

  // Fallback gracefully to telemetry-assisted tracking if clip is a demo scene without real video pixels
  if (!anchorPlacement || anchorPlacement.clip.sourceType !== 'file' || !anchorVid || anchorVid.videoWidth === 0) {
    onProgress?.(0.5, 'Generating smooth motion path...');
    const kfs = buildTelemetryAssistedTrack(
      anchor,
      tracker.startTimeSec,
      tracker.endTimeSec,
      ride,
      syncOffsetMs
    );
    onProgress?.(1, 'Auto-track complete');
    return {
      keyframes: kfs,
      anchorKeyframe: anchor,
      usedOpticalVideo: false,
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = ANALYSIS_W;
  canvas.height = ANALYSIS_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    const kfs = buildTelemetryAssistedTrack(
      anchor,
      tracker.startTimeSec,
      tracker.endTimeSec,
      ride,
      syncOffsetMs
    );
    return { keyframes: kfs, anchorKeyframe: anchor, usedOpticalVideo: false };
  }

  const savedTimes = new Map<HTMLVideoElement, number>();
  const captureFrameAt = async (tlSec: number): Promise<Uint8ClampedArray | null> => {
    const pl = placementAt(tlSec);
    if (!pl || pl.clip.sourceType !== 'file') return null;
    const vid = videoElements.get(pl.clip.id);
    if (!vid || vid.videoWidth === 0) return null;
    if (!savedTimes.has(vid)) {
      savedTimes.set(vid, vid.currentTime);
      if (!vid.paused) vid.pause();
    }
    const srcTime =
      pl.clip.trimStartSec + (tlSec - pl.timelineStartSec) * Math.max(0.25, pl.clip.speedMultiplier);
    const ok = await waitForVideoSeek(vid, srcTime);
    if (!ok) return null;
    ctx.drawImage(vid, 0, 0, ANALYSIS_W, ANALYSIS_H);
    return ctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;
  };

  try {
    onProgress?.(0.05, 'Locking onto rider at keyframe...');
    const anchorPixels = await captureFrameAt(anchor.timeSec);
    if (!anchorPixels) {
      const kfs = buildTelemetryAssistedTrack(
        anchor,
        tracker.startTimeSec,
        tracker.endTimeSec,
        ride,
        syncOffsetMs
      );
      return { keyframes: kfs, anchorKeyframe: anchor, usedOpticalVideo: false };
    }

    const startPxX = Math.round(anchor.x * ANALYSIS_W);
    const startPxY = Math.round(anchor.y * ANALYSIS_H);
    const anchorTemplate = extractPatch(anchorPixels, startPxX, startPxY, ANALYSIS_W, ANALYSIS_H);

    const span = Math.max(0.4, tracker.endTimeSec - tracker.startTimeSec);
    // Adaptive sample step (~0.25s..0.45s, max ~44 optical steps so tracking finishes in ~1.5-3s!)
    const stepSec = Math.max(0.24, Math.min(0.45, span / 36));

    const forwardTimes: number[] = [];
    for (let t = anchor.timeSec + stepSec; t <= tracker.endTimeSec + 0.01; t += stepSec) {
      forwardTimes.push(Math.min(tracker.endTimeSec, Number(t.toFixed(2))));
    }
    const backwardTimes: number[] = [];
    for (let t = anchor.timeSec - stepSec; t >= tracker.startTimeSec - 0.01; t -= stepSec) {
      backwardTimes.push(Math.max(tracker.startTimeSec, Number(t.toFixed(2))));
    }

    const totalSteps = Math.max(1, forwardTimes.length + backwardTimes.length);
    let doneSteps = 0;

    const trackedPoints: TrackerKeyframe[] = [{ ...anchor }];

    const runDirection = async (times: number[], dirLabel: string) => {
      let curX = startPxX;
      let curY = startPxY;
      let vx = 0;
      let vy = 0;
      const liveTemplate = new Float32Array(anchorTemplate);

      for (const tSec of times) {
        if (signal?.aborted) break;
        const pixels = await captureFrameAt(tSec);
        doneSteps++;
        onProgress?.(Math.min(0.95, 0.08 + (doneSteps / totalSteps) * 0.87), dirLabel);
        if (!pixels) continue;

        const predX = Math.max(PATCH_HALF_W, Math.min(ANALYSIS_W - PATCH_HALF_W - 1, curX + vx * 0.6));
        const predY = Math.max(PATCH_HALF_H, Math.min(ANALYSIS_H - PATCH_HALF_H - 1, curY + vy * 0.6));

        const match = matchPatchInFrame(pixels, liveTemplate, predX, predY, ANALYSIS_W, ANALYSIS_H);

        // Blend velocity + position according to match confidence so occlusions don't cause jumps
        const gain = match.confidence >= 0.4 ? 1.0 : 0.35;
        const nextX = curX + (match.x - curX) * gain;
        const nextY = curY + (match.y - curY) * gain;
        vx = (nextX - curX) * 0.7 + vx * 0.3;
        vy = (nextY - curY) * 0.7 + vy * 0.3;
        curX = nextX;
        curY = nextY;

        // Gentle template adaptation when lock is strong (handles sunlight/jersey turns)
        if (match.confidence >= 0.58) {
          const fresh = extractPatch(pixels, Math.round(curX), Math.round(curY), ANALYSIS_W, ANALYSIS_H);
          for (let i = 0; i < liveTemplate.length; i++) {
            liveTemplate[i] = liveTemplate[i] * 0.88 + fresh[i] * 0.12;
          }
        }

        trackedPoints.push({
          timeSec: tSec,
          x: Number(Math.max(0.04, Math.min(0.96, curX / ANALYSIS_W)).toFixed(4)),
          y: Number(Math.max(0.06, Math.min(0.94, curY / ANALYSIS_H)).toFixed(4)),
        });
      }
    };

    await runDirection(forwardTimes, 'Auto-tracking rider forward...');
    await runDirection(backwardTimes, 'Auto-tracking rider backward...');

    const cleanKeyframes = smoothAndSimplifyKeyframes(trackedPoints, anchor);
    onProgress?.(1, `Auto-tracked ${cleanKeyframes.length} smooth Bezier waypoints`);

    return {
      keyframes: cleanKeyframes,
      anchorKeyframe: anchor,
      usedOpticalVideo: true,
    };
  } finally {
    // Restore original video playback positions cleanly
    savedTimes.forEach((origTime, vid) => {
      try {
        vid.currentTime = origTime;
      } catch {
        // ignore
      }
    });
  }
}
