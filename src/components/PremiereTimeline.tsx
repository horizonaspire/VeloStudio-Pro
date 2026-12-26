import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Flag,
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
  Scissors,
  Type,
  Unlock,
  Users,
  Wand2,
  Wind,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TRANSITION_OPTIONS } from '../data/hudCatalog';
import {
  computeTimelinePlacements,
  mapRideTimeToTimeline,
} from '../engine/telemetryParser';
import type {
  AudioConfig,
  RideTelemetry,
  StudioProject,
  TimelineTool,
  TrackMeta,
  TransitionType,
} from '../types/studio';
import type { SelectionTarget } from './RightInspector';

interface PremiereTimelineProps {
  project: StudioProject;
  ride: RideTelemetry;
  playheadSec: number;
  activeTool: TimelineTool;
  selection: SelectionTarget;
  draggingTransition: TransitionType | null;
  onSetTool: (tool: TimelineTool) => void;
  onSeek: (sec: number) => void;
  onSelect: (target: SelectionTarget) => void;
  onSplitClipAt: (clipId: string, splitTimelineSec: number) => void;
  onTrimClip: (clipId: string, trimStartSec: number, trimEndSec: number) => void;
  onReorderClips: (fromIndex: number, toIndex: number) => void;
  onTrimTracker: (trackerId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimText: (textId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimGraphic: (graphicId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimOverlayVideo: (overlayId: string, startTimeSec: number, endTimeSec: number) => void;
  onTrimExtraAudio: (audioId: string, startTimeSec: number, endTimeSec: number) => void;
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
  { id: 'select', label: 'Selection Tool', keyHint: 'V', icon: MousePointer2 },
  { id: 'razor', label: 'Razor Tool', keyHint: 'C', icon: Scissors },
  { id: 'text', label: 'Type Tool', keyHint: 'T', icon: Type },
  { id: 'tracker', label: 'Rider Tracker Tool', keyHint: 'K', icon: Crosshair },
  { id: 'zoom', label: 'Zoom Tool', keyHint: 'Z', icon: ZoomIn },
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

export const PremiereTimeline: React.FC<PremiereTimelineProps> = ({
  project,
  ride,
  playheadSec,
  activeTool,
  selection,
  draggingTransition,
  onSetTool,
  onSeek,
  onSelect,
  onSplitClipAt,
  onTrimClip,
  onReorderClips,
  onTrimTracker,
  onTrimText,
  onTrimGraphic,
  onTrimOverlayVideo,
  onTrimExtraAudio,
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
  onAddMarkerAtPlayhead,
  onOpenTransitionsPanel,
  onRenameSession,
  hasCopiedClip,
  onCopyClip,
  onPasteClip,
}) => {
  const [openAddMenu, setOpenAddMenu] = useState<'graphics' | 'video' | 'audio' | 'telemetry' | null>(null);
  const graphicFilesRef = useRef<HTMLInputElement>(null);
  const mainVideoFilesRef = useRef<HTMLInputElement>(null);
  const overlayVideoFilesRef = useRef<HTMLInputElement>(null);
  const rearCamFileRef = useRef<HTMLInputElement>(null);
  const musicFileRef = useRef<HTMLInputElement>(null);
  const extraAudioFilesRef = useRef<HTMLInputElement>(null);
  const ghostFitFileRef = useRef<HTMLInputElement>(null);
  const groupFitFilesRef = useRef<HTMLInputElement>(null);
  const headersScrollRef = useRef<HTMLDivElement>(null);
  const [editingSeqName, setEditingSeqName] = useState(false);
  const [seqNameDraft, setSeqNameDraft] = useState(project.name);
  // Logarithmic zoom: slider 0..100 maps smoothly from 0.05 px/s (~0px overview) to 360 px/s (frame-level!)
  const MIN_PX_PER_SEC = 0.05;
  const MAX_PX_PER_SEC = 360;
  const sliderToPx = (slider: number) =>
    MIN_PX_PER_SEC * Math.pow(MAX_PX_PER_SEC / MIN_PX_PER_SEC, Math.max(0, Math.min(100, slider)) / 100);
  const pxToSlider = (px: number) => {
    const clamped = Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, px));
    return (Math.log(clamped / MIN_PX_PER_SEC) / Math.log(MAX_PX_PER_SEC / MIN_PX_PER_SEC)) * 100;
  };

  const [pxPerSec, setPxPerSec] = useState(24);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [linkedSelection, setLinkedSelection] = useState(true);
  const [targetedTracks, setTargetedTracks] = useState<Record<string, boolean>>({
    V3: false,
    V2: false,
    V1: true,
    A1: true,
    A2: false,
    T1: true,
  });
  const [dragClipIdx, setDragClipIdx] = useState<number | null>(null);
  const [dropClipIdx, setDropClipIdx] = useState<number | null>(null);
  const [hoverCutClipId, setHoverCutClipId] = useState<string | null>(null);
  const tracksScrollRef = useRef<HTMLDivElement>(null);

  const { placements, totalDurationSec } = useMemo(
    () => computeTimelinePlacements(project.clips),
    [project.clips]
  );

  const introDur = project.introSlate?.enabled
    ? Math.max(2, project.introSlate.durationSec || 3)
    : 0;
  const mvrDur = project.mvrCard?.enabled
    ? Math.max(2, project.mvrCard.durationSec || 4)
    : 0;
  const outroDur =
    (project.outroCard ? project.outroCard.enabled : project.hud.showOutroCard)
      ? Math.max(2, project.outroCard?.durationSec || 4)
      : 0;
  const fullTimelineSec = introDur + totalDurationSec + mvrDur + outroDur;
  const introOffsetPx = introDur * pxPerSec;
  const trackWidth = Math.max(480, Math.ceil((fullTimelineSec + 3) * pxPerSec));

  // Snap targets for Premiere Pro magnetic snapping (intro, clip boundaries, markers, beats, 0)
  const snapPoints = useMemo(() => {
    const pts = new Set<number>([0, introDur, introDur + totalDurationSec]);
    if (mvrDur > 0) pts.add(introDur + totalDurationSec + mvrDur);
    if (outroDur > 0) pts.add(introDur + totalDurationSec + mvrDur + outroDur);
    placements.forEach((p) => {
      pts.add(introDur + p.timelineStartSec);
      pts.add(introDur + p.timelineEndSec);
    });
    (project.customLapMarkersSec ?? []).forEach((m) => pts.add(introDur + m));
    (project.beatSync?.dropTimesSec ?? []).forEach((b) => pts.add(introDur + b));
    return Array.from(pts);
  }, [placements, introDur, totalDurationSec, mvrDur, outroDur, project.customLapMarkersSec, project.beatSync]);

  const applySnap = (sec: number): number => {
    if (!snapEnabled) return sec;
    const thresholdSec = 10 / Math.max(0.05, pxPerSec);
    let best = sec;
    let bestDist = thresholdSec;
    for (const pt of snapPoints) {
      const d = Math.abs(pt - sec);
      if (d < bestDist) {
        best = pt;
        bestDist = d;
      }
    }
    return best;
  };

  const toggleTrackTarget = (key: string) => {
    setTargetedTracks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const scrubFromClientX = (clientX: number, container: HTMLElement) => {
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left + container.scrollLeft;
    const rawSec = Math.max(0, Math.min(fullTimelineSec, x / Math.max(0.05, pxPerSec)));
    onSeek(applySnap(rawSec));
  };

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const scroller = tracksScrollRef.current;
    if (!scroller) return;
    if (activeTool === 'zoom') {
      setPxPerSec((z) =>
        e.altKey
          ? Math.max(MIN_PX_PER_SEC, Number((z * 0.65).toFixed(3)))
          : Math.min(MAX_PX_PER_SEC, Number((z * 1.45).toFixed(3)))
      );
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

  const handleFitSequence = () => {
    const scroller = tracksScrollRef.current;
    if (!scroller || fullTimelineSec <= 0) return;
    const avail = Math.max(240, scroller.clientWidth - 40);
    setPxPerSec(
      Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, Number((avail / (fullTimelineSec + 1)).toFixed(3))))
    );
  };

  const handleTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.25 : 0.8;
      setPxPerSec((z) => Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, Number((z * factor).toFixed(3)))));
    }
  };

  // Helper to read dragged transition type from DataTransfer or shared state
  const extractDraggedTransition = (
    dt: DataTransfer
  ): TransitionType | null => {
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

  // Edge-trim helper for V1 clips
  const startClipTrim = (
    e: React.MouseEvent,
    clipId: string,
    edge: 'left' | 'right',
    initialStart: number,
    initialEnd: number,
    sourceDurationSec: number,
    speedMultiplier: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (project.trackMeta.v1Locked) return;
    const startX = e.clientX;
    const minSpan = 0.5;

    const onMove = (ev: MouseEvent) => {
      const deltaTimelineSec = (ev.clientX - startX) / pxPerSec;
      const deltaSourceSec = deltaTimelineSec * Math.max(0.25, speedMultiplier);
      if (edge === 'left') {
        const nextStart = Math.max(
          0,
          Math.min(initialEnd - minSpan, initialStart + deltaSourceSec)
        );
        onTrimClip(clipId, Number(nextStart.toFixed(2)), initialEnd);
      } else {
        const nextEnd = Math.max(
          initialStart + minSpan,
          Math.min(sourceDurationSec, initialEnd + deltaSourceSec)
        );
        onTrimClip(clipId, initialStart, Number(nextEnd.toFixed(2)));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Direct edge-resize helper for Transition Bowties on V1 (Premiere Pro style!)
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

    const onMove = (ev: MouseEvent) => {
      const deltaSec = ((ev.clientX - startX) / pxPerSec) * (edge === 'left' ? -2 : 2);
      const nextDur = Math.max(0.2, Math.min(2.5, initialDurSec + deltaSec));
      onResizeTransition(clipId, Number(nextDur.toFixed(2)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Edge-trim helper for V3 graphics/text, V2 trackers, stacked overlay videos & extra audio layers
  const startItemTrim = (
    e: React.MouseEvent,
    kind: 'tracker' | 'text' | 'graphic' | 'overlayVideo' | 'extraAudio',
    id: string,
    edge: 'left' | 'right',
    initialStart: number,
    initialEnd: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (kind === 'tracker' && project.trackMeta.v2Locked) return;
    if ((kind === 'text' || kind === 'graphic') && project.trackMeta.v3Locked) return;
    if (kind === 'overlayVideo' && project.trackMeta.v1Locked) return;

    const startX = e.clientX;
    const minSpan = 0.5;
    const maxBound = kind === 'extraAudio' ? fullTimelineSec : totalDurationSec;

    const onMove = (ev: MouseEvent) => {
      const deltaSec = (ev.clientX - startX) / pxPerSec;
      let nextStart = initialStart;
      let nextEnd = initialEnd;
      if (edge === 'left') {
        nextStart = Math.max(0, Math.min(initialEnd - minSpan, initialStart + deltaSec));
      } else {
        nextEnd = Math.max(
          initialStart + minSpan,
          Math.min(Math.max(initialEnd, maxBound), initialEnd + deltaSec)
        );
      }
      const s = Number(nextStart.toFixed(2));
      const en = Number(nextEnd.toFixed(2));
      if (kind === 'tracker') onTrimTracker(id, s, en);
      else if (kind === 'text') onTrimText(id, s, en);
      else if (kind === 'graphic') onTrimGraphic(id, s, en);
      else if (kind === 'overlayVideo') onTrimOverlayVideo(id, s, en);
      else onTrimExtraAudio(id, s, en);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Compute stacked sub-lanes cleanly so overlapping graphics, trackers, videos & audio stack visibly
  const graphicOverlays = project.graphicOverlays ?? [];
  const overlayVideos = project.overlayVideoClips ?? [];
  const extraAudios = project.extraAudioClips ?? [];

  const v3GraphicRows = useMemo(() => {
    let maxLane = 0;
    graphicOverlays.forEach((g) => {
      if (g.lane > maxLane) maxLane = g.lane;
    });
    const hasText = project.textOverlays.length > 0 || (project.hud.showSponsorPopups && (project.sponsorPopups?.length ?? 0) > 0);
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

  const v3RowHeight = v3GraphicRows === 1 ? 32 : v3GraphicRows * 24 + 6;
  const v2RowHeight = trackerLaneMap.rowCount === 1 ? 32 : trackerLaneMap.rowCount * 24 + 6;
  const voRowHeight = voVideoRowCount === 0 ? 0 : Math.max(30, voVideoRowCount * 24 + 6);
  const a2RowHeight = extraAudioRowCount === 0 ? 32 : 30 + extraAudioRowCount * 24 + 4;

  // Precompute SVG paths for T1 Telemetry Sync Curve (Speed + Elevation)
  const telemetryPaths = useMemo(() => {
    const w = Math.max(200, totalDurationSec * pxPerSec);
    const h = 34;
    const steps = 110;
    const maxSpeed = Math.max(40, ride.summary.maxSpeedKph);
    const minEle = ride.bounds.minEle;
    const spanEle = Math.max(20, ride.bounds.maxEle - minEle);

    let speedD = '';
    let eleD = '';
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * totalDurationSec;
      const x = (t / Math.max(1, totalDurationSec)) * w;
      const rTime = Math.max(
        0,
        Math.min(ride.summary.durationSec, t + project.syncOffsetMs / 1000)
      );
      const sIdx = Math.min(
        ride.samples.length - 1,
        Math.max(
          0,
          Math.floor((rTime / Math.max(1, ride.summary.durationSec)) * (ride.samples.length - 1))
        )
      );
      const s = ride.samples[sIdx];
      const sy = h - 4 - (s.speedKph / maxSpeed) * (h - 7);
      const ey = h - 4 - ((s.elevationM - minEle) / spanEle) * (h - 7);
      speedD += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${sy.toFixed(1)} `;
      eleD += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ey.toFixed(1)} `;
    }
    return { speedD, eleD, w, h };
  }, [ride, totalDurationSec, pxPerSec, project.syncOffsetMs]);

  // Adaptive SMPTE ruler ticks supporting 0.05 px/s (~0px overview) up to 360 px/s (frame-level)
  const tickStep =
    pxPerSec >= 180
      ? 0.5
      : pxPerSec >= 80
      ? 1
      : pxPerSec >= 38
      ? 2
      : pxPerSec >= 16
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
  const ticks: number[] = [];
  const maxTickSec = Math.max(tickStep * 2, Math.ceil(fullTimelineSec) + tickStep);
  for (let t = 0; t <= maxTickSec && ticks.length < 400; t = Number((t + tickStep).toFixed(3))) {
    ticks.push(t);
  }

  return (
    <section
      onClick={() => {
        if (openAddMenu) setOpenAddMenu(null);
      }}
      className="relative flex h-[314px] shrink-0 flex-col border-t border-[#2D2D32] bg-[#1D1D1F] select-none"
    >
      {/* HIDDEN MULTI-FILE INPUTS FOR STACKING LAYERS DIRECTLY FROM TIMELINE + BUTTONS */}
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
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportMusicFile(f);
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
        accept=".fit,.gpx,.tcx,.FIT,.GPX,.TCX"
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
        accept=".fit,.gpx,.tcx,.FIT,.GPX,.TCX"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddGroupFitFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* PREMIERE PRO 2026 TOP SEQUENCE HEADER BAR */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#2D2D32] bg-[#1F1F23] px-2">
        {/* Left: Click-to-Edit Sequence Tab + Cobalt SMPTE Timecode */}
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
                className="w-[190px] rounded border border-[#3892F3] bg-[#16161A] px-1.5 py-0.5 text-[11px] font-semibold text-white focus:outline-none"
              />
            ) : (
              <button
                onClick={() => {
                  setSeqNameDraft(project.name);
                  setEditingSeqName(true);
                }}
                title="Click to rename ride session title"
                className="group flex items-center gap-1.5 max-w-[220px] hover:text-white"
              >
                <span className="truncate">{project.name}</span>
                <Pencil className="h-2.5 w-2.5 shrink-0 text-[#7A7A85] group-hover:text-[#5AA9FF]" />
              </button>
            )}
            <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#3892F3]" />
          </div>

          {/* Authentic Premiere Pro Blue Timecode */}
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[13px] font-semibold tracking-tight text-[#3892F3]">
              {formatSmpteTimecode(playheadSec, 30)}
            </span>
            <span className="font-mono-tabular text-[10px] text-[#7A7A85]">
              / {formatSmpteTimecode(fullTimelineSec, 30)}
            </span>
          </div>
        </div>

        {/* Center/Right: Premiere Pro 2026 Quick Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={onCopyClip}
            title="Copy selected clip or clip at playhead (Ctrl+C)"
            className="flex h-6 items-center gap-1 rounded border border-transparent px-2 text-[11px] font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <Copy className="h-3 w-3 text-[#78B7FF]" />
            <span className="hidden lg:inline">Copy</span>
          </button>

          <button
            onClick={onPasteClip}
            disabled={!hasCopiedClip}
            title="Paste copied clip at playhead (Ctrl+V)"
            className={`flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors ${
              hasCopiedClip
                ? 'border-[#2680EB]/45 bg-[#2680EB]/15 text-[#78B7FF] hover:bg-[#2680EB]/30 hover:text-white'
                : 'border-transparent text-[#64646E] opacity-50 cursor-not-allowed'
            }`}
          >
            <ClipboardPaste className="h-3 w-3" />
            <span className="hidden lg:inline">Paste</span>
          </button>

          <div className="mx-0.5 h-4 w-[1px] bg-[#2F2F36]" />

          <button
            onClick={() => setSnapEnabled((s) => !s)}
            title="Snap in Timeline (S)"
            className={`flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
              snapEnabled
                ? 'bg-[#2680EB]/25 text-[#5AA9FF] border border-[#2680EB]/50'
                : 'text-[#8E8E98] hover:bg-white/[0.06] hover:text-white border border-transparent'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          <button
            onClick={() => setLinkedSelection((l) => !l)}
            title="Linked Selection (V1 + A1)"
            className={`flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
              linkedSelection
                ? 'bg-[#2680EB]/25 text-[#5AA9FF] border border-[#2680EB]/50'
                : 'text-[#8E8E98] hover:bg-white/[0.06] hover:text-white border border-transparent'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Linked</span>
          </button>

          <button
            onClick={onAddMarkerAtPlayhead}
            title="Add Sequence Marker at Playhead (M)"
            className="flex h-6 items-center gap-1 rounded border border-transparent px-2 text-[11px] font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden md:inline">Marker</span>
          </button>

          <div className="mx-1 h-4 w-[1px] bg-[#2F2F36]" />

          <button
            onClick={onOpenTransitionsPanel}
            title="Open Cycling Transitions Browser to Drag & Drop onto Cuts"
            className="flex h-6 items-center gap-1.5 rounded border border-[#2680EB]/45 bg-[#2680EB]/15 px-2.5 text-[11px] font-semibold text-[#78B7FF] hover:bg-[#2680EB] hover:text-white transition-colors whitespace-nowrap"
          >
            <Wand2 className="h-3 w-3" />
            Transitions
          </button>

          <button
            onClick={handleFitSequence}
            title="Fit Sequence to Timeline View (\)"
            className="flex h-6 w-6 items-center justify-center rounded text-[#8E8E98] hover:bg-white/[0.06] hover:text-white"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* MAIN PREMIERE PRO 2026 BODY: TOOLS | TRACK HEADERS | MULTI-TRACK LANES */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* PREMIERE PRO 2026 VERTICAL TOOLS PANEL */}
        <div className="flex w-10 shrink-0 flex-col items-center justify-between border-r border-[#2D2D32] bg-[#1F1F23] py-1.5">
          <div className="flex flex-col items-center gap-1">
            {TOOL_ITEMS.map(({ id, label, keyHint, icon: Icon }) => {
              const active = activeTool === id;
              return (
                <button
                  key={id}
                  onClick={() => onSetTool(id)}
                  title={`${label} (${keyHint})`}
                  className={`flex h-7 w-7 items-center justify-center rounded-[4px] transition-colors ${
                    active
                      ? 'bg-[#2680EB] text-white shadow-xs'
                      : 'text-[#9A9AA6] hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}
          </div>
          <span className="font-mono-tabular text-[9px] font-semibold text-[#64646E]">
            {TOOL_ITEMS.find((t) => t.id === activeTool)?.keyHint}
          </span>
        </div>

        {/* PREMIERE PRO 2026 TRACK HEADERS COLUMN WITH + MULTI-LAYER STACK BUTTONS */}
        <div
          ref={headersScrollRef}
          className="flex w-[192px] shrink-0 flex-col overflow-y-hidden border-r border-[#2D2D32] bg-[#212126]"
        >
          {/* Ruler Header Corner */}
          <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#2D2D32] bg-[#1C1C20] px-2.5 text-[10px] font-medium text-[#8C8C96]">
            <span>Tracks</span>
            <span className="font-mono-tabular text-[9px] text-[#6E6E78]">30 fps</span>
          </div>

          {/* V3 Graphics / Text + Stacked Image Overlays */}
          <div
            style={{ height: `${v3RowHeight}px` }}
            className="relative flex shrink-0 items-center justify-between border-b border-[#2B2B31] px-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('V3')}
                title="Target Track V3"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] font-mono-tabular text-[10px] font-bold transition-colors ${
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
                className="flex h-4 w-4 items-center justify-center rounded-[3px] bg-[#A94B75]/35 text-pink-200 hover:bg-[#A94B75] hover:text-white transition-colors"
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
                className="absolute left-2 top-full z-50 mt-0.5 w-48 rounded-md border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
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
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] font-mono-tabular text-[10px] font-bold transition-colors ${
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
                title="Stack another Rider Tracker at playhead"
                className="flex h-4 w-4 items-center justify-center rounded-[3px] bg-amber-500/30 text-amber-200 hover:bg-amber-500 hover:text-[#111317] transition-colors"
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

          {/* VO Stacked Overlay Videos & Rear-Cam PiP (auto-appears when stacked) */}
          {voRowHeight > 0 && (
            <div
              style={{ height: `${voRowHeight}px` }}
              className="flex shrink-0 items-center justify-between border-b border-[#2B2B31] bg-[#1E222B] px-2"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] bg-[#0EA5E9]/30 font-mono-tabular text-[9px] font-bold text-sky-200">
                  V+
                </span>
                <span className="truncate text-[11px] text-sky-200">Video Layers</span>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  overlayVideoFilesRef.current?.click();
                }}
                title="Stack another Overlay / PiP video file on top"
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] bg-[#0EA5E9]/35 text-sky-100 hover:bg-[#0EA5E9] hover:text-white transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* V1 Primary Video Track */}
          <div className="relative flex h-[50px] shrink-0 items-center justify-between border-b-2 border-[#34343C] px-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('V1')}
                title="Target Track V1"
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] font-mono-tabular text-[10px] font-bold transition-colors ${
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
                title="Add video clips, stack overlay videos on top, or add Rear-Cam PiP"
                className="flex h-4 w-4 items-center justify-center rounded-[3px] bg-[#2680EB]/35 text-sky-200 hover:bg-[#2680EB] hover:text-white transition-colors"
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
                className="absolute left-2 bottom-full z-50 mb-0.5 w-56 rounded-md border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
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
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] font-mono-tabular text-[10px] font-bold transition-colors ${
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
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] font-mono-tabular text-[10px] font-bold transition-colors ${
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
                title="Add music or stack multiple audio files on top of each other"
                className="flex h-4 w-4 items-center justify-center rounded-[3px] bg-teal-500/35 text-teal-200 hover:bg-teal-500 hover:text-[#111317] transition-colors"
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
                className="absolute left-2 bottom-full z-50 mb-0.5 w-56 rounded-md border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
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

          {/* T1 Telemetry Sync Data Track + Extra FITs */}
          <div className="relative flex h-[40px] shrink-0 items-center justify-between px-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => toggleTrackTarget('T1')}
                className={`flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] font-mono-tabular text-[10px] font-bold ${
                  targetedTracks.T1
                    ? 'bg-[#D97706] text-white'
                    : 'bg-[#2B2B32] text-[#9A9AA6]'
                }`}
              >
                T1
              </button>
              <span className="truncate text-[11px] text-[#C5C5CE]">Telemetry</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenAddMenu((m) => (m === 'telemetry' ? null : 'telemetry'));
                }}
                title="Add Ghost PR or Group Ride Teammate .FIT/.GPX files"
                className="flex h-4 w-4 items-center justify-center rounded-[3px] bg-amber-500/30 text-amber-200 hover:bg-amber-500 hover:text-[#111317] transition-colors"
              >
                <Plus className="h-3 w-3" />
              </button>
              <span className="font-mono-tabular text-[10px] text-[#8E8E98]">
                {project.syncOffsetMs >= 0 ? '+' : ''}
                {(project.syncOffsetMs / 1000).toFixed(1)}s
              </span>
            </div>
            {openAddMenu === 'telemetry' && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-2 bottom-full z-50 mb-0.5 w-56 rounded-md border border-white/15 bg-[#181B20] p-1 shadow-xl text-[11px]"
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

        {/* SCROLLABLE PREMIERE PRO 2026 TIMELINE LANES */}
        <div
          ref={tracksScrollRef}
          onWheel={handleTimelineWheel}
          onScroll={(e) => {
            if (headersScrollRef.current) {
              headersScrollRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          className="relative flex-1 overflow-x-auto overflow-y-auto bg-[#18181B]"
        >
          <div className="relative min-h-full" style={{ width: `${trackWidth}px` }}>
            {/* PREMIERE PRO 2026 TIME RULER + RENDER STATUS BAR */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="relative h-7 cursor-ew-resize border-b border-[#2D2D32] bg-[#1C1C20]"
            >
              {/* Major SMPTE Ticks + Sub-Ticks */}
              {ticks.map((sec) => {
                const wholeSec = Math.floor(sec);
                const fracFrames = Math.round((sec - wholeSec) * 30);
                return (
                  <React.Fragment key={sec}>
                    <div
                      className="pointer-events-none absolute top-0 bottom-1 border-l border-[#3A3A44] pl-1 pt-0.5 font-mono-tabular text-[9px] text-[#9494A0] whitespace-nowrap"
                      style={{ left: `${sec * pxPerSec}px` }}
                    >
                      {String(Math.floor(wholeSec / 3600)).padStart(2, '0')}:
                      {String(Math.floor((wholeSec % 3600) / 60)).padStart(2, '0')}:
                      {String(wholeSec % 60).padStart(2, '0')}:
                      {String(fracFrames).padStart(2, '0')}
                    </div>
                    {[1, 2, 3, 4].map((sub) => {
                      const subSec = sec + (tickStep * sub) / 5;
                      if (subSec > fullTimelineSec + tickStep) return null;
                      return (
                        <div
                          key={sub}
                          className="pointer-events-none absolute bottom-1 h-1.5 border-l border-[#2C2C34]"
                          style={{ left: `${subSec * pxPerSec}px` }}
                        />
                      );
                    })}
                  </React.Fragment>
                );
              })}

              {/* Signature Premiere Pro Render Status Bar (Emerald Ready + Amber on Transitions) */}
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

              {/* Climb / Sprint Segment Spans */}
              {(project.segments ?? []).map((seg) => {
                const left = (introDur + seg.startTimeSec) * pxPerSec;
                const width = Math.max(12, (seg.endTimeSec - seg.startTimeSec) * pxPerSec);
                const isClimb = seg.kind === 'climb';
                return (
                  <button
                    key={seg.id}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => onSeek(introDur + seg.startTimeSec + 0.1)}
                    title={`${seg.kind.toUpperCase()}: ${seg.name}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute bottom-[3px] h-2 truncate px-1 text-left font-mono-tabular text-[7px] font-bold leading-none ${
                      isClimb
                        ? 'bg-amber-500/30 text-amber-200 hover:bg-amber-500/45'
                        : 'bg-emerald-500/30 text-emerald-200 hover:bg-emerald-500/45'
                    }`}
                  >
                    {seg.name}
                  </button>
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
                    title={`${hl.label}: ${hl.valueText} (Click to jump)`}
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

              {/* Premiere Pro Green Sequence Markers */}
              {(project.customLapMarkersSec ?? []).map((lapSec, idx) => (
                <button
                  key={`lap-${lapSec}-${idx}`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onSeek(introDur + lapSec)}
                  title={`Marker #${idx + 1} @ ${formatSmpteTimecode(introDur + lapSec)}`}
                  className="absolute top-0.5 z-10 -translate-x-1/2"
                  style={{ left: `${(introDur + lapSec) * pxPerSec}px` }}
                >
                  <span className="flex h-3.5 items-center rounded-t-[2px] rounded-b-[4px] bg-[#22C55E] px-1 font-mono-tabular text-[8px] font-bold text-[#09130D] shadow-xs">
                    M{idx + 1}
                  </span>
                </button>
              ))}
            </div>

            {/* TRACK V3: GRAPHICS / TEXT + STACKED IMAGE OVERLAYS + FT SPONSOR POPUPS */}
            <div
              style={{ height: `${v3RowHeight}px` }}
              className="relative border-b border-[#28282E] bg-[#19191D]"
            >
              {project.textOverlays.map((txt) => {
                const left = (introDur + txt.startTimeSec) * pxPerSec;
                const width = Math.max(14, (txt.endTimeSec - txt.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'text' && selection.id === txt.id;
                return (
                  <div
                    key={txt.id}
                    onClick={() => onSelect({ kind: 'text', id: txt.id })}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: '3px',
                      height: v3GraphicRows === 1 ? '26px' : '21px',
                    }}
                    className={`group absolute flex cursor-pointer items-center overflow-hidden rounded-[3px] border text-left text-[10px] font-medium transition-colors ${
                      isSel
                        ? 'border-white bg-[#A94B75] text-white'
                        : 'border-[#C4668F]/50 bg-[#7E3757] text-[#FCE7F3] hover:bg-[#914065]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'text', txt.id, 'left', txt.startTimeSec, txt.endTimeSec)
                      }
                      title="Trim Graphic In"
                      className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                    <span className="flex h-full items-center bg-black/25 px-1 font-mono-tabular text-[8px] font-bold text-pink-200">
                      T
                    </span>
                    <span className="truncate px-1.5">{txt.text}</span>
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'text', txt.id, 'right', txt.startTimeSec, txt.endTimeSec)
                      }
                      title="Trim Graphic Out"
                      className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                  </div>
                );
              })}

              {/* Stacked Image / Logo Graphic Files on V3 */}
              {graphicOverlays.map((g) => {
                const left = (introDur + g.startTimeSec) * pxPerSec;
                const width = Math.max(16, (g.endTimeSec - g.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'graphic' && selection.id === g.id;
                const hasTextRow =
                  project.textOverlays.length > 0 ||
                  (project.hud.showSponsorPopups && (project.sponsorPopups?.length ?? 0) > 0);
                const rowIdx = (hasTextRow ? 1 : 0) + g.lane;
                return (
                  <div
                    key={g.id}
                    onClick={() => onSelect({ kind: 'graphic', id: g.id })}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${3 + rowIdx * 24}px`,
                      height: v3GraphicRows === 1 ? '26px' : '21px',
                    }}
                    className={`group absolute flex cursor-pointer items-center overflow-hidden rounded-[3px] border text-left text-[10px] font-medium transition-colors ${
                      isSel
                        ? 'border-white bg-[#9333EA] text-white'
                        : 'border-fuchsia-400/55 bg-[#6B21A8] text-fuchsia-100 hover:bg-[#7E22CE]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'graphic', g.id, 'left', g.startTimeSec, g.endTimeSec)
                      }
                      title="Trim Graphic In"
                      className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                    <span className="flex h-full items-center bg-black/25 px-1 font-mono-tabular text-[8px] font-bold text-fuchsia-200">
                      IMG
                    </span>
                    <span className="truncate px-1.5">{g.name}</span>
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'graphic', g.id, 'right', g.startTimeSec, g.endTimeSec)
                      }
                      title="Trim Graphic Out"
                      className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                  </div>
                );
              })}

              {/* Sponsored Lower-Third Mid-Roll Popups on Track V3 */}
              {project.hud.showSponsorPopups &&
                (project.sponsorPopups ?? []).map((sp) => {
                  const left = (introDur + sp.timeSec) * pxPerSec;
                  const width = Math.max(16, sp.durationSec * pxPerSec);
                  return (
                    <button
                      key={sp.id}
                      onClick={() => onSeek(introDur + sp.timeSec + 0.4)}
                      title={`Sponsor Popup: ${sp.sponsorName} — ${sp.headline} (Click to preview)`}
                      style={{ left: `${left}px`, width: `${width}px`, top: '4px', height: '20px' }}
                      className="absolute flex items-center overflow-hidden rounded-[3px] border border-[#288FD4]/75 bg-[#12456D] px-1 text-left text-[9px] font-semibold text-sky-100 hover:bg-[#19598B]"
                    >
                      <span className="truncate">FT · {sp.headline}</span>
                    </button>
                  );
                })}
            </div>

            {/* TRACK V2: STACKED RIDER TRACKERS (PREMIERE GOLD-AMBER CLIPS + KEYFRAMES) */}
            <div
              style={{ height: `${v2RowHeight}px` }}
              className="relative border-b border-[#28282E] bg-[#18181C]"
            >
              {project.riderTrackers.map((tr) => {
                const left = (introDur + tr.startTimeSec) * pxPerSec;
                const width = Math.max(14, (tr.endTimeSec - tr.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'tracker' && selection.id === tr.id;
                const lane = trackerLaneMap.map.get(tr.id) ?? 0;
                return (
                  <div
                    key={tr.id}
                    onClick={() => onSelect({ kind: 'tracker', id: tr.id })}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${3 + lane * 24}px`,
                      height: trackerLaneMap.rowCount === 1 ? '26px' : '21px',
                    }}
                    className={`group absolute flex cursor-pointer items-center overflow-hidden rounded-[3px] border text-left text-[10px] font-medium transition-colors ${
                      isSel
                        ? 'border-white bg-[#B67C23] text-white'
                        : 'border-[#D99B38]/45 bg-[#7A5318] text-[#FEF3C7] hover:bg-[#8E611D]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'tracker', tr.id, 'left', tr.startTimeSec, tr.endTimeSec)
                      }
                      className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                    <span className="flex h-full items-center bg-black/25 px-1 font-mono-tabular text-[8px] font-bold text-amber-200">
                      fx
                    </span>
                    <span className="truncate px-1.5">{tr.riderName}</span>
                    {tr.keyframes.map((kf, idx) => {
                      const rel = (kf.timeSec - tr.startTimeSec) * pxPerSec;
                      if (rel < 8 || rel > width - 6) return null;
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
                        startItemTrim(e, 'tracker', tr.id, 'right', tr.startTimeSec, tr.endTimeSec)
                      }
                      className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                  </div>
                );
              })}
            </div>

            {/* TRACK VO: STACKED OVERLAY VIDEO LAYERS + SYNCED REAR-CAM PIP */}
            {voRowHeight > 0 && (
              <div
                style={{ height: `${voRowHeight}px` }}
                className="relative border-b border-[#28282E] bg-[#161922]"
              >
                {overlayVideos.map((ov) => {
                  const left = (introDur + ov.startTimeSec) * pxPerSec;
                  const width = Math.max(16, (ov.endTimeSec - ov.startTimeSec) * pxPerSec);
                  const isSel = selection?.kind === 'overlayVideo' && selection.id === ov.id;
                  return (
                    <div
                      key={ov.id}
                      onClick={() => onSelect({ kind: 'overlayVideo', id: ov.id })}
                      style={{
                        left: `${left}px`,
                        width: `${width}px`,
                        top: `${3 + ov.lane * 24}px`,
                        height: '21px',
                      }}
                      className={`group absolute flex cursor-pointer items-center overflow-hidden rounded-[3px] border text-left text-[10px] font-medium transition-colors ${
                        isSel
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
                            'left',
                            ov.startTimeSec,
                            ov.endTimeSec
                          )
                        }
                        title="Trim Video Layer In"
                        className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                      />
                      <span className="flex h-full items-center bg-black/30 px-1 font-mono-tabular text-[8px] font-bold text-sky-200">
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
                            'right',
                            ov.startTimeSec,
                            ov.endTimeSec
                          )
                        }
                        title="Trim Video Layer Out"
                        className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                      />
                    </div>
                  );
                })}
                {project.rearCam?.enabled && (
                  <div
                    onClick={() => {
                      onSelect(null);
                      onSeek(introDur + 0.2);
                    }}
                    title={`Synced Rear-Cam PiP: ${project.rearCam.name}`}
                    style={{
                      left: `${introOffsetPx}px`,
                      width: `${Math.max(16, totalDurationSec * pxPerSec)}px`,
                      top: `${3 + (voVideoRowCount - 1) * 24}px`,
                      height: '21px',
                    }}
                    className="absolute flex cursor-pointer items-center overflow-hidden rounded-[3px] border border-amber-400/60 bg-[#78350F]/85 px-1.5 text-[10px] font-medium text-amber-100 hover:bg-[#92400E]"
                  >
                    <span className="mr-1.5 font-mono-tabular text-[8px] font-bold text-amber-300">
                      REAR PiP
                    </span>
                    <span className="truncate">
                      {project.rearCam.name} · {(project.rearCam.syncOffsetMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* TRACK V1: INTRO SLATE + PREMIERE PRO 2026 VIDEO CLIPS + TRANSITION BOWTIES + MVR + OUTRO */}
            <div className="relative h-[50px] border-b-2 border-[#34343C] bg-[#1A1A1F]">
              {introDur > 0 && (
                <div
                  onClick={() => onSeek(introDur * 0.45)}
                  title={`Peloton Roll-Call Intro Slate (${introDur}s) — Click to preview`}
                  style={{ left: '0px', width: `${Math.max(10, introDur * pxPerSec)}px` }}
                  className="absolute top-[3px] bottom-[3px] flex cursor-pointer items-center justify-center overflow-hidden rounded-[3px] border border-sky-400/70 bg-[#144374] px-1 font-mono-tabular text-[9px] font-bold text-sky-100 hover:bg-[#1B5591] transition-colors"
                >
                  <span className="truncate">INTRO {introDur}s</span>
                </div>
              )}

              {placements.map((p, idx) => {
                const left = (introDur + p.timelineStartSec) * pxPerSec;
                const width = Math.max(8, p.timelineDurationSec * pxPerSec);
                const isSel = selection?.kind === 'clip' && selection.id === p.clip.id;
                const isDropReorder =
                  dropClipIdx === idx && dragClipIdx !== null && dragClipIdx !== idx;
                const hasFx =
                  p.clip.colorLook !== 'original' ||
                  p.clip.stabilize ||
                  p.clip.speedMultiplier !== 1;

                const isTransSel =
                  selection?.kind === 'transition' && selection.id === p.clip.id;
                const transMeta =
                  TRANSITION_OPTIONS.find((t) => t.id === p.clip.transitionOut) ??
                  TRANSITION_OPTIONS[0];
                const hasNextClip = idx < placements.length - 1;
                const isCutHovered = hoverCutClipId === p.clip.id;

                // Premiere Pro Transition Bowtie Position & Width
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
                      draggable={!project.trackMeta.v1Locked && activeTool === 'select'}
                      onDragStart={(e) => {
                        setDragClipIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', `clip:${idx}`);
                      }}
                      onDragOver={(e) => {
                        if (isTransitionDragEvent(e.dataTransfer) && hasNextClip) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                          setHoverCutClipId(p.clip.id);
                        } else if (dragClipIdx !== null) {
                          e.preventDefault();
                          setDropClipIdx(idx);
                        }
                      }}
                      onDragLeave={() => {
                        if (dropClipIdx === idx) setDropClipIdx(null);
                        if (hoverCutClipId === p.clip.id) setHoverCutClipId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const droppedTr = extractDraggedTransition(e.dataTransfer);
                        if (droppedTr && hasNextClip) {
                          const meta = TRANSITION_OPTIONS.find((t) => t.id === droppedTr);
                          onApplyTransition(
                            p.clip.id,
                            droppedTr,
                            meta?.defaultDurationSec ?? 0.6
                          );
                          setHoverCutClipId(null);
                          return;
                        }
                        if (dragClipIdx !== null && dragClipIdx !== idx) {
                          onReorderClips(dragClipIdx, idx);
                        }
                        setDragClipIdx(null);
                        setDropClipIdx(null);
                      }}
                      onDragEnd={() => {
                        setDragClipIdx(null);
                        setDropClipIdx(null);
                        setHoverCutClipId(null);
                      }}
                      onClick={(e) => {
                        if (activeTool === 'razor' && !project.trackMeta.v1Locked) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const rawRideSec =
                            p.timelineStartSec + (e.clientX - rect.left) / Math.max(0.05, pxPerSec);
                          const snappedFull = applySnap(introDur + rawRideSec);
                          onSplitClipAt(p.clip.id, Math.max(0, snappedFull - introDur));
                        } else {
                          onSelect({ kind: 'clip', id: p.clip.id });
                        }
                      }}
                      style={{ left: `${left}px`, width: `${Math.max(4, width - 1)}px` }}
                      className={`group absolute top-[3px] bottom-[3px] flex flex-col justify-between overflow-hidden rounded-[3px] border transition-colors ${
                        isDropReorder
                          ? 'border-[#F59E0B] bg-[#5C4B24] ring-1 ring-[#F59E0B]'
                          : activeTool === 'razor'
                          ? 'cursor-crosshair border-rose-400/70 bg-[#2C4B78]'
                          : isSel
                          ? 'cursor-grab border-[#FFFFFF] bg-[#3B639C]'
                          : 'cursor-grab border-[#4E7AB5]/55 bg-[#2A4974] hover:bg-[#315586]'
                      }`}
                    >
                      {/* Premiere Pro Spectrum 2 Clip Top Strip */}
                      <div className="flex h-[18px] items-center justify-between gap-1 bg-black/22 px-1.5">
                        <div className="flex min-w-0 items-center gap-1">
                          <span
                            className={`rounded-[2px] px-1 font-mono-tabular text-[8px] font-bold leading-tight ${
                              hasFx
                                ? 'bg-[#A855F7]/75 text-white'
                                : 'bg-white/15 text-slate-300'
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

                      {/* Clip Body Metadata + Subtle Filmstrip Horizon */}
                      <div className="flex items-center justify-between px-1.5 pb-1 font-mono-tabular text-[9px] text-[#C8D9F0]/85">
                        <span>{p.timelineDurationSec.toFixed(1)}s</span>
                        <span className="truncate ml-2">
                          {p.clip.stabilize ? 'STAB · ' : ''}
                          {p.clip.colorLook}
                        </span>
                      </div>

                      {/* Left Trim Handle */}
                      {activeTool !== 'razor' && !project.trackMeta.v1Locked && (
                        <div
                          onMouseDown={(e) =>
                            startClipTrim(
                              e,
                              p.clip.id,
                              'left',
                              p.clip.trimStartSec,
                              p.clip.trimEndSec,
                              p.clip.sourceDurationSec,
                              p.clip.speedMultiplier
                            )
                          }
                          onClick={(e) => e.stopPropagation()}
                          title="Drag to trim In-point"
                          className="absolute top-0 bottom-0 left-0 z-10 w-2 cursor-ew-resize bg-rose-400/0 transition-colors group-hover:bg-rose-400/55"
                        />
                      )}

                      {/* Right Trim Handle */}
                      {activeTool !== 'razor' && !project.trackMeta.v1Locked && (
                        <div
                          onMouseDown={(e) =>
                            startClipTrim(
                              e,
                              p.clip.id,
                              'right',
                              p.clip.trimStartSec,
                              p.clip.trimEndSec,
                              p.clip.sourceDurationSec,
                              p.clip.speedMultiplier
                            )
                          }
                          onClick={(e) => e.stopPropagation()}
                          title="Drag to trim Out-point"
                          className="absolute top-0 bottom-0 right-0 z-10 w-2 cursor-ew-resize bg-rose-400/0 transition-colors group-hover:bg-rose-400/55"
                        />
                      )}
                    </div>

                    {/* PREMIERE PRO INLINE TRANSITION BOWTIE & DRAG-DROP CUT SEAM */}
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
                            onApplyTransition(
                              p.clip.id,
                              droppedTr,
                              meta?.defaultDurationSec ?? 0.6
                            );
                          }
                          setHoverCutClipId(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect({ kind: 'transition', id: p.clip.id });
                        }}
                        title={
                          p.clip.transitionOut === 'cut'
                            ? 'Cut Point — Drop a transition here or click to add one'
                            : `${transMeta.label} (${p.clip.transitionDurationSec.toFixed(2)}s) — Click to modify or drag edges to resize`
                        }
                        style={
                          p.clip.transitionOut !== 'cut'
                            ? {
                                left: `${transLeftPx}px`,
                                width: `${transPxWidth}px`,
                              }
                            : {
                                left: `${cutPxX - (draggingTransition ? 22 : 10)}px`,
                                width: `${draggingTransition ? 44 : 20}px`,
                              }
                        }
                        className={`group/tr absolute top-[3px] bottom-[3px] z-20 flex cursor-pointer items-center justify-center transition-all ${
                          isCutHovered
                            ? 'rounded-[3px] border-2 border-[#3892F3] bg-[#2680EB]/55 shadow-lg'
                            : draggingTransition
                            ? 'rounded-[3px] border border-dashed border-[#3892F3] bg-[#2680EB]/25'
                            : p.clip.transitionOut !== 'cut'
                            ? `rounded-[2px] border ${
                                isTransSel
                                  ? 'border-white ring-1 ring-white bg-[#C88432]'
                                  : 'border-[#E6A756]/80 bg-[#9C6521]/92 hover:bg-[#B87728]'
                              }`
                            : 'hover:bg-white/10'
                        }`}
                      >
                        {isCutHovered ? (
                          <span className="font-mono-tabular text-[8px] font-bold text-white">
                            DROP
                          </span>
                        ) : p.clip.transitionOut !== 'cut' ? (
                          <>
                            {/* Premiere Pro diagonal bowtie split line */}
                            <svg
                              viewBox="0 0 40 44"
                              preserveAspectRatio="none"
                              className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
                            >
                              <polygon points="0,44 40,0 40,44" fill="#000000" />
                              <line x1="0" y1="44" x2="40" y2="0" stroke="#FFFBEB" strokeWidth="1.2" />
                            </svg>
                            <span className="relative z-10 truncate px-1 font-mono-tabular text-[8px] font-bold tracking-tight text-white drop-shadow-xs">
                              {transMeta.short}
                            </span>

                            {/* Left edge transition duration resize */}
                            <div
                              onMouseDown={(e) =>
                                startTransitionResize(
                                  e,
                                  p.clip.id,
                                  'left',
                                  p.clip.transitionDurationSec
                                )
                              }
                              onClick={(e) => e.stopPropagation()}
                              title="Drag to adjust transition duration"
                              className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover/tr:bg-white/60"
                            />
                            {/* Right edge transition duration resize */}
                            <div
                              onMouseDown={(e) =>
                                startTransitionResize(
                                  e,
                                  p.clip.id,
                                  'right',
                                  p.clip.transitionDurationSec
                                )
                              }
                              onClick={(e) => e.stopPropagation()}
                              title="Drag to adjust transition duration"
                              className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover/tr:bg-white/60"
                            />
                          </>
                        ) : draggingTransition ? (
                          <span className="font-mono-tabular text-[8px] font-bold text-[#93C5FD]">
                            +CUT
                          </span>
                        ) : (
                          <span className="h-5 w-[2px] rounded-full bg-white/0 group-hover/tr:bg-[#3892F3]" />
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Most Valuable Rider (MVR) Card Block on V1 right before Outro */}
              {mvrDur > 0 && (
                <div
                  onClick={() => {
                    onSelect({ kind: 'mvr' });
                    onSeek(introDur + totalDurationSec + mvrDur * 0.5);
                  }}
                  title={`Most Valuable Rider: ${project.mvrCard?.riderName ?? 'MVR'} (${mvrDur}s) — Click to preview & edit in Inspector`}
                  style={{
                    left: `${(introDur + totalDurationSec) * pxPerSec}px`,
                    width: `${Math.max(10, mvrDur * pxPerSec)}px`,
                  }}
                  className={`absolute top-[3px] bottom-[3px] flex cursor-pointer items-center justify-center overflow-hidden rounded-[3px] border px-1 font-mono-tabular text-[9px] font-semibold transition-colors ${
                    selection?.kind === 'mvr'
                      ? 'border-white ring-1 ring-white bg-[#B45309] text-white'
                      : 'border-[#F59E0B]/70 bg-[#784414] text-amber-100 hover:bg-[#925318]'
                  }`}
                >
                  <span className="truncate">MVR {mvrDur}s</span>
                </div>
              )}

              {/* Animated Outro Card Block on V1 */}
              {outroDur > 0 && (
                <div
                  onClick={() => {
                    onSelect({ kind: 'outro' });
                    onSeek(introDur + totalDurationSec + mvrDur + outroDur * 0.55);
                  }}
                  title={`Ride Summary Outro (${outroDur}s) — Click to preview & edit in Inspector`}
                  style={{
                    left: `${(introDur + totalDurationSec + mvrDur) * pxPerSec}px`,
                    width: `${Math.max(10, outroDur * pxPerSec)}px`,
                  }}
                  className={`absolute top-[3px] bottom-[3px] flex cursor-pointer items-center justify-center overflow-hidden rounded-[3px] border px-1 font-mono-tabular text-[9px] font-semibold transition-colors ${
                    selection?.kind === 'outro'
                      ? 'border-white ring-1 ring-white bg-[#0F766E] text-white'
                      : 'border-emerald-400/55 bg-[#1B5C4B] text-emerald-100 hover:bg-[#22715D]'
                  }`}
                >
                  <span className="truncate">OUTRO {outroDur}s</span>
                </div>
              )}
            </div>

            {/* TRACK A1: PREMIERE PRO SEAFOAM AUDIO CLIP + CENTERED STEREO WAVEFORM + RUBBER BAND */}
            <div className="relative h-8 border-b border-[#28282E] bg-[#17181B]">
              <div
                style={{
                  left: `${introOffsetPx}px`,
                  width: `${Math.max(10, totalDurationSec * pxPerSec)}px`,
                }}
                className={`relative top-[3px] h-[26px] overflow-hidden rounded-[3px] border ${
                  project.audio.a1Muted
                    ? 'border-white/10 bg-[#22252A] opacity-40'
                    : 'border-[#339382]/55 bg-[#1A584E]'
                }`}
              >
                <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-1 opacity-55">
                  {Array.from({
                    length: Math.min(240, Math.max(12, Math.floor((totalDurationSec * pxPerSec) / 5))),
                  }).map((_, i) => (
                    <span
                      key={i}
                      className="w-[2px] shrink-0 rounded-full bg-[#6EE7B7]"
                      style={{
                        height: `${18 + Math.abs(Math.sin(i * 0.63) * Math.cos(i * 0.21)) * 78}%`,
                      }}
                    />
                  ))}
                </div>
                <div
                  className="pointer-events-none absolute inset-x-0 h-[1px] bg-white/60"
                  style={{ top: `${Math.round((1 - project.audio.a1Volume * 0.8) * 100)}%` }}
                />
                <div className="relative z-10 flex h-full items-center px-2">
                  <span className="flex items-center gap-1 rounded-[2px] bg-black/35 px-1.5 py-0.5 text-[9px] font-medium text-[#D1FAE5]">
                    <Wind className="h-2.5 w-2.5" />
                    Camera Audio · Wind: {project.audio.windNoiseReducer.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>

            {/* TRACK A2: MUSIC TRACK + STACKED EXTRA AUDIO LAYERS + BEAT MARKERS */}
            <div
              style={{ height: `${a2RowHeight}px` }}
              className="relative border-b border-[#28282E] bg-[#16171A]"
            >
              {project.audio.musicName ? (
                <div
                  style={{ width: `${Math.max(16, fullTimelineSec * pxPerSec)}px` }}
                  className={`relative top-[3px] h-[25px] overflow-hidden rounded-[3px] border ${
                    project.audio.a2Muted
                      ? 'border-white/10 bg-[#22252A] opacity-40'
                      : 'border-[#2D9DA8]/55 bg-[#194E59]'
                  }`}
                >
                  <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-1 opacity-45">
                    {Array.from({
                      length: Math.min(240, Math.max(12, Math.floor((fullTimelineSec * pxPerSec) / 5))),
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
                  <div
                    className="pointer-events-none absolute inset-x-0 h-[1px] bg-white/60"
                    style={{ top: `${Math.round((1 - project.audio.a2Volume * 0.8) * 100)}%` }}
                  />
                  <div className="relative z-10 flex h-full items-center px-2">
                    <span className="truncate rounded-[2px] bg-black/35 px-1.5 py-0.5 text-[9px] font-medium text-[#CCFBF1]">
                      {project.audio.musicName}
                      {project.beatSync ? ` · ${project.beatSync.bpm} BPM` : ''}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex h-[28px] items-center px-3 text-[10px] text-[#5B5B66]">
                  Click + on A2 to add music or stack extra audio layers · Beat grid: {project.beatSync?.bpm ?? 124} BPM
                </div>
              )}

              {/* Stacked Extra Audio Files (Commentary, SFX, Secondary Music) */}
              {extraAudios.map((ea) => {
                const left = ea.startTimeSec * pxPerSec;
                const width = Math.max(18, (ea.endTimeSec - ea.startTimeSec) * pxPerSec);
                const isSel = selection?.kind === 'extraAudio' && selection.id === ea.id;
                return (
                  <div
                    key={ea.id}
                    onClick={() => onSelect({ kind: 'extraAudio', id: ea.id })}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${31 + ea.lane * 24}px`,
                      height: '21px',
                    }}
                    className={`group absolute flex cursor-pointer items-center overflow-hidden rounded-[3px] border text-left text-[10px] font-medium transition-colors ${
                      ea.muted
                        ? 'border-white/15 bg-[#22252A] text-slate-400 opacity-55'
                        : isSel
                        ? 'border-white bg-[#0D9488] text-white'
                        : 'border-teal-400/55 bg-[#115E59] text-teal-100 hover:bg-[#0F766E]'
                    }`}
                  >
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'extraAudio', ea.id, 'left', ea.startTimeSec, ea.endTimeSec)
                      }
                      title="Trim Audio Layer In"
                      className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                    <span className="flex h-full items-center bg-black/30 px-1 font-mono-tabular text-[8px] font-bold text-teal-200">
                      A{ea.lane + 3}
                    </span>
                    <span className="truncate px-1.5">
                      {ea.name} · {Math.round(ea.volume * 100)}%
                    </span>
                    <div
                      onMouseDown={(e) =>
                        startItemTrim(e, 'extraAudio', ea.id, 'right', ea.startTimeSec, ea.endTimeSec)
                      }
                      title="Trim Audio Layer Out"
                      className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                    />
                  </div>
                );
              })}

              {/* Musical Beat Ticks & Beat-Drop Gold Diamonds */}
              {(project.beatSync?.beatTimesSec ?? []).slice(0, 260).map((bSec, i) => {
                const bx = (introDur + bSec) * pxPerSec;
                if (bx > trackWidth) return null;
                return (
                  <span
                    key={`bt-${i}`}
                    className="pointer-events-none absolute top-0 bottom-0 w-[1px] bg-cyan-300/25"
                    style={{ left: `${bx}px` }}
                  />
                );
              })}
              {(project.beatSync?.dropTimesSec ?? []).map((dSec, i) => (
                <button
                  key={`drop-${i}`}
                  onClick={() => onSeek(introDur + dSec)}
                  title={`Beat Drop @ ${(introDur + dSec).toFixed(1)}s`}
                  style={{ left: `${(introDur + dSec) * pxPerSec}px` }}
                  className="absolute top-1 z-10 -translate-x-1/2"
                >
                  <span className="block h-2 w-2 rotate-45 border border-black/70 bg-amber-400" />
                </button>
              ))}
            </div>

            {/* TRACK T1: TELEMETRY CURVE + HUD FADE-OUT RANGES */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="relative h-[40px] cursor-ew-resize bg-[#141418]"
            >
              {(project.hudFadeRanges ?? []).map((fr) => {
                const left = (introDur + fr.startTimeSec) * pxPerSec;
                const width = Math.max(12, (fr.endTimeSec - fr.startTimeSec) * pxPerSec);
                return (
                  <div
                    key={fr.id}
                    title={`HUD Fade-Out (${fr.startTimeSec.toFixed(1)}s–${fr.endTimeSec.toFixed(1)}s)`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className="pointer-events-none absolute top-0 bottom-0 border-x border-rose-400/50 bg-rose-500/15 px-1 pt-0.5"
                  >
                    <span className="font-mono-tabular text-[8px] font-bold text-rose-300">
                      HUD FADE
                    </span>
                  </div>
                );
              })}

              <svg
                width={telemetryPaths.w}
                height={telemetryPaths.h}
                style={{ marginLeft: `${introOffsetPx}px` }}
                className="mt-0.5 block overflow-visible"
              >
                <path
                  d={telemetryPaths.eleD}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="1.4"
                  strokeOpacity="0.65"
                />
                <path
                  d={telemetryPaths.speedD}
                  fill="none"
                  stroke="#3892F3"
                  strokeWidth="1.7"
                />
              </svg>
              <div className="pointer-events-none absolute right-2 top-1 flex items-center gap-2 font-mono-tabular text-[9px] text-[#787884]">
                <span className="text-[#3892F3]">Speed</span>
                <span className="text-emerald-400">Elevation</span>
              </div>
            </div>

            {/* PREMIERE PRO 2026 COBALT-BLUE CTI PLAYHEAD */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-[1.5px] bg-[#3892F3]"
              style={{ left: `${playheadSec * pxPerSec}px` }}
            >
              {/* Classic Premiere Pro Pentagon CTI Cap */}
              <svg
                width="13"
                height="13"
                viewBox="0 0 13 13"
                className="absolute -left-[6px] top-0 drop-shadow-xs"
              >
                <path d="M1 0 H12 V7.5 L6.5 13 L1 7.5 Z" fill="#3892F3" />
                <path d="M3 2 H10 V6.5 L6.5 10 L3 6.5 Z" fill="#6CB4FF" fillOpacity="0.45" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* PREMIERE PRO 2026 BOTTOM TIMELINE ZOOM FOOTER BAR (0.05px/s ~0px -> 360px/s) */}
      <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#2D2D32] bg-[#1F1F23] px-3 text-[10px] text-[#8A8A96]">
        <div className="flex items-center gap-3">
          <span>
            {draggingTransition
              ? 'Drop transition directly onto any glowing Cut Point on Track V1'
              : 'Tip: Ctrl+Scroll or drag slider to zoom from ~0px/s full-ride overview to frame-level (360px/s)'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              setPxPerSec((z) => Math.max(MIN_PX_PER_SEC, Number((z * 0.65).toFixed(3))))
            }
            title="Zoom Out toward 0px/s (-)"
            className="text-[#8E8E98] hover:text-white"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={pxToSlider(pxPerSec)}
            onChange={(e) => setPxPerSec(Number(sliderToPx(parseFloat(e.target.value)).toFixed(3)))}
            className="studio-slider w-32"
            title="Logarithmic Timeline Zoom (0.05px/s to 360px/s)"
          />
          <button
            onClick={() =>
              setPxPerSec((z) => Math.min(MAX_PX_PER_SEC, Number((z * 1.45).toFixed(3))))
            }
            title="Zoom In (+)"
            className="text-[#8E8E98] hover:text-white"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          <span className="w-14 text-right font-mono-tabular text-[9px] text-[#72727D]">
            {pxPerSec < 1
              ? `${pxPerSec.toFixed(2)}px/s`
              : `${Math.round(pxPerSec)}px/s`}
          </span>
        </div>
      </div>
    </section>
  );
};
