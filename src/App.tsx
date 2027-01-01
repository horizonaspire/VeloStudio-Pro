import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Compass,
  Download,
  FileDown,
  FilePlus2,
  FolderOpen,
  MonitorDown,
  PlayCircle,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Undo2,
  Upload,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  createDefaultWidgetOffsets,
  createDemoRideTelemetry,
  createInitialDemoProject,
} from './engine/demoRide';
import {
  renderHudLayer,
  renderIntroSlateCard,
  renderMostValuableRiderCard,
  renderOutroCard,
} from './engine/hudRenderer';
import { preloadRideOverviewTiles } from './engine/mapRenderer';
import {
  buildBeatSyncedClips,
  detectAudioBeatsFromUrl,
  generateBpmBeats,
} from './engine/beatDetector';
import {
  renderGraphicOverlays,
  renderOverlayVideos,
  renderRearCamPip,
  renderVideoTrack,
  type ClipTranscodeStatus,
} from './engine/stageCompositor';
import { uploadAndTranscodeVideo } from './engine/videoTranscoder';
import { renderTimelineAudioToWav } from './engine/offlineAudioRenderer';
import {
  deleteCustomPreset,
  deleteSavedProject,
  exportProjectFile,
  exportStyleJsonFile,
  listCustomPresets,
  listCustomStyles,
  listSavedProjects,
  loadAutosaveProject,
  loadAutosaveRide,
  loadProjectRide,
  saveAutosaveProject,
  saveAutosaveRide,
  saveCustomPreset,
  saveCustomStylesList,
  saveProjectRide,
  saveProjectToLibrary,
  type PersistedProjectBundle,
  type SavedCustomPreset,
} from './engine/storage';
import {
  anchorSyncClipsFromClip,
  computeSequenceCardsLayout,
  computeTimelinePlacements,
  evaluateTelemetryAtTimelineTime,
  extractGoproGpmfTelemetry,
  mapRideTimeToTimeline,
  mapTimelineToRideTime,
  matchClipToRide,
  parseTelemetryFile,
  readVideoCreationEpochMs,
  readVideoSyncMetadata,
  sortClipsByRideTime,
  syncAllClipsToRide,
  type MultiClipSyncOptions,
} from './engine/telemetryParser';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { useAppUpdater } from './hooks/useAppUpdater';
import { LeftDock, type LeftTab } from './components/LeftDock';
import { RightInspector, type SelectionTarget } from './components/RightInspector';
import { PreviewStage } from './components/PreviewStage';
import { SourceMonitor } from './components/SourceMonitor';
import {
  PremiereTimeline,
  type DeletableTrackItemKind,
  type MovableTrackItemKind,
} from './components/PremiereTimeline';
import { TelemetryProfileChart } from './components/TelemetryProfileChart';
import { autoTrackRiderFromSingleKeyframe } from './engine/riderAutoTracker';
import {
  extractRiderNameFromFitFilename,
  findBestRosterMatchIndex,
  normalizeRiderMatchKey,
} from './engine/fitProjectBuilder';
import {
  startVelongIntroAudio,
  type VelongIntroAudioHandle,
} from './engine/velongIntroAudio';
import { AddStyleModal } from './components/AddStyleModal';
import { AppUpdateModal } from './components/AppUpdateModal';
import {
  NewProjectWizardModal,
  type WizardBuildPayload,
} from './components/NewProjectWizardModal';
import {
  DesktopInstallModal,
  ExportModal,
  type ExportOptions,
} from './components/ExportAndInstallModals';
import {
  TutorialVideoModal,
  type TutorialQuickAction,
} from './components/TutorialVideoModal';
import { RideSyncStudioModal } from './components/RideSyncStudioModal';
import type {
  AspectRatio,
  AudioConfig,
  CustomHudStyleDefinition,
  ExtraAudioClip,
  GraphicOverlayItem,
  GroupRiderEntry,
  HudConfig,
  HudFadeRange,
  HudStyleMeta,
  IntroSlateConfig,
  LocationWaypoint,
  MediaBinItem,
  MostValuableRiderConfig,
  OutroCardConfig,
  OverlayVideoClip,
  RearCamPipConfig,
  RiderTracker,
  RideTelemetry,
  SegmentZone,
  SponsorPopup,
  StudioProject,
  SyncTimestampMode,
  TextOverlay,
  TimelineTool,
  TrackMeta,
  TransitionAlignment,
  TransitionEasing,
  TransitionType,
  VideoClip,
  WidgetKey,
} from './types/studio';

function hydrateProject(raw: StudioProject | null): StudioProject {
  const demo = createInitialDemoProject();
  if (!raw) return demo;
  return {
    ...demo,
    ...raw,
    hud: {
      ...demo.hud,
      ...raw.hud,
      showVariaRadar: false,
      showLeaderboard: raw.hud?.showLeaderboard ?? demo.hud.showLeaderboard,
      showSponsorPopups: raw.hud?.showSponsorPopups ?? demo.hud.showSponsorPopups,
      widgets: {
        ...demo.hud.widgets,
        ...(raw.hud?.widgets ?? {}),
      },
    },
    rearCam: raw.rearCam ? { ...demo.rearCam, ...raw.rearCam } : demo.rearCam,
    segments: Array.isArray(raw.segments) ? raw.segments : demo.segments,
    hudFadeRanges: Array.isArray(raw.hudFadeRanges) ? raw.hudFadeRanges : demo.hudFadeRanges,
    driftPins: raw.driftPins ?? demo.driftPins,
    customLapMarkersSec: Array.isArray(raw.customLapMarkersSec)
      ? raw.customLapMarkersSec
      : demo.customLapMarkersSec,
    locationWaypoints: Array.isArray(raw.locationWaypoints)
      ? raw.locationWaypoints
      : demo.locationWaypoints,
    introSlate: raw.introSlate
      ? { ...demo.introSlate!, ...raw.introSlate }
      : demo.introSlate,
    groupRiders: Array.isArray(raw.groupRiders) ? raw.groupRiders : demo.groupRiders,
    sponsorPopups: Array.isArray(raw.sponsorPopups) ? raw.sponsorPopups : demo.sponsorPopups,
    beatSync: raw.beatSync ? { ...demo.beatSync!, ...raw.beatSync } : demo.beatSync,
    mvrCard: raw.mvrCard
      ? { ...demo.mvrCard!, ...raw.mvrCard }
      : demo.mvrCard,
    outroCard: raw.outroCard
      ? { ...demo.outroCard!, ...raw.outroCard }
      : {
          ...demo.outroCard!,
          enabled: raw.hud?.showOutroCard ?? demo.outroCard!.enabled,
        },
    audio: {
      ...demo.audio,
      ...(raw.audio ?? {}),
    },
    trackMeta: {
      ...demo.trackMeta,
      ...(raw.trackMeta ?? {}),
    },
    overlayVideoClips: Array.isArray(raw.overlayVideoClips) ? raw.overlayVideoClips : [],
    graphicOverlays: Array.isArray(raw.graphicOverlays) ? raw.graphicOverlays : [],
    extraAudioClips: Array.isArray(raw.extraAudioClips) ? raw.extraAudioClips : [],
  };
}

