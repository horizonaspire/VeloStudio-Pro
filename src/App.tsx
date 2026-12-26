import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, MonitorDown, Plus, Redo2, RefreshCw, Undo2, Upload, WifiOff } from 'lucide-react';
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
} from './engine/stageCompositor';
import {
  deleteCustomPreset,
  deleteSavedProject,
  exportProjectFile,
  exportStyleJsonFile,
  listCustomPresets,
  listCustomStyles,
  listSavedProjects,
  loadAutosaveProject,
  saveAutosaveProject,
  saveCustomPreset,
  saveCustomStylesList,
  saveProjectToLibrary,
  type SavedCustomPreset,
} from './engine/storage';
import {
  computeClockAutoSyncOffsetMs,
  computeTimelinePlacements,
  evaluateTelemetryAtTimelineTime,
  extractGoproGpmfTelemetry,
  mapRideTimeToTimeline,
  mapTimelineToRideTime,
  parseTelemetryFile,
  readVideoCreationEpochMs,
} from './engine/telemetryParser';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { useAppUpdater } from './hooks/useAppUpdater';
import { LeftDock, type LeftTab } from './components/LeftDock';
import { RightInspector, type SelectionTarget } from './components/RightInspector';
import { PreviewStage } from './components/PreviewStage';
import { SourceMonitor } from './components/SourceMonitor';
import { PremiereTimeline } from './components/PremiereTimeline';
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
  const [importingVideoUrl, setImportingVideoUrl] = useState(false);
  const [detectingBeats, setDetectingBeats] = useState(false);
  const [hasCopiedClip, setHasCopiedClip] = useState(false);
  const copiedClipRef = useRef<{ clip: VideoClip; sourceClipId: string } | null>(null);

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

  const activeCustomStyle = useMemo(
    () =>
      project.hud.customStyleId
        ? customStyles.find((s) => s.id === project.hud.customStyleId) ?? null
        : null,
    [project.hud.customStyleId, customStyles]
  );

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState('Preparing compositor...');
  const exportCancelRef = useRef(false);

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
  const mediaSourceMapRef = useRef<WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>>(
    new WeakMap()
  );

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
        mediaSourceMapRef.current.set(el, src);
        if (track === 'a1' && windFilterRef.current) {
          src.connect(windFilterRef.current);
        } else if (track === 'a2' && a2GainRef.current) {
          src.connect(a2GainRef.current);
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
  const introDurationSec = project.introSlate?.enabled
    ? Math.max(2, project.introSlate.durationSec || 3)
    : 0;
  const mvrDurationSec = project.mvrCard?.enabled
    ? Math.max(2, project.mvrCard.durationSec || 4)
    : 0;
  const outroEnabled = project.outroCard
    ? project.outroCard.enabled
    : project.hud.showOutroCard;
  const outroDurationSec = outroEnabled
    ? Math.max(2, project.outroCard?.durationSec || 4)
    : 0;
  const fullTimelineSec =
    introDurationSec + totalDurationSec + mvrDurationSec + outroDurationSec;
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
      vid.style.width = '2px';
      vid.style.height = '2px';

      if (videoPoolRef.current) {
        videoPoolRef.current.appendChild(vid);
      }

      let lastBump = 0;
      const bumpFrame = () => {
        const now = performance.now();
        if (now - lastBump > 28) {
          lastBump = now;
          setVideoFrameTick((t) => (t + 1) % 1_000_000);
        }
      };
      const bumpImmediate = () => setVideoFrameTick((t) => (t + 1) % 1_000_000);

      vid.addEventListener('loadeddata', () => {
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

  // Universal FFmpeg server transcoder -> browser-guaranteed H.264 MP4 (yuv420p + faststart)
  const transcodeFileToPlayableUrl = useCallback(
    async (file: File, clipId: string, opts?: { isRear?: boolean; isOverlay?: boolean }) => {
      if (transcodedClipSetRef.current.has(clipId)) return;
      transcodedClipSetRef.current.add(clipId);
      setTranscodingClipIds((prev) => (prev.includes(clipId) ? prev : [...prev, clipId]));
      notify(`Converting "${file.name}" to universal H.264 MP4 for smooth preview...`);

      try {
        const res = await fetch('/api/transcode-preview', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Filename': encodeURIComponent(file.name),
          },
          body: file,
        });

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({ error: 'Transcode failed' }));
          throw new Error(errBody.error || `Transcode HTTP ${res.status}`);
        }

        const data = (await res.json()) as { url: string; durationSec?: number };
        const vid = attachVideoElement(clipId, data.url, { isRear: opts?.isRear });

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
            return {
              ...prev,
              clips: prev.clips.map((c) =>
                c.id === clipId
                  ? {
                      ...c,
                      videoUrl: data.url,
                      sourceDurationSec: safeDur,
                      trimStartSec: Math.min(c.trimStartSec, Math.max(0, safeDur - 0.5)),
                      trimEndSec:
                        c.trimEndSec <= 0.5 || c.trimEndSec > safeDur || c.sourceDurationSec === 15
                          ? safeDur
                          : c.trimEndSec,
                    }
                  : c
              ),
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
            return {
              ...prev,
              clips: prev.clips.map((c) =>
                c.id === clipId ? { ...c, videoUrl: data.url } : c
              ),
            };
          });
        }

        notify(`Ready! "${file.name}" converted to universal H.264 MP4.`);
      } catch (err) {
        transcodedClipSetRef.current.delete(clipId);
        notify(
          err instanceof Error
            ? `Format fix failed: ${err.message}`
            : 'Could not convert video format on server.'
        );
      } finally {
        setTranscodingClipIds((prev) => prev.filter((id) => id !== clipId));
      }
    },
    [attachVideoElement, notify, setProject, totalDurationSec]
  );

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
    const rideTlSec = playheadSec - introDurationSec;
    const inRidePhase = rideTlSec >= 0 && rideTlSec < totalDurationSec;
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

    // Update Web Audio Wind Noise Filter & Track Gains
    if (windFilterRef.current) {
      windFilterRef.current.frequency.value =
        project.audio.windNoiseReducer === 'strong'
          ? 340
          : project.audio.windNoiseReducer === 'light'
          ? 175
          : 20;
    }
    if (a1GainRef.current) {
      const clipVol = activePlacement ? activePlacement.clip.volume : 1;
      a1GainRef.current.gain.value = a1EffectiveMuted
        ? 0
        : Math.max(0, Math.min(1.5, project.audio.a1Volume * clipVol));
    }
    if (a2GainRef.current) {
      const fadeIn = project.audio.musicFadeInSec ?? 1.2;
      const fadeOut = project.audio.musicFadeOutSec ?? 2.0;
      let fadeMult = 1;
      if (fadeIn > 0 && playheadSec < fadeIn) {
        fadeMult = Math.min(fadeMult, Math.max(0, playheadSec / fadeIn));
      }
      const rem = fullTimelineSec - playheadSec;
      if (fadeOut > 0 && rem < fadeOut) {
        fadeMult = Math.min(fadeMult, Math.max(0, rem / fadeOut));
      }
      a2GainRef.current.gain.value = a2EffectiveMuted
        ? 0
        : Math.max(0, Math.min(1.5, project.audio.a2Volume * fadeMult));
    }

    videoElementsRef.current.forEach((vid, clipId) => {
      const ovClip = (project.overlayVideoClips ?? []).find((ov) => ov.id === clipId);
      if (ovClip) {
        if (inRidePhase && rideTlSec >= ovClip.startTimeSec && rideTlSec <= ovClip.endTimeSec) {
          const localSrc = ovClip.trimStartSec + (rideTlSec - ovClip.startTimeSec);
          vid.playbackRate = 1;
          const routedViaWebAudio = mediaSourceMapRef.current.has(vid);
          vid.muted = routedViaWebAudio ? false : ovClip.muted || a1EffectiveMuted;
          vid.volume = routedViaWebAudio ? 1 : Math.max(0, Math.min(1, ovClip.volume));
          const maxDrift = isPlaying ? 0.45 : 0.05;
          if (Math.abs(vid.currentTime - localSrc) > maxDrift) {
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
            vid.play().catch(() => {
              vid.muted = true;
              vid.play().catch(() => {});
            });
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
        vid.muted = routedViaWebAudio ? false : a1EffectiveMuted;
        vid.volume = routedViaWebAudio
          ? 1
          : Math.max(0, Math.min(1, project.audio.a1Volume * activePlacement.clip.volume));

        const maxDrift = isPlaying ? 0.45 : 0.04;
        if (Math.abs(vid.currentTime - localSrc) > maxDrift) {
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
          vid.play().catch(() => {
            // Autoplay fallback if unmuted audio was blocked
            vid.muted = true;
            vid.play().catch(() => {});
          });
        } else if (!isPlaying && !vid.paused) {
          vid.pause();
        }
      } else {
        if (!vid.paused) vid.pause();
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
      if (Math.abs(rearVid.currentTime - bounded) > (isPlaying ? 0.45 : 0.06)) {
        try {
          rearVid.currentTime = bounded;
        } catch {
          // ignore seek error before metadata
        }
      }
      if (isPlaying && rearVid.paused) {
        rearVid.play().catch(() => {});
      } else if (!isPlaying && !rearVid.paused) {
        rearVid.pause();
      }
    } else if (rearVid && !rearVid.paused) {
      rearVid.pause();
    }

    // Music Track A2 sync (plays smoothly from Intro Slate through Outro with fade-out)
    const music = musicAudioRef.current;
    if (music && project.audio.musicUrl) {
      const routedViaWebAudio = mediaSourceMapRef.current.has(music);
      music.muted = routedViaWebAudio ? false : a2EffectiveMuted;
      const fadeOut = project.audio.musicFadeOutSec ?? 2.0;
      const rem = fullTimelineSec - playheadSec;
      const fadeMult = fadeOut > 0 && rem < fadeOut ? Math.max(0, rem / fadeOut) : 1;
      music.volume = routedViaWebAudio
        ? 1
        : Math.max(0, Math.min(1, project.audio.a2Volume * fadeMult));
      if (isPlaying && music.paused && playheadSec < fullTimelineSec) {
        music.currentTime = playheadSec % Math.max(1, music.duration || 60);
        music.play().catch(() => {});
      } else if ((!isPlaying || playheadSec >= fullTimelineSec) && !music.paused) {
        music.pause();
      }
    }

    // Stacked Extra Audio layers (SFX, narration, secondary tracks)
    (project.extraAudioClips ?? []).forEach((ea) => {
      const el = extraAudioElsRef.current.get(ea.id);
      if (!el) return;
      const inRange = playheadSec >= ea.startTimeSec && playheadSec < ea.endTimeSec;
      const routedViaWebAudio = mediaSourceMapRef.current.has(el);
      el.muted = routedViaWebAudio ? false : ea.muted || a2EffectiveMuted;
      el.volume = routedViaWebAudio ? 1 : Math.max(0, Math.min(1, ea.volume));
      if (inRange) {
        const localTarget = Math.max(0, playheadSec - ea.startTimeSec);
        const bounded =
          Number.isFinite(el.duration) && el.duration > 0
            ? Math.min(el.duration - 0.02, localTarget)
            : localTarget;
        if (Math.abs(el.currentTime - bounded) > (isPlaying ? 0.45 : 0.08)) {
          try {
            el.currentTime = bounded;
          } catch {
            // ignore
          }
        }
        if (isPlaying && el.paused) {
          el.play().catch(() => {});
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
    isPlaying,
    placements,
    project.audio,
    project.rearCam,
    project.overlayVideoClips,
    project.extraAudioClips,
    totalDurationSec,
    fullTimelineSec,
  ]);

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

  // Smooth 60fps Playback Loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayheadSec((prev) => {
        const next = prev + dt;
        if (next >= fullTimelineSec) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, fullTimelineSec]);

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
      } else if (mod && key === 's') {
        e.preventDefault();
        saveAutosaveProject(project);
        const list = saveProjectToLibrary(project);
        setSavedProjects(list);
        notify('Project saved locally on this computer.');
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
      } else if (!mod && !e.altKey && key === 'z') {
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
    const lower = file.name.toLowerCase();
    const needsTranscode =
      lower.endsWith('.mkv') ||
      lower.endsWith('.avi') ||
      lower.endsWith('.mts') ||
      lower.endsWith('.m2ts') ||
      lower.endsWith('.lrv');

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

    if (needsTranscode) {
      void transcodeFileToPlayableUrl(file, 'rear-cam', { isRear: true });
    } else {
      const vid = attachVideoElement('rear-cam', url, { isRear: true });
      vid.onloadedmetadata = () => {
        window.setTimeout(() => {
          if (rearVideoRef.current && rearVideoRef.current.videoWidth === 0) {
            void transcodeFileToPlayableUrl(file, 'rear-cam', { isRear: true });
          }
        }, 550);
      };
    }

    notify(
      `Loaded Rear-Cam PiP: ${file.name}${
        autoSyncMs !== 0 ? ` (clock-synced ${(autoSyncMs / 1000).toFixed(1)}s)` : ''
      }`
    );
  };

  const handleAutoSyncByClock = () => {
    const primaryClip = project.clips[0];
    if (primaryClip?.creationEpochMs && ride.startEpochMs) {
      const res = computeClockAutoSyncOffsetMs(
        primaryClip.creationEpochMs,
        ride.startEpochMs,
        ride.summary.durationSec
      );
      setProject((prev) => ({ ...prev, syncOffsetMs: res.offsetMs }));
      notify(res.reason);
      return;
    }
    setProject((prev) => ({ ...prev, syncOffsetMs: 0 }));
    notify(
      'Clock Auto-Sync aligned to 0.00s. Import a camera MP4/MOV + .FIT/.GPX file to match UTC timestamps automatically.'
    );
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
      const needsImmediateTranscode = /\.(mkv|avi|mts|m2ts|insv|360|ts|flv|wmv)$/.test(lower);
      const url = URL.createObjectURL(file);

      const insertClip = (dur: number, creationEpochMs?: number) => {
        const newClip: VideoClip = {
          id: clipId,
          name: file.name,
          sourceType: 'file',
          videoUrl: url,
          creationEpochMs,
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
          clips:
            hasOnlyDemo && prev.clips.every((c) => c.sourceType === 'demo')
              ? [newClip]
              : prev.clips.some((c) => c.id === clipId)
              ? prev.clips.map((c) => (c.id === clipId ? newClip : c))
              : [...prev.clips, newClip],
        }));
        setPlayheadSec(introDurationSec);
      };

      if (needsImmediateTranscode) {
        insertClip(15);
        void transcodeFileToPlayableUrl(file, clipId);
        return;
      }

      const video = attachVideoElement(clipId, url);
      let handledMetadata = false;

      // Fallback timer: if browser can't parse codec metadata within 2.6s, auto-transcode via FFmpeg
      const probeTimer = window.setTimeout(() => {
        if (!handledMetadata) {
          insertClip(15);
          void transcodeFileToPlayableUrl(file, clipId);
        }
      }, 2600);

      video.onerror = () => {
        window.clearTimeout(probeTimer);
        if (!handledMetadata) {
          handledMetadata = true;
          insertClip(15);
        }
        void transcodeFileToPlayableUrl(file, clipId);
      };

      video.onloadedmetadata = async () => {
        window.clearTimeout(probeTimer);
        handledMetadata = true;
        const dur = Number.isFinite(video.duration) && video.duration > 0.5 ? video.duration : 15;
        const creationEpochMs = await readVideoCreationEpochMs(file, dur);
        insertClip(dur, creationEpochMs);

        // Detect GoPro HEVC 10-bit / H.265 audio-only decode (videoWidth === 0) and auto-fix via FFmpeg
        window.setTimeout(() => {
          const liveVid = videoElementsRef.current.get(clipId);
          if (liveVid && liveVid.videoWidth === 0) {
            void transcodeFileToPlayableUrl(file, clipId);
          } else {
            notify(`Imported video: ${file.name} (${dur.toFixed(1)}s)`);
          }
        }, 550);

        // Automatically extract GoPro GPMF embedded GPS telemetry if present in MP4
        if (lower.endsWith('.mp4')) {
          const gpmfRide = await extractGoproGpmfTelemetry(file, dur);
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
        }
      };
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
        const blob = await resp.blob();
        file = new File([blob], clip.name || 'clip.mp4', {
          type: blob.type || 'video/mp4',
        });
        rawFileMapRef.current.set(clipId, file);
      } catch {
        notify('Could not read clip bytes to re-encode. Try re-importing the file.');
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
    rawFileMapRef.current.set(clipId, file);
    transcodedClipSetRef.current.delete(clipId);
    const url = URL.createObjectURL(file);
    const video = attachVideoElement(clipId, url);
    video.onerror = () => {
      void transcodeFileToPlayableUrl(file, clipId);
    };
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0.5 ? video.duration : 15;
      setProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                name: file.name,
                videoUrl: url,
                sourceDurationSec: dur,
                trimEndSec: Math.min(c.trimEndSec, dur),
              }
            : c
        ),
      }));
      window.setTimeout(() => {
        const liveVid = videoElementsRef.current.get(clipId);
        if (liveVid && liveVid.videoWidth === 0) {
          void transcodeFileToPlayableUrl(file, clipId);
        } else {
          notify(`Relinked offline media: ${file.name}`);
        }
      }, 500);
    };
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

      reelClips.push({
        ...host.clip,
        id: newId,
        name: `${hl.label} (${hl.valueText})`,
        trimStartSec: Number(start.toFixed(2)),
        trimEndSec: Number(end.toFixed(2)),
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
    const rideElapsed = Math.max(0, playheadSec - introDurationSec);
    const inMvrCard =
      mvrDurationSec > 0 &&
      rideElapsed > totalDurationSec &&
      rideElapsed <= totalDurationSec + mvrDurationSec;
    const inOutro =
      outroDurationSec > 0 && rideElapsed > totalDurationSec + mvrDurationSec;
    const renderTime = Math.max(0, Math.min(rideElapsed, totalDurationSec));

    if (inIntroSlate && project.introSlate) {
      renderIntroSlateCard(
        ctx,
        w,
        h,
        ride,
        project.hud,
        project.introSlate,
        Math.min(1, playheadSec / introDurationSec)
      );
    } else {
      renderVideoTrack({
        ctx,
        width: w,
        height: h,
        timelineSec: renderTime,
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
          Math.min(1, (rideElapsed - totalDurationSec) / mvrDurationSec)
        );
      } else if (inOutro) {
        renderOutroCard(
          ctx,
          w,
          h,
          ride,
          project.hud,
          Math.min(1, (rideElapsed - totalDurationSec - mvrDurationSec) / outroDurationSec),
          project.outroCard
        );
      } else {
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
        renderOverlayVideos({
          ctx,
          width: w,
          height: h,
          timelineSec: renderTime,
          overlayVideos: project.overlayVideoClips,
          videoElements: videoElementsRef.current,
          v1Visible: project.trackMeta.v1Visible,
          chromaKeyMode: chromaPreview,
        });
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
        renderGraphicOverlays({
          ctx,
          width: w,
          height: h,
          timelineSec: renderTime,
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
        updateHud({ showGhostComparison: true });
        notify(`Loaded Ghost PR track: ${parsed.name} (${parsed.samples.length} samples)`);
      } else {
        setRide(parsed);
        const primaryClip = project.clips[0];
        if (primaryClip?.creationEpochMs && parsed.startEpochMs) {
          const sync = computeClockAutoSyncOffsetMs(
            primaryClip.creationEpochMs,
            parsed.startEpochMs,
            parsed.summary.durationSec
          );
          setProject((prev) => ({ ...prev, syncOffsetMs: sync.offsetMs }));
          notify(
            `Parsed ${parsed.sourceFormat}: ${parsed.name} · ${parsed.summary.totalDistanceKm} km (${
              sync.matched ? 'Auto-Synced' : '0.0s'
            })`
          );
        } else {
          setProject((prev) => ({ ...prev, syncOffsetMs: 0 }));
          notify(
            `Parsed ${parsed.sourceFormat}: ${parsed.name} · ${parsed.summary.totalDistanceKm} km`
          );
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to parse telemetry file.');
    }
  };

  const handleImportMusic = (file: File) => {
    const url = URL.createObjectURL(file);
    if (!musicAudioRef.current) {
      musicAudioRef.current = new Audio();
      musicAudioRef.current.crossOrigin = 'anonymous';
    }
    musicAudioRef.current.src = url;
    musicAudioRef.current.loop = true;
    setProject((prev) => ({
      ...prev,
      audio: { ...prev.audio, musicName: file.name, musicUrl: url, a2Muted: false },
    }));
    notify(`Added music track on A2: ${file.name} — analyzing beats...`);

    // Auto-analyze musical beats & drops in background
    detectAudioBeatsFromUrl(url, Math.max(totalDurationSec, 30))
      .then((detected) => {
        setProject((prev) => ({ ...prev, beatSync: detected }));
        notify(
          `Detected ${detected.bpm} BPM (${detected.beatTimesSec.length} beats, ${detected.dropTimesSec.length} drops) from ${file.name}`
        );
      })
      .catch(() => {});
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
    setSelection(null);
    setRide(nextRide);
    setGhostRide(nextGhostRide ?? null);
    setProject(nextProject);
    saveAutosaveProject(nextProject);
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

    // Register raw files and attach HTMLVideoElements (+ auto-transcode HEVC/MKV if needed)
    const fileLookup = new Map(clipFiles.map((cf) => [cf.id, cf]));
    nextProject.clips.forEach((clip) => {
      const entry = fileLookup.get(clip.id);
      if (entry) {
        rawFileMapRef.current.set(clip.id, entry.file);
        binFileMapRef.current.set(`bin-${clip.id}`, entry.file);
      }
      if (entry?.needsTranscode) {
        void transcodeFileToPlayableUrl(entry.file, clip.id);
      } else if (clip.videoUrl) {
        const vid = attachVideoElement(clip.id, clip.videoUrl);
        if (entry) {
          vid.onloadedmetadata = () => {
            window.setTimeout(() => {
              const live = videoElementsRef.current.get(clip.id);
              if (live && live.videoWidth === 0) {
                void transcodeFileToPlayableUrl(entry.file, clip.id);
              }
            }, 550);
          };
        }
      }
    });

    // Attach optional Rear-Cam PiP video element (+ auto-transcode if HEVC/MKV)
    if (rearCamFile && nextProject.rearCam?.videoUrl) {
      if (rearCamFile.needsTranscode) {
        void transcodeFileToPlayableUrl(rearCamFile.file, 'rear-cam', { isRear: true });
      } else {
        const rVid = attachVideoElement('rear-cam', nextProject.rearCam.videoUrl, { isRear: true });
        rVid.onloadedmetadata = () => {
          window.setTimeout(() => {
            if (rearVideoRef.current && rearVideoRef.current.videoWidth === 0) {
              void transcodeFileToPlayableUrl(rearCamFile.file, 'rear-cam', { isRear: true });
            }
          }, 550);
        };
      }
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
    const leftClip: VideoClip = {
      ...p.clip,
      trimEndSec: splitSourceSec,
    };
    const rightClip: VideoClip = {
      ...p.clip,
      id: `${p.clip.id}-part-${Date.now().toString(36).slice(-4)}`,
      name: `${p.clip.name} (Cut)`,
      trimStartSec: splitSourceSec,
    };

    if (p.clip.videoUrl) {
      attachVideoElement(rightClip.id, p.clip.videoUrl);
      const origFile = rawFileMapRef.current.get(p.clip.id);
      if (origFile) rawFileMapRef.current.set(rightClip.id, origFile);
    }

    setProject((prev) => {
      const idx = prev.clips.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const next = [...prev.clips];
      next.splice(idx, 1, leftClip, rightClip);
      return { ...prev, clips: next };
    });
    setSelection({ kind: 'clip', id: rightClip.id });
    notify('Sliced clip! Selected cut piece — press Ctrl+C to copy and Ctrl+V to paste.');
  };

  const handleTrimClip = (clipId: string, trimStartSec: number, trimEndSec: number) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, trimStartSec, trimEndSec } : c
      ),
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
      const next = [...prev.clips];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...prev, clips: next };
    });
    notify('Reordered clips on Track V1.');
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
      overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
        ov.id === overlayId ? { ...ov, startTimeSec, endTimeSec } : ov
      ),
    }));
  };

  const handleTrimExtraAudio = (audioId: string, startTimeSec: number, endTimeSec: number) => {
    setProject((prev) => ({
      ...prev,
      extraAudioClips: (prev.extraAudioClips ?? []).map((ea) =>
        ea.id === audioId ? { ...ea, startTimeSec, endTimeSec } : ea
      ),
    }));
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
      smoothing: 0.7,
      keyframes: [
        { timeSec: Number(start.toFixed(2)), x, y },
        { timeSec: Number(Math.max(start + 1, end).toFixed(2)), x: Math.min(0.92, x + 0.03), y },
      ],
    };
    setProject((prev) => ({
      ...prev,
      riderTrackers: [...prev.riderTrackers, newTracker],
    }));
    setSelection({ kind: 'tracker', id: newTracker.id });
    notify(`Stacked ${newTracker.riderName} tracker on Track V2.`);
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

      if (needsTranscode) {
        void transcodeFileToPlayableUrl(file, id, { isOverlay: true });
      } else {
        const vid = attachVideoElement(id, url);
        vid.onloadedmetadata = () => {
          const dur = Number.isFinite(vid.duration) && vid.duration > 0.5 ? vid.duration : 10;
          setProject((prev) => ({
            ...prev,
            overlayVideoClips: (prev.overlayVideoClips ?? []).map((ov) =>
              ov.id === id
                ? {
                    ...ov,
                    sourceDurationSec: dur,
                    endTimeSec: Number(
                      Math.min(totalDurationSec, ov.startTimeSec + Math.min(dur, 30)).toFixed(2)
                    ),
                  }
                : ov
            ),
          }));
          window.setTimeout(() => {
            const live = videoElementsRef.current.get(id);
            if (live && live.videoWidth === 0) {
              void transcodeFileToPlayableUrl(file, id, { isOverlay: true });
            }
          }, 550);
        };
      }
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
    const newTracker: RiderTracker = {
      id: `trk-${Date.now()}`,
      riderName: 'RIDER ' + (project.riderTrackers.length + 1),
      subLabel: 'PELOTON',
      showLiveMetrics: true,
      startTimeSec: Math.max(0, ridePlayheadSec),
      endTimeSec: Math.min(totalDurationSec, ridePlayheadSec + 8),
      color: '#F59E0B',
      pointerLength: 48,
      dotStyle: 'ring',
      pillOpacity: 0.9,
      smoothing: 0.7,
      keyframes: [
        { timeSec: Math.max(0, ridePlayheadSec), x, y },
        {
          timeSec: Math.min(totalDurationSec, ridePlayheadSec + 8),
          x: Math.min(0.95, x + 0.02),
          y,
        },
      ],
    };
    setProject((prev) => ({
      ...prev,
      riderTrackers: [...prev.riderTrackers, newTracker],
    }));
    setSelection({ kind: 'tracker', id: newTracker.id });
    setActiveTool('select');
    notify('Pinned moving rider tracker on track V2.');
  };

  const handleDragTracker = (id: string, x: number, y: number) => {
    setProject((prev) => ({
      ...prev,
      riderTrackers: prev.riderTrackers.map((tr) => {
        if (tr.id !== id) return tr;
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

  const handleJumpToIntroSlate = () => {
    const dur = Math.max(2, project.introSlate?.durationSec || 3);
    if (!project.introSlate?.enabled) {
      handleUpdateIntroSlate({ enabled: true });
    }
    setIsPlaying(false);
    setPlayheadSec(Math.max(0.4, dur * 0.55));
    notify('Previewing Peloton Roll-Call Intro Slate.');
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
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 18);
      const tag = cleanName
        .split(/\s+/)
        .map((w) => w[0]?.toUpperCase())
        .join('')
        .slice(0, 3) || 'FIT';
      const palette = ['#38BDF8', '#22C55E', '#E5731B', '#F43F5E', '#A855F7'];
      const idx = (project.groupRiders ?? []).length;
      const entry: GroupRiderEntry = {
        id: `gr-fit-${Date.now().toString(36)}`,
        name: cleanName || 'Teammate',
        tag,
        color: palette[idx % palette.length],
        powerOffsetPct: offsetPct,
        speedOffsetKph: Number(((parsed.summary.avgSpeedKph || 32) - (ride.summary.avgSpeedKph || 32)).toFixed(1)),
        weightKg: 70,
        telemetry: parsed,
      };
      setProject((prev) => ({
        ...prev,
        hud: { ...prev.hud, showLeaderboard: true },
        groupRiders: [...(prev.groupRiders ?? []), entry],
      }));
      notify(
        `Synced teammate "${entry.name}" (${Math.round(teammateAvgW)}W avg) to Peloton Leaderboard.`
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
    setPlayheadSec(introDurationSec + totalDurationSec + dur * 0.55);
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
    setPlayheadSec(introDurationSec + totalDurationSec + mvrDurationSec + dur * 0.55);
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
      const res = await fetch('/api/transcode-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Filename': encodeURIComponent(file.name),
        },
        body: file,
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ error: 'Transcode failed' }));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { url: string; durationSec?: number };
      setMediaBin((prev) =>
        prev.map((b) => {
          if (b.id !== binId) return b;
          const safeDur =
            data.durationSec && data.durationSec > 0.5
              ? Number(data.durationSec.toFixed(2))
              : b.durationSec;
          return {
            ...b,
            videoUrl: data.url,
            durationSec: safeDur,
            inSec: Math.min(b.inSec, Math.max(0, safeDur - 0.5)),
            outSec:
              b.outSec <= 0.5 || b.outSec > safeDur || b.durationSec === 15
                ? safeDur
                : b.outSec,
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

      const lower = file.name.toLowerCase();
      const needsImmediateTranscode = /\.(mkv|avi|mts|m2ts|insv|360|ts|flv|wmv)$/.test(lower);
      const url = URL.createObjectURL(file);

      const placeholderItem: MediaBinItem = {
        id: binId,
        name: file.name,
        sourceType: 'file',
        videoUrl: url,
        durationSec: 15,
        inSec: 0,
        outSec: 15,
        transcoding: needsImmediateTranscode,
        fileSizeBytes: file.size,
      };
      setMediaBin((prev) => [placeholderItem, ...prev]);

      if (needsImmediateTranscode) {
        void handleTranscodeBinItem(binId, file);
        return;
      }

      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.muted = true;
      probe.src = url;
      let resolved = false;

      const timer = window.setTimeout(() => {
        if (!resolved) {
          resolved = true;
          void handleTranscodeBinItem(binId, file);
        }
      }, 2600);

      probe.onerror = () => {
        window.clearTimeout(timer);
        if (!resolved) {
          resolved = true;
          void handleTranscodeBinItem(binId, file);
        }
      };

      probe.onloadedmetadata = async () => {
        window.clearTimeout(timer);
        if (resolved) return;
        resolved = true;
        const dur = Number.isFinite(probe.duration) && probe.duration > 0.5 ? Number(probe.duration.toFixed(2)) : 15;
        const creationEpochMs = await readVideoCreationEpochMs(file, dur);
        setMediaBin((prev) =>
          prev.map((b) =>
            b.id === binId
              ? { ...b, durationSec: dur, inSec: 0, outSec: dur, creationEpochMs }
              : b
          )
        );
        if (probe.videoWidth === 0) {
          void handleTranscodeBinItem(binId, file);
        }
      };
    });

    if (firstNewId) {
      setActiveSourceBinId(firstNewId);
      setShowSourceMonitor(true);
      notify(`Loaded ${fileArr.length} clip${fileArr.length > 1 ? 's' : ''} into Source Monitor — scrub & mark In/Out before adding to timeline.`);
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
      attachVideoElement(clipId, item.videoUrl);
      const rawFile = binFileMapRef.current.get(item.id);
      if (rawFile) rawFileMapRef.current.set(clipId, rawFile);
    }

    const newClip: VideoClip = {
      id: clipId,
      name: item.name,
      sourceType: item.sourceType,
      demoScene: item.demoScene,
      demoImageUrl: item.demoImageUrl,
      videoUrl: item.videoUrl,
      creationEpochMs: item.creationEpochMs,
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

    setProject((prev) => {
      if (hasOnlyDemo && prev.clips.every((c) => c.sourceType === 'demo')) {
        return { ...prev, clips: [newClip] };
      }
      if (mode === 'insert-at-playhead') {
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
        const updated = [...prev.clips];
        updated.splice(insertIdx, 0, newClip);
        return { ...prev, clips: updated };
      }
      return { ...prev, clips: [...prev.clips, newClip] };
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

  // =================== DIRECT CLIENT-SIDE VIDEO + MIXED AUDIO EXPORT ENGINE ===================
  const handleStartExport = async (opts: ExportOptions) => {
    if (typeof MediaRecorder === 'undefined') {
      notify('MediaRecorder is unavailable in this browser. Try Chrome or Edge on desktop.');
      return;
    }

    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus('Initializing high-DPI video compositor...');
    exportCancelRef.current = false;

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
      setIsExporting(false);
      return;
    }

    const hasRealAudioSources =
      project.clips.some((c) => c.sourceType === 'file') ||
      Boolean(project.audio.musicUrl) ||
      (project.overlayVideoClips?.length ?? 0) > 0 ||
      (project.extraAudioClips?.length ?? 0) > 0;
    const shouldMuxAudio =
      opts.includeAudio && opts.mode === 'composited' && hasRealAudioSources;

    const canvasStream = exportCanvas.captureStream(opts.fps);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    if (shouldMuxAudio) {
      const audioCtx = ensureAudioGraph();
      if (audioCtx) {
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        // Make sure imported media elements are connected to the shared Web Audio mixer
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
          ? 20_000_000
          : opts.resolution === '1080p'
          ? 9_000_000
          : 5_000_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const exportIntroDur =
      opts.mode === 'composited' && project.introSlate?.enabled
        ? Math.max(2, project.introSlate.durationSec || 3)
        : 0;
    const exportMvrDur =
      opts.mode === 'composited' && project.mvrCard?.enabled
        ? Math.max(2, project.mvrCard.durationSec || 4)
        : 0;
    const exportOutroDur =
      opts.includeOutro && opts.mode === 'composited'
        ? Math.max(2, project.outroCard?.durationSec || 4)
        : 0;
    const totalRenderSec = exportIntroDur + totalDurationSec + exportMvrDur + exportOutroDur;
    const frameIntervalMs = 1000 / opts.fps;
    const totalFrames = Math.max(1, Math.ceil(totalRenderSec * opts.fps));

    // Start music element if muxing audio
    const musicEl = musicAudioRef.current;
    if (shouldMuxAudio && musicEl && project.audio.musicUrl) {
      try {
        musicEl.currentTime = 0;
        await musicEl.play().catch(() => {});
      } catch {
        // ignore
      }
    }

    recorder.start(250);
    const modeLabel =
      opts.mode === 'transparent-alpha'
        ? 'Transparent Alpha'
        : opts.mode === 'chroma-key'
        ? 'Chroma-Key'
        : shouldMuxAudio
        ? 'Composited + Mixed Audio'
        : 'Composited';
    setExportStatus(`Rendering ${w}×${h} @ ${opts.fps}fps (${modeLabel})...`);

    const startWall = performance.now();

    try {
      for (let f = 0; f < totalFrames; f++) {
        if (exportCancelRef.current) break;

        const tSec = Math.min(totalRenderSec, f / opts.fps);
        const inIntroSlate = exportIntroDur > 0 && tSec < exportIntroDur;
        const rideElapsed = Math.max(0, tSec - exportIntroDur);
        const inMvrCard =
          exportMvrDur > 0 &&
          rideElapsed > totalDurationSec &&
          rideElapsed <= totalDurationSec + exportMvrDur;
        const inOutro =
          exportOutroDur > 0 && rideElapsed > totalDurationSec + exportMvrDur;
        const inSlateOrEndCard = inIntroSlate || inMvrCard || inOutro;
        const vidTime = Math.max(0, Math.min(rideElapsed, totalDurationSec));

        // Apply smooth A2 music fade-in / fade-out during muxed audio export
        if (shouldMuxAudio && a2GainRef.current) {
          const a2EffectiveMuted =
            project.audio.a2Muted || (project.audio.a1Solo && !project.audio.a2Solo);
          const baseA2 = a2EffectiveMuted ? 0 : project.audio.a2Volume;
          const fadeIn = project.audio.musicFadeInSec ?? 0;
          const fadeOut = project.audio.musicFadeOutSec ?? 0;
          let fadeMult = 1;
          if (fadeIn > 0 && tSec < fadeIn) {
            fadeMult = Math.min(fadeMult, Math.max(0, tSec / fadeIn));
          }
          if (fadeOut > 0 && totalRenderSec - tSec < fadeOut) {
            fadeMult = Math.min(fadeMult, Math.max(0, (totalRenderSec - tSec) / fadeOut));
          }
          a2GainRef.current.gain.value = baseA2 * fadeMult;
        }

        // Sync active file-based video clip + stacked overlay videos
        const activeP = placements.find(
          (pl) => vidTime >= pl.timelineStartSec && vidTime < pl.timelineEndSec
        );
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
              } else if (vEl.readyState >= 2 && Math.abs(vEl.currentTime - targetSrc) > 0.08) {
                vEl.currentTime = Math.min(vEl.duration || targetSrc, targetSrc);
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
            } else if (vEl.readyState >= 2 && Math.abs(vEl.currentTime - targetSrc) > 0.08) {
              vEl.currentTime = Math.min(vEl.duration || targetSrc, targetSrc);
            }
          } else if (!vEl.paused) {
            vEl.pause();
          }
        });

        // Sync stacked extra audio layers when muxing audio
        if (shouldMuxAudio) {
          (project.extraAudioClips ?? []).forEach((ea) => {
            const aEl = extraAudioElsRef.current.get(ea.id);
            if (!aEl) return;
            if (!ea.muted && tSec >= ea.startTimeSec && tSec < ea.endTimeSec) {
              const localTarget = Math.max(0, tSec - ea.startTimeSec);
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

        // Sync rear-cam video if enabled
        const rearEl = rearVideoRef.current;
        if (
          rearEl &&
          project.rearCam?.enabled &&
          project.rearCam.sourceType === 'file' &&
          rearEl.readyState >= 2 &&
          !inSlateOrEndCard
        ) {
          const rTarget = Math.max(0, vidTime + (project.rearCam.syncOffsetMs ?? 0) / 1000);
          const bounded =
            Number.isFinite(rearEl.duration) && rearEl.duration > 0
              ? rTarget % rearEl.duration
              : rTarget;
          if (Math.abs(rearEl.currentTime - bounded) > 0.1) {
            rearEl.currentTime = bounded;
          }
        }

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
        } else {
          renderVideoTrack({
            ctx,
            width: w,
            height: h,
            timelineSec: vidTime,
            clips: project.clips,
            v1Visible: project.trackMeta.v1Visible,
            videoElements: videoElementsRef.current,
            chromaKeyMode: opts.mode === 'chroma-key',
            transparentMode: opts.mode === 'transparent-alpha',
          });

          if (inMvrCard && project.mvrCard) {
            renderMostValuableRiderCard(
              ctx,
              w,
              h,
              ride,
              project.hud,
              project.mvrCard,
              Math.min(1, (rideElapsed - totalDurationSec) / exportMvrDur)
            );
          } else if (inOutro) {
            renderOutroCard(
              ctx,
              w,
              h,
              ride,
              project.hud,
              Math.min(1, (rideElapsed - totalDurationSec - exportMvrDur) / exportOutroDur),
              project.outroCard
            );
          } else {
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

            // Render stacked overlay videos + Rear-Cam PiP beneath HUD layer
            renderOverlayVideos({
              ctx,
              width: w,
              height: h,
              timelineSec: vidTime,
              overlayVideos: project.overlayVideoClips,
              videoElements: videoElementsRef.current,
              v1Visible: project.trackMeta.v1Visible,
              chromaKeyMode: opts.mode === 'chroma-key',
              transparentMode: opts.mode === 'transparent-alpha',
            });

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
            });

            renderGraphicOverlays({
              ctx,
              width: w,
              height: h,
              timelineSec: vidTime,
              graphics: project.graphicOverlays,
              v3Visible: project.trackMeta.v3Visible,
            });
          }
        }

        setExportProgress((f + 1) / totalFrames);

        // Real-time pacing when muxing live Web Audio so audio stays perfectly locked; fast pace when video-only
        const pacingScale = shouldMuxAudio ? 1.0 : 0.45;
        const targetWall = startWall + (f + 1) * (frameIntervalMs * pacingScale);
        const waitMs = Math.max(4, targetWall - performance.now());
        await new Promise((res) => setTimeout(res, waitMs));
      }
    } finally {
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
      const suffix =
        opts.mode === 'transparent-alpha'
          ? 'AlphaHUD'
          : opts.mode === 'chroma-key'
          ? 'ChromaHUD'
          : project.aspectRatio.replace(':', 'x');
      a.download = `${project.name.replace(/[^a-z0-9-_]+/gi, '_')}_${suffix}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      notify(`Saved ${a.download} to your computer.`);
      setExportModalOpen(false);
    } else {
      notify('Export cancelled.');
    }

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
        handleImportMusic(file);
      } else if (lower.endsWith('.velostudio.json') || lower.endsWith('.json')) {
        try {
          const parsed = JSON.parse(await file.text()) as StudioProject;
          if (parsed && Array.isArray(parsed.clips) && parsed.hud) {
            setProject(hydrateProject(parsed));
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
    if (videos.length > 0) {
      handleImportVideoFiles(videos);
    }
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
      {/* Hidden DOM-mounted Video Decode Pool (guarantees reliable frame decoding in Chromium/Safari) */}
      <div
        ref={videoPoolRef}
        className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0"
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
      <header className="flex h-12 shrink-0 items-center justify-between gap-8 border-b border-white/[0.08] bg-[#181B20] px-5">
        {/* Zone 1: Single-line Brand Wordmark */}
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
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
              onClick={() => setLeftTab(item.id)}
              className={`relative py-3.5 transition-colors whitespace-nowrap shrink-0 ${
                leftTab === item.id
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
              disabled={historyCounts.undo === 0}
              title="Undo (Ctrl+Z)"
              className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyCounts.redo === 0}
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
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Video
          </button>
        </div>
      </header>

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
          onUpdateHud={updateHud}
          onResetWidgets={() => updateHud({ widgets: createDefaultWidgetOffsets() })}
          onUpdateMvrCard={handleUpdateMvrCard}
          onJumpToMvrCard={handleJumpToMvrCard}
          onUpdateOutroCard={handleUpdateOutroCard}
          onJumpToOutroCard={handleJumpToOutroCard}
          onUpdateSyncOffset={(ms) =>
            setProject((prev) => ({ ...prev, syncOffsetMs: ms }))
          }
          onAutoSyncByClock={handleAutoSyncByClock}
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
        onSetTool={setActiveTool}
        onSeek={setPlayheadSec}
        onSelect={setSelection}
        onSplitClipAt={handleSplitClipAt}
        onTrimClip={handleTrimClip}
        onReorderClips={handleReorderClips}
        onTrimTracker={handleTrimTracker}
        onTrimText={handleTrimText}
        onTrimGraphic={handleTrimGraphic}
        onTrimOverlayVideo={handleTrimOverlayVideo}
        onTrimExtraAudio={handleTrimExtraAudio}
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
        onAddMarkerAtPlayhead={handleMarkLapAtPlayhead}
        onOpenTransitionsPanel={() => setLeftTab('transitions')}
        onRenameSession={handleRenameSession}
        hasCopiedClip={hasCopiedClip}
        onCopyClip={() => handleCopyClip()}
        onPasteClip={handlePasteClip}
      />

      {/* MODALS */}
      <ExportModal
        open={exportModalOpen}
        aspectRatio={project.aspectRatio}
        totalDurationSec={totalDurationSec}
        defaultIncludeOutro={project.hud.showOutroCard}
        isExporting={isExporting}
        progress={exportProgress}
        statusText={exportStatus}
        onClose={() => setExportModalOpen(false)}
        onStartExport={handleStartExport}
        onCancelExport={() => {
          exportCancelRef.current = true;
        }}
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

