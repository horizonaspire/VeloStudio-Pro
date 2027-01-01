import { COLOR_LOOK_OPTIONS } from '../data/hudCatalog';
import { computeTimelinePlacements } from './telemetryParser';
import type { VideoClip } from '../types/studio';

const demoImageCache = new Map<string, HTMLImageElement>();

// Per-clip last-good decoded frame cache so momentary seeks/buffer dips never flash black "Preparing video..."
const lastGoodFrameCache = new Map<
  string,
  { canvas: HTMLCanvasElement; videoUrl: string; width: number; height: number }
>();

function captureVideoFrame(clipId: string, videoUrl: string, vid: HTMLVideoElement) {
  if (vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
  const cw = Math.max(16, Math.round(vid.videoWidth * scale));
  const ch = Math.max(16, Math.round(vid.videoHeight * scale));
  let entry = lastGoodFrameCache.get(clipId);
  if (!entry || entry.width !== cw || entry.height !== ch) {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    entry = { canvas, videoUrl, width: cw, height: ch };
    lastGoodFrameCache.set(clipId, entry);
  } else {
    entry.videoUrl = videoUrl;
  }
  const cctx = entry.canvas.getContext('2d');
  if (cctx) {
    try {
      cctx.drawImage(vid, 0, 0, cw, ch);
    } catch {
      // ignore transient GPU frame draw error
    }
  }
}

export function getDemoImage(url: string, onLoad?: () => void): HTMLImageElement | null {
  let img = demoImageCache.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (onLoad) onLoad();
    };
    img.src = url;
    demoImageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number,
  zoom: number,
  offsetX: number,
  offsetY: number
) {
  const scale = Math.max(canvasW / srcW, canvasH / srcH) * zoom;
  const dw = srcW * scale;
  const dh = srcH * scale;
  const dx = (canvasW - dw) / 2 + offsetX;
  const dy = (canvasH - dh) / 2 + offsetY;
  ctx.drawImage(source, dx, dy, dw, dh);
}

export interface ClipTranscodeStatus {
  phase: 'uploading' | 'converting' | 'error';
  message: string;
}

