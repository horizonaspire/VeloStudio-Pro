import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  X,
  ArrowUpRight,
} from 'lucide-react';
import {
  TUTORIAL_CHAPTERS,
  TUTORIAL_TOTAL_SEC,
  getTutorialChapterAt,
  renderTutorialVideoFrame,
  type TutorialChapter,
} from '../engine/tutorialVideoRenderer';

export type TutorialQuickAction = 'new-ride' | 'styles' | 'transitions' | 'export';

interface TutorialVideoModalProps {
  open: boolean;
  onClose: () => void;
  onJumpAction?: (action: TutorialQuickAction) => void;
}

function formatTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getChapterQuickAction(chapterId: string): {
  label: string;
  action: TutorialQuickAction;
} | null {
  switch (chapterId) {
    case 'wizard':
      return { label: 'Try New Ride Wizard', action: 'new-ride' };
    case 'hud-cards':
      return { label: 'Browse 80 HUD Styles', action: 'styles' };
    case 'export':
      return { label: 'Open Export Video', action: 'export' };
    default:
      return null;
  }
}

function pickSupportedRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  const candidates: { mimeType: string; ext: 'mp4' | 'webm' }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function triggerChime(
  audioCtx: AudioContext,
  destination: AudioNode,
  chapterIndex: number
) {
  const now = audioCtx.currentTime;
  const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 987.77, 1046.5];
  const baseFreq = notes[(chapterIndex - 1) % notes.length];

  const osc1 = audioCtx.createOscillator();
  const osc2 = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc1.type = 'sine';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(baseFreq, now);
  osc2.frequency.setValueAtTime(baseFreq * 1.5, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

  osc1.connect(gain);
  osc2.connect(gain);
  gain.connect(destination);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + 0.45);
  osc2.stop(now + 0.45);
}