export default function App() {
  const [project, setProjectRaw] = useState<StudioProject>(() =>
    hydrateProject(loadAutosaveProject())
  );
  // 40-step Undo / Redo History Stack (coalesces rapid slider/drag edits within 380ms)
  const undoStackRef = useRef<StudioProject[]>([]);
  const redoStackRef = useRef<StudioProject[]>([]);
  const lastHistoryPushTsRef = useRef<number>(0);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });

  const setProject = useCallback(
    (updater: StudioProject | ((prev: StudioProject) => StudioProject)) => {
      setProjectRaw((prev) => {
        const next =
          typeof updater === 'function'
            ? (updater as (p: StudioProject) => StudioProject)(prev)
            : updater;
        if (next === prev) return prev;
        const now = performance.now();
        if (now - lastHistoryPushTsRef.current > 380) {
          undoStackRef.current = [...undoStackRef.current.slice(-39), prev];
          lastHistoryPushTsRef.current = now;
        }
        redoStackRef.current = [];
        setHistoryCounts({
          undo: undoStackRef.current.length,
          redo: 0,
        });
        return next;
      });
    },
    []
  );

  const [ride, setRide] = useState<RideTelemetry>(() => createDemoRideTelemetry(false));
  const [ghostRide, setGhostRide] = useState<RideTelemetry | null>(() =>
    createDemoRideTelemetry(true)
  );
  const rideRef = useRef<RideTelemetry>(ride);
  rideRef.current = ride;

  // Restore saved real .FIT / .GPX / .TCX telemetry from IndexedDB on startup so reloads never revert to Stelvio Demo
  useEffect(() => {
    let cancelled = false;
    void loadAutosaveRide(project.id).then(({ ride: savedRide, ghostRide: savedGhost }) => {
      if (cancelled) return;
      if (savedRide && savedRide.sourceFormat !== 'DEMO') {
        setRide(savedRide);
      }
      if (savedGhost && savedGhost.sourceFormat !== 'DEMO') {
        setGhostRide(savedGhost);
      }
    });
    return () => {
      cancelled = true;
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically persist real imported .FIT / .GPX / .TCX rides to IndexedDB whenever ride or project changes
  useEffect(() => {
    if (ride.sourceFormat !== 'DEMO') {
      void saveAutosaveRide(ride, project.id, ghostRide);
    }
  }, [ride, ghostRide, project.id]);

  const [leftTab, setLeftTab] = useState<LeftTab>('styles');
  const [activeTool, setActiveTool] = useState<TimelineTool>('select');
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [playheadSec, setPlayheadSec] = useState(4.2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [chromaPreview, setChromaPreview] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [draggingTransition, setDraggingTransition] = useState<TransitionType | null>(null);
  const [audioLevel01, setAudioLevel01] = useState(0);

  const [savedProjects, setSavedProjects] = useState<StudioProject[]>(() =>
    listSavedProjects()
  );
  const [customPresets, setCustomPresets] = useState<SavedCustomPreset[]>(() =>
    listCustomPresets()
  );
  const [customStyles, setCustomStyles] = useState<CustomHudStyleDefinition[]>(() =>
    listCustomStyles()
  );
  const [lastAutosaveLabel, setLastAutosaveLabel] = useState('just now');
  const [toast, setToast] = useState<string | null>(null);
  const [detectingLocations, setDetectingLocations] = useState(false);
  const [videoFrameTick, setVideoFrameTick] = useState(0);
  const [transcodingClipIds, setTranscodingClipIds] = useState<string[]>([]);
  const [clipStatusMap, setClipStatusMap] = useState<Record<string, ClipTranscodeStatus>>({});
  const [importingVideoUrl, setImportingVideoUrl] = useState(false);
  const [detectingBeats, setDetectingBeats] = useState(false);
  const [hasCopiedClip, setHasCopiedClip] = useState(false);
  const copiedClipRef = useRef<{ clip: VideoClip; sourceClipId: string } | null>(null);
  const [autoTrackBusyId, setAutoTrackBusyId] = useState<string | null>(null);
  const [autoTrackProgress, setAutoTrackProgress] = useState<{ pct: number; label: string } | null>(
    null
  );
  const autoTrackAbortRef = useRef<AbortController | null>(null);
  const [inOutRange, setInOutRange] = useState<{ inSec: number | null; outSec: number | null }>({
    inSec: null,
    outSec: null,
  });
  const [loopInOut, setLoopInOut] = useState(false);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [closeProjectModalOpen, setCloseProjectModalOpen] = useState(false);
  const [projectClosed, setProjectClosed] = useState(false);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const openProjectInputRef = useRef<HTMLInputElement | null>(null);

  // Source Monitor & Media Bin (scrub & preview clips before adding to timeline)
  const [showSourceMonitor, setShowSourceMonitor] = useState(false);
  const [mediaBin, setMediaBin] = useState<MediaBinItem[]>(() =>
    createInitialDemoProject().clips.map((c) => ({
      id: `bin-${c.id}`,
      name: c.name,
      sourceType: c.sourceType,
      demoScene: c.demoScene,
      demoImageUrl: c.demoImageUrl,
      videoUrl: c.videoUrl,
      durationSec: c.sourceDurationSec,
      inSec: 0,
      outSec: c.sourceDurationSec,
    }))
  );
  const [activeSourceBinId, setActiveSourceBinId] = useState<string | null>('bin-clip-1');
  const binFileMapRef = useRef<Map<string, File>>(new Map());

  // Modals
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [addStyleModalOpen, setAddStyleModalOpen] = useState(false);
  const [newProjectWizardOpen, setNewProjectWizardOpen] = useState(false);
  const [tutorialModalOpen, setTutorialModalOpen] = useState(false);
  const [rideSyncStudioOpen, setRideSyncStudioOpen] = useState(false);
  const [rideSyncStudioClipId, setRideSyncStudioClipId] = useState<string | null>(null);

  const activeCustomStyle = useMemo(
    () =>
      project.hud.customStyleId
        ? customStyles.find((s) => s.id === project.hud.customStyleId) ?? null
        : null,
    [project.hud.customStyleId, customStyles]
  );

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const isExportingRef = useRef(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState('Preparing compositor...');
  const [exportError, setExportError] = useState<string | null>(null);
  const [unavailableExportClips, setUnavailableExportClips] = useState<
    Array<{ id: string; name: string; reason: string }>
  >([]);
  const [disablePreviewDuringRender, setDisablePreviewDuringRender] = useState(true);
  const exportCancelRef = useRef(false);
  const activeRenderJobIdRef = useRef<string | null>(null);

  // Media elements, DOM-mounted hidden video pool (prevents Chromium decode throttling) & shared Web Audio graph
  const videoPoolRef = useRef<HTMLDivElement | null>(null);
  const rawFileMapRef = useRef<Map<string, File>>(new Map());
  const transcodedClipSetRef = useRef<Set<string>>(new Set());
  const videoElementsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const rearVideoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const extraAudioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const windFilterRef = useRef<BiquadFilterNode | null>(null);
  const a1GainRef = useRef<GainNode | null>(null);
  const a2GainRef = useRef<GainNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const exportAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const introAudioHandleRef = useRef<VelongIntroAudioHandle | null>(null);
  const mediaSourceMapRef = useRef<WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>>(
    new WeakMap()
  );
  const mediaGainMapRef = useRef<WeakMap<HTMLMediaElement, GainNode>>(new WeakMap());
  const pendingPlaySetRef = useRef<WeakSet<HTMLMediaElement>>(new WeakSet());

  const pwa = usePWAInstall();
  const isOnline = useOnlineStatus();
  const updater = useAppUpdater();

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prevSnap = undoStackRef.current.pop()!;
    setProjectRaw((cur) => {
      redoStackRef.current = [...redoStackRef.current.slice(-39), cur];
      return prevSnap;
    });
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
    notify('Undid last change.');
  }, [notify]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextSnap = redoStackRef.current.pop()!;
    setProjectRaw((cur) => {
      undoStackRef.current = [...undoStackRef.current.slice(-39), cur];
      return nextSnap;
    });
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
    notify('Redid change.');
  }, [notify]);

  const ensureAudioGraph = useCallback(() => {
    if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null;
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      const wind = ctx.createBiquadFilter();
      wind.type = 'highpass';
      wind.frequency.value = 175;

      const a1Gain = ctx.createGain();
      a1Gain.gain.value = 0.85;

      const a2Gain = ctx.createGain();
      a2Gain.gain.value = 0.55;

      const master = ctx.createGain();
      master.gain.value = 1;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;

      const exportDest = ctx.createMediaStreamDestination();

      wind.connect(a1Gain);
      a1Gain.connect(master);
      a2Gain.connect(master);
      master.connect(analyser);
      master.connect(ctx.destination);
      master.connect(exportDest);

      audioCtxRef.current = ctx;
      windFilterRef.current = wind;
      a1GainRef.current = a1Gain;
      a2GainRef.current = a2Gain;
      masterGainRef.current = master;
      analyserRef.current = analyser;
      exportAudioDestRef.current = exportDest;
    }
    return audioCtxRef.current;
  }, []);

  const connectMediaToAudioGraph = useCallback(
    (el: HTMLMediaElement, track: 'a1' | 'a2') => {
      try {
        const ctx = ensureAudioGraph();
        if (!ctx) return;
        if (mediaSourceMapRef.current.has(el)) return;
        const src = ctx.createMediaElementSource(el);
        const elGain = ctx.createGain();
        elGain.gain.value = 1;
        mediaSourceMapRef.current.set(el, src);
        mediaGainMapRef.current.set(el, elGain);
        src.connect(elGain);
        if (track === 'a1' && windFilterRef.current) {
          elGain.connect(windFilterRef.current);
        } else if (track === 'a2' && a2GainRef.current) {
          elGain.connect(a2GainRef.current);
        }
      } catch {
        // Fallback to native HTMLMediaElement audio output
      }
    },
    [ensureAudioGraph]
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(id);
  }, [toast]);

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
    introDur: introDurationSec,
    mvrDur: mvrDurationSec,
    mvrStartSec,
    mvrEndSec,
    outroDur: outroDurationSec,
    outroStartSec,
    outroEndSec,
    fullTimelineSec,
  } = cardsLayout;
  const outroEnabled = outroDurationSec > 0;
  const ridePlayheadSec = Math.max(0, Math.min(totalDurationSec, playheadSec - introDurationSec));

  // Mount every <video> into a hidden DOM container & repaint stage on every frame/seek/load
  const attachVideoElement = useCallback(
    (clipId: string, url: string, opts?: { isRear?: boolean }) => {
      if (!opts?.isRear) {
        const old = videoElementsRef.current.get(clipId);
        if (old) {
          try {
            old.pause();
            old.removeAttribute('src');
            old.load();
            old.remove();
          } catch {
            // ignore cleanup errors
          }
        }
      } else if (rearVideoRef.current) {
        try {
          rearVideoRef.current.pause();
          rearVideoRef.current.remove();
        } catch {
          // ignore
        }
      }

      const vid = document.createElement('video');
      vid.playsInline = true;
      vid.preload = 'auto';
      vid.muted = Boolean(opts?.isRear);
      if (!url.startsWith('blob:')) {
        vid.crossOrigin = 'anonymous';
      }
      vid.src = url;
      // Non-trivial dimensions inside viewport container prevent Chromium from throttling hardware video decode
      vid.style.width = '16px';
      vid.style.height = '9px';

      if (videoPoolRef.current) {
        videoPoolRef.current.appendChild(vid);
      }

      let lastBump = 0;
      const bumpFrame = () => {
        if (isExportingRef.current) return;
        const now = performance.now();
        if (now - lastBump > 28) {
          lastBump = now;
          setVideoFrameTick((t) => (t + 1) % 1_000_000);
        }
      };
      const bumpImmediate = () => {
        if (isExportingRef.current) return;
        setVideoFrameTick((t) => (t + 1) % 1_000_000);
      };

      // Wake Chromium's hardware video decoder immediately when metadata arrives
      vid.addEventListener('loadedmetadata', () => {
        if (vid.readyState < 2 && Number.isFinite(vid.duration) && vid.duration > 0.1) {
          try {
            vid.currentTime = Math.min(0.04, vid.duration * 0.01);
          } catch {
            // ignore
          }
        }
        bumpImmediate();
      });

      vid.addEventListener('loadeddata', () => {
        // Clear any stale error banner once real frames decode
        setClipStatusMap((prev) => {
          if (!prev[clipId] || prev[clipId].phase !== 'error') return prev;
          const next = { ...prev };
          delete next[clipId];
          return next;
        });
        // Nudge first decoded frame onto the GPU decoder surface
        if (vid.currentTime === 0 && vid.duration > 0.1) {
          try {
            vid.currentTime = 0.04;
          } catch {
            // ignore
          }
        }
        bumpImmediate();
      });
      vid.addEventListener('canplay', bumpImmediate);
      vid.addEventListener('seeked', bumpImmediate);
      vid.addEventListener('playing', bumpImmediate);
      vid.addEventListener('timeupdate', bumpFrame);
      vid.addEventListener('error', () => {
        if (url.includes('/api/preview-media/')) {
          setClipStatusMap((prev) => ({
            ...prev,
            [clipId]: {
              phase: 'error',
              message: 'Cached preview file expired or missing — click Relink Video on this clip.',
            },
          }));
        }
        bumpImmediate();
      });

      // Use requestVideoFrameCallback when available for silky-smooth canvas frame updates
      const rVfcVid = vid as HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number;
      };
      if (typeof rVfcVid.requestVideoFrameCallback === 'function') {
        const onVideoFrame = () => {
          bumpFrame();
          if (vid.isConnected && (videoElementsRef.current.get(clipId) === vid || rearVideoRef.current === vid)) {
            rVfcVid.requestVideoFrameCallback?.(onVideoFrame);
          }
        };
        rVfcVid.requestVideoFrameCallback(onVideoFrame);
      }

      if (opts?.isRear) {
        rearVideoRef.current = vid;
      } else {
        videoElementsRef.current.set(clipId, vid);
      }

      try {
        vid.load();
      } catch {
        // ignore
      }
      return vid;
    },
    []
  );

  // Universal FFmpeg server transcoder (chunked 6 MB upload -> portrait/landscape 1080p H.264 MP4)
  const transcodeFileToPlayableUrl = useCallback(
    async (
      file: File,
      clipId: string,
      opts?: { isRear?: boolean; isOverlay?: boolean; siblingClipIds?: string[] }
    ) => {
      if (transcodedClipSetRef.current.has(clipId)) return;
      const allTargetIds = [clipId, ...(opts?.siblingClipIds ?? [])];
      allTargetIds.forEach((id) => transcodedClipSetRef.current.add(id));
      setTranscodingClipIds((prev) => {
        const set = new Set(prev);
        allTargetIds.forEach((id) => set.add(id));
        return Array.from(set);
      });
      setClipStatusMap((prev) => {
        const next = { ...prev };
        allTargetIds.forEach((id) => {
          next[id] = { phase: 'uploading', message: 'Preparing H.264 conversion…' };
        });
        return next;
      });
      notify(`Optimizing "${file.name}" to universal H.264 MP4 for smooth preview...`);

      try {
        const data = await uploadAndTranscodeVideo(file, (statusText, phase) => {
          setClipStatusMap((prev) => {
            const next = { ...prev };
            allTargetIds.forEach((id) => {
              next[id] = { phase, message: statusText };
            });
            return next;
          });
        });

        const vid = attachVideoElement(clipId, data.url, { isRear: opts?.isRear });
        (opts?.siblingClipIds ?? []).forEach((sibId) => {
          attachVideoElement(sibId, data.url, { isRear: false });
        });

        const mergeServerMeta = (c: VideoClip): { clip: VideoClip; improved: boolean } => {
          const rankSrc = (s?: VideoClip['creationSource']) =>
            s === 'gpmf-gpsu' ? 4 : s === 'quicktime-iso' ? 3 : s === 'mvhd' ? 2 : s === 'file-mtime' ? 1 : 0;
          const nextGpsLat =
            c.gpsLat === undefined && typeof data.gpsLat === 'number' ? data.gpsLat : c.gpsLat;
          const nextGpsLon =
            c.gpsLon === undefined && typeof data.gpsLon === 'number' ? data.gpsLon : c.gpsLon;
          const shouldUpgradeClock =
            typeof data.creationEpochMs === 'number' &&
            (c.creationEpochMs === undefined ||
              rankSrc(data.creationSource) > rankSrc(c.creationSource));
          const nextEpoch = shouldUpgradeClock ? data.creationEpochMs : c.creationEpochMs;
          const nextSrc = shouldUpgradeClock ? data.creationSource : c.creationSource;
          const improved =
            nextGpsLat !== c.gpsLat ||
            nextGpsLon !== c.gpsLon ||
            nextEpoch !== c.creationEpochMs ||
            nextSrc !== c.creationSource;
          return {
            improved,
            clip: {
              ...c,
              gpsLat: nextGpsLat,
              gpsLon: nextGpsLon,
              creationEpochMs: nextEpoch,
              creationSource: nextSrc,
            },
          };
        };

        const applyDuration = (durSec: number) => {
          const safeDur = Number.isFinite(durSec) && durSec > 0.5 ? durSec : 15;
          setProject((prev) => {
            if (opts?.isRear) {
              return {
                ...prev,
                rearCam: {
                  ...(prev.rearCam ?? createInitialDemoProject().rearCam!),
                  videoUrl: data.url,
                  sourceType: 'file',
                  enabled: true,
                },
              };
            }
            if (opts?.isOverlay) {
              return {
                ...prev,
                overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
                  ov.id === clipId
                    ? {
                        ...ov,
                        videoUrl: data.url,
                        sourceDurationSec: safeDur,
                        endTimeSec:
                          ov.sourceDurationSec === 10
                            ? Math.min(totalDurationSec, ov.startTimeSec + Math.min(safeDur, 30))
                            : ov.endTimeSec,
                      }
                    : ov
                ),
              };
            }
            let metaImproved = false;
            const targetIdSet = new Set(allTargetIds);
            const mappedClips = prev.clips.map((c) => {
              if (!targetIdSet.has(c.id)) return c;
              const merged = mergeServerMeta(c);
              if (merged.improved) metaImproved = true;
              return {
                ...merged.clip,
                videoUrl: data.url,
                sourceDurationSec: safeDur,
                trimStartSec: Math.min(c.trimStartSec, Math.max(0, safeDur - 0.5)),
                trimEndSec:
                  c.trimEndSec <= 0.5 || c.trimEndSec > safeDur || c.sourceDurationSec === 15
                    ? safeDur
                    : c.trimEndSec,
              };
            });
            const activeRide = rideRef.current;
            if (metaImproved && activeRide.sourceFormat !== 'DEMO') {
              const synced = syncAllClipsToRide(mappedClips, activeRide, { preserveManual: true });
              return { ...prev, clips: synced.clips, syncOffsetMs: synced.syncOffsetMs };
            }
            return {
              ...prev,
              clips: mappedClips,
            };
          });
        };

        if (data.durationSec && data.durationSec > 0.5) {
          applyDuration(data.durationSec);
        } else {
          vid.addEventListener(
            'loadedmetadata',
            () => applyDuration(vid.duration),
            { once: true }
          );
          setProject((prev) => {
            if (opts?.isRear) {
              return {
                ...prev,
                rearCam: {
                  ...(prev.rearCam ?? createInitialDemoProject().rearCam!),
                  videoUrl: data.url,
                  sourceType: 'file',
                  enabled: true,
                },
              };
            }
            if (opts?.isOverlay) {
              return {
                ...prev,
                overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
                  ov.id === clipId ? { ...ov, videoUrl: data.url } : ov
                ),
              };
            }
            let metaImproved = false;
            const targetIdSet = new Set(allTargetIds);
            const mappedClips = prev.clips.map((c) => {
              if (!targetIdSet.has(c.id)) return c;
              const merged = mergeServerMeta(c);
              if (merged.improved) metaImproved = true;
              return { ...merged.clip, videoUrl: data.url };
            });
            const activeRide = rideRef.current;
            if (metaImproved && activeRide.sourceFormat !== 'DEMO') {
              const synced = syncAllClipsToRide(mappedClips, activeRide, { preserveManual: true });
              return { ...prev, clips: synced.clips, syncOffsetMs: synced.syncOffsetMs };
            }
            return {
              ...prev,
              clips: mappedClips,
            };
          });
        }

        setClipStatusMap((prev) => {
          const next = { ...prev };
          allTargetIds.forEach((id) => delete next[id]);
          return next;
        });
        setVideoFrameTick((t) => (t + 1) % 1_000_000);
        notify(`Ready! "${file.name}" converted to universal H.264 MP4.`);
      } catch (err) {
        allTargetIds.forEach((id) => transcodedClipSetRef.current.delete(id));
        const errMsg =
          err instanceof Error
            ? err.message
            : 'Could not convert video format on server.';
        setClipStatusMap((prev) => {
          const next = { ...prev };
          allTargetIds.forEach((id) => {
            next[id] = { phase: 'error', message: errMsg };
          });
          return next;
        });
        notify(`Format fix failed: ${errMsg}`);
      } finally {
        const targetIdSet = new Set(allTargetIds);
        setTranscodingClipIds((prev) => prev.filter((id) => !targetIdSet.has(id)));
      }
    },
    [attachVideoElement, notify, setProject, totalDurationSec]
  );

  // Auto-attach persisted server-backed media (/api/preview-media/... & bundled /audio/...) on load/switch
  useEffect(() => {
    project.clips.forEach((clip) => {
      if (
        clip.sourceType === 'file' &&
        clip.videoUrl &&
        !clip.videoUrl.startsWith('blob:') &&
        !videoElementsRef.current.has(clip.id)
      ) {
        attachVideoElement(clip.id, clip.videoUrl);
      }
    });
    if (project.audio.musicUrl) {
      if (!musicAudioRef.current) {
        musicAudioRef.current = new Audio();
        if (!project.audio.musicUrl.startsWith('blob:')) {
          musicAudioRef.current.crossOrigin = 'anonymous';
        }
      }
      if (!musicAudioRef.current.src || !musicAudioRef.current.src.endsWith(project.audio.musicUrl)) {
        if (!project.audio.musicUrl.startsWith('blob:')) {
          musicAudioRef.current.crossOrigin = 'anonymous';
        }
        musicAudioRef.current.src = project.audio.musicUrl;
        musicAudioRef.current.preload = 'auto';
      }
    }
    (project.extraAudioClips ?? []).forEach((ea) => {
      if (ea.audioUrl && !extraAudioElsRef.current.has(ea.id)) {
        const audioEl = new Audio(ea.audioUrl);
        if (!ea.audioUrl.startsWith('blob:')) {
          audioEl.crossOrigin = 'anonymous';
        }
        audioEl.preload = 'auto';
        extraAudioElsRef.current.set(ea.id, audioEl);
      }
    });
  }, [project.clips, project.audio.musicUrl, project.extraAudioClips, attachVideoElement]);

  // 3-Minute Automatic Background Auto-Save
  useEffect(() => {
    const timer = window.setInterval(() => {
      saveAutosaveProject(project);
      setLastAutosaveLabel(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    }, 180_000);
    return () => window.clearInterval(timer);
  }, [project]);

  // Keep local autosave fresh on unmount / unload
  useEffect(() => {
    const onUnload = () => saveAutosaveProject(project);
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [project]);

  // Sync real HTMLVideoElements + Rear Cam + Music playback with 4-phase playhead
  useEffect(() => {
    if (isExporting) return;
    const inIntroSlateSync = introDurationSec > 0 && playheadSec < introDurationSec;
    const inOutroSync =
      outroDurationSec > 0 && playheadSec >= outroStartSec && playheadSec <= outroEndSec;
    const inMvrSync =
      !inOutroSync &&
      mvrDurationSec > 0 &&
      playheadSec >= mvrStartSec &&
      playheadSec <= mvrEndSec;
    const rideTlSec = playheadSec - introDurationSec;
    const inRidePhase =
      !inIntroSlateSync &&
      !inMvrSync &&
      !inOutroSync &&
      rideTlSec >= 0 &&
      rideTlSec < totalDurationSec;
    const activePlacement = inRidePhase
      ? placements.find((p) => rideTlSec >= p.timelineStartSec && rideTlSec < p.timelineEndSec)
      : undefined;

    const a1EffectiveMuted =
      project.audio.a1Muted || (project.audio.a2Solo && !project.audio.a1Solo);
    const a2EffectiveMuted =
      project.audio.a2Muted || (project.audio.a1Solo && !project.audio.a2Solo);

    if (isPlaying && audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }

    // Live Velong Community Freewheel Buzz + Drop Beat Intro Audio Sync
    const inIntroAudioPhase =
      isPlaying &&
      !isExporting &&
      introDurationSec > 0 &&
      playheadSec < introDurationSec - 0.05 &&
      (project.introSlate?.soundMode ?? 'freewheel-drop') !== 'off';

    if (inIntroAudioPhase && !introAudioHandleRef.current) {
      const ctx = ensureAudioGraph();
      if (ctx && masterGainRef.current) {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        introAudioHandleRef.current = startVelongIntroAudio(
          ctx,
          masterGainRef.current,
          introDurationSec,
          project.introSlate?.soundMode ?? 'freewheel-drop',
          Math.max(0, playheadSec),
          a2EffectiveMuted ? 0 : Math.max(0.5, project.audio.a2Volume || 0.85)
        );
      }
    } else if (!inIntroAudioPhase && introAudioHandleRef.current) {
      introAudioHandleRef.current.stop();
      introAudioHandleRef.current = null;
    }

    // Update Web Audio Wind Noise Filter & Track Gains
    if (windFilterRef.current) {
      windFilterRef.current.frequency.value =
        project.audio.windNoiseReducer === 'strong'
          ? 340
          : project.audio.windNoiseReducer === 'light'
          ? 175
          : 20;
    }
    const safePlayMedia = (media: HTMLMediaElement, allowMutedAutoplayFallback: boolean) => {
      if (!media.paused || pendingPlaySetRef.current.has(media)) return;
      pendingPlaySetRef.current.add(media);
      const p = media.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          pendingPlaySetRef.current.delete(media);
        }).catch((err: unknown) => {
          pendingPlaySetRef.current.delete(media);
          // Only mute if the browser genuinely blocked unmuted autoplay (NEVER mute on AbortError!)
          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name?: unknown }).name)
              : '';
          if (allowMutedAutoplayFallback && errName === 'NotAllowedError') {
            media.muted = true;
            media.play().catch(() => {});
          }
        });
      } else {
        pendingPlaySetRef.current.delete(media);
      }
    };

    if (a1GainRef.current) {
      const clipVol = activePlacement ? activePlacement.clip.volume : 1;
      a1GainRef.current.gain.value = a1EffectiveMuted
        ? 0
        : Math.max(0, Math.min(1.5, project.audio.a1Volume * clipVol));
    }
    if (a2GainRef.current) {
      a2GainRef.current.gain.value = a2EffectiveMuted
        ? 0
        : Math.max(0, Math.min(1.5, project.audio.a2Volume));
    }

    // Identify upcoming V1 clip within 1.5s of current cut so we can pre-decode its first frame smoothly
    const activePlacementIdx = activePlacement
      ? placements.findIndex((p) => p.clip.id === activePlacement.clip.id)
      : -1;
    const nextPlacement =
      activePlacementIdx >= 0 && activePlacementIdx + 1 < placements.length
        ? placements[activePlacementIdx + 1]
        : undefined;
    const nearCutToNext =
      Boolean(activePlacement && nextPlacement) &&
      activePlacement!.timelineEndSec - rideTlSec <= 1.5;

    videoElementsRef.current.forEach((vid, clipId) => {
      const ovClip = (project.overlayVideoClips ?? []).find((ov) => ov.id === clipId);
      if (ovClip) {
        if (inRidePhase && rideTlSec >= ovClip.startTimeSec && rideTlSec <= ovClip.endTimeSec) {
          const localSrc = ovClip.trimStartSec + (rideTlSec - ovClip.startTimeSec);
          vid.playbackRate = 1;
          const routedViaWebAudio = mediaSourceMapRef.current.has(vid);
          const ovMuted = ovClip.muted || a1EffectiveMuted;
          const ovGainNode = mediaGainMapRef.current.get(vid);
          if (routedViaWebAudio && ovGainNode) {
            vid.muted = false;
            vid.volume = 1;
            ovGainNode.gain.value = ovMuted ? 0 : Math.max(0, Math.min(1, ovClip.volume));
          } else {
            vid.muted = ovMuted;
            vid.volume = Math.max(0, Math.min(1, ovClip.volume));
          }
          const maxDrift = isPlaying ? 0.85 : 0.05;
          if (!vid.seeking && Math.abs(vid.currentTime - localSrc) > maxDrift) {
            try {
              const bounded =
                Number.isFinite(vid.duration) && vid.duration > 0
                  ? Math.max(0, Math.min(vid.duration - 0.02, localSrc))
                  : Math.max(0, localSrc);
              vid.currentTime = bounded;
            } catch {
              // ignore seek error before metadata
            }
          }
          if (isPlaying && vid.paused) {
            safePlayMedia(vid, true);
          } else if (!isPlaying && !vid.paused) {
            vid.pause();
          }
        } else if (!vid.paused) {
          vid.pause();
        }
        return;
      }

      if (activePlacement && activePlacement.clip.id === clipId) {
        const localSrc =
          activePlacement.clip.trimStartSec +
          (rideTlSec - activePlacement.timelineStartSec) *
            activePlacement.clip.speedMultiplier;
        vid.playbackRate = Math.max(0.5, Math.min(8, activePlacement.clip.speedMultiplier));
        const routedViaWebAudio = mediaSourceMapRef.current.has(vid);
        const clipGainNode = mediaGainMapRef.current.get(vid);
        if (routedViaWebAudio && clipGainNode) {
          vid.muted = false;
          vid.volume = 1;
          clipGainNode.gain.value = a1EffectiveMuted ? 0 : 1;
        } else {
          vid.muted = a1EffectiveMuted;
          vid.volume = Math.max(
            0,
            Math.min(1, project.audio.a1Volume * activePlacement.clip.volume)
          );
        }

        const maxDrift = isPlaying ? 0.85 : 0.04;
        if (!vid.seeking && Math.abs(vid.currentTime - localSrc) > maxDrift) {
          try {
            const bounded =
              Number.isFinite(vid.duration) && vid.duration > 0
                ? Math.max(0, Math.min(vid.duration - 0.02, localSrc))
                : Math.max(0, localSrc);
            vid.currentTime = bounded;
          } catch {
            // ignore seek error before metadata
          }
        }
        if (isPlaying && vid.paused) {
          safePlayMedia(vid, true);
        } else if (!isPlaying && !vid.paused) {
          vid.pause();
        }
      } else {
        if (!vid.paused) vid.pause();
        // Pre-position the next clip's first frame right before a cut so cut-to-cut playback never flashes "Preparing"
        if (
          nearCutToNext &&
          nextPlacement &&
          nextPlacement.clip.id === clipId &&
          !vid.seeking &&
          vid.readyState >= 1
        ) {
          const targetStart = Math.max(0, nextPlacement.clip.trimStartSec);
          if (Math.abs(vid.currentTime - targetStart) > 0.15) {
            try {
              vid.currentTime = targetStart;
            } catch {
              // ignore
            }
          }
        }
      }
    });

    // Sync Rear-Cam PiP video element if imported
    const rearVid = rearVideoRef.current;
    if (rearVid && project.rearCam?.enabled && project.rearCam.sourceType === 'file' && inRidePhase) {
      rearVid.muted = true;
      const rearTarget = Math.max(0, rideTlSec + (project.rearCam.syncOffsetMs ?? 0) / 1000);
      const bounded =
        Number.isFinite(rearVid.duration) && rearVid.duration > 0
          ? rearTarget % rearVid.duration
          : rearTarget;
      if (!rearVid.seeking && Math.abs(rearVid.currentTime - bounded) > (isPlaying ? 0.85 : 0.06)) {
        try {
          rearVid.currentTime = bounded;
        } catch {
          // ignore seek error before metadata
        }
      }
      if (isPlaying && rearVid.paused) {
        safePlayMedia(rearVid, false);
      } else if (!isPlaying && !rearVid.paused) {
        rearVid.pause();
      }
    } else if (rearVid && !rearVid.paused) {
      rearVid.pause();
    }

    // Music Track A2 sync (respects custom start/end clip range, trim offset, independent mute, and fade-in/out)
    const music = musicAudioRef.current;
    if (music && project.audio.musicUrl) {
      const mStart = Math.max(0, project.audio.musicStartSec ?? 0);
      const mEnd = Math.min(fullTimelineSec, project.audio.musicEndSec ?? fullTimelineSec);
      const mTrim = Math.max(0, project.audio.musicTrimStartSec ?? 0);
      const inMusicRange = playheadSec >= mStart && playheadSec < mEnd;
      const primaryMuted = Boolean(project.audio.primaryMusicMuted) || a2EffectiveMuted;
      const routedViaWebAudio = mediaSourceMapRef.current.has(music);
      const fadeIn = project.audio.musicFadeInSec ?? 0;
      const fadeOut = project.audio.musicFadeOutSec ?? 2.0;
      const elapsedInMusic = playheadSec - mStart;
      const remInMusic = mEnd - playheadSec;
      let fadeMult = 1;
      if (fadeIn > 0 && elapsedInMusic < fadeIn) {
        fadeMult = Math.min(fadeMult, Math.max(0, elapsedInMusic / fadeIn));
      }
      if (fadeOut > 0 && remInMusic < fadeOut) {
        fadeMult = Math.min(fadeMult, Math.max(0, remInMusic / fadeOut));
      }
      const musicGainNode = mediaGainMapRef.current.get(music);
      if (routedViaWebAudio && musicGainNode) {
        music.muted = false;
        music.volume = 1;
        musicGainNode.gain.value = primaryMuted ? 0 : Math.max(0, Math.min(1, fadeMult));
      } else {
        music.muted = primaryMuted;
        music.volume = Math.max(0, Math.min(1, project.audio.a2Volume * fadeMult));
      }
      if (inMusicRange) {
        const musicDur = Math.max(1, Number.isFinite(music.duration) && music.duration > 0 ? music.duration : 60);
        const targetMusicSec = (mTrim + elapsedInMusic) % musicDur;
        if (!music.seeking && Math.abs(music.currentTime - targetMusicSec) > (isPlaying ? 0.75 : 0.12)) {
          try {
            music.currentTime = targetMusicSec;
          } catch {
            // ignore seek error before metadata
          }
        }
        if (isPlaying && music.paused) {
          safePlayMedia(music, false);
        } else if (!isPlaying && !music.paused) {
          music.pause();
        }
      } else if (!music.paused) {
        music.pause();
      }
    }

    // Stacked Extra Audio layers (Additional Music Tracks, SFX, narration)
    (project.extraAudioClips ?? []).forEach((ea) => {
      const el = extraAudioElsRef.current.get(ea.id);
      if (!el) return;
      const inRange = playheadSec >= ea.startTimeSec && playheadSec < ea.endTimeSec;
      const eaMuted = ea.muted || a2EffectiveMuted;
      const routedViaWebAudio = mediaSourceMapRef.current.has(el);
      const elapsedEa = playheadSec - ea.startTimeSec;
      const remEa = ea.endTimeSec - playheadSec;
      const clipDurEa = Math.max(0.5, ea.endTimeSec - ea.startTimeSec);
      const fadeInEa = ea.fadeInSec ?? Math.min(0.4, clipDurEa * 0.12);
      const fadeOutEa = ea.fadeOutSec ?? Math.min(0.6, clipDurEa * 0.15);
      let eaFadeMult = 1;
      if (fadeInEa > 0 && elapsedEa < fadeInEa) {
        eaFadeMult = Math.min(eaFadeMult, Math.max(0, elapsedEa / fadeInEa));
      }
      if (fadeOutEa > 0 && remEa < fadeOutEa) {
        eaFadeMult = Math.min(eaFadeMult, Math.max(0, remEa / fadeOutEa));
      }
      const elGainNode = mediaGainMapRef.current.get(el);
      if (routedViaWebAudio && elGainNode) {
        el.muted = false;
        el.volume = 1;
        elGainNode.gain.value = eaMuted ? 0 : Math.max(0, Math.min(1, ea.volume * eaFadeMult));
      } else {
        el.muted = eaMuted;
        el.volume = Math.max(0, Math.min(1, ea.volume * project.audio.a2Volume * eaFadeMult));
      }
      if (inRange) {
        const localTarget = Math.max(0, (ea.trimStartSec ?? 0) + elapsedEa);
        const bounded =
          Number.isFinite(el.duration) && el.duration > 0
            ? localTarget % Math.max(1, el.duration)
            : localTarget;
        if (!el.seeking && Math.abs(el.currentTime - bounded) > (isPlaying ? 0.75 : 0.08)) {
          try {
            el.currentTime = bounded;
          } catch {
            // ignore
          }
        }
        if (isPlaying && el.paused) {
          safePlayMedia(el, false);
        } else if (!isPlaying && !el.paused) {
          el.pause();
        }
      } else if (!el.paused) {
        el.pause();
      }
    });
  }, [
    playheadSec,
    introDurationSec,
    mvrDurationSec,
    mvrStartSec,
    mvrEndSec,
    outroDurationSec,
    outroStartSec,
    outroEndSec,
    isPlaying,
    isExporting,
    placements,
    project.audio,
    project.introSlate?.soundMode,
    project.rearCam,
    project.overlayVideoClips,
    project.extraAudioClips,
    totalDurationSec,
    fullTimelineSec,
  ]);

  // Clean up intro audio synth on unmount or when sound mode / duration changes
  useEffect(() => {
    return () => {
      if (introAudioHandleRef.current) {
        introAudioHandleRef.current.stop();
        introAudioHandleRef.current = null;
      }
    };
  }, [project.introSlate?.soundMode, introDurationSec]);

  // Live Audio Level VU Meter (real Web Audio AnalyserNode peak metering)
  useEffect(() => {
    if (!isPlaying && !isExporting) {
      setAudioLevel01(0);
      return;
    }
    const id = window.setInterval(() => {
      const analyser = analyserRef.current;
      if (analyser) {
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setAudioLevel01(Math.min(1, peak * 1.8));
      } else {
        setAudioLevel01(0);
      }
    }, 60);
    return () => window.clearInterval(id);
  }, [isPlaying, isExporting]);

  // Smooth 60fps Playback Loop (supports Premiere Pro In/Out Work Area Loop)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    const hasWorkArea =
      inOutRange.inSec !== null &&
      inOutRange.outSec !== null &&
      inOutRange.outSec > inOutRange.inSec + 0.1;
    const loopStart = hasWorkArea ? inOutRange.inSec! : 0;
    const loopEnd = hasWorkArea ? Math.min(fullTimelineSec, inOutRange.outSec!) : fullTimelineSec;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayheadSec((prev) => {
        const next = prev + dt;
        if (next >= loopEnd) {
          if (loopInOut) return loopStart;
          setIsPlaying(false);
          return loopStart;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, fullTimelineSec, loopInOut, inOutRange]);

  // =================== CLIP COPY / CUT / PASTE & SESSION RENAME ===================

  const handleRenameSession = useCallback(
    (rawTitle: string) => {
      const cleaned = rawTitle.trim();
      if (!cleaned) return;
      const oldProjectName = project.name;
      setProject((prev) => ({
        ...prev,
        name: cleaned,
        ...(prev.introSlate &&
        (!prev.introSlate.rideTitle ||
          prev.introSlate.rideTitle === oldProjectName ||
          prev.introSlate.rideTitle === ride.name)
          ? { introSlate: { ...prev.introSlate, rideTitle: cleaned } }
          : {}),
      }));
      setRide((prev) => ({
        ...prev,
        name: cleaned,
        summary: {
          ...prev.summary,
          startLocationLabel: cleaned,
        },
      }));
      notify(`Session renamed to "${cleaned}".`);
    },
    [project.name, ride.name, notify]
  );

  const handleCopyClip = useCallback(
    (explicitClipId?: string) => {
      const targetId =
        explicitClipId ?? (selection?.kind === 'clip' ? selection.id : null);
      let targetClip = targetId
        ? project.clips.find((c) => c.id === targetId) ?? null
        : null;

      // If no clip is selected, automatically copy the clip under the current playhead
      if (!targetClip) {
        const atHead =
          placements.find(
            (p) =>
              ridePlayheadSec >= p.timelineStartSec - 0.01 &&
              ridePlayheadSec <= p.timelineEndSec + 0.01
          ) ?? placements[0];
        targetClip = atHead?.clip ?? null;
      }

      if (!targetClip) {
        notify('Select a clip or move the playhead over a clip to copy.');
        return;
      }

      copiedClipRef.current = {
        clip: { ...targetClip },
        sourceClipId: targetClip.id,
      };
      setHasCopiedClip(true);
      notify(`Copied "${targetClip.name}" — press Ctrl+V to paste.`);
    },
    [selection, project.clips, placements, ridePlayheadSec, notify]
  );

  const handleCutClip = useCallback(
    (explicitClipId?: string) => {
      const targetId =
        explicitClipId ?? (selection?.kind === 'clip' ? selection.id : null);
      let targetClip = targetId
        ? project.clips.find((c) => c.id === targetId) ?? null
        : null;
      if (!targetClip) {
        const atHead = placements.find(
          (p) =>
            ridePlayheadSec >= p.timelineStartSec - 0.01 &&
            ridePlayheadSec <= p.timelineEndSec + 0.01
        );
        targetClip = atHead?.clip ?? null;
      }
      if (!targetClip) return;

      copiedClipRef.current = {
        clip: { ...targetClip },
        sourceClipId: targetClip.id,
      };
      setHasCopiedClip(true);

      if (project.clips.length <= 1) {
        notify(`Copied "${targetClip.name}" (cannot remove the only clip on Track V1).`);
        return;
      }

      const removeId = targetClip.id;
      setProject((prev) => ({
        ...prev,
        clips: prev.clips.filter((c) => c.id !== removeId),
      }));
      setSelection(null);
      notify(`Cut "${targetClip.name}" — press Ctrl+V to paste.`);
    },
    [selection, project.clips, placements, ridePlayheadSec, notify]
  );

  const handlePasteClip = useCallback(() => {
    const entry = copiedClipRef.current;
    if (!entry) {
      notify('Clipboard is empty — select a clip and press Ctrl+C first.');
      return;
    }

    const { clip: copied, sourceClipId } = entry;
    const baseName = copied.name.replace(/\s*\(Copy(?:\s*\d+)?\)$/i, '');
    const newId = `clip-copy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const pastedClip: VideoClip = {
      ...copied,
      id: newId,
      name: `${baseName} (Copy)`,
    };

    if (pastedClip.videoUrl) {
      attachVideoElement(newId, pastedClip.videoUrl);
      const origFile = rawFileMapRef.current.get(sourceClipId);
      if (origFile) rawFileMapRef.current.set(newId, origFile);
    }

    // Decide intuitive Premiere-style insertion index
    let insertIdx = project.clips.length;
    if (ridePlayheadSec >= totalDurationSec - 0.15) {
      insertIdx = project.clips.length;
    } else if (ridePlayheadSec <= 0.15) {
      insertIdx = 0;
    } else {
      const selectedIdx =
        selection?.kind === 'clip'
          ? project.clips.findIndex((c) => c.id === selection.id)
          : -1;
      const headPlacementIdx = placements.findIndex(
        (p) =>
          ridePlayheadSec >= p.timelineStartSec - 0.01 &&
          ridePlayheadSec <= p.timelineEndSec + 0.01
      );

      if (selectedIdx >= 0 && selectedIdx === headPlacementIdx) {
        insertIdx = selectedIdx + 1;
      } else if (headPlacementIdx >= 0) {
        const hp = placements[headPlacementIdx];
        const frac =
          (ridePlayheadSec - hp.timelineStartSec) / Math.max(0.1, hp.timelineDurationSec);
        insertIdx = frac < 0.35 ? headPlacementIdx : headPlacementIdx + 1;
      } else if (selectedIdx >= 0) {
        insertIdx = selectedIdx + 1;
      }
    }

    const nextClips = [...project.clips];
    nextClips.splice(insertIdx, 0, pastedClip);
    const nextPlacements = computeTimelinePlacements(nextClips).placements;
    const insertedPlacement = nextPlacements[insertIdx];

    setProject((prev) => {
      const updated = [...prev.clips];
      const clampedIdx = Math.max(0, Math.min(updated.length, insertIdx));
      updated.splice(clampedIdx, 0, pastedClip);
      return { ...prev, clips: updated };
    });
    setSelection({ kind: 'clip', id: newId });
    if (insertedPlacement) {
      setPlayheadSec(introDurationSec + insertedPlacement.timelineStartSec);
    }
    notify(`Pasted "${pastedClip.name}" on Track V1.`);
  }, [
    project.clips,
    placements,
    selection,
    ridePlayheadSec,
    totalDurationSec,
    introDurationSec,
    attachVideoElement,
    notify,
  ]);

  // Desktop NLE Keyboard Shortcuts (Space, Ctrl+Z/Y, Ctrl+C/X/V, Ctrl+S, Delete, V, C, T, K, Z, Arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (mod && key === 'c') {
        if (!window.getSelection()?.toString()) {
          e.preventDefault();
          handleCopyClip();
        }
      } else if (mod && key === 'x') {
        if (!window.getSelection()?.toString()) {
          e.preventDefault();
          handleCutClip();
        }
      } else if (mod && key === 'v') {
        e.preventDefault();
        handlePasteClip();
      } else if (mod && key === 'o') {
        e.preventDefault();
        openProjectInputRef.current?.click();
      } else if (mod && key === 's') {
        e.preventDefault();
        saveAutosaveProject(project);
        const list = saveProjectToLibrary(project);
        setSavedProjects(list);
        setLastAutosaveLabel('just now');
        if (e.shiftKey) {
          exportProjectFile(project);
          notify(`Saved project file: ${project.name}.velostudio.json`);
        } else {
          notify(`Saved project "${project.name}" locally.`);
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
        if (selection.kind === 'clip' && project.clips.length > 1) {
          e.preventDefault();
          const removeId = selection.id;
          setProject((prev) => ({
            ...prev,
            clips: prev.clips.filter((c) => c.id !== removeId),
          }));
          setSelection(null);
          notify('Removed clip from Track V1.');
        } else if (selection.kind === 'text') {
          e.preventDefault();
          const removeId = selection.id;
          setProject((prev) => ({
            ...prev,
            textOverlays: prev.textOverlays.filter((t) => t.id !== removeId),
          }));
          setSelection(null);
        } else if (selection.kind === 'tracker') {
          e.preventDefault();
          const removeId = selection.id;
          setProject((prev) => ({
            ...prev,
            riderTrackers: prev.riderTrackers.filter((t) => t.id !== removeId),
          }));
          setSelection(null);
        } else if (selection.kind === 'graphic') {
          e.preventDefault();
          const removeId = selection.id;
          setProject((prev) => ({
            ...prev,
            graphicOverlays: (prev.graphicOverlays ?? []).filter((g) => g.id !== removeId),
          }));
          setSelection(null);
        } else if (selection.kind === 'overlayVideo') {
          e.preventDefault();
          const removeId = selection.id;
          const v = videoElementsRef.current.get(removeId);
          if (v) {
            v.pause();
            v.remove();
            videoElementsRef.current.delete(removeId);
          }
          setProject((prev) => ({
            ...prev,
            overlayVideoClips: (prev.overlayVideoClips ?? []).filter((ov) => ov.id !== removeId),
          }));
          setSelection(null);
        } else if (selection.kind === 'extraAudio') {
          e.preventDefault();
          const removeId = selection.id;
          const a = extraAudioElsRef.current.get(removeId);
          if (a) {
            a.pause();
            extraAudioElsRef.current.delete(removeId);
          }
          setProject((prev) => ({
            ...prev,
            extraAudioClips: (prev.extraAudioClips ?? []).filter((ea) => ea.id !== removeId),
          }));
          setSelection(null);
        }
      } else if (!mod && !e.altKey && key === 'v') {
        setActiveTool('select');
      } else if (!mod && !e.altKey && key === 'c') {
        setActiveTool('razor');
      } else if (!mod && !e.altKey && key === 't') {
        setActiveTool('text');
      } else if (!mod && !e.altKey && key === 'k') {
        setActiveTool('tracker');
      } else if (!mod && !e.altKey && !e.shiftKey && key === 'z') {
        setActiveTool('zoom');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlayheadSec((s) => Math.max(0, s - (e.shiftKey ? 1 : 1 / 30)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlayheadSec((s) => Math.min(fullTimelineSec, s + (e.shiftKey ? 1 : 1 / 30)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    project,
    selection,
    fullTimelineSec,
    notify,
    handleUndo,
    handleRedo,
    handleCopyClip,
    handleCutClip,
    handlePasteClip,
  ]);

  // =================== HANDLERS ===================

  const updateHud = (patch: Partial<HudConfig>) =>
    setProject((prev) => ({
      ...prev,
      hud: { ...prev.hud, ...patch },
      ...(patch.showOutroCard !== undefined
        ? {
            outroCard: {
              ...(prev.outroCard ?? createInitialDemoProject().outroCard!),
              enabled: patch.showOutroCard,
            },
          }
        : {}),
    }));

  const handleSelectStyle = (style: HudStyleMeta) => {
    setProject((prev) => ({
      ...prev,
      hud: {
        ...prev.hud,
        styleId: style.id,
        customStyleId: null,
        accentColor: style.defaultAccent,
        mapShape: style.defaultMapShape,
        ...(style.defaultMapLayer ? { mapLayer: style.defaultMapLayer } : {}),
      },
    }));
  };

  const handleSelectCustomStyle = (cs: CustomHudStyleDefinition) => {
    setProject((prev) => ({
      ...prev,
      hud: {
        ...prev.hud,
        styleId: cs.numericId,
        customStyleId: cs.id,
        accentColor: cs.accentColor,
        mapShape: cs.mapShape,
        mapOpacity: cs.mapOpacity,
      },
    }));
  };

  const handleImportCustomStyles = (incoming: CustomHudStyleDefinition[]) => {
    const nextList = saveCustomStylesList([...incoming, ...customStyles]);
    setCustomStyles(nextList);
    if (incoming.length > 0) {
      handleSelectCustomStyle(incoming[0]);
      notify(
        incoming.length === 1
          ? `Added custom style "${incoming[0].name}" to your library.`
          : `Imported ${incoming.length} custom styles into your library.`
      );
    }
  };

  const handleDeleteCustomStyle = (id: string) => {
    const nextList = saveCustomStylesList(customStyles.filter((s) => s.id !== id));
    setCustomStyles(nextList);
    if (project.hud.customStyleId === id) {
      updateHud({ styleId: 26, customStyleId: null });
    }
    notify('Removed custom style from library.');
  };

  const handleUpdateRearCam = (patch: Partial<RearCamPipConfig>) => {
    setProject((prev) => ({
      ...prev,
      rearCam: {
        ...(prev.rearCam ?? createInitialDemoProject().rearCam!),
        ...patch,
      },
    }));
  };

  const handleImportRearCamFile = async (file: File) => {
    const url = URL.createObjectURL(file);
    transcodedClipSetRef.current.delete('rear-cam');

    let autoSyncMs = project.rearCam?.syncOffsetMs ?? 0;
    try {
      const rearEpoch = await readVideoCreationEpochMs(file);
      const primaryEpoch = project.clips[0]?.creationEpochMs;
      if (rearEpoch && primaryEpoch) {
        const diff = primaryEpoch - rearEpoch;
        if (Math.abs(diff) < 3 * 3600 * 1000) {
          autoSyncMs = Math.round(diff);
        }
      }
    } catch {
      // ignore metadata read errors
    }

    handleUpdateRearCam({
      enabled: true,
      sourceType: 'file',
      name: file.name,
      videoUrl: url,
      syncOffsetMs: autoSyncMs,
    });

    // Immediately convert Rear-Cam PiP clip to universal H.264 MP4 on link
    void transcodeFileToPlayableUrl(file, 'rear-cam', { isRear: true });

    notify(
      `Loaded Rear-Cam PiP: ${file.name}${
        autoSyncMs !== 0 ? ` (clock-synced ${(autoSyncMs / 1000).toFixed(1)}s)` : ''
      } — auto-fixing format…`
    );
  };

  const handleAutoSyncByClock = async (opts?: MultiClipSyncOptions) => {
    if (project.clips.length === 0) {
      setProject((prev) => ({ ...prev, syncOffsetMs: 0 }));
      notify('Aligned timeline sync to 0.00s.');
      return;
    }

    // Re-scan embedded GoPro GPMF GPSU/GPS5 + QuickTime ISO date + GPS coordinates from any available local File handles
    const enrichedClips: VideoClip[] = await Promise.all(
      project.clips.map(async (clip) => {
        const rawFile = rawFileMapRef.current.get(clip.id);
        if (rawFile && (clip.gpsLat === undefined || !clip.creationSource)) {
          try {
            const meta = await readVideoSyncMetadata(rawFile, clip.sourceDurationSec);
            return {
              ...clip,
              creationEpochMs: meta.creationEpochMs,
              creationSource: meta.creationSource,
              gpsLat: meta.gpsLat,
              gpsLon: meta.gpsLon,
              gpsTrack: meta.gpsTrack ?? clip.gpsTrack,
            };
          } catch {
            return clip;
          }
        }
        return clip;
      })
    );

    const liveRide = rideRef.current;
    if (liveRide.sourceFormat === 'DEMO') {
      notify('Demo Stelvio ride is active — import your .FIT / .GPX file first to auto-sync clips.');
      return;
    }

    const hasRealSyncMeta = enrichedClips.some(
      (c) =>
        (typeof c.gpsLat === 'number' && typeof c.gpsLon === 'number') ||
        (c.gpsTrack && c.gpsTrack.length > 0) ||
        (c.creationEpochMs && liveRide.startEpochMs) ||
        c.syncSource === 'manual'
    );

    if (hasRealSyncMeta) {
      const synced = syncAllClipsToRide(enrichedClips, liveRide, {
        preserveManual: opts?.preserveManual ?? false,
        timestampMode: opts?.timestampMode ?? 'auto',
        globalClockOffsetSec: opts?.globalClockOffsetSec,
        useManualAsAnchors: opts?.useManualAsAnchors,
      });
      setProject((prev) => ({
        ...prev,
        clips: synced.clips,
        syncOffsetMs: 0,
      }));
      notify(synced.summary);
      return;
    }

    setProject((prev) => ({ ...prev, syncOffsetMs: 0 }));
    notify(
      'Aligned sync to 0.00s. Open Sync Studio to lock 1 clip on the route map and anchor all other clips.'
    );
  };

  const handleAnchorSyncFromClip = (
    anchorClipId: string,
    timestampMode: SyncTimestampMode = 'auto'
  ) => {
    const liveRide = rideRef.current;
    if (liveRide.sourceFormat === 'DEMO') {
      notify('Load your real .FIT / .GPX ride file first before anchoring clips.');
      return;
    }
    const res = anchorSyncClipsFromClip(project.clips, anchorClipId, liveRide, {
      timestampMode,
    });
    setProject((prev) => ({
      ...prev,
      clips: res.clips,
      syncOffsetMs: 0,
    }));
    notify(res.summary);
  };

  const handleSortClipsByRideTime = () => {
    if (project.clips.length <= 1) return;
    setProject((prev) => ({
      ...prev,
      clips: sortClipsByRideTime(prev.clips),
    }));
    notify('Sorted Track V1 clips chronologically by .FIT ride time.');
  };

  const handleSetDriftPin = (pinNumber: 1 | 2) => {
    const currentRideSec = mapTimelineToRideTime(
      ridePlayheadSec,
      project.clips,
      project.syncOffsetMs,
      ride.summary.durationSec,
      undefined
    );
    setProject((prev) => {
      const prevPins = prev.driftPins ?? {
        pin1TimelineSec: null,
        pin1RideSec: null,
        pin2TimelineSec: null,
        pin2RideSec: null,
      };
      return {
        ...prev,
        driftPins:
          pinNumber === 1
            ? { ...prevPins, pin1TimelineSec: ridePlayheadSec, pin1RideSec: currentRideSec }
            : { ...prevPins, pin2TimelineSec: ridePlayheadSec, pin2RideSec: currentRideSec },
      };
    });
    notify(`Locked Drift Sync Pin ${pinNumber} @ ${ridePlayheadSec.toFixed(1)}s.`);
  };

  const handleClearDriftPins = () => {
    setProject((prev) => ({
      ...prev,
      driftPins: {
        pin1TimelineSec: null,
        pin1RideSec: null,
        pin2TimelineSec: null,
        pin2RideSec: null,
      },
    }));
    notify('Cleared 2-point clock drift pins.');
  };

  const handleMarkLapAtPlayhead = () => {
    setProject((prev) => {
      const existing = prev.customLapMarkersSec ?? [];
      if (existing.some((t) => Math.abs(t - ridePlayheadSec) < 0.4)) return prev;
      const next = [...existing, Number(ridePlayheadSec.toFixed(2))].sort((a, b) => a - b);
      return {
        ...prev,
        customLapMarkersSec: next,
        hud: { ...prev.hud, showLapSplits: true },
      };
    });
    notify(`Marked custom lap split at ${ridePlayheadSec.toFixed(1)}s.`);
  };

  const handleClearCustomLaps = () => {
    setProject((prev) => ({ ...prev, customLapMarkersSec: [] }));
    notify('Cleared custom lap markers (reverted to ride laps).');
  };

  const handleAddSegment = (kind: 'climb' | 'sprint') => {
    const start = Number(Math.max(0, Math.min(totalDurationSec - 2, ridePlayheadSec)).toFixed(1));
    const span = kind === 'climb' ? 12 : 8;
    const end = Number(Math.min(totalDurationSec, start + span).toFixed(1));
    const count = (project.segments ?? []).filter((s) => s.kind === kind).length + 1;
    const newSeg: SegmentZone = {
      id: `seg-${Date.now().toString(36)}`,
      name: kind === 'climb' ? `Climb Segment #${count}` : `Sprint Segment #${count}`,
      kind,
      startTimeSec: start,
      endTimeSec: Math.max(start + 1.5, end),
      targetPrSec: Number((Math.max(start + 1.5, end) - start + 1.2).toFixed(1)),
    };
    setProject((prev) => ({
      ...prev,
      segments: [...(prev.segments ?? []), newSeg],
      hud: { ...prev.hud, showSegmentBanner: true },
    }));
    notify(`Added ${kind} segment banner (${start.toFixed(1)}s–${newSeg.endTimeSec.toFixed(1)}s).`);
  };

  const handleUpdateSegment = (id: string, patch: Partial<SegmentZone>) => {
    setProject((prev) => ({
      ...prev,
      segments: (prev.segments ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleDeleteSegment = (id: string) => {
    setProject((prev) => ({
      ...prev,
      segments: (prev.segments ?? []).filter((s) => s.id !== id),
    }));
    notify('Removed segment zone.');
  };

  const handleAddHudFadeRange = () => {
    const start = Number(Math.max(0, Math.min(totalDurationSec - 1.5, ridePlayheadSec)).toFixed(1));
    const end = Number(Math.min(totalDurationSec, start + 4).toFixed(1));
    const newRange: HudFadeRange = {
      id: `fade-${Date.now().toString(36)}`,
      label: `Talking-Head Fade`,
      startTimeSec: start,
      endTimeSec: Math.max(start + 1, end),
      fadeSec: 0.45,
    };
    setProject((prev) => ({
      ...prev,
      hudFadeRanges: [...(prev.hudFadeRanges ?? []), newRange],
    }));
    notify(`Added HUD fade-out range (${start.toFixed(1)}s–${newRange.endTimeSec.toFixed(1)}s).`);
  };

  const handleUpdateHudFadeRange = (id: string, patch: Partial<HudFadeRange>) => {
    setProject((prev) => ({
      ...prev,
      hudFadeRanges: (prev.hudFadeRanges ?? []).map((r) =>
        r.id === id ? { ...r, ...patch } : r
      ),
    }));
  };

  const handleDeleteHudFadeRange = (id: string) => {
    setProject((prev) => ({
      ...prev,
      hudFadeRanges: (prev.hudFadeRanges ?? []).filter((r) => r.id !== id),
    }));
    notify('Removed HUD fade-out range.');
  };

  const handleImportVideoFiles = (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    const hasOnlyDemo = project.clips.every((c) => c.sourceType === 'demo');

    fileArr.forEach((file) => {
      const clipId = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      rawFileMapRef.current.set(clipId, file);

      const lower = file.name.toLowerCase();
      const url = URL.createObjectURL(file);

      const placeholderClip: VideoClip = {
        id: clipId,
        name: file.name,
        sourceType: 'file',
        videoUrl: url,
        sourceDurationSec: 15,
        trimStartSec: 0,
        trimEndSec: 15,
        speedMultiplier: 1,
        colorLook: 'original',
        stabilize: false,
        transitionOut: 'crossfade',
        transitionDurationSec: 0.6,
        volume: 0.9,
      };

      setProject((prev) => ({
        ...prev,
        clips:
          hasOnlyDemo && prev.clips.every((c) => c.sourceType === 'demo')
            ? [placeholderClip]
            : prev.clips.some((c) => c.id === clipId)
            ? prev.clips.map((c) => (c.id === clipId ? placeholderClip : c))
            : [...prev.clips, placeholderClip],
      }));
      setPlayheadSec(introDurationSec);

      // Immediately start universal H.264 format conversion right when the clip is linked
      void transcodeFileToPlayableUrl(file, clipId);

      // Extract GoPro GPMF GPSU/GPS5 + QuickTime ISO-8601 date + GPS coordinates from original file for accurate FIT & Map sync
      void readVideoSyncMetadata(file, 15).then((syncMeta) => {
        const liveRide = rideRef.current;
        setProject((prev) => {
          const withMeta = prev.clips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  creationEpochMs: syncMeta.creationEpochMs,
                  creationSource: syncMeta.creationSource,
                  gpsLat: syncMeta.gpsLat,
                  gpsLon: syncMeta.gpsLon,
                  gpsTrack: syncMeta.gpsTrack ?? c.gpsTrack,
                }
              : c
          );
          if (liveRide.sourceFormat === 'DEMO') {
            return { ...prev, clips: withMeta };
          }
          const synced = syncAllClipsToRide(withMeta, liveRide, { preserveManual: true });
          return {
            ...prev,
            clips: synced.clips,
            syncOffsetMs: 0,
          };
        });
      });

      // Automatically extract GoPro GPMF embedded GPS telemetry if present in MP4
      if (lower.endsWith('.mp4')) {
        void extractGoproGpmfTelemetry(file, 15).then((gpmfRide) => {
          if (gpmfRide) {
            setRide((curRide) => {
              if (curRide.sourceFormat === 'DEMO' || curRide.sourceFormat === 'GPMF') {
                setProject((prev) => ({ ...prev, syncOffsetMs: 0 }));
                notify(
                  `Extracted GoPro built-in GPS from ${file.name} (${gpmfRide.samples.length} pts)`
                );
                return gpmfRide;
              }
              return curRide;
            });
          }
        });
      }
    });
  };

  const handleTranscodeClip = async (clipId: string) => {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return;
    transcodedClipSetRef.current.delete(clipId);
    let file = rawFileMapRef.current.get(clipId);
    if (!file && clip.videoUrl) {
      try {
        const resp = await fetch(clip.videoUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        file = new File([blob], clip.name || 'clip.mp4', {
          type: blob.type || 'video/mp4',
        });
        rawFileMapRef.current.set(clipId, file);
      } catch {
        const msg = 'Local file link expired after reload — click Relink on this clip to re-select the file.';
        setClipStatusMap((prev) => ({
          ...prev,
          [clipId]: { phase: 'error', message: msg },
        }));
        notify(msg);
        return;
      }
    }
    if (file) {
      await transcodeFileToPlayableUrl(file, clipId);
    }
  };

  const handleImportVideoUrl = async (rawUrl: string) => {
    const cleaned = rawUrl.trim();
    if (!/^https?:\/\//i.test(cleaned)) {
      notify('Please paste a valid http:// or https:// video link.');
      return;
    }
    setImportingVideoUrl(true);
    notify('Downloading & converting video link to universal H.264 MP4...');
    try {
      const res = await fetch('/api/import-video-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned }),
      });
      const data = (await res.json()) as {
        url?: string;
        filename?: string;
        durationSec?: number;
        error?: string;
      };
      if (!res.ok || !data.url) {
        throw new Error(data.error || `Import failed (HTTP ${res.status})`);
      }

      const clipId = `clip-url-${Date.now().toString(36)}`;
      const vid = attachVideoElement(clipId, data.url);
      const dur = data.durationSec && data.durationSec > 0.5 ? data.durationSec : 15;
      const newClip: VideoClip = {
        id: clipId,
        name: data.filename || 'Imported_Ride_Video.mp4',
        sourceType: 'file',
        videoUrl: data.url,
        sourceDurationSec: dur,
        trimStartSec: 0,
        trimEndSec: dur,
        speedMultiplier: 1,
        colorLook: 'original',
        stabilize: false,
        transitionOut: 'crossfade',
        transitionDurationSec: 0.6,
        volume: 0.9,
      };
      setProject((prev) => ({
        ...prev,
        clips: prev.clips.every((c) => c.sourceType === 'demo')
          ? [newClip]
          : [...prev.clips, newClip],
      }));
      vid.addEventListener(
        'loadedmetadata',
        () => {
          if (Number.isFinite(vid.duration) && vid.duration > 0.5) {
            setProject((prev) => ({
              ...prev,
              clips: prev.clips.map((c) =>
                c.id === clipId
                  ? { ...c, sourceDurationSec: vid.duration, trimEndSec: vid.duration }
                  : c
              ),
            }));
          }
        },
        { once: true }
      );
      setPlayheadSec(introDurationSec);
      notify(`Loaded & converted video link: ${newClip.name}`);
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not download or convert that video link.'
      );
    } finally {
      setImportingVideoUrl(false);
    }
  };

  const handleRelinkClipFile = (clipId: string, file: File) => {
    const currentClip = project.clips.find((c) => c.id === clipId);
    const oldUrl = currentClip?.videoUrl || '';
    // Also relink any sibling split segments that pointed to the exact same expired/broken URL
    const siblingClipIds =
      oldUrl && oldUrl.includes('/api/preview-media/')
        ? project.clips
            .filter((c) => c.id !== clipId && c.sourceType === 'file' && c.videoUrl === oldUrl)
            .map((c) => c.id)
        : [];
    const allIds = [clipId, ...siblingClipIds];
    const allIdSet = new Set(allIds);

    allIds.forEach((id) => {
      rawFileMapRef.current.set(id, file);
      transcodedClipSetRef.current.delete(id);
    });
    setClipStatusMap((prev) => {
      const next = { ...prev };
      allIds.forEach((id) => delete next[id]);
      return next;
    });
    setUnavailableExportClips((prev) => {
      const remaining = prev.filter((u) => !allIdSet.has(u.id));
      if (remaining.length === 0) setExportError(null);
      return remaining;
    });

    const url = URL.createObjectURL(file);
    // Immediately attach local Blob video element so preview clears old 404/error state right away
    allIds.forEach((id) => attachVideoElement(id, url));

    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        allIdSet.has(c.id)
          ? {
              ...c,
              name: c.id === clipId ? file.name : c.name,
              videoUrl: url,
            }
          : c
      ),
    }));

    // Immediately auto-fix format to universal seek-friendly H.264 MP4 right when the clip is relinked
    void transcodeFileToPlayableUrl(file, clipId, { siblingClipIds });

    // Immediately extract GoPro GPMF + QuickTime ISO date + GPS coordinates from the relinked file so FIT & Map lock accurately
    void readVideoSyncMetadata(file, 15).then((syncMeta) => {
      const liveRide = rideRef.current;
      setProject((prev) => {
        const withMeta = prev.clips.map((c) =>
          allIdSet.has(c.id)
            ? {
                ...c,
                creationEpochMs: syncMeta.creationEpochMs,
                creationSource: syncMeta.creationSource,
                gpsLat: syncMeta.gpsLat,
                gpsLon: syncMeta.gpsLon,
                gpsTrack: syncMeta.gpsTrack ?? c.gpsTrack,
              }
            : c
        );
        if (liveRide.sourceFormat === 'DEMO') {
          return { ...prev, clips: withMeta };
        }
        const synced = syncAllClipsToRide(withMeta, liveRide, { preserveManual: true });
        return {
          ...prev,
          clips: synced.clips,
          syncOffsetMs: 0,
        };
      });
    });
  };

  // 1-Click Viral Highlight Reel Builder (auto-slices & stitches top ride peaks)
  const handleBuildHighlightReel = () => {
    if (ride.highlights.length === 0 || placements.length === 0) return;
    const sortedHl = [...ride.highlights]
      .sort((a, b) => a.rideTimeSec - b.rideTimeSec)
      .slice(0, 4);

    const reelClips: VideoClip[] = [];
    sortedHl.forEach((hl, i) => {
      const tlCenter = mapRideTimeToTimeline(hl.rideTimeSec, project.clips, project.syncOffsetMs);
      const host =
        placements.find((p) => tlCenter >= p.timelineStartSec && tlCenter <= p.timelineEndSec) ??
        placements[i % placements.length];
      if (!host) return;

      const localSrcCenter =
        host.clip.trimStartSec + (tlCenter - host.timelineStartSec) * host.clip.speedMultiplier;
      const halfSpan = 3.0 * host.clip.speedMultiplier;
      const start = Math.max(0, Math.min(host.clip.sourceDurationSec - 2, localSrcCenter - halfSpan));
      const end = Math.min(host.clip.sourceDurationSec, Math.max(start + 2, start + halfSpan * 2));

      const newId = `reel-${Date.now().toString(36)}-${i}`;
      if (host.clip.videoUrl) {
        attachVideoElement(newId, host.clip.videoUrl);
        const origFile = rawFileMapRef.current.get(host.clip.id);
        if (origFile) rawFileMapRef.current.set(newId, origFile);
      }

      const slicedRideStart = Number(
        (host.rideStartSec + Math.max(0, start - host.clip.trimStartSec)).toFixed(2)
      );
      reelClips.push({
        ...host.clip,
        id: newId,
        name: `${hl.label} (${hl.valueText})`,
        trimStartSec: Number(start.toFixed(2)),
        trimEndSec: Number(end.toFixed(2)),
        rideStartSec: slicedRideStart,
        transitionOut: i % 2 === 0 ? 'zoom-dissolve' : 'crossfade',
        transitionDurationSec: 0.45,
      });
    });

    if (reelClips.length > 0) {
      setProject((prev) => ({
        ...prev,
        clips: reelClips,
        hud: { ...prev.hud, showOutroCard: true },
      }));
      setPlayheadSec(introDurationSec);
      setSelection(null);
      notify(
        `Built ${reelClips.length}-clip Viral Highlight Reel! Press Ctrl+Z anytime to restore your full edit.`
      );
    }
  };

  // High-Res 4K / 1080p YouTube Thumbnail / Still Frame Snapshot (.PNG)
  const handleCaptureThumbnail = () => {
    const w =
      project.aspectRatio === '9:16'
        ? 2160
        : project.aspectRatio === '4:5'
        ? 2160
        : 3840;
    const h =
      project.aspectRatio === '9:16'
        ? 3840
        : project.aspectRatio === '4:5'
        ? 2700
        : 2160;

    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = w;
    snapCanvas.height = h;
    const ctx = snapCanvas.getContext('2d');
    if (!ctx) return;

    const inIntroSlate = introDurationSec > 0 && playheadSec < introDurationSec;
    const inOutro =
      outroDurationSec > 0 && playheadSec >= outroStartSec && playheadSec <= outroEndSec;
    const inMvrCard =
      !inOutro &&
      mvrDurationSec > 0 &&
      playheadSec >= mvrStartSec &&
      playheadSec <= mvrEndSec;
    const rawRideElapsed = playheadSec - introDurationSec;
    const renderTime = Math.max(0, Math.min(rawRideElapsed, totalDurationSec));

    if (inIntroSlate && project.introSlate) {
      renderIntroSlateCard(
        ctx,
        w,
        h,
        ride,
        project.hud,
        project.introSlate,
        Math.min(1, Math.max(0, playheadSec / introDurationSec))
      );
    } else {
      renderVideoTrack({
        ctx,
        width: w,
        height: h,
        timelineSec: rawRideElapsed,
        clips: project.clips,
        v1Visible: project.trackMeta.v1Visible,
        videoElements: videoElementsRef.current,
        chromaKeyMode: chromaPreview,
      });

      if (inMvrCard && project.mvrCard) {
        renderMostValuableRiderCard(
          ctx,
          w,
          h,
          ride,
          project.hud,
          project.mvrCard,
          Math.min(1, Math.max(0, (playheadSec - mvrStartSec) / mvrDurationSec))
        );
      } else if (inOutro) {
        renderOutroCard(
          ctx,
          w,
          h,
          ride,
          project.hud,
          Math.min(1, Math.max(0, (playheadSec - outroStartSec) / outroDurationSec)),
          project.outroCard
        );
      } else {
        const hasActiveV1Clip =
          rawRideElapsed >= 0 &&
          placements.some(
            (pl) => rawRideElapsed >= pl.timelineStartSec && rawRideElapsed < pl.timelineEndSec
          );
        renderOverlayVideos({
          ctx,
          width: w,
          height: h,
          timelineSec: rawRideElapsed,
          overlayVideos: project.overlayVideoClips,
          videoElements: videoElementsRef.current,
          v1Visible: project.trackMeta.v1Visible,
          chromaKeyMode: chromaPreview,
        });
        if (hasActiveV1Clip) {
          const evalSample = evaluateTelemetryAtTimelineTime(
            renderTime,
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
          renderRearCamPip({
            ctx,
            width: w,
            height: h,
            timelineSec: renderTime,
            rearCam: project.rearCam,
            rearVideoEl: rearVideoRef.current,
            chromaKeyMode: chromaPreview,
          });
          renderHudLayer({
            ctx,
            width: w,
            height: h,
            aspectRatio: project.aspectRatio,
            timelineSec: renderTime,
            ride,
            evaluated: evalSample,
            hud: project.hud,
            customStyle: activeCustomStyle,
            riderTrackers: project.riderTrackers,
            textOverlays: project.textOverlays,
            locationWaypoints: project.locationWaypoints,
            groupRiders: project.groupRiders,
            sponsorPopups: project.sponsorPopups,
            v2Visible: project.trackMeta.v2Visible,
            v3Visible: project.trackMeta.v3Visible,
            selectedItem: null,
            isExporting: true,
          });
        }
        renderGraphicOverlays({
          ctx,
          width: w,
          height: h,
          timelineSec: rawRideElapsed,
          graphics: project.graphicOverlays,
          v3Visible: project.trackMeta.v3Visible,
        });
      }
    }

    snapCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.replace(/[^a-z0-9-_]+/gi, '_')}_4K_Still_${w}x${h}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      notify(`Saved 4K ${w}×${h} YouTube Thumbnail PNG.`);
    }, 'image/png');
  };

  const handleImportTelemetry = async (file: File, isGhost: boolean) => {
    try {
      const parsed = await parseTelemetryFile(file);
      if (isGhost) {
        setGhostRide(parsed);
        void saveAutosaveRide(rideRef.current, project.id, parsed);
        updateHud({ showGhostComparison: true });
        notify(`Loaded Ghost PR track: ${parsed.name} (${parsed.samples.length} samples)`);
      } else {
        setRide(parsed);
        void saveAutosaveRide(parsed, project.id, ghostRide);

        // Enrich any clips that have raw File handles on disk with QuickTime ISO date + GPS before syncing
        const enrichedClips: VideoClip[] = await Promise.all(
          project.clips.map(async (clip) => {
            const rawFile = rawFileMapRef.current.get(clip.id);
            if (rawFile && (clip.gpsLat === undefined || !clip.creationSource)) {
              try {
                const meta = await readVideoSyncMetadata(rawFile, clip.sourceDurationSec);
                return {
                  ...clip,
                  creationEpochMs: meta.creationEpochMs,
                  creationSource: meta.creationSource,
                  gpsLat: meta.gpsLat,
                  gpsLon: meta.gpsLon,
                  gpsTrack: meta.gpsTrack ?? clip.gpsTrack,
                };
              } catch {
                return clip;
              }
            }
            return clip;
          })
        );

        const synced = syncAllClipsToRide(enrichedClips, parsed, { preserveManual: false });
        const syncedTotal = synced.gpsCount + synced.clockCount + synced.anchorCount;
        const syncParts: string[] = [];
        if (synced.gpsCount > 0) syncParts.push(`${synced.gpsCount} GPS`);
        if (synced.anchorCount > 0) syncParts.push(`${synced.anchorCount} Offset`);
        if (synced.clockCount > 0) syncParts.push(`${synced.clockCount} Clock`);
        const syncNote = syncedTotal > 0 ? `${syncParts.join(' + ')} synced` : '0.0s';

        // Auto-link Lead .GPX / .FIT / .FITT filename to Peloton Roster (e.g. Balo.gpx -> Balo)
        const extractedLead = extractRiderNameFromFitFilename(file.name);
        let linkedLeadName = extractedLead;
        setProject((prev) => {
          const curRoster = (prev.introSlate?.roster ?? []).filter(
            (n) => n.trim() && n.trim().toUpperCase() !== 'VELONG PELOTON'
          );
          const matchIdx = findBestRosterMatchIndex(file.name, curRoster);
          const nextRoster = [...curRoster];
          if (matchIdx >= 0) {
            const [matched] = nextRoster.splice(matchIdx, 1);
            nextRoster.unshift(matched);
            linkedLeadName = matched;
          } else if (extractedLead && extractedLead !== 'Rider') {
            nextRoster.unshift(extractedLead);
            if (nextRoster.length > 12) nextRoster.length = 12;
          }
          const nextGroupRiders = (prev.groupRiders ?? []).map((gr) =>
            gr.isPrimary ? { ...gr, name: linkedLeadName } : gr
          );
          return {
            ...prev,
            clips: synced.clips,
            syncOffsetMs: 0,
            introSlate: prev.introSlate
              ? {
                  ...prev.introSlate,
                  roster: nextRoster.length > 0 ? nextRoster : prev.introSlate.roster,
                }
              : prev.introSlate,
            groupRiders: nextGroupRiders,
          };
        });

        notify(
          `Parsed ${parsed.sourceFormat}: ${parsed.name} · Linked Lead "${linkedLeadName}" · ${parsed.summary.totalDistanceKm} km (${syncNote})`
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to parse telemetry file.');
    }
  };

  const appendSequentialExtraAudioEntries = (
    entries: Array<{ name: string; url: string; estimatedDurSec?: number }>,
    baseStartSec: number
  ) => {
    if (entries.length === 0) return;
    const existing = [...(project.extraAudioClips ?? [])];
    const created: ExtraAudioClip[] = [];
    let cursorSec = Math.max(0, baseStartSec);

    entries.forEach((entry, idx) => {
      const id = `ea-music-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const fallbackDur = entry.estimatedDurSec ?? Math.min(180, Math.max(12, fullTimelineSec - cursorSec));
      const startSec = cursorSec < fullTimelineSec - 1 ? cursorSec : Math.max(0, playheadSec);
      const endSec = Math.min(fullTimelineSec, startSec + Math.max(2, fallbackDur));
      const lane = pickNextFreeLane([...existing, ...created], startSec, endSec);

      const audioEl = new Audio(entry.url);
      audioEl.crossOrigin = 'anonymous';
      audioEl.preload = 'auto';
      extraAudioElsRef.current.set(id, audioEl);

      audioEl.addEventListener(
        'loadedmetadata',
        () => {
          const dur =
            Number.isFinite(audioEl.duration) && audioEl.duration > 0.5 ? audioEl.duration : fallbackDur;
          setProject((prev) => ({
            ...prev,
            extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
              ea.id === id
                ? {
                    ...ea,
                    sourceDurationSec: Number(dur.toFixed(2)),
                    endTimeSec: Number(
                      Math.min(Math.max(fullTimelineSec, ea.startTimeSec + 1), ea.startTimeSec + dur).toFixed(2)
                    ),
                  }
                : ea
            ),
          }));
        },
        { once: true }
      );

      created.push({
        id,
        name: entry.name,
        audioUrl: entry.url,
        lane,
        startTimeSec: Number(startSec.toFixed(2)),
        endTimeSec: Number(Math.max(startSec + 1, endSec).toFixed(2)),
        sourceDurationSec: fallbackDur,
        volume: 0.9,
        muted: false,
      });

      cursorSec = endSec;
    });

    setProject((prev) => ({
      ...prev,
      extraAudioClips: [...(prev.extraAudioClips ?? []), ...created],
    }));
    setSelection({ kind: 'extraAudio', id: created[created.length - 1].id });
  };

  const getNextMusicCursorSec = () => {
    const primaryEnd = project.audio.musicUrl
      ? project.audio.musicEndSec ??
        (musicAudioRef.current && Number.isFinite(musicAudioRef.current.duration) && musicAudioRef.current.duration > 0
          ? Math.min(fullTimelineSec, (project.audio.musicStartSec ?? 0) + musicAudioRef.current.duration)
          : fullTimelineSec)
      : 0;
    const extraMax = (project.extraAudioClips ?? []).reduce(
      (max, ea) => Math.max(max, ea.endTimeSec),
      0
    );
    const maxEnd = Math.max(primaryEnd, extraMax);
    if (maxEnd >= fullTimelineSec - 0.5) {
      return Math.max(0, Math.min(Math.max(0, fullTimelineSec - 2), playheadSec));
    }
    return maxEnd;
  };

  const handleImportMusicFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    // If Track A2 primary music is empty, put the first track on A2 and append the rest sequentially
    if (!project.audio.musicUrl) {
      const first = list[0];
      const firstUrl = URL.createObjectURL(first);
      if (!musicAudioRef.current) {
        musicAudioRef.current = new Audio();
        musicAudioRef.current.crossOrigin = 'anonymous';
      }
      const primaryAudio = musicAudioRef.current;
      primaryAudio.src = firstUrl;
      primaryAudio.loop = list.length === 1;

      setProject((prev) => ({
        ...prev,
        beatSync: undefined,
        audio: {
          ...prev.audio,
          musicName: first.name,
          musicUrl: firstUrl,
          a2Muted: false,
          primaryMusicMuted: false,
          musicStartSec: 0,
          musicEndSec: undefined,
          musicTrimStartSec: 0,
        },
      }));

      if (list.length > 1) {
        const rest = list.slice(1).map((f) => ({ name: f.name, url: URL.createObjectURL(f) }));
        let queued = false;
        const queueRest = (firstDurSec: number) => {
          if (queued) return;
          queued = true;
          const clampedFirstEnd = Number(Math.min(fullTimelineSec, Math.max(2, firstDurSec)).toFixed(2));
          setProject((prev) => ({
            ...prev,
            audio: {
              ...prev.audio,
              musicEndSec: clampedFirstEnd,
            },
          }));
          appendSequentialExtraAudioEntries(rest, clampedFirstEnd);
        };
        primaryAudio.addEventListener(
          'loadedmetadata',
          () => {
            const dur =
              Number.isFinite(primaryAudio.duration) && primaryAudio.duration > 0.5
                ? primaryAudio.duration
                : Math.min(120, fullTimelineSec / list.length);
            queueRest(dur);
          },
          { once: true }
        );
        window.setTimeout(() => queueRest(Math.min(120, fullTimelineSec / list.length)), 1200);
        notify(`Added ${list.length} music tracks sequentially on Track A2.`);
      } else {
        notify(`Added music track on A2: ${first.name} — analyzing beats...`);
      }

      detectAudioBeatsFromUrl(firstUrl, Math.max(totalDurationSec, 30))
        .then((detected) => {
          setProject((prev) => ({ ...prev, beatSync: detected }));
          notify(
            `Detected ${detected.bpm} BPM (${detected.beatTimesSec.length} beats, ${detected.dropTimesSec.length} drops) from ${first.name}`
          );
        })
        .catch(() => {});
      return;
    }

    // Track A2 already has music — clamp primary track to its real duration if it was open-ended, then append all new files!
    const primaryEl = musicAudioRef.current;
    let baseStart = getNextMusicCursorSec();
    if (
      project.audio.musicEndSec === undefined &&
      primaryEl &&
      Number.isFinite(primaryEl.duration) &&
      primaryEl.duration > 0.5
    ) {
      const naturalEnd = Number(
        Math.min(fullTimelineSec, (project.audio.musicStartSec ?? 0) + primaryEl.duration).toFixed(2)
      );
      setProject((prev) => ({
        ...prev,
        audio: { ...prev.audio, musicEndSec: naturalEnd },
      }));
      baseStart = naturalEnd < fullTimelineSec - 0.5 ? naturalEnd : baseStart;
    }

    const entries = list.map((f) => ({ name: f.name, url: URL.createObjectURL(f) }));
    appendSequentialExtraAudioEntries(entries, baseStart);
    notify(
      list.length === 1
        ? `Added extra music track "${list[0].name}" to timeline.`
        : `Added ${list.length} music tracks to timeline.`
    );
  };

  const handleImportMusic = (file: File) => {
    handleImportMusicFiles([file]);
  };

  const handleLoadBundledMusic = (track: {
    title: string;
    url: string;
    bpm: number;
    fileName: string;
  }) => {
    const label = `${track.title} (Royalty-Free)`;

    // If Track A2 is empty, load as primary Track A2 music; otherwise append as an additional music track!
    if (!project.audio.musicUrl) {
      if (!musicAudioRef.current) {
        musicAudioRef.current = new Audio();
        musicAudioRef.current.crossOrigin = 'anonymous';
      }
      const primaryAudio = musicAudioRef.current;
      primaryAudio.src = track.url;
      primaryAudio.loop = true;
      setProject((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          musicName: label,
          musicUrl: track.url,
          a2Muted: false,
          musicStartSec: 0,
          musicEndSec: undefined,
          musicTrimStartSec: 0,
        },
      }));
      notify(`Loaded "${track.title}" (${track.bpm} BPM) onto Track A2 — analyzing beats...`);

      detectAudioBeatsFromUrl(track.url, Math.max(totalDurationSec, 30))
        .then((detected) => {
          setProject((prev) => ({ ...prev, beatSync: detected }));
          notify(
            `Synced ${detected.bpm} BPM (${detected.beatTimesSec.length} beats, ${detected.dropTimesSec.length} drops) from ${track.title}`
          );
        })
        .catch(() => {});
      return;
    }

    const primaryEl = musicAudioRef.current;
    let baseStart = getNextMusicCursorSec();
    if (
      project.audio.musicEndSec === undefined &&
      primaryEl &&
      Number.isFinite(primaryEl.duration) &&
      primaryEl.duration > 0.5
    ) {
      const naturalEnd = Number(
        Math.min(fullTimelineSec, (project.audio.musicStartSec ?? 0) + primaryEl.duration).toFixed(2)
      );
      setProject((prev) => ({
        ...prev,
        audio: { ...prev.audio, musicEndSec: naturalEnd },
      }));
      baseStart = naturalEnd < fullTimelineSec - 0.5 ? naturalEnd : baseStart;
    }
    appendSequentialExtraAudioEntries([{ name: label, url: track.url }], baseStart);
    notify(`Added "${track.title}" as an additional music track on the timeline.`);
  };

  const handleRemoveMusicTrack = (target: 'primary' | string) => {
    if (target === 'primary') {
      if (musicAudioRef.current) {
        musicAudioRef.current.pause();
        musicAudioRef.current.removeAttribute('src');
      }
      setProject((prev) => ({
        ...prev,
        beatSync: undefined,
        audio: {
          ...prev.audio,
          musicName: null,
          musicUrl: null,
          primaryMusicMuted: false,
          musicStartSec: 0,
          musicEndSec: undefined,
          musicTrimStartSec: 0,
        },
      }));
      if (selection?.kind === 'music') setSelection(null);
      notify('Removed primary music track from Track A2.');
      return;
    }
    const el = extraAudioElsRef.current.get(target);
    if (el) {
      el.pause();
      extraAudioElsRef.current.delete(target);
    }
    setProject((prev) => ({
      ...prev,
      extraAudioClips: (prev.extraAudioClips ?? []).filter((ea) => ea.id !== target),
    }));
    if (selection?.kind === 'extraAudio' && selection.id === target) setSelection(null);
    notify('Removed audio track from timeline.');
  };

  const handleToggleMusicTrackMute = (target: 'primary' | string) => {
    if (target === 'primary') {
      setProject((prev) => ({
        ...prev,
        audio: { ...prev.audio, primaryMusicMuted: !prev.audio.primaryMusicMuted },
      }));
      return;
    }
    setProject((prev) => ({
      ...prev,
      extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
        ea.id === target ? { ...ea, muted: !ea.muted } : ea
      ),
    }));
  };

  const handleCompleteNewProjectWizard = (payload: WizardBuildPayload) => {
    const {
      project: nextProject,
      ride: nextRide,
      ghostRide: nextGhostRide,
      clipFiles,
      rearCamFile,
      musicFile,
      autoDetectLocationNames,
    } = payload;

    setIsPlaying(false);
    setProjectClosed(false);
    setSelection(null);
    setRide(nextRide);
    setGhostRide(nextGhostRide ?? null);
    setProject(nextProject);
    saveAutosaveProject(nextProject);
    void saveAutosaveRide(nextRide, nextProject.id, nextGhostRide ?? null);
    setSavedProjects(saveProjectToLibrary(nextProject));

    // Populate Media Bin strictly with the user's newly loaded clips (zero Demo clips)
    const nextBin: MediaBinItem[] = nextProject.clips.map((c) => ({
      id: `bin-${c.id}`,
      name: c.name,
      sourceType: 'file',
      videoUrl: c.videoUrl,
      creationEpochMs: c.creationEpochMs,
      durationSec: c.sourceDurationSec,
      inSec: c.trimStartSec,
      outSec: c.trimEndSec,
    }));
    setMediaBin(nextBin);
    setActiveSourceBinId(nextBin[0]?.id ?? null);

    // Register raw files and immediately auto-fix every linked clip to universal H.264 MP4
    const fileLookup = new Map(clipFiles.map((cf) => [cf.id, cf]));
    nextProject.clips.forEach((clip) => {
      const entry = fileLookup.get(clip.id);
      if (entry) {
        rawFileMapRef.current.set(clip.id, entry.file);
        binFileMapRef.current.set(`bin-${clip.id}`, entry.file);
        transcodedClipSetRef.current.delete(clip.id);
        void transcodeFileToPlayableUrl(entry.file, clip.id);
      } else if (clip.videoUrl) {
        attachVideoElement(clip.id, clip.videoUrl);
      }
    });

    // Immediately auto-fix Rear-Cam PiP clip if linked
    if (rearCamFile && nextProject.rearCam?.videoUrl) {
      transcodedClipSetRef.current.delete('rear-cam');
      void transcodeFileToPlayableUrl(rearCamFile.file, 'rear-cam', { isRear: true });
    }

    // Attach optional music track + beat detection
    if (musicFile && nextProject.audio.musicUrl) {
      if (!musicAudioRef.current) {
        musicAudioRef.current = new Audio();
        musicAudioRef.current.crossOrigin = 'anonymous';
      }
      musicAudioRef.current.src = nextProject.audio.musicUrl;
      musicAudioRef.current.loop = true;
      const { totalDurationSec: mixDur } = computeTimelinePlacements(nextProject.clips);
      detectAudioBeatsFromUrl(nextProject.audio.musicUrl, Math.max(mixDur, 30))
        .then((detected) => {
          setProject((prev) =>
            prev.id === nextProject.id ? { ...prev, beatSync: detected } : prev
          );
        })
        .catch(() => {});
    }

    setPlayheadSec(0);
    setLeftTab('media');
    const segCount = nextProject.segments?.length ?? 0;
    const extras: string[] = [];
    if (rearCamFile) extras.push('Rear-Cam PiP');
    if (nextGhostRide) extras.push('Ghost PR');
    const extraGroupCount = Math.max(0, (nextProject.groupRiders?.length ?? 1) - 1);
    if (extraGroupCount > 0) extras.push(`${extraGroupCount} teammate FIT${extraGroupCount === 1 ? '' : 's'}`);
    notify(
      `Created "${nextProject.name}" · ${nextProject.clips.length} clip${
        nextProject.clips.length === 1 ? '' : 's'
      }, ${segCount} climbs/sprints${extras.length > 0 ? `, ${extras.join(' + ')}` : ''} ready.`
    );

    // Optional background reverse-geocoding for real town/road names along the new FIT GPS route
    const initialWaypoints = nextProject.locationWaypoints ?? [];
    if (autoDetectLocationNames && nextRide.samples.length > 0 && initialWaypoints.length > 0) {
      void (async () => {
        const updated: LocationWaypoint[] = [];
        for (const wp of initialWaypoints) {
          const rideSec = mapTimelineToRideTime(
            wp.timeSec,
            nextProject.clips,
            0,
            nextRide.summary.durationSec
          );
          const sample =
            nextRide.samples.find((s) => s.timeSec >= rideSec) ??
            nextRide.samples[nextRide.samples.length - 1];
          let areaName = wp.areaName;
          let subArea = wp.subArea;
          try {
            const ctrl = new AbortController();
            const timer = window.setTimeout(() => ctrl.abort(), 3000);
            const res = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${sample.lat.toFixed(
                5
              )}&lon=${sample.lon.toFixed(5)}&zoom=14`,
              { signal: ctrl.signal }
            );
            window.clearTimeout(timer);
            if (res.ok) {
              const data = (await res.json()) as {
                name?: string;
                address?: Record<string, string>;
              };
              const addr = data.address ?? {};
              const place =
                data.name ||
                addr.road ||
                addr.neighbourhood ||
                addr.suburb ||
                addr.village ||
                addr.town ||
                addr.city;
              const region = addr.suburb || addr.town || addr.city || addr.county;
              if (place) {
                areaName = place;
                if (region && region !== place) {
                  subArea = `${region} · Km ${sample.distanceKm.toFixed(1)}`;
                }
              }
            }
          } catch {
            // Keep FIT-derived elevation/sector fallback
          }
          updated.push({ ...wp, areaName, subArea });
        }
        setProject((prev) =>
          prev.id === nextProject.id ? { ...prev, locationWaypoints: updated } : prev
        );
      })();
    }
  };

  const handleSplitClipAt = (clipId: string, splitTimelineSec: number) => {
    const p = placements.find((pl) => pl.clip.id === clipId);
    if (!p) return;
    const localTimeline = splitTimelineSec - p.timelineStartSec;
    if (localTimeline < 0.4 || p.timelineDurationSec - localTimeline < 0.4) return;

    const splitSourceSec = p.clip.trimStartSec + localTimeline * p.clip.speedMultiplier;
    const splitSourceDelta = Math.max(0, splitSourceSec - p.clip.trimStartSec);
    const maxRideSec = Math.max(1, rideRef.current.summary.durationSec);
    const leftRideStart = Number(Math.max(0, Math.min(maxRideSec, p.rideStartSec)).toFixed(2));
    const rightRideStart = Number(
      Math.max(0, Math.min(maxRideSec, p.rideStartSec + splitSourceDelta)).toFixed(2)
    );
    const hasExplicitPlacement =
      p.clip.timelineStartSec !== undefined ||
      project.clips.some((c) => typeof c.timelineStartSec === 'number');
    const leftClip: VideoClip = {
      ...p.clip,
      trimEndSec: splitSourceSec,
      rideStartSec: leftRideStart,
      ...(hasExplicitPlacement ? { timelineStartSec: Number(p.timelineStartSec.toFixed(3)) } : {}),
    };
    const rightClip: VideoClip = {
      ...p.clip,
      id: `${p.clip.id}-part-${Date.now().toString(36).slice(-4)}`,
      name: `${p.clip.name} (Cut)`,
      trimStartSec: splitSourceSec,
      rideStartSec: rightRideStart,
      ...(hasExplicitPlacement
        ? { timelineStartSec: Number((p.timelineStartSec + localTimeline).toFixed(3)) }
        : {}),
    };

    if (p.clip.videoUrl) {
      attachVideoElement(rightClip.id, p.clip.videoUrl);
      const origFile = rawFileMapRef.current.get(p.clip.id);
      if (origFile) rawFileMapRef.current.set(rightClip.id, origFile);
    }

    setProject((prev) => {
      const { placements: prevPlacements } = computeTimelinePlacements(prev.clips);
      const idx = prev.clips.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const next = prev.clips.map((c, i) =>
        hasExplicitPlacement && typeof c.timelineStartSec !== 'number'
          ? { ...c, timelineStartSec: Number(prevPlacements[i].timelineStartSec.toFixed(3)) }
          : c
      );
      next.splice(idx, 1, leftClip, rightClip);
      return { ...prev, clips: next };
    });
    setSelection({ kind: 'clip', id: rightClip.id });
    notify('Sliced clip with locked .FIT sync! Press Ctrl+C to copy and Ctrl+V to paste.');
  };

  const handleTrimClip = (
    clipId: string,
    trimStartSec: number,
    trimEndSec: number,
    timelineStartSec?: number
  ) => {
    const maxRideSec = Math.max(1, rideRef.current.summary.durationSec);
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => {
        if (c.id !== clipId) return c;
        // Preserve frame-accurate FIT telemetry lock whenever trimming the left edge (trimStartSec)
        const trimDelta = trimStartSec - c.trimStartSec;
        const nextRideStart =
          typeof c.rideStartSec === 'number' && Number.isFinite(c.rideStartSec) && Math.abs(trimDelta) > 0.001
            ? Number(Math.max(0, Math.min(maxRideSec, c.rideStartSec + trimDelta)).toFixed(2))
            : c.rideStartSec;
        return {
          ...c,
          trimStartSec,
          trimEndSec,
          ...(nextRideStart !== undefined ? { rideStartSec: nextRideStart } : {}),
          ...(typeof timelineStartSec === 'number'
            ? { timelineStartSec: Number(Math.max(0, timelineStartSec).toFixed(3)) }
            : {}),
        };
      }),
    }));
  };

  const handleReorderClips = (fromIndex: number, toIndex: number) => {
    setProject((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.clips.length ||
        toIndex >= prev.clips.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const hasExplicitStarts = prev.clips.some((c) => typeof c.timelineStartSec === 'number');
      const { placements: curPlacements } = computeTimelinePlacements(prev.clips);
      const earliestStart =
        curPlacements.length > 0
          ? Math.min(...curPlacements.map((pl) => pl.timelineStartSec))
          : 0;
      const next = [...prev.clips];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      if (!hasExplicitStarts) {
        return { ...prev, clips: next };
      }
      let cursor = earliestStart;
      const repacked = next.map((c) => {
        const dur = Math.max(0.5, c.trimEndSec - c.trimStartSec) / Math.max(0.25, c.speedMultiplier);
        const start = Number(cursor.toFixed(3));
        cursor += dur;
        return { ...c, timelineStartSec: start };
      });
      return { ...prev, clips: repacked };
    });
    notify('Reordered clips on Track V1.');
  };

  const handleMoveClip = (
    clipId: string,
    nextRideStartSec: number,
    finalizeOrder = false
  ) => {
    const safeStart = Number(Math.max(0, nextRideStartSec).toFixed(2));
    setProject((prev) => {
      const { placements: curPlacements, totalDurationSec: curTotal } =
        computeTimelinePlacements(prev.clips);
      const curLayout = computeSequenceCardsLayout(prev, curTotal);

      let nextClips = prev.clips.map((c, idx) => {
        const frozenStart =
          typeof c.timelineStartSec === 'number'
            ? c.timelineStartSec
            : Number((curPlacements[idx]?.timelineStartSec ?? 0).toFixed(2));
        if (c.id === clipId) {
          return { ...c, timelineStartSec: safeStart };
        }
        return c.timelineStartSec === undefined ? { ...c, timelineStartSec: frozenStart } : c;
      });

      if (finalizeOrder) {
        nextClips = [...nextClips].sort(
          (a, b) => (a.timelineStartSec ?? 0) - (b.timelineStartSec ?? 0)
        );
      }

      // Freeze MVR & Outro at their current full-timeline positions so sliding clips can open or close gaps cleanly
      const nextMvrCard =
        curLayout.mvrDur > 0 && prev.mvrCard && prev.mvrCard.timelineStartSec === undefined
          ? { ...prev.mvrCard, timelineStartSec: Number(curLayout.mvrStartSec.toFixed(2)) }
          : prev.mvrCard;
      const nextOutroCard =
        curLayout.outroDur > 0
          ? {
              ...(prev.outroCard ?? createInitialDemoProject().outroCard!),
              enabled: true,
              timelineStartSec:
                prev.outroCard?.timelineStartSec !== undefined
                  ? prev.outroCard.timelineStartSec
                  : Number(curLayout.outroStartSec.toFixed(2)),
            }
          : prev.outroCard;

      return {
        ...prev,
        clips: nextClips,
        mvrCard: nextMvrCard,
        outroCard: nextOutroCard,
      };
    });
  };

  const handleMoveCard = (
    cardKind: 'mvr' | 'outro',
    nextStartSec: number,
    nextDurationSec?: number
  ) => {
    const safeStart = Number(Math.max(0, nextStartSec).toFixed(2));
    setProject((prev) => {
      const { totalDurationSec: curTotal } = computeTimelinePlacements(prev.clips);
      const curLayout = computeSequenceCardsLayout(prev, curTotal);

      const baseMvr = prev.mvrCard ?? createInitialDemoProject().mvrCard!;
      const baseOutro = prev.outroCard ?? createInitialDemoProject().outroCard!;

      if (cardKind === 'mvr') {
        const nextMvr: MostValuableRiderConfig = {
          ...baseMvr,
          enabled: true,
          timelineStartSec: safeStart,
          ...(typeof nextDurationSec === 'number'
            ? { durationSec: Number(Math.max(1.5, Math.min(20, nextDurationSec)).toFixed(1)) }
            : {}),
        };
        // Keep Outro anchored in place when dragging MVR independently
        const nextOutro: OutroCardConfig | undefined =
          curLayout.outroDur > 0
            ? {
                ...baseOutro,
                enabled: true,
                timelineStartSec:
                  prev.outroCard?.timelineStartSec !== undefined
                    ? prev.outroCard.timelineStartSec
                    : Number(curLayout.outroStartSec.toFixed(2)),
              }
            : prev.outroCard;
        return { ...prev, mvrCard: nextMvr, outroCard: nextOutro };
      }

      const nextOutro: OutroCardConfig = {
        ...baseOutro,
        enabled: true,
        timelineStartSec: safeStart,
        ...(typeof nextDurationSec === 'number'
          ? { durationSec: Number(Math.max(1.5, Math.min(20, nextDurationSec)).toFixed(1)) }
          : {}),
      };
      // Keep MVR anchored in place when dragging Outro independently
      const nextMvr: MostValuableRiderConfig | undefined =
        curLayout.mvrDur > 0
          ? {
              ...baseMvr,
              enabled: true,
              timelineStartSec:
                prev.mvrCard?.timelineStartSec !== undefined
                  ? prev.mvrCard.timelineStartSec
                  : Number(curLayout.mvrStartSec.toFixed(2)),
            }
          : prev.mvrCard;
      return { ...prev, mvrCard: nextMvr, outroCard: nextOutro };
    });
  };

  const handleCloseV1Gap = (gapStartFullSec: number, gapEndFullSec: number) => {
    const delta = gapEndFullSec - gapStartFullSec;
    if (delta < 0.05) return;
    setProject((prev) => {
      const { placements: curPlacements, totalDurationSec: curTotal } =
        computeTimelinePlacements(prev.clips);
      const curLayout = computeSequenceCardsLayout(prev, curTotal);
      const eps = 0.05;

      const nextClips = prev.clips.map((c, idx) => {
        const pStart = curPlacements[idx]?.timelineStartSec ?? 0;
        const fullStart = curLayout.introDur + pStart;
        if (fullStart >= gapEndFullSec - eps) {
          return {
            ...c,
            timelineStartSec: Number(Math.max(0, pStart - delta).toFixed(2)),
          };
        }
        return c.timelineStartSec === undefined
          ? { ...c, timelineStartSec: Number(pStart.toFixed(2)) }
          : c;
      });

      const nextMvrCard =
        curLayout.mvrDur > 0 && prev.mvrCard
          ? {
              ...prev.mvrCard,
              timelineStartSec:
                curLayout.mvrStartSec >= gapEndFullSec - eps
                  ? Number(Math.max(0, curLayout.mvrStartSec - delta).toFixed(2))
                  : Number(curLayout.mvrStartSec.toFixed(2)),
            }
          : prev.mvrCard;

      const nextOutroCard =
        curLayout.outroDur > 0
          ? {
              ...(prev.outroCard ?? createInitialDemoProject().outroCard!),
              enabled: true,
              timelineStartSec:
                curLayout.outroStartSec >= gapEndFullSec - eps
                  ? Number(Math.max(0, curLayout.outroStartSec - delta).toFixed(2))
                  : Number(curLayout.outroStartSec.toFixed(2)),
            }
          : prev.outroCard;

      return {
        ...prev,
        clips: nextClips,
        mvrCard: nextMvrCard,
        outroCard: nextOutroCard,
      };
    });
    notify(`Closed ${delta.toFixed(1)}s black-space gap on Track V1.`);
  };

  const handleTrimTracker = (trackerId: string, startTimeSec: number, endTimeSec: number) => {
    setProject((prev) => ({
      ...prev,
      riderTrackers: prev.riderTrackers.map((tr) =>
        tr.id === trackerId ? { ...tr, startTimeSec, endTimeSec } : tr
      ),
    }));
  };

  const handleTrimText = (textId: string, startTimeSec: number, endTimeSec: number) => {
    setProject((prev) => ({
      ...prev,
      textOverlays: prev.textOverlays.map((txt) =>
        txt.id === textId ? { ...txt, startTimeSec, endTimeSec } : txt
      ),
    }));
  };

  const handleTrimGraphic = (graphicId: string, startTimeSec: number, endTimeSec: number) => {
    setProject((prev) => ({
      ...prev,
      graphicOverlays: (prev.graphicOverlays ?? []).map((g) =>
        g.id === graphicId ? { ...g, startTimeSec, endTimeSec } : g
      ),
    }));
  };

  const handleTrimOverlayVideo = (overlayId: string, startTimeSec: number, endTimeSec: number) => {
    setProject((prev) => ({
      ...prev,
      overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) => {
        if (ov.id !== overlayId) return ov;
        const startDelta = startTimeSec - ov.startTimeSec;
        const nextTrimStart = Math.max(0, (ov.trimStartSec ?? 0) + startDelta);
        return {
          ...ov,
          startTimeSec,
          endTimeSec,
          trimStartSec: Number(nextTrimStart.toFixed(3)),
        };
      }),
    }));
  };

  const handleTrimExtraAudio = (audioId: string, startTimeSec: number, endTimeSec: number) => {
    setProject((prev) => ({
      ...prev,
      extraAudioClips: (prev.extraAudioClips ?? []).map((ea) => {
        if (ea.id !== audioId) return ea;
        const startDelta = startTimeSec - ea.startTimeSec;
        const nextTrimStart = Math.max(0, (ea.trimStartSec ?? 0) + startDelta);
        return {
          ...ea,
          startTimeSec,
          endTimeSec,
          trimStartSec: Number(nextTrimStart.toFixed(3)),
        };
      }),
    }));
  };

  const handleTrimMusic = (startSec: number, endSec: number) => {
    setProject((prev) => {
      const prevStart = prev.audio.musicStartSec ?? 0;
      const startDelta = startSec - prevStart;
      const nextTrim = Math.max(0, (prev.audio.musicTrimStartSec ?? 0) + startDelta);
      return {
        ...prev,
        audio: {
          ...prev.audio,
          musicStartSec: Number(Math.max(0, startSec).toFixed(3)),
          musicEndSec: Number(Math.max(startSec + 0.25, endSec).toFixed(3)),
          musicTrimStartSec: Number(nextTrim.toFixed(3)),
        },
      };
    });
  };

  const handleTrimSponsor = (sponsorId: string, startTimeSec: number, endTimeSec: number) => {
    const safeStart = Number(Math.max(0, startTimeSec).toFixed(2));
    const safeDur = Number(Math.max(0.5, endTimeSec - safeStart).toFixed(2));
    setProject((prev) => ({
      ...prev,
      sponsorPopups: (prev.sponsorPopups ?? []).map((sp) =>
        sp.id === sponsorId ? { ...sp, timeSec: safeStart, durationSec: safeDur } : sp
      ),
    }));
  };

  // Drag-to-move ANY timeline item horizontally in time (+ optional vertical lane change for stacked layers!)
  const handleMoveItem = (
    kind: MovableTrackItemKind,
    id: string,
    newStartSec: number,
    newEndSec: number,
    deltaSec: number,
    newLane?: number
  ) => {
    if (kind === 'tracker') {
      setProject((prev) => ({
        ...prev,
        riderTrackers: prev.riderTrackers.map((tr) =>
          tr.id === id
            ? {
                ...tr,
                startTimeSec: newStartSec,
                endTimeSec: newEndSec,
                anchorKeyframe: tr.anchorKeyframe
                  ? {
                      ...tr.anchorKeyframe,
                      timeSec: Number(Math.max(0, tr.anchorKeyframe.timeSec + deltaSec).toFixed(3)),
                    }
                  : undefined,
                keyframes: tr.keyframes.map((kf) => ({
                  ...kf,
                  timeSec: Number(Math.max(0, kf.timeSec + deltaSec).toFixed(3)),
                })),
              }
            : tr
        ),
      }));
    } else if (kind === 'text') {
      setProject((prev) => ({
        ...prev,
        textOverlays: prev.textOverlays.map((txt) =>
          txt.id === id ? { ...txt, startTimeSec: newStartSec, endTimeSec: newEndSec } : txt
        ),
      }));
    } else if (kind === 'graphic') {
      setProject((prev) => ({
        ...prev,
        graphicOverlays: (prev.graphicOverlays ?? []).map((g) =>
          g.id === id
            ? {
                ...g,
                startTimeSec: newStartSec,
                endTimeSec: newEndSec,
                lane:
                  typeof newLane === 'number'
                    ? Math.max(0, Math.min(5, newLane))
                    : g.lane,
              }
            : g
        ),
      }));
    } else if (kind === 'sponsor') {
      const safeStart = Number(Math.max(0, newStartSec).toFixed(2));
      const safeDur = Number(Math.max(0.5, newEndSec - safeStart).toFixed(2));
      setProject((prev) => ({
        ...prev,
        sponsorPopups: (prev.sponsorPopups ?? []).map((sp) =>
          sp.id === id ? { ...sp, timeSec: safeStart, durationSec: safeDur } : sp
        ),
      }));
    } else if (kind === 'overlayVideo') {
      setProject((prev) => ({
        ...prev,
        overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
          ov.id === id
            ? {
                ...ov,
                startTimeSec: newStartSec,
                endTimeSec: newEndSec,
                lane:
                  typeof newLane === 'number'
                    ? Math.max(0, Math.min(5, newLane))
                    : ov.lane,
              }
            : ov
        ),
      }));
    } else if (kind === 'extraAudio') {
      setProject((prev) => ({
        ...prev,
        extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
          ea.id === id
            ? {
                ...ea,
                startTimeSec: newStartSec,
                endTimeSec: newEndSec,
                lane:
                  typeof newLane === 'number'
                    ? Math.max(0, Math.min(5, newLane))
                    : ea.lane,
              }
            : ea
        ),
      }));
    } else if (kind === 'music') {
      setProject((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          musicStartSec: Number(Math.max(0, newStartSec).toFixed(3)),
          musicEndSec: Number(Math.max(newStartSec + 0.25, newEndSec).toFixed(3)),
        },
      }));
    }
  };

  const handleSlipClip = (
    clipId: string,
    trimStartSec: number,
    trimEndSec: number,
    rideStartSec?: number
  ) => {
    const maxRideSec = Math.max(1, rideRef.current.summary.durationSec);
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => {
        if (c.id !== clipId) return c;
        let nextRideStart = rideStartSec;
        if (
          typeof nextRideStart !== 'number' &&
          typeof c.rideStartSec === 'number' &&
          Number.isFinite(c.rideStartSec)
        ) {
          const trimDelta = trimStartSec - c.trimStartSec;
          nextRideStart = Number(
            Math.max(0, Math.min(maxRideSec, c.rideStartSec + trimDelta)).toFixed(2)
          );
        }
        return {
          ...c,
          trimStartSec,
          trimEndSec,
          ...(typeof nextRideStart === 'number' ? { rideStartSec: nextRideStart } : {}),
        };
      }),
    }));
  };

  const handleMoveMarker = (markerIdx: number, nextRideSec: number) => {
    setProject((prev) => {
      const list = [...(prev.customLapMarkersSec ?? [])];
      if (markerIdx < 0 || markerIdx >= list.length) return prev;
      list[markerIdx] = Number(Math.max(0, nextRideSec).toFixed(2));
      return { ...prev, customLapMarkersSec: list };
    });
  };

  const handleUpdateRearCamSync = (syncOffsetMs: number) => {
    setProject((prev) =>
      prev.rearCam
        ? { ...prev, rearCam: { ...prev.rearCam, syncOffsetMs: Math.round(syncOffsetMs) } }
        : prev
    );
  };

  const handleDropBinItemToTimeline = (binItemId: string) => {
    const found = mediaBin.find((m) => m.id === binItemId);
    if (!found || found.transcoding) return;
    handleAddBinItemToTimeline(found, 'append');
  };

  const handleRateStretchClip = (clipId: string, speedMultiplier: number) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === clipId ? { ...c, speedMultiplier } : c)),
    }));
  };

  const handleDeleteItem = (kind: DeletableTrackItemKind, id: string) => {
    if (kind === 'clip') {
      if (project.clips.length <= 1) {
        notify('Cannot delete the only video clip on Track V1.');
        return;
      }
      setProject((prev) => ({ ...prev, clips: prev.clips.filter((c) => c.id !== id) }));
      setSelection(null);
      notify('Deleted clip from Track V1.');
      return;
    }
    if (kind === 'tracker') {
      setProject((prev) => ({
        ...prev,
        riderTrackers: prev.riderTrackers.filter((t) => t.id !== id),
      }));
      setSelection(null);
      notify('Deleted rider tracker.');
      return;
    }
    if (kind === 'text') {
      setProject((prev) => ({
        ...prev,
        textOverlays: prev.textOverlays.filter((t) => t.id !== id),
      }));
      setSelection(null);
      notify('Deleted text graphic.');
      return;
    }
    if (kind === 'graphic') {
      setProject((prev) => ({
        ...prev,
        graphicOverlays: (prev.graphicOverlays ?? []).filter((g) => g.id !== id),
      }));
      setSelection(null);
      notify('Deleted image graphic.');
      return;
    }
    if (kind === 'sponsor') {
      setProject((prev) => ({
        ...prev,
        sponsorPopups: (prev.sponsorPopups ?? []).filter((sp) => sp.id !== id),
      }));
      setSelection(null);
      notify('Deleted sponsor popup.');
      return;
    }
    if (kind === 'overlayVideo') {
      const v = videoElementsRef.current.get(id);
      if (v) {
        v.pause();
        v.remove();
        videoElementsRef.current.delete(id);
      }
      setProject((prev) => ({
        ...prev,
        overlayVideoClips: (prev.overlayVideoClips ?? []).filter((ov) => ov.id !== id),
      }));
      setSelection(null);
      notify('Deleted overlay video.');
      return;
    }
    if (kind === 'extraAudio') {
      const a = extraAudioElsRef.current.get(id);
      if (a) {
        a.pause();
        extraAudioElsRef.current.delete(id);
      }
      setProject((prev) => ({
        ...prev,
        extraAudioClips: (prev.extraAudioClips ?? []).filter((ea) => ea.id !== id),
      }));
      setSelection(null);
      notify('Deleted audio layer.');
      return;
    }
    if (kind === 'music') {
      if (musicAudioRef.current) {
        musicAudioRef.current.pause();
        musicAudioRef.current.removeAttribute('src');
      }
      setProject((prev) => ({
        ...prev,
        beatSync: undefined,
        audio: {
          ...prev.audio,
          musicUrl: null,
          musicName: null,
          primaryMusicMuted: false,
          musicStartSec: undefined,
          musicEndSec: undefined,
          musicTrimStartSec: undefined,
        },
      }));
      setSelection(null);
      notify('Removed main music track (A2).');
    }
  };

  const handleDuplicateItem = (kind: Exclude<DeletableTrackItemKind, 'music'>, id: string) => {
    const suffix = Date.now().toString(36).slice(-4);
    if (kind === 'clip') {
      const orig = project.clips.find((c) => c.id === id);
      if (!orig) return;
      const dupId = `${orig.id}-dup-${suffix}`;
      const dup: VideoClip = { ...orig, id: dupId, name: `${orig.name} (Copy)` };
      if (orig.videoUrl) {
        attachVideoElement(dupId, orig.videoUrl);
        const f = rawFileMapRef.current.get(orig.id);
        if (f) rawFileMapRef.current.set(dupId, f);
      }
      setProject((prev) => {
        const idx = prev.clips.findIndex((c) => c.id === id);
        if (idx === -1) return prev;
        const next = [...prev.clips];
        next.splice(idx + 1, 0, dup);
        return { ...prev, clips: next };
      });
      setSelection({ kind: 'clip', id: dupId });
      notify(`Duplicated "${orig.name}" on Track V1.`);
      return;
    }
    if (kind === 'tracker') {
      const orig = project.riderTrackers.find((t) => t.id === id);
      if (!orig) return;
      const dupId = `${orig.id}-dup-${suffix}`;
      const dup: RiderTracker = {
        ...orig,
        id: dupId,
        riderName: `${orig.riderName} (2)`,
        keyframes: orig.keyframes.map((k) => ({ ...k, x: Math.min(0.92, k.x + 0.04) })),
      };
      setProject((prev) => ({ ...prev, riderTrackers: [...prev.riderTrackers, dup] }));
      setSelection({ kind: 'tracker', id: dupId });
      notify(`Duplicated tracker "${orig.riderName}".`);
      return;
    }
    if (kind === 'text') {
      const orig = project.textOverlays.find((t) => t.id === id);
      if (!orig) return;
      const dupId = `${orig.id}-dup-${suffix}`;
      const dup: TextOverlay = { ...orig, id: dupId, y: Math.min(0.88, orig.y + 0.08) };
      setProject((prev) => ({ ...prev, textOverlays: [...prev.textOverlays, dup] }));
      setSelection({ kind: 'text', id: dupId });
      notify('Duplicated text graphic.');
      return;
    }
    if (kind === 'graphic') {
      const orig = (project.graphicOverlays ?? []).find((g) => g.id === id);
      if (!orig) return;
      const dupId = `${orig.id}-dup-${suffix}`;
      const dup: GraphicOverlayItem = { ...orig, id: dupId, lane: orig.lane + 1 };
      setProject((prev) => ({
        ...prev,
        graphicOverlays: [...(prev.graphicOverlays ?? []), dup],
      }));
      setSelection({ kind: 'graphic', id: dupId });
      notify(`Duplicated graphic "${orig.name}".`);
      return;
    }
    if (kind === 'overlayVideo') {
      const orig = (project.overlayVideoClips ?? []).find((o) => o.id === id);
      if (!orig) return;
      const dupId = `${orig.id}-dup-${suffix}`;
      const dup: OverlayVideoClip = {
        ...orig,
        id: dupId,
        name: `${orig.name} (Copy)`,
        lane: orig.lane + 1,
      };
      if (orig.videoUrl) attachVideoElement(dupId, orig.videoUrl);
      setProject((prev) => ({
        ...prev,
        overlayVideoClips: [...(prev.overlayVideoClips ?? []), dup],
      }));
      setSelection({ kind: 'overlayVideo', id: dupId });
      notify(`Duplicated overlay video "${orig.name}".`);
      return;
    }
    if (kind === 'extraAudio') {
      const orig = (project.extraAudioClips ?? []).find((a) => a.id === id);
      if (!orig) return;
      const dupId = `${orig.id}-dup-${suffix}`;
      const dup: ExtraAudioClip = {
        ...orig,
        id: dupId,
        name: `${orig.name} (Copy)`,
        lane: orig.lane + 1,
      };
      if (orig.audioUrl) {
        const audioEl = new Audio(orig.audioUrl);
        audioEl.crossOrigin = 'anonymous';
        audioEl.preload = 'auto';
        extraAudioElsRef.current.set(dupId, audioEl);
      }
      setProject((prev) => ({
        ...prev,
        extraAudioClips: [...(prev.extraAudioClips ?? []), dup],
      }));
      setSelection({ kind: 'extraAudio', id: dupId });
      notify(`Duplicated audio "${orig.name}".`);
    }
  };

  const handleToggleItemMute = (kind: 'overlayVideo' | 'extraAudio' | 'music', id: string) => {
    if (kind === 'music') {
      setProject((prev) => ({
        ...prev,
        audio: { ...prev.audio, primaryMusicMuted: !prev.audio.primaryMusicMuted },
      }));
    } else if (kind === 'overlayVideo') {
      setProject((prev) => ({
        ...prev,
        overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
          ov.id === id ? { ...ov, muted: !ov.muted } : ov
        ),
      }));
    } else if (kind === 'extraAudio') {
      setProject((prev) => ({
        ...prev,
        extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
          ea.id === id ? { ...ea, muted: !ea.muted } : ea
        ),
      }));
    }
  };

  const handleSplitItemAt = (
    kind: MovableTrackItemKind,
    id: string,
    splitSec: number
  ) => {
    const minSpan = 0.25;
    if (kind === 'tracker') {
      const tr = project.riderTrackers.find((t) => t.id === id);
      if (!tr || splitSec <= tr.startTimeSec + minSpan || splitSec >= tr.endTimeSec - minSpan) return;
      const leftKfs = tr.keyframes.filter((k) => k.timeSec <= splitSec);
      const rightKfs = tr.keyframes.filter((k) => k.timeSec >= splitSec);
      const fallbackPt = tr.anchorKeyframe ?? tr.keyframes[0] ?? { timeSec: splitSec, x: 0.5, y: 0.45 };
      const leftTail = leftKfs[leftKfs.length - 1] ?? fallbackPt;
      const rightHead = rightKfs[0] ?? leftTail;
      const splitPt = { timeSec: Number(splitSec.toFixed(3)), x: rightHead.x, y: rightHead.y };
      const rightId = `${tr.id}-cut-${Date.now().toString(36).slice(-4)}`;
      const leftTracker: RiderTracker = {
        ...tr,
        endTimeSec: Number(splitSec.toFixed(3)),
        keyframes: leftKfs.length > 0 ? leftKfs : [{ ...fallbackPt, timeSec: tr.startTimeSec }],
      };
      const rightTracker: RiderTracker = {
        ...tr,
        id: rightId,
        riderName: `${tr.riderName} (2)`,
        startTimeSec: Number(splitSec.toFixed(3)),
        anchorKeyframe: splitPt,
        keyframes: rightKfs.length > 0 ? rightKfs : [splitPt],
      };
      setProject((prev) => ({
        ...prev,
        riderTrackers: prev.riderTrackers.flatMap((t) =>
          t.id === id ? [leftTracker, rightTracker] : [t]
        ),
      }));
      setSelection({ kind: 'tracker', id: rightId });
      notify(`Split rider tracker "${tr.riderName}" at ${splitSec.toFixed(2)}s.`);
      return;
    }

    if (kind === 'text') {
      const txt = project.textOverlays.find((t) => t.id === id);
      if (!txt || splitSec <= txt.startTimeSec + minSpan || splitSec >= txt.endTimeSec - minSpan) return;
      const rightId = `${txt.id}-cut-${Date.now().toString(36).slice(-4)}`;
      const left: TextOverlay = { ...txt, endTimeSec: Number(splitSec.toFixed(3)) };
      const right: TextOverlay = {
        ...txt,
        id: rightId,
        startTimeSec: Number(splitSec.toFixed(3)),
      };
      setProject((prev) => ({
        ...prev,
        textOverlays: prev.textOverlays.flatMap((t) => (t.id === id ? [left, right] : [t])),
      }));
      setSelection({ kind: 'text', id: rightId });
      notify(`Split text graphic at ${splitSec.toFixed(2)}s.`);
      return;
    }

    if (kind === 'graphic') {
      const gfx = (project.graphicOverlays ?? []).find((g) => g.id === id);
      if (!gfx || splitSec <= gfx.startTimeSec + minSpan || splitSec >= gfx.endTimeSec - minSpan) return;
      const rightId = `${gfx.id}-cut-${Date.now().toString(36).slice(-4)}`;
      const left: GraphicOverlayItem = { ...gfx, endTimeSec: Number(splitSec.toFixed(3)) };
      const right: GraphicOverlayItem = {
        ...gfx,
        id: rightId,
        startTimeSec: Number(splitSec.toFixed(3)),
      };
      setProject((prev) => ({
        ...prev,
        graphicOverlays: (prev.graphicOverlays ?? []).flatMap((g) =>
          g.id === id ? [left, right] : [g]
        ),
      }));
      setSelection({ kind: 'graphic', id: rightId });
      notify(`Split graphic "${gfx.name}" at ${splitSec.toFixed(2)}s.`);
      return;
    }

    if (kind === 'overlayVideo') {
      const ov = (project.overlayVideoClips ?? []).find((o) => o.id === id);
      if (!ov || splitSec <= ov.startTimeSec + minSpan || splitSec >= ov.endTimeSec - minSpan) return;
      const rightId = `${ov.id}-cut-${Date.now().toString(36).slice(-4)}`;
      const left: OverlayVideoClip = { ...ov, endTimeSec: Number(splitSec.toFixed(3)) };
      const right: OverlayVideoClip = {
        ...ov,
        id: rightId,
        name: `${ov.name} (Cut)`,
        startTimeSec: Number(splitSec.toFixed(3)),
        trimStartSec: Number(((ov.trimStartSec ?? 0) + (splitSec - ov.startTimeSec)).toFixed(3)),
      };
      if (ov.videoUrl) {
        attachVideoElement(rightId, ov.videoUrl);
      }
      setProject((prev) => ({
        ...prev,
        overlayVideoClips: (prev.overlayVideoClips ?? []).flatMap((o) =>
          o.id === id ? [left, right] : [o]
        ),
      }));
      setSelection({ kind: 'overlayVideo', id: rightId });
      notify(`Split overlay video "${ov.name}" at ${splitSec.toFixed(2)}s.`);
      return;
    }

    if (kind === 'extraAudio') {
      const ea = (project.extraAudioClips ?? []).find((a) => a.id === id);
      if (!ea || splitSec <= ea.startTimeSec + minSpan || splitSec >= ea.endTimeSec - minSpan) return;
      const rightId = `${ea.id}-cut-${Date.now().toString(36).slice(-4)}`;
      const left: ExtraAudioClip = { ...ea, endTimeSec: Number(splitSec.toFixed(3)) };
      const right: ExtraAudioClip = {
        ...ea,
        id: rightId,
        name: `${ea.name} (Cut)`,
        startTimeSec: Number(splitSec.toFixed(3)),
        trimStartSec: Number(((ea.trimStartSec ?? 0) + (splitSec - ea.startTimeSec)).toFixed(3)),
      };
      if (ea.audioUrl) {
        const audioEl = new Audio(ea.audioUrl);
        audioEl.crossOrigin = 'anonymous';
        audioEl.preload = 'auto';
        extraAudioElsRef.current.set(rightId, audioEl);
      }
      setProject((prev) => ({
        ...prev,
        extraAudioClips: (prev.extraAudioClips ?? []).flatMap((a) =>
          a.id === id ? [left, right] : [a]
        ),
      }));
      setSelection({ kind: 'extraAudio', id: rightId });
      notify(`Split audio clip "${ea.name}" at ${splitSec.toFixed(2)}s.`);
      return;
    }

    if (kind === 'music') {
      const mStart = Math.max(0, project.audio.musicStartSec ?? 0);
      const mEnd = Math.min(fullTimelineSec, project.audio.musicEndSec ?? fullTimelineSec);
      if (splitSec <= mStart + minSpan || splitSec >= mEnd - minSpan || !project.audio.musicUrl) return;
      const splitQ = Number(splitSec.toFixed(3));
      const rightId = `music-cut-${Date.now().toString(36).slice(-4)}`;
      const rightTrimStart = Number(((project.audio.musicTrimStartSec ?? 0) + (splitQ - mStart)).toFixed(3));
      const rightLane = pickNextFreeLane(project.extraAudioClips ?? [], splitQ, mEnd);
      const rightAudioEl = new Audio(project.audio.musicUrl);
      if (!project.audio.musicUrl.startsWith('blob:')) {
        rightAudioEl.crossOrigin = 'anonymous';
      }
      rightAudioEl.preload = 'auto';
      extraAudioElsRef.current.set(rightId, rightAudioEl);

      const rightClip: ExtraAudioClip = {
        id: rightId,
        name: `${project.audio.musicName ?? 'Music'} (Part 2)`,
        audioUrl: project.audio.musicUrl,
        startTimeSec: splitQ,
        endTimeSec: Number(mEnd.toFixed(3)),
        sourceDurationSec:
          musicAudioRef.current && Number.isFinite(musicAudioRef.current.duration) && musicAudioRef.current.duration > 0.5
            ? Number(musicAudioRef.current.duration.toFixed(2))
            : Math.max(10, mEnd - mStart),
        trimStartSec: rightTrimStart,
        fadeInSec: 0,
        fadeOutSec: project.audio.musicFadeOutSec ?? 1.5,
        volume: 1,
        muted: Boolean(project.audio.primaryMusicMuted),
        lane: rightLane,
      };

      setProject((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          musicEndSec: splitQ,
        },
        extraAudioClips: [...(prev.extraAudioClips ?? []), rightClip],
      }));
      setSelection({ kind: 'extraAudio', id: rightId });
      notify(`Split music track at ${splitQ.toFixed(2)}s into two editable clips.`);
    }
  };

  const resolveTargetAtPlayhead = (): SelectionTarget => {
    if (selection && selection.kind !== 'widget' && selection.kind !== 'transition' && selection.kind !== 'mvr' && selection.kind !== 'outro') {
      return selection;
    }
    const tr = project.riderTrackers.find(
      (t) => ridePlayheadSec >= t.startTimeSec && ridePlayheadSec <= t.endTimeSec
    );
    if (tr) return { kind: 'tracker', id: tr.id };
    const txt = project.textOverlays.find(
      (t) => ridePlayheadSec >= t.startTimeSec && ridePlayheadSec <= t.endTimeSec
    );
    if (txt) return { kind: 'text', id: txt.id };
    const gfx = (project.graphicOverlays ?? []).find(
      (g) => ridePlayheadSec >= g.startTimeSec && ridePlayheadSec <= g.endTimeSec
    );
    if (gfx) return { kind: 'graphic', id: gfx.id };
    const ov = (project.overlayVideoClips ?? []).find(
      (o) => ridePlayheadSec >= o.startTimeSec && ridePlayheadSec <= o.endTimeSec
    );
    if (ov) return { kind: 'overlayVideo', id: ov.id };
    const ea = (project.extraAudioClips ?? []).find(
      (a) => playheadSec >= a.startTimeSec && playheadSec <= a.endTimeSec
    );
    if (ea) return { kind: 'extraAudio', id: ea.id };
    const p = placements.find(
      (pl) => ridePlayheadSec >= pl.timelineStartSec && ridePlayheadSec <= pl.timelineEndSec
    );
    if (p) return { kind: 'clip', id: p.clip.id };
    if (project.audio.musicUrl) return { kind: 'music' };
    return null;
  };

  const handleClipStartAtPlayhead = () => {
    const target = resolveTargetAtPlayhead();
    if (!target) {
      notify('Place the cursor inside a clip, tracker, graphic, or audio item first.');
      return;
    }
    const minSpan = 0.25;

    if (target.kind === 'clip') {
      const p = placements.find((pl) => pl.clip.id === target.id);
      if (!p) return;
      const localTl = ridePlayheadSec - p.timelineStartSec;
      if (localTl <= 0.05 || p.timelineDurationSec - localTl < minSpan) {
        notify('Move the cursor inside the selected video clip to clip its start.');
        return;
      }
      const nextTrimStart = p.clip.trimStartSec + localTl * p.clip.speedMultiplier;
      handleTrimClip(p.clip.id, Number(nextTrimStart.toFixed(3)), p.clip.trimEndSec);
      notify(`Clipped video "${p.clip.name}" start to cursor.`);
      return;
    }
    if (target.kind === 'tracker') {
      const tr = project.riderTrackers.find((t) => t.id === target.id);
      if (!tr || ridePlayheadSec >= tr.endTimeSec - minSpan) {
        notify('Place cursor before the tracker end to clip its start.');
        return;
      }
      handleTrimTracker(tr.id, Number(Math.max(0, ridePlayheadSec).toFixed(3)), tr.endTimeSec);
      notify(`Clipped tracker "${tr.riderName}" start to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'text') {
      const txt = project.textOverlays.find((t) => t.id === target.id);
      if (!txt || ridePlayheadSec >= txt.endTimeSec - minSpan) {
        notify('Place cursor before the text end to clip its start.');
        return;
      }
      handleTrimText(txt.id, Number(Math.max(0, ridePlayheadSec).toFixed(3)), txt.endTimeSec);
      notify(`Clipped text start to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'graphic') {
      const gfx = (project.graphicOverlays ?? []).find((g) => g.id === target.id);
      if (!gfx || ridePlayheadSec >= gfx.endTimeSec - minSpan) {
        notify('Place cursor before the graphic end to clip its start.');
        return;
      }
      handleTrimGraphic(gfx.id, Number(Math.max(0, ridePlayheadSec).toFixed(3)), gfx.endTimeSec);
      notify(`Clipped graphic "${gfx.name}" start to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'overlayVideo') {
      const ov = (project.overlayVideoClips ?? []).find((o) => o.id === target.id);
      if (!ov || ridePlayheadSec >= ov.endTimeSec - minSpan) {
        notify('Place cursor before the overlay video end to clip its start.');
        return;
      }
      handleTrimOverlayVideo(ov.id, Number(Math.max(0, ridePlayheadSec).toFixed(3)), ov.endTimeSec);
      notify(`Clipped overlay video "${ov.name}" start to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'extraAudio') {
      const ea = (project.extraAudioClips ?? []).find((a) => a.id === target.id);
      if (!ea || playheadSec >= ea.endTimeSec - minSpan) {
        notify('Place cursor before the audio clip end to clip its start.');
        return;
      }
      handleTrimExtraAudio(ea.id, Number(Math.max(0, playheadSec).toFixed(3)), ea.endTimeSec);
      notify(`Clipped audio "${ea.name}" start to ${playheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'music') {
      const mEnd = Math.min(fullTimelineSec, project.audio.musicEndSec ?? fullTimelineSec);
      if (playheadSec >= mEnd - minSpan) {
        notify('Place cursor before the music end to clip its start.');
        return;
      }
      handleTrimMusic(Math.max(0, playheadSec), mEnd);
      notify(`Clipped Music (A2) start to ${playheadSec.toFixed(2)}s.`);
    }
  };

  const handleClipEndAtPlayhead = () => {
    const target = resolveTargetAtPlayhead();
    if (!target) {
      notify('Place the cursor inside a clip, tracker, graphic, or audio item first.');
      return;
    }
    const minSpan = 0.25;

    if (target.kind === 'clip') {
      const p = placements.find((pl) => pl.clip.id === target.id);
      if (!p) return;
      const localTl = ridePlayheadSec - p.timelineStartSec;
      if (localTl < minSpan || localTl >= p.timelineDurationSec - 0.05) {
        notify('Move the cursor inside the selected video clip to clip its end.');
        return;
      }
      const nextTrimEnd = p.clip.trimStartSec + localTl * p.clip.speedMultiplier;
      handleTrimClip(p.clip.id, p.clip.trimStartSec, Number(nextTrimEnd.toFixed(3)));
      notify(`Clipped video "${p.clip.name}" end to cursor.`);
      return;
    }
    if (target.kind === 'tracker') {
      const tr = project.riderTrackers.find((t) => t.id === target.id);
      if (!tr || ridePlayheadSec <= tr.startTimeSec + minSpan) {
        notify('Place cursor after the tracker start to clip its end.');
        return;
      }
      handleTrimTracker(tr.id, tr.startTimeSec, Number(Math.min(totalDurationSec, ridePlayheadSec).toFixed(3)));
      notify(`Clipped tracker "${tr.riderName}" end to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'text') {
      const txt = project.textOverlays.find((t) => t.id === target.id);
      if (!txt || ridePlayheadSec <= txt.startTimeSec + minSpan) {
        notify('Place cursor after the text start to clip its end.');
        return;
      }
      handleTrimText(txt.id, txt.startTimeSec, Number(Math.min(totalDurationSec, ridePlayheadSec).toFixed(3)));
      notify(`Clipped text end to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'graphic') {
      const gfx = (project.graphicOverlays ?? []).find((g) => g.id === target.id);
      if (!gfx || ridePlayheadSec <= gfx.startTimeSec + minSpan) {
        notify('Place cursor after the graphic start to clip its end.');
        return;
      }
      handleTrimGraphic(gfx.id, gfx.startTimeSec, Number(Math.min(totalDurationSec, ridePlayheadSec).toFixed(3)));
      notify(`Clipped graphic "${gfx.name}" end to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'overlayVideo') {
      const ov = (project.overlayVideoClips ?? []).find((o) => o.id === target.id);
      if (!ov || ridePlayheadSec <= ov.startTimeSec + minSpan) {
        notify('Place cursor after the overlay video start to clip its end.');
        return;
      }
      handleTrimOverlayVideo(ov.id, ov.startTimeSec, Number(Math.min(totalDurationSec, ridePlayheadSec).toFixed(3)));
      notify(`Clipped overlay video "${ov.name}" end to ${ridePlayheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'extraAudio') {
      const ea = (project.extraAudioClips ?? []).find((a) => a.id === target.id);
      if (!ea || playheadSec <= ea.startTimeSec + minSpan) {
        notify('Place cursor after the audio clip start to clip its end.');
        return;
      }
      handleTrimExtraAudio(ea.id, ea.startTimeSec, Number(Math.min(fullTimelineSec, playheadSec).toFixed(3)));
      notify(`Clipped audio "${ea.name}" end to ${playheadSec.toFixed(2)}s.`);
      return;
    }
    if (target.kind === 'music') {
      const mStart = Math.max(0, project.audio.musicStartSec ?? 0);
      if (playheadSec <= mStart + minSpan) {
        notify('Place cursor after the music start to clip its end.');
        return;
      }
      handleTrimMusic(mStart, Math.min(fullTimelineSec, playheadSec));
      notify(`Clipped Music (A2) end to ${playheadSec.toFixed(2)}s.`);
    }
  };

  const handleSplitAtPlayhead = () => {
    const target = resolveTargetAtPlayhead();
    if (!target) {
      notify('Place the cursor over an item to split it.');
      return;
    }
    if (target.kind === 'clip') {
      handleSplitClipAt(target.id, ridePlayheadSec);
    } else if (
      target.kind === 'tracker' ||
      target.kind === 'text' ||
      target.kind === 'graphic' ||
      target.kind === 'overlayVideo'
    ) {
      handleSplitItemAt(target.kind, target.id, ridePlayheadSec);
    } else if (target.kind === 'extraAudio') {
      handleSplitItemAt('extraAudio', target.id, playheadSec);
    } else if (target.kind === 'music') {
      handleSplitItemAt('music', 'music', playheadSec);
    }
  };

  const handleAutoTrackRider = async (trackerId: string, trackerOverride?: RiderTracker) => {
    const tracker =
      trackerOverride ?? project.riderTrackers.find((t) => t.id === trackerId) ?? null;
    if (!tracker) return;

    autoTrackAbortRef.current?.abort();
    const controller = new AbortController();
    autoTrackAbortRef.current = controller;

    setIsPlaying(false);
    setAutoTrackBusyId(tracker.id);
    setAutoTrackProgress({ pct: 4, label: 'Locking onto rider...' });

    try {
      const result = await autoTrackRiderFromSingleKeyframe({
        tracker,
        clips: project.clips,
        videoElements: videoElementsRef.current,
        ride,
        syncOffsetMs: project.syncOffsetMs,
        signal: controller.signal,
        onProgress: (p, label) => {
          setAutoTrackProgress({ pct: Math.round(p * 100), label });
        },
      });
      if (controller.signal.aborted) return;

      setProject((prev) => ({
        ...prev,
        riderTrackers: prev.riderTrackers.map((t) =>
          t.id === tracker.id
            ? {
                ...t,
                keyframes: result.keyframes,
                anchorKeyframe: result.anchorKeyframe,
                easing: t.easing ?? 'cubic-bezier',
                autoTrack: true,
                autoTracked: true,
              }
            : t
        ),
      }));
      setVideoFrameTick((t) => t + 1);
      notify(
        result.usedOpticalVideo
          ? `Auto-tracked ${tracker.riderName} across video (${result.keyframes.length} smooth Bezier waypoints).`
          : `Auto-tracked ${tracker.riderName} with 1-keyframe Bezier motion (${result.keyframes.length} waypoints).`
      );
    } catch {
      notify('Auto-tracking interrupted — you can retry from the Inspector.');
    } finally {
      if (autoTrackAbortRef.current === controller) {
        autoTrackAbortRef.current = null;
      }
      setAutoTrackBusyId(null);
      setAutoTrackProgress(null);
    }
  };

  const pickNextFreeLane = (
    items: Array<{ lane?: number; startTimeSec: number; endTimeSec: number }>,
    startSec: number,
    endSec: number
  ): number => {
    for (let lane = 0; lane < 32; lane++) {
      const collides = items.some(
        (it) =>
          (it.lane ?? 0) === lane &&
          it.startTimeSec < endSec - 0.05 &&
          it.endTimeSec > startSec + 0.05
      );
      if (!collides) return lane;
    }
    return items.length;
  };

  const handleQuickAddText = () => {
    const start = Math.max(0, Math.min(Math.max(0, totalDurationSec - 1), ridePlayheadSec));
    const end = Math.min(totalDurationSec, start + Math.min(6, Math.max(2, totalDurationSec - start)));
    const count = project.textOverlays.length;
    const newText: TextOverlay = {
      id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      text: count === 0 ? 'CLIMB ATTACK' : `TITLE LAYER ${count + 1}`,
      subText: ride.name,
      startTimeSec: Number(start.toFixed(2)),
      endTimeSec: Number(Math.max(start + 1, end).toFixed(2)),
      x: 0.14 + (count % 3) * 0.06,
      y: 0.18 + (count % 4) * 0.12,
      fontFamily: 'Barlow Condensed',
      fontWeight: 700,
      fontSize: 40,
      color: '#FFFFFF',
      backdrop: 'frosted',
      align: 'left',
      fadeInSec: 0.3,
      fadeOutSec: 0.4,
    };
    setProject((prev) => ({
      ...prev,
      textOverlays: [...prev.textOverlays, newText],
    }));
    setSelection({ kind: 'text', id: newText.id });
    notify('Stacked new text graphic on Track V3.');
  };

  const handleAddGraphicFiles = (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|svg|gif)$/i.test(f.name));
    if (list.length === 0) {
      notify('Select PNG, JPG, WEBP, SVG, or GIF image files to stack on Graphics (V3).');
      return;
    }
    const start = Math.max(0, Math.min(Math.max(0, totalDurationSec - 1), ridePlayheadSec));
    const end = Math.min(totalDurationSec, start + Math.min(8, Math.max(3, totalDurationSec - start)));
    const existing = [...(project.graphicOverlays ?? [])];
    const created: GraphicOverlayItem[] = [];

    list.forEach((file, idx) => {
      const url = URL.createObjectURL(file);
      const lane = pickNextFreeLane([...existing, ...created], start, end);
      const slot = (existing.length + idx) % 4;
      const posPresets = [
        { x: 0.84, y: 0.18 },
        { x: 0.16, y: 0.18 },
        { x: 0.84, y: 0.78 },
        { x: 0.5, y: 0.5 },
      ];
      const pos = posPresets[slot];
      created.push({
        id: `gfx-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: file.name,
        imageUrl: url,
        lane,
        startTimeSec: Number(start.toFixed(2)),
        endTimeSec: Number(Math.max(start + 1, end).toFixed(2)),
        x: pos.x,
        y: pos.y,
        widthPct: 20,
        opacity: 1,
        borderRadius: 6,
      });
    });

    setProject((prev) => ({
      ...prev,
      graphicOverlays: [...(prev.graphicOverlays ?? []), ...created],
    }));
    setSelection({ kind: 'graphic', id: created[created.length - 1].id });
    notify(
      created.length === 1
        ? `Stacked graphic "${created[0].name}" on Track V3.`
        : `Stacked ${created.length} graphics on top of each other on Track V3.`
    );
  };

  const handleQuickAddTracker = () => {
    const start = Math.max(0, Math.min(Math.max(0, totalDurationSec - 1), ridePlayheadSec));
    const end = Math.min(totalDurationSec, start + Math.min(8, Math.max(3, totalDurationSec - start)));
    const palette = ['#F59E0B', '#38BDF8', '#22C55E', '#F43F5E', '#A855F7', '#EAB308'];
    const idx = project.riderTrackers.length;
    const x = Math.min(0.82, 0.34 + (idx % 4) * 0.14);
    const y = Math.min(0.75, 0.44 + (Math.floor(idx / 4) % 3) * 0.12);
    const anchor = { timeSec: Number(start.toFixed(2)), x, y };
    const newTracker: RiderTracker = {
      id: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      riderName: `RIDER ${idx + 1}`,
      subLabel: idx === 0 ? 'LEADER' : 'PELOTON',
      showLiveMetrics: true,
      startTimeSec: Number(start.toFixed(2)),
      endTimeSec: Number(Math.max(start + 1, end).toFixed(2)),
      color: palette[idx % palette.length],
      pointerLength: 48,
      dotStyle: 'ring',
      pillOpacity: 0.9,
      smoothing: 0.75,
      easing: 'cubic-bezier',
      autoTrack: true,
      anchorKeyframe: anchor,
      keyframes: [anchor],
    };
    setProject((prev) => ({
      ...prev,
      riderTrackers: [...prev.riderTrackers, newTracker],
    }));
    setSelection({ kind: 'tracker', id: newTracker.id });
    notify(`Added 1-keyframe auto-tracking ${newTracker.riderName} on Track V2.`);
  };

  const handleAddOverlayVideoFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    const start = Math.max(0, Math.min(Math.max(0, totalDurationSec - 1), ridePlayheadSec));
    const existing = [...(project.overlayVideoClips ?? [])];
    const created: OverlayVideoClip[] = [];
    const cornerPresets = [
      { x: 0.82, y: 0.22 },
      { x: 0.18, y: 0.22 },
      { x: 0.82, y: 0.76 },
      { x: 0.18, y: 0.76 },
    ];

    list.forEach((file, idx) => {
      const id = `ov-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const url = URL.createObjectURL(file);
      const lower = file.name.toLowerCase();
      const needsTranscode =
        lower.endsWith('.mkv') ||
        lower.endsWith('.avi') ||
        lower.endsWith('.mts') ||
        lower.endsWith('.m2ts') ||
        lower.endsWith('.lrv');
      const defaultDur = Math.min(10, Math.max(2, totalDurationSec - start));
      const end = Math.min(totalDurationSec, start + defaultDur);
      const lane = pickNextFreeLane([...existing, ...created], start, end);
      const pos = cornerPresets[(existing.length + idx) % cornerPresets.length];

      created.push({
        id,
        name: file.name,
        videoUrl: url,
        lane,
        startTimeSec: Number(start.toFixed(2)),
        endTimeSec: Number(Math.max(start + 1, end).toFixed(2)),
        trimStartSec: 0,
        sourceDurationSec: 10,
        x: pos.x,
        y: pos.y,
        widthPct: 28,
        opacity: 1,
        borderRadius: 10,
        mirrorHorizontal: false,
        volume: 0.8,
        muted: true,
      });

      // Immediately auto-fix overlay video clip to universal H.264 MP4 on link
      void transcodeFileToPlayableUrl(file, id, { isOverlay: true });
    });

    setProject((prev) => ({
      ...prev,
      overlayVideoClips: [...(prev.overlayVideoClips ?? []), ...created],
    }));
    setSelection({ kind: 'overlayVideo', id: created[created.length - 1].id });
    notify(
      created.length === 1
        ? `Stacked overlay video "${created[0].name}" on Track V+.`
        : `Stacked ${created.length} overlay videos on top of each other on Track V+.`
    );
  };

  const handleAddExtraAudioFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    const start = Math.max(0, Math.min(Math.max(0, fullTimelineSec - 1), playheadSec));
    const existing = [...(project.extraAudioClips ?? [])];
    const created: ExtraAudioClip[] = [];

    list.forEach((file, idx) => {
      const id = `ea-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const url = URL.createObjectURL(file);
      const defaultDur = Math.min(12, Math.max(2, fullTimelineSec - start));
      const end = Math.min(fullTimelineSec, start + defaultDur);
      const lane = pickNextFreeLane([...existing, ...created], start, end);

      const audioEl = new Audio(url);
      audioEl.crossOrigin = 'anonymous';
      audioEl.preload = 'auto';
      extraAudioElsRef.current.set(id, audioEl);

      audioEl.addEventListener(
        'loadedmetadata',
        () => {
          const dur =
            Number.isFinite(audioEl.duration) && audioEl.duration > 0.4 ? audioEl.duration : 12;
          setProject((prev) => ({
            ...prev,
            extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
              ea.id === id
                ? {
                    ...ea,
                    sourceDurationSec: dur,
                    endTimeSec: Number(
                      Math.min(fullTimelineSec, ea.startTimeSec + dur).toFixed(2)
                    ),
                  }
                : ea
            ),
          }));
        },
        { once: true }
      );

      created.push({
        id,
        name: file.name,
        audioUrl: url,
        lane,
        startTimeSec: Number(start.toFixed(2)),
        endTimeSec: Number(Math.max(start + 1, end).toFixed(2)),
        sourceDurationSec: defaultDur,
        volume: 0.85,
        muted: false,
      });
    });

    setProject((prev) => ({
      ...prev,
      extraAudioClips: [...(prev.extraAudioClips ?? []), ...created],
    }));
    setSelection({ kind: 'extraAudio', id: created[created.length - 1].id });
    notify(
      created.length === 1
        ? `Stacked audio layer "${created[0].name}" on Audio track.`
        : `Stacked ${created.length} audio layers on top of each other.`
    );
  };

  const handleAddGroupFitFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    for (const file of list) {
      await handleImportGroupRiderTelemetry(file);
    }
  };

  const handleApplyTransition = (
    clipId: string,
    transition: TransitionType,
    defaultDurationSec?: number
  ) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => {
        if (c.id !== clipId) return c;
        const nextDur =
          transition === 'cut'
            ? 0
            : defaultDurationSec ??
              (c.transitionDurationSec > 0.15 ? c.transitionDurationSec : 0.6);
        return {
          ...c,
          transitionOut: transition,
          transitionDurationSec: nextDur,
          transitionEasing: c.transitionEasing ?? 'smooth',
          transitionIntensity: c.transitionIntensity ?? 1.0,
          transitionAlignment: c.transitionAlignment ?? 'center',
        };
      }),
    }));
    setSelection({ kind: 'transition', id: clipId });
    notify(
      transition === 'cut'
        ? 'Cleared transition (Hard Cut).'
        : `Applied ${transition.replace(/-/g, ' ')} transition — modify in Effect Controls.`
    );
  };

  const handleResizeTransition = (clipId: string, durationSec: number) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, transitionDurationSec: durationSec } : c
      ),
    }));
  };

  const handleApplyTransitionToAll = (
    transition: TransitionType,
    durationSec?: number,
    easing?: TransitionEasing,
    intensity?: number,
    alignment?: TransitionAlignment
  ) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c, idx) => {
        if (idx >= prev.clips.length - 1) return c;
        return {
          ...c,
          transitionOut: transition,
          transitionDurationSec:
            transition === 'cut'
              ? 0
              : durationSec ?? (c.transitionDurationSec > 0.15 ? c.transitionDurationSec : 0.6),
          transitionEasing: easing ?? c.transitionEasing ?? 'smooth',
          transitionIntensity: intensity ?? c.transitionIntensity ?? 1.0,
          transitionAlignment: alignment ?? c.transitionAlignment ?? 'center',
        };
      }),
    }));
    notify(`Applied ${transition.replace(/-/g, ' ')} to all cuts on Track V1.`);
  };

  const handlePreviewTransitionCut = (clipId: string) => {
    const { placements: pls } = computeTimelinePlacements(project.clips);
    const p = pls.find((pl) => pl.clip.id === clipId);
    if (!p) return;
    const preRoll = Math.max(0.75, p.clip.transitionDurationSec * 0.85);
    setPlayheadSec(Math.max(introDurationSec, introDurationSec + p.timelineEndSec - preRoll));
    setSelection({ kind: 'transition', id: clipId });
    setIsPlaying(true);
  };

  const handleCreateTextAt = (x: number, y: number) => {
    const newText: TextOverlay = {
      id: `txt-${Date.now()}`,
      text: 'CLIMB ATTACK',
      subText: 'Road Cycling Edit',
      startTimeSec: Math.max(0, ridePlayheadSec),
      endTimeSec: Math.min(totalDurationSec, ridePlayheadSec + 6),
      x,
      y,
      fontFamily: 'Barlow Condensed',
      fontWeight: 700,
      fontSize: 40,
      color: '#FFFFFF',
      backdrop: 'frosted',
      align: 'left',
      fadeInSec: 0.3,
      fadeOutSec: 0.4,
    };
    setProject((prev) => ({
      ...prev,
      textOverlays: [...prev.textOverlays, newText],
    }));
    setSelection({ kind: 'text', id: newText.id });
    setActiveTool('select');
    notify('Added timed text overlay on track V3.');
  };

  const handleCreateTrackerAt = (x: number, y: number) => {
    const activePlacement = placements.find(
      (pl) => ridePlayheadSec >= pl.timelineStartSec && ridePlayheadSec <= pl.timelineEndSec
    );
    const startSec = activePlacement
      ? Math.max(activePlacement.timelineStartSec, Math.max(0, ridePlayheadSec - 1))
      : Math.max(0, ridePlayheadSec);
    const endSec = activePlacement
      ? Math.min(activePlacement.timelineEndSec, Math.max(startSec + 2, ridePlayheadSec + 8))
      : Math.min(totalDurationSec, ridePlayheadSec + 8);
    const anchor = { timeSec: Number(Math.max(0, ridePlayheadSec).toFixed(2)), x, y };
    const newTracker: RiderTracker = {
      id: `trk-${Date.now()}`,
      riderName: 'RIDER ' + (project.riderTrackers.length + 1),
      subLabel: 'PELOTON',
      showLiveMetrics: true,
      startTimeSec: Number(startSec.toFixed(2)),
      endTimeSec: Number(Math.max(startSec + 1, endSec).toFixed(2)),
      color: '#F59E0B',
      pointerLength: 48,
      dotStyle: 'ring',
      pillOpacity: 0.9,
      smoothing: 0.75,
      easing: 'cubic-bezier',
      autoTrack: true,
      anchorKeyframe: anchor,
      keyframes: [anchor],
    };
    setProject((prev) => ({
      ...prev,
      riderTrackers: [...prev.riderTrackers, newTracker],
    }));
    setSelection({ kind: 'tracker', id: newTracker.id });
    setActiveTool('select');
    notify('Pinned 1-keyframe rider tracker — auto-tracking rider across clip...');
    void handleAutoTrackRider(newTracker.id, newTracker);
  };

  const handleDragTracker = (id: string, x: number, y: number) => {
    setProject((prev) => ({
      ...prev,
      riderTrackers: prev.riderTrackers.map((tr) => {
        if (tr.id !== id) return tr;
        if (tr.keyframes.length <= 1 && tr.autoTrack) {
          const single = { timeSec: Number(ridePlayheadSec.toFixed(2)), x, y };
          return { ...tr, anchorKeyframe: single, keyframes: [single] };
        }
        const nearIdx = tr.keyframes.findIndex(
          (k) => Math.abs(k.timeSec - ridePlayheadSec) < 0.35
        );
        const nextKfs = [...tr.keyframes];
        if (nearIdx >= 0) {
          nextKfs[nearIdx] = { timeSec: nextKfs[nearIdx].timeSec, x, y };
        } else {
          nextKfs.push({ timeSec: Number(ridePlayheadSec.toFixed(2)), x, y });
          nextKfs.sort((a, b) => a.timeSec - b.timeSec);
        }
        return { ...tr, keyframes: nextKfs };
      }),
    }));
  };

  const handleAddOrUpdateTrackerKeyframe = (id: string) => {
    setProject((prev) => ({
      ...prev,
      riderTrackers: prev.riderTrackers.map((tr) => {
        if (tr.id !== id) return tr;
        const last = tr.keyframes[tr.keyframes.length - 1] ?? { x: 0.5, y: 0.4 };
        const exists = tr.keyframes.some((k) => Math.abs(k.timeSec - ridePlayheadSec) < 0.2);
        if (exists) return tr;
        const next = [
          ...tr.keyframes,
          { timeSec: Number(ridePlayheadSec.toFixed(2)), x: last.x, y: last.y },
        ].sort((a, b) => a.timeSec - b.timeSec);
        return { ...tr, keyframes: next };
      }),
    }));
    notify(`Added rider motion keyframe at ${ridePlayheadSec.toFixed(1)}s.`);
  };

  // =================== PELOTON INTRO, GROUP LEADERBOARD, SPONSOR POPUPS & BEAT-SYNC ===================
  const handleUpdateIntroSlate = (patch: Partial<IntroSlateConfig>) => {
    setProject((prev) => ({
      ...prev,
      introSlate: {
        ...(prev.introSlate ?? createInitialDemoProject().introSlate!),
        ...patch,
      },
    }));
  };

  const handleJumpToIntroSlate = (
    mode: 'edit' | 'play' | 'act1' | 'act2' | 'act3' = 'play'
  ) => {
    const dur = Math.max(2, project.introSlate?.durationSec || 7);
    if (!project.introSlate?.enabled) {
      handleUpdateIntroSlate({ enabled: true });
    }
    setSelection({ kind: 'intro' });
    if (introAudioHandleRef.current) {
      introAudioHandleRef.current.stop();
      introAudioHandleRef.current = null;
    }

    if (mode === 'play') {
      const ctx = ensureAudioGraph();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      setPlayheadSec(0);
      setIsPlaying(true);
      notify('Playing Intro Card with 72T Freewheel & Drop Beat!');
      return;
    }

    setIsPlaying(false);
    const targetFrac = mode === 'act1' ? 0.16 : mode === 'act3' ? 0.78 : 0.46;
    setPlayheadSec(Number((dur * targetFrac).toFixed(2)));
    notify(
      mode === 'act1'
        ? 'Previewing Intro Act 1 · Freewheel Spin-Up'
        : mode === 'act3'
        ? 'Previewing Intro Act 3 · Peloton Roster'
        : 'Editing Intro Card (live preview on stage).'
    );
  };

  const handleAddGroupRider = () => {
    const palette = ['#E5731B', '#38BDF8', '#22C55E', '#A855F7', '#F43F5E', '#FACC15'];
    const count = (project.groupRiders ?? []).length + 1;
    const entry: GroupRiderEntry = {
      id: `gr-${Date.now().toString(36)}`,
      name: `Velong Rider ${count}`,
      tag: `VL${count}`,
      color: palette[(count - 1) % palette.length],
      powerOffsetPct: Number((-2 + ((count * 3) % 8)).toFixed(1)),
      speedOffsetKph: Number((-0.4 * count).toFixed(1)),
      weightKg: 70,
    };
    setProject((prev) => ({
      ...prev,
      hud: { ...prev.hud, showLeaderboard: true },
      groupRiders: [...(prev.groupRiders ?? []), entry],
    }));
    notify(`Added ${entry.name} to Live Peloton Leaderboard.`);
  };

  const handleUpdateGroupRider = (id: string, patch: Partial<GroupRiderEntry>) => {
    setProject((prev) => ({
      ...prev,
      groupRiders: (prev.groupRiders ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleDeleteGroupRider = (id: string) => {
    setProject((prev) => ({
      ...prev,
      groupRiders: (prev.groupRiders ?? []).filter((r) => r.id !== id),
    }));
  };

  const handleImportGroupRiderTelemetry = async (file: File) => {
    try {
      const parsed = await parseTelemetryFile(file);
      const baseAvgW = Math.max(120, ride.summary.avgPowerW || 240);
      const teammateAvgW = Math.max(100, parsed.summary.avgPowerW || 225);
      const offsetPct = Number((((teammateAvgW - baseAvgW) / baseAvgW) * 100).toFixed(1));
      const extractedName = extractRiderNameFromFitFilename(file.name);
      const existingRoster = (project.introSlate?.roster ?? []).filter(
        (n) => n.trim() && n.trim().toUpperCase() !== 'VELONG PELOTON'
      );
      const rosterMatchIdx = findBestRosterMatchIndex(file.name, existingRoster);
      const resolvedName =
        (rosterMatchIdx >= 0 ? existingRoster[rosterMatchIdx] : extractedName) || 'Teammate';
      const tag =
        resolvedName
          .split(/\s+/)
          .map((w) => w[0]?.toUpperCase())
          .join('')
          .slice(0, 3) || 'GPX';
      const palette = ['#38BDF8', '#22C55E', '#E5731B', '#F43F5E', '#A855F7', '#FACC15', '#14B8A6'];
      const idx = (project.groupRiders ?? []).length;
      const entry: GroupRiderEntry = {
        id: `gr-fit-${Date.now().toString(36)}`,
        name: resolvedName,
        tag,
        color: palette[idx % palette.length],
        powerOffsetPct: offsetPct,
        speedOffsetKph: Number(
          ((parsed.summary.avgSpeedKph || 32) - (ride.summary.avgSpeedKph || 32)).toFixed(1)
        ),
        weightKg: 70,
        telemetry: parsed,
      };
      setProject((prev) => {
        const curRiders = prev.groupRiders ?? [];
        const matchKey = normalizeRiderMatchKey(resolvedName);
        const existingGroupIdx = curRiders.findIndex(
          (r) => !r.isPrimary && normalizeRiderMatchKey(r.name) === matchKey
        );
        const nextGroupRiders =
          existingGroupIdx >= 0
            ? curRiders.map((r, i) => (i === existingGroupIdx ? { ...entry, id: r.id, color: r.color } : r))
            : [...curRiders, entry];

        const curRoster = (prev.introSlate?.roster ?? []).filter(
          (n) => n.trim() && n.trim().toUpperCase() !== 'VELONG PELOTON'
        );
        const alreadyOnRoster = curRoster.some((n) => normalizeRiderMatchKey(n) === matchKey);
        const nextRoster =
          alreadyOnRoster || curRoster.length >= 12 ? curRoster : [...curRoster, resolvedName];

        return {
          ...prev,
          hud: { ...prev.hud, showLeaderboard: true },
          groupRiders: nextGroupRiders,
          introSlate: prev.introSlate
            ? {
                ...prev.introSlate,
                roster: nextRoster.length > 0 ? nextRoster : prev.introSlate.roster,
              }
            : prev.introSlate,
        };
      });
      notify(
        `Linked ${parsed.sourceFormat} "${file.name}" → ${resolvedName} (${Math.round(teammateAvgW)}W avg) on Peloton Leaderboard.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not parse teammate telemetry file.');
    }
  };

  const handleAddSponsorPopup = () => {
    const t = Number(Math.max(0, Math.min(totalDurationSec - 1, ridePlayheadSec)).toFixed(1));
    const popup: SponsorPopup = {
      id: `sp-${Date.now().toString(36)}`,
      timeSec: t,
      durationSec: 4,
      sponsorName: 'FT CYCLE CARE',
      headline: 'POWERED BY FT CYCLE CARE',
      subline: 'RIDE TO CARE · Official Bike Care & Drivetrain Partner',
      accentColor: '#288FD4',
      showFtLogo: true,
    };
    setProject((prev) => ({
      ...prev,
      hud: { ...prev.hud, showSponsorPopups: true },
      sponsorPopups: [...(prev.sponsorPopups ?? []), popup].sort(
        (a, b) => a.timeSec - b.timeSec
      ),
    }));
    notify(`Added FT Cycle Care sponsor popup @ ${t.toFixed(1)}s.`);
  };

  const handleUpdateSponsorPopup = (id: string, patch: Partial<SponsorPopup>) => {
    setProject((prev) => ({
      ...prev,
      sponsorPopups: (prev.sponsorPopups ?? []).map((p) =>
        p.id === id ? { ...p, ...patch } : p
      ),
    }));
  };

  const handleDeleteSponsorPopup = (id: string) => {
    setProject((prev) => ({
      ...prev,
      sponsorPopups: (prev.sponsorPopups ?? []).filter((p) => p.id !== id),
    }));
  };

  const handleAutoScheduleSponsorPopups = () => {
    const peaks = [...ride.highlights]
      .sort((a, b) => a.rideTimeSec - b.rideTimeSec)
      .slice(0, 2);
    const t1 = peaks[0]
      ? Math.max(2, mapRideTimeToTimeline(peaks[0].rideTimeSec, project.clips, project.syncOffsetMs) - 1)
      : Math.max(2, totalDurationSec * 0.25);
    const t2 = peaks[1]
      ? Math.max(t1 + 6, mapRideTimeToTimeline(peaks[1].rideTimeSec, project.clips, project.syncOffsetMs) - 1)
      : Math.max(t1 + 6, totalDurationSec * 0.68);
    const popups: SponsorPopup[] = [
      {
        id: `sp-auto-1-${Date.now().toString(36)}`,
        timeSec: Number(Math.min(totalDurationSec - 4, t1).toFixed(1)),
        durationSec: 4,
        sponsorName: 'FT CYCLE CARE',
        headline: 'POWERED BY FT CYCLE CARE',
        subline: 'RIDE TO CARE · Official Velong Community Maintenance Partner',
        accentColor: '#288FD4',
        showFtLogo: true,
      },
      {
        id: `sp-auto-2-${Date.now().toString(36)}`,
        timeSec: Number(Math.min(totalDurationSec - 4, t2).toFixed(1)),
        durationSec: 4,
        sponsorName: 'FT CYCLE CARE',
        headline: 'SMOOTH DRIVETRAIN · MAX WATTS',
        subline: 'FT Cycle Care · Book Your Pre-Ride Service Today',
        accentColor: '#DE8B26',
        showFtLogo: true,
      },
    ];
    setProject((prev) => ({
      ...prev,
      hud: { ...prev.hud, showSponsorPopups: true },
      sponsorPopups: popups,
    }));
    notify('Auto-scheduled 2 FT Cycle Care lower-third popups at peak ride moments.');
  };

  const handleDetectBeats = async (bpmOverride?: number) => {
    setDetectingBeats(true);
    try {
      if (project.audio.musicUrl && !bpmOverride) {
        const res = await detectAudioBeatsFromUrl(
          project.audio.musicUrl,
          Math.max(totalDurationSec, 30)
        );
        setProject((prev) => ({ ...prev, beatSync: res }));
        notify(
          `Analyzed Track A2: ${res.bpm} BPM · ${res.beatTimesSec.length} beats · ${res.dropTimesSec.length} drops.`
        );
      } else {
        const bpm = Math.max(60, Math.min(200, bpmOverride ?? project.beatSync?.bpm ?? 124));
        const res = generateBpmBeats(Math.max(totalDurationSec, 30), bpm);
        setProject((prev) => ({ ...prev, beatSync: res }));
        notify(`Built ${res.bpm} BPM beat grid (${res.dropTimesSec.length} drop markers on Track A2).`);
      }
    } finally {
      setDetectingBeats(false);
    }
  };

  const handleApplyBeatSync = (mode: 'snap-cuts' | 'speed-ramps') => {
    const grid =
      project.beatSync && project.beatSync.beatTimesSec.length > 0
        ? project.beatSync
        : generateBpmBeats(Math.max(totalDurationSec, 30), 124);

    const { nextClips } = buildBeatSyncedClips(
      project.clips,
      grid.beatTimesSec,
      grid.dropTimesSec,
      mode
    );

    // Clone mounted <video> elements for any newly sliced file clips
    nextClips.forEach((nc) => {
      if (nc.sourceType === 'file' && nc.videoUrl && !videoElementsRef.current.has(nc.id)) {
        attachVideoElement(nc.id, nc.videoUrl);
        const orig = project.clips.find((c) => c.videoUrl === nc.videoUrl);
        if (orig) {
          const origFile = rawFileMapRef.current.get(orig.id);
          if (origFile) rawFileMapRef.current.set(nc.id, origFile);
        }
      }
    });

    setProject((prev) => ({
      ...prev,
      clips: nextClips,
      beatSync: grid,
    }));
    setSelection(null);
    notify(
      mode === 'speed-ramps'
        ? `Applied Beat-Drop Speed Ramps (${nextClips.length} clips synced to ${grid.bpm} BPM)! Ctrl+Z to undo.`
        : `Snapped Track V1 cuts to musical beats (${nextClips.length} clips @ ${grid.bpm} BPM)! Ctrl+Z to undo.`
    );
  };

  // =================== MOST VALUABLE RIDER CARD, OUTRO CARD & MEDIA BIN ===================
  const handleUpdateMvrCard = (patch: Partial<MostValuableRiderConfig>) => {
    setProject((prev) => ({
      ...prev,
      mvrCard: {
        ...(prev.mvrCard ?? createInitialDemoProject().mvrCard!),
        ...patch,
      },
    }));
  };

  const handleJumpToMvrCard = () => {
    const dur = Math.max(2, project.mvrCard?.durationSec || 4);
    if (!project.mvrCard?.enabled) {
      handleUpdateMvrCard({ enabled: true });
    }
    setIsPlaying(false);
    setSelection({ kind: 'mvr' });
    setPlayheadSec(mvrStartSec + dur * 0.55);
    notify('Editing Most Valuable Rider card (live preview on stage).');
  };

  const handleUpdateOutroCard = (patch: Partial<OutroCardConfig>) => {
    setProject((prev) => {
      const nextOutro: OutroCardConfig = {
        ...(prev.outroCard ?? createInitialDemoProject().outroCard!),
        ...patch,
      };
      return {
        ...prev,
        outroCard: nextOutro,
        hud:
          patch.enabled !== undefined
            ? { ...prev.hud, showOutroCard: patch.enabled }
            : prev.hud,
      };
    });
  };

  const handleJumpToOutroCard = () => {
    const dur = Math.max(2, project.outroCard?.durationSec || 4);
    if (!outroEnabled) {
      handleUpdateOutroCard({ enabled: true });
    }
    setIsPlaying(false);
    setSelection({ kind: 'outro' });
    setPlayheadSec(outroStartSec + dur * 0.55);
    notify('Editing Ride Summary Outro card (live preview on stage).');
  };

  const handleTranscodeBinItem = async (binId: string, fileOverride?: File) => {
    const file = fileOverride ?? binFileMapRef.current.get(binId);
    if (!file) {
      notify('Original local file unavailable for re-encoding.');
      return;
    }
    setMediaBin((prev) =>
      prev.map((b) => (b.id === binId ? { ...b, transcoding: true } : b))
    );
    notify(`Converting "${file.name}" to smooth H.264 MP4 for Source Monitor...`);
    try {
      const data = await uploadAndTranscodeVideo(file);
      setMediaBin((prev) =>
        prev.map((b) => {
          if (b.id !== binId) return b;
          const safeDur =
            data.durationSec && data.durationSec > 0.5
              ? Number(data.durationSec.toFixed(2))
              : b.durationSec;
          const rankSrc = (s?: VideoClip['creationSource']) =>
            s === 'gpmf-gpsu' ? 4 : s === 'quicktime-iso' ? 3 : s === 'mvhd' ? 2 : s === 'file-mtime' ? 1 : 0;
          const shouldUpgradeClock =
            typeof data.creationEpochMs === 'number' &&
            (b.creationEpochMs === undefined ||
              rankSrc(data.creationSource) > rankSrc(b.creationSource));
          return {
            ...b,
            videoUrl: data.url,
            durationSec: safeDur,
            inSec: Math.min(b.inSec, Math.max(0, safeDur - 0.5)),
            outSec:
              b.outSec <= 0.5 || b.outSec > safeDur || b.durationSec === 15
                ? safeDur
                : b.outSec,
            gpsLat: b.gpsLat === undefined && typeof data.gpsLat === 'number' ? data.gpsLat : b.gpsLat,
            gpsLon: b.gpsLon === undefined && typeof data.gpsLon === 'number' ? data.gpsLon : b.gpsLon,
            creationEpochMs: shouldUpgradeClock ? data.creationEpochMs : b.creationEpochMs,
            creationSource: shouldUpgradeClock ? data.creationSource : b.creationSource,
            transcoding: false,
          };
        })
      );
      notify(`"${file.name}" is ready to scrub in Source Monitor.`);
    } catch (err) {
      setMediaBin((prev) =>
        prev.map((b) => (b.id === binId ? { ...b, transcoding: false } : b))
      );
      notify(err instanceof Error ? `Format fix failed: ${err.message}` : 'Format conversion failed.');
    }
  };

  const handleImportFilesToBin = (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    let firstNewId: string | null = null;
    fileArr.forEach((file) => {
      const binId = `bin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      if (!firstNewId) firstNewId = binId;
      binFileMapRef.current.set(binId, file);

      const url = URL.createObjectURL(file);

      const placeholderItem: MediaBinItem = {
        id: binId,
        name: file.name,
        sourceType: 'file',
        videoUrl: url,
        durationSec: 15,
        inSec: 0,
        outSec: 15,
        transcoding: true,
        fileSizeBytes: file.size,
      };
      setMediaBin((prev) => [placeholderItem, ...prev]);

      // Extract GoPro GPMF + QuickTime ISO date + GPS metadata immediately for FIT & Map sync
      void readVideoSyncMetadata(file, 15).then((syncMeta) => {
        setMediaBin((prev) =>
          prev.map((b) =>
            b.id === binId
              ? {
                  ...b,
                  creationEpochMs: syncMeta.creationEpochMs,
                  creationSource: syncMeta.creationSource,
                  gpsLat: syncMeta.gpsLat,
                  gpsLon: syncMeta.gpsLon,
                  gpsTrack: syncMeta.gpsTrack ?? b.gpsTrack,
                }
              : b
          )
        );
      });

      // Immediately auto-fix format to universal H.264 MP4 on link
      void handleTranscodeBinItem(binId, file);
    });

    if (firstNewId) {
      setActiveSourceBinId(firstNewId);
      setShowSourceMonitor(true);
      notify(`Loaded ${fileArr.length} clip${fileArr.length > 1 ? 's' : ''} into Source Monitor — auto-fixing format to H.264 MP4…`);
    }
  };

  const handleUpdateBinItem = (id: string, patch: Partial<MediaBinItem>) => {
    setMediaBin((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const handlePreviewBinItem = (id: string) => {
    setActiveSourceBinId(id);
    setShowSourceMonitor(true);
  };

  const handleRemoveBinItem = (id: string) => {
    binFileMapRef.current.delete(id);
    setMediaBin((prev) => {
      const next = prev.filter((b) => b.id !== id);
      if (activeSourceBinId === id) {
        setActiveSourceBinId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleAddBinItemToTimeline = (
    item: MediaBinItem,
    mode: 'append' | 'insert-at-playhead'
  ) => {
    const clipId = `clip-src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const trimStart = Math.max(0, Math.min(item.durationSec - 0.2, item.inSec));
    const trimEnd = Math.max(trimStart + 0.2, Math.min(item.durationSec, item.outSec));

    if (item.sourceType === 'file' && item.videoUrl) {
      const rawFile = binFileMapRef.current.get(item.id);
      if (rawFile) {
        rawFileMapRef.current.set(clipId, rawFile);
      }
      const alreadyFixed = item.videoUrl.includes('/api/preview-media/');
      if (alreadyFixed) {
        transcodedClipSetRef.current.add(clipId);
        attachVideoElement(clipId, item.videoUrl);
      } else if (rawFile) {
        void transcodeFileToPlayableUrl(rawFile, clipId);
      } else {
        attachVideoElement(clipId, item.videoUrl);
      }
    }

    const matched = matchClipToRide(
      {
        creationEpochMs: item.creationEpochMs,
        creationSource: item.creationSource,
        gpsLat: item.gpsLat,
        gpsLon: item.gpsLon,
        gpsTrack: item.gpsTrack,
        trimStartSec: trimStart,
        sourceDurationSec: item.durationSec,
      },
      ride
    );

    const newClip: VideoClip = {
      id: clipId,
      name: item.name,
      sourceType: item.sourceType,
      demoScene: item.demoScene,
      demoImageUrl: item.demoImageUrl,
      videoUrl: item.videoUrl,
      creationEpochMs: item.creationEpochMs,
      creationSource: item.creationSource,
      gpsLat: item.gpsLat,
      gpsLon: item.gpsLon,
      gpsTrack: item.gpsTrack,
      rideStartSec: matched.matched ? matched.rideStartSec : undefined,
      syncSource: matched.matched ? matched.syncSource : undefined,
      syncDetail: matched.matched ? matched.detail : undefined,
      gpsErrorM: matched.gpsErrorM,
      sourceDurationSec: item.durationSec,
      trimStartSec: Number(trimStart.toFixed(2)),
      trimEndSec: Number(trimEnd.toFixed(2)),
      speedMultiplier: 1,
      colorLook: 'original',
      stabilize: false,
      transitionOut: 'crossfade',
      transitionDurationSec: 0.6,
      volume: 0.9,
    };

    const hasOnlyDemo =
      item.sourceType === 'file' && project.clips.every((c) => c.sourceType === 'demo');
    const liveRide = rideRef.current;

    setProject((prev) => {
      let nextClips: VideoClip[];
      if (hasOnlyDemo && prev.clips.every((c) => c.sourceType === 'demo')) {
        nextClips = [newClip];
      } else if (mode === 'insert-at-playhead') {
        const curPlacements = computeTimelinePlacements(prev.clips).placements;
        const headIdx = curPlacements.findIndex(
          (p) =>
            ridePlayheadSec >= p.timelineStartSec - 0.01 &&
            ridePlayheadSec <= p.timelineEndSec + 0.01
        );
        const insertIdx =
          headIdx >= 0
            ? ridePlayheadSec - curPlacements[headIdx].timelineStartSec <
              curPlacements[headIdx].timelineDurationSec * 0.4
              ? headIdx
              : headIdx + 1
            : prev.clips.length;
        nextClips = [...prev.clips];
        nextClips.splice(insertIdx, 0, newClip);
      } else {
        nextClips = [...prev.clips, newClip];
      }

      if (liveRide.sourceFormat !== 'DEMO' && nextClips.length > 1) {
        const synced = syncAllClipsToRide(nextClips, liveRide, { preserveManual: true });
        return { ...prev, clips: synced.clips, syncOffsetMs: 0 };
      }
      return { ...prev, clips: nextClips };
    });

    setSelection({ kind: 'clip', id: clipId });
    notify(
      `Added "${item.name}" (${(trimEnd - trimStart).toFixed(1)}s) to Track V1.`
    );
  };

  const handleAddLocationWaypoint = (areaName?: string, subArea?: string) => {
    const t = Number(Math.max(0, Math.min(totalDurationSec, ridePlayheadSec)).toFixed(1));
    const evalNow = evaluateTelemetryAtTimelineTime(
      t,
      project.clips,
      ride,
      null,
      project.syncOffsetMs,
      project.hud.smoothingSec,
      project.hud.privacyZoneMeters,
      project.driftPins,
      project.customLapMarkersSec
    );
    const imp = project.hud.units === 'imperial';
    const distLabel = imp
      ? `Mi ${(evalNow.sample.distanceKm * 0.621371).toFixed(1)}`
      : `Km ${evalNow.sample.distanceKm.toFixed(1)}`;
    const eleLabel = imp
      ? `${Math.round(evalNow.sample.elevationM * 3.28084)} ft`
      : `${Math.round(evalNow.sample.elevationM)} m`;

    const wp: LocationWaypoint = {
      id: `loc-${Date.now().toString(36)}`,
      timeSec: t,
      areaName: areaName || `Sector ${((project.locationWaypoints?.length ?? 0) + 1)}`,
      subArea: subArea || `${distLabel} · ${eleLabel}`,
    };
    setProject((prev) => ({
      ...prev,
      hud: { ...prev.hud, showLocationBadge: true },
      locationWaypoints: [...(prev.locationWaypoints ?? []), wp].sort(
        (a, b) => a.timeSec - b.timeSec
      ),
    }));
    notify(`Added location waypoint at ${t.toFixed(1)}s.`);
  };

  const handleUpdateLocationWaypoint = (
    id: string,
    patch: Partial<LocationWaypoint>
  ) => {
    setProject((prev) => ({
      ...prev,
      locationWaypoints: (prev.locationWaypoints ?? []).map((w) =>
        w.id === id ? { ...w, ...patch } : w
      ),
    }));
  };

  const handleDeleteLocationWaypoint = (id: string) => {
    setProject((prev) => ({
      ...prev,
      locationWaypoints: (prev.locationWaypoints ?? []).filter((w) => w.id !== id),
    }));
  };

  const handleAutoDetectLocations = async () => {
    if (detectingLocations || ride.samples.length === 0) return;
    setDetectingLocations(true);
    try {
      const fractions = [0.05, 0.32, 0.62, 0.86];
      const detected: LocationWaypoint[] = [];
      for (let i = 0; i < fractions.length; i++) {
        const tlSec = Number((totalDurationSec * fractions[i]).toFixed(1));
        const rideSec = mapTimelineToRideTime(
          tlSec,
          project.clips,
          project.syncOffsetMs,
          ride.summary.durationSec,
          project.driftPins
        );
        const idx = Math.min(
          ride.samples.length - 1,
          Math.max(
            0,
            Math.floor(
              (rideSec / Math.max(1, ride.summary.durationSec)) *
                (ride.samples.length - 1)
            )
          )
        );
        const s = ride.samples[idx];
        let areaName = `Sector ${i + 1}`;
        let subArea = `Km ${s.distanceKm.toFixed(1)} · ${Math.round(s.elevationM)} m`;
        try {
          const ctrl = new AbortController();
          const timer = window.setTimeout(() => ctrl.abort(), 3200);
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${s.lat.toFixed(
              5
            )}&lon=${s.lon.toFixed(5)}&zoom=14`,
            { signal: ctrl.signal }
          );
          window.clearTimeout(timer);
          if (res.ok) {
            const data = (await res.json()) as {
              name?: string;
              address?: Record<string, string>;
            };
            const addr = data.address ?? {};
            const place =
              data.name ||
              addr.road ||
              addr.neighbourhood ||
              addr.suburb ||
              addr.village ||
              addr.town ||
              addr.city;
            const region = addr.suburb || addr.town || addr.city || addr.county;
            if (place) {
              areaName = place;
              if (region && region !== place) {
                subArea = `${region} · Km ${s.distanceKm.toFixed(1)}`;
              }
            }
          }
        } catch {
          // Offline or rate-limited fallback uses elevation & grade context
          if (s.gradePct >= 5) areaName = `Climb Sector ${i + 1}`;
          else if (s.gradePct <= -3) areaName = `Fast Descent ${i + 1}`;
          else areaName = `Route Sector ${i + 1}`;
        }
        detected.push({
          id: `loc-auto-${i}-${Date.now().toString(36)}`,
          timeSec: tlSec,
          areaName,
          subArea,
        });
      }
      setProject((prev) => ({
        ...prev,
        hud: { ...prev.hud, showLocationBadge: true },
        locationWaypoints: detected,
      }));
      notify(`Auto-labeled ${detected.length} passing locations along your GPS route.`);
    } finally {
      setDetectingLocations(false);
    }
  };

  // =================== FRAME-ACCURATE CFR HARDWARE MP4 & BROWSER EXPORT ENGINE ===================
  const waitForVideoReady = async (vEl: HTMLVideoElement, minReadyState = 2, timeoutMs = 5000): Promise<boolean> => {
    if (!vEl || vEl.error) return false;
    if (vEl.readyState >= minReadyState && (minReadyState < 2 || vEl.videoWidth > 0)) return true;
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        vEl.removeEventListener('loadedmetadata', check);
        vEl.removeEventListener('loadeddata', check);
        vEl.removeEventListener('canplay', check);
        vEl.removeEventListener('error', onErr);
        resolve(ok);
      };
      const check = () => {
        if (vEl.readyState >= minReadyState && (minReadyState < 2 || vEl.videoWidth > 0)) {
          done(true);
        }
      };
      const onErr = () => done(false);
      const timer = window.setTimeout(() => done(vEl.readyState >= minReadyState && vEl.videoWidth > 0), timeoutMs);
      vEl.addEventListener('loadedmetadata', check);
      vEl.addEventListener('loadeddata', check);
      vEl.addEventListener('canplay', check);
      vEl.addEventListener('error', onErr, { once: true });
    });
  };

  const seekVideoToExactTime = async (vEl: HTMLVideoElement, targetSec: number): Promise<void> => {
    if (!vEl || vEl.error) return;
    if (vEl.readyState < 1) {
      const gotMeta = await waitForVideoReady(vEl, 1, 4000);
      if (!gotMeta) return;
    }
    const dur = Number.isFinite(vEl.duration) && vEl.duration > 0 ? vEl.duration : targetSec + 1;
    const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.015), targetSec));
    if (!vEl.paused) {
      try {
        vEl.pause();
      } catch {
        // ignore
      }
    }
    if (!vEl.seeking && Math.abs(vEl.currentTime - clamped) <= 0.002 && vEl.readyState >= 2) {
      return;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        vEl.removeEventListener('seeked', onSeeked);
        vEl.removeEventListener('canplay', onFrameReady);
        vEl.removeEventListener('loadeddata', onFrameReady);
        vEl.removeEventListener('error', done);
        resolve();
      };
      const onFrameReady = () => {
        if (!vEl.seeking && vEl.readyState >= 2) {
          done();
        }
      };
      const onSeeked = () => {
        if (vEl.readyState >= 2 && !vEl.seeking) {
          done();
        } else {
          vEl.addEventListener('canplay', onFrameReady);
          vEl.addEventListener('loadeddata', onFrameReady);
        }
      };
      // Generous 5s safety ceiling so long-GOP 1080p seeks NEVER time out early and paint duplicate/stale frames
      const timer = window.setTimeout(done, 5000);
      vEl.addEventListener('seeked', onSeeked, { once: true });
      vEl.addEventListener('error', done, { once: true });
      try {
        vEl.currentTime = clamped;
      } catch {
        done();
      }
    });
  };

  const canvasToJpegBytes = (canvas: HTMLCanvasElement, quality = 0.93): Promise<Uint8Array> =>
    new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Could not encode video frame from canvas.'));
            return;
          }
          blob
            .arrayBuffer()
            .then((ab) => resolve(new Uint8Array(ab)))
            .catch(reject);
        },
        'image/jpeg',
        quality
      );
    });

  const packJpegFrameBatch = (frames: Uint8Array[]): Uint8Array => {
    let totalBytes = 0;
    for (const f of frames) totalBytes += 4 + f.byteLength;
    const out = new Uint8Array(totalBytes);
    const view = new DataView(out.buffer);
    let offset = 0;
    for (const f of frames) {
      view.setUint32(offset, f.byteLength, false);
      offset += 4;
      out.set(f, offset);
      offset += f.byteLength;
    }
    return out;
  };

  const handleStartExport = async (opts: ExportOptions) => {
    setIsPlaying(false);
    setExportError(null);
    setUnavailableExportClips([]);
    setDisablePreviewDuringRender(opts.disablePreviewDuringRender);
    isExportingRef.current = true;
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus('Verifying all video clips are ready for smooth export...');
    exportCancelRef.current = false;
    activeRenderJobIdRef.current = null;

    // Pre-Flight Readiness Check: prevent baking "Converting codec" or blank frames into an exported video!
    if (opts.mode === 'composited') {
      if (transcodingClipIds.length > 0) {
        const msg =
          'One or more video clips are still converting to H.264 MP4. Wait for conversion to finish, then click Render & Save Video.';
        setExportError(msg);
        notify(`Render blocked: ${msg}`);
        isExportingRef.current = false;
        setIsExporting(false);
        return;
      }

      const fileClips = project.clips.filter((c) => c.sourceType === 'file');
      const brokenClips: Array<{ id: string; name: string; reason: string }> = [];
      for (const clip of fileClips) {
        if (!clip.videoUrl) {
          brokenClips.push({ id: clip.id, name: clip.name, reason: 'missing local file' });
          continue;
        }
        let vid = videoElementsRef.current.get(clip.id);
        // If server-cached clip errored or wasn't attached, verify if cache file still exists on server
        if (clip.videoUrl.includes('/api/preview-media/')) {
          try {
            const headRes = await fetch(clip.videoUrl, { method: 'HEAD' });
            if (!headRes.ok) {
              brokenClips.push({
                id: clip.id,
                name: clip.name,
                reason: 'cached file expired — click Relink',
              });
              continue;
            }
            if (!vid || vid.error) {
              vid = attachVideoElement(clip.id, clip.videoUrl);
            }
          } catch {
            // ignore HEAD failure; fall through to readyState check
          }
        }
        if (!vid || vid.error) {
          brokenClips.push({
            id: clip.id,
            name: clip.name,
            reason: 'click Relink or Fix Format',
          });
          continue;
        }
        if (vid.readyState < 2 || vid.videoWidth <= 0) {
          setExportStatus(`Preparing clip "${clip.name}" for export...`);
          try {
            if (vid.readyState === 0) vid.load();
          } catch {
            // ignore
          }
          const ready = await waitForVideoReady(vid, 2, 6000);
          if (!ready || vid.error || vid.videoWidth <= 0) {
            brokenClips.push({
              id: clip.id,
              name: clip.name,
              reason: 'codec unreadable — click Relink',
            });
          }
        }
      }

      if (brokenClips.length > 0) {
        const brokenList = brokenClips.map((b) => `${b.name} (${b.reason})`).join(', ');
        const msg = `Cannot export yet because ${brokenClips.length === 1 ? 'a clip is' : `${brokenClips.length} clips are`} unavailable: ${brokenList}. Use the Relink button${brokenClips.length > 1 ? 's' : ''} below to re-select the original file${brokenClips.length > 1 ? 's' : ''} first.`;
        setUnavailableExportClips(brokenClips);
        setExportError(msg);
        notify(`Render stopped: ${brokenClips.length} clip(s) need relinking.`);
        isExportingRef.current = false;
        setIsExporting(false);
        return;
      }
    }

    setExportStatus('Initializing frame-accurate video compositor...');

    const w =
      project.aspectRatio === '9:16'
        ? opts.resolution === '4k'
          ? 2160
          : opts.resolution === '1080p'
          ? 1080
          : 720
        : project.aspectRatio === '4:5'
        ? opts.resolution === '4k'
          ? 2160
          : opts.resolution === '1080p'
          ? 1080
          : 720
        : opts.resolution === '4k'
        ? 3840
        : opts.resolution === '1080p'
        ? 1920
        : 1280;
    const h =
      project.aspectRatio === '9:16'
        ? opts.resolution === '4k'
          ? 3840
          : opts.resolution === '1080p'
          ? 1920
          : 1280
        : project.aspectRatio === '4:5'
        ? opts.resolution === '4k'
          ? 2700
          : opts.resolution === '1080p'
          ? 1350
          : 900
        : opts.resolution === '4k'
        ? 2160
        : opts.resolution === '1080p'
        ? 1080
        : 720;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = w;
    exportCanvas.height = h;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) {
      isExportingRef.current = false;
      setIsExporting(false);
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const hasRealAudioSources =
      project.clips.some((c) => c.sourceType === 'file') ||
      Boolean(project.audio.musicUrl) ||
      (project.overlayVideoClips?.length ?? 0) > 0 ||
      (project.extraAudioClips?.length ?? 0) > 0 ||
      Boolean(
        project.introSlate?.enabled &&
          (project.introSlate?.soundMode ?? 'freewheel-drop') !== 'off'
      );
    const shouldMuxAudio =
      opts.includeAudio && opts.mode === 'composited' && hasRealAudioSources;

    const exportCards = computeSequenceCardsLayout(project, totalDurationSec, {
      enableIntro: opts.mode === 'composited' && Boolean(project.introSlate?.enabled),
      enableMvr: opts.mode === 'composited' && Boolean(project.mvrCard?.enabled),
      enableOutro: opts.includeOutro && opts.mode === 'composited',
    });
    const exportIntroDur = exportCards.introDur;
    const exportMvrDur = exportCards.mvrDur;
    const exportMvrStart = exportCards.mvrStartSec;
    const exportMvrEnd = exportCards.mvrEndSec;
    const exportOutroDur = exportCards.outroDur;
    const exportOutroStart = exportCards.outroStartSec;
    const exportOutroEnd = exportCards.outroEndSec;
    const totalRenderSec = exportCards.fullTimelineSec;
    const totalFrames = Math.max(1, Math.ceil(totalRenderSec * opts.fps));

    const suffix =
      opts.mode === 'transparent-alpha'
        ? 'AlphaHUD'
        : opts.mode === 'chroma-key'
        ? 'ChromaHUD'
        : project.aspectRatio.replace(':', 'x');
    const baseFileName = `${project.name.replace(/[^a-z0-9-_]+/gi, '_')}_${suffix}`;

    const drawCompositedFrameAt = (
      tSec: number,
      videoMapOverride?: Map<string, HTMLVideoElement>
    ) => {
      const activeVideoMap = videoMapOverride ?? videoElementsRef.current;
      const inIntroSlate = exportIntroDur > 0 && tSec < exportIntroDur;
      const inOutro =
        exportOutroDur > 0 && tSec >= exportOutroStart && tSec <= exportOutroEnd;
      const inMvrCard =
        !inOutro && exportMvrDur > 0 && tSec >= exportMvrStart && tSec <= exportMvrEnd;
      const rawRideSec = tSec - exportIntroDur;
      const vidTime = Math.max(0, Math.min(rawRideSec, totalDurationSec));
      const activeP =
        rawRideSec >= 0
          ? placements.find(
              (pl) => rawRideSec >= pl.timelineStartSec && rawRideSec < pl.timelineEndSec
            )
          : undefined;

      if (inIntroSlate && project.introSlate) {
        renderIntroSlateCard(
          ctx,
          w,
          h,
          ride,
          project.hud,
          project.introSlate,
          Math.min(1, tSec / exportIntroDur)
        );
        return;
      }

      renderVideoTrack({
        ctx,
        width: w,
        height: h,
        timelineSec: rawRideSec,
        clips: project.clips,
        v1Visible: project.trackMeta.v1Visible,
        videoElements: activeVideoMap,
        chromaKeyMode: opts.mode === 'chroma-key',
        transparentMode: opts.mode === 'transparent-alpha',
        isExporting: true,
      });

      if (inMvrCard && project.mvrCard) {
        renderMostValuableRiderCard(
          ctx,
          w,
          h,
          ride,
          project.hud,
          project.mvrCard,
          Math.min(1, Math.max(0, (tSec - exportMvrStart) / exportMvrDur))
        );
      } else if (inOutro) {
        renderOutroCard(
          ctx,
          w,
          h,
          ride,
          project.hud,
          Math.min(1, Math.max(0, (tSec - exportOutroStart) / exportOutroDur)),
          project.outroCard
        );
      } else {
        const hasActiveV1Clip = Boolean(activeP);

        renderOverlayVideos({
          ctx,
          width: w,
          height: h,
          timelineSec: rawRideSec,
          overlayVideos: project.overlayVideoClips,
          videoElements: activeVideoMap,
          v1Visible: project.trackMeta.v1Visible,
          chromaKeyMode: opts.mode === 'chroma-key',
          transparentMode: opts.mode === 'transparent-alpha',
        });

        if (hasActiveV1Clip) {
          const evalSample = evaluateTelemetryAtTimelineTime(
            vidTime,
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

          renderRearCamPip({
            ctx,
            width: w,
            height: h,
            timelineSec: vidTime,
            rearCam: project.rearCam,
            rearVideoEl: rearVideoRef.current,
            chromaKeyMode: opts.mode === 'chroma-key',
            transparentMode: opts.mode === 'transparent-alpha',
          });

          renderHudLayer({
            ctx,
            width: w,
            height: h,
            aspectRatio: project.aspectRatio,
            timelineSec: vidTime,
            ride,
            evaluated: evalSample,
            hud: project.hud,
            customStyle: activeCustomStyle,
            riderTrackers: project.riderTrackers,
            textOverlays: project.textOverlays,
            locationWaypoints: project.locationWaypoints,
            groupRiders: project.groupRiders,
            sponsorPopups: project.sponsorPopups,
            v2Visible: project.trackMeta.v2Visible,
            v3Visible: project.trackMeta.v3Visible,
            selectedItem: null,
            isExporting: true,
            totalDurationSec,
          });
        }

        renderGraphicOverlays({
          ctx,
          width: w,
          height: h,
          timelineSec: rawRideSec,
          graphics: project.graphicOverlays,
          v3Visible: project.trackMeta.v3Visible,
        });
      }
    };

    if (exportIntroDur > 0 || exportOutroDur > 0) {
      setExportStatus('Loading detailed ride map tiles for Intro & Outro...');
      await preloadRideOverviewTiles(
        ride,
        project.hud.mapLayer,
        Math.round(w * 0.78),
        Math.round(h * 0.32)
      );
    }

    // ============ PATH A: FRAME-ACCURATE CONSTANT-FRAMERATE HARDWARE MP4 (NVIDIA NVENC / FFmpeg) ============
    const wantsHardwareCfrMp4 =
      opts.mode !== 'transparent-alpha' && opts.encoder !== 'browser';

    if (wantsHardwareCfrMp4) {
      let jobId: string | null = null;
      let encoderLabel = 'CFR H.264 MP4';
      let canUseServerRender = false;

      let serverStartFailure: string | null = null;
      try {
        const bitrateMbps =
          opts.resolution === '4k' ? 35 : opts.fps === 60 ? 22 : 16;
        const startResp = await fetch('/api/render-export/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            width: w,
            height: h,
            fps: opts.fps,
            encoder: opts.encoder,
            bitrateMbps,
            fileName: `${baseFileName}.mp4`,
          }),
        });
        const startCt = startResp.headers.get('content-type') || '';
        if (startResp.ok && startCt.includes('application/json')) {
          const started = (await startResp.json()) as {
            jobId: string;
            encoderLabel: string;
            gpuName?: string | null;
          };
          jobId = started.jobId;
          activeRenderJobIdRef.current = jobId;
          encoderLabel = started.gpuName
            ? `${started.encoderLabel} · ${started.gpuName}`
            : started.encoderLabel;
          canUseServerRender = true;
        } else if (!startResp.ok && startCt.includes('application/json')) {
          const errBody = (await startResp.json().catch(() => ({}))) as { error?: string };
          serverStartFailure =
            errBody.error || `Server encoder could not start (HTTP ${startResp.status}).`;
        } else if (!startCt.includes('application/json') && opts.encoder !== 'auto') {
          serverStartFailure =
            'Local render server did not respond with JSON. If you just pulled an update, close VeloStudio Pro and its minimized terminal window, then relaunch.';
        }
      } catch (startErr) {
        if (opts.encoder !== 'auto') {
          serverStartFailure =
            startErr instanceof Error
              ? `Could not reach local render server: ${startErr.message}`
              : 'Could not reach local render server.';
        }
        canUseServerRender = false;
      }

      if (serverStartFailure) {
        setExportError(serverStartFailure);
        notify(`Render failed: ${serverStartFailure}`);
        isExportingRef.current = false;
        setIsExporting(false);
        setExportProgress(0);
        return;
      }

      if (canUseServerRender && jobId) {
        // Dedicated local Blob-backed <video> pool for Path A export: eliminates HTTP Range stalls & server contention during seeking!
        const exportVideoMap = new Map<string, HTMLVideoElement>(videoElementsRef.current);
        const ownedExportVideos = new Map<string, { el: HTMLVideoElement; blobUrl: string }>();

        const ensureExportVideoForClip = async (clip: VideoClip): Promise<HTMLVideoElement | undefined> => {
          if (clip.sourceType !== 'file' || !clip.videoUrl) return undefined;
          const existingOwned = ownedExportVideos.get(clip.id);
          if (existingOwned) return existingOwned.el;

          // Load server-backed /api/preview-media/... clip once into local Blob memory for instant, jitter-free seeking
          if (clip.videoUrl.includes('/api/preview-media/')) {
            try {
              const resp = await fetch(clip.videoUrl);
              if (resp.ok) {
                const blob = await resp.blob();
                const blobUrl = URL.createObjectURL(blob);
                const el = document.createElement('video');
                el.playsInline = true;
                el.muted = true;
                el.preload = 'auto';
                el.style.width = '16px';
                el.style.height = '9px';
                el.src = blobUrl;
                if (videoPoolRef.current) {
                  videoPoolRef.current.appendChild(el);
                }
                el.load();
                const ready = await waitForVideoReady(el, 2, 6000);
                if (ready && !el.error && el.videoWidth > 0) {
                  ownedExportVideos.set(clip.id, { el, blobUrl });
                  exportVideoMap.set(clip.id, el);
                  return el;
                }
                // Fallback if temporary element couldn't decode
                try {
                  el.removeAttribute('src');
                  el.load();
                  el.remove();
                } catch {
                  // ignore
                }
                URL.revokeObjectURL(blobUrl);
              }
            } catch {
              // Fallback to live video element below
            }
          }
          return exportVideoMap.get(clip.id);
        };

        const releaseFinishedExportVideos = (currentRideSec: number) => {
          for (const pl of placements) {
            // Release after the clip and any possible outgoing transition window have fully passed
            const releaseAt = pl.timelineEndSec + (pl.clip.transitionDurationSec || 0) + 0.5;
            if (currentRideSec > releaseAt && ownedExportVideos.has(pl.clip.id)) {
              const owned = ownedExportVideos.get(pl.clip.id)!;
              ownedExportVideos.delete(pl.clip.id);
              try {
                owned.el.pause();
                owned.el.removeAttribute('src');
                owned.el.load();
                owned.el.remove();
              } catch {
                // ignore
              }
              URL.revokeObjectURL(owned.blobUrl);
              const live = videoElementsRef.current.get(pl.clip.id);
              if (live) exportVideoMap.set(pl.clip.id, live);
              else exportVideoMap.delete(pl.clip.id);
            }
          }
        };

        const cleanupAllOwnedExportVideos = () => {
          ownedExportVideos.forEach(({ el, blobUrl }) => {
            try {
              el.pause();
              el.removeAttribute('src');
              el.load();
              el.remove();
            } catch {
              // ignore
            }
            URL.revokeObjectURL(blobUrl);
          });
          ownedExportVideos.clear();
        };

        // Pre-sort placements once for exact transition-window clip seeking
        const orderedPlacements = [...placements].sort(
          (a, b) => a.timelineStartSec - b.timelineStartSec
        );
        const getV1ClipsToSeekAt = (
          tlSec: number
        ): Array<{ clip: VideoClip; targetSrc: number }> => {
          for (let i = 0; i < orderedPlacements.length - 1; i++) {
            const curP = orderedPlacements[i];
            const nextP = orderedPlacements[i + 1];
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
            if (tlSec >= winStart && tlSec <= winEnd) {
              const curSrc = Math.min(
                curP.clip.trimEndSec,
                Math.max(
                  curP.clip.trimStartSec,
                  curP.clip.trimStartSec + (tlSec - curP.timelineStartSec) * curP.clip.speedMultiplier
                )
              );
              const nextSrc = Math.min(
                nextP.clip.trimEndSec,
                Math.max(
                  nextP.clip.trimStartSec,
                  nextP.clip.trimStartSec + Math.max(0, tlSec - nextP.timelineStartSec) * nextP.clip.speedMultiplier
                )
              );
              return [
                { clip: curP.clip, targetSrc: curSrc },
                { clip: nextP.clip, targetSrc: nextSrc },
              ];
            }
          }
          const activeP = orderedPlacements.find(
            (pl) => tlSec >= pl.timelineStartSec && tlSec < pl.timelineEndSec
          );
          if (!activeP) return [];
          const targetSrc =
            activeP.clip.trimStartSec +
            (tlSec - activeP.timelineStartSec) * activeP.clip.speedMultiplier;
          return [{ clip: activeP.clip, targetSrc }];
        };

        try {
          // Pause all media elements so deterministic exact-frame stepping never fights real-time clocks
          videoElementsRef.current.forEach((v) => {
            if (!v.paused) v.pause();
          });
          if (rearVideoRef.current && !rearVideoRef.current.paused) {
            rearVideoRef.current.pause();
          }
          if (musicAudioRef.current && !musicAudioRef.current.paused) {
            musicAudioRef.current.pause();
          }
          extraAudioElsRef.current.forEach((a) => {
            if (!a.paused) a.pause();
          });

          // Step 1/2: Mix & upload sample-accurate soundtrack BEFORE frame loop so WAV buffers are freed before 6,000+ frame encodes
          if (shouldMuxAudio && !exportCancelRef.current) {
            setExportStatus(`Step 1/2: Mixing sample-accurate soundtrack (${encoderLabel})...`);
            setExportProgress(0.02);
            try {
              const wavBlob = await renderTimelineAudioToWav(project, totalDurationSec, {
                includeIntro: opts.mode === 'composited' && Boolean(project.introSlate?.enabled),
                includeMvr: opts.mode === 'composited' && Boolean(project.mvrCard?.enabled),
                includeOutro: opts.includeOutro && opts.mode === 'composited',
              });
              if (wavBlob && !exportCancelRef.current) {
                setExportStatus(`Step 1/2: Uploading mixed soundtrack (${(wavBlob.size / (1024 * 1024)).toFixed(1)} MB)...`);
                setExportProgress(0.04);
                await fetch(`/api/render-export/${jobId}/audio`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'audio/wav' },
                  body: wavBlob,
                });
              }
            } catch {
              // Non-fatal: continue video render even if audio mix couldn't decode an unsupported track
            }
          }

          if (!exportCancelRef.current) {
            setExportStatus(`Step 2/2: Encoding ${w}×${h} @ ${opts.fps}fps CFR (${encoderLabel})...`);
          }

          const BATCH_SIZE = opts.resolution === '4k' ? 4 : 8;
          let frameBatch: Uint8Array[] = [];
          let inFlightUpload: Promise<void> = Promise.resolve();

          const flushBatch = (batchToSend: Uint8Array[]) => {
            if (batchToSend.length === 0 || !jobId) return;
            const packed = packJpegFrameBatch(batchToSend);
            const targetJobId = jobId;
            const prevUpload = inFlightUpload;
            inFlightUpload = prevUpload.then(async () => {
              if (exportCancelRef.current) return;
              const bodyBlob = new Blob([packed.buffer as ArrayBuffer], {
                type: 'application/octet-stream',
              });
              let lastErr: Error | null = null;
              for (let attempt = 0; attempt < 2; attempt++) {
                try {
                  const r = await fetch(`/api/render-export/${targetJobId}/frames`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/octet-stream' },
                    body: bodyBlob,
                  });
                  if (r.ok) return;
                  const ct = r.headers.get('content-type') || '';
                  const errJson = ct.includes('application/json')
                    ? await r.json().catch(() => ({}))
                    : {};
                  const msg =
                    (errJson as { error?: string }).error ||
                    `Frame encode error (HTTP ${r.status})`;
                  // Only retry transient 502/503; fatal FFmpeg/404 errors should surface immediately
                  if ((r.status === 502 || r.status === 503) && attempt === 0) {
                    lastErr = new Error(msg);
                    await new Promise((res) => setTimeout(res, 350));
                    continue;
                  }
                  throw new Error(msg);
                } catch (fetchErr) {
                  lastErr =
                    fetchErr instanceof Error
                      ? fetchErr
                      : new Error('Network error sending rendered frames.');
                  const isNetworkRetryable =
                    attempt === 0 &&
                    (lastErr.message.includes('Failed to fetch') ||
                      lastErr.message.includes('NetworkError') ||
                      lastErr.message.includes('502') ||
                      lastErr.message.includes('503'));
                  if (isNetworkRetryable) {
                    await new Promise((res) => setTimeout(res, 350));
                    continue;
                  }
                  throw lastErr;
                }
              }
              if (lastErr) throw lastErr;
            });
          };

          const progressStart = shouldMuxAudio ? 0.05 : 0;
          const progressSpan = 0.94 - progressStart;

          for (let f = 0; f < totalFrames; f++) {
            if (exportCancelRef.current) break;

            const tSec = Math.min(totalRenderSec, f / opts.fps);
            const inIntroSlate = exportIntroDur > 0 && tSec < exportIntroDur;
            const inOutro =
              exportOutroDur > 0 && tSec >= exportOutroStart && tSec <= exportOutroEnd;
            const inMvrCard =
              !inOutro && exportMvrDur > 0 && tSec >= exportMvrStart && tSec <= exportMvrEnd;
            const inSlateOrEndCard = inIntroSlate || inMvrCard || inOutro;
            const rawRideSec = tSec - exportIntroDur;
            const vidTime = Math.max(0, Math.min(rawRideSec, totalDurationSec));

            // Await exact decoded video frames for every active V1 (including BOTH clips during transitions!), overlay, & rear-cam video
            if (!inSlateOrEndCard && rawRideSec >= 0) {
              if (f % 30 === 0) {
                releaseFinishedExportVideos(rawRideSec);
              }
              const seekPromises: Promise<void>[] = [];
              const v1Targets = getV1ClipsToSeekAt(rawRideSec);
              for (const item of v1Targets) {
                const vidEl = await ensureExportVideoForClip(item.clip);
                if (vidEl) {
                  seekPromises.push(seekVideoToExactTime(vidEl, item.targetSrc));
                }
              }

              for (const ovClip of project.overlayVideoClips ?? []) {
                if (vidTime >= ovClip.startTimeSec && vidTime <= ovClip.endTimeSec) {
                  const ovEl = exportVideoMap.get(ovClip.id);
                  if (ovEl) {
                    const targetSrc = ovClip.trimStartSec + (vidTime - ovClip.startTimeSec);
                    seekPromises.push(seekVideoToExactTime(ovEl, targetSrc));
                  }
                }
              }

              const rearEl = rearVideoRef.current;
              if (
                rearEl &&
                project.rearCam?.enabled &&
                project.rearCam.sourceType === 'file' &&
                rearEl.readyState >= 1
              ) {
                const rTarget = Math.max(0, vidTime + (project.rearCam.syncOffsetMs ?? 0) / 1000);
                const bounded =
                  Number.isFinite(rearEl.duration) && rearEl.duration > 0
                    ? rTarget % rearEl.duration
                    : rTarget;
                seekPromises.push(seekVideoToExactTime(rearEl, bounded));
              }

              if (seekPromises.length > 0) {
                await Promise.all(seekPromises);
              }
            }

            drawCompositedFrameAt(tSec, exportVideoMap);

            const jpegBytes = await canvasToJpegBytes(exportCanvas, opts.resolution === '4k' ? 0.91 : 0.93);
            frameBatch.push(jpegBytes);

            if (frameBatch.length >= BATCH_SIZE) {
              const toSend = frameBatch;
              frameBatch = [];
              // Wait for previous upload before queuing next so memory stays bounded
              await inFlightUpload;
              flushBatch(toSend);
            }

            // Update progress UI smoothly (up to 94% during frame render; final 6% is MP4 mux/finalize)
            if (f % 2 === 0 || f === totalFrames - 1) {
              setExportProgress(progressStart + ((f + 1) / totalFrames) * progressSpan);
              setExportStatus(
                `Frame ${f + 1}/${totalFrames} · ${w}×${h} @ ${opts.fps}fps CFR (${encoderLabel})`
              );
            }
          }

          if (exportCancelRef.current) {
            await fetch(`/api/render-export/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
            notify('Export cancelled.');
          } else {
            if (frameBatch.length > 0) {
              await inFlightUpload;
              flushBatch(frameBatch);
              frameBatch = [];
            }
            await inFlightUpload;

            setExportStatus(
              shouldMuxAudio
                ? 'Muxing soundtrack & finalizing Constant Frame Rate MP4...'
                : 'Finalizing Constant Frame Rate MP4...'
            );
            setExportProgress(0.97);

            const finResp = await fetch(`/api/render-export/${jobId}/finish`, {
              method: 'POST',
            });
            if (!finResp.ok) {
              const errData = await finResp.json().catch(() => ({}));
              throw new Error(
                (errData as { error?: string }).error || 'Could not finalize rendered MP4.'
              );
            }
            const finData = (await finResp.json()) as {
              downloadUrl: string;
              fileName: string;
              encoderLabel: string;
              frameCount: number;
            };

            setExportProgress(1);
            setExportStatus('Downloading smooth CFR MP4...');

            const a = document.createElement('a');
            a.href = finData.downloadUrl;
            a.download = finData.fileName || `${baseFileName}.mp4`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            notify(
              `Saved smooth ${opts.fps}fps CFR MP4 (${finData.encoderLabel}): ${finData.fileName}`
            );
            setExportModalOpen(false);
          }
        } catch (err) {
          if (jobId) {
            await fetch(`/api/render-export/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
          }
          const errMsg =
            err instanceof Error
              ? err.message
              : 'Render failed unexpectedly.';
          setExportError(errMsg);
          notify(`Render failed: ${errMsg}`);
        } finally {
          cleanupAllOwnedExportVideos();
          activeRenderJobIdRef.current = null;
          isExportingRef.current = false;
          setIsExporting(false);
          setExportProgress(0);
        }
        return;
      }
    }

    // ============ PATH B: BROWSER DIRECT CAPTURE (Transparent Alpha VP9 WebM or Browser Fallback) ============
    if (typeof MediaRecorder === 'undefined') {
      const msg = 'MediaRecorder is unavailable in this browser. Try Chrome or Edge on desktop.';
      setExportError(msg);
      notify(msg);
      isExportingRef.current = false;
      setIsExporting(false);
      return;
    }

    const canvasStream = exportCanvas.captureStream(0);
    const videoTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & {
      requestFrame?: () => void;
    };
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    if (shouldMuxAudio) {
      const audioCtx = ensureAudioGraph();
      if (audioCtx) {
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        videoElementsRef.current.forEach((v) => connectMediaToAudioGraph(v, 'a1'));
        if (musicAudioRef.current && project.audio.musicUrl) {
          connectMediaToAudioGraph(musicAudioRef.current, 'a2');
        }
        extraAudioElsRef.current.forEach((el) => connectMediaToAudioGraph(el, 'a2'));
        const aTracks = exportAudioDestRef.current?.stream.getAudioTracks() ?? [];
        combinedTracks.push(...aTracks);
      }
    }

    const combinedStream = new MediaStream(combinedTracks);

    const mimeCandidates =
      opts.mode === 'transparent-alpha'
        ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
        : shouldMuxAudio
        ? [
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
          ]
        : [
            'video/mp4;codecs=avc1',
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm',
          ];
    const mimeType =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';

    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond:
        opts.resolution === '4k'
          ? 35_000_000
          : opts.resolution === '1080p'
          ? 16_000_000
          : 8_000_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const frameIntervalMs = 1000 / opts.fps;
    const musicEl = musicAudioRef.current;
    const exportMusicStart = Math.max(0, project.audio.musicStartSec ?? 0);
    const exportMusicEnd = Math.min(totalRenderSec, project.audio.musicEndSec ?? totalRenderSec);
    const exportMusicTrim = Math.max(0, project.audio.musicTrimStartSec ?? 0);
    if (shouldMuxAudio && musicEl && project.audio.musicUrl) {
      try {
        musicEl.pause();
        musicEl.currentTime = exportMusicTrim;
      } catch {
        // ignore
      }
    }

    recorder.start(250);
    let exportIntroAudio: VelongIntroAudioHandle | null = null;
    if (
      shouldMuxAudio &&
      exportIntroDur > 0 &&
      (project.introSlate?.soundMode ?? 'freewheel-drop') !== 'off' &&
      audioCtxRef.current &&
      masterGainRef.current
    ) {
      exportIntroAudio = startVelongIntroAudio(
        audioCtxRef.current,
        masterGainRef.current,
        exportIntroDur,
        project.introSlate?.soundMode ?? 'freewheel-drop',
        0,
        Math.max(0.5, project.audio.a2Volume || 0.85)
      );
    }

    const modeLabel =
      opts.mode === 'transparent-alpha'
        ? 'Transparent Alpha'
        : opts.mode === 'chroma-key'
        ? 'Chroma-Key'
        : shouldMuxAudio
        ? 'Browser Capture + Mixed Audio'
        : 'Browser Capture';

    setExportStatus(`Rendering ${w}×${h} @ ${opts.fps}fps (${modeLabel})...`);
    const startWall = performance.now();

    try {
      for (let f = 0; f < totalFrames; f++) {
        if (exportCancelRef.current) break;

        const tSec = Math.min(totalRenderSec, f / opts.fps);
        const inIntroSlate = exportIntroDur > 0 && tSec < exportIntroDur;
        const inOutro =
          exportOutroDur > 0 && tSec >= exportOutroStart && tSec <= exportOutroEnd;
        const inMvrCard =
          !inOutro && exportMvrDur > 0 && tSec >= exportMvrStart && tSec <= exportMvrEnd;
        const inSlateOrEndCard = inIntroSlate || inMvrCard || inOutro;
        const rawRideSec = tSec - exportIntroDur;
        const vidTime = Math.max(0, Math.min(rawRideSec, totalDurationSec));

        if (shouldMuxAudio && musicEl && project.audio.musicUrl) {
          const inMusicWindow = tSec >= exportMusicStart && tSec < exportMusicEnd;
          if (inMusicWindow) {
            const musicDur = Math.max(
              1,
              Number.isFinite(musicEl.duration) && musicEl.duration > 0 ? musicEl.duration : 60
            );
            const targetM = (exportMusicTrim + (tSec - exportMusicStart)) % musicDur;
            if (musicEl.paused) {
              try {
                musicEl.currentTime = targetM;
              } catch {
                // ignore
              }
              musicEl.play().catch(() => {});
            } else if (Math.abs(musicEl.currentTime - targetM) > 0.45) {
              try {
                musicEl.currentTime = targetM;
              } catch {
                // ignore
              }
            }
          } else if (!musicEl.paused) {
            musicEl.pause();
          }
        }
        if (shouldMuxAudio && a2GainRef.current) {
          const a2EffectiveMuted =
            project.audio.a2Muted || (project.audio.a1Solo && !project.audio.a2Solo);
          const baseA2 = a2EffectiveMuted ? 0 : project.audio.a2Volume;
          const anyExtraAudioActive = (project.extraAudioClips ?? []).some(
            (ea) => !ea.muted && tSec >= ea.startTimeSec && tSec < ea.endTimeSec
          );
          const inPrimaryMusic =
            Boolean(project.audio.musicUrl) && tSec >= exportMusicStart && tSec < exportMusicEnd;
          if (anyExtraAudioActive) {
            a2GainRef.current.gain.value = baseA2;
          } else if (inPrimaryMusic) {
            const fadeIn = project.audio.musicFadeInSec ?? 0;
            const fadeOut = project.audio.musicFadeOutSec ?? 0;
            const elapsedM = tSec - exportMusicStart;
            const remM = exportMusicEnd - tSec;
            let fadeMult = 1;
            if (fadeIn > 0 && elapsedM < fadeIn) {
              fadeMult = Math.min(fadeMult, Math.max(0, elapsedM / fadeIn));
            }
            if (fadeOut > 0 && remM < fadeOut) {
              fadeMult = Math.min(fadeMult, Math.max(0, remM / fadeOut));
            }
            a2GainRef.current.gain.value = baseA2 * fadeMult;
          } else {
            a2GainRef.current.gain.value = 0;
          }
        }

        const activeP =
          rawRideSec >= 0
            ? placements.find(
                (pl) => rawRideSec >= pl.timelineStartSec && rawRideSec < pl.timelineEndSec
              )
            : undefined;

        const seekTasks: Promise<void>[] = [];
        videoElementsRef.current.forEach((vEl, clipId) => {
          const ovClip = (project.overlayVideoClips ?? []).find((ov) => ov.id === clipId);
          if (ovClip) {
            if (!inSlateOrEndCard && vidTime >= ovClip.startTimeSec && vidTime <= ovClip.endTimeSec) {
              const targetSrc = ovClip.trimStartSec + (vidTime - ovClip.startTimeSec);
              vEl.playbackRate = 1;
              if (shouldMuxAudio && !ovClip.muted) {
                if (vEl.paused) vEl.play().catch(() => {});
                if (Math.abs(vEl.currentTime - targetSrc) > 0.35) {
                  vEl.currentTime = Math.min(vEl.duration || targetSrc, targetSrc);
                }
              } else {
                seekTasks.push(seekVideoToExactTime(vEl, targetSrc));
              }
            } else if (!vEl.paused) {
              vEl.pause();
            }
            return;
          }

          if (activeP && activeP.clip.id === clipId && !inSlateOrEndCard) {
            const targetSrc =
              activeP.clip.trimStartSec +
              (vidTime - activeP.timelineStartSec) * activeP.clip.speedMultiplier;
            vEl.playbackRate = Math.max(0.5, Math.min(8, activeP.clip.speedMultiplier));
            if (shouldMuxAudio) {
              if (vEl.paused) vEl.play().catch(() => {});
              if (Math.abs(vEl.currentTime - targetSrc) > 0.35) {
                vEl.currentTime = Math.min(vEl.duration || targetSrc, targetSrc);
              }
            } else {
              seekTasks.push(seekVideoToExactTime(vEl, targetSrc));
            }
          } else if (!vEl.paused) {
            vEl.pause();
          }
        });

        if (shouldMuxAudio) {
          (project.extraAudioClips ?? []).forEach((ea) => {
            const aEl = extraAudioElsRef.current.get(ea.id);
            if (!aEl) return;
            if (!ea.muted && tSec >= ea.startTimeSec && tSec < ea.endTimeSec) {
              const localTarget = Math.max(0, (ea.trimStartSec ?? 0) + (tSec - ea.startTimeSec));
              if (aEl.paused) {
                try {
                  aEl.currentTime = Math.min(aEl.duration || localTarget, localTarget);
                } catch {
                  // ignore
                }
                aEl.play().catch(() => {});
              } else if (Math.abs(aEl.currentTime - localTarget) > 0.4) {
                try {
                  aEl.currentTime = Math.min(aEl.duration || localTarget, localTarget);
                } catch {
                  // ignore
                }
              }
            } else if (!aEl.paused) {
              aEl.pause();
            }
          });
        }

        const rearEl = rearVideoRef.current;
        if (
          rearEl &&
          project.rearCam?.enabled &&
          project.rearCam.sourceType === 'file' &&
          rearEl.readyState >= 1 &&
          !inSlateOrEndCard
        ) {
          const rTarget = Math.max(0, vidTime + (project.rearCam.syncOffsetMs ?? 0) / 1000);
          const bounded =
            Number.isFinite(rearEl.duration) && rearEl.duration > 0
              ? rTarget % rearEl.duration
              : rTarget;
          if (!shouldMuxAudio) {
            seekTasks.push(seekVideoToExactTime(rearEl, bounded));
          } else if (Math.abs(rearEl.currentTime - bounded) > 0.15) {
            rearEl.currentTime = bounded;
          }
        }

        if (seekTasks.length > 0) {
          await Promise.all(seekTasks);
        }

        drawCompositedFrameAt(tSec);
        if (typeof videoTrack?.requestFrame === 'function') {
          videoTrack.requestFrame();
        }

        setExportProgress((f + 1) / totalFrames);

        const targetWall = startWall + (f + 1) * frameIntervalMs;
        const waitMs = Math.max(1, targetWall - performance.now());
        await new Promise((res) => setTimeout(res, waitMs));
      }
    } finally {
      if (exportIntroAudio) {
        exportIntroAudio.stop();
        exportIntroAudio = null;
      }
      videoElementsRef.current.forEach((v) => {
        if (!v.paused) v.pause();
      });
      if (musicEl && !musicEl.paused) {
        musicEl.pause();
      }
      extraAudioElsRef.current.forEach((a) => {
        if (!a.paused) a.pause();
      });
    }

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      if (recorder.state !== 'inactive') recorder.stop();
      else resolve();
    });

    if (!exportCancelRef.current && chunks.length > 0) {
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      notify(`Saved ${a.download} to your computer.`);
      setExportModalOpen(false);
    } else {
      notify('Export cancelled.');
    }

    isExportingRef.current = false;
    setIsExporting(false);
    setExportProgress(0);
  };

  // Global Drag-and-Drop File Importer anywhere on the studio window
  const handleGlobalDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;

    const videos: File[] = [];
    const audios: File[] = [];
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.fit') || lower.endsWith('.gpx') || lower.endsWith('.tcx')) {
        await handleImportTelemetry(file, false);
      } else if (
        file.type.startsWith('audio/') ||
        lower.endsWith('.mp3') ||
        lower.endsWith('.wav') ||
        lower.endsWith('.m4a') ||
        lower.endsWith('.aac') ||
        lower.endsWith('.ogg')
      ) {
        audios.push(file);
      } else if (lower.endsWith('.velostudio.json') || lower.endsWith('.json')) {
        try {
          const parsed = JSON.parse(await file.text()) as StudioProject;
          if (parsed && Array.isArray(parsed.clips) && parsed.hud) {
            setProject(hydrateProject(parsed));
            setProjectClosed(false);
            notify(`Loaded dropped project: ${parsed.name}`);
          }
        } catch {
          notify('Could not parse dropped JSON file.');
        }
      } else if (
        file.type.startsWith('video/') ||
        /\.(mp4|mov|webm|mkv|avi|mts|m2ts|insv|360|ts|flv|wmv)$/.test(lower)
      ) {
        videos.push(file);
      }
    }
    if (audios.length > 0) {
      handleImportMusicFiles(audios);
    }
    if (videos.length > 0) {
      handleImportVideoFiles(videos);
    }
  };

  // Close File dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!fileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setFileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFileMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [fileMenuOpen]);

  const handleSaveCurrentProject = () => {
    const list = saveProjectToLibrary(project);
    setSavedProjects(list);
    saveAutosaveProject(project);
    void saveProjectRide(project.id, ride, ghostRide);
    void saveAutosaveRide(ride, project.id, ghostRide);
    setLastAutosaveLabel('just now');
    setFileMenuOpen(false);
    notify(`Saved project "${project.name}" locally (including ${ride.sourceFormat} telemetry).`);
  };

  const handleSaveProjectAsFile = () => {
    const list = saveProjectToLibrary(project);
    setSavedProjects(list);
    saveAutosaveProject(project);
    void saveProjectRide(project.id, ride, ghostRide);
    void saveAutosaveRide(ride, project.id, ghostRide);
    setLastAutosaveLabel('just now');
    exportProjectFile(project, ride, ghostRide);
    setFileMenuOpen(false);
    notify(`Saved project file: ${project.name}.velostudio.json`);
  };

  const handleOpenProjectFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as PersistedProjectBundle;
      if (!parsed || !Array.isArray(parsed.clips) || !parsed.hud) {
        throw new Error('Invalid project file.');
      }
      const { savedRide, savedGhostRide, ...projOnly } = parsed;
      setIsPlaying(false);
      setProject(hydrateProject(projOnly));
      if (savedRide && Array.isArray(savedRide.samples) && savedRide.samples.length > 0) {
        setRide(savedRide);
        void saveAutosaveRide(savedRide, projOnly.id, savedGhostRide ?? null);
      } else {
        const stored = await loadProjectRide(projOnly.id);
        if (stored.ride) setRide(stored.ride);
      }
      if (savedGhostRide && Array.isArray(savedGhostRide.samples) && savedGhostRide.samples.length > 0) {
        setGhostRide(savedGhostRide);
      }
      setPlayheadSec(0);
      setSelection(null);
      setProjectClosed(false);
      setFileMenuOpen(false);
      notify(`Opened project file: ${parsed.name}`);
    } catch {
      notify('Could not open that project file. Please select a valid .velostudio.json file.');
    }
  };

  const handleOpenSavedProject = (proj: StudioProject) => {
    setIsPlaying(false);
    setProject(hydrateProject(proj));
    void loadProjectRide(proj.id).then(({ ride: storedRide, ghostRide: storedGhost }) => {
      if (storedRide && storedRide.sourceFormat !== 'DEMO') {
        setRide(storedRide);
      }
      if (storedGhost && storedGhost.sourceFormat !== 'DEMO') {
        setGhostRide(storedGhost);
      }
    });
    setPlayheadSec(0);
    setSelection(null);
    setProjectClosed(false);
    setFileMenuOpen(false);
    notify(`Opened project "${proj.name}".`);
  };

  const handleCloseProject = (saveFirst: boolean) => {
    const closedName = project.name;
    if (saveFirst) {
      const list = saveProjectToLibrary(project);
      setSavedProjects(list);
      saveAutosaveProject(project);
      void saveProjectRide(project.id, ride, ghostRide);
      setLastAutosaveLabel('just now');
    }
    setIsPlaying(false);
    videoElementsRef.current.forEach((v) => {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
        v.remove();
      } catch {
        // ignore
      }
    });
    videoElementsRef.current.clear();
    if (rearVideoRef.current) {
      try {
        rearVideoRef.current.pause();
        rearVideoRef.current.remove();
      } catch {
        // ignore
      }
      rearVideoRef.current = null;
    }
    if (musicAudioRef.current) {
      musicAudioRef.current.pause();
      musicAudioRef.current.removeAttribute('src');
    }
    extraAudioElsRef.current.forEach((a) => {
      a.pause();
      a.removeAttribute('src');
    });
    extraAudioElsRef.current.clear();
    setSelection(null);
    setPlayheadSec(0);
    setClipStatusMap({});
    setMediaBin([]);
    setActiveSourceBinId(null);
    setCloseProjectModalOpen(false);
    setFileMenuOpen(false);
    setProjectClosed(true);
    notify(saveFirst ? `Saved and closed "${closedName}".` : `Closed "${closedName}".`);
  };

  return (
    <div
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          if (!isDraggingFiles) setIsDraggingFiles(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFiles(false);
      }}
      onDrop={handleGlobalDrop}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#111317] text-[#F1F5F9]"
    >
      {/* Hidden Project File Picker (.velostudio.json / .json) */}
      <input
        ref={openProjectInputRef}
        type="file"
        accept=".json,.velostudio.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleOpenProjectFile(f);
          e.target.value = '';
        }}
      />

      {/* Viewport-mounted Video Decode Pool (non-zero opacity & in-viewport prevents Chromium decode culling) */}
      <div
        ref={videoPoolRef}
        className="pointer-events-none fixed bottom-0 right-0 z-[-1] h-16 w-28 overflow-hidden opacity-[0.002]"
        aria-hidden="true"
      />

      {/* GLOBAL DRAG-AND-DROP OVERLAY */}
      {isDraggingFiles && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D10]/85 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-[#3B82F6] bg-[#181B20]/95 px-10 py-8 text-center shadow-2xl">
            <Upload className="h-9 w-9 text-[#3B82F6]" />
            <div className="text-base font-bold text-white">
              Drop Cycling Files Anywhere to Import
            </div>
            <div className="text-xs text-slate-400">
              Video (.MP4, .MOV, .MKV, .WEBM, GoPro HEVC) · Telemetry (.FIT, .GPX, .TCX) · Music (.MP3, .WAV) · Project (.JSON)
            </div>
          </div>
        </div>
      )}

      {/* TOP BAR CONTRACT: 3 CLEAN ZONES SEPARATED BY GAP-8 */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-6 border-b border-white/[0.08] bg-[#181B20] px-5">
        {/* Zone 1: Single-line Brand Wordmark + Project File Menu */}
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <img
              src="/icon.svg"
              alt="VeloStudio Pro"
              className="h-6 w-6 rounded"
              referrerPolicy="no-referrer"
            />
            <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              VeloStudio Pro
            </span>
          </div>

          {/* Desktop-style File Menu (Open / Save / Save As / Close Project) */}
          <div ref={fileMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setFileMenuOpen((o) => !o)}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                fileMenuOpen
                  ? 'border-[#3B82F6]/70 bg-[#2563EB]/20 text-white'
                  : 'border-white/[0.1] bg-[#111317] text-slate-200 hover:border-white/25 hover:text-white'
              }`}
              title="Project File Menu (Open, Save, Close)"
            >
              File
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {fileMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-lg border border-white/12 bg-[#1A1E26] p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    setNewProjectWizardOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-slate-100 hover:bg-white/10 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <FilePlus2 className="h-3.5 w-3.5 text-[#FDBA74]" />
                    New Ride Project…
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    openProjectInputRef.current?.click();
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-slate-100 hover:bg-white/10 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <FolderOpen className="h-3.5 w-3.5 text-sky-400" />
                    Open Project File…
                  </span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">Ctrl+O</span>
                </button>

                <div className="my-1 border-t border-white/[0.08]" />

                <button
                  type="button"
                  disabled={projectClosed}
                  onClick={handleSaveCurrentProject}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-slate-100 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Save className="h-3.5 w-3.5 text-emerald-400" />
                    Save Project
                  </span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">Ctrl+S</span>
                </button>
                <button
                  type="button"
                  disabled={projectClosed}
                  onClick={handleSaveProjectAsFile}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-slate-100 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <FileDown className="h-3.5 w-3.5 text-blue-400" />
                    Save Project File (.json)…
                  </span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">⇧Ctrl+S</span>
                </button>

                <div className="my-1 border-t border-white/[0.08]" />

                <button
                  type="button"
                  disabled={projectClosed}
                  onClick={() => {
                    setFileMenuOpen(false);
                    setCloseProjectModalOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-500/15 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    Close Project
                  </span>
                </button>

                {savedProjects.length > 0 && (
                  <>
                    <div className="my-1 border-t border-white/[0.08]" />
                    <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Open Recent
                    </div>
                    <div className="max-h-40 space-y-0.5 overflow-y-auto">
                      {savedProjects.slice(0, 5).map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => handleOpenSavedProject(sp)}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[11px] text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                        >
                          <Clock className="h-3 w-3 shrink-0 text-slate-500" />
                          <span className="truncate flex-1">{sp.name}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Zone 2: Concise Single-Line Navigation Links */}
        <nav className="flex items-center gap-5 text-xs font-medium">
          {(
            [
              { id: 'media', label: 'Media & Ride' },
              { id: 'styles', label: '80 HUD Styles' },
              { id: 'transitions', label: 'Transitions' },
              { id: 'maps', label: '12 Maps & Pro' },
              { id: 'projects', label: 'Projects' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setProjectClosed(false);
                setLeftTab(item.id);
              }}
              className={`relative py-3.5 transition-colors whitespace-nowrap shrink-0 ${
                !projectClosed && leftTab === item.id
                  ? 'text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#2680EB]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
          {!pwa.isInstalled && (
            <button
              onClick={() => setInstallModalOpen(true)}
              className="flex items-center gap-1.5 py-3.5 text-[#93C5FD] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <MonitorDown className="h-3.5 w-3.5" />
              Install Desktop App
            </button>
          )}
        </nav>

        {/* Zone 3: Undo / Redo + Updates + Primary Export Action */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5 rounded-md border border-white/[0.08] bg-[#111317] p-0.5">
            <button
              onClick={handleUndo}
              disabled={historyCounts.undo === 0 || projectClosed}
              title="Undo (Ctrl+Z)"
              className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyCounts.redo === 0 || projectClosed}
              title="Redo (Ctrl+Shift+Z)"
              className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            onClick={() => setNewProjectWizardOpen(true)}
            title="Start a clean ride project or Quick Video Mix from your video(s) + .FIT file"
            className="flex items-center gap-1.5 rounded-md border border-[#E5731B]/60 bg-[#E5731B]/15 px-2.5 py-1.5 text-xs font-semibold text-[#FDBA74] hover:bg-[#E5731B] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Ride
          </button>
          <button
            disabled={projectClosed}
            onClick={() => {
              setRideSyncStudioClipId(selection?.kind === 'clip' ? selection.id : null);
              setRideSyncStudioOpen(true);
            }}
            title="Open visual FIT & Route Map Sync Studio to lock every clip onto its exact road & speed"
            className="relative flex items-center gap-1.5 rounded-md border border-amber-400/45 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="h-3.5 w-3.5 text-amber-300" />
            Sync .FIT
            {(ride.sourceFormat === 'DEMO' ||
              project.clips.some(
                (c) =>
                  c.sourceType === 'file' &&
                  (!c.syncSource || c.syncSource === 'spread' || c.syncSource === 'peak')
              )) && (
              <span className="h-2 w-2 rounded-full bg-amber-400" />
            )}
          </button>
          <button
            onClick={() => setTutorialModalOpen(true)}
            title="Watch or download the interactive 7-chapter VeloStudio Pro video tutorial"
            className="flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#111317] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#3892F3]/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <PlayCircle className="h-3.5 w-3.5 text-[#3892F3]" />
            Tutorial
          </button>
          <button
            onClick={() => setUpdateModalOpen(true)}
            title="Check for updates from GitHub or AI Studio"
            className="relative flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#111317] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#3B82F6]/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#60A5FA] ${
                updater.checking || updater.applying ? 'animate-spin' : ''
              }`}
            />
            Updates
            {updater.hasPendingUpdate && (
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
            )}
          </button>
          <button
            disabled={projectClosed}
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Video
          </button>
        </div>
      </header>

      {projectClosed ? (
        <main className="flex flex-1 flex-col items-center justify-center bg-[#111317] px-6 py-10">
          <div className="w-full max-w-xl rounded-xl border border-white/[0.08] bg-[#181B20] p-7 shadow-2xl">
            <div className="flex items-center gap-3">
              <img
                src="/icon.svg"
                alt="VeloStudio Pro"
                className="h-9 w-9 rounded-lg"
                referrerPolicy="no-referrer"
              />
              <div>
                <h1 className="text-base font-bold text-white">No Project Open</h1>
                <p className="text-xs text-slate-400">
                  Open an existing project file, start a new ride edit, or reopen a saved project below.
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => openProjectInputRef.current?.click()}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 p-3.5 text-left hover:bg-sky-500/25 transition-colors"
              >
                <FolderOpen className="h-4 w-4 text-sky-300" />
                <span className="text-xs font-semibold text-white">Open Project File</span>
                <span className="text-[10.5px] text-slate-400">.velostudio.json</span>
              </button>
              <button
                type="button"
                onClick={() => setNewProjectWizardOpen(true)}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-[#E5731B]/50 bg-[#E5731B]/15 p-3.5 text-left hover:bg-[#E5731B]/25 transition-colors"
              >
                <FilePlus2 className="h-4 w-4 text-[#FDBA74]" />
                <span className="text-xs font-semibold text-white">New Ride Project</span>
                <span className="text-[10.5px] text-slate-400">Import video &amp; FIT</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProject(createInitialDemoProject());
                  setRide(createDemoRideTelemetry(false));
                  setGhostRide(createDemoRideTelemetry(true));
                  setPlayheadSec(4.2);
                  setSelection(null);
                  setProjectClosed(false);
                  notify('Loaded Alpine Pass demo ride.');
                }}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-white/12 bg-[#14171D] p-3.5 text-left hover:border-white/25 hover:bg-[#1D222B] transition-colors"
              >
                <PlayCircle className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-semibold text-white">Open Demo Ride</span>
                <span className="text-[10.5px] text-slate-400">Sample telemetry</span>
              </button>
            </div>

            {savedProjects.length > 0 && (
              <div className="mt-6">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Saved Projects on This Computer
                </div>
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {savedProjects.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => handleOpenSavedProject(sp)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#14171D] px-3 py-2 text-left hover:border-sky-400/50 hover:bg-[#1C212A] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-100">
                          {sp.name}
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-[10px] text-slate-400">
                          {sp.clips.length} clip{sp.clips.length === 1 ? '' : 's'} · {sp.aspectRatio}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-sky-300">Open →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </main>
      ) : (
        <>
          {/* MIDDLE WORKSPACE: LEFT DOCK | LIVE STAGE | RIGHT INSPECTOR */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftDock
          activeTab={leftTab}
          project={project}
          ride={ride}
          ghostRide={ghostRide}
          savedProjects={savedProjects}
          customPresets={customPresets}
          customStyles={customStyles}
          lastAutosaveLabel={lastAutosaveLabel}
          onRenameSession={handleRenameSession}
          onImportVideoFiles={handleImportVideoFiles}
          onImportRearCamFile={handleImportRearCamFile}
          onUpdateRearCam={handleUpdateRearCam}
          onAutoSyncByClock={handleAutoSyncByClock}
          onImportTelemetryFile={handleImportTelemetry}
          onImportMusicFile={handleImportMusic}
          onImportMusicFiles={handleImportMusicFiles}
          onLoadBundledMusic={handleLoadBundledMusic}
          onRemoveMusicTrack={handleRemoveMusicTrack}
          onToggleMusicTrackMute={handleToggleMusicTrackMute}
          onJumpToHighlight={(rideTimeSec) => {
            const tlSec = mapRideTimeToTimeline(
              rideTimeSec,
              project.clips,
              project.syncOffsetMs
            );
            setPlayheadSec(introDurationSec + tlSec);
            notify(`Jumped to highlight @ ${tlSec.toFixed(1)}s`);
          }}
          onBuildHighlightReel={handleBuildHighlightReel}
          onRelinkClipFile={handleRelinkClipFile}
          onSelectStyle={handleSelectStyle}
          onSelectCustomStyle={handleSelectCustomStyle}
          onOpenAddStyleModal={() => setAddStyleModalOpen(true)}
          onDeleteCustomStyle={handleDeleteCustomStyle}
          onExportCustomStyle={(cs) => {
            exportStyleJsonFile(cs);
            notify(`Exported ${cs.name}.velostyle.json`);
          }}
          onUpdateHud={updateHud}
          onSaveCustomPreset={(name) => {
            const next = saveCustomPreset(name, project.hud);
            setCustomPresets(next);
            notify(`Saved custom HUD preset "${name}".`);
          }}
          onApplyCustomPreset={(preset) => {
            setProject((prev) => ({ ...prev, hud: { ...prev.hud, ...preset.hud } }));
            notify(`Applied preset "${preset.name}".`);
          }}
          onDeleteCustomPreset={(id) => {
            setCustomPresets(deleteCustomPreset(id));
          }}
          onSaveProject={() => {
            const list = saveProjectToLibrary(project);
            setSavedProjects(list);
            saveAutosaveProject(project);
            setLastAutosaveLabel('just now');
            notify('Saved project snapshot locally.');
          }}
          onLoadProject={(proj) => {
            setProject(hydrateProject(proj));
            setPlayheadSec(0);
            setSelection(null);
            notify(`Opened project "${proj.name}".`);
          }}
          onDeleteProject={(id) => {
            setSavedProjects(deleteSavedProject(id));
          }}
          onExportProjectJson={() => {
            exportProjectFile(project);
            notify('Exported .velostudio.json project file.');
          }}
          onImportProjectJson={async (file) => {
            try {
              const parsed = JSON.parse(await file.text()) as StudioProject;
              if (!parsed || !Array.isArray(parsed.clips) || !parsed.hud) {
                throw new Error('Invalid project file.');
              }
              setProject(hydrateProject(parsed));
              notify(`Loaded project file: ${parsed.name}`);
            } catch {
              notify('Could not open that project file.');
            }
          }}
          onResetDemo={() => {
            setProject(createInitialDemoProject());
            setRide(createDemoRideTelemetry(false));
            setGhostRide(createDemoRideTelemetry(true));
            setPlayheadSec(4.2);
            setSelection(null);
            notify('Reset workspace to Alpine Pass demo ride.');
          }}
          onOpenNewProjectWizard={() => setNewProjectWizardOpen(true)}
          selectedCutClipId={
            selection?.kind === 'transition' || selection?.kind === 'clip'
              ? selection.id
              : project.clips[0]?.id ?? null
          }
          onApplyTransition={handleApplyTransition}
          onApplyTransitionToAll={handleApplyTransitionToAll}
          onSelectTransitionCut={(clipId) => setSelection({ kind: 'transition', id: clipId })}
          onPreviewTransitionCut={handlePreviewTransitionCut}
          onTransitionDragChange={setDraggingTransition}
          playheadSec={playheadSec}
          introDurationSec={introDurationSec}
          onImportVideoUrl={handleImportVideoUrl}
          importingVideoUrl={importingVideoUrl}
          onTranscodeClip={handleTranscodeClip}
          transcodingClipIds={transcodingClipIds}
          clipStatusMap={clipStatusMap}
          onDetectBeats={handleDetectBeats}
          detectingBeats={detectingBeats}
          onApplyBeatSync={handleApplyBeatSync}
          onUpdateIntroSlate={handleUpdateIntroSlate}
          onJumpToIntroSlate={handleJumpToIntroSlate}
          onAddGroupRider={handleAddGroupRider}
          onUpdateGroupRider={handleUpdateGroupRider}
          onDeleteGroupRider={handleDeleteGroupRider}
          onImportGroupRiderTelemetry={handleImportGroupRiderTelemetry}
          onAddSponsorPopup={handleAddSponsorPopup}
          onUpdateSponsorPopup={handleUpdateSponsorPopup}
          onDeleteSponsorPopup={handleDeleteSponsorPopup}
          onAutoScheduleSponsorPopups={handleAutoScheduleSponsorPopups}
          onUpdateMvrCard={handleUpdateMvrCard}
          onJumpToMvrCard={handleJumpToMvrCard}
          onJumpToOutroCard={handleJumpToOutroCard}
          mediaBin={mediaBin}
          activeSourceBinId={activeSourceBinId}
          onImportFilesToBin={handleImportFilesToBin}
          onPreviewBinItem={handlePreviewBinItem}
          onAddBinItemToTimeline={handleAddBinItemToTimeline}
          onRemoveBinItem={handleRemoveBinItem}
          onAddLocationWaypoint={handleAddLocationWaypoint}
          onUpdateLocationWaypoint={handleUpdateLocationWaypoint}
          onDeleteLocationWaypoint={handleDeleteLocationWaypoint}
          onJumpToTime={(sec) => {
            setIsPlaying(false);
            setPlayheadSec(sec);
          }}
          onAutoDetectLocations={handleAutoDetectLocations}
          detectingLocations={detectingLocations}
        />

        {showSourceMonitor && (
          <SourceMonitor
            items={mediaBin}
            activeItemId={activeSourceBinId}
            onSelectItem={setActiveSourceBinId}
            onUpdateItem={handleUpdateBinItem}
            onImportFilesToBin={handleImportFilesToBin}
            onAddToTimeline={handleAddBinItemToTimeline}
            onTranscodeBinItem={handleTranscodeBinItem}
            onClose={() => setShowSourceMonitor(false)}
            compact
          />
        )}

        <PreviewStage
          project={project}
          activeCustomStyle={activeCustomStyle}
          ride={ride}
          ghostRide={ghostRide}
          playheadSec={playheadSec}
          totalDurationSec={totalDurationSec}
          isPlaying={isPlaying}
          activeTool={activeTool}
          selection={selection}
          chromaPreview={chromaPreview}
          videoFrameTick={videoFrameTick}
          videoElementsRef={videoElementsRef}
          rearVideoRef={rearVideoRef}
          clipStatusMap={clipStatusMap}
          previewPausedForExport={isExporting && disablePreviewDuringRender}
          exportProgress={exportProgress}
          exportStatus={exportStatus}
          onTogglePreviewDuringExport={() =>
            setDisablePreviewDuringRender((prev) => !prev)
          }
          onRelinkClipFile={handleRelinkClipFile}
          onTranscodeClip={handleTranscodeClip}
          transcodingClipIds={transcodingClipIds}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSeek={(sec) => setPlayheadSec(sec)}
          onSetAspectRatio={(ar: AspectRatio) =>
            setProject((prev) => ({
              ...prev,
              aspectRatio: ar,
              hud: {
                ...prev.hud,
                widgets: createDefaultWidgetOffsets(),
              },
            }))
          }
          onToggleSafeZone={() =>
            updateHud({ showSafeZone: !project.hud.showSafeZone })
          }
          onToggleChromaPreview={() => setChromaPreview((c) => !c)}
          onSetTool={setActiveTool}
          onSelect={setSelection}
          onDragWidget={(key: WidgetKey, dx: number, dy: number) =>
            setProject((prev) => ({
              ...prev,
              hud: {
                ...prev.hud,
                widgets: {
                  ...prev.hud.widgets,
                  [key]: {
                    ...(prev.hud.widgets[key] ?? {
                      dx: 0,
                      dy: 0,
                      scale: 1,
                      visible: true,
                    }),
                    dx,
                    dy,
                  },
                },
              },
            }))
          }
          onDragText={(id, x, y) =>
            setProject((prev) => ({
              ...prev,
              textOverlays: prev.textOverlays.map((t) =>
                t.id === id ? { ...t, x, y } : t
              ),
            }))
          }
          onDragTracker={handleDragTracker}
          onCreateTextAt={handleCreateTextAt}
          onCreateTrackerAt={handleCreateTrackerAt}
          onCaptureThumbnail={handleCaptureThumbnail}
          showSourceMonitor={showSourceMonitor}
          onToggleSourceMonitor={() => setShowSourceMonitor((v) => !v)}
        />

        <RightInspector
          project={project}
          ride={ride}
          activeCustomStyle={activeCustomStyle}
          selection={selection}
          playheadSec={playheadSec}
          onClearSelection={() => setSelection(null)}
          onUpdateClip={(clipId, patch) =>
            setProject((prev) => ({
              ...prev,
              clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
            }))
          }
          onDeleteClip={(clipId) => {
            setProject((prev) => ({
              ...prev,
              clips: prev.clips.filter((c) => c.id !== clipId),
            }));
            setSelection(null);
          }}
          onRelinkClipFile={handleRelinkClipFile}
          onTranscodeClip={handleTranscodeClip}
          transcodingClipIds={transcodingClipIds}
          clipStatusMap={clipStatusMap}
          hasCopiedClip={hasCopiedClip}
          onCopyClip={handleCopyClip}
          onPasteClip={handlePasteClip}
          onUpdateTracker={(trackerId, patch) =>
            setProject((prev) => ({
              ...prev,
              riderTrackers: prev.riderTrackers.map((t) =>
                t.id === trackerId ? { ...t, ...patch } : t
              ),
            }))
          }
          onAddOrUpdateTrackerKeyframe={handleAddOrUpdateTrackerKeyframe}
          onAutoTrackRider={(trackerId) => void handleAutoTrackRider(trackerId)}
          autoTrackBusyId={autoTrackBusyId}
          autoTrackProgress={autoTrackProgress}
          onDeleteTracker={(trackerId) => {
            setProject((prev) => ({
              ...prev,
              riderTrackers: prev.riderTrackers.filter((t) => t.id !== trackerId),
            }));
            setSelection(null);
          }}
          onUpdateText={(textId, patch) =>
            setProject((prev) => ({
              ...prev,
              textOverlays: prev.textOverlays.map((t) =>
                t.id === textId ? { ...t, ...patch } : t
              ),
            }))
          }
          onDeleteText={(textId) => {
            setProject((prev) => ({
              ...prev,
              textOverlays: prev.textOverlays.filter((t) => t.id !== textId),
            }));
            setSelection(null);
          }}
          onUpdateGraphic={(graphicId, patch) =>
            setProject((prev) => ({
              ...prev,
              graphicOverlays: (prev.graphicOverlays ?? []).map((g) =>
                g.id === graphicId ? { ...g, ...patch } : g
              ),
            }))
          }
          onDeleteGraphic={(graphicId) => {
            setProject((prev) => ({
              ...prev,
              graphicOverlays: (prev.graphicOverlays ?? []).filter((g) => g.id !== graphicId),
            }));
            setSelection(null);
          }}
          onUpdateOverlayVideo={(overlayId, patch) =>
            setProject((prev) => ({
              ...prev,
              overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
                ov.id === overlayId ? { ...ov, ...patch } : ov
              ),
            }))
          }
          onDeleteOverlayVideo={(overlayId) => {
            const v = videoElementsRef.current.get(overlayId);
            if (v) {
              v.pause();
              v.remove();
              videoElementsRef.current.delete(overlayId);
            }
            setProject((prev) => ({
              ...prev,
              overlayVideoClips: (prev.overlayVideoClips ?? []).filter((ov) => ov.id !== overlayId),
            }));
            setSelection(null);
          }}
          onUpdateExtraAudio={(audioId, patch) =>
            setProject((prev) => ({
              ...prev,
              extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
                ea.id === audioId ? { ...ea, ...patch } : ea
              ),
            }))
          }
          onDeleteExtraAudio={(audioId) => {
            const a = extraAudioElsRef.current.get(audioId);
            if (a) {
              a.pause();
              extraAudioElsRef.current.delete(audioId);
            }
            setProject((prev) => ({
              ...prev,
              extraAudioClips: (prev.extraAudioClips ?? []).filter((ea) => ea.id !== audioId),
            }));
            setSelection(null);
          }}
          onSplitExtraAudio={(audioId) => handleSplitItemAt('extraAudio', audioId, playheadSec)}
          onDuplicateExtraAudio={(audioId) => handleDuplicateItem('extraAudio', audioId)}
          onSplitMusic={() => handleSplitItemAt('music', 'music', playheadSec)}
          onDeleteMusic={() => handleRemoveMusicTrack('primary')}
          onUpdateHud={updateHud}
          onResetWidgets={() => updateHud({ widgets: createDefaultWidgetOffsets() })}
          onUpdateIntroSlate={handleUpdateIntroSlate}
          onJumpToIntroSlate={handleJumpToIntroSlate}
          onUpdateMvrCard={handleUpdateMvrCard}
          onJumpToMvrCard={handleJumpToMvrCard}
          onUpdateOutroCard={handleUpdateOutroCard}
          onJumpToOutroCard={handleJumpToOutroCard}
          onUpdateSyncOffset={(ms) =>
            setProject((prev) => ({ ...prev, syncOffsetMs: ms }))
          }
          onAutoSyncByClock={handleAutoSyncByClock}
          onImportTelemetryFile={(file) => void handleImportTelemetry(file, false)}
          onOpenRideSyncStudio={(clipId) => {
            setRideSyncStudioClipId(clipId ?? null);
            setRideSyncStudioOpen(true);
          }}
          onSetDriftPin={handleSetDriftPin}
          onClearDriftPins={handleClearDriftPins}
          onMarkLapAtPlayhead={handleMarkLapAtPlayhead}
          onClearCustomLaps={handleClearCustomLaps}
          onAddSegment={handleAddSegment}
          onUpdateSegment={handleUpdateSegment}
          onDeleteSegment={handleDeleteSegment}
          onAddHudFadeRange={handleAddHudFadeRange}
          onUpdateHudFadeRange={handleUpdateHudFadeRange}
          onDeleteHudFadeRange={handleDeleteHudFadeRange}
          audioLevel01={audioLevel01}
          onUpdateAudio={(patch: Partial<AudioConfig>) =>
            setProject((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }))
          }
          onPreviewTransitionCut={handlePreviewTransitionCut}
          onApplyTransitionToAll={handleApplyTransitionToAll}
        />
      </div>

      {/* BOTTOM DOCK: ADOBE PREMIERE PRO 2026 MULTI-TRACK TIMELINE */}
      <PremiereTimeline
        project={project}
        ride={ride}
        playheadSec={playheadSec}
        activeTool={activeTool}
        selection={selection}
        draggingTransition={draggingTransition}
        audioLevel01={audioLevel01}
        inOutRange={inOutRange}
        loopInOut={loopInOut}
        onSetInOutRange={setInOutRange}
        onToggleLoopInOut={() => setLoopInOut((l) => !l)}
        onSetTool={setActiveTool}
        onSeek={setPlayheadSec}
        onSelect={setSelection}
        onSplitClipAt={handleSplitClipAt}
        onTrimClip={handleTrimClip}
        onSlipClip={handleSlipClip}
        onRateStretchClip={handleRateStretchClip}
        onReorderClips={handleReorderClips}
        onMoveClip={handleMoveClip}
        onMoveCard={handleMoveCard}
        onCloseV1Gap={handleCloseV1Gap}
        onTrimTracker={handleTrimTracker}
        onTrimText={handleTrimText}
        onTrimGraphic={handleTrimGraphic}
        onTrimSponsor={handleTrimSponsor}
        onTrimOverlayVideo={handleTrimOverlayVideo}
        onTrimExtraAudio={handleTrimExtraAudio}
        onTrimMusic={handleTrimMusic}
        onResizeIntroDuration={(durationSec) => handleUpdateIntroSlate({ durationSec })}
        onResizeMvrDuration={(durationSec) => handleUpdateMvrCard({ durationSec })}
        onResizeOutroDuration={(durationSec) => handleUpdateOutroCard({ durationSec })}
        onUpdateSegment={handleUpdateSegment}
        onMoveMarker={handleMoveMarker}
        onUpdateHudFadeRange={handleUpdateHudFadeRange}
        onUpdateRearCamSync={handleUpdateRearCamSync}
        onDropBinItemToTimeline={handleDropBinItemToTimeline}
        onMoveItem={handleMoveItem}
        onSplitItemAt={handleSplitItemAt}
        onDeleteItem={handleDeleteItem}
        onDuplicateItem={handleDuplicateItem}
        onAutoTrackRider={(trackerId) => void handleAutoTrackRider(trackerId)}
        onToggleItemMute={handleToggleItemMute}
        onClipStartAtPlayhead={handleClipStartAtPlayhead}
        onClipEndAtPlayhead={handleClipEndAtPlayhead}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onQuickAddText={handleQuickAddText}
        onAddGraphicFiles={handleAddGraphicFiles}
        onQuickAddTracker={handleQuickAddTracker}
        onImportVideoFiles={handleImportVideoFiles}
        onAddOverlayVideoFiles={handleAddOverlayVideoFiles}
        onImportRearCamFile={handleImportRearCamFile}
        onImportMusicFile={handleImportMusic}
        onAddExtraAudioFiles={handleAddExtraAudioFiles}
        onImportGhostFitFile={(file) => void handleImportTelemetry(file, true)}
        onAddGroupFitFiles={(files) => void handleAddGroupFitFiles(files)}
        onApplyTransition={handleApplyTransition}
        onResizeTransition={handleResizeTransition}
        onUpdateTrackMeta={(patch: Partial<TrackMeta>) =>
          setProject((prev) => ({
            ...prev,
            trackMeta: { ...prev.trackMeta, ...patch },
          }))
        }
        onUpdateAudio={(patch: Partial<AudioConfig>) =>
          setProject((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }))
        }
        onUpdateSyncOffset={(ms: number) =>
          setProject((prev) => ({ ...prev, syncOffsetMs: ms }))
        }
        onAddMarkerAtPlayhead={handleMarkLapAtPlayhead}
        onOpenTransitionsPanel={() => setLeftTab('transitions')}
        onRenameSession={handleRenameSession}
        hasCopiedClip={hasCopiedClip}
        onCopyClip={() => handleCopyClip()}
        onPasteClip={handlePasteClip}
      />

      {/* COLLAPSIBLE D3 ELEVATION & SPEED PROFILE CHART */}
      <TelemetryProfileChart
        project={project}
        ride={ride}
        playheadSec={playheadSec}
        onSeek={setPlayheadSec}
      />
        </>
      )}

      {/* CLOSE PROJECT CONFIRMATION MODAL */}
      {closeProjectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setCloseProjectModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-white/12 bg-[#181B20] p-5 shadow-2xl"
          >
            <h2 className="text-sm font-bold text-white">Close Project?</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Do you want to save <span className="font-semibold text-white">"{project.name}"</span> before closing it?
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloseProjectModalOpen(false)}
                className="rounded-md border border-white/12 bg-[#111317] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleCloseProject(false)}
                className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors"
              >
                Close Without Saving
              </button>
              <button
                type="button"
                onClick={() => handleCloseProject(true)}
                className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
              >
                <Save className="h-3.5 w-3.5" />
                Save &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <ExportModal
        open={exportModalOpen}
        aspectRatio={project.aspectRatio}
        totalDurationSec={totalDurationSec}
        defaultIncludeOutro={project.hud.showOutroCard}
        isExporting={isExporting}
        progress={exportProgress}
        statusText={exportStatus}
        exportError={exportError}
        unavailableClips={unavailableExportClips}
        onRelinkClipFile={handleRelinkClipFile}
        onClearExportError={() => {
          setExportError(null);
          setUnavailableExportClips([]);
        }}
        disablePreviewDuringRender={disablePreviewDuringRender}
        onToggleDisablePreviewDuringRender={setDisablePreviewDuringRender}
        onClose={() => {
          setExportError(null);
          setUnavailableExportClips([]);
          setExportModalOpen(false);
        }}
        onStartExport={handleStartExport}
        onCancelExport={() => {
          exportCancelRef.current = true;
          const activeId = activeRenderJobIdRef.current;
          if (activeId) {
            void fetch(`/api/render-export/${activeId}/cancel`, { method: 'POST' }).catch(
              () => {}
            );
          }
        }}
        onOpenDesktopInstall={() => setInstallModalOpen(true)}
      />

      <DesktopInstallModal
        open={installModalOpen}
        canNativePrompt={pwa.canNativePrompt}
        isInstalled={pwa.isInstalled}
        isIOS={pwa.isIOS}
        defaultStudioUrl={updater.config.studioUrl}
        defaultGithubRepo={updater.config.githubRepo}
        defaultGithubBranch={updater.config.githubBranch}
        onClose={() => setInstallModalOpen(false)}
        onTriggerNativeInstall={pwa.triggerNativeInstall}
        onOpenUpdater={() => setUpdateModalOpen(true)}
      />

      <AppUpdateModal
        open={updateModalOpen}
        isInstalled={pwa.isInstalled}
        isElectronDesktop={updater.isElectronDesktop}
        config={updater.config}
        status={updater.status}
        checking={updater.checking}
        applying={updater.applying}
        swUpdateReady={updater.swUpdateReady}
        hasPendingUpdate={updater.hasPendingUpdate}
        error={updater.error}
        steps={updater.steps}
        lastMessage={updater.lastMessage}
        onClose={() => setUpdateModalOpen(false)}
        onUpdateConfig={updater.updateConfig}
        onCheckForUpdates={updater.checkForUpdates}
        onApplyGitHubLocalUpdate={updater.applyGitHubLocalUpdate}
        onApplyStudioCacheRefresh={updater.applyStudioCacheRefresh}
        onOpenInstallModal={() => setInstallModalOpen(true)}
      />

      <AddStyleModal
        open={addStyleModalOpen}
        existingCustomCount={customStyles.length}
        onClose={() => setAddStyleModalOpen(false)}
        onImportStyles={handleImportCustomStyles}
      />

      <NewProjectWizardModal
        open={newProjectWizardOpen}
        onClose={() => setNewProjectWizardOpen(false)}
        onComplete={handleCompleteNewProjectWizard}
      />

      <TutorialVideoModal
        open={tutorialModalOpen}
        onClose={() => setTutorialModalOpen(false)}
        onJumpAction={(action: TutorialQuickAction) => {
          if (action === 'new-ride') setNewProjectWizardOpen(true);
          else if (action === 'styles') setLeftTab('styles');
          else if (action === 'transitions') setLeftTab('transitions');
          else if (action === 'export') setExportModalOpen(true);
        }}
      />

      <RideSyncStudioModal
        open={rideSyncStudioOpen}
        onClose={() => setRideSyncStudioOpen(false)}
        project={project}
        ride={ride}
        initialClipId={rideSyncStudioClipId}
        onUpdateClip={(clipId, patch) =>
          setProject((prev) => ({
            ...prev,
            clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
          }))
        }
        onShiftAllClips={(deltaSec, excludeClipId) => {
          const maxRide = Math.max(1, rideRef.current.summary.durationSec);
          setProject((prev) => {
            const placements = computeTimelinePlacements(prev.clips).placements;
            return {
              ...prev,
              clips: prev.clips.map((c) => {
                if (excludeClipId && c.id === excludeClipId) return c;
                const pl = placements.find((p) => p.clip.id === c.id);
                const base =
                  typeof c.rideStartSec === 'number' && Number.isFinite(c.rideStartSec)
                    ? c.rideStartSec
                    : pl?.rideStartSec ?? 0;
                const next = Number(Math.max(0, Math.min(maxRide, base + deltaSec)).toFixed(2));
                return { ...c, rideStartSec: next, syncSource: 'manual' };
              }),
            };
          });
          notify(
            `Shifted all other clips by ${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(1)}s on the .FIT timeline.`
          );
        }}
        onAutoSyncAll={(opts) => void handleAutoSyncByClock(opts)}
        onAnchorSyncFromClip={handleAnchorSyncFromClip}
        onSortClipsByRideTime={handleSortClipsByRideTime}
        onImportTelemetryFile={(file) => void handleImportTelemetry(file, false)}
        onJumpMainPlayheadToClip={(clipId) => {
          const pl = computeTimelinePlacements(project.clips).placements.find(
            (p) => p.clip.id === clipId
          );
          if (pl) {
            setPlayheadSec(introDurationSec + pl.timelineStartSec + 0.05);
            setSelection({ kind: 'clip', id: clipId });
            setRideSyncStudioOpen(false);
          }
        }}
      />

      {/* OFFLINE INDICATOR (PWA) */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-amber-500/40 bg-[#181B20] px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg">
          <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          Offline Mode — Cached studio &amp; vector map fallback active
        </div>
      )}

      {/* TOAST FEEDBACK */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-md border border-white/15 bg-[#181B20]/95 px-4 py-2 text-xs font-medium text-slate-100 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

