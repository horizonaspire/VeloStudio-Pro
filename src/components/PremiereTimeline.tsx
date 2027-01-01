import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookmarkPlus,
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Flag,
  Gauge,
  Hand,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  Music,
  Pencil,
  Plus,
  Repeat,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  Wind,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TRANSITION_OPTIONS } from '../data/hudCatalog';
import {
  computeSequenceCardsLayout,
  computeTimelinePlacements,
  mapRideTimeToTimeline,
} from '../engine/telemetryParser';
import type {
  AudioConfig,
  HudFadeRange,
  RideTelemetry,
  SegmentZone,
  StudioProject,
  TimelineTool,
  TrackMeta,
  TransitionType,
} from '../types/studio';
import type { SelectionTarget } from './RightInspector';

export type MovableTrackItemKind =
  | 'tracker'
  | 'text'
  | 'graphic'
  | 'sponsor'
  | 'overlayVideo'
  | 'extraAudio'
  | 'music';

export type DeletableTrackItemKind = 'clip' | MovableTrackItemKind;

interface PremiereTimelineProps {
  project: StudioProject;
  ride: RideTelemetry;
  playheadSec: number;
  activeTool: TimelineTool;
  selection: SelectionTarget;
  draggingTransition: TransitionType | null;
  audioLevel01?: number;
  inOutRange?: { inSec: number | null; outSec: number | null };
  loopInOut?: boolean;
  onSetInOutRange?: (range: { inSec: number | null; outSec: number | null }) => void;
  onToggleLoopInOut?: () => void;
  onSetTool: (tool: TimelineTool) => void;
  onSeek: (sec: number) => void;
  onSelect: (target: SelectionTarget) => void;
  onSplitClipAt: (clipId: string, splitTimelineSec: number) => void;
  onTrimClip: (
    clipId: string,
    trimStartSec: number,
    trimEndSec: number,
    timelineStartSec?: number
  ) => void;
  onSlipClip?: (
    clipId: string,
    trimStartSec: number,
    trimEndSec: number,
    rideStartSec?: number
  ) => void;
  onRateStretchClip?: (clipId: string, speedMultiplier: number) => void;
  onReorderClips: (fromIndex: number, toIndex: number) => void;
  onMoveClip?: (clipId: string, nextRideStartSec: number, finalizeOrder?: boolean) => void;
  onMoveCard?: (cardKind: 'mvr' | 'outro', nextStartSec: number, nextDurationSec?: number) => void;
  onCloseV1Gap?: (gapStartFullSec: number, gapEndFullSec: number) => void;
  onTrimTracker: (trackerId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimText: (textId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimGraphic: (graphicId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimSponsor?: (sponsorId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimOverlayVideo: (overlayId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimExtraAudio: (
    audioId: string,
    startTimeSec: number,
    endTimeSec: number,
    trimStartDeltaSec?: number
  ) => void;
  onTrimMusic?: (startSec: number, endSec: number, trimStartDeltaSec?: number) => void;
  onResizeIntroDuration?: (durationSec: number) => void;
  onResizeMvrDuration?: (durationSec: number) => void;
  onResizeOutroDuration?: (durationSec: number) => void;
  onMoveItem?: (
    kind: MovableTrackItemKind,
    id: string,
    newStartSec: number,
    newEndSec: number,
    deltaSec: number,
    newLane?: number
  ) => void;
  onUpdateSegment?: (id: string, patch: Partial<SegmentZone>) => void;
  onMoveMarker?: (markerIdx: number, nextRideSec: number) => void;
  onUpdateHudFadeRange?: (id: string, patch: Partial<HudFadeRange>) => void;
  onUpdateRearCamSync?: (syncOffsetMs: number) => void;
  onDropBinItemToTimeline?: (binItemId: string) => void;
  onSplitItemAt?: (kind: MovableTrackItemKind, id: string, splitSec: number) => void;
  onDeleteItem?: (kind: DeletableTrackItemKind, id: string) => void;
  onDuplicateItem?: (kind: Exclude<DeletableTrackItemKind, 'music'>, id: string) => void;
  onAutoTrackRider?: (trackerId: string) => void;
  onToggleItemMute?: (kind: 'overlayVideo' | 'extraAudio' | 'music', id: string) => void;
  onClipStartAtPlayhead?: () => void;
  onClipEndAtPlayhead?: () => void;
  onSplitAtPlayhead?: () => void;
  onQuickAddText: () => void;
  onAddGraphicFiles: (files: FileList | File[]) => void;
  onQuickAddTracker: () => void;
  onImportVideoFiles: (files: FileList | File[]) => void;
  onAddOverlayVideoFiles: (files: FileList | File[]) => void;
  onImportRearCamFile: (file: File) => void;
  onImportMusicFile: (file: File) => void;
  onAddExtraAudioFiles: (files: FileList | File[]) => void;
  onImportGhostFitFile: (file: File) => void;
  onAddGroupFitFiles: (files: FileList | File[]) => void;
  onApplyTransition: (
    clipId: string,
    transition: TransitionType,
    defaultDurationSec?: number
  ) => void;
  onResizeTransition: (clipId: string, durationSec: number) => void;
  onUpdateTrackMeta: (patch: Partial<TrackMeta>) => void;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onUpdateSyncOffset?: (ms: number) => void;
  onAddMarkerAtPlayhead: () => void;
  onOpenTransitionsPanel: () => void;
  onRenameSession: (name: string) => void;
  hasCopiedClip: boolean;
  onCopyClip: () => void;
  onPasteClip: () => void;
}

const TOOL_ITEMS: {
  id: TimelineTool;
  label: string;
  keyHint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'select', label: 'Selection Tool — Drag to Move or Trim Edges', keyHint: 'V', icon: MousePointer2 },
  { id: 'ripple', label: 'Ripple Edit Tool — Trim Edges & Q/W Shortcuts', keyHint: 'B', icon: ArrowLeftRight },
  { id: 'rate', label: 'Rate Stretch Tool — Drag Clip Edge to Change Speed', keyHint: 'R', icon: Gauge },
  { id: 'razor', label: 'Razor Tool — Click Any Clip to Cut', keyHint: 'C', icon: Scissors },
  { id: 'hand', label: 'Hand Tool — Drag to Pan Timeline', keyHint: 'H', icon: Hand },
  { id: 'text', label: 'Type Tool — Click Stage to Add Title', keyHint: 'T', icon: Type },
  { id: 'tracker', label: 'Rider Tracker — 1-Click Auto-Track on Stage', keyHint: 'K', icon: Crosshair },
  { id: 'zoom', label: 'Zoom Tool — Click/Drag Box to Zoom', keyHint: 'Z', icon: ZoomIn },
];

function formatSmpteTimecode(sec: number, fps = 30): string {
  const safe = Math.max(0, sec);
  const totalFrames = Math.floor(safe * fps);
  const frames = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const seconds = totalSec % 60;
  const minutes = Math.floor(totalSec / 60) % 60;
  const hours = Math.floor(totalSec / 3600);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

interface ContextMenuState {
  x: number;
  y: number;
  kind: DeletableTrackItemKind;
  id: string;
  label: string;
  muted?: boolean;
  speedMultiplier?: number;
}

export const PremiereTimeline: React.FC<PremiereTimelineProps> = ({
  project,
  ride,
  playheadSec,
  activeTool,
  selection,
  draggingTransition,
  audioLevel01 = 0,
  inOutRange,
  loopInOut = false,
  onSetInOutRange,
  onToggleLoopInOut,
  onSetTool,
  onSeek,
  onSelect,
  onSplitClipAt,
  onTrimClip,
  onSlipClip,
  onRateStretchClip,
  onReorderClips,
  onMoveClip,
  onMoveCard,
  onCloseV1Gap,
  onTrimTracker,
  onTrimText,
  onTrimGraphic,
  onTrimSponsor,
  onTrimOverlayVideo,
  onTrimExtraAudio,
  onTrimMusic,
  onResizeIntroDuration,
  onResizeMvrDuration,
  onResizeOutroDuration,
  onMoveItem,
  onUpdateSegment,
  onMoveMarker,
  onUpdateHudFadeRange,
  onUpdateRearCamSync,
  onDropBinItemToTimeline,
  onSplitItemAt,
  onDeleteItem,
  onDuplicateItem,
  onAutoTrackRider,
  onToggleItemMute,
  onClipStartAtPlayhead,
  onClipEndAtPlayhead,
  onSplitAtPlayhead,
  onQuickAddText,
  onAddGraphicFiles,
  onQuickAddTracker,
  onImportVideoFiles,
  onAddOverlayVideoFiles,
  onImportRearCamFile,
  onImportMusicFile,
  onAddExtraAudioFiles,
  onImportGhostFitFile,
  onAddGroupFitFiles,
  onApplyTransition,
  onResizeTransition,
  onUpdateTrackMeta,
  onUpdateAudio,
  onUpdateSyncOffset,
  onAddMarkerAtPlayhead,
  onOpenTransitionsPanel,
  onRenameSession,
  hasCopiedClip,
  onCopyClip,
  onPasteClip,
}) => {
  // Resizable Premiere Pro Panel Height (drag top border handle!)
  const [panelHeight, setPanelHeight] = useState(332);
  const [openAddMenu, setOpenAddMenu] = useState<'graphics' | 'video' | 'audio' | 'telemetry' | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [liveDragHud, setLiveDragHud] = useState<{
    x: number;
    y: number;
    title: string;
    detail: string;
  } | null>(null);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [razorHoverSec, setRazorHoverSec] = useState<number | null>(null);

  const graphicFilesRef = useRef<HTMLInputElement>(null);
  const mainVideoFilesRef = useRef<HTMLInputElement>(null);
  const overlayVideoFilesRef = useRef<HTMLInputElement>(null);
  const rearCamFileRef = useRef<HTMLInputElement>(null);
  const musicFileRef = useRef<HTMLInputElement>(null);
  const extraAudioFilesRef = useRef<HTMLInputElement>(null);
  const ghostFitFileRef = useRef<HTMLInputElement>(null);
  const groupFitFilesRef = useRef<HTMLInputElement>(null);
  const headersScrollRef = useRef<HTMLDivElement>(null);
  const zoomBarRef = useRef<HTMLDivElement>(null);

  const [editingSeqName, setEditingSeqName] = useState(false);
  const [seqNameDraft, setSeqNameDraft] = useState(project.name);

  // Logarithmic zoom: 0.05 px/s (overview) -> 900 px/s (30px per 30fps frame)
  const MIN_PX_PER_SEC = 0.05;
  const MAX_PX_PER_SEC = 900;
  const FRAME_ZOOM_PX = 450;
  const sliderToPx = (slider: number) =>
    MIN_PX_PER_SEC * Math.pow(MAX_PX_PER_SEC / MIN_PX_PER_SEC, Math.max(0, Math.min(100, slider)) / 100);
  const pxToSlider = (px: number) => {
    const clamped = Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, px));
    return (Math.log(clamped / MIN_PX_PER_SEC) / Math.log(MAX_PX_PER_SEC / MIN_PX_PER_SEC)) * 100;
  };

  const [pxPerSec, setPxPerSec] = useState(24);
  const pxPerSecRef = useRef(pxPerSec);
  pxPerSecRef.current = pxPerSec;

  const [snapEnabled, setSnapEnabled] = useState(true);
  const [linkedSelection, setLinkedSelection] = useState(true);
  const [targetedTracks, setTargetedTracks] = useState<Record<string, boolean>>({
    V3: true,
    V2: true,
    V1: true,
    A1: true,
    A2: true,
    T1: true,
  });
  const [dragClipIdx, setDragClipIdx] = useState<number | null>(null);
  const [dropClipIdx, setDropClipIdx] = useState<number | null>(null);
  const [dragClipOffsetPx, setDragClipOffsetPx] = useState(0);
  const [activeDragKey, setActiveDragKey] = useState<string | null>(null);
  const [timelineDropLabel, setTimelineDropLabel] = useState<string | null>(null);
  const suppressClickRef = useRef(false);
  const [hoverCutClipId, setHoverCutClipId] = useState<string | null>(null);
  const tracksScrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollLeftRef = useRef<number | null>(null);
  const [viewportMetrics, setViewportMetrics] = useState({ scrollLeft: 0, width: 960 });
  const [altKeyDown, setAltKeyDown] = useState(false);
  const [zoomMarquee, setZoomMarquee] = useState<{ startPx: number; currentPx: number } | null>(null);
  const [telemetrySyncDragging, setTelemetrySyncDragging] = useState(false);

  const { placements, totalDurationSec } = useMemo(
    () => computeTimelinePlacements(project.clips),
    [project.clips]
  );

  const cardsLayout = useMemo(
    () => computeSequenceCardsLayout(project, totalDurationSec),
    [
      project.introSlate,
      project.mvrCard,
      project.outroCard,
      project.hud.showOutroCard,
      totalDurationSec,
    ]
  );
  const {
    introDur,
    mvrDur,
    mvrStartSec,
    mvrEndSec,
    outroDur,
    outroStartSec,
    outroEndSec,
    fullTimelineSec,
  } = cardsLayout;
  const introOffsetPx = introDur * pxPerSec;
  const trailingRunwaySec = Math.max(12, Math.round(fullTimelineSec * 0.18));
  const trackWidth = Math.max(
    480,
    Math.ceil((fullTimelineSec + trailingRunwaySec) * pxPerSec)
  );
  const isFrameAccurateZoom = pxPerSec >= 240;

  // Compute empty black-space gaps on Track V1 so users can see them clearly or close them in 1 click
  const v1Gaps = useMemo(() => {
    const intervals: { start: number; end: number }[] = [];
    if (introDur > 0) intervals.push({ start: 0, end: introDur });
    placements.forEach((p) => {
      intervals.push({
        start: introDur + p.timelineStartSec,
        end: introDur + p.timelineEndSec,
      });
    });
    if (mvrDur > 0) intervals.push({ start: mvrStartSec, end: mvrEndSec });
    if (outroDur > 0) intervals.push({ start: outroStartSec, end: outroEndSec });
    if (intervals.length === 0) return [];
    intervals.sort((a, b) => a.start - b.start);
    const merged: { start: number; end: number }[] = [];
    for (const iv of intervals) {
      const last = merged[merged.length - 1];
      if (!last || iv.start > last.end + 0.02) {
        merged.push({ ...iv });
      } else {
        last.end = Math.max(last.end, iv.end);
      }
    }
    const gaps: { startSec: number; endSec: number; durSec: number }[] = [];
    if (merged[0].start >= 0.25) {
      gaps.push({ startSec: 0, endSec: merged[0].start, durSec: merged[0].start });
    }
    for (let i = 0; i < merged.length - 1; i++) {
      const gStart = merged[i].end;
      const gEnd = merged[i + 1].start;
      if (gEnd - gStart >= 0.25) {
        gaps.push({ startSec: gStart, endSec: gEnd, durSec: gEnd - gStart });
      }
    }
    return gaps;
  }, [introDur, placements, mvrDur, mvrStartSec, mvrEndSec, outroDur, outroStartSec, outroEndSec]);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const onDown = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Apply scroll-anchoring immediately after layout so cursor/playhead stays rock-steady during zoom
  useLayoutEffect(() => {
    const target = pendingScrollLeftRef.current;
    const scroller = tracksScrollRef.current;
    if (target !== null && scroller) {
      pendingScrollLeftRef.current = null;
      const clamped = Math.max(
        0,
        Math.min(Math.max(0, scroller.scrollWidth - scroller.clientWidth), target)
      );
      scroller.scrollLeft = clamped;
      setViewportMetrics((prev) =>
        Math.abs(prev.scrollLeft - clamped) < 1 ? prev : { ...prev, scrollLeft: clamped }
      );
    }
  }, [pxPerSec, trackWidth]);

  useEffect(() => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    const syncWidth = () => {
      setViewportMetrics((prev) => ({
        scrollLeft: scroller.scrollLeft,
        width: Math.max(320, scroller.clientWidth || prev.width),
      }));
    };
    syncWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncWidth);
      ro.observe(scroller);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncWidth);
    return () => window.removeEventListener('resize', syncWidth);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltKeyDown(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltKeyDown(false);
    };
    const onBlur = () => setAltKeyDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const zoomAroundAnchor = useCallback(
    (nextPxRaw: number, anchorSec: number, anchorViewportX?: number) => {
      const nextPx = Math.max(
        MIN_PX_PER_SEC,
        Math.min(MAX_PX_PER_SEC, Number(nextPxRaw.toFixed(3)))
      );
      const scroller = tracksScrollRef.current;
      if (scroller) {
        const viewW = Math.max(320, scroller.clientWidth);
        const targetViewX =
          anchorViewportX !== undefined
            ? anchorViewportX
            : (() => {
                const currentAnchorX = anchorSec * pxPerSecRef.current - scroller.scrollLeft;
                return currentAnchorX >= 24 && currentAnchorX <= viewW - 24
                  ? currentAnchorX
                  : viewW * 0.42;
              })();
        pendingScrollLeftRef.current = Math.max(0, anchorSec * nextPx - targetViewX);
      }
      setPxPerSec(nextPx);
    },
    []
  );

  const zoomAroundPlayhead = useCallback(
    (nextPxRaw: number) => {
      zoomAroundAnchor(nextPxRaw, playheadSec);
    },
    [playheadSec, zoomAroundAnchor]
  );

  const handleFitSequence = useCallback(() => {
    const scroller = tracksScrollRef.current;
    if (!scroller || fullTimelineSec <= 0) return;
    const avail = Math.max(240, scroller.clientWidth - 40);
    pendingScrollLeftRef.current = 0;
    setPxPerSec(
      Math.max(
        MIN_PX_PER_SEC,
        Math.min(MAX_PX_PER_SEC, Number((avail / (fullTimelineSec + 1)).toFixed(3)))
      )
    );
  }, [fullTimelineSec]);

  const handleToggleFrameZoom = useCallback(() => {
    if (pxPerSecRef.current >= 240) {
      handleFitSequence();
    } else {
      zoomAroundPlayhead(FRAME_ZOOM_PX);
    }
  }, [handleFitSequence, zoomAroundPlayhead]);

  // Non-passive Ctrl/Meta/Alt + Scroll zoom centered on mouse cursor
  useEffect(() => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = scroller.getBoundingClientRect();
      const cursorViewportX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const oldPx = pxPerSecRef.current;
      const anchorSec = Math.max(
        0,
        (cursorViewportX + scroller.scrollLeft) / Math.max(0.05, oldPx)
      );
      const normDelta = Math.max(-120, Math.min(120, e.deltaY));
      const factor = Math.pow(1.0032, -normDelta);
      zoomAroundAnchor(oldPx * factor, anchorSec, cursorViewportX);
    };
    scroller.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onNativeWheel);
  }, [zoomAroundAnchor]);

  // Authentic Premiere Pro Keyboard Shortcuts:
  // Q = Trim Start to Playhead, W = Trim End to Playhead, Ctrl+K = Split/Add Edit,
  // I = Mark In, O = Mark Out, Alt+X = Clear In/Out, S = Toggle Snap,
  // B = Ripple Tool, R = Rate Stretch, H = Hand Tool, =/-/\ = Zoom
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const lower = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && lower === 'k') {
        e.preventDefault();
        onSplitAtPlayhead?.();
        return;
      }
      if (e.altKey && lower === 'x') {
        e.preventDefault();
        onSetInOutRange?.({ inSec: null, outSec: null });
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (lower === 'q' || e.key === '[') {
        e.preventDefault();
        onClipStartAtPlayhead?.();
      } else if (lower === 'w' || e.key === ']') {
        e.preventDefault();
        onClipEndAtPlayhead?.();
      } else if (lower === 'i' && onSetInOutRange) {
        e.preventDefault();
        const curOut = inOutRange?.outSec ?? null;
        onSetInOutRange({
          inSec: Number(playheadSec.toFixed(3)),
          outSec: curOut !== null && curOut <= playheadSec ? null : curOut,
        });
      } else if (lower === 'o' && onSetInOutRange) {
        e.preventDefault();
        const curIn = inOutRange?.inSec ?? null;
        onSetInOutRange({
          inSec: curIn !== null && curIn >= playheadSec ? null : curIn,
          outSec: Number(playheadSec.toFixed(3)),
        });
      } else if (lower === 's') {
        e.preventDefault();
        setSnapEnabled((s) => !s);
      } else if (lower === 'b') {
        e.preventDefault();
        onSetTool('ripple');
      } else if (lower === 'r') {
        e.preventDefault();
        onSetTool('rate');
      } else if (lower === 'h') {
        e.preventDefault();
        onSetTool('hand');
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        zoomAroundPlayhead(pxPerSecRef.current * 1.45);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomAroundPlayhead(pxPerSecRef.current * 0.68);
      } else if (e.key === '\\') {
        e.preventDefault();
        handleFitSequence();
      } else if (e.shiftKey && lower === 'z') {
        e.preventDefault();
        handleToggleFrameZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    zoomAroundPlayhead,
    handleFitSequence,
    handleToggleFrameZoom,
    onClipStartAtPlayhead,
    onClipEndAtPlayhead,
    onSplitAtPlayhead,
    onSetInOutRange,
    inOutRange,
    playheadSec,
    onSetTool,
  ]);

  // Magnetic snap targets (Playhead, 0, Intro, MVR, Outro, V1 Cuts, Markers, Beats)
  const snapPoints = useMemo(() => {
    const pts = new Set<number>([0, playheadSec, introDur, introDur + totalDurationSec]);
    if (mvrDur > 0) {
      pts.add(mvrStartSec);
      pts.add(mvrEndSec);
    }
    if (outroDur > 0) {
      pts.add(outroStartSec);
      pts.add(outroEndSec);
    }
    if (inOutRange?.inSec !== null && inOutRange?.inSec !== undefined) pts.add(inOutRange.inSec);
    if (inOutRange?.outSec !== null && inOutRange?.outSec !== undefined) pts.add(inOutRange.outSec);
    placements.forEach((p) => {
      pts.add(introDur + p.timelineStartSec);
      pts.add(introDur + p.timelineEndSec);
    });
    (project.customLapMarkersSec ?? []).forEach((m) => pts.add(introDur + m));
    (project.beatSync?.dropTimesSec ?? []).forEach((b) => pts.add(introDur + b));
    return Array.from(pts);
  }, [
    placements,
    playheadSec,
    introDur,
    totalDurationSec,
    mvrDur,
    mvrStartSec,
    mvrEndSec,
    outroDur,
    outroStartSec,
    outroEndSec,
    inOutRange,
    project.customLapMarkersSec,
    project.beatSync,
  ]);

  const snapWithTargets = (
    fullSec: number,
    targets: number[]
  ): { sec: number; snappedTo: number | null } => {
    if (!snapEnabled) return { sec: fullSec, snappedTo: null };
    const thresholdSec = 10 / Math.max(0.05, pxPerSecRef.current);
    let best = fullSec;
    let bestDist = thresholdSec;
    let snappedTo: number | null = null;
    for (const pt of targets) {
      const d = Math.abs(pt - fullSec);
      if (d < bestDist) {
        best = pt;
        bestDist = d;
        snappedTo = pt;
      }
    }
    return { sec: best, snappedTo };
  };

  const applySnapWithGuide = (fullSec: number): { sec: number; snappedTo: number | null } =>
    snapWithTargets(fullSec, snapPoints);

  const toggleTrackTarget = (key: string) => {
    setTargetedTracks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Resizable top border splitter (Premiere Pro panel height drag)
  const handleResizePanelMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const initialH = panelHeight;
    const onMove = (ev: MouseEvent) => {
      const nextH = Math.max(230, Math.min(560, initialH + (startY - ev.clientY)));
      setPanelHeight(nextH);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const scrubFromClientX = (clientX: number, container: HTMLElement) => {
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left + container.scrollLeft;
    const rawSec = Math.max(0, Math.min(fullTimelineSec, x / Math.max(0.05, pxPerSec)));
    const { sec: snapped } = applySnapWithGuide(rawSec);
    const finalSec =
      isFrameAccurateZoom && snapped === rawSec ? Math.round(rawSec * 30) / 30 : snapped;
    onSeek(finalSec);
  };

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    if (activeTool === 'zoom') {
      handleZoomOverlayMouseDown(e);
      return;
    }
    if (activeTool === 'hand') {
      handleHandPanMouseDown(e);
      return;
    }
    scrubFromClientX(e.clientX, scroller);

    const onMove = (ev: MouseEvent) => scrubFromClientX(ev.clientX, scroller);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Hand Tool (H) smooth pan drag
  const handleHandPanMouseDown = (e: React.MouseEvent) => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initScrollLeft = scroller.scrollLeft;
    const initScrollTop = scroller.scrollTop;

    const onMove = (ev: MouseEvent) => {
      scroller.scrollLeft = initScrollLeft - (ev.clientX - startX);
      scroller.scrollTop = initScrollTop - (ev.clientY - startY);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Zoom Tool (Z): Click zooms in, Alt+Click zooms out, Drag draws marquee box
  const handleZoomOverlayMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = scroller.getBoundingClientRect();
    const startViewX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const startContentX = startViewX + scroller.scrollLeft;
    const startClientX = e.clientX;
    let moved = false;
    let latestContentX = startContentX;

    const onMove = (ev: MouseEvent) => {
      if (Math.abs(ev.clientX - startClientX) > 8) moved = true;
      if (moved) {
        const curViewX = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
        latestContentX = curViewX + scroller.scrollLeft;
        setZoomMarquee({ startPx: startContentX, currentPx: latestContentX });
      }
    };

    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setZoomMarquee(null);

      const oldPx = pxPerSecRef.current;
      if (moved) {
        const minX = Math.min(startContentX, latestContentX);
        const maxX = Math.max(startContentX, latestContentX);
        const spanPx = maxX - minX;
        if (spanPx >= 10) {
          const startSec = minX / Math.max(0.05, oldPx);
          const spanSec = Math.max(1 / 30, spanPx / Math.max(0.05, oldPx));
          const viewW = Math.max(240, scroller.clientWidth - 24);
          const targetPx = Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, viewW / spanSec));
          pendingScrollLeftRef.current = Math.max(0, startSec * targetPx - 12);
          setPxPerSec(Number(targetPx.toFixed(3)));
          return;
        }
      }

      const clickSec = Math.max(0, startContentX / Math.max(0.05, oldPx));
      const zoomOut = ev.altKey || ev.button === 2;
      zoomAroundAnchor(oldPx * (zoomOut ? 0.625 : 1.6), clickSec, startViewX);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Direct mouse-drag helper to slide Telemetry Sync Offset (works from T1 Sync Pill OR Shift+Drag on T1)
  const startTelemetrySyncDrag = (e: React.MouseEvent) => {
    if (!onUpdateSyncOffset) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const initialOffsetMs = project.syncOffsetMs;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
    setTelemetrySyncDragging(true);
    suppressClickRef.current = true;

    const onMove = (ev: PointerEvent) => {
      autoScrollWhileDragging(ev.clientX);
      const deltaSec = (ev.clientX - startX) / Math.max(0.05, pxPerSecRef.current);
      const rawMs = initialOffsetMs - deltaSec * 1000;
      const snappedMs =
        pxPerSecRef.current >= 240 ? Math.round(rawMs / 10) * 10 : Math.round(rawMs / 50) * 50;
      const clampedMs = Math.max(-3600_000, Math.min(3600_000, snappedMs));
      onUpdateSyncOffset(clampedMs);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: 'Telemetry Sync Offset',
        detail: `${clampedMs >= 0 ? '+' : ''}${(clampedMs / 1000).toFixed(2)}s`,
      });
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setTelemetrySyncDragging(false);
      setLiveDragHud(null);
      window.requestAnimationFrame(() => {
        suppressClickRef.current = false;
      });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Frame-accurate Telemetry T1 Shift+Drag sync or scrub
  const handleTelemetryMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    if (activeTool === 'zoom') {
      handleZoomOverlayMouseDown(e);
      return;
    }
    if (activeTool === 'hand') {
      handleHandPanMouseDown(e);
      return;
    }
    if (e.shiftKey && onUpdateSyncOffset) {
      startTelemetrySyncDrag(e);
      return;
    }
    handleRulerMouseDown(e);
  };

  // Open authentic Premiere Pro right-click context menu for any clip/layer
  const openItemContextMenu = (
    e: React.MouseEvent,
    kind: DeletableTrackItemKind,
    id: string,
    label: string,
    extra?: { muted?: boolean; speedMultiplier?: number }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (kind === 'music') onSelect({ kind: 'music' });
    else onSelect({ kind, id } as SelectionTarget);
    const menuW = 228;
    const menuH = 260;
    const x = Math.min(window.innerWidth - menuW - 8, Math.max(8, e.clientX));
    const y = Math.min(window.innerHeight - menuH - 8, Math.max(8, e.clientY));
    setContextMenu({ x, y, kind, id, label, ...extra });
  };

  // Helper to read dragged transition type
  const extractDraggedTransition = (dt: DataTransfer): TransitionType | null => {
    const custom = dt.getData('application/x-velostudio-transition');
    if (custom) return custom as TransitionType;
    const txt = dt.getData('text/plain');
    if (txt && txt.startsWith('transition:')) {
      return txt.replace('transition:', '') as TransitionType;
    }
    return draggingTransition;
  };

  const isTransitionDragEvent = (dt: DataTransfer): boolean => {
    if (draggingTransition) return true;
    return Array.from(dt.types).includes('application/x-velostudio-transition');
  };

  // Smooth horizontal edge auto-scroll whenever dragging near the left/right edges of the timeline viewport
  const autoScrollWhileDragging = (clientX: number) => {
    const sc = tracksScrollRef.current;
    if (!sc) return;
    const rect = sc.getBoundingClientRect();
    const edgeMargin = 48;
    if (clientX < rect.left + edgeMargin) {
      const intensity = Math.max(0.2, Math.min(1, (rect.left + edgeMargin - clientX) / edgeMargin));
      sc.scrollLeft = Math.max(0, sc.scrollLeft - Math.round(14 * intensity));
    } else if (clientX > rect.right - edgeMargin) {
      const intensity = Math.max(0.2, Math.min(1, (clientX - (rect.right - edgeMargin)) / edgeMargin));
      sc.scrollLeft = Math.min(sc.scrollWidth - sc.clientWidth, sc.scrollLeft + Math.round(14 * intensity));
    }
  };

  // Drag-and-drop Media Bin clips or local files directly onto the timeline
  const handleTimelineDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (isTransitionDragEvent(e.dataTransfer)) return;
    const types = Array.from(e.dataTransfer.types);
    const hasBinItem = types.includes('application/x-velostudio-bin-item');
    const hasFiles = types.includes('Files');
    if (!hasBinItem && !hasFiles) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setTimelineDropLabel(
      hasBinItem
        ? 'Drop Media Bin clip to append onto V1 Timeline'
        : 'Drop video, image, audio, or .FIT/.GPX files onto Timeline'
    );
  };

  const handleTimelineDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    const related = e.relatedTarget as Node | null;
    if (!related || !e.currentTarget.contains(related)) {
      setTimelineDropLabel(null);
    }
  };

  const handleTimelineDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (isTransitionDragEvent(e.dataTransfer)) return;
    setTimelineDropLabel(null);

    const binId =
      e.dataTransfer.getData('application/x-velostudio-bin-item') ||
      (() => {
        const txt = e.dataTransfer.getData('text/plain');
        return txt && txt.startsWith('bin:') ? txt.slice(4) : '';
      })();

    if (binId && onDropBinItemToTimeline) {
      e.preventDefault();
      e.stopPropagation();
      onDropBinItemToTimeline(binId);
      return;
    }

    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();

    const videos: File[] = [];
    const images: File[] = [];
    const audios: File[] = [];
    const telemetry: File[] = [];

    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/.test(lower)) {
        videos.push(f);
      } else if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lower)) {
        images.push(f);
      } else if (f.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/.test(lower)) {
        audios.push(f);
      } else if (/\.(fitt?|gpx|tcx)$/.test(lower)) {
        telemetry.push(f);
      }
    }

    if (videos.length > 0) onImportVideoFiles(videos);
    if (images.length > 0) onAddGraphicFiles(images);
    if (audios.length > 0) {
      if (!project.audio.musicName) {
        onImportMusicFile(audios[0]);
        if (audios.length > 1) onAddExtraAudioFiles(audios.slice(1));
      } else {
        onAddExtraAudioFiles(audios);
      }
    }
    if (telemetry.length > 0) onAddGroupFitFiles(telemetry);
  };

  // V1 Clip Edge-Trim OR Rate Stretch (R tool) with live Premiere Pro delta HUD
  const startClipTrim = (
    e: React.MouseEvent,
    clipId: string,
    clipName: string,
    edge: 'left' | 'right',
    initialStart: number,
    initialEnd: number,
    sourceDurationSec: number,
    speedMultiplier: number
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (project.trackMeta.v1Locked) return;
    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const minSpan = 0.4;
    const isRateStretch = activeTool === 'rate' && Boolean(onRateStretchClip);
    const initialTimelineDur = Math.max(0.2, (initialEnd - initialStart) / Math.max(0.25, speedMultiplier));
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    setActiveDragKey(`clip:${clipId}`);
    suppressClickRef.current = true;

    const onMove = (ev: PointerEvent) => {
      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaTimelineSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);

      if (isRateStretch && onRateStretchClip) {
        const nextTlDur = Math.max(
          0.35,
          initialTimelineDur + (edge === 'right' ? deltaTimelineSec : -deltaTimelineSec)
        );
        const nextSpeed = Math.max(
          0.25,
          Math.min(4.0, Number(((initialEnd - initialStart) / nextTlDur).toFixed(2)))
        );
        onRateStretchClip(clipId, nextSpeed);
        setLiveDragHud({
          x: ev.clientX,
          y: ev.clientY,
          title: `Rate Stretch · ${clipName}`,
          detail: `${Math.round(nextSpeed * 100)}% (${nextTlDur.toFixed(2)}s)`,
        });
        return;
      }

      const deltaSourceSec = deltaTimelineSec * Math.max(0.25, speedMultiplier);
      const quantize = (val: number) =>
        pxPerSecRef.current >= 240
          ? Number((Math.round(val * 30) / 30).toFixed(3))
          : Number(val.toFixed(2));
      if (edge === 'left') {
        const nextStart = Math.max(0, Math.min(initialEnd - minSpan, initialStart + deltaSourceSec));
        const q = quantize(nextStart);
        onTrimClip(clipId, q, initialEnd);
        const diff = q - initialStart;
        const newDur = (initialEnd - q) / Math.max(0.25, speedMultiplier);
        setLiveDragHud({
          x: ev.clientX,
          y: ev.clientY,
          title: `Trim Start · ${clipName}`,
          detail: `${newDur.toFixed(2)}s (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}s)`,
        });
      } else {
        const nextEnd = Math.max(
          initialStart + minSpan,
          Math.min(sourceDurationSec, initialEnd + deltaSourceSec)
        );
        const q = quantize(nextEnd);
        onTrimClip(clipId, initialStart, q);
        const diff = q - initialEnd;
        const newDur = (q - initialStart) / Math.max(0.25, speedMultiplier);
        setLiveDragHud({
          x: ev.clientX,
          y: ev.clientY,
          title: `Trim End · ${clipName}`,
          detail: `${newDur.toFixed(2)}s (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}s)`,
        });
      }
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.requestAnimationFrame(() => {
        suppressClickRef.current = false;
      });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Free horizontal Drag-to-Move for V1 Video Clips (leaves black space or slides flush to close gaps!)
  // Hold Alt while dragging a clip to slip source In/Out instead.
  const startClipPointerReorder = (
    e: React.MouseEvent,
    fromIdx: number,
    clipId: string,
    clipName: string
  ) => {
    if (e.button !== 0) return;
    if (project.trackMeta.v1Locked) return;
    if (activeTool === 'razor' || activeTool === 'zoom' || activeTool === 'hand' || activeTool === 'rate') {
      return;
    }
    const placement = placements[fromIdx];
    if (!placement) return;

    const useFreeTimelineMove = Boolean(onMoveClip) && !e.altKey;
    const isSingleClip = placements.length <= 1;
    if (!useFreeTimelineMove && isSingleClip && !onSlipClip) return;

    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const initRideTimelineStart = placement.timelineStartSec;
    const clipTimelineDur = placement.timelineDurationSec;
    const initTrimStart = placement.clip.trimStartSec;
    const initTrimEnd = placement.clip.trimEndSec;
    const initRideStart = placement.clip.rideStartSec ?? 0;
    const sourceDur = placement.clip.sourceDurationSec;
    const speedMult = Math.max(0.25, placement.clip.speedMultiplier);
    const clipSpan = Math.max(0.4, initTrimEnd - initTrimStart);
    const hasSlipHeadroom = sourceDur - clipSpan > 0.1;

    // Build snap targets excluding the dragged clip's own edges so it snaps cleanly to neighbors, Intro, MVR, Outro & playhead
    const dragTargetsSet = new Set<number>([0, playheadSec, introDur]);
    if (mvrDur > 0) {
      dragTargetsSet.add(mvrStartSec);
      dragTargetsSet.add(mvrEndSec);
    }
    if (outroDur > 0) {
      dragTargetsSet.add(outroStartSec);
      dragTargetsSet.add(outroEndSec);
    }
    if (inOutRange?.inSec !== null && inOutRange?.inSec !== undefined) dragTargetsSet.add(inOutRange.inSec);
    if (inOutRange?.outSec !== null && inOutRange?.outSec !== undefined) dragTargetsSet.add(inOutRange.outSec);
    placements.forEach((p) => {
      if (p.clip.id === clipId) return;
      dragTargetsSet.add(introDur + p.timelineStartSec);
      dragTargetsSet.add(introDur + p.timelineEndSec);
    });
    (project.customLapMarkersSec ?? []).forEach((m) => dragTargetsSet.add(introDur + m));
    (project.beatSync?.dropTimesSec ?? []).forEach((b) => dragTargetsSet.add(introDur + b));
    const dragTargets = Array.from(dragTargetsSet);

    let dragging = false;
    let latestTargetIdx = fromIdx;
    let latestRideStartSec = initRideTimelineStart;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;

    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < 3) return;
      if (!dragging) {
        dragging = true;
        suppressClickRef.current = true;
        if (!useFreeTimelineMove) setDragClipIdx(fromIdx);
        setActiveDragKey(`clip:${clipId}`);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }

      autoScrollWhileDragging(ev.clientX);
      const scroller = tracksScrollRef.current;
      const scrollDelta = (scroller?.scrollLeft ?? 0) - initialScrollLeft;
      const totalDxPx = ev.clientX - startX + scrollDelta;
      const deltaSec = totalDxPx / Math.max(0.05, pxPerSecRef.current);

      if (useFreeTimelineMove && onMoveClip) {
        let candidateRideStart = Math.max(0, initRideTimelineStart + deltaSec);
        const snapStart = snapWithTargets(introDur + candidateRideStart, dragTargets);
        const snapEnd = snapWithTargets(
          introDur + candidateRideStart + clipTimelineDur,
          dragTargets
        );
        let guide: number | null = null;
        if (snapStart.snappedTo !== null) {
          candidateRideStart = Math.max(0, snapStart.sec - introDur);
          guide = snapStart.snappedTo;
        } else if (snapEnd.snappedTo !== null) {
          candidateRideStart = Math.max(0, snapEnd.sec - introDur - clipTimelineDur);
          guide = snapEnd.snappedTo;
        }
        const quantize = (v: number) =>
          pxPerSecRef.current >= 240
            ? Number((Math.round(v * 30) / 30).toFixed(3))
            : Number(v.toFixed(2));
        const qStart = quantize(candidateRideStart);
        latestRideStartSec = qStart;
        setSnapGuideSec(guide);
        setLiveDragHud({
          x: ev.clientX,
          y: ev.clientY,
          title: `Move Clip · ${clipName}`,
          detail: `${formatSmpteTimecode(introDur + qStart)} → ${formatSmpteTimecode(
            introDur + qStart + clipTimelineDur
          )}`,
        });
        onMoveClip(clipId, qStart, false);
        return;
      }

      // Alt+Drag (or fallback single-clip slip): Slip source In/Out or slide rideStartSec
      if (isSingleClip && onSlipClip) {
        const quantize = (v: number) =>
          pxPerSecRef.current >= 240 ? Number((Math.round(v * 30) / 30).toFixed(3)) : Number(v.toFixed(2));
        if (hasSlipHeadroom) {
          const nextTrimStart = quantize(
            Math.max(0, Math.min(sourceDur - clipSpan, initTrimStart - deltaSec * speedMult))
          );
          const nextTrimEnd = quantize(Math.min(sourceDur, nextTrimStart + clipSpan));
          onSlipClip(clipId, nextTrimStart, nextTrimEnd);
          setLiveDragHud({
            x: ev.clientX,
            y: ev.clientY,
            title: `Slip Clip · ${clipName}`,
            detail: `In ${nextTrimStart.toFixed(2)}s → Out ${nextTrimEnd.toFixed(2)}s`,
          });
        } else {
          const nextRideStart = quantize(Math.max(0, initRideStart + deltaSec));
          onSlipClip(clipId, initTrimStart, initTrimEnd, nextRideStart);
          setLiveDragHud({
            x: ev.clientX,
            y: ev.clientY,
            title: `Slide Ride Sync · ${clipName}`,
            detail: `Ride Start ${nextRideStart.toFixed(2)}s (${deltaSec >= 0 ? '+' : ''}${deltaSec.toFixed(2)}s)`,
          });
        }
        return;
      }

      // Fallback reorder
      setDragClipOffsetPx(totalDxPx);
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      const pointerTimelineSec =
        (ev.clientX - rect.left + scroller.scrollLeft) / Math.max(0.05, pxPerSecRef.current) -
        introDur;

      let target = placements.length - 1;
      for (let i = 0; i < placements.length; i++) {
        const mid = (placements[i].timelineStartSec + placements[i].timelineEndSec) * 0.5;
        if (pointerTimelineSec < mid) {
          target = i;
          break;
        }
      }
      latestTargetIdx = target;
      setDropClipIdx(target);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `Move Clip · ${clipName}`,
        detail:
          target === fromIdx
            ? `Slot #${fromIdx + 1}`
            : `Move from #${fromIdx + 1} → #${target + 1}`,
      });
    };

    const onUp = () => {
      if (dragging) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        if (useFreeTimelineMove && onMoveClip) {
          onMoveClip(clipId, latestRideStartSec, true);
        } else if (!isSingleClip && latestTargetIdx !== fromIdx) {
          onReorderClips(fromIdx, latestTargetIdx);
        }
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setDragClipIdx(null);
      setDropClipIdx(null);
      setDragClipOffsetPx(0);
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag-to-Move horizontally for MVR Card and Outro Card (can leave black space or snap flush to clips!)
  const startCardMove = (
    e: React.MouseEvent,
    cardKind: 'mvr' | 'outro',
    initialStartSec: number,
    durationSec: number
  ) => {
    if (e.button !== 0) return;
    if (project.trackMeta.v1Locked || !onMoveCard) return;
    if (activeTool === 'razor' || activeTool === 'zoom' || activeTool === 'hand') return;

    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;

    // Build snap targets excluding this card's own initial start/end edges
    const dragTargetsSet = new Set<number>([0, playheadSec, introDur]);
    placements.forEach((p) => {
      dragTargetsSet.add(introDur + p.timelineStartSec);
      dragTargetsSet.add(introDur + p.timelineEndSec);
    });
    if (cardKind === 'mvr' && outroDur > 0) {
      dragTargetsSet.add(outroStartSec);
      dragTargetsSet.add(outroEndSec);
    } else if (cardKind === 'outro' && mvrDur > 0) {
      dragTargetsSet.add(mvrStartSec);
      dragTargetsSet.add(mvrEndSec);
    }
    if (inOutRange?.inSec !== null && inOutRange?.inSec !== undefined) dragTargetsSet.add(inOutRange.inSec);
    if (inOutRange?.outSec !== null && inOutRange?.outSec !== undefined) dragTargetsSet.add(inOutRange.outSec);
    (project.customLapMarkersSec ?? []).forEach((m) => dragTargetsSet.add(introDur + m));
    (project.beatSync?.dropTimesSec ?? []).forEach((b) => dragTargetsSet.add(introDur + b));
    const dragTargets = Array.from(dragTargetsSet);

    let moved = false;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    const label = cardKind === 'mvr' ? 'MVR Card' : 'Outro Card';

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!moved) {
        moved = true;
        suppressClickRef.current = true;
        setActiveDragKey(`card:${cardKind}`);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }

      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);

      let candidateStart = Math.max(0, initialStartSec + deltaSec);
      const snapStart = snapWithTargets(candidateStart, dragTargets);
      const snapEnd = snapWithTargets(candidateStart + durationSec, dragTargets);
      let guide: number | null = null;
      if (snapStart.snappedTo !== null) {
        candidateStart = Math.max(0, snapStart.sec);
        guide = snapStart.snappedTo;
      } else if (snapEnd.snappedTo !== null) {
        candidateStart = Math.max(0, snapEnd.sec - durationSec);
        guide = snapEnd.snappedTo;
      }

      const quantize = (v: number) =>
        pxPerSecRef.current >= 240
          ? Number((Math.round(v * 30) / 30).toFixed(3))
          : Number(v.toFixed(2));
      const nextStart = quantize(candidateStart);
      setSnapGuideSec(guide);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `Move · ${label}`,
        detail: `${formatSmpteTimecode(nextStart)} → ${formatSmpteTimecode(nextStart + durationSec)}`,
      });
      onMoveCard(cardKind, nextStart);
    };

    const onUp = () => {
      if (moved) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Edge-trim duration helper for V1 Intro (right edge), MVR (left & right), and Outro (left & right)
  const startCardDurationTrim = (
    e: React.MouseEvent,
    cardKind: 'intro' | 'mvr' | 'outro',
    initialDurSec: number,
    minDurSec: number,
    maxDurSec: number,
    edge: 'left' | 'right' = 'right',
    initialStartSec = 0
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (project.trackMeta.v1Locked) return;

    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    setActiveDragKey(`card:${cardKind}`);
    suppressClickRef.current = true;

    const titleMap = {
      intro: 'Intro Duration',
      mvr: edge === 'left' ? 'Trim Start · MVR Card' : 'Trim End · MVR Card',
      outro: edge === 'left' ? 'Trim Start · Outro Card' : 'Trim End · Outro Card',
    };

    const onMove = (ev: PointerEvent) => {
      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);

      if (edge === 'left' && cardKind !== 'intro' && onMoveCard) {
        const endSec = initialStartSec + initialDurSec;
        const minStart = Math.max(0, endSec - maxDurSec);
        const maxStart = Math.max(0, endSec - minDurSec);
        const rawStart = Math.max(minStart, Math.min(maxStart, initialStartSec + deltaSec));
        const snapped = applySnapWithGuide(rawStart);
        const nextStart = Number(
          Math.max(minStart, Math.min(maxStart, snapped.sec)).toFixed(2)
        );
        const nextDur = Number(
          Math.max(minDurSec, Math.min(maxDurSec, endSec - nextStart)).toFixed(1)
        );
        setSnapGuideSec(snapped.snappedTo);
        onMoveCard(cardKind, nextStart, nextDur);
        const diff = nextDur - initialDurSec;
        setLiveDragHud({
          x: ev.clientX,
          y: ev.clientY,
          title: titleMap[cardKind],
          detail: `${nextDur.toFixed(1)}s (${diff >= 0 ? '+' : ''}${diff.toFixed(1)}s)`,
        });
        return;
      }

      const rawDur = Math.max(minDurSec, Math.min(maxDurSec, initialDurSec + deltaSec));
      const snappedEnd = applySnapWithGuide(initialStartSec + rawDur);
      const nextDur = Number(
        Math.max(
          minDurSec,
          Math.min(maxDurSec, snappedEnd.sec - initialStartSec)
        ).toFixed(1)
      );
      setSnapGuideSec(snappedEnd.snappedTo);
      if (cardKind === 'intro') onResizeIntroDuration?.(nextDur);
      else if (cardKind === 'mvr') onResizeMvrDuration?.(nextDur);
      else onResizeOutroDuration?.(nextDur);

      const diff = nextDur - initialDurSec;
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: titleMap[cardKind],
        detail: `${nextDur.toFixed(1)}s (${diff >= 0 ? '+' : ''}${diff.toFixed(1)}s)`,
      });
    };

    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.requestAnimationFrame(() => {
        suppressClickRef.current = false;
      });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Transition Bowtie Edge Resize
  const startTransitionResize = (
    e: React.MouseEvent,
    clipId: string,
    edge: 'left' | 'right',
    initialDurSec: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (project.trackMeta.v1Locked) return;
    const startX = e.clientX;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const deltaSec = ((ev.clientX - startX) / Math.max(0.05, pxPerSecRef.current)) * (edge === 'left' ? -2 : 2);
      const nextDur = Math.max(0.2, Math.min(2.5, initialDurSec + deltaSec));
      onResizeTransition(clipId, Number(nextDur.toFixed(2)));
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: 'Transition Duration',
        detail: `${nextDur.toFixed(2)}s (${Math.round(nextDur * 30)}f)`,
      });
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setLiveDragHud(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag-to-Move horizontally in time (plus vertical lane dragging for stacked layers!)
  const startItemMove = (
    e: React.MouseEvent,
    kind: MovableTrackItemKind,
    id: string,
    label: string,
    initialStart: number,
    initialEnd: number,
    initialLane?: number
  ) => {
    if (e.button !== 0) return;
    if (activeTool === 'razor' || activeTool === 'zoom' || activeTool === 'hand') return;
    if (kind === 'tracker' && project.trackMeta.v2Locked) return;
    if ((kind === 'text' || kind === 'graphic' || kind === 'sponsor') && project.trackMeta.v3Locked) return;
    if (kind === 'overlayVideo' && project.trackMeta.v1Locked) return;
    if ((kind === 'music' || kind === 'extraAudio') && project.audio.a2Locked) return;

    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const span = Math.max(0.25, initialEnd - initialStart);
    const isFullTimelineCoord = kind === 'extraAudio' || kind === 'music';
    const maxBound = Math.max(isFullTimelineCoord ? fullTimelineSec : totalDurationSec, initialEnd);
    const offsetForSnap = isFullTimelineCoord ? 0 : introDur;
    const isFullLengthItem = span >= maxBound - 0.5;
    let moved = false;
    let lastAppliedStart = initialStart;
    let lastAppliedLane = initialLane;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.abs(dx) < 3 && (initialLane === undefined || Math.abs(dy) < 8)) return;
      if (!moved) {
        moved = true;
        suppressClickRef.current = true;
        setActiveDragKey(`${kind}:${id}`);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }

      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const rawDelta = (dx + scrollDelta) / Math.max(0.05, pxPerSecRef.current);

      // Prevent full-length items (e.g. newly added Music) from being locked at 0s!
      const maxStartAllowed = isFullLengthItem
        ? Math.max(0, maxBound - 0.5)
        : Math.max(0, maxBound - span);
      let candidateStart = Math.max(0, Math.min(maxStartAllowed, initialStart + rawDelta));

      // Magnetic snap either start edge or end edge to playhead/cuts/markers
      const snapStart = applySnapWithGuide(candidateStart + offsetForSnap);
      const snapEnd = applySnapWithGuide(candidateStart + span + offsetForSnap);
      let guide: number | null = null;
      if (snapStart.snappedTo !== null) {
        candidateStart = Math.max(0, Math.min(maxStartAllowed, snapStart.sec - offsetForSnap));
        guide = snapStart.snappedTo;
      } else if (!isFullLengthItem && snapEnd.snappedTo !== null) {
        candidateStart = Math.max(0, Math.min(maxStartAllowed, snapEnd.sec - offsetForSnap - span));
        guide = snapEnd.snappedTo;
      }

      const quantize = (val: number) =>
        pxPerSecRef.current >= 240
          ? Number((Math.round(val * 30) / 30).toFixed(3))
          : Number(val.toFixed(2));
      const s = quantize(candidateStart);
      const en = quantize(isFullLengthItem ? Math.min(maxBound, Math.max(s + 0.5, s + span)) : s + span);
      const stepDelta = Number((s - lastAppliedStart).toFixed(3));
      const nextLane =
        initialLane !== undefined
          ? Math.max(0, Math.min(5, initialLane + Math.round(dy / 25)))
          : undefined;

      if (Math.abs(stepDelta) < 0.001 && nextLane === lastAppliedLane) return;
      lastAppliedStart = s;
      lastAppliedLane = nextLane;

      setSnapGuideSec(guide);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `Move · ${label}${nextLane !== undefined ? ` (Lane ${nextLane + 1})` : ''}`,
        detail: `${formatSmpteTimecode(s + offsetForSnap)} → ${formatSmpteTimecode(en + offsetForSnap)}`,
      });

      if (onMoveItem) {
        onMoveItem(kind, id, s, en, stepDelta, nextLane);
      } else {
        if (kind === 'tracker') onTrimTracker(id, s, en);
        else if (kind === 'text') onTrimText(id, s, en);
        else if (kind === 'graphic') onTrimGraphic(id, s, en);
        else if (kind === 'sponsor') onTrimSponsor?.(id, s, en);
        else if (kind === 'overlayVideo') onTrimOverlayVideo(id, s, en);
        else if (kind === 'music') onTrimMusic?.(s, en, 0);
        else onTrimExtraAudio(id, s, en, 0);
      }
    };

    const onUp = () => {
      if (moved) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Edge-trim helper for ALL non-V1 track items with magnetic snapping & live delta HUD
  const startItemTrim = (
    e: React.MouseEvent,
    kind: MovableTrackItemKind,
    id: string,
    label: string,
    edge: 'left' | 'right',
    initialStart: number,
    initialEnd: number
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (kind === 'tracker' && project.trackMeta.v2Locked) return;
    if ((kind === 'text' || kind === 'graphic' || kind === 'sponsor') && project.trackMeta.v3Locked) return;
    if (kind === 'overlayVideo' && project.trackMeta.v1Locked) return;
    if ((kind === 'music' || kind === 'extraAudio') && project.audio.a2Locked) return;

    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const minSpan = kind === 'sponsor' ? 0.5 : 0.25;
    const isFullTimelineCoord = kind === 'extraAudio' || kind === 'music';
    const maxBound = isFullTimelineCoord ? fullTimelineSec : totalDurationSec;
    const offsetForSnap = isFullTimelineCoord ? 0 : introDur;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    setActiveDragKey(`${kind}:${id}`);
    suppressClickRef.current = true;

    const onMove = (ev: PointerEvent) => {
      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);
      const quantize = (val: number) =>
        pxPerSecRef.current >= 240
          ? Number((Math.round(val * 30) / 30).toFixed(3))
          : Number(val.toFixed(2));
      let nextStart = initialStart;
      let nextEnd = initialEnd;
      let guide: number | null = null;

      if (edge === 'left') {
        const raw = Math.max(0, Math.min(initialEnd - minSpan, initialStart + deltaSec));
        const snapped = applySnapWithGuide(raw + offsetForSnap);
        guide = snapped.snappedTo;
        nextStart = Math.max(0, Math.min(initialEnd - minSpan, snapped.sec - offsetForSnap));
      } else {
        const raw = Math.max(
          initialStart + minSpan,
          Math.min(Math.max(initialEnd, maxBound), initialEnd + deltaSec)
        );
        const snapped = applySnapWithGuide(raw + offsetForSnap);
        guide = snapped.snappedTo;
        nextEnd = Math.max(
          initialStart + minSpan,
          Math.min(Math.max(initialEnd, maxBound), snapped.sec - offsetForSnap)
        );
      }

      const s = quantize(nextStart);
      const en = quantize(nextEnd);
      const startDelta = edge === 'left' ? s - initialStart : 0;
      const diff = edge === 'left' ? s - initialStart : en - initialEnd;

      setSnapGuideSec(guide);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `${edge === 'left' ? 'Trim Start' : 'Trim End'} · ${label}`,
        detail: `${(en - s).toFixed(2)}s (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}s)`,
      });

      if (kind === 'tracker') onTrimTracker(id, s, en);
      else if (kind === 'text') onTrimText(id, s, en);
      else if (kind === 'graphic') onTrimGraphic(id, s, en);
      else if (kind === 'sponsor') onTrimSponsor?.(id, s, en);
      else if (kind === 'overlayVideo') onTrimOverlayVideo(id, s, en);
      else if (kind === 'music') onTrimMusic?.(s, en, startDelta);
      else onTrimExtraAudio(id, s, en, startDelta);
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.requestAnimationFrame(() => {
        suppressClickRef.current = false;
      });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag-to-move OR edge-trim Climb/Sprint Segments directly on the timeline ruler
  const startSegmentInteraction = (
    e: React.MouseEvent,
    seg: SegmentZone,
    mode: 'move' | 'left' | 'right'
  ) => {
    if (e.button !== 0 || !onUpdateSegment) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const initStart = seg.startTimeSec;
    const initEnd = seg.endTimeSec;
    const span = Math.max(1, initEnd - initStart);
    const maxBound = Math.max(totalDurationSec, initEnd);
    let moved = false;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!moved) {
        moved = true;
        suppressClickRef.current = true;
        setActiveDragKey(`segment:${seg.id}`);
        document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
        document.body.style.userSelect = 'none';
      }
      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);

      let nextStart = initStart;
      let nextEnd = initEnd;
      let guide: number | null = null;
      if (mode === 'move') {
        const raw = Math.max(0, Math.min(Math.max(0, maxBound - span), initStart + deltaSec));
        const snapped = applySnapWithGuide(raw + introDur);
        guide = snapped.snappedTo;
        nextStart = Math.max(0, Math.min(Math.max(0, maxBound - span), snapped.sec - introDur));
        nextEnd = nextStart + span;
      } else if (mode === 'left') {
        const raw = Math.max(0, Math.min(initEnd - 1, initStart + deltaSec));
        const snapped = applySnapWithGuide(raw + introDur);
        guide = snapped.snappedTo;
        nextStart = Math.max(0, Math.min(initEnd - 1, snapped.sec - introDur));
      } else {
        const raw = Math.max(initStart + 1, Math.min(maxBound, initEnd + deltaSec));
        const snapped = applySnapWithGuide(raw + introDur);
        guide = snapped.snappedTo;
        nextEnd = Math.max(initStart + 1, Math.min(maxBound, snapped.sec - introDur));
      }

      const s = Number(nextStart.toFixed(2));
      const en = Number(nextEnd.toFixed(2));
      setSnapGuideSec(guide);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `${mode === 'move' ? 'Move' : 'Trim'} Segment · ${seg.name}`,
        detail: `${s.toFixed(1)}s → ${en.toFixed(1)}s (${(en - s).toFixed(1)}s)`,
      });
      onUpdateSegment(seg.id, { startTimeSec: s, endTimeSec: en });
    };

    const onUp = () => {
      if (moved) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag-to-move Green Sequence Markers (M1, M2, ...) horizontally along the ruler
  const startMarkerDrag = (e: React.MouseEvent, markerIdx: number, initialRideSec: number) => {
    if (e.button !== 0 || !onMoveMarker) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    let moved = false;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!moved) {
        moved = true;
        suppressClickRef.current = true;
        setActiveDragKey(`marker:${markerIdx}`);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }
      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);
      const raw = Math.max(0, Math.min(totalDurationSec, initialRideSec + deltaSec));
      const snapped = applySnapWithGuide(raw + introDur);
      const nextSec = Number(Math.max(0, Math.min(totalDurationSec, snapped.sec - introDur)).toFixed(2));
      setSnapGuideSec(snapped.snappedTo);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `Move Marker M${markerIdx + 1}`,
        detail: formatSmpteTimecode(introDur + nextSec),
      });
      onMoveMarker(markerIdx, nextSec);
    };

    const onUp = () => {
      if (moved) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag-to-move OR edge-trim HUD Fade Ranges on Track T1
  const startHudFadeInteraction = (
    e: React.MouseEvent,
    fr: HudFadeRange,
    mode: 'move' | 'left' | 'right'
  ) => {
    if (e.button !== 0 || !onUpdateHudFadeRange) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initialScrollLeft = tracksScrollRef.current?.scrollLeft ?? 0;
    const initStart = fr.startTimeSec;
    const initEnd = fr.endTimeSec;
    const span = Math.max(0.5, initEnd - initStart);
    const maxBound = Math.max(totalDurationSec, initEnd);
    let moved = false;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!moved) {
        moved = true;
        suppressClickRef.current = true;
        setActiveDragKey(`hudfade:${fr.id}`);
        document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
        document.body.style.userSelect = 'none';
      }
      autoScrollWhileDragging(ev.clientX);
      const scrollDelta = (tracksScrollRef.current?.scrollLeft ?? 0) - initialScrollLeft;
      const deltaSec = (ev.clientX - startX + scrollDelta) / Math.max(0.05, pxPerSecRef.current);

      let nextStart = initStart;
      let nextEnd = initEnd;
      let guide: number | null = null;
      if (mode === 'move') {
        const raw = Math.max(0, Math.min(Math.max(0, maxBound - span), initStart + deltaSec));
        const snapped = applySnapWithGuide(raw + introDur);
        guide = snapped.snappedTo;
        nextStart = Math.max(0, Math.min(Math.max(0, maxBound - span), snapped.sec - introDur));
        nextEnd = nextStart + span;
      } else if (mode === 'left') {
        const raw = Math.max(0, Math.min(initEnd - 0.5, initStart + deltaSec));
        const snapped = applySnapWithGuide(raw + introDur);
        guide = snapped.snappedTo;
        nextStart = Math.max(0, Math.min(initEnd - 0.5, snapped.sec - introDur));
      } else {
        const raw = Math.max(initStart + 0.5, Math.min(maxBound, initEnd + deltaSec));
        const snapped = applySnapWithGuide(raw + introDur);
        guide = snapped.snappedTo;
        nextEnd = Math.max(initStart + 0.5, Math.min(maxBound, snapped.sec - introDur));
      }

      const s = Number(nextStart.toFixed(2));
      const en = Number(nextEnd.toFixed(2));
      setSnapGuideSec(guide);
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: `${mode === 'move' ? 'Move' : 'Trim'} HUD Fade`,
        detail: `${s.toFixed(1)}s → ${en.toFixed(1)}s (${(en - s).toFixed(1)}s)`,
      });
      onUpdateHudFadeRange(fr.id, { startTimeSec: s, endTimeSec: en });
    };

    const onUp = () => {
      if (moved) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setActiveDragKey(null);
      setLiveDragHud(null);
      setSnapGuideSec(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag Synced Rear-Cam PiP horizontally on Track V+ to slide syncOffsetMs
  const startRearCamDrag = (e: React.MouseEvent, initialOffsetMs: number) => {
    if (e.button !== 0 || !onUpdateRearCamSync || project.trackMeta.v1Locked) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    let moved = false;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!moved) {
        moved = true;
        suppressClickRef.current = true;
        setActiveDragKey('rearcam');
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }
      autoScrollWhileDragging(ev.clientX);
      const deltaSec = (ev.clientX - startX) / Math.max(0.05, pxPerSecRef.current);
      const nextMs = Math.max(-600_000, Math.min(600_000, Math.round((initialOffsetMs + deltaSec * 1000) / 50) * 50));
      setLiveDragHud({
        x: ev.clientX,
        y: ev.clientY,
        title: 'Rear-Cam PiP Sync',
        detail: `${nextMs >= 0 ? '+' : ''}${(nextMs / 1000).toFixed(2)}s`,
      });
      onUpdateRearCamSync(nextMs);
    };

    const onUp = () => {
      if (moved) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
      setActiveDragKey(null);
      setLiveDragHud(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Click-to-split helper when Razor Tool (C) is active
  const handleItemRazorClick = (
    e: React.MouseEvent<HTMLElement>,
    kind: MovableTrackItemKind,
    id: string,
    itemStartSec: number
  ): boolean => {
    if (activeTool !== 'razor' || !onSplitItemAt) return false;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const offsetSec = (e.clientX - rect.left) / Math.max(0.05, pxPerSec);
    const isFullCoord = kind === 'extraAudio' || kind === 'music';
    const rawFull = (isFullCoord ? 0 : introDur) + itemStartSec + offsetSec;
    const { sec: snappedFull } = applySnapWithGuide(rawFull);
    const splitSec = isFullCoord ? snappedFull : Math.max(0, snappedFull - introDur);
    onSplitItemAt(kind, id, Number(splitSec.toFixed(3)));
    return true;
  };

  // Premiere Pro Bottom Zoom-Scrollbar Drag (Pan center, Zoom left/right circles)
  const startZoomBarInteraction = (e: React.MouseEvent, mode: 'pan' | 'left' | 'right') => {
    e.preventDefault();
    e.stopPropagation();
    const bar = zoomBarRef.current;
    const scroller = tracksScrollRef.current;
    if (!bar || !scroller) return;

    const barWidth = Math.max(80, bar.clientWidth);
    const startX = e.clientX;
    const startScrollLeft = scroller.scrollLeft;
    const startPx = pxPerSecRef.current;
    const totalW = Math.max(scroller.clientWidth, trackWidth);
    const startRatioLeft = startScrollLeft / totalW;
    const startRatioWidth = Math.min(1, scroller.clientWidth / totalW);

    const onMove = (ev: MouseEvent) => {
      const dxRatio = (ev.clientX - startX) / barWidth;
      if (mode === 'pan') {
        const nextLeftRatio = Math.max(0, Math.min(1 - startRatioWidth, startRatioLeft + dxRatio));
        scroller.scrollLeft = nextLeftRatio * totalW;
      } else if (mode === 'right') {
        const nextWidthRatio = Math.max(0.015, Math.min(1 - startRatioLeft, startRatioWidth + dxRatio));
        const scale = startRatioWidth / nextWidthRatio;
        const nextPx = Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, startPx * scale));
        const anchorSec = startScrollLeft / Math.max(0.05, startPx);
        pendingScrollLeftRef.current = Math.max(0, anchorSec * nextPx);
        setPxPerSec(Number(nextPx.toFixed(3)));
      } else {
        const clampedDx = Math.max(-startRatioLeft, Math.min(startRatioWidth - 0.015, dxRatio));
        const nextWidthRatio = Math.max(0.015, startRatioWidth - clampedDx);
        const scale = startRatioWidth / nextWidthRatio;
        const nextPx = Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, startPx * scale));
        const rightEdgeSec = (startScrollLeft + scroller.clientWidth) / Math.max(0.05, startPx);
        pendingScrollLeftRef.current = Math.max(0, rightEdgeSec * nextPx - scroller.clientWidth);
        setPxPerSec(Number(nextPx.toFixed(3)));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Compute stacked sub-lanes cleanly
  const graphicOverlays = project.graphicOverlays ?? [];
  const overlayVideos = project.overlayVideoClips ?? [];
  const extraAudios = project.extraAudioClips ?? [];

  const v3GraphicRows = useMemo(() => {
    let maxLane = 0;
    graphicOverlays.forEach((g) => {
      if (g.lane > maxLane) maxLane = g.lane;
    });
    const hasText =
      project.textOverlays.length > 0 ||
      (project.hud.showSponsorPopups && (project.sponsorPopups?.length ?? 0) > 0);
    const hasGraphics = graphicOverlays.length > 0;
    if (!hasGraphics) return 1;
    return (hasText ? 1 : 0) + maxLane + 1;
  }, [graphicOverlays, project.textOverlays.length, project.hud.showSponsorPopups, project.sponsorPopups]);

  const trackerLaneMap = useMemo(() => {
    const laneEnds: number[] = [];
    const map = new Map<string, number>();
    const sorted = [...project.riderTrackers].sort((a, b) => a.startTimeSec - b.startTimeSec);
    for (const tr of sorted) {
      let assigned = laneEnds.findIndex((endT) => endT <= tr.startTimeSec + 0.05);
      if (assigned === -1) {
        assigned = laneEnds.length;
        laneEnds.push(tr.endTimeSec);
      } else {
        laneEnds[assigned] = tr.endTimeSec;
      }
      map.set(tr.id, assigned);
    }
    return { map, rowCount: Math.max(1, laneEnds.length) };
  }, [project.riderTrackers]);

  const voVideoRowCount = useMemo(() => {
    let maxLane = -1;
    overlayVideos.forEach((ov) => {
      if (ov.lane > maxLane) maxLane = ov.lane;
    });
    const hasRear = Boolean(project.rearCam?.enabled);
    if (maxLane < 0 && !hasRear) return 0;
    return (maxLane >= 0 ? maxLane + 1 : 0) + (hasRear ? 1 : 0);
  }, [overlayVideos, project.rearCam?.enabled]);

  const extraAudioRowCount = useMemo(() => {
    if (extraAudios.length === 0) return 0;
    let maxLane = 0;
    extraAudios.forEach((ea) => {
      if (ea.lane > maxLane) maxLane = ea.lane;
    });
    return maxLane + 1;
  }, [extraAudios]);

  const v3RowHeight = v3GraphicRows === 1 ? 34 : v3GraphicRows * 25 + 6;
  const v2RowHeight = trackerLaneMap.rowCount === 1 ? 34 : trackerLaneMap.rowCount * 25 + 6;
  const voRowHeight = voVideoRowCount === 0 ? 0 : Math.max(32, voVideoRowCount * 25 + 6);
  const hasPrimaryMusic = Boolean(project.audio.musicName);
  const a2RowHeight =
    extraAudioRowCount === 0
      ? 34
      : (hasPrimaryMusic ? 32 : 6) + extraAudioRowCount * 26 + 4;

  // Virtualized high-res SVG paths for T1 Telemetry Sync Curve
  const telemetryPaths = useMemo(() => {
    const h = 34;
    const totalW = Math.max(200, totalDurationSec * pxPerSec);
    const visStartPx = Math.max(0, viewportMetrics.scrollLeft - introOffsetPx - 120);
    const visEndPx = Math.min(
      totalW,
      viewportMetrics.scrollLeft - introOffsetPx + viewportMetrics.width + 120
    );
    const spanPx = Math.max(1, visEndPx - visStartPx);
    const steps = Math.min(480, Math.max(96, Math.round(spanPx / 3)));
    const maxSpeed = Math.max(40, ride.summary.maxSpeedKph);
    const minEle = ride.bounds.minEle;
    const spanEle = Math.max(20, ride.bounds.maxEle - minEle);
    const sampleCount = ride.samples.length;

    let speedD = '';
    let eleD = '';
    if (sampleCount > 0 && visEndPx > visStartPx) {
      for (let i = 0; i <= steps; i++) {
        const localX = (i / steps) * spanPx;
        const absPx = visStartPx + localX;
        const t = absPx / Math.max(0.05, pxPerSec);
        const rTime = Math.max(0, Math.min(ride.summary.durationSec, t + project.syncOffsetMs / 1000));
        const exactIdx =
          (rTime / Math.max(1, ride.summary.durationSec)) * Math.max(0, sampleCount - 1);
        const i0 = Math.min(sampleCount - 1, Math.max(0, Math.floor(exactIdx)));
        const i1 = Math.min(sampleCount - 1, i0 + 1);
        const frac = exactIdx - i0;
        const s0 = ride.samples[i0];
        const s1 = ride.samples[i1];
        const spd = s0.speedKph + (s1.speedKph - s0.speedKph) * frac;
        const ele = s0.elevationM + (s1.elevationM - s0.elevationM) * frac;
        const sy = h - 4 - (spd / maxSpeed) * (h - 7);
        const ey = h - 4 - ((ele - minEle) / spanEle) * (h - 7);
        speedD += `${i === 0 ? 'M' : 'L'}${localX.toFixed(1)},${sy.toFixed(1)} `;
        eleD += `${i === 0 ? 'M' : 'L'}${localX.toFixed(1)},${ey.toFixed(1)} `;
      }
    }
    return { speedD, eleD, offsetPx: visStartPx, w: Math.max(2, spanPx), h };
  }, [
    ride,
    totalDurationSec,
    pxPerSec,
    project.syncOffsetMs,
    viewportMetrics.scrollLeft,
    viewportMetrics.width,
    introOffsetPx,
  ]);

  // Adaptive virtualized SMPTE ruler ticks
  const tickStep =
    pxPerSec >= 600
      ? 1 / 6
      : pxPerSec >= 270
      ? 1 / 3
      : pxPerSec >= 140
      ? 0.5
      : pxPerSec >= 75
      ? 1
      : pxPerSec >= 35
      ? 2
      : pxPerSec >= 15
      ? 5
      : pxPerSec >= 7
      ? 10
      : pxPerSec >= 2.5
      ? 30
      : pxPerSec >= 0.8
      ? 60
      : pxPerSec >= 0.25
      ? 180
      : 600;

  const subTickCount = 5;
  const visibleStartSec = Math.max(0, (viewportMetrics.scrollLeft - 140) / Math.max(0.05, pxPerSec));
  const visibleEndSec = Math.min(
    Math.max(tickStep * 2, Math.ceil(fullTimelineSec) + tickStep),
    (viewportMetrics.scrollLeft + viewportMetrics.width + 180) / Math.max(0.05, pxPerSec)
  );

  const ticks = useMemo(() => {
    const out: number[] = [];
    const firstIdx = Math.max(0, Math.floor(visibleStartSec / tickStep));
    const lastIdx = Math.ceil(visibleEndSec / tickStep);
    for (let idx = firstIdx; idx <= lastIdx && out.length < 240; idx++) {
      out.push(Number((idx * tickStep).toFixed(4)));
    }
    return out;
  }, [visibleStartSec, visibleEndSec, tickStep]);

  const frameGridSecs = useMemo(() => {
    if (pxPerSec < 240) return [];
    const frameStep = pxPerSec >= 420 ? 1 / 30 : 2 / 30;
    const out: number[] = [];
    const firstIdx = Math.max(0, Math.floor(visibleStartSec / frameStep));
    const lastIdx = Math.ceil(visibleEndSec / frameStep);
    for (let idx = firstIdx; idx <= lastIdx && out.length < 220; idx++) {
      out.push(idx * frameStep);
    }
    return out;
  }, [pxPerSec, visibleStartSec, visibleEndSec]);

  // Bottom Premiere Pro Zoom Scrollbar Thumb Geometry
  const scrollThumbLeftPct = Math.max(
    0,
    Math.min(92, (viewportMetrics.scrollLeft / Math.max(1, trackWidth)) * 100)
  );
  const scrollThumbWidthPct = Math.max(
    6,
    Math.min(100 - scrollThumbLeftPct, (viewportMetrics.width / Math.max(1, trackWidth)) * 100)
  );

  // Authentic Premiere Pro Stereo Audio VU Meter Bar Levels (L & R with subtle stereo variance)
  const vuLeftPct = Math.min(100, Math.round(audioLevel01 * 100));
  const vuRightPct = Math.min(100, Math.round(Math.min(1, audioLevel01 * 0.94 + (audioLevel01 > 0.04 ? 0.03 : 0)) * 100));

  const isRippleHighlight = activeTool === 'ripple' || activeTool === 'rate';

  return (
    <section
      onClick={() => {
        if (openAddMenu) setOpenAddMenu(null);
      }}
      style={{ height: `${panelHeight}px` }}
      className="relative flex shrink-0 flex-col border-t border-[#2D2D32] bg-[#1D1D1F] select-none"
    >
      {/* PREMIERE PRO RESIZABLE TOP SPLITTER HANDLE */}
      <div
        onMouseDown={handleResizePanelMouseDown}
        title="Drag up or down to resize Timeline Panel height"
        className="group absolute -top-[3px] inset-x-0 z-40 h-[6px] cursor-ns-resize flex items-center justify-center"
      >
        <div className="h-[2px] w-full bg-transparent group-hover:bg-[#3892F3] transition-colors" />
      </div>

      {/* HIDDEN MULTI-FILE INPUTS */}
      <input
        ref={graphicFilesRef}
        type="file"
        accept="image/*,.png,.jpg,.jpeg,.webp,.svg"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddGraphicFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={mainVideoFilesRef}
        type="file"
        accept="video/*,.mp4,.mov,.mkv,.webm,.avi,.mts,.m2ts,.insv,.360"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportVideoFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={overlayVideoFilesRef}
        type="file"
        accept="video/*,.mp4,.mov,.mkv,.webm,.avi,.mts,.m2ts,.insv,.360"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddOverlayVideoFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={rearCamFileRef}
        type="file"
        accept="video/*,.mp4,.mov,.mkv,.webm,.avi,.mts,.m2ts,.insv,.360"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportRearCamFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={musicFileRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            onImportMusicFile(files[0]);
            if (files.length > 1) {
              onAddExtraAudioFiles(files.slice(1));
            }
          }
          e.target.value = '';
        }}
      />
      <input
        ref={extraAudioFilesRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddExtraAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={ghostFitFileRef}
        type="file"
        accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportGhostFitFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={groupFitFilesRef}
        type="file"
        accept=".fit,.fitt,.gpx,.tcx,.FIT,.FITT,.GPX,.TCX"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddGroupFitFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* PREMIERE PRO TOP SEQUENCE & EDIT TOOLBAR */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#2D2D32] bg-[#1F1F23] px-2">
        {/* Left: Active Sequence Tab + Signature Cobalt SMPTE Timecode */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-8 items-center gap-1.5 border-r border-[#2D2D32] bg-[#25252A] px-3 text-[11px] font-semibold text-[#E8E8ED]">
            <span className="h-2 w-2 shrink-0 rounded-[2px] bg-[#2680EB]" />
            {editingSeqName ? (
              <input
                autoFocus
                value={seqNameDraft}
                onChange={(e) => setSeqNameDraft(e.target.value)}
                onBlur={() => {
                  if (seqNameDraft.trim() && seqNameDraft.trim() !== project.name) {
                    onRenameSession(seqNameDraft.trim());
                  }
                  setEditingSeqName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (seqNameDraft.trim() && seqNameDraft.trim() !== project.name) {
                      onRenameSession(seqNameDraft.trim());
                    }
                    setEditingSeqName(false);
                  } else if (e.key === 'Escape') {
                    setSeqNameDraft(project.name);
                    setEditingSeqName(false);
                  }
                }}
                className="w-[180px] rounded border border-[#3892F3] bg-[#16161A] px-1.5 py-0.5 text-[11px] font-semibold text-white focus:outline-none"
              />
            ) : (
              <button
                onClick={() => {
                  setSeqNameDraft(project.name);
                  setEditingSeqName(true);
                }}
                title="Click to rename sequence"
                className="group flex items-center gap-1.5 max-w-[200px] hover:text-white"
              >
                <span className="truncate">{project.name}</span>
                <Pencil className="h-2.5 w-2.5 shrink-0 text-[#7A7A85] group-hover:text-[#5AA9FF]" />
              </button>
            )}
            <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#3892F3]" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono-tabular text-[13px] font-semibold tracking-tight text-[#3892F3]">
              {formatSmpteTimecode(playheadSec, 30)}
            </span>
            <span className="font-mono-tabular text-[10px] text-[#7A7A85]">
              / {formatSmpteTimecode(fullTimelineSec, 30)}
            </span>
          </div>
        </div>

        {/* Center/Right: Authentic Premiere Pro Edit Actions (Q / Ctrl+K / W / I / O / Snap / Link / Marker / Transitions) */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {/* Ripple Trim Start (Q), Add Edit / Razor (Ctrl+K), Ripple Trim End (W) */}
          {onClipStartAtPlayhead && (
            <button
              onClick={onClipStartAtPlayhead}
              title="Ripple Trim Start to Playhead (Q or [)"
              className="flex h-6 items-center gap-1 rounded px-2 text-[10.5px] font-medium text-[#D4D4DC] hover:bg-white/[0.08] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span className="font-mono-tabular text-[10px] font-bold text-emerald-400">Q</span>
              <span className="hidden xl:inline">Trim Start</span>
            </button>
          )}
          {onSplitAtPlayhead && (
            <button
              onClick={onSplitAtPlayhead}
              title="Add Edit / Razor Split at Playhead (Ctrl+K)"
              className="flex h-6 items-center gap-1 rounded px-2 text-[10.5px] font-medium text-[#D4D4DC] hover:bg-white/[0.08] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Scissors className="h-3 w-3 text-[#F59E0B]" />
              <span className="hidden xl:inline">Split</span>
            </button>
          )}
          {onClipEndAtPlayhead && (
            <button
              onClick={onClipEndAtPlayhead}
              title="Ripple Trim End to Playhead (W or ])"
              className="flex h-6 items-center gap-1 rounded px-2 text-[10.5px] font-medium text-[#D4D4DC] hover:bg-white/[0.08] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span className="hidden xl:inline">Trim End</span>
              <span className="font-mono-tabular text-[10px] font-bold text-rose-400">W</span>
            </button>
          )}

          <div className="mx-0.5 h-4 w-[1px] bg-[#2F2F36] shrink-0" />

          {/* Mark In (I), Mark Out (O), Loop In-Out */}
          {onSetInOutRange && (
            <>
              <button
                onClick={() => {
                  const curOut = inOutRange?.outSec ?? null;
                  onSetInOutRange({
                    inSec: Number(playheadSec.toFixed(3)),
                    outSec: curOut !== null && curOut <= playheadSec ? null : curOut,
                  });
                }}
                title="Mark In (I)"
                className={`flex h-6 w-6 items-center justify-center rounded font-mono-tabular text-[11px] font-bold transition-colors shrink-0 ${
                  inOutRange?.inSec !== null && inOutRange?.inSec !== undefined
                    ? 'bg-[#2680EB]/25 text-[#78B7FF]'
                    : 'text-[#9A9AA6] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {'{'}
              </button>
              <button
                onClick={() => {
                  const curIn = inOutRange?.inSec ?? null;
                  onSetInOutRange({
                    inSec: curIn !== null && curIn >= playheadSec ? null : curIn,
                    outSec: Number(playheadSec.toFixed(3)),
                  });
                }}
                title="Mark Out (O)"
                className={`flex h-6 w-6 items-center justify-center rounded font-mono-tabular text-[11px] font-bold transition-colors shrink-0 ${
                  inOutRange?.outSec !== null && inOutRange?.outSec !== undefined
                    ? 'bg-[#2680EB]/25 text-[#78B7FF]'
                    : 'text-[#9A9AA6] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {'}'}
              </button>
              {onToggleLoopInOut && (
                <button
                  onClick={onToggleLoopInOut}
                  title="Loop Playback (In–Out Work Area or Full Sequence)"
                  className={`flex h-6 w-6 items-center justify-center rounded transition-colors shrink-0 ${
                    loopInOut
                      ? 'bg-[#2680EB] text-white'
                      : 'text-[#9A9AA6] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <Repeat className="h-3 w-3" />
                </button>
              )}
              <div className="mx-0.5 h-4 w-[1px] bg-[#2F2F36] shrink-0" />
            </>
          )}

          <button
            onClick={onCopyClip}
            title="Copy Clip (Ctrl+C)"
            className="flex h-6 w-6 items-center justify-center rounded text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition-colors shrink-0"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            onClick={onPasteClip}
            disabled={!hasCopiedClip}
            title="Paste Clip (Ctrl+V)"
            className={`flex h-6 w-6 items-center justify-center rounded transition-colors shrink-0 ${
              hasCopiedClip
                ? 'text-[#78B7FF] hover:bg-[#2680EB]/25 hover:text-white'
                : 'text-[#5A5A64] opacity-45 cursor-not-allowed'
            }`}
          >
            <ClipboardPaste className="h-3 w-3" />
          </button>

          <div className="mx-0.5 h-4 w-[1px] bg-[#2F2F36] shrink-0" />

          <button
            onClick={() => setSnapEnabled((s) => !s)}
            title="Snap in Timeline (S)"
            className={`flex h-6 items-center gap-1 rounded px-2 text-[10.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              snapEnabled
                ? 'bg-[#2680EB]/25 text-[#5AA9FF]'
                : 'text-[#8E8E98] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Snap</span>
          </button>

          <button
            onClick={() => setLinkedSelection((l) => !l)}
            title="Linked Selection (V1 + A1)"
            className={`flex h-6 w-6 items-center justify-center rounded transition-colors shrink-0 ${
              linkedSelection
                ? 'bg-[#2680EB]/25 text-[#5AA9FF]'
                : 'text-[#8E8E98] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={onAddMarkerAtPlayhead}
            title="Add Sequence Marker at Playhead (M)"
            className="flex h-6 w-6 items-center justify-center rounded text-emerald-400 hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={onOpenTransitionsPanel}
            title="Open Transitions Browser"
            className="flex h-6 items-center gap-1 rounded bg-[#2680EB]/20 px-2 text-[10.5px] font-semibold text-[#78B7FF] hover:bg-[#2680EB] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Wand2 className="h-3 w-3" />
            <span className="hidden md:inline">Transitions</span>
          </button>

          <button
            onClick={handleFitSequence}
            title="Fit Sequence to Timeline View (\)"
            className="flex h-6 w-6 items-center justify-center rounded text-[#8E8E98] hover:bg-white/[0.08] hover:text-white shrink-0"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* MAIN PREMIERE PRO BODY: TOOLS PANEL | TRACK HEADERS | MULTI-TRACK LANES | MASTER AUDIO VU METER */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* AUTHENTIC PREMIERE PRO VERTICAL TOOLS DOCK (V B R C H T K Z) */}
        <div className="flex w-9 shrink-0 flex-col items-center justify-between border-r border-[#2D2D32] bg-[#1F1F23] py-1">
          <div className="flex flex-col items-center gap-0.5">
            {TOOL_ITEMS.map(({ id, label, keyHint, icon: Icon }) => {
              const active = activeTool === id;
              return (
                <button
                  key={id}
                  onClick={() => onSetTool(id)}
                  title={`${label} (${keyHint})`}
                  className={`relative flex h-[26px] w-[26px] items-center justify-center rounded-[3px] transition-colors ${
                    active
                      ? 'bg-[#2680EB] text-white'
                      : 'text-[#9A9AA6] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span
                    className={`pointer-events-none absolute right-[2px] bottom-[1px] font-mono-tabular text-[7px] font-bold leading-none ${
                      active ? 'text-white/90' : 'text-[#6A6A76]'
                    }`}
                  >
                    {keyHint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* PREMIERE PRO TRACK HEADERS COLUMN */}
        <div
          ref={headersScrollRef}
          className="flex w-[188px] shrink-0 flex-col overflow-y-hidden border-r border-[#2D2D32] bg-[#212126]"
        >
          {/* Ruler Header Corner */}
          <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#2D2D32] bg-[#1C1C20] px-2.5 text-[10px] font-medium text-[#8C8C96]">
            <span>Timeline</span>
            <span className="font-mono-tabular text-[9px] text-[#6E6E78]">30 fps</span>
          </div>

          {/* V3 Graphics & Text */}
          <div
            style={{ height: `${v3RowHeight}px` }}
            className="relative flex shrink-0 items-center justify-between border-b border-[#2B2B31] px-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('V3')}
                title="Target Track V3"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono-tabular text-[10px] font-bold transition-colors ${
                  targetedTracks.V3
                    ? 'bg-[#2680EB] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6] hover:text-white'
                }`}
              >
                V3
              </button>
              <span className="truncate text-[11px] text-[#C5C5CE]">Graphics</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenAddMenu((m) => (m === 'graphics' ? null : 'graphics'));
                }}
                title="Add text or stack graphic image/logo files on V3"
                className="flex h-4 w-4 items-center justify-center rounded-[2px] bg-[#A94B75]/35 text-pink-200 hover:bg-[#A94B75] hover:text-white transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
              <button
                onClick={() => onUpdateTrackMeta({ v3Locked: !project.trackMeta.v3Locked })}
                className="p-0.5 text-[#7A7A85] hover:text-white"
                title="Toggle Track Lock"
              >
                {project.trackMeta.v3Locked ? (
                  <Lock className="h-3 w-3 text-[#F59E0B]" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
              </button>
              <button
                onClick={() => onUpdateTrackMeta({ v3Visible: !project.trackMeta.v3Visible })}
                className="p-0.5 text-[#A1A1AA] hover:text-white"
                title="Toggle Track Output"
              >
                {project.trackMeta.v3Visible ? (
                  <Eye className="h-3 w-3" />
                ) : (
                  <EyeOff className="h-3 w-3 text-[#5A5A64]" />
                )}
              </button>
            </div>
            {openAddMenu === 'graphics' && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-2 top-full z-50 mt-0.5 w-48 rounded border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
              >
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    onQuickAddText();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                >
                  <Type className="h-3.5 w-3.5 text-pink-300" />
                  Add Text Graphic
                </button>
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    graphicFilesRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-pink-300" />
                  Stack Image / Logo File(s)
                </button>
              </div>
            )}
          </div>

          {/* V2 Rider Trackers */}
          <div
            style={{ height: `${v2RowHeight}px` }}
            className="flex shrink-0 items-center justify-between border-b border-[#2B2B31] px-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('V2')}
                title="Target Track V2"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono-tabular text-[10px] font-bold transition-colors ${
                  targetedTracks.V2
                    ? 'bg-[#2680EB] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6] hover:text-white'
                }`}
              >
                V2
              </button>
              <span className="truncate text-[11px] text-[#C5C5CE]">Trackers</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickAddTracker();
                }}
                title="Add 1-Keyframe Auto-Tracking Rider at playhead"
                className="flex h-4 w-4 items-center justify-center rounded-[2px] bg-amber-500/30 text-amber-200 hover:bg-amber-500 hover:text-[#111317] transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
              <button
                onClick={() => onUpdateTrackMeta({ v2Locked: !project.trackMeta.v2Locked })}
                className="p-0.5 text-[#7A7A85] hover:text-white"
                title="Toggle Track Lock"
              >
                {project.trackMeta.v2Locked ? (
                  <Lock className="h-3 w-3 text-[#F59E0B]" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
              </button>
              <button
                onClick={() => onUpdateTrackMeta({ v2Visible: !project.trackMeta.v2Visible })}
                className="p-0.5 text-[#A1A1AA] hover:text-white"
                title="Toggle Track Output"
              >
                {project.trackMeta.v2Visible ? (
                  <Eye className="h-3 w-3" />
                ) : (
                  <EyeOff className="h-3 w-3 text-[#5A5A64]" />
                )}
              </button>
            </div>
          </div>

          {/* VO Stacked Overlay Videos & Rear-Cam PiP */}
          {voRowHeight > 0 && (
            <div
              style={{ height: `${voRowHeight}px` }}
              className="flex shrink-0 items-center justify-between border-b border-[#2B2B31] bg-[#1E222B] px-2"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] bg-[#0EA5E9]/30 font-mono-tabular text-[9px] font-bold text-sky-200">
                  V+
                </span>
                <span className="truncate text-[11px] text-sky-200">Video Layers</span>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  overlayVideoFilesRef.current?.click();
                }}
                title="Stack Overlay / PiP Video"
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] bg-[#0EA5E9]/35 text-sky-100 hover:bg-[#0EA5E9] hover:text-white transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* V1 Primary Video Track (followed by Premiere Pro 2px Video/Audio Divider) */}
          <div className="relative flex h-[52px] shrink-0 items-center justify-between border-b-[2px] border-[#3C3C46] px-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('V1')}
                title="Target Track V1"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono-tabular text-[10px] font-bold transition-colors ${
                  targetedTracks.V1
                    ? 'bg-[#2680EB] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6] hover:text-white'
                }`}
              >
                V1
              </button>
              <span className="truncate text-[11px] font-medium text-[#E8E8ED]">Video 1</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenAddMenu((m) => (m === 'video' ? null : 'video'));
                }}
                title="Add video clips, overlay videos, or Rear-Cam PiP"
                className="flex h-4 w-4 items-center justify-center rounded-[2px] bg-[#2680EB]/35 text-sky-200 hover:bg-[#2680EB] hover:text-white transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
              <button
                onClick={() => onUpdateTrackMeta({ v1Locked: !project.trackMeta.v1Locked })}
                className="p-0.5 text-[#7A7A85] hover:text-white"
                title="Toggle Track Lock"
              >
                {project.trackMeta.v1Locked ? (
                  <Lock className="h-3 w-3 text-[#F59E0B]" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
              </button>
              <button
                onClick={() => onUpdateTrackMeta({ v1Visible: !project.trackMeta.v1Visible })}
                className="p-0.5 text-[#A1A1AA] hover:text-white"
                title="Toggle Track Output"
              >
                {project.trackMeta.v1Visible ? (
                  <Eye className="h-3 w-3" />
                ) : (
                  <EyeOff className="h-3 w-3 text-[#5A5A64]" />
                )}
              </button>
            </div>
            {openAddMenu === 'video' && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-2 bottom-full z-50 mb-0.5 w-56 rounded border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
              >
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    overlayVideoFilesRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-100 hover:bg-white/10"
                >
                  <Layers className="h-3.5 w-3.5 text-sky-400" />
                  Stack Overlay / PiP Video(s)
                </button>
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    mainVideoFilesRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                >
                  <Film className="h-3.5 w-3.5 text-[#3B82F6]" />
                  Append Video Clip(s) to V1
                </button>
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    rearCamFileRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                >
                  <Camera className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Synced Rear-Cam PiP Clip
                </button>
              </div>
            )}
          </div>

          {/* A1 Camera Audio */}
          <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#2B2B31] px-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('A1')}
                title="Target Track A1"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono-tabular text-[10px] font-bold transition-colors ${
                  targetedTracks.A1
                    ? 'bg-[#2680EB] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6] hover:text-white'
                }`}
              >
                A1
              </button>
              <span className="truncate text-[11px] text-[#C5C5CE]">Audio 1</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => onUpdateAudio({ a1Muted: !project.audio.a1Muted })}
                className={`flex h-4 w-4 items-center justify-center rounded-[2px] text-[9px] font-bold transition-colors ${
                  project.audio.a1Muted
                    ? 'bg-[#3892F3] text-white'
                    : 'bg-[#2B2B32] text-[#8E8E98] hover:text-white'
                }`}
                title="Mute Track A1"
              >
                M
              </button>
              <button
                onClick={() => onUpdateAudio({ a1Solo: !project.audio.a1Solo })}
                className={`flex h-4 w-4 items-center justify-center rounded-[2px] text-[9px] font-bold transition-colors ${
                  project.audio.a1Solo
                    ? 'bg-[#EAB308] text-[#111317]'
                    : 'bg-[#2B2B32] text-[#8E8E98] hover:text-white'
                }`}
                title="Solo Track A1"
              >
                S
              </button>
            </div>
          </div>

          {/* A2 Music + Stacked Extra Audio Layers */}
          <div
            style={{ height: `${a2RowHeight}px` }}
            className="relative flex shrink-0 items-center justify-between border-b border-[#2B2B31] px-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('A2')}
                title="Target Track A2"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono-tabular text-[10px] font-bold transition-colors ${
                  targetedTracks.A2
                    ? 'bg-[#2680EB] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6] hover:text-white'
                }`}
              >
                A2
              </button>
              <span className="truncate text-[11px] text-[#C5C5CE]">
                {extraAudios.length > 0 ? `Audio (${extraAudios.length + 1})` : 'Music'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenAddMenu((m) => (m === 'audio' ? null : 'audio'));
                }}
                title="Add music or stack multiple audio layers"
                className="flex h-4 w-4 items-center justify-center rounded-[2px] bg-teal-500/35 text-teal-200 hover:bg-teal-500 hover:text-[#111317] transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
              <button
                onClick={() => onUpdateAudio({ a2Muted: !project.audio.a2Muted })}
                className={`flex h-4 w-4 items-center justify-center rounded-[2px] text-[9px] font-bold transition-colors ${
                  project.audio.a2Muted
                    ? 'bg-[#3892F3] text-white'
                    : 'bg-[#2B2B32] text-[#8E8E98] hover:text-white'
                }`}
                title="Mute Track A2"
              >
                M
              </button>
              <button
                onClick={() => onUpdateAudio({ a2Solo: !project.audio.a2Solo })}
                className={`flex h-4 w-4 items-center justify-center rounded-[2px] text-[9px] font-bold transition-colors ${
                  project.audio.a2Solo
                    ? 'bg-[#EAB308] text-[#111317]'
                    : 'bg-[#2B2B32] text-[#8E8E98] hover:text-white'
                }`}
                title="Solo Track A2"
              >
                S
              </button>
            </div>
            {openAddMenu === 'audio' && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-2 bottom-full z-50 mb-0.5 w-56 rounded border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
              >
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    extraAudioFilesRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-100 hover:bg-white/10"
                >
                  <Layers className="h-3.5 w-3.5 text-teal-400" />
                  Stack Audio Layer(s) at Playhead
                </button>
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    musicFileRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                >
                  <Music className="h-3.5 w-3.5 text-sky-400" />
                  Set / Replace Main Music (A2)
                </button>
              </div>
            )}
          </div>

          {/* T1 Telemetry Sync Data Track */}
          <div className="relative flex h-[40px] shrink-0 items-center justify-between px-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('T1')}
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono-tabular text-[10px] font-bold ${
                  targetedTracks.T1
                    ? 'bg-[#D97706] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6]'
                }`}
              >
                T1
              </button>
              <span className="truncate text-[11px] text-[#C5C5CE]">Telemetry</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenAddMenu((m) => (m === 'telemetry' ? null : 'telemetry'));
                }}
                title="Add Ghost PR or Teammate .FIT/.GPX files"
                className="flex h-4 w-4 items-center justify-center rounded-[2px] bg-amber-500/30 text-amber-200 hover:bg-amber-500 hover:text-[#111317] transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
              {onUpdateSyncOffset && (
                <button
                  onClick={() => onUpdateSyncOffset(project.syncOffsetMs - 33)}
                  title="Nudge telemetry sync -1 frame (-33ms)"
                  className="flex h-4 w-3.5 items-center justify-center rounded-[2px] bg-[#2B2B32] text-[#9A9AA6] hover:bg-amber-500/30 hover:text-amber-200 transition-colors"
                >
                  <ChevronLeft className="h-2.5 w-2.5" />
                </button>
              )}
              <span
                onDoubleClick={() => onUpdateSyncOffset?.(0)}
                title="Telemetry sync offset (double-click to reset, or Shift+Drag Track T1)"
                className="cursor-pointer font-mono-tabular text-[9.5px] text-[#A4A4B0] hover:text-amber-300"
              >
                {project.syncOffsetMs >= 0 ? '+' : ''}
                {isFrameAccurateZoom
                  ? `${(project.syncOffsetMs / 1000).toFixed(2)}s`
                  : `${(project.syncOffsetMs / 1000).toFixed(1)}s`}
              </span>
              {onUpdateSyncOffset && (
                <button
                  onClick={() => onUpdateSyncOffset(project.syncOffsetMs + 33)}
                  title="Nudge telemetry sync +1 frame (+33ms)"
                  className="flex h-4 w-3.5 items-center justify-center rounded-[2px] bg-[#2B2B32] text-[#9A9AA6] hover:bg-amber-500/30 hover:text-amber-200 transition-colors"
                >
                  <ChevronRight className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
            {openAddMenu === 'telemetry' && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-2 bottom-full z-50 mb-0.5 w-56 rounded border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
              >
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    ghostFitFileRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-100 hover:bg-white/10"
                >
                  <Flag className="h-3.5 w-3.5 text-emerald-400" />
                  Add Ghost PR .FIT / .GPX
                </button>
                <button
                  onClick={() => {
                    setOpenAddMenu(null);
                    groupFitFilesRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                >
                  <Users className="h-3.5 w-3.5 text-sky-400" />
                  Add Teammate .FIT(s) (Leaderboard)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* SCROLLABLE PREMIERE PRO MULTI-TRACK TIMELINE LANES */}
        <div
          ref={tracksScrollRef}
          onDragOver={handleTimelineDragOver}
          onDragLeave={handleTimelineDragLeave}
          onDrop={handleTimelineDrop}
          onMouseDown={(e) => {
            if (activeTool === 'hand') handleHandPanMouseDown(e);
          }}
          onMouseMove={(e) => {
            if (activeTool !== 'razor') {
              if (razorHoverSec !== null) setRazorHoverSec(null);
              return;
            }
            const sc = tracksScrollRef.current;
            if (!sc) return;
            const rect = sc.getBoundingClientRect();
            const rawSec = Math.max(
              0,
              Math.min(fullTimelineSec, (e.clientX - rect.left + sc.scrollLeft) / Math.max(0.05, pxPerSec))
            );
            const { sec } = applySnapWithGuide(rawSec);
            setRazorHoverSec(sec);
          }}
          onMouseLeave={() => {
            if (razorHoverSec !== null) setRazorHoverSec(null);
          }}
          onScroll={(e) => {
            const sc = e.currentTarget;
            if (headersScrollRef.current) {
              headersScrollRef.current.scrollTop = sc.scrollTop;
            }
            setViewportMetrics((prev) =>
              Math.abs(prev.scrollLeft - sc.scrollLeft) < 2 && prev.width === sc.clientWidth
                ? prev
                : { scrollLeft: sc.scrollLeft, width: Math.max(320, sc.clientWidth) }
            );
          }}
          className={`relative flex-1 overflow-x-auto overflow-y-auto bg-[#18181B] ${
            activeTool === 'hand' ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          {timelineDropLabel && (
            <div
              style={{ left: `${viewportMetrics.scrollLeft}px`, width: `${viewportMetrics.width}px` }}
              className="pointer-events-none sticky top-0 z-50 flex h-full items-center justify-center border-2 border-dashed border-[#3892F3] bg-[#0B1C30]/80 backdrop-blur-[1px]"
            >
              <div className="rounded bg-[#112640] px-4 py-2 text-xs font-semibold text-[#93C5FD] shadow-xl border border-[#3892F3]/60">
                {timelineDropLabel}
              </div>
            </div>
          )}
          <div className="relative min-h-full" style={{ width: `${trackWidth}px` }}>
            {/* 1-FRAME VERTICAL PRECISION GRID WHEN ZOOMED IN */}
            {frameGridSecs.length > 0 && (
              <div className="pointer-events-none absolute inset-0 z-10">
                {frameGridSecs.map((fSec) => {
                  const isWholeSec = Math.abs(fSec - Math.round(fSec)) < 0.004;
                  return (
                    <div
                      key={fSec.toFixed(4)}
                      style={{ left: `${fSec * pxPerSec}px` }}
                      className={`absolute top-7 bottom-0 border-l ${
                        isWholeSec ? 'border-[#3892F3]/18' : 'border-white/[0.04]'
                      }`}
                    />
                  );
                })}
              </div>
            )}

            {/* PREMIERE PRO TIME RULER + IN/OUT WORK AREA + RENDER BAR */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="relative h-7 cursor-ew-resize border-b border-[#2D2D32] bg-[#1C1C20]"
            >
              {/* Work Area In/Out Highlight Bar */}
              {inOutRange &&
                (inOutRange.inSec !== null || inOutRange.outSec !== null) && (() => {
                  const inS = inOutRange.inSec ?? 0;
                  const outS = inOutRange.outSec ?? fullTimelineSec;
                  if (outS <= inS) return null;
                  return (
                    <div
                      style={{
                        left: `${inS * pxPerSec}px`,
                        width: `${Math.max(4, (outS - inS) * pxPerSec)}px`,
                      }}
                      className="pointer-events-none absolute top-0 bottom-0 z-[5] border-x border-[#5AA9FF] bg-[#2680EB]/22"
                    />
                  );
                })()}

              {/* Virtualized Major SMPTE Ticks */}
              {ticks.map((sec) => {
                const totalFrames = Math.round(sec * 30);
                const wholeSec = Math.floor(totalFrames / 30);
                const fracFrames = totalFrames % 30;
                return (
                  <React.Fragment key={sec}>
                    <div
                      className="pointer-events-none absolute top-0 bottom-1 border-l border-[#3A3A44] pl-1 pt-0.5 font-mono-tabular text-[9px] text-[#9494A0] whitespace-nowrap"
                      style={{ left: `${sec * pxPerSec}px` }}
                    >
                      {String(Math.floor(wholeSec / 3600)).padStart(2, '0')}:
                      {String(Math.floor((wholeSec % 3600) / 60)).padStart(2, '0')}:
                      {String(wholeSec % 60).padStart(2, '0')}:
                      <span className={isFrameAccurateZoom ? 'text-[#5AA9FF]' : ''}>
                        {String(fracFrames).padStart(2, '0')}
                      </span>
                    </div>
                    {Array.from({ length: subTickCount - 1 }, (_, i) => i + 1).map((sub) => {
                      const subSec = sec + (tickStep * sub) / subTickCount;
                      if (subSec > fullTimelineSec + tickStep) return null;
                      return (
                        <div
                          key={sub}
                          className={`pointer-events-none absolute bottom-1 border-l ${
                            isFrameAccurateZoom
                              ? 'h-2 border-[#4B4B58]'
                              : 'h-1.5 border-[#2C2C34]'
                          }`}
                          style={{ left: `${subSec * pxPerSec}px` }}
                        />
                      );
                    })}
                  </React.Fragment>
                );
              })}

              {/* Premiere Pro Render Status Bar (Green Ready + Amber Transitions) */}
              <div
                className="pointer-events-none absolute bottom-0 left-0 h-[2.5px] bg-[#22C55E]/75"
                style={{ width: `${(introDur + totalDurationSec) * pxPerSec}px` }}
              />
              {placements.map((p, idx) => {
                if (idx >= placements.length - 1 || p.clip.transitionOut === 'cut') return null;
                const dur = p.clip.transitionDurationSec;
                const align = p.clip.transitionAlignment ?? 'center';
                const startSec =
                  introDur +
                  (align === 'start'
                    ? p.timelineEndSec
                    : align === 'end'
                    ? p.timelineEndSec - dur
                    : p.timelineEndSec - dur / 2);
                return (
                  <div
                    key={`rbar-${p.clip.id}`}
                    className="pointer-events-none absolute bottom-0 h-[2.5px] bg-[#F59E0B]"
                    style={{
                      left: `${Math.max(0, startSec) * pxPerSec}px`,
                      width: `${Math.max(4, dur * pxPerSec)}px`,
                    }}
                  />
                );
              })}

              {/* Climb / Sprint Segment Spans (Mouse-Draggable + Edge-Trimmable) */}
              {(project.segments ?? []).map((seg) => {
                const left = (introDur + seg.startTimeSec) * pxPerSec;
                const width = Math.max(18, (seg.endTimeSec - seg.startTimeSec) * pxPerSec);
                const isClimb = seg.kind === 'climb';
                const isSegDragging = activeDragKey === `segment:${seg.id}`;
                return (
                  <div
                    key={seg.id}
                    onMouseDown={(e) => startSegmentInteraction(e, seg, 'move')}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (suppressClickRef.current) return;
                      onSeek(introDur + seg.startTimeSec + 0.1);
                    }}
                    title={`${seg.kind.toUpperCase()}: ${seg.name} — drag to move or drag edges to trim`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`group absolute bottom-[3px] z-10 flex h-2.5 cursor-grab active:cursor-grabbing items-center overflow-hidden rounded-[1px] px-1.5 text-left font-mono-tabular text-[7px] font-bold leading-none transition-colors ${
                      isSegDragging
                        ? 'z-30 bg-white text-slate-950 ring-1 ring-white'
                        : isClimb
                        ? 'bg-amber-500/40 text-amber-100 hover:bg-amber-500/60'
                        : 'bg-emerald-500/40 text-emerald-100 hover:bg-emerald-500/60'
                    }`}
                  >
                    <div
                      onMouseDown={(e) => startSegmentInteraction(e, seg, 'left')}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/60"
                    />
                    <span className="truncate">{seg.name}</span>
                    <div
                      onMouseDown={(e) => startSegmentInteraction(e, seg, 'right')}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/60"
                    />
                  </div>
                );
              })}

              {/* Highlight Diamonds */}
              {ride.highlights.map((hl) => {
                const tlSec =
                  introDur +
                  mapRideTimeToTimeline(hl.rideTimeSec, project.clips, project.syncOffsetMs);
                return (
                  <button
                    key={hl.id}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => onSeek(tlSec)}
                    title={`${hl.label}: ${hl.valueText}`}
                    className="absolute bottom-[3px] z-10 -translate-x-1/2 hover:scale-125 transition-transform"
                    style={{ left: `${tlSec * pxPerSec}px` }}
                  >
                    <span
                      className="block h-2 w-2 rotate-45 border border-black/80"
                      style={{ backgroundColor: hl.color }}
                    />
                  </button>
                );
              })}

              {/* Premiere Pro Green Sequence Markers (Mouse-Draggable horizontally!) */}
              {(project.customLapMarkersSec ?? []).map((lapSec, idx) => {
                const isMarkerDragging = activeDragKey === `marker:${idx}`;
                return (
                  <button
                    key={`lap-${idx}`}
                    onMouseDown={(e) => startMarkerDrag(e, idx, lapSec)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (suppressClickRef.current) return;
                      onSeek(introDur + lapSec);
                    }}
                    title={`Drag to reposition · Marker #${idx + 1} @ ${formatSmpteTimecode(introDur + lapSec)}`}
                    className={`absolute top-0.5 z-15 -translate-x-1/2 cursor-grab active:cursor-grabbing ${
                      isMarkerDragging ? 'z-35 scale-110' : ''
                    }`}
                    style={{ left: `${(introDur + lapSec) * pxPerSec}px` }}
                  >
                    <span
                      className={`flex h-3.5 items-center rounded-t-[2px] rounded-b-[4px] px-1 font-mono-tabular text-[8px] font-bold ${
                        isMarkerDragging
                          ? 'bg-white text-slate-950 shadow-md'
                          : 'bg-[#22C55E] text-[#09130D] hover:bg-[#4ADE80]'
                      }`}
                    >
                      M{idx + 1}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* TRACK V3: GRAPHICS / TEXT + STACKED IMAGE OVERLAYS + SPONSOR POPUPS (DRAG TO MOVE + EDGE TRIM + RAZOR) */}
            <div
              style={{ height: `${v3RowHeight}px` }}
              className="relative select-none border-b border-[#28282E] bg-[#19191D]"
            >
              {project.textOverlays.map((txt) => {
                const left = (introDur + txt.startTimeSec) * pxPerSec;
                const width = Math.max(18, (txt.endTimeSec - txt.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'text' && selection.id === txt.id;
                const isDragging = activeDragKey === `text:${txt.id}`;
                const handleW = width < 32 ? 'w-2' : 'w-3';
                return (
                  <div
                    key={txt.id}
                    onMouseDown={(e) =>
                      startItemMove(e, 'text', txt.id, txt.text, txt.startTimeSec, txt.endTimeSec)
                    }
                    onContextMenu={(e) => openItemContextMenu(e, 'text', txt.id, txt.text)}
                    onClick={(e) => {
                      if (suppressClickRef.current) return;
                      if (handleItemRazorClick(e, 'text', txt.id, txt.startTimeSec)) return;
                      onSelect({ kind: 'text', id: txt.id });
                    }}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: '3px',
                      height: v3GraphicRows === 1 ? '28px' : '22px',
                    }}
                    className={`group absolute flex items-center overflow-hidden rounded-[2px] border text-left text-[10px] font-medium transition-colors ${
                      activeTool === 'razor'
                        ? 'cursor-crosshair'
                        : activeTool === 'hand'
                        ? 'cursor-grab'
                        : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isDragging
                        ? 'z-30 border-white bg-[#B95481] text-white ring-2 ring-white/75 shadow-lg'
                        : isSel
                        ? 'border-white bg-[#A94B75] text-white'
                        : 'border-[#C4668F]/55 bg-[#7E3757] text-[#FCE7F3] hover:bg-[#914065]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'text', txt.id, txt.text, 'left', txt.startTimeSec, txt.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to shorten or extend start time"
                      className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                        isRippleHighlight
                          ? 'bg-amber-400/50 hover:bg-amber-400/85'
                          : 'bg-white/0 hover:bg-white/35'
                      }`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/90" />
                    </div>
                    <span className="flex h-full items-center bg-black/25 pl-2.5 pr-1 font-mono-tabular text-[8px] font-bold text-pink-200">
                      T
                    </span>
                    <span className="truncate px-1.5">{txt.text}</span>
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'text', txt.id, txt.text, 'right', txt.startTimeSec, txt.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to reduce or extend duration"
                      className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                        isRippleHighlight
                          ? 'bg-amber-400/50 hover:bg-amber-400/85'
                          : 'bg-white/0 hover:bg-white/35'
                      }`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/90" />
                    </div>
                  </div>
                );
              })}

              {graphicOverlays.map((g) => {
                const left = (introDur + g.startTimeSec) * pxPerSec;
                const width = Math.max(18, (g.endTimeSec - g.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'graphic' && selection.id === g.id;
                const isDragging = activeDragKey === `graphic:${g.id}`;
                const handleW = width < 32 ? 'w-2' : 'w-3';
                const hasTextRow =
                  project.textOverlays.length > 0 ||
                  (project.hud.showSponsorPopups && (project.sponsorPopups?.length ?? 0) > 0);
                const rowIdx = (hasTextRow ? 1 : 0) + g.lane;
                return (
                  <div
                    key={g.id}
                    onMouseDown={(e) =>
                      startItemMove(e, 'graphic', g.id, g.name, g.startTimeSec, g.endTimeSec, g.lane)
                    }
                    onContextMenu={(e) => openItemContextMenu(e, 'graphic', g.id, g.name)}
                    onClick={(e) => {
                      if (suppressClickRef.current) return;
                      if (handleItemRazorClick(e, 'graphic', g.id, g.startTimeSec)) return;
                      onSelect({ kind: 'graphic', id: g.id });
                    }}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${3 + rowIdx * 25}px`,
                      height: v3GraphicRows === 1 ? '28px' : '22px',
                    }}
                    className={`group absolute flex items-center overflow-hidden rounded-[2px] border text-left text-[10px] font-medium transition-colors ${
                      activeTool === 'razor'
                        ? 'cursor-crosshair'
                        : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isDragging
                        ? 'z-30 border-white bg-[#A855F7] text-white ring-2 ring-white/75 shadow-lg'
                        : isSel
                        ? 'border-white bg-[#9333EA] text-white'
                        : 'border-fuchsia-400/55 bg-[#6B21A8] text-fuchsia-100 hover:bg-[#7E22CE]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'graphic', g.id, g.name, 'left', g.startTimeSec, g.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to shorten or extend start time"
                      className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                        isRippleHighlight
                          ? 'bg-amber-400/50 hover:bg-amber-400/85'
                          : 'bg-white/0 hover:bg-white/35'
                      }`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/90" />
                    </div>
                    <span className="flex h-full items-center bg-black/25 pl-2.5 pr-1 font-mono-tabular text-[8px] font-bold text-fuchsia-200">
                      IMG
                    </span>
                    <span className="truncate px-1.5">{g.name}</span>
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'graphic', g.id, g.name, 'right', g.startTimeSec, g.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to reduce or extend duration"
                      className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                        isRippleHighlight
                          ? 'bg-amber-400/50 hover:bg-amber-400/85'
                          : 'bg-white/0 hover:bg-white/35'
                      }`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/90" />
                    </div>
                  </div>
                );
              })}

              {project.hud.showSponsorPopups &&
                (project.sponsorPopups ?? []).map((sp) => {
                  const spEnd = sp.timeSec + sp.durationSec;
                  const left = (introDur + sp.timeSec) * pxPerSec;
                  const width = Math.max(20, sp.durationSec * pxPerSec);
                  const isDragging = activeDragKey === `sponsor:${sp.id}`;
                  const handleW = width < 32 ? 'w-2' : 'w-3';
                  return (
                    <div
                      key={sp.id}
                      onMouseDown={(e) =>
                        startItemMove(e, 'sponsor', sp.id, sp.sponsorName, sp.timeSec, spEnd)
                      }
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        onSeek(introDur + sp.timeSec + 0.4);
                      }}
                      title={`Drag to move · Drag edges to trim · ${sp.sponsorName} (${sp.durationSec.toFixed(1)}s)`}
                      style={{ left: `${left}px`, width: `${width}px`, top: '4px', height: '22px' }}
                      className={`group absolute flex cursor-grab active:cursor-grabbing items-center overflow-hidden rounded-[2px] border text-left text-[9px] font-semibold text-sky-100 transition-colors ${
                        isDragging
                          ? 'z-30 border-white bg-[#1D6FA8] ring-2 ring-white/75 shadow-lg'
                          : 'border-[#288FD4]/75 bg-[#12456D] hover:bg-[#19598B]'
                      }`}
                    >
                      <div
                        onMouseDown={(e) =>
                          startItemTrim(e, 'sponsor', sp.id, sp.sponsorName, 'left', sp.timeSec, spEnd)
                        }
                        onClick={(e) => e.stopPropagation()}
                        title="Drag left edge to trim Sponsor start"
                        className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                      >
                        <span className="h-2.5 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                      </div>
                      <span className="truncate px-2.5">
                        FT · {sp.headline}
                      </span>
                      <div
                        onMouseDown={(e) =>
                          startItemTrim(e, 'sponsor', sp.id, sp.sponsorName, 'right', sp.timeSec, spEnd)
                        }
                        onClick={(e) => e.stopPropagation()}
                        title="Drag right edge to trim Sponsor duration"
                        className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                      >
                        <span className="h-2.5 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* TRACK V2: RIDER TRACKERS (DRAG-MOVE SHIFTS ALL KEYFRAMES + EDGE TRIM + RAZOR + RIGHT-CLICK AUTO-TRACK) */}
            <div
              style={{ height: `${v2RowHeight}px` }}
              className="relative select-none border-b border-[#28282E] bg-[#18181C]"
            >
              {project.riderTrackers.map((tr) => {
                const left = (introDur + tr.startTimeSec) * pxPerSec;
                const width = Math.max(18, (tr.endTimeSec - tr.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'tracker' && selection.id === tr.id;
                const isDragging = activeDragKey === `tracker:${tr.id}`;
                const handleW = width < 32 ? 'w-2' : 'w-3';
                const lane = trackerLaneMap.map.get(tr.id) ?? 0;
                return (
                  <div
                    key={tr.id}
                    onMouseDown={(e) =>
                      startItemMove(e, 'tracker', tr.id, tr.riderName, tr.startTimeSec, tr.endTimeSec)
                    }
                    onContextMenu={(e) => openItemContextMenu(e, 'tracker', tr.id, tr.riderName)}
                    onClick={(e) => {
                      if (suppressClickRef.current) return;
                      if (handleItemRazorClick(e, 'tracker', tr.id, tr.startTimeSec)) return;
                      onSelect({ kind: 'tracker', id: tr.id });
                    }}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${3 + lane * 25}px`,
                      height: trackerLaneMap.rowCount === 1 ? '28px' : '22px',
                    }}
                    className={`group absolute flex items-center overflow-hidden rounded-[2px] border text-left text-[10px] font-medium transition-colors ${
                      activeTool === 'razor'
                        ? 'cursor-crosshair'
                        : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isDragging
                        ? 'z-30 border-white bg-[#CA8A27] text-white ring-2 ring-white/75 shadow-lg'
                        : isSel
                        ? 'border-white bg-[#B67C23] text-white'
                        : 'border-[#D99B38]/50 bg-[#7A5318] text-[#FEF3C7] hover:bg-[#8E611D]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'tracker', tr.id, tr.riderName, 'left', tr.startTimeSec, tr.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to trim Tracker start"
                      className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                        isRippleHighlight
                          ? 'bg-amber-400/55 hover:bg-amber-400'
                          : 'bg-white/0 hover:bg-white/35'
                      }`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/95" />
                    </div>
                    <span className="flex h-full items-center bg-black/25 pl-2.5 pr-1 font-mono-tabular text-[8px] font-bold text-amber-200">
                      {tr.autoTracked ? 'AUTO' : 'fx'}
                    </span>
                    <span className="truncate px-1.5">{tr.riderName}</span>
                    {tr.keyframes.map((kf, idx) => {
                      const rel = (kf.timeSec - tr.startTimeSec) * pxPerSec;
                      if (rel < 10 || rel > width - 8) return null;
                      return (
                        <span
                          key={idx}
                          title={`Keyframe @ ${kf.timeSec.toFixed(1)}s`}
                          style={{ left: `${rel}px` }}
                          className="pointer-events-none absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-amber-900 bg-white"
                        />
                      );
                    })}
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'tracker', tr.id, tr.riderName, 'right', tr.startTimeSec, tr.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to trim Tracker duration"
                      className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                        isRippleHighlight
                          ? 'bg-amber-400/55 hover:bg-amber-400'
                          : 'bg-white/0 hover:bg-white/35'
                      }`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/95" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* TRACK V+: OVERLAY VIDEO LAYERS + SYNCED REAR-CAM PIP */}
            {voRowHeight > 0 && (
              <div
                style={{ height: `${voRowHeight}px` }}
                className="relative select-none border-b border-[#28282E] bg-[#161922]"
              >
                {overlayVideos.map((ov) => {
                  const left = (introDur + ov.startTimeSec) * pxPerSec;
                  const width = Math.max(18, (ov.endTimeSec - ov.startTimeSec) * pxPerSec);
                  const isSel = selection?.kind === 'overlayVideo' && selection.id === ov.id;
                  const isDragging = activeDragKey === `overlayVideo:${ov.id}`;
                  const handleW = width < 32 ? 'w-2' : 'w-3';
                  return (
                    <div
                      key={ov.id}
                      onMouseDown={(e) =>
                        startItemMove(
                          e,
                          'overlayVideo',
                          ov.id,
                          ov.name,
                          ov.startTimeSec,
                          ov.endTimeSec,
                          ov.lane
                        )
                      }
                      onContextMenu={(e) =>
                        openItemContextMenu(e, 'overlayVideo', ov.id, ov.name, { muted: ov.muted })
                      }
                      onClick={(e) => {
                        if (suppressClickRef.current) return;
                        if (handleItemRazorClick(e, 'overlayVideo', ov.id, ov.startTimeSec)) return;
                        onSelect({ kind: 'overlayVideo', id: ov.id });
                      }}
                      style={{
                        left: `${left}px`,
                        width: `${width}px`,
                        top: `${3 + ov.lane * 25}px`,
                        height: '22px',
                      }}
                      className={`group absolute flex items-center overflow-hidden rounded-[2px] border text-left text-[10px] font-medium transition-colors ${
                        activeTool === 'razor'
                          ? 'cursor-crosshair'
                          : 'cursor-grab active:cursor-grabbing'
                      } ${
                        isDragging
                          ? 'z-30 border-white bg-[#0EA5E9] text-white ring-2 ring-white/75 shadow-lg'
                          : isSel
                          ? 'border-white bg-[#0284C7] text-white'
                          : 'border-sky-400/55 bg-[#0C4A6E] text-sky-100 hover:bg-[#075985]'
                      }`}
                    >
                      <div
                        onMouseDown={(e) =>
                          startItemTrim(
                            e,
                            'overlayVideo',
                            ov.id,
                            ov.name,
                            'left',
                            ov.startTimeSec,
                            ov.endTimeSec
                          )
                        }
                        onClick={(e) => e.stopPropagation()}
                        title="Drag left edge to trim Overlay Video start"
                        className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                      >
                        <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/95" />
                      </div>
                      <span className="flex h-full items-center bg-black/30 pl-2.5 pr-1 font-mono-tabular text-[8px] font-bold text-sky-200">
                        V{ov.lane + 2}
                      </span>
                      <span className="truncate px-1.5">
                        {ov.name} · {ov.widthPct}%
                      </span>
                      <div
                        onMouseDown={(e) =>
                          startItemTrim(
                            e,
                            'overlayVideo',
                            ov.id,
                            ov.name,
                            'right',
                            ov.startTimeSec,
                            ov.endTimeSec
                          )
                        }
                        onClick={(e) => e.stopPropagation()}
                        title="Drag right edge to trim Overlay Video duration"
                        className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                      >
                        <span className="h-2.5 w-[2px] rounded-full bg-white/35 group-hover:bg-white/95" />
                      </div>
                    </div>
                  );
                })}
                {project.rearCam?.enabled && (
                  <div
                    onMouseDown={(e) => startRearCamDrag(e, project.rearCam!.syncOffsetMs)}
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      onSelect(null);
                      onSeek(introDur + 0.2);
                    }}
                    title={`Drag horizontally to sync Rear-Cam PiP: ${project.rearCam.name}`}
                    style={{
                      left: `${introOffsetPx}px`,
                      width: `${Math.max(16, totalDurationSec * pxPerSec)}px`,
                      top: `${3 + (voVideoRowCount - 1) * 25}px`,
                      height: '22px',
                    }}
                    className={`absolute flex cursor-grab active:cursor-grabbing items-center overflow-hidden rounded-[2px] border px-1.5 text-[10px] font-medium transition-colors ${
                      activeDragKey === 'rearcam'
                        ? 'z-30 border-white bg-[#B45309] text-white ring-2 ring-white/75 shadow-lg'
                        : 'border-amber-400/60 bg-[#78350F]/85 text-amber-100 hover:bg-[#92400E]'
                    }`}
                  >
                    <span className="mr-1.5 font-mono-tabular text-[8px] font-bold text-amber-300">
                      REAR PiP
                    </span>
                    <span className="truncate">
                      {project.rearCam.name} · {project.rearCam.syncOffsetMs >= 0 ? '+' : ''}
                      {(project.rearCam.syncOffsetMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* TRACK V1: INTRO + BLACK-SPACE GAPS + VIDEO CLIPS + TRANSITION BOWTIES + MOVABLE MVR + OUTRO */}
            <div className="relative h-[52px] select-none border-b-[2px] border-[#3C3C46] bg-[#1A1A1F]">
              {/* Black-Space Gap Indicators with 1-Click Close Gap */}
              {v1Gaps.map((gap, gIdx) => {
                const gLeft = gap.startSec * pxPerSec;
                const gWidth = Math.max(6, gap.durSec * pxPerSec);
                return (
                  <div
                    key={`v1gap-${gIdx}-${gap.startSec}`}
                    style={{
                      left: `${gLeft}px`,
                      width: `${gWidth}px`,
                      backgroundImage:
                        'repeating-linear-gradient(-45deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 4px, rgba(0,0,0,0.55) 4px, rgba(0,0,0,0.55) 10px)',
                    }}
                    title={`Black Space (${gap.durSec.toFixed(1)}s) — Drag clips/cards here to close, or click Close Gap`}
                    className="group/gap absolute top-[3px] bottom-[3px] z-0 flex flex-col items-center justify-center overflow-hidden rounded-[2px] border border-dashed border-white/15 bg-[#08090C]/90 px-1"
                  >
                    {gWidth >= 46 && (
                      <span className="pointer-events-none truncate font-mono-tabular text-[8px] font-semibold tracking-wider text-slate-500 group-hover/gap:hidden">
                        BLACK {gap.durSec.toFixed(1)}s
                      </span>
                    )}
                    {onCloseV1Gap && !project.trackMeta.v1Locked && gWidth >= 32 && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseV1Gap(gap.startSec, gap.endSec);
                        }}
                        className="hidden items-center gap-0.5 rounded bg-slate-800/95 px-1.5 py-0.5 font-mono-tabular text-[8px] font-semibold text-slate-200 ring-1 ring-white/20 hover:bg-[#2563EB] hover:text-white group-hover/gap:flex"
                      >
                        {gWidth >= 68 ? 'Close Gap' : 'Close'}
                      </button>
                    )}
                  </div>
                );
              })}

              {introDur > 0 && (
                <div
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelect({ kind: 'intro' });
                    onSeek(introDur * 0.45);
                  }}
                  title={`Intro Card (${introDur}s) — click to edit title, theme, roster & photo, or drag right edge to resize`}
                  style={{ left: '0px', width: `${Math.max(16, introDur * pxPerSec)}px` }}
                  className={`group absolute top-[3px] bottom-[3px] z-10 flex cursor-pointer items-center justify-center overflow-hidden rounded-[2px] border px-1 font-mono-tabular text-[9px] font-bold transition-colors ${
                    activeDragKey === 'card:intro'
                      ? 'z-30 border-white bg-[#1D64AE] text-white ring-2 ring-white/75'
                      : selection?.kind === 'intro'
                      ? 'border-white ring-1 ring-white bg-[#1D64AE] text-white'
                      : 'border-sky-400/70 bg-[#144374] text-sky-100 hover:bg-[#1B5591]'
                  }`}
                >
                  <span className="truncate pr-1">INTRO {introDur}s</span>
                  {onResizeIntroDuration && !project.trackMeta.v1Locked && (
                    <div
                      onMouseDown={(e) => startCardDurationTrim(e, 'intro', introDur, 2, 15, 'right', 0)}
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to shorten or extend Intro duration"
                      className="absolute top-0 bottom-0 right-0 z-20 flex w-3 cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors"
                    >
                      <span className="h-4 w-[2px] rounded-full bg-white/45 group-hover:bg-white" />
                    </div>
                  )}
                </div>
              )}

              {placements.map((p, idx) => {
                const left = (introDur + p.timelineStartSec) * pxPerSec;
                const width = Math.max(12, p.timelineDurationSec * pxPerSec);
                const isSel = selection?.kind === 'clip' && selection.id === p.clip.id;
                const isBeingDragged = dragClipIdx === idx || activeDragKey === `clip:${p.clip.id}`;
                const isDropReorder =
                  dropClipIdx === idx && dragClipIdx !== null && dragClipIdx !== idx;
                const handleW = width < 36 ? 'w-2' : 'w-3';
                const hasFx =
                  p.clip.colorLook !== 'original' ||
                  p.clip.stabilize ||
                  p.clip.speedMultiplier !== 1;

                const isTransSel =
                  selection?.kind === 'transition' && selection.id === p.clip.id;
                const transMeta =
                  TRANSITION_OPTIONS.find((t) => t.id === p.clip.transitionOut) ??
                  TRANSITION_OPTIONS[0];
                const nextPlacement = idx < placements.length - 1 ? placements[idx + 1] : null;
                const hasNextClip =
                  Boolean(nextPlacement) &&
                  Math.abs((nextPlacement?.timelineStartSec ?? 0) - p.timelineEndSec) <= 0.15;
                const isCutHovered = hoverCutClipId === p.clip.id;

                const transDur = p.clip.transitionDurationSec;
                const transAlign = p.clip.transitionAlignment ?? 'center';
                const transPxWidth = Math.max(20, transDur * pxPerSec);
                const cutPxX = (introDur + p.timelineEndSec) * pxPerSec;
                const transLeftPx =
                  transAlign === 'start'
                    ? cutPxX
                    : transAlign === 'end'
                    ? cutPxX - transPxWidth
                    : cutPxX - transPxWidth / 2;

                return (
                  <React.Fragment key={p.clip.id}>
                    <div
                      onMouseDown={(e) => startClipPointerReorder(e, idx, p.clip.id, p.clip.name)}
                      onDragOver={(e) => {
                        if (isTransitionDragEvent(e.dataTransfer) && hasNextClip) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                          setHoverCutClipId(p.clip.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (hoverCutClipId === p.clip.id) setHoverCutClipId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const droppedTr = extractDraggedTransition(e.dataTransfer);
                        if (droppedTr && hasNextClip) {
                          const meta = TRANSITION_OPTIONS.find((t) => t.id === droppedTr);
                          onApplyTransition(p.clip.id, droppedTr, meta?.defaultDurationSec ?? 0.6);
                          setHoverCutClipId(null);
                        }
                      }}
                      onContextMenu={(e) =>
                        openItemContextMenu(e, 'clip', p.clip.id, p.clip.name, {
                          speedMultiplier: p.clip.speedMultiplier,
                        })
                      }
                      onClick={(e) => {
                        if (suppressClickRef.current) return;
                        if (activeTool === 'razor' && !project.trackMeta.v1Locked) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const rawRideSec =
                            p.timelineStartSec + (e.clientX - rect.left) / Math.max(0.05, pxPerSec);
                          const { sec: snappedFull } = applySnapWithGuide(introDur + rawRideSec);
                          onSplitClipAt(p.clip.id, Math.max(0, snappedFull - introDur));
                        } else {
                          onSelect({ kind: 'clip', id: p.clip.id });
                        }
                      }}
                      style={{
                        left: `${left}px`,
                        width: `${Math.max(8, width - 1)}px`,
                        transform:
                          isBeingDragged && dragClipOffsetPx !== 0
                            ? `translateX(${dragClipOffsetPx}px)`
                            : undefined,
                      }}
                      className={`group absolute top-[3px] bottom-[3px] z-10 flex flex-col justify-between overflow-hidden rounded-[2px] border transition-colors ${
                        isBeingDragged
                          ? 'z-40 cursor-grabbing border-white bg-[#4473B5] opacity-95 ring-2 ring-[#3892F3] shadow-2xl'
                          : isDropReorder
                          ? 'border-[#F59E0B] bg-[#5C4B24] ring-1 ring-[#F59E0B]'
                          : activeTool === 'razor'
                          ? 'cursor-crosshair border-rose-400/70 bg-[#2C4B78]'
                          : isSel
                          ? 'cursor-grab active:cursor-grabbing border-[#FFFFFF] bg-[#3B639C]'
                          : 'cursor-grab active:cursor-grabbing border-[#4E7AB5]/55 bg-[#2A4974] hover:bg-[#315586]'
                      }`}
                    >
                      {/* Live Vertical Drop Insertion Bar when dragging V1 clips */}
                      {isDropReorder && (
                        <span
                          className={`pointer-events-none absolute top-0 bottom-0 z-30 w-[3px] bg-[#3892F3] shadow-[0_0_8px_#3892F3] ${
                            dragClipIdx !== null && idx > dragClipIdx ? 'right-0' : 'left-0'
                          }`}
                        />
                      )}

                      {/* Premiere Pro Clip Top Strip */}
                      <div className="flex h-[18px] items-center justify-between gap-1 bg-black/25 px-2.5">
                        <div className="flex min-w-0 items-center gap-1">
                          <span
                            className={`rounded-[2px] px-1 font-mono-tabular text-[8px] font-bold leading-tight ${
                              hasFx ? 'bg-[#A855F7]/80 text-white' : 'bg-white/15 text-slate-300'
                            }`}
                          >
                            fx
                          </span>
                          <span className="truncate text-[10px] font-medium text-[#F4F6FA]">
                            {p.clip.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {isSel && placements.length > 1 && !project.trackMeta.v1Locked && (
                            <>
                              <button
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (idx > 0) onReorderClips(idx, idx - 1);
                                }}
                                disabled={idx === 0}
                                title="Move clip left"
                                className="rounded bg-black/35 p-0.5 text-slate-200 hover:bg-black/60 disabled:opacity-30"
                              >
                                <ChevronLeft className="h-2.5 w-2.5" />
                              </button>
                              <button
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (idx < placements.length - 1) onReorderClips(idx, idx + 1);
                                }}
                                disabled={idx === placements.length - 1}
                                title="Move clip right"
                                className="rounded bg-black/35 p-0.5 text-slate-200 hover:bg-black/60 disabled:opacity-30"
                              >
                                <ChevronRight className="h-2.5 w-2.5" />
                              </button>
                            </>
                          )}
                          {p.clip.speedMultiplier !== 1 && (
                            <span className="rounded-[2px] bg-black/35 px-1 font-mono-tabular text-[8.5px] font-bold text-[#FDE68A]">
                              {Math.round(p.clip.speedMultiplier * 100)}%
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between px-2.5 pb-1 font-mono-tabular text-[9px] text-[#C8D9F0]/85">
                        <span>{p.timelineDurationSec.toFixed(1)}s</span>
                        <span className="truncate ml-2">
                          {p.clip.stabilize ? 'STAB · ' : ''}
                          {p.clip.colorLook}
                        </span>
                      </div>

                      {/* Premiere Pro Left Trim / Rate-Stretch Handle (100% conflict-free!) */}
                      {activeTool !== 'razor' && !project.trackMeta.v1Locked && (
                        <div
                          onMouseDown={(e) =>
                            startClipTrim(
                              e,
                              p.clip.id,
                              p.clip.name,
                              'left',
                              p.clip.trimStartSec,
                              p.clip.trimEndSec,
                              p.clip.sourceDurationSec,
                              p.clip.speedMultiplier
                            )
                          }
                          onClick={(e) => e.stopPropagation()}
                          title={
                            activeTool === 'rate'
                              ? 'Drag left edge to Rate Stretch clip speed'
                              : 'Drag left edge to shorten or trim Clip In-point'
                          }
                          className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                            isRippleHighlight
                              ? 'bg-amber-400/55 hover:bg-amber-400'
                              : 'bg-white/0 hover:bg-rose-400/55'
                          }`}
                        >
                          <span className="h-4 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                        </div>
                      )}

                      {/* Premiere Pro Right Trim / Rate-Stretch Handle (100% conflict-free!) */}
                      {activeTool !== 'razor' && !project.trackMeta.v1Locked && (
                        <div
                          onMouseDown={(e) =>
                            startClipTrim(
                              e,
                              p.clip.id,
                              p.clip.name,
                              'right',
                              p.clip.trimStartSec,
                              p.clip.trimEndSec,
                              p.clip.sourceDurationSec,
                              p.clip.speedMultiplier
                            )
                          }
                          onClick={(e) => e.stopPropagation()}
                          title={
                            activeTool === 'rate'
                              ? 'Drag right edge to Rate Stretch clip speed'
                              : 'Drag right edge to shorten or trim Clip Out-point'
                          }
                          className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center transition-colors ${
                            isRippleHighlight
                              ? 'bg-amber-400/55 hover:bg-amber-400'
                              : 'bg-white/0 hover:bg-rose-400/55'
                          }`}
                        >
                          <span className="h-4 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                        </div>
                      )}
                    </div>

                    {/* Premiere Pro Transition Bowtie Seam */}
                    {hasNextClip && (
                      <div
                        onDragOver={(e) => {
                          if (isTransitionDragEvent(e.dataTransfer)) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            setHoverCutClipId(p.clip.id);
                          }
                        }}
                        onDragLeave={() => {
                          if (hoverCutClipId === p.clip.id) setHoverCutClipId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const droppedTr = extractDraggedTransition(e.dataTransfer);
                          if (droppedTr) {
                            const meta = TRANSITION_OPTIONS.find((t) => t.id === droppedTr);
                            onApplyTransition(p.clip.id, droppedTr, meta?.defaultDurationSec ?? 0.6);
                          }
                          setHoverCutClipId(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect({ kind: 'transition', id: p.clip.id });
                        }}
                        title={
                          p.clip.transitionOut === 'cut'
                            ? 'Cut Point — Drop a transition here or click to edit'
                            : `${transMeta.label} (${p.clip.transitionDurationSec.toFixed(2)}s)`
                        }
                        style={
                          p.clip.transitionOut !== 'cut'
                            ? { left: `${transLeftPx}px`, width: `${transPxWidth}px` }
                            : {
                                left: `${cutPxX - (draggingTransition ? 22 : 6)}px`,
                                width: `${draggingTransition ? 44 : 12}px`,
                              }
                        }
                        className={`group/tr absolute top-[3px] bottom-[3px] z-20 flex cursor-pointer items-center justify-center transition-all ${
                          isCutHovered
                            ? 'rounded-[2px] border-2 border-[#3892F3] bg-[#2680EB]/55 shadow-lg'
                            : draggingTransition
                            ? 'rounded-[2px] border border-dashed border-[#3892F3] bg-[#2680EB]/25'
                            : p.clip.transitionOut !== 'cut'
                            ? `rounded-[2px] border ${
                                isTransSel
                                  ? 'border-white ring-1 ring-white bg-[#C88432]'
                                  : 'border-[#E6A756]/80 bg-[#9C6521]/92 hover:bg-[#B87728]'
                              }`
                            : 'pointer-events-none'
                        }`}
                      >
                        {isCutHovered ? (
                          <span className="font-mono-tabular text-[8px] font-bold text-white">DROP</span>
                        ) : p.clip.transitionOut !== 'cut' ? (
                          <>
                            <svg
                              viewBox="0 0 40 44"
                              preserveAspectRatio="none"
                              className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
                            >
                              <polygon points="0,44 40,0 40,44" fill="#000000" />
                              <line x1="0" y1="44" x2="40" y2="0" stroke="#FFFBEB" strokeWidth="1.2" />
                            </svg>
                            <span className="relative z-10 truncate px-1 font-mono-tabular text-[8px] font-bold tracking-tight text-white">
                              {transMeta.short}
                            </span>
                            <div
                              onMouseDown={(e) =>
                                startTransitionResize(e, p.clip.id, 'left', p.clip.transitionDurationSec)
                              }
                              onClick={(e) => e.stopPropagation()}
                              className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover/tr:bg-white/60"
                            />
                            <div
                              onMouseDown={(e) =>
                                startTransitionResize(e, p.clip.id, 'right', p.clip.transitionDurationSec)
                              }
                              onClick={(e) => e.stopPropagation()}
                              className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover/tr:bg-white/60"
                            />
                          </>
                        ) : draggingTransition ? (
                          <span className="font-mono-tabular text-[8px] font-bold text-[#93C5FD]">+CUT</span>
                        ) : null}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}

              {mvrDur > 0 && (
                <div
                  onMouseDown={(e) => startCardMove(e, 'mvr', mvrStartSec, mvrDur)}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelect({ kind: 'mvr' });
                    onSeek(mvrStartSec + mvrDur * 0.5);
                  }}
                  title={`MVR Card (${mvrDur}s) — drag to move anywhere on timeline, or drag left/right edges to resize`}
                  style={{
                    left: `${mvrStartSec * pxPerSec}px`,
                    width: `${Math.max(18, mvrDur * pxPerSec)}px`,
                  }}
                  className={`group absolute top-[3px] bottom-[3px] z-10 flex items-center justify-center overflow-hidden rounded-[2px] border px-2 font-mono-tabular text-[9px] font-semibold transition-colors ${
                    activeDragKey === 'card:mvr'
                      ? 'z-40 cursor-grabbing border-white bg-[#D97706] text-white ring-2 ring-white/80 shadow-xl'
                      : selection?.kind === 'mvr'
                      ? 'cursor-grab active:cursor-grabbing border-white ring-1 ring-white bg-[#B45309] text-white'
                      : 'cursor-grab active:cursor-grabbing border-[#F59E0B]/70 bg-[#784414] text-amber-100 hover:bg-[#925318]'
                  }`}
                >
                  {onMoveCard && !project.trackMeta.v1Locked && (
                    <div
                      onMouseDown={(e) =>
                        startCardDurationTrim(e, 'mvr', mvrDur, 1.5, 15, 'left', mvrStartSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to trim MVR start & duration"
                      className="absolute top-0 bottom-0 left-0 z-20 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors"
                    >
                      <span className="h-4 w-[2px] rounded-full bg-white/45 group-hover:bg-white" />
                    </div>
                  )}
                  <span className="truncate px-0.5">MVR {mvrDur}s</span>
                  {onResizeMvrDuration && !project.trackMeta.v1Locked && (
                    <div
                      onMouseDown={(e) =>
                        startCardDurationTrim(e, 'mvr', mvrDur, 1.5, 15, 'right', mvrStartSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to shorten or extend MVR duration"
                      className="absolute top-0 bottom-0 right-0 z-20 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors"
                    >
                      <span className="h-4 w-[2px] rounded-full bg-white/45 group-hover:bg-white" />
                    </div>
                  )}
                </div>
              )}

              {outroDur > 0 && (
                <div
                  onMouseDown={(e) => startCardMove(e, 'outro', outroStartSec, outroDur)}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelect({ kind: 'outro' });
                    onSeek(outroStartSec + outroDur * 0.55);
                  }}
                  title={`Outro Card (${outroDur}s) — drag to move anywhere on timeline, or drag left/right edges to resize`}
                  style={{
                    left: `${outroStartSec * pxPerSec}px`,
                    width: `${Math.max(18, outroDur * pxPerSec)}px`,
                  }}
                  className={`group absolute top-[3px] bottom-[3px] z-10 flex items-center justify-center overflow-hidden rounded-[2px] border px-2 font-mono-tabular text-[9px] font-semibold transition-colors ${
                    activeDragKey === 'card:outro'
                      ? 'z-40 cursor-grabbing border-white bg-[#14B8A6] text-white ring-2 ring-white/80 shadow-xl'
                      : selection?.kind === 'outro'
                      ? 'cursor-grab active:cursor-grabbing border-white ring-1 ring-white bg-[#0F766E] text-white'
                      : 'cursor-grab active:cursor-grabbing border-emerald-400/55 bg-[#1B5C4B] text-emerald-100 hover:bg-[#22715D]'
                  }`}
                >
                  {onMoveCard && !project.trackMeta.v1Locked && (
                    <div
                      onMouseDown={(e) =>
                        startCardDurationTrim(e, 'outro', outroDur, 1.5, 15, 'left', outroStartSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to trim Outro start & duration"
                      className="absolute top-0 bottom-0 left-0 z-20 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors"
                    >
                      <span className="h-4 w-[2px] rounded-full bg-white/45 group-hover:bg-white" />
                    </div>
                  )}
                  <span className="truncate px-0.5">OUTRO {outroDur}s</span>
                  {onResizeOutroDuration && !project.trackMeta.v1Locked && (
                    <div
                      onMouseDown={(e) =>
                        startCardDurationTrim(e, 'outro', outroDur, 1.5, 15, 'right', outroStartSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to shorten or extend Outro duration"
                      className="absolute top-0 bottom-0 right-0 z-20 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors"
                    >
                      <span className="h-4 w-[2px] rounded-full bg-white/45 group-hover:bg-white" />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* TRACK A1: PREMIERE PRO CAMERA AUDIO + WAVEFORM (SYNCED TO EACH V1 CLIP SO BLACK GAPS ARE SILENT) */}
            <div className="relative h-8 border-b border-[#28282E] bg-[#17181B]">
              {placements.map((p, idx) => {
                const aLeft = (introDur + p.timelineStartSec) * pxPerSec;
                const aWidth = Math.max(10, p.timelineDurationSec * pxPerSec - 1);
                return (
                  <div
                    key={`a1-${p.clip.id}`}
                    style={{
                      left: `${aLeft}px`,
                      width: `${aWidth}px`,
                    }}
                    className={`absolute top-[3px] h-[26px] overflow-hidden rounded-[2px] border ${
                      project.audio.a1Muted
                        ? 'border-white/10 bg-[#22252A] opacity-40'
                        : 'border-[#339382]/55 bg-[#1A584E]'
                    }`}
                  >
                    <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-1 opacity-55">
                      {Array.from({
                        length: Math.min(180, Math.max(6, Math.floor(aWidth / 5))),
                      }).map((_, i) => (
                        <span
                          key={i}
                          className="w-[2px] shrink-0 rounded-full bg-[#6EE7B7]"
                          style={{
                            height: `${18 + Math.abs(Math.sin((i + idx * 17) * 0.63) * Math.cos((i + idx * 7) * 0.21)) * 78}%`,
                          }}
                        />
                      ))}
                    </div>
                    <div
                      className="pointer-events-none absolute inset-x-0 h-[1px] bg-white/60"
                      style={{ top: `${Math.round((1 - project.audio.a1Volume * 0.8) * 100)}%` }}
                    />
                    {aWidth >= 85 && (
                      <div className="relative z-10 flex h-full items-center px-2">
                        <span className="flex items-center gap-1 truncate rounded-[2px] bg-black/35 px-1.5 py-0.5 text-[9px] font-medium text-[#D1FAE5]">
                          <Wind className="h-2.5 w-2.5 shrink-0" />
                          {idx === 0
                            ? `Camera Audio · Wind: ${project.audio.windNoiseReducer.toUpperCase()}`
                            : p.clip.name}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* TRACK A2: MOVABLE & TRIMMABLE MUSIC TRACK + STACKED EXTRA AUDIO LAYERS */}
            <div
              style={{ height: `${a2RowHeight}px` }}
              className="relative select-none border-b border-[#28282E] bg-[#16171A]"
            >
              {project.audio.musicName ? (() => {
                const mStart = Math.max(0, project.audio.musicStartSec ?? 0);
                const mEnd = Math.max(
                  mStart + 0.4,
                  Math.min(fullTimelineSec, project.audio.musicEndSec ?? fullTimelineSec)
                );
                const mTrim = Math.max(0, project.audio.musicTrimStartSec ?? 0);
                const mLeft = mStart * pxPerSec;
                const mWidth = Math.max(20, (mEnd - mStart) * pxPerSec);
                const isMusicSel = selection?.kind === 'music';
                const isMusicDragging = activeDragKey === 'music:music';
                const isPrimaryMuted = project.audio.a2Muted || Boolean(project.audio.primaryMusicMuted);
                const handleW = mWidth < 34 ? 'w-2' : 'w-3';
                return (
                  <div
                    onMouseDown={(e) =>
                      startItemMove(e, 'music', 'music', project.audio.musicName ?? 'Music', mStart, mEnd)
                    }
                    onContextMenu={(e) =>
                      openItemContextMenu(e, 'music', 'music', project.audio.musicName ?? 'Music', {
                        muted: isPrimaryMuted,
                      })
                    }
                    onClick={(e) => {
                      if (suppressClickRef.current) return;
                      if (handleItemRazorClick(e, 'music', 'music', mStart)) return;
                      onSelect({ kind: 'music' });
                    }}
                    style={{ left: `${mLeft}px`, width: `${mWidth}px` }}
                    className={`group absolute top-[3px] h-[27px] overflow-hidden rounded-[2px] border transition-colors ${
                      activeTool === 'razor'
                        ? 'cursor-crosshair'
                        : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isPrimaryMuted
                        ? 'border-white/15 bg-[#22252A] opacity-55'
                        : isMusicDragging
                        ? 'z-30 border-white bg-[#228192] ring-2 ring-white/75 shadow-lg'
                        : isMusicSel
                        ? 'border-white bg-[#1D6B7A]'
                        : 'border-[#2D9DA8]/55 bg-[#194E59] hover:bg-[#1E5D6A]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'music', 'music', project.audio.musicName ?? 'Music', 'left', mStart, mEnd)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to trim Music start"
                      className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                    >
                      <span className="h-3 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                    </div>
                    <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-1 opacity-45">
                      {Array.from({
                        length: Math.min(240, Math.max(12, Math.floor(mWidth / 5))),
                      }).map((_, i) => (
                        <span
                          key={i}
                          className="w-[2px] shrink-0 rounded-full bg-[#5EEAD4]"
                          style={{
                            height: `${22 + Math.abs(Math.sin(i * 0.42 + 1.2)) * 70}%`,
                          }}
                        />
                      ))}
                    </div>
                    {/* Subtle beat markers scoped strictly inside the primary music clip */}
                    {(project.beatSync?.dropTimesSec ?? []).map((dSec, i) => {
                      const localX = (dSec - mTrim) * pxPerSec;
                      if (localX < 4 || localX > mWidth - 4) return null;
                      return (
                        <span
                          key={`drop-${i}`}
                          title={`Beat Drop @ ${(mStart + dSec - mTrim).toFixed(1)}s`}
                          style={{ left: `${localX}px` }}
                          className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-amber-300/45"
                        />
                      );
                    })}
                    <div
                      className="pointer-events-none absolute inset-x-0 h-[1px] bg-white/60"
                      style={{ top: `${Math.round((1 - project.audio.a2Volume * 0.8) * 100)}%` }}
                    />
                    <div className="relative z-10 flex h-full items-center justify-between gap-1 px-3">
                      <span className="truncate rounded-[2px] bg-black/40 px-1.5 py-0.5 text-[9px] font-medium text-[#CCFBF1]">
                        {project.audio.musicName}
                        {project.beatSync ? ` · ${project.beatSync.bpm} BPM` : ''}
                      </span>
                      {mWidth >= 82 && (
                        <div
                          className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onToggleItemMute?.('music', 'music')}
                            title={isPrimaryMuted ? 'Unmute this music clip' : 'Mute this music clip'}
                            className="rounded bg-black/60 p-0.5 text-slate-200 hover:bg-black/85 hover:text-white"
                          >
                            {isPrimaryMuted ? (
                              <VolumeX className="h-2.5 w-2.5 text-rose-400" />
                            ) : (
                              <Volume2 className="h-2.5 w-2.5 text-teal-300" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem?.('music', 'music')}
                            title="Remove this music clip"
                            className="rounded bg-black/60 p-0.5 text-slate-200 hover:bg-rose-600/80 hover:text-white"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'music', 'music', project.audio.musicName ?? 'Music', 'right', mStart, mEnd)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to shorten or extend Music duration"
                      className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                    >
                      <span className="h-3 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                    </div>
                  </div>
                );
              })() : extraAudios.length === 0 ? (
                <div className="flex h-[30px] items-center px-3 text-[10px] text-[#5B5B66]">
                  Click + on A2 to add music or stack extra audio layers
                </div>
              ) : null}

              {extraAudios.map((ea) => {
                const left = ea.startTimeSec * pxPerSec;
                const width = Math.max(20, (ea.endTimeSec - ea.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'extraAudio' && selection.id === ea.id;
                const isDragging = activeDragKey === `extraAudio:${ea.id}`;
                const isEaMuted = ea.muted || project.audio.a2Muted;
                const handleW = width < 34 ? 'w-2' : 'w-3';
                const topPx = (hasPrimaryMusic ? 33 : 4) + ea.lane * 26;
                return (
                  <div
                    key={ea.id}
                    onMouseDown={(e) =>
                      startItemMove(
                        e,
                        'extraAudio',
                        ea.id,
                        ea.name,
                        ea.startTimeSec,
                        ea.endTimeSec,
                        ea.lane
                      )
                    }
                    onContextMenu={(e) =>
                      openItemContextMenu(e, 'extraAudio', ea.id, ea.name, { muted: ea.muted })
                    }
                    onClick={(e) => {
                      if (suppressClickRef.current) return;
                      if (handleItemRazorClick(e, 'extraAudio', ea.id, ea.startTimeSec)) return;
                      onSelect({ kind: 'extraAudio', id: ea.id });
                    }}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${topPx}px`,
                      height: '23px',
                    }}
                    className={`group absolute flex items-center overflow-hidden rounded-[2px] border text-left text-[10px] font-medium transition-colors ${
                      activeTool === 'razor'
                        ? 'cursor-crosshair'
                        : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isEaMuted
                        ? 'border-white/15 bg-[#22252A] text-slate-400 opacity-55'
                        : isDragging
                        ? 'z-30 border-white bg-[#14B8A6] text-white ring-2 ring-white/75 shadow-lg'
                        : isSel
                        ? 'border-white bg-[#0D9488] text-white'
                        : 'border-teal-400/55 bg-[#115E59] text-teal-100 hover:bg-[#0F766E]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'extraAudio', ea.id, ea.name, 'left', ea.startTimeSec, ea.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag left edge to trim Audio start"
                      className={`absolute top-0 bottom-0 left-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                    </div>
                    <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-1 opacity-30">
                      {Array.from({
                        length: Math.min(180, Math.max(8, Math.floor(width / 6))),
                      }).map((_, i) => (
                        <span
                          key={i}
                          className="w-[2px] shrink-0 rounded-full bg-teal-200"
                          style={{
                            height: `${24 + Math.abs(Math.sin(i * 0.53 + ea.lane + 0.7)) * 62}%`,
                          }}
                        />
                      ))}
                    </div>
                    <div
                      className="pointer-events-none absolute inset-x-0 h-[1px] bg-white/55"
                      style={{ top: `${Math.round((1 - ea.volume * 0.8) * 100)}%` }}
                    />
                    <span className="relative z-10 flex h-full items-center bg-black/35 pl-2.5 pr-1 font-mono-tabular text-[8px] font-bold text-teal-200">
                      A{ea.lane + 3}
                    </span>
                    <span className="relative z-10 min-w-0 flex-1 truncate px-1.5">
                      {ea.name} · {Math.round(ea.volume * 100)}%
                    </span>
                    {width >= 82 && (
                      <div
                        className="relative z-20 mr-2.5 flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleItemMute?.('extraAudio', ea.id)}
                          title={ea.muted ? 'Unmute this audio clip' : 'Mute this audio clip'}
                          className="rounded bg-black/60 p-0.5 text-slate-200 hover:bg-black/85 hover:text-white"
                        >
                          {ea.muted ? (
                            <VolumeX className="h-2.5 w-2.5 text-rose-400" />
                          ) : (
                            <Volume2 className="h-2.5 w-2.5 text-teal-200" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem?.('extraAudio', ea.id)}
                          title="Delete this audio clip"
                          className="rounded bg-black/60 p-0.5 text-slate-200 hover:bg-rose-600/80 hover:text-white"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    )}
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'extraAudio', ea.id, ea.name, 'right', ea.startTimeSec, ea.endTimeSec)
                      }
                      onClick={(e) => e.stopPropagation()}
                      title="Drag right edge to shorten or extend Audio duration"
                      className={`absolute top-0 bottom-0 right-0 z-20 flex ${handleW} cursor-ew-resize items-center justify-center bg-white/0 hover:bg-white/35 transition-colors`}
                    >
                      <span className="h-2.5 w-[2px] rounded-full bg-white/40 group-hover:bg-white" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* TRACK T1: TELEMETRY CURVE + DRAGGABLE HUD FADES & SYNC PILL */}
            <div
              onMouseDown={handleTelemetryMouseDown}
              title="Click to scrub · Drag Sync pill or Hold Shift + Drag to slide Telemetry Sync Offset"
              className={`relative h-[40px] bg-[#141418] ${
                telemetrySyncDragging ? 'cursor-grabbing ring-1 ring-inset ring-amber-400/50' : 'cursor-ew-resize'
              }`}
            >
              {(project.hudFadeRanges ?? []).map((fr) => {
                const left = (introDur + fr.startTimeSec) * pxPerSec;
                const width = Math.max(20, (fr.endTimeSec - fr.startTimeSec) * pxPerSec);
                const isFadeDragging = activeDragKey === `hudfade:${fr.id}`;
                return (
                  <div
                    key={fr.id}
                    onMouseDown={(e) => startHudFadeInteraction(e, fr, 'move')}
                    onClick={(e) => e.stopPropagation()}
                    title="Drag to move HUD Fade range · Drag edges to trim duration"
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`group absolute top-0 bottom-0 z-10 flex cursor-grab active:cursor-grabbing items-start overflow-hidden border-x px-1.5 pt-0.5 transition-colors ${
                      isFadeDragging
                        ? 'z-30 border-white bg-rose-500/35 ring-1 ring-white'
                        : 'border-rose-400/60 bg-rose-500/18 hover:bg-rose-500/28'
                    }`}
                  >
                    <div
                      onMouseDown={(e) => startHudFadeInteraction(e, fr, 'left')}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-0 bottom-0 left-0 z-20 w-2 cursor-ew-resize bg-white/0 hover:bg-rose-300/45"
                    />
                    <span className="truncate font-mono-tabular text-[8px] font-bold text-rose-200">
                      HUD FADE
                    </span>
                    <div
                      onMouseDown={(e) => startHudFadeInteraction(e, fr, 'right')}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-0 bottom-0 right-0 z-20 w-2 cursor-ew-resize bg-white/0 hover:bg-rose-300/45"
                    />
                  </div>
                );
              })}

              <svg
                width={telemetryPaths.w}
                height={telemetryPaths.h}
                style={{
                  position: 'absolute',
                  left: `${introOffsetPx + telemetryPaths.offsetPx}px`,
                  top: '3px',
                }}
                className="pointer-events-none block overflow-visible"
              >
                <path
                  d={telemetryPaths.eleD}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="1.4"
                  strokeOpacity="0.65"
                />
                <path d={telemetryPaths.speedD} fill="none" stroke="#3892F3" strokeWidth="1.7" />
              </svg>
              <div
                style={{ left: `${Math.max(8, viewportMetrics.scrollLeft + viewportMetrics.width - 210)}px` }}
                className="pointer-events-none absolute top-1 z-20 flex items-center gap-2 font-mono-tabular text-[9px] text-[#787884]"
              >
                {onUpdateSyncOffset && (
                  <button
                    type="button"
                    onMouseDown={startTelemetrySyncDrag}
                    onClick={(e) => e.stopPropagation()}
                    title="Drag left or right to sync Telemetry Curve with video"
                    className={`pointer-events-auto cursor-ew-resize rounded border px-1.5 py-0.5 font-semibold transition-colors ${
                      telemetrySyncDragging
                        ? 'border-amber-300 bg-amber-500/30 text-amber-100 shadow'
                        : 'border-white/15 bg-[#1D1E25]/90 text-amber-300/90 hover:border-amber-400/60 hover:bg-amber-500/20'
                    }`}
                  >
                    ⇄ Sync {project.syncOffsetMs >= 0 ? '+' : ''}
                    {(project.syncOffsetMs / 1000).toFixed(1)}s
                  </button>
                )}
                <span className="text-[#3892F3]">Speed</span>
                <span className="text-emerald-400">Elevation</span>
              </div>
            </div>

            {/* FULL-TIMELINE Z-KEY ZOOM TOOL OVERLAY */}
            {activeTool === 'zoom' && (
              <div
                onMouseDown={handleZoomOverlayMouseDown}
                onContextMenu={(e) => {
                  e.preventDefault();
                  const scroller = tracksScrollRef.current;
                  if (!scroller) return;
                  const rect = scroller.getBoundingClientRect();
                  const viewX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
                  const sec = (viewX + scroller.scrollLeft) / Math.max(0.05, pxPerSec);
                  zoomAroundAnchor(pxPerSec * 0.625, sec, viewX);
                }}
                className={`absolute inset-0 z-25 bg-transparent ${
                  altKeyDown ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
              />
            )}

            {/* ZOOM MARQUEE SELECTION BOX */}
            {zoomMarquee && (
              <div
                style={{
                  left: `${Math.min(zoomMarquee.startPx, zoomMarquee.currentPx)}px`,
                  width: `${Math.max(2, Math.abs(zoomMarquee.currentPx - zoomMarquee.startPx))}px`,
                }}
                className="pointer-events-none absolute top-0 bottom-0 z-40 border border-[#3892F3] bg-[#3892F3]/18"
              >
                <div className="absolute top-1 left-1 rounded bg-[#111318]/90 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-[#78B7FF] whitespace-nowrap border border-[#3892F3]/40">
                  {(() => {
                    const spanSec =
                      Math.abs(zoomMarquee.currentPx - zoomMarquee.startPx) /
                      Math.max(0.05, pxPerSec);
                    return `${spanSec.toFixed(2)}s (${Math.max(1, Math.round(spanSec * 30))}f)`;
                  })()}
                </div>
              </div>
            )}

            {/* LIVE MAGNETIC SNAP GUIDE LINE */}
            {snapGuideSec !== null && (
              <div
                style={{ left: `${snapGuideSec * pxPerSec}px` }}
                className="pointer-events-none absolute top-0 bottom-0 z-35 w-[1px] bg-white/85 shadow-[0_0_6px_rgba(255,255,255,0.7)]"
              />
            )}

            {/* LIVE RAZOR TOOL VERTICAL CUT GUIDE */}
            {activeTool === 'razor' && razorHoverSec !== null && (
              <div
                style={{ left: `${razorHoverSec * pxPerSec}px` }}
                className="pointer-events-none absolute top-7 bottom-0 z-35 w-[1px] border-l border-dashed border-rose-400"
              />
            )}

            {/* PREMIERE PRO COBALT-BLUE CTI PLAYHEAD (Grabbable Top Handle!) */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-[1.5px] bg-[#3892F3]"
              style={{ left: `${playheadSec * pxPerSec}px` }}
            >
              <div
                onMouseDown={handleRulerMouseDown}
                title="Drag playhead to scrub timeline"
                className="pointer-events-auto absolute -left-[8px] top-0 h-4 w-4 cursor-ew-resize"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 13 13"
                  className="mx-auto"
                >
                  <path d="M1 0 H12 V7.5 L6.5 13 L1 7.5 Z" fill="#3892F3" />
                  <path d="M3 2 H10 V6.5 L6.5 10 L3 6.5 Z" fill="#6CB4FF" fillOpacity="0.45" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* PREMIERE PRO DOCKED MASTER STEREO AUDIO VU METER */}
        <div
          title="Master Stereo Audio Output Meter (L / R)"
          className="hidden sm:flex w-10 shrink-0 flex-col items-center justify-between border-l border-[#2D2D32] bg-[#19191D] py-1.5 px-1"
        >
          <span className="font-mono-tabular text-[8px] font-semibold text-[#7A7A85]">dB</span>
          <div className="relative flex flex-1 w-full items-end justify-center gap-[3px] py-1">
            {/* Left Channel */}
            <div className="relative h-full w-[7px] overflow-hidden rounded-[1px] bg-[#101114] border border-white/[0.06]">
              <div
                style={{ height: `${vuLeftPct}%` }}
                className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-emerald-500 via-amber-400 to-rose-500 transition-[height] duration-75"
              />
            </div>
            {/* Right Channel */}
            <div className="relative h-full w-[7px] overflow-hidden rounded-[1px] bg-[#101114] border border-white/[0.06]">
              <div
                style={{ height: `${vuRightPct}%` }}
                className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-emerald-500 via-amber-400 to-rose-500 transition-[height] duration-75"
              />
            </div>
          </div>
          <div className="flex items-center gap-1.5 font-mono-tabular text-[8px] text-[#7A7A85]">
            <span>L</span>
            <span>R</span>
          </div>
        </div>
      </div>

      {/* PREMIERE PRO BOTTOM ZOOM-SCROLLBAR & PRECISION FOOTER */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-[#2D2D32] bg-[#1F1F23] px-2.5 text-[10px] text-[#8A8A96]">
        {/* Authentic Premiere Pro Horizontal Scrollbar with Draggable Zoom Circles */}
        <div className="flex flex-1 items-center gap-2 min-w-0">
          <div
            ref={zoomBarRef}
            className="relative h-3.5 flex-1 max-w-[460px] rounded-full bg-[#141418] border border-white/[0.07]"
          >
            <div
              onMouseDown={(e) => startZoomBarInteraction(e, 'pan')}
              style={{
                left: `${scrollThumbLeftPct}%`,
                width: `${scrollThumbWidthPct}%`,
              }}
              title="Drag bar to pan · Drag circular end handles to zoom timeline"
              className="absolute top-[1px] bottom-[1px] flex items-center justify-between rounded-full bg-[#3A3A44] hover:bg-[#4B4B58] cursor-grab active:cursor-grabbing transition-colors"
            >
              <span
                onMouseDown={(e) => startZoomBarInteraction(e, 'left')}
                className="h-2.5 w-2.5 -ml-[1px] shrink-0 rounded-full border border-[#141418] bg-[#8E8E9E] hover:bg-[#5AA9FF] cursor-ew-resize"
              />
              <span
                onMouseDown={(e) => startZoomBarInteraction(e, 'right')}
                className="h-2.5 w-2.5 -mr-[1px] shrink-0 rounded-full border border-[#141418] bg-[#8E8E9E] hover:bg-[#5AA9FF] cursor-ew-resize"
              />
            </div>
          </div>
          <span className="hidden lg:inline truncate text-[10px] text-[#7D7D8A]">
            {activeTool === 'razor'
              ? 'Razor (C): Click any clip or layer to cut'
              : activeTool === 'rate'
              ? 'Rate Stretch (R): Drag clip edge to change speed'
              : activeTool === 'hand'
              ? 'Hand (H): Drag timeline to pan'
              : 'Drag items to move · Drag edges to trim · Right-click for menu · Q/W trim to cursor'}
          </span>
        </div>

        {/* Right Zoom Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleFitSequence}
            title="Fit Sequence (\)"
            className="rounded border border-white/10 bg-[#27272E] px-1.5 py-0.5 font-mono-tabular text-[9px] font-medium text-[#A1A1AA] hover:border-white/20 hover:text-white transition-colors"
          >
            Fit
          </button>
          <button
            onClick={handleToggleFrameZoom}
            title="Toggle Frame-Accurate Zoom (Shift+Z)"
            className={`rounded border px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold transition-colors ${
              isFrameAccurateZoom
                ? 'border-[#3892F3]/70 bg-[#2680EB]/25 text-[#78B7FF]'
                : 'border-white/10 bg-[#27272E] text-[#A1A1AA] hover:border-white/20 hover:text-white'
            }`}
          >
            1f
          </button>
          <button
            onClick={() => zoomAroundPlayhead(pxPerSec * 0.65)}
            title="Zoom Out (-)"
            className="flex h-5 w-5 items-center justify-center rounded text-[#8E8E98] hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={0.25}
            value={pxToSlider(pxPerSec)}
            onChange={(e) => zoomAroundPlayhead(sliderToPx(parseFloat(e.target.value)))}
            className="studio-slider w-28"
            title="Timeline Zoom"
          />
          <button
            onClick={() => zoomAroundPlayhead(pxPerSec * 1.45)}
            title="Zoom In (+)"
            className="flex h-5 w-5 items-center justify-center rounded text-[#8E8E98] hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <span
            className={`w-[56px] text-right font-mono-tabular text-[9.5px] ${
              isFrameAccurateZoom ? 'text-[#5AA9FF] font-semibold' : 'text-[#848490]'
            }`}
          >
            {isFrameAccurateZoom
              ? `${(pxPerSec / 30).toFixed(1)}px/f`
              : pxPerSec < 1
              ? `${pxPerSec.toFixed(2)}px/s`
              : `${Math.round(pxPerSec)}px/s`}
          </span>
        </div>
      </div>

      {/* LIVE PREMIERE PRO FLOATING DRAG / TRIM TIMECODE HUD */}
      {liveDragHud && (
        <div
          style={{
            left: `${Math.min(window.innerWidth - 220, liveDragHud.x + 14)}px`,
            top: `${Math.max(12, liveDragHud.y - 46)}px`,
          }}
          className="pointer-events-none fixed z-[80] rounded border border-[#3892F3]/60 bg-[#14161C]/95 px-2.5 py-1 shadow-xl"
        >
          <div className="text-[9.5px] font-semibold text-white truncate max-w-[200px]">
            {liveDragHud.title}
          </div>
          <div className="font-mono-tabular text-[10px] text-[#78B7FF]">{liveDragHud.detail}</div>
        </div>
      )}

      {/* PREMIERE PRO RIGHT-CLICK CONTEXT MENU */}
      {contextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-[90] w-[228px] rounded border border-white/15 bg-[#1D1F25] py-1 shadow-2xl text-[11px] text-[#E4E4EB]"
        >
          <div className="border-b border-white/10 px-3 py-1.5 text-[10px] font-semibold text-[#8F93A0] truncate">
            {contextMenu.label}
          </div>

          {onSplitAtPlayhead && (
            <button
              onClick={() => {
                setContextMenu(null);
                onSplitAtPlayhead();
              }}
              className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
            >
              <span className="flex items-center gap-2">
                <Scissors className="h-3.5 w-3.5" />
                Split at Playhead
              </span>
              <span className="font-mono-tabular text-[9.5px] opacity-70">Ctrl+K</span>
            </button>
          )}
          {onClipStartAtPlayhead && (
            <button
              onClick={() => {
                setContextMenu(null);
                onClipStartAtPlayhead();
              }}
              className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
            >
              <span className="flex items-center gap-2">
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Trim Start to Playhead
              </span>
              <span className="font-mono-tabular text-[9.5px] opacity-70">Q</span>
            </button>
          )}
          {onClipEndAtPlayhead && (
            <button
              onClick={() => {
                setContextMenu(null);
                onClipEndAtPlayhead();
              }}
              className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
            >
              <span className="flex items-center gap-2">
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Trim End to Playhead
              </span>
              <span className="font-mono-tabular text-[9.5px] opacity-70">W</span>
            </button>
          )}

          {contextMenu.kind === 'tracker' && onAutoTrackRider && (
            <>
              <div className="my-1 border-t border-white/10" />
              <button
                onClick={() => {
                  const id = contextMenu.id;
                  setContextMenu(null);
                  onAutoTrackRider(id);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-amber-200 hover:bg-[#2680EB] hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Auto-Track Rider (1 Keyframe)
              </button>
            </>
          )}

          {contextMenu.kind === 'clip' && onRateStretchClip && (
            <>
              <div className="my-1 border-t border-white/10" />
              <div className="flex items-center justify-between px-3 py-1">
                <span className="text-[10px] text-[#8F93A0]">Speed</span>
                <div className="flex items-center gap-1">
                  {[0.5, 1, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      onClick={() => {
                        const id = contextMenu.id;
                        setContextMenu(null);
                        onRateStretchClip(id, spd);
                      }}
                      className={`rounded px-1.5 py-0.5 font-mono-tabular text-[9.5px] ${
                        Math.abs((contextMenu.speedMultiplier ?? 1) - spd) < 0.05
                          ? 'bg-[#2680EB] text-white'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="my-1 border-t border-white/10" />

          {contextMenu.kind !== 'music' && onDuplicateItem && (
            <button
              onClick={() => {
                const { kind, id } = contextMenu;
                setContextMenu(null);
                if (kind !== 'music') onDuplicateItem(kind, id);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              Duplicate
            </button>
          )}

          {contextMenu.kind === 'clip' && (
            <>
              <button
                onClick={() => {
                  setContextMenu(null);
                  onCopyClip();
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Copy className="h-3.5 w-3.5" />
                  Copy Clip
                </span>
                <span className="font-mono-tabular text-[9.5px] opacity-70">Ctrl+C</span>
              </button>
              {hasCopiedClip && (
                <button
                  onClick={() => {
                    setContextMenu(null);
                    onPasteClip();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    Paste Clip
                  </span>
                  <span className="font-mono-tabular text-[9.5px] opacity-70">Ctrl+V</span>
                </button>
              )}
            </>
          )}

          {(contextMenu.kind === 'overlayVideo' ||
            contextMenu.kind === 'extraAudio' ||
            contextMenu.kind === 'music') &&
            onToggleItemMute && (
              <button
                onClick={() => {
                  const { kind, id } = contextMenu;
                  setContextMenu(null);
                  if (kind === 'overlayVideo' || kind === 'extraAudio' || kind === 'music') {
                    onToggleItemMute(kind, id);
                  }
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-[#2680EB] hover:text-white"
              >
                {contextMenu.muted ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    Unmute Audio
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5" />
                    Mute Audio
                  </>
                )}
              </button>
            )}

          {onDeleteItem && (
            <>
              <div className="my-1 border-t border-white/10" />
              <button
                onClick={() => {
                  const { kind, id } = contextMenu;
                  setContextMenu(null);
                  onDeleteItem(kind, id);
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-rose-300 hover:bg-rose-600 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </span>
                <span className="font-mono-tabular text-[9.5px] opacity-70">Del</span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
