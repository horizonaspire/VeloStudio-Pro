import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronFirst,
  ChevronLast,
  Columns2,
  Crosshair,
  Eye,
  EyeOff,
  Frame,
  Link2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Smartphone,
  Square,
  Tv,
  Type,
  Wrench,
} from 'lucide-react';
import {
  renderHudLayer,
  renderIntroSlateCard,
  renderMostValuableRiderCard,
  renderOutroCard,
  type StageHitBox,
} from '../engine/hudRenderer';
import { preloadRideOverviewTiles, setMapTileUpdateListener } from '../engine/mapRenderer';
import {
  renderGraphicOverlays,
  renderOverlayVideos,
  renderRearCamPip,
  renderVideoTrack,
  type ClipTranscodeStatus,
} from '../engine/stageCompositor';
import {
  computeSequenceCardsLayout,
  computeTimelinePlacements,
  evaluateTelemetryAtTimelineTime,
} from '../engine/telemetryParser';
import type {
  AspectRatio,
  CustomHudStyleDefinition,
  RideTelemetry,
  StudioProject,
  TimelineTool,
  WidgetKey,
} from '../types/studio';
import type { SelectionTarget } from './RightInspector';

interface PreviewStageProps {
  project: StudioProject;
  activeCustomStyle: CustomHudStyleDefinition | null;
  ride: RideTelemetry;
  ghostRide: RideTelemetry | null;
  playheadSec: number;
  totalDurationSec: number;
  isPlaying: boolean;
  activeTool: TimelineTool;
  selection: SelectionTarget;
  chromaPreview: boolean;
  videoFrameTick: number;
  videoElementsRef: React.MutableRefObject<Map<string, HTMLVideoElement>>;
  rearVideoRef: React.MutableRefObject<HTMLVideoElement | null>;
  clipStatusMap?: Record<string, ClipTranscodeStatus>;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onSetAspectRatio: (ar: AspectRatio) => void;
  onToggleSafeZone: () => void;
  onToggleChromaPreview: () => void;
  onSetTool: (tool: TimelineTool) => void;
  onSelect: (target: SelectionTarget) => void;
  onDragWidget: (key: WidgetKey, dx: number, dy: number) => void;
  onDragText: (id: string, x: number, y: number) => void;
  onDragTracker: (id: string, x: number, y: number) => void;
  onCreateTextAt: (x: number, y: number) => void;
  onCreateTrackerAt: (x: number, y: number) => void;
  onCaptureThumbnail: () => void;
  showSourceMonitor: boolean;
  onToggleSourceMonitor: () => void;
  previewPausedForExport?: boolean;
  exportProgress?: number;
  exportStatus?: string;
  onTogglePreviewDuringExport?: () => void;
  onRelinkClipFile?: (clipId: string, file: File) => void;
  onTranscodeClip?: (clipId: string) => void;
  transcodingClipIds?: string[];
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe % 1) * 30);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(frames).padStart(2, '0')}`;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  project,
  activeCustomStyle,
  ride,
  ghostRide,
  playheadSec,
  totalDurationSec,
  isPlaying,
  activeTool,
  selection,
  chromaPreview,
  videoFrameTick,
  videoElementsRef,
  rearVideoRef,
  clipStatusMap,
  onTogglePlay,
  onSeek,
  onSetAspectRatio,
  onToggleSafeZone,
  onToggleChromaPreview,
  onSetTool,
  onSelect,
  onDragWidget,
  onDragText,
  onDragTracker,
  onCreateTextAt,
  onCreateTrackerAt,
  onCaptureThumbnail,
  showSourceMonitor,
  onToggleSourceMonitor,
  previewPausedForExport = false,
  exportProgress = 0,
  exportStatus = '',
  onTogglePreviewDuringExport,
  onRelinkClipFile,
  onTranscodeClip,
  transcodingClipIds = [],
}) => {
  const stageRelinkInputRef = useRef<HTMLInputElement>(null);
  const relinkClipIdRef = useRef<string | null>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitBoxesRef = useRef<StageHitBox[]>([]);
  const [tileTick, setTileTick] = useState(0);
  const [idleAnimSec, setIdleAnimSec] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [previewQuality, setPreviewQuality] = useState<'4k' | '1440p' | '1080p'>('4k');

  // Keep animated-cyclist Velong radial HUDs (#76-#80) smoothly pedaling in preview even while paused
  const isAnimatedRadialHud =
    !project.hud.customStyleId && project.hud.styleId >= 76 && project.hud.styleId <= 80;

  useEffect(() => {
    if (!isAnimatedRadialHud || isPlaying || previewPausedForExport) return;
    let rafId = 0;
    let lastTs = performance.now();
    let accum = 0;
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      accum += dt;
      if (accum >= 1 / 30) {
        const delta = accum;
        accum = 0;
        setIdleAnimSec((prev) => prev + delta);
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isAnimatedRadialHud, isPlaying, previewPausedForExport]);

  // Smooth 60fps Fade & Slide Transition State for HUD Metric Widgets (on toggle or HUD style switch)
  const ALL_WIDGET_KEYS: WidgetKey[] = [
    'speed',
    'power',
    'hr',
    'cadence',
    'elevation',
    'map',
    'lap',
    'ghost',
    'segment',
    'proStrip',
    'location',
    'leaderboard',
    'sponsor',
    'poweredBy',
  ];
  const widgetAnimStateRef = useRef<
    Record<string, { current: number; target: number }>
  >({});
  const lastHudStyleSigRef = useRef<string>(
    `${project.hud.styleId}:${project.hud.customStyleId ?? ''}`
  );
  const [widgetAnimTick, setWidgetAnimTick] = useState(0);

  useEffect(() => {
    const state = widgetAnimStateRef.current;
    const styleSig = `${project.hud.styleId}:${project.hud.customStyleId ?? ''}`;
    const styleChanged = lastHudStyleSigRef.current !== styleSig;
    lastHudStyleSigRef.current = styleSig;

    let needsAnim = false;
    ALL_WIDGET_KEYS.forEach((key) => {
      const target = project.hud.widgets[key]?.visible === false ? 0 : 1;
      const existing = state[key];
      if (!existing) {
        state[key] = { current: target, target };
      } else {
        if (styleChanged && target === 1) {
          existing.current = 0.02;
          existing.target = 1;
          needsAnim = true;
        } else if (existing.target !== target) {
          existing.target = target;
          needsAnim = true;
        } else if (Math.abs(existing.current - existing.target) > 0.005) {
          needsAnim = true;
        }
      }
    });

    if (!needsAnim) return;

    let rafId = 0;
    let lastTs = performance.now();
    const durationMs = 290;

    const tick = (now: number) => {
      const dt = Math.min(48, Math.max(4, now - lastTs));
      lastTs = now;
      const step = dt / durationMs;
      let stillRunning = false;

      ALL_WIDGET_KEYS.forEach((key) => {
        const entry = state[key];
        if (!entry) return;
        const diff = entry.target - entry.current;
        if (Math.abs(diff) <= step) {
          entry.current = entry.target;
        } else {
          entry.current += Math.sign(diff) * step;
          stillRunning = true;
        }
      });

      setWidgetAnimTick((t) => (t + 1) % 100000);
      if (stillRunning) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [project.hud.widgets, project.hud.styleId, project.hud.customStyleId]);

  const toggleFullscreen = async () => {
    const el = stageContainerRef.current;
    if (!isFullscreen) {
      if (el && typeof el.requestFullscreen === 'function') {
        try {
          await el.requestFullscreen();
          setIsFullscreen(true);
          return;
        } catch {
          // Embedded iframe may block native Fullscreen API — fall back to Theater Fullscreen
        }
      }
      setIsFullscreen(true);
    } else {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        try {
          await document.exitFullscreen();
        } catch {
          // ignore
        }
      }
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const dragRef = useRef<{
    kind: 'widget' | 'text' | 'tracker';
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const canvasDims =
    previewQuality === '4k'
      ? project.aspectRatio === '9:16'
        ? { w: 2160, h: 3840 }
        : project.aspectRatio === '4:5'
        ? { w: 2160, h: 2700 }
        : { w: 3840, h: 2160 }
      : previewQuality === '1440p'
      ? project.aspectRatio === '9:16'
        ? { w: 1440, h: 2560 }
        : project.aspectRatio === '4:5'
        ? { w: 1440, h: 1800 }
        : { w: 2560, h: 1440 }
      : project.aspectRatio === '9:16'
      ? { w: 1080, h: 1920 }
      : project.aspectRatio === '4:5'
      ? { w: 1080, h: 1350 }
      : { w: 1920, h: 1080 };

  const { placements } = computeTimelinePlacements(project.clips);
  const cardsLayout = computeSequenceCardsLayout(project, totalDurationSec);
  const {
    introDur: introDuration,
    mvrDur: mvrDuration,
    mvrStartSec,
    mvrEndSec,
    outroDur: outroDuration,
    outroStartSec,
    outroEndSec,
    fullTimelineSec: fullTimelineWithOutro,
  } = cardsLayout;

  const rawRideTimelineSec = playheadSec - introDuration;
  const rideTimelineSec = Math.max(0, Math.min(rawRideTimelineSec, totalDurationSec));

  const evaluated = evaluateTelemetryAtTimelineTime(
    rideTimelineSec,
    project.clips,
    ride,
    project.hud.showGhostComparison ? ghostRide : null,
    project.syncOffsetMs,
    project.hud.smoothingSec,
    project.hud.privacyZoneMeters,
    project.driftPins,
    project.customLapMarkersSec,
    {
      riderWeightKg: project.hud.riderWeightKg,
      cleanSensorGlitches: project.hud.cleanSensorGlitches,
      segments: project.segments,
      hudFadeRanges: project.hudFadeRanges,
    }
  );

  // Trigger re-render when map tiles finish loading & pre-warm Intro/Outro overview map tiles
  useEffect(() => {
    setMapTileUpdateListener(() => setTileTick((t) => t + 1));
    return () => setMapTileUpdateListener(null);
  }, []);

  useEffect(() => {
    void preloadRideOverviewTiles(ride, project.hud.mapLayer, 780, 210);
  }, [ride, project.hud.mapLayer]);

  // Main 4K Canvas Draw Loop (skipped while previewPausedForExport is active to maximize export speed)
  useEffect(() => {
    if (previewPausedForExport) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h } = canvasDims;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const inIntroSlate = introDuration > 0 && playheadSec < introDuration;
    const inOutro =
      outroDuration > 0 && playheadSec >= outroStartSec && playheadSec <= outroEndSec;
    const inMvrCard =
      !inOutro &&
      mvrDuration > 0 &&
      playheadSec >= mvrStartSec &&
      playheadSec <= mvrEndSec;

    if (inIntroSlate && project.introSlate) {
      const introProg = Math.min(1, Math.max(0, playheadSec / introDuration));
      renderIntroSlateCard(ctx, w, h, ride, project.hud, project.introSlate, introProg);
      hitBoxesRef.current = [];
      return;
    }

    renderVideoTrack({
      ctx,
      width: w,
      height: h,
      timelineSec: rawRideTimelineSec,
      clips: project.clips,
      v1Visible: project.trackMeta.v1Visible,
      videoElements: videoElementsRef.current,
      chromaKeyMode: chromaPreview,
      onAssetLoad: () => setTileTick((t) => t + 1),
      clipStatusMap,
    });

    if (inMvrCard && project.mvrCard) {
      const mvrProg = Math.min(1, Math.max(0, (playheadSec - mvrStartSec) / mvrDuration));
      renderMostValuableRiderCard(ctx, w, h, ride, project.hud, project.mvrCard, mvrProg);
      hitBoxesRef.current = [];
    } else if (inOutro) {
      const outroProg = Math.min(1, Math.max(0, (playheadSec - outroStartSec) / outroDuration));
      renderOutroCard(ctx, w, h, ride, project.hud, outroProg, project.outroCard);
      hitBoxesRef.current = [];
    } else {
      const hasActiveV1Clip =
        rawRideTimelineSec >= 0 &&
        placements.some(
          (p) => rawRideTimelineSec >= p.timelineStartSec && rawRideTimelineSec < p.timelineEndSec
        );

      renderOverlayVideos({
        ctx,
        width: w,
        height: h,
        timelineSec: rawRideTimelineSec,
        overlayVideos: project.overlayVideoClips,
        videoElements: videoElementsRef.current,
        v1Visible: project.trackMeta.v1Visible,
        chromaKeyMode: chromaPreview,
      });

      if (hasActiveV1Clip) {
        renderRearCamPip({
          ctx,
          width: w,
          height: h,
          timelineSec: rideTimelineSec,
          rearCam: project.rearCam,
          rearVideoEl: rearVideoRef.current,
          chromaKeyMode: chromaPreview,
          onAssetLoad: () => setTileTick((t) => t + 1),
        });
        const stageSelection =
          selection &&
          (selection.kind === 'widget' ||
            selection.kind === 'text' ||
            selection.kind === 'tracker')
            ? selection
            : null;
        const widgetTransitions: Partial<Record<WidgetKey, number>> = {};
        ALL_WIDGET_KEYS.forEach((k) => {
          const entry = widgetAnimStateRef.current[k];
          if (entry) {
            widgetTransitions[k] = entry.current;
          }
        });
        hitBoxesRef.current = renderHudLayer({
          ctx,
          width: w,
          height: h,
          aspectRatio: project.aspectRatio,
          timelineSec: rideTimelineSec,
          animTimeSec: isPlaying ? rideTimelineSec : rideTimelineSec + idleAnimSec,
          ride,
          evaluated,
          hud: project.hud,
          customStyle: activeCustomStyle,
          riderTrackers: project.riderTrackers,
          textOverlays: project.textOverlays,
          locationWaypoints: project.locationWaypoints,
          groupRiders: project.groupRiders,
          sponsorPopups: project.sponsorPopups,
          v2Visible: project.trackMeta.v2Visible,
          v3Visible: project.trackMeta.v3Visible,
          selectedItem: stageSelection,
          isExporting: false,
          totalDurationSec,
          widgetTransitions,
        });
      } else {
        hitBoxesRef.current = [];
      }

      renderGraphicOverlays({
        ctx,
        width: w,
        height: h,
        timelineSec: rawRideTimelineSec,
        graphics: project.graphicOverlays,
        v3Visible: project.trackMeta.v3Visible,
        onAssetLoad: () => setTileTick((t) => t + 1),
      });
    }
  }, [
    project,
    activeCustomStyle,
    ride,
    ghostRide,
    playheadSec,
    totalDurationSec,
    introDuration,
    mvrDuration,
    mvrStartSec,
    mvrEndSec,
    outroDuration,
    outroStartSec,
    outroEndSec,
    rawRideTimelineSec,
    rideTimelineSec,
    placements,
    isPlaying,
    idleAnimSec,
    widgetAnimTick,
    selection,
    chromaPreview,
    tileTick,
    videoFrameTick,
    canvasDims.w,
    canvasDims.h,
    evaluated,
    videoElementsRef,
    rearVideoRef,
    clipStatusMap,
    previewPausedForExport,
  ]);

  // Direct Canvas Pointer Interactions (Place Text/Rider Pin, or Drag Widgets/Text/Trackers)
  const getCanvasPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = canvasDims.w / rect.width;
    const scaleY = canvasDims.h / rect.height;
    return {
      cx: (e.clientX - rect.left) * scaleX,
      cy: (e.clientY - rect.top) * scaleY,
      nx: Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width)),
      ny: Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height)),
      rect,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const inOutro =
      outroDuration > 0 && playheadSec >= outroStartSec && playheadSec <= outroEndSec;
    const inMvrCard =
      !inOutro &&
      mvrDuration > 0 &&
      playheadSec >= mvrStartSec &&
      playheadSec <= mvrEndSec;

    if (inMvrCard) {
      onSelect({ kind: 'mvr' });
      return;
    }
    if (inOutro) {
      onSelect({ kind: 'outro' });
      return;
    }

    const { cx, cy, nx, ny } = getCanvasPoint(e);

    if (activeTool === 'text') {
      onCreateTextAt(nx, ny);
      return;
    }
    if (activeTool === 'tracker') {
      onCreateTrackerAt(nx, ny);
      return;
    }

    // Hit-test topmost first (text -> tracker -> widget)
    const boxes = [...hitBoxesRef.current].reverse();
    const hit = boxes.find(
      (b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h
    );
    if (!hit) {
      onSelect(null);
      return;
    }

    if (hit.kind === 'widget') {
      const wk = hit.id as WidgetKey;
      onSelect({ kind: 'widget', id: wk });
      const cur = project.hud.widgets[wk] ?? { dx: 0, dy: 0, scale: 1, visible: true };
      dragRef.current = {
        kind: 'widget',
        id: wk,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: cur.dx,
        origY: cur.dy,
      };
    } else if (hit.kind === 'text') {
      onSelect({ kind: 'text', id: hit.id });
      const t = project.textOverlays.find((o) => o.id === hit.id);
      if (t) {
        dragRef.current = {
          kind: 'text',
          id: hit.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          origX: t.x,
          origY: t.y,
        };
      }
    } else if (hit.kind === 'tracker') {
      onSelect({ kind: 'tracker', id: hit.id });
      dragRef.current = {
        kind: 'tracker',
        id: hit.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: nx,
        origY: ny,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const deltaX = (e.clientX - d.startClientX) / rect.width;
    const deltaY = (e.clientY - d.startClientY) / rect.height;

    if (d.kind === 'widget') {
      onDragWidget(
        d.id as WidgetKey,
        Math.max(-1.0, Math.min(1.0, d.origX + deltaX)),
        Math.max(-1.0, Math.min(1.0, d.origY + deltaY))
      );
    } else if (d.kind === 'text') {
      onDragText(
        d.id,
        Math.max(0.01, Math.min(0.95, d.origX + deltaX)),
        Math.max(0.01, Math.min(0.95, d.origY + deltaY))
      );
    } else if (d.kind === 'tracker') {
      const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
      onDragTracker(d.id, nx, ny);
    }
  };

  const handleMouseUp = () => {
    dragRef.current = null;
  };

  return (
    <main
      ref={stageContainerRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-[#0B0D10] select-none'
          : 'flex min-w-0 flex-1 flex-col bg-[#0B0D10] select-none'
      }
    >
      {/* Stage Controls Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#14171D] px-3">
        {/* Aspect Ratio Switcher (16:9 / 9:16 / 4:5) + Source Monitor Toggle */}
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleSourceMonitor}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              showSourceMonitor
                ? 'border-[#38BDF8] bg-[#2680EB]/25 text-[#7DD3FC]'
                : 'border-white/[0.08] bg-[#181B20] text-slate-300 hover:border-[#2680EB] hover:text-white'
            }`}
            title="Open/Close Source Monitor to scrub & preview clips before adding to the timeline"
          >
            <Columns2 className="h-3 w-3" />
            Source Preview
          </button>
          <div className="flex items-center rounded-md border border-white/[0.08] bg-[#111317] p-0.5">
            {(
              [
                { id: '16:9', label: '16:9', icon: Tv },
                { id: '9:16', label: '9:16 Reels', icon: Smartphone },
                { id: '4:5', label: '4:5 Feed', icon: Square },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => onSetAspectRatio(id)}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  project.aspectRatio === id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>

          <button
            onClick={onToggleSafeZone}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              project.hud.showSafeZone
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#FCD34D]'
                : 'border-white/[0.08] bg-[#181B20] text-slate-400 hover:text-slate-200'
            }`}
            title="Show Reels / TikTok / Shorts UI Safe Zone"
          >
            <Frame className="h-3 w-3" />
            Safe Zone
          </button>

          <button
            onClick={onToggleChromaPreview}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              chromaPreview
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-white/[0.08] bg-[#181B20] text-slate-400 hover:text-slate-200'
            }`}
            title="Preview Green-Screen Chroma-Key HUD Layer"
          >
            Chroma Key
          </button>

          <button
            onClick={() =>
              setPreviewQuality((q) => (q === '4k' ? '1440p' : q === '1440p' ? '1080p' : '4k'))
            }
            className={`rounded border px-2 py-1 font-mono-tabular text-[10px] font-bold transition-colors whitespace-nowrap ${
              previewQuality === '4k'
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                : 'border-white/[0.08] bg-[#181B20] text-slate-300 hover:text-white'
            }`}
            title="Switch Live Preview Resolution (4K UHD Sharp / 1440p / 1080p)"
          >
            {previewQuality === '4k' ? '4K UHD' : previewQuality.toUpperCase()}
          </button>
        </div>

        {/* Direct Stage Add Actions */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onSetTool(activeTool === 'text' ? 'select' : 'text')}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTool === 'text'
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-white/[0.08] bg-[#181B20] text-slate-300 hover:text-white'
            }`}
          >
            <Type className="h-3 w-3" />
            Add Text (T)
          </button>
          <button
            onClick={() => onSetTool(activeTool === 'tracker' ? 'select' : 'tracker')}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTool === 'tracker'
                ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A]'
                : 'border-white/[0.08] bg-[#181B20] text-slate-300 hover:text-white'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            Track Rider (K)
          </button>
          <button
            onClick={onCaptureThumbnail}
            className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#181B20] px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-emerald-500/50 hover:text-emerald-200 transition-colors whitespace-nowrap"
            title="Save current composited frame as high-res YouTube Thumbnail (.PNG)"
          >
            <Camera className="h-3 w-3 text-emerald-400" />
            Thumbnail PNG
          </button>
          <button
            onClick={toggleFullscreen}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              isFullscreen
                ? 'border-[#2563EB] bg-[#2563EB]/25 text-white'
                : 'border-white/[0.08] bg-[#181B20] text-slate-300 hover:border-[#2563EB]/60 hover:text-white'
            }`}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Preview'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3 w-3" />
            ) : (
              <Maximize2 className="h-3 w-3" />
            )}
            {isFullscreen ? 'Exit Full' : 'Fullscreen'}
          </button>
        </div>
      </div>

      {/* Live Canvas Viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className={`max-h-full max-w-full rounded border border-white/10 shadow-2xl transition-opacity ${
            previewPausedForExport ? 'opacity-10 pointer-events-none' : 'opacity-100'
          } ${
            activeTool === 'text' || activeTool === 'tracker'
              ? 'cursor-crosshair'
              : 'cursor-grab active:cursor-grabbing'
          }`}
          style={{
            aspectRatio: `${canvasDims.w} / ${canvasDims.h}`,
          }}
        />

        {previewPausedForExport && (
          <div className="absolute inset-4 flex flex-col items-center justify-center rounded-lg border border-white/10 bg-[#0D1015]/95 p-6 text-center shadow-2xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#2563EB]/40 bg-[#2563EB]/15 text-[#60A5FA]">
              <EyeOff className="h-5 w-5" />
            </div>
            <div className="mt-3 text-sm font-semibold text-white">
              Live Preview Turned Off During Rendering
            </div>
            <div className="mt-1 max-w-sm text-xs text-slate-400">
              {exportStatus || 'Rendering frames with full GPU/CPU priority for smoother output…'}
            </div>
            <div className="mt-4 w-full max-w-xs space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.round(exportProgress * 100))}%` }}
                />
              </div>
              <div className="font-mono-tabular text-[11px] font-semibold text-[#60A5FA]">
                {Math.round(exportProgress * 100)}% complete
              </div>
            </div>
            {onTogglePreviewDuringExport && (
              <button
                type="button"
                onClick={onTogglePreviewDuringExport}
                className="mt-4 flex items-center gap-1.5 rounded-md border border-white/15 bg-[#181B20] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
              >
                <Eye className="h-3.5 w-3.5" />
                Turn Preview Back On
              </button>
            )}
          </div>
        )}

        {!previewPausedForExport && (() => {
          const inCard =
            (introDuration > 0 && playheadSec < introDuration) ||
            (outroDuration > 0 && playheadSec >= outroStartSec && playheadSec <= outroEndSec) ||
            (mvrDuration > 0 && playheadSec >= mvrStartSec && playheadSec <= mvrEndSec);
          if (inCard || !onRelinkClipFile) return null;
          const activePl =
            rawRideTimelineSec >= 0
              ? placements.find(
                  (p) => rawRideTimelineSec >= p.timelineStartSec && rawRideTimelineSec < p.timelineEndSec
                )
              : undefined;
          const activeClip = activePl?.clip;
          if (!activeClip || activeClip.sourceType !== 'file') return null;
          const isTranscoding = transcodingClipIds.includes(activeClip.id);
          if (isTranscoding) return null;
          const vidEl = videoElementsRef.current.get(activeClip.id);
          const status = clipStatusMap?.[activeClip.id];
          const needsRelink =
            !activeClip.videoUrl ||
            !vidEl ||
            Boolean(vidEl.error) ||
            status?.phase === 'error' ||
            (vidEl.readyState < 2 && vidEl.networkState === HTMLMediaElement.NETWORK_NO_SOURCE);
          if (!needsRelink) return null;
          return (
            <div className="absolute bottom-7 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-amber-400/50 bg-[#11151E]/95 px-3.5 py-2 shadow-2xl backdrop-blur-xs">
              <span className="max-w-[200px] truncate text-xs font-medium text-amber-200">
                {activeClip.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  relinkClipIdRef.current = activeClip.id;
                  stageRelinkInputRef.current?.click();
                }}
                className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" />
                Relink Video File
              </button>
              {onTranscodeClip && activeClip.videoUrl && status?.phase !== 'error' && (
                <button
                  type="button"
                  onClick={() => onTranscodeClip(activeClip.id)}
                  className="flex items-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 transition-colors"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Fix Format
                </button>
              )}
            </div>
          );
        })()}

        <input
          ref={stageRelinkInputRef}
          type="file"
          accept="video/*,.mov,.mp4,.m4v,.mkv,.webm"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && relinkClipIdRef.current && onRelinkClipFile) {
              onRelinkClipFile(relinkClipIdRef.current, f);
            }
            relinkClipIdRef.current = null;
            e.target.value = '';
          }}
        />

        {!previewPausedForExport && (activeTool === 'text' || activeTool === 'tracker') && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded border border-white/15 bg-[#111317]/90 px-3 py-1 text-[11px] font-medium text-slate-100">
            {activeTool === 'text'
              ? 'Click anywhere on the video frame to place a timed text title'
              : 'Click directly on a cyclist to pin a moving rider name tracker'}
          </div>
        )}
      </div>

      {/* Transport Bar + Live Synced Telemetry Readout */}
      <div className="flex h-11 shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#14171D] px-4">
        <div className="flex items-center gap-2 font-mono-tabular text-xs text-slate-200">
          <span className="font-semibold text-[#F59E0B]">{formatTimecode(playheadSec)}</span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400">{formatTimecode(fullTimelineWithOutro)}</span>
        </div>

        {/* Playback Transport Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => onSeek(0)}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            title="Jump to Start"
          >
            <ChevronFirst className="h-4 w-4" />
          </button>
          <button
            onClick={() => onSeek(Math.max(0, playheadSec - 1 / 30))}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            title="Step Back 1 Frame"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onTogglePlay}
            className="mx-1 flex h-8 w-8 items-center justify-center rounded-md bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors"
            title="Play / Pause (Space)"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
          </button>
          <button
            onClick={() => onSeek(Math.min(fullTimelineWithOutro, playheadSec + 1 / 30))}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            title="Step Forward 1 Frame"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onSeek(fullTimelineWithOutro)}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            title="Jump to End"
          >
            <ChevronLast className="h-4 w-4" />
          </button>
        </div>

        {/* Right Transport Action: Fullscreen Toggle */}
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={toggleFullscreen}
            className="flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Toggle Fullscreen Preview'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-[#3B82F6]" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </span>
          </button>
        </div>
      </div>
    </main>
  );
};