function drawSingleClip(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  localSourceSec: number,
  width: number,
  height: number,
  videoElements: Map<string, HTMLVideoElement>,
  onAssetLoad?: () => void,
  clipStatusMap?: Record<string, ClipTranscodeStatus>,
  isExporting = false
) {
  const look = COLOR_LOOK_OPTIONS.find((c) => c.id === clip.colorLook) ?? COLOR_LOOK_OPTIONS[0];
  const s4k = Math.min(width, height) / 720;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (look.cssFilter !== 'none') {
    ctx.filter = look.cssFilter;
  }

  if (clip.sourceType === 'file' && clip.videoUrl) {
    // Real camera footage: ZERO artificial frame-to-frame shake (only gentle crop zoom when stabilize is enabled)
    const realZoom = clip.stabilize ? 1.04 : 1.0;
    const vid = videoElements.get(clip.id);
    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
      drawCoverSource(
        ctx,
        vid,
        vid.videoWidth,
        vid.videoHeight,
        width,
        height,
        realZoom,
        0,
        0
      );
      captureVideoFrame(clip.id, clip.videoUrl, vid);
      ctx.restore();
      return;
    }

    // Hold last good decoded frame during momentary seeks/buffering so preview & export NEVER flicker placeholder slates
    const liveStatus = clipStatusMap?.[clip.id];
    const cachedFrame = lastGoodFrameCache.get(clip.id);
    if (
      cachedFrame &&
      (isExporting || (vid && !vid.error && !liveStatus && cachedFrame.videoUrl === clip.videoUrl))
    ) {
      drawCoverSource(
        ctx,
        cachedFrame.canvas,
        cachedFrame.width,
        cachedFrame.height,
        width,
        height,
        realZoom,
        0,
        0
      );
      ctx.restore();
      return;
    }

    // During export, NEVER stamp UI placeholder/status text ("Converting codec" / "Preparing video") onto rendered video frames
    if (isExporting) {
      ctx.filter = 'none';
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return;
    }

    // Distinguish active chunked upload / H.264 conversion / real error / expired reload blob
    const isExpiredLocalBlob = !vid && clip.videoUrl.startsWith('blob:');
    const hasDecodeError = Boolean(vid?.error);

    ctx.filter = 'none';
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0B1018');
    bg.addColorStop(1, '#121A26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle =
      liveStatus?.phase === 'error' || hasDecodeError ? '#FCA5A5' : 'rgba(255,255,255,0.92)';
    ctx.font = `700 ${Math.round(16 * s4k)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const headline = liveStatus
      ? liveStatus.phase === 'error'
        ? `Video unavailable: ${clip.name}`
        : `Optimizing video: ${clip.name}`
      : isExpiredLocalBlob
      ? `Relink local video: ${clip.name}`
      : hasDecodeError
      ? `Video unavailable: ${clip.name}`
      : `Preparing video: ${clip.name}`;
    ctx.fillText(headline, width / 2, height / 2 - 12 * s4k);

    ctx.fillStyle =
      liveStatus?.phase === 'error' || hasDecodeError
        ? 'rgba(252,165,165,0.88)'
        : 'rgba(148,163,184,0.92)';
    ctx.font = `500 ${Math.round(11.5 * s4k)}px "Plus Jakarta Sans", sans-serif`;
    const subline = liveStatus
      ? liveStatus.message
      : isExpiredLocalBlob
      ? 'Browser reload cleared local file memory — click Relink Video on this clip in Media or Inspector.'
      : hasDecodeError
      ? 'Clip file expired or codec unsupported — click Relink Video or Fix Format on this clip.'
      : 'Waiting for first decoded frame… (click Fix Format if clip is HEVC/MOV)';
    ctx.fillText(subline, width / 2, height / 2 + 14 * s4k);
    ctx.restore();
    return;
  }

  // Demo cinematic cycling footage synthesis (smooth forward road motion + lean)
  if (clip.demoImageUrl) {
    const img = getDemoImage(clip.demoImageUrl, onAssetLoad);
    if (img) {
      const vibAmp = (clip.stabilize ? 0.6 : 4.2) * s4k;
      const shakeX =
        Math.sin(localSourceSec * 29.3) * vibAmp +
        Math.cos(localSourceSec * 17.1) * (vibAmp * 0.45);
      const shakeY = Math.cos(localSourceSec * 33.7) * vibAmp;
      const stabZoom = clip.stabilize ? 1.07 : 1.03;

      const span = Math.max(1, clip.trimEndSec - clip.trimStartSec);
      const prog = Math.max(0, Math.min(1, (localSourceSec - clip.trimStartSec) / span));
      // Subtle organic forward cycling push + corner lean
      const motionZoom = stabZoom + prog * 0.11 + Math.sin(localSourceSec * 1.4) * 0.008;
      const panX = Math.sin(prog * Math.PI * 1.5) * 18 * s4k + shakeX;
      const panY = Math.cos(prog * Math.PI) * 7 * s4k + shakeY;

      drawCoverSource(
        ctx,
        img,
        img.naturalWidth,
        img.naturalHeight,
        width,
        height,
        motionZoom,
        panX,
        panY
      );

      // Subtle cinematic vignette for readability
      const vig = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.34,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.8
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.filter = 'none';
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return;
    }
  }

  // Clean dark fallback while asset initializes
  ctx.filter = 'none';
  ctx.fillStyle = '#0D1016';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

export interface RenderVideoParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timelineSec: number;
  clips: VideoClip[];
  v1Visible: boolean;
  videoElements: Map<string, HTMLVideoElement>;
  chromaKeyMode?: boolean;
  transparentMode?: boolean;
  onAssetLoad?: () => void;
  clipStatusMap?: Record<string, ClipTranscodeStatus>;
  isExporting?: boolean;
}

function applyTransitionEasing(t: number, easing: VideoClip['transitionEasing']): number {
  const x = Math.max(0, Math.min(1, t));
  if (easing === 'linear') return x;
  if (easing === 'snappy') {
    // Quintic fast-middle whip curve
    return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
  }
  if (easing === 'bounce') {
    // Slight athletic spring overshoot on landing
    const c1 = 1.45;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  // Default 'smooth' cubic ease-in-out
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function renderVideoTrack({
  ctx,
  width,
  height,
  timelineSec,
  clips,
  v1Visible,
  videoElements,
  chromaKeyMode = false,
  transparentMode = false,
  onAssetLoad,
  clipStatusMap,
  isExporting = false,
}: RenderVideoParams) {
  if (transparentMode) {
    ctx.clearRect(0, 0, width, height);
    return;
  }

  if (chromaKeyMode) {
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  if (!v1Visible || clips.length === 0) return;

  const { placements } = computeTimelinePlacements(clips);
  const ordered = [...placements].sort((a, b) => a.timelineStartSec - b.timelineStartSec);

  // Check if timelineSec falls inside ANY adjacent cut transition window (supporting center/start/end alignment!)
  let activeTransition: {
    fromPlacement: (typeof ordered)[number];
    toPlacement: (typeof ordered)[number];
    rawT: number;
  } | null = null;

  for (let i = 0; i < ordered.length - 1; i++) {
    const curP = ordered[i];
    const nextP = ordered[i + 1];
    // Clips separated by a black-space gap do not cross-transition
    if (Math.abs(nextP.timelineStartSec - curP.timelineEndSec) > 0.15) continue;
    if (curP.clip.transitionOut === 'cut' || curP.clip.transitionDurationSec <= 0) continue;

    const maxSafeDur = Math.min(
      curP.timelineDurationSec * 0.75,
      nextP.timelineDurationSec * 0.75
    );
    const dur = Math.min(curP.clip.transitionDurationSec, maxSafeDur);
    if (dur <= 0.02) continue;

    const cutSec = curP.timelineEndSec;
    const align = curP.clip.transitionAlignment ?? 'center';
    const winStart =
      align === 'start' ? cutSec : align === 'end' ? cutSec - dur : cutSec - dur / 2;
    const winEnd = winStart + dur;

    if (timelineSec >= winStart && timelineSec <= winEnd) {
      activeTransition = {
        fromPlacement: curP,
        toPlacement: nextP,
        rawT: Math.max(0, Math.min(1, (timelineSec - winStart) / dur)),
      };
      break;
    }
  }

  if (!activeTransition) {
    const activeIdx = ordered.findIndex(
      (p) => timelineSec >= p.timelineStartSec && timelineSec < p.timelineEndSec
    );
    // Inside a black-space gap before first clip, between clips, or after last clip -> keep true black!
    if (activeIdx === -1) return;
    const cur = ordered[activeIdx];
    const localSrcSec =
      cur.clip.trimStartSec + (timelineSec - cur.timelineStartSec) * cur.clip.speedMultiplier;
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    return;
  }

  const { fromPlacement: cur, toPlacement: next, rawT } = activeTransition;
  const tr = cur.clip.transitionOut;
  const intensity = Math.max(0.3, Math.min(1.5, cur.clip.transitionIntensity ?? 1.0));
  const eased = applyTransitionEasing(rawT, cur.clip.transitionEasing ?? 'smooth');
  const clampedEased = Math.max(0, Math.min(1, eased));

  const localSrcSec = Math.min(
    cur.clip.trimEndSec,
    Math.max(
      cur.clip.trimStartSec,
      cur.clip.trimStartSec + (timelineSec - cur.timelineStartSec) * cur.clip.speedMultiplier
    )
  );
  const nextSrcSec = Math.min(
    next.clip.trimEndSec,
    Math.max(
      next.clip.trimStartSec,
      next.clip.trimStartSec + Math.max(0, timelineSec - next.timelineStartSec) * next.clip.speedMultiplier
    )
  );

  // Bell curve peak 0 -> 1 -> 0 at cut midpoint
  const midPeak = Math.sin(rawT * Math.PI);
  const s4k = Math.min(width, height) / 720;

  if (tr === 'crossfade') {
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.save();
    ctx.globalAlpha = clampedEased;
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'whip-pan-left' || tr === 'whip-pan-right') {
    const dir = tr === 'whip-pan-left' ? -1 : 1;
    const blurPx = Math.round(midPeak * 10 * intensity * s4k);
    const stretchX = 1 + midPeak * 0.16 * intensity;

    ctx.save();
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    ctx.translate(width / 2 + dir * eased * width, height / 2);
    ctx.scale(stretchX, 1);
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    ctx.translate(width / 2 + dir * (eased - 1) * width, height / 2);
    ctx.scale(stretchX, 1);
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    // High-DPI kinetic aero speed streaks at whip peak
    if (midPeak > 0.18) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 8; i++) {
        const y = ((i + 0.4) / 8) * height;
        const g = ctx.createLinearGradient(0, y, width, y);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(255,255,255,${(midPeak * 0.28 * intensity).toFixed(2)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, y, width, Math.max(1.5, 2.2 * s4k));
      }
      ctx.restore();
    }
  } else if (tr === 'speed-zoom-in') {
    const blurPx = Math.round(midPeak * 6 * intensity * s4k);
    const outScale = 1 + eased * 0.62 * intensity;
    const inScale = Math.max(0.58, 0.74 + eased * 0.26);

    ctx.save();
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    ctx.globalAlpha = 1 - clampedEased;
    ctx.translate(width / 2, height / 2);
    ctx.scale(outScale, outScale);
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    ctx.globalAlpha = clampedEased;
    ctx.translate(width / 2, height / 2);
    ctx.scale(inScale, inScale);
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'speed-zoom-out') {
    const blurPx = Math.round(midPeak * 5.5 * intensity * s4k);
    const outScale = Math.max(0.58, 1 - eased * 0.34 * intensity);
    const inScale = 1.52 - eased * 0.52 * intensity;

    ctx.save();
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    ctx.globalAlpha = 1 - clampedEased;
    ctx.translate(width / 2, height / 2);
    ctx.scale(outScale, outScale);
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    ctx.globalAlpha = clampedEased;
    ctx.translate(width / 2, height / 2);
    ctx.scale(Math.max(1, inScale), Math.max(1, inScale));
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'spin-whirl') {
    const maxAngle = 0.28 * intensity; // radians (~16 deg lean)
    const scaleBoost = 1 + midPeak * 0.28 * intensity;
    const blurPx = Math.round(midPeak * 5 * intensity * s4k);

    if (rawT < 0.5) {
      const p = rawT * 2;
      ctx.save();
      if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
      ctx.translate(width / 2, height / 2);
      ctx.rotate(p * maxAngle);
      ctx.scale(scaleBoost, scaleBoost);
      ctx.translate(-width / 2, -height / 2);
      drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
      ctx.restore();
    } else {
      const p = (rawT - 0.5) * 2;
      ctx.save();
      if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
      ctx.translate(width / 2, height / 2);
      ctx.rotate(-(1 - p) * maxAngle);
      ctx.scale(scaleBoost, scaleBoost);
      ctx.translate(-width / 2, -height / 2);
      drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
      ctx.restore();
    }
  } else if (tr === 'directional-push-up') {
    ctx.save();
    ctx.translate(0, -eased * height);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    ctx.translate(0, (1 - eased) * height);
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'film-burn') {
    // Organic warm amber/copper road-film light leak burn across the cut
    if (rawT < 0.5) {
      drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    } else {
      drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const cx = width * (0.2 + eased * 0.65);
    const cy = height * (0.35 + Math.sin(rawT * Math.PI) * 0.25);
    const r = Math.max(width, height) * (0.55 + midPeak * 0.55 * intensity);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 232, 168, ${Math.min(1, midPeak * 1.1 * intensity)})`);
    grad.addColorStop(0.38, `rgba(249, 115, 22, ${Math.min(0.95, midPeak * 0.85 * intensity)})`);
    grad.addColorStop(0.72, `rgba(185, 28, 28, ${Math.min(0.7, midPeak * 0.5 * intensity)})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (tr === 'sun-flare') {
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.save();
    ctx.globalAlpha = clampedEased;
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    // Sweeping horizontal anamorphic lens flare streak
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const flareX = width * (0.1 + eased * 0.8);
    const flareY = height * 0.42;
    const streakH = Math.max(24, height * 0.14 * midPeak * intensity);
    const hGrad = ctx.createLinearGradient(0, flareY, width, flareY);
    hGrad.addColorStop(0, 'rgba(255,180,90,0)');
    hGrad.addColorStop(Math.max(0.05, Math.min(0.95, flareX / width)), `rgba(255,244,214,${Math.min(1, midPeak * 0.95 * intensity)})`);
    hGrad.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, flareY - streakH / 2, width, streakH);

    const orb = ctx.createRadialGradient(flareX, flareY, 0, flareX, flareY, width * 0.35 * intensity);
    orb.addColorStop(0, `rgba(255,255,255,${Math.min(1, midPeak * 0.95 * intensity)})`);
    orb.addColorStop(0.35, `rgba(251,191,36,${Math.min(0.8, midPeak * 0.65 * intensity)})`);
    orb.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (tr === 'flash-shutter') {
    const bright = 1 + midPeak * 2.2 * intensity;
    ctx.save();
    ctx.filter = `brightness(${bright.toFixed(2)})`;
    if (rawT < 0.5) {
      drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    } else {
      drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    }
    ctx.restore();
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.92, Math.pow(midPeak, 1.5) * 0.85 * intensity)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (tr === 'luma-fade') {
    // Editorial exposure-lift dissolve
    ctx.save();
    ctx.filter = `contrast(${(1 + midPeak * 0.35 * intensity).toFixed(2)}) brightness(${(1 + midPeak * 0.3 * intensity).toFixed(2)})`;
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.globalAlpha = clampedEased;
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'dip-black' || tr === 'dip-white') {
    const dipColor = tr === 'dip-black' ? '#000000' : '#FFFFFF';
    if (rawT < 0.5) {
      drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
      ctx.fillStyle = dipColor;
      ctx.globalAlpha = Math.min(1, rawT * 2);
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    } else {
      drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
      ctx.fillStyle = dipColor;
      ctx.globalAlpha = Math.min(1, (1 - rawT) * 2);
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  } else if (tr === 'diagonal-slash') {
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    const slant = width * 0.24 * intensity;
    const edgeX = (width + slant) * (1 - clampedEased);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(edgeX, 0);
    ctx.lineTo(width + slant, 0);
    ctx.lineTo(width + slant, height);
    ctx.lineTo(edgeX - slant, height);
    ctx.closePath();
    ctx.clip();
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    // Crisp 4K WorldTour TV dual-tone slash accent line
    ctx.save();
    ctx.shadowColor = 'rgba(229,115,27,0.75)';
    ctx.shadowBlur = 12 * s4k;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(2.5 * s4k, width * 0.0032 * intensity);
    ctx.beginPath();
    ctx.moveTo(edgeX, 0);
    ctx.lineTo(edgeX - slant, height);
    ctx.stroke();
    ctx.restore();
  } else if (tr === 'split-doors') {
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    const halfOffset = (width / 2) * clampedEased;

    // Left door (outgoing)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, Math.max(0, width / 2 - halfOffset), height);
    ctx.clip();
    ctx.translate(-halfOffset, 0);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    // Right door (outgoing)
    ctx.save();
    ctx.beginPath();
    ctx.rect(width / 2 + halfOffset, 0, Math.max(0, width / 2 - halfOffset), height);
    ctx.clip();
    ctx.translate(halfOffset, 0);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'iris-circle') {
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    const maxR = Math.hypot(width / 2, height / 2) * 1.04;
    const radius = Math.max(1, maxR * clampedEased);
    ctx.save();
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    ctx.clip();
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = Math.max(2 * s4k, 2.8 * intensity * s4k);
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (tr === 'slide-left' || tr === 'slide-right') {
    const dir = tr === 'slide-left' ? -1 : 1;
    ctx.save();
    ctx.translate(dir * eased * width, 0);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    ctx.translate(dir * (eased - 1) * width, 0);
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else if (tr === 'wipe-left') {
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    const splitX = width * (1 - clampedEased);
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, width - splitX, height);
    ctx.clip();
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(splitX - s4k, 0, Math.max(2, 2.4 * s4k), height);
  } else if (tr === 'zoom-dissolve') {
    ctx.save();
    const s = 1 + clampedEased * 0.16 * intensity;
    ctx.translate(width / 2, height / 2);
    ctx.scale(s, s);
    ctx.translate(-width / 2, -height / 2);
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = clampedEased;
    drawSingleClip(ctx, next.clip, nextSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
    ctx.restore();
  } else {
    drawSingleClip(ctx, cur.clip, localSrcSec, width, height, videoElements, onAssetLoad, clipStatusMap, isExporting);
  }
}

export interface RenderRearCamPipParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timelineSec: number;
  rearCam?: import('../types/studio').RearCamPipConfig;
  rearVideoEl?: HTMLVideoElement | null;
  chromaKeyMode?: boolean;
  transparentMode?: boolean;
  onAssetLoad?: () => void;
}

export function renderRearCamPip({
  ctx,
  width,
  height,
  timelineSec,
  rearCam,
  rearVideoEl,
  chromaKeyMode = false,
  transparentMode = false,
  onAssetLoad,
}: RenderRearCamPipParams) {
  if (!rearCam || !rearCam.enabled || chromaKeyMode || transparentMode) return;

  const u = Math.min(width, height) / 720;
  const pipW = Math.round(width * (rearCam.sizePct / 100));
  const pipH = Math.round((pipW * 9) / 16);
  const padX = Math.round(28 * u);
  const padTop = Math.round(28 * u);
  const padBot = Math.round(136 * u); // sits cleanly above lower-third HUDs

  let x = width - padX - pipW;
  let y = height - padBot - pipH;
  if (rearCam.corner === 'top-left') {
    x = padX;
    y = padTop;
  } else if (rearCam.corner === 'top-right') {
    x = width - padX - pipW;
    y = padTop;
  } else if (rearCam.corner === 'bottom-left') {
    x = padX;
    y = height - padBot - pipH;
  }

  const radius = Math.round(10 * u);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Drop shadow behind PiP frame
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 18 * u;
  ctx.shadowOffsetY = 6 * u;
  ctx.beginPath();
  ctx.roundRect(x, y, pipW, pipH, radius);
  ctx.fillStyle = '#0D1016';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, pipW, pipH, radius);
  ctx.clip();

  if (rearCam.mirrorHorizontal) {
    ctx.translate(x + pipW, y);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(x, y);
  }

  let drawn = false;
  if (rearCam.sourceType === 'file' && rearVideoEl && rearVideoEl.readyState >= 2 && rearVideoEl.videoWidth > 0) {
    drawCoverSource(
      ctx,
      rearVideoEl,
      rearVideoEl.videoWidth,
      rearVideoEl.videoHeight,
      pipW,
      pipH,
      1.02,
      0,
      0
    );
    drawn = true;
  } else if (rearCam.demoImageUrl) {
    const img = getDemoImage(rearCam.demoImageUrl, onAssetLoad);
    if (img) {
      const swayX = Math.sin(timelineSec * 1.8) * 10 * u;
      const swayY = Math.cos(timelineSec * 1.1) * 4 * u;
      drawCoverSource(
        ctx,
        img,
        img.naturalWidth,
        img.naturalHeight,
        pipW,
        pipH,
        1.14,
        swayX,
        swayY
      );
      drawn = true;
    }
  }

  if (!drawn) {
    ctx.fillStyle = '#111620';
    ctx.fillRect(0, 0, pipW, pipH);
  }
  ctx.restore();

  // Crisp PiP border
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, pipW, pipH, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = Math.max(1.4, 1.5 * u);
  ctx.stroke();

  // Subtle corner label strip
  const tagH = Math.round(18 * u);
  ctx.fillStyle = 'rgba(13, 16, 22, 0.84)';
  ctx.beginPath();
  ctx.roundRect(x + 8 * u, y + 7 * u, Math.round(78 * u), tagH, 4 * u);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText('REAR CAM', x + 14 * u, y + 7 * u + tagH / 2 + 0.5);
  ctx.restore();
}

export interface RenderOverlayVideosParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timelineSec: number;
  overlayVideos?: import('../types/studio').OverlayVideoClip[];
  videoElements: Map<string, HTMLVideoElement>;
  v1Visible: boolean;
  chromaKeyMode?: boolean;
  transparentMode?: boolean;
}

/**
 * Composites stacked overlay / PiP video layers on top of V1 in lane stack order.
 */
export function renderOverlayVideos({
  ctx,
  width,
  height,
  timelineSec,
  overlayVideos,
  videoElements,
  v1Visible,
  chromaKeyMode = false,
  transparentMode = false,
}: RenderOverlayVideosParams) {
  if (!v1Visible || chromaKeyMode || transparentMode || !overlayVideos || overlayVideos.length === 0) {
    return;
  }

  const u = Math.min(width, height) / 720;
  const active = overlayVideos
    .filter((ov) => timelineSec >= ov.startTimeSec && timelineSec <= ov.endTimeSec)
    .sort((a, b) => a.lane - b.lane);

  for (const ov of active) {
    const vid = videoElements.get(ov.id);
    const drawW = Math.round(width * Math.max(0.12, Math.min(1, ov.widthPct / 100)));
    const aspect =
      vid && vid.videoWidth > 0 && vid.videoHeight > 0 ? vid.videoHeight / vid.videoWidth : 9 / 16;
    const drawH = Math.round(
      ov.widthPct >= 99 ? height : Math.min(height, drawW * aspect)
    );
    const x = Math.round(ov.x * width - drawW / 2);
    const y = Math.round(ov.y * height - drawH / 2);
    const rad = Math.round((ov.borderRadius ?? 8) * u);

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, ov.opacity ?? 1));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (ov.widthPct < 98) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 16 * u;
      ctx.shadowOffsetY = 5 * u;
      ctx.beginPath();
      ctx.roundRect(x, y, drawW, drawH, rad);
      ctx.fillStyle = '#0D1016';
      ctx.fill();
      ctx.restore();
    }

    ctx.beginPath();
    if (rad > 0 && ov.widthPct < 99) {
      ctx.roundRect(x, y, drawW, drawH, rad);
    } else {
      ctx.rect(x, y, drawW, drawH);
    }
    ctx.clip();

    if (ov.mirrorHorizontal) {
      ctx.translate(x + drawW, y);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(x, y);
    }

    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
      drawCoverSource(ctx, vid, vid.videoWidth, vid.videoHeight, drawW, drawH, 1.0, 0, 0);
    } else {
      ctx.fillStyle = '#141923';
      ctx.fillRect(0, 0, drawW, drawH);
      ctx.fillStyle = 'rgba(226,232,240,0.85)';
      ctx.font = `600 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ov.name, drawW / 2, drawH / 2);
    }
    ctx.restore();

    if (ov.widthPct < 98) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, ov.opacity ?? 1));
      ctx.beginPath();
      ctx.roundRect(x, y, drawW, drawH, rad);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = Math.max(1.2, 1.3 * u);
      ctx.stroke();
      ctx.restore();
    }
  }
}

export interface RenderGraphicOverlaysParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timelineSec: number;
  graphics?: import('../types/studio').GraphicOverlayItem[];
  v3Visible: boolean;
  onAssetLoad?: () => void;
}

/**
 * Composites stacked image/logo graphic overlays on Track V3 in lane stack order.
 */
export function renderGraphicOverlays({
  ctx,
  width,
  height,
  timelineSec,
  graphics,
  v3Visible,
  onAssetLoad,
}: RenderGraphicOverlaysParams) {
  if (!v3Visible || !graphics || graphics.length === 0) return;

  const u = Math.min(width, height) / 720;
  const active = graphics
    .filter((g) => timelineSec >= g.startTimeSec && timelineSec <= g.endTimeSec)
    .sort((a, b) => a.lane - b.lane);

  for (const g of active) {
    const img = getDemoImage(g.imageUrl, onAssetLoad);
    if (!img) continue;
    const drawW = Math.round(width * Math.max(0.05, Math.min(1, g.widthPct / 100)));
    const drawH = Math.round((drawW * img.naturalHeight) / Math.max(1, img.naturalWidth));
    const x = Math.round(g.x * width - drawW / 2);
    const y = Math.round(g.y * height - drawH / 2);
    const rad = Math.round((g.borderRadius ?? 0) * u);

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, g.opacity ?? 1));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (rad > 0) {
      ctx.beginPath();
      ctx.roundRect(x, y, drawW, drawH, rad);
      ctx.clip();
    }
    ctx.drawImage(img, x, y, drawW, drawH);
    ctx.restore();
  }
}