export const TutorialVideoModal: React.FC<TutorialVideoModalProps> = ({
  open,
  onClose,
  onJumpAction,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [currentSec, setCurrentSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5>(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [voiceoverEnabled, setVoiceoverEnabled] = useState(true);
  const [hoverSec, setHoverSec] = useState<number | null>(null);

  // HD Video Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportCompleteMsg, setExportCompleteMsg] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const currentSecRef = useRef(0);
  const lastSpokenChapterIdRef = useRef<string | null>(null);
  const exportCancelRef = useRef(false);
  const activeRecorderRef = useRef<MediaRecorder | null>(null);

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const activeChapter = useMemo(
    () => getTutorialChapterAt(currentSec),
    [currentSec]
  );

  const hoverChapter = useMemo(
    () => (hoverSec !== null ? getTutorialChapterAt(hoverSec) : null),
    [hoverSec]
  );

  const cancelVoiceover = useCallback(() => {
    if (speechSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech synthesis errors
      }
    }
  }, [speechSupported]);

  const speakChapter = useCallback(
    (chapter: TutorialChapter, rate: number) => {
      if (!speechSupported || !voiceoverEnabled) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(chapter.narration);
        utter.rate = Math.min(1.8, Math.max(0.9, rate * 1.04));
        utter.pitch = 1.0;
        utter.volume = 0.95;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore browser speech synthesis errors
      }
    },
    [speechSupported, voiceoverEnabled]
  );

  // Reset & auto-play whenever modal opens; clean up on close
  useEffect(() => {
    if (open) {
      currentSecRef.current = 0;
      setCurrentSec(0);
      lastSpokenChapterIdRef.current = null;
      setExportCompleteMsg(null);
      setExportError(null);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
      cancelVoiceover();
      exportCancelRef.current = true;
      if (activeRecorderRef.current && activeRecorderRef.current.state !== 'inactive') {
        try {
          activeRecorderRef.current.stop();
        } catch {
          // Ignore stop errors
        }
      }
    }
  }, [open, cancelVoiceover]);

  // Ensure speech synthesis stops on unmount
  useEffect(() => {
    return () => {
      cancelVoiceover();
      exportCancelRef.current = true;
    };
  }, [cancelVoiceover]);

  // Draw current frame whenever time or captions setting changes
  const drawFrame = useCallback(
    (sec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderTutorialVideoFrame(ctx, canvas.width, canvas.height, sec, {
        showCaptions,
      });
    },
    [showCaptions]
  );

  useEffect(() => {
    if (!open) return;
    drawFrame(currentSec);
  }, [open, currentSec, drawFrame]);

  // Sync voiceover per chapter when playing
  useEffect(() => {
    if (!open || !isPlaying || !voiceoverEnabled) {
      if (!isPlaying || !voiceoverEnabled) {
        cancelVoiceover();
      }
      return;
    }
    if (lastSpokenChapterIdRef.current !== activeChapter.id) {
      lastSpokenChapterIdRef.current = activeChapter.id;
      speakChapter(activeChapter, playbackRate);
    }
  }, [
    open,
    isPlaying,
    voiceoverEnabled,
    activeChapter,
    playbackRate,
    speakChapter,
    cancelVoiceover,
  ]);

  // 60fps interactive playback loop
  useEffect(() => {
    if (!open || !isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const next = currentSecRef.current + dt * playbackRate;
      if (next >= TUTORIAL_TOTAL_SEC) {
        currentSecRef.current = TUTORIAL_TOTAL_SEC;
        setCurrentSec(TUTORIAL_TOTAL_SEC);
        setIsPlaying(false);
        return;
      }
      currentSecRef.current = next;
      setCurrentSec(next);
      drawFrame(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, isPlaying, playbackRate, drawFrame]);

  const seekTo = useCallback(
    (sec: number, autoPlay = false) => {
      const clamped = Math.max(0, Math.min(TUTORIAL_TOTAL_SEC - 0.05, sec));
      currentSecRef.current = clamped;
      setCurrentSec(clamped);
      lastSpokenChapterIdRef.current = null;
      cancelVoiceover();
      drawFrame(clamped);
      if (autoPlay) {
        setIsPlaying(true);
      }
    },
    [cancelVoiceover, drawFrame]
  );

  const togglePlay = useCallback(() => {
    if (currentSecRef.current >= TUTORIAL_TOTAL_SEC - 0.1) {
      seekTo(0, true);
      return;
    }
    setIsPlaying((prev) => {
      const next = !prev;
      if (!next) {
        cancelVoiceover();
      } else {
        lastSpokenChapterIdRef.current = null;
      }
      return next;
    });
  }, [seekTo, cancelVoiceover]);

  const jumpChapter = useCallback(
    (delta: -1 | 1) => {
      const idx = TUTORIAL_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
      const nextIdx = Math.max(
        0,
        Math.min(TUTORIAL_CHAPTERS.length - 1, idx + delta)
      );
      seekTo(TUTORIAL_CHAPTERS[nextIdx].startSec, true);
    },
    [activeChapter.id, seekTo]
  );

  // Keyboard shortcuts while modal is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentSecRef.current - 5, isPlaying);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentSecRef.current + 5, isPlaying);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, togglePlay, seekTo, isPlaying]);

  const handleScrubPointer = useCallback(
    (clientX: number, autoPlay?: boolean) => {
      const el = progressBarRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      seekTo(ratio * TUTORIAL_TOTAL_SEC, autoPlay ?? isPlaying);
    },
    [seekTo, isPlaying]
  );

  // Download HD 1280x720 Tutorial Video
  const handleDownloadVideo = useCallback(async () => {
    if (isExporting) return;
    if (typeof MediaRecorder === 'undefined') {
      setExportError('Video recording is not supported in this browser.');
      return;
    }

    setIsPlaying(false);
    cancelVoiceover();
    setExportError(null);
    setExportCompleteMsg(null);
    setExportProgress(0);
    setIsExporting(true);
    exportCancelRef.current = false;

    const width = 1280;
    const height = 720;
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) {
      setIsExporting(false);
      setExportError('Unable to initialize HD video encoder canvas.');
      return;
    }

    let audioCtx: AudioContext | null = null;
    try {
      const videoStream = offscreen.captureStream(30);
      const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      let audioDest: MediaStreamAudioDestinationNode | null = null;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          audioDest = audioCtx.createMediaStreamDestination();
          combinedTracks.push(...audioDest.stream.getAudioTracks());
        }
      } catch {
        audioCtx = null;
        audioDest = null;
      }

      const stream = new MediaStream(combinedTracks);
      const { mimeType, ext } = pickSupportedRecorderMime();
      const recorder = new MediaRecorder(
        stream,
        mimeType
          ? { mimeType, videoBitsPerSecond: 6_000_000 }
          : { videoBitsPerSecond: 6_000_000 }
      );
      activeRecorderRef.current = recorder;

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDone = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
        };
        recorder.onerror = () => {
          reject(new Error('MediaRecorder failed during HD tutorial render.'));
        };
      });

      recorder.start(250);

      // Render 2x faster than real-time? No — MediaRecorder uses real-time wall clock timestamps,
      // so we pace frames at exact real-time (1x) so the exported video plays back at true 1x duration (66s).
      const startWall = performance.now();
      let lastChimeChapter = 0;

      await new Promise<void>((resolve) => {
        const renderStep = (now: number) => {
          if (exportCancelRef.current) {
            resolve();
            return;
          }
          const elapsedSec = (now - startWall) / 1000;
          const clampedSec = Math.min(TUTORIAL_TOTAL_SEC, elapsedSec);

          renderTutorialVideoFrame(ctx, width, height, clampedSec, {
            showCaptions: true,
          });

          // Mirror rendered frame into visible player canvas so user watches live render progress
          const previewCanvas = canvasRef.current;
          if (previewCanvas) {
            const pCtx = previewCanvas.getContext('2d');
            if (pCtx) {
              pCtx.drawImage(offscreen, 0, 0, previewCanvas.width, previewCanvas.height);
            }
          }

          const ch = getTutorialChapterAt(clampedSec);
          if (ch.index !== lastChimeChapter && audioCtx && audioDest) {
            lastChimeChapter = ch.index;
            triggerChime(audioCtx, audioDest, ch.index);
          }

          currentSecRef.current = clampedSec;
          setCurrentSec(clampedSec);
          setExportProgress(
            Math.min(99, Math.round((clampedSec / TUTORIAL_TOTAL_SEC) * 100))
          );

          if (elapsedSec >= TUTORIAL_TOTAL_SEC) {
            resolve();
            return;
          }
          requestAnimationFrame(renderStep);
        };
        requestAnimationFrame(renderStep);
      });

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      stream.getTracks().forEach((t) => t.stop());

      const blob = await recordingDone;
      if (!exportCancelRef.current && blob.size > 0) {
        const filename = `VeloStudio-Pro-Tutorial-HD.${ext}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setExportProgress(100);
        setExportCompleteMsg(`Saved ${filename}`);
      }
    } catch (err) {
      if (!exportCancelRef.current) {
        setExportError(
          err instanceof Error ? err.message : 'Failed to render HD tutorial video.'
        );
      }
    } finally {
      activeRecorderRef.current = null;
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      setIsExporting(false);
    }
  }, [isExporting, cancelVoiceover]);

  const handleCancelExport = useCallback(() => {
    exportCancelRef.current = true;
    if (activeRecorderRef.current && activeRecorderRef.current.state !== 'inactive') {
      try {
        activeRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsExporting(false);
    setExportProgress(0);
  }, []);

  if (!open) return null;

  const progressPct = Math.min(100, (currentSec / TUTORIAL_TOTAL_SEC) * 100);
  const quickAction = getChapterQuickAction(activeChapter.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-white/12 bg-[#14171D] shadow-2xl">
        {/* TOP HEADER */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#181B22] px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB]/20 border border-[#3B82F6]/40 text-[#60A5FA]">
              <Film className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="truncate text-sm font-bold tracking-tight text-white">
                  VeloStudio Pro — Interactive Tutorial Video
                </h2>
                <span className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
                  1280×720 HD · {formatTime(TUTORIAL_TOTAL_SEC)}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                Chapter 0{activeChapter.index} of 0{TUTORIAL_CHAPTERS.length}:{' '}
                <span className="text-slate-200">{activeChapter.title}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {exportCompleteMsg && !isExporting && (
              <span className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {exportCompleteMsg}
              </span>
            )}

            {isExporting ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 rounded-md border border-[#3B82F6]/40 bg-[#2563EB]/15 px-3 py-1.5 text-xs font-medium text-[#93C5FD]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="tabular-nums">
                    Recording HD Video ({exportProgress}%)
                  </span>
                </div>
                <button
                  onClick={handleCancelExport}
                  className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-red-500/20 hover:border-red-400/40 hover:text-red-200 transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={handleDownloadVideo}
                title="Render and download this full 7-chapter tutorial as an HD 720p video file"
                className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download HD Video
              </button>
            )}

            <button
              onClick={onClose}
              title="Close Tutorial (Esc)"
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* MAIN SPLIT BODY */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row overflow-hidden">
          {/* LEFT: 16:9 VIDEO PLAYER & TRANSPORT */}
          <div className="flex min-w-0 flex-1 flex-col bg-[#0C0F14] p-4">
            {/* 16:9 Canvas Stage */}
            <div className="relative mx-auto flex w-full max-w-[820px] flex-1 items-center justify-center">
              <div
                onClick={() => {
                  if (!isExporting) togglePlay();
                }}
                className="group relative aspect-video w-full cursor-pointer overflow-hidden rounded-lg border border-white/10 bg-[#0D1015] shadow-2xl"
              >
                <canvas
                  ref={canvasRef}
                  width={1280}
                  height={720}
                  className="h-full w-full block"
                />

                {/* Subtle center play badge when paused */}
                {!isPlaying && !isExporting && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition-opacity">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-[#111317]/85 text-white shadow-2xl backdrop-blur-sm group-hover:scale-105 group-hover:bg-[#2563EB] transition-all">
                      <Play className="h-7 w-7 fill-current ml-0.5" />
                    </div>
                  </div>
                )}

                {/* Export progress bar overlay at top of frame */}
                {isExporting && (
                  <div className="absolute inset-x-0 top-0 h-1 bg-white/10">
                    <div
                      className="h-full bg-[#3892F3] transition-all duration-150"
                      style={{ width: `${exportProgress}%` }}
                    />
                  </div>
                )}
              </div>
            </div>

            {exportError && (
              <div className="mx-auto mt-2 w-full max-w-[820px] rounded-md border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs text-red-200">
                {exportError}
              </div>
            )}

            {/* SCRUBBABLE CHAPTER TIMELINE BAR */}
            <div className="mx-auto mt-3.5 w-full max-w-[820px]">
              <div
                ref={progressBarRef}
                onMouseDown={(e) => {
                  if (isExporting) return;
                  handleScrubPointer(e.clientX);
                  const onMove = (ev: MouseEvent) =>
                    handleScrubPointer(ev.clientX);
                  const onUp = () => {
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                  };
                  window.addEventListener('mousemove', onMove);
                  window.addEventListener('mouseup', onUp);
                }}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(
                    0,
                    Math.min(1, (e.clientX - rect.left) / rect.width)
                  );
                  setHoverSec(ratio * TUTORIAL_TOTAL_SEC);
                }}
                onMouseLeave={() => setHoverSec(null)}
                className="group relative flex h-6 cursor-pointer items-center"
              >
                {/* Hover tooltip */}
                {hoverSec !== null && hoverChapter && (
                  <div
                    className="pointer-events-none absolute -top-8 z-20 -translate-x-1/2 whitespace-nowrap rounded border border-white/15 bg-[#181C24] px-2 py-0.5 text-[10px] font-medium text-slate-200 shadow-lg tabular-nums"
                    style={{
                      left: `${Math.max(
                        8,
                        Math.min(92, (hoverSec / TUTORIAL_TOTAL_SEC) * 100)
                      )}%`,
                    }}
                  >
                    {formatTime(hoverSec)} · 0{hoverChapter.index}{' '}
                    {hoverChapter.shortTitle}
                  </div>
                )}

                {/* Segmented Chapter Track */}
                <div className="relative flex h-2 w-full overflow-hidden rounded-full bg-white/10 group-hover:h-2.5 transition-all">
                  {TUTORIAL_CHAPTERS.map((ch) => {
                    const segWidth =
                      ((ch.endSec - ch.startSec) / TUTORIAL_TOTAL_SEC) * 100;
                    const filled =
                      currentSec <= ch.startSec
                        ? 0
                        : currentSec >= ch.endSec
                          ? 100
                          : ((currentSec - ch.startSec) /
                              (ch.endSec - ch.startSec)) *
                            100;
                    return (
                      <div
                        key={ch.id}
                        style={{ width: `${segWidth}%` }}
                        className="relative h-full border-r border-[#0C0F14] last:border-r-0 bg-white/[0.08]"
                      >
                        <div
                          style={{
                            width: `${filled}%`,
                            backgroundColor: ch.accent,
                          }}
                          className="h-full"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Playhead thumb */}
                <div
                  className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#2563EB] shadow-md"
                  style={{ left: `${progressPct}%` }}
                />
              </div>

              {/* TRANSPORT CONTROLS */}
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={togglePlay}
                    disabled={isExporting}
                    title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                    className="flex h-8 w-8 items-center justify-center rounded-md bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-40 transition-colors"
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    onClick={() => seekTo(0, true)}
                    disabled={isExporting}
                    title="Restart from Chapter 1"
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#181B22] text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => jumpChapter(-1)}
                    disabled={isExporting || activeChapter.index === 1}
                    title="Previous Chapter"
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#181B22] text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-35 transition-colors"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => jumpChapter(1)}
                    disabled={
                      isExporting ||
                      activeChapter.index === TUTORIAL_CHAPTERS.length
                    }
                    title="Next Chapter"
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#181B22] text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-35 transition-colors"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>

                  <span className="ml-2 font-mono text-xs text-slate-300 tabular-nums">
                    {formatTime(currentSec)}{' '}
                    <span className="text-slate-500">/</span>{' '}
                    <span className="text-slate-400">
                      {formatTime(TUTORIAL_TOTAL_SEC)}
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Speed Selector */}
                  <div className="flex items-center rounded-md border border-white/10 bg-[#181B22] p-0.5">
                    {([1, 1.25, 1.5] as const).map((rate) => (
                      <button
                        key={rate}
                        onClick={() => setPlaybackRate(rate)}
                        disabled={isExporting}
                        className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                          playbackRate === rate
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>

                  {/* Voiceover Toggle */}
                  {speechSupported && (
                    <button
                      onClick={() => {
                        setVoiceoverEnabled((prev) => {
                          const next = !prev;
                          if (!next) {
                            cancelVoiceover();
                          } else {
                            lastSpokenChapterIdRef.current = null;
                          }
                          return next;
                        });
                      }}
                      disabled={isExporting}
                      title="Toggle spoken voiceover narration"
                      className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        voiceoverEnabled
                          ? 'border-[#3B82F6]/50 bg-[#2563EB]/15 text-[#93C5FD]'
                          : 'border-white/10 bg-[#181B22] text-slate-400 hover:text-white'
                      }`}
                    >
                      {voiceoverEnabled ? (
                        <Volume2 className="h-3.5 w-3.5" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" />
                      )}
                      Voiceover
                    </button>
                  )}

                  {/* Captions Toggle */}
                  <button
                    onClick={() => setShowCaptions((prev) => !prev)}
                    disabled={isExporting}
                    title="Toggle burned-in subtitles"
                    className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      showCaptions
                        ? 'border-[#3B82F6]/50 bg-[#2563EB]/15 text-[#93C5FD]'
                        : 'border-white/10 bg-[#181B22] text-slate-400 hover:text-white'
                    }`}
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    Captions
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: 7-CHAPTER PLAYLIST SIDEBAR */}
          <aside className="flex w-full shrink-0 flex-col border-t border-white/[0.08] bg-[#161920] lg:w-80 lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                7 Tutorial Chapters
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                Click to jump
              </span>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
              {TUTORIAL_CHAPTERS.map((ch) => {
                const isActive = ch.id === activeChapter.id;
                const dur = ch.endSec - ch.startSec;
                const localPct = isActive
                  ? Math.max(
                      0,
                      Math.min(100, ((currentSec - ch.startSec) / dur) * 100)
                    )
                  : currentSec >= ch.endSec
                    ? 100
                    : 0;
                return (
                  <button
                    key={ch.id}
                    disabled={isExporting}
                    onClick={() => seekTo(ch.startSec, true)}
                    className={`group relative w-full overflow-hidden rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      isActive
                        ? 'border-white/20 bg-[#1E232D]'
                        : 'border-white/[0.05] bg-[#13161C] hover:border-white/15 hover:bg-[#191D26]'
                    }`}
                  >
                    {/* Left accent bar */}
                    <span
                      className="absolute inset-y-0 left-0 w-1"
                      style={{
                        backgroundColor: isActive ? ch.accent : `${ch.accent}55`,
                      }}
                    />

                    <div className="flex items-start justify-between gap-2 pl-1.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="font-mono text-[10px] font-bold tabular-nums"
                            style={{ color: ch.accent }}
                          >
                            0{ch.index}
                          </span>
                          <span
                            className={`truncate text-xs font-semibold ${
                              isActive ? 'text-white' : 'text-slate-200'
                            }`}
                          >
                            {ch.shortTitle}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                          {ch.title}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                        {formatTime(ch.startSec)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1 pl-1.5">
                      {ch.shortcuts.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    {/* Bottom chapter progress bar */}
                    <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-white/[0.06] pl-1.5">
                      <div
                        className="h-full transition-all duration-100"
                        style={{
                          width: `${localPct}%`,
                          backgroundColor: ch.accent,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Chapter Quick Try-It Footer */}
            {quickAction && onJumpAction && (
              <div className="border-t border-white/[0.08] bg-[#13161C] p-3">
                <button
                  disabled={isExporting}
                  onClick={() => {
                    onClose();
                    onJumpAction(quickAction.action);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#3B82F6]/45 bg-[#2563EB]/15 px-3 py-2 text-xs font-semibold text-[#93C5FD] hover:bg-[#2563EB] hover:text-white transition-colors"
                >
                  {quickAction.label}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
